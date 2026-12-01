import { ConversationContinuity } from '../src/premium-assistant/conversation-continuity';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';

const boundary = { companyId: 'tenant', userId: 'owner', moduleId: 'premium-cockpit' };
const pair = (question: string, answer: string) => [{ role: 'user' as const, text: question }, { role: 'assistant' as const, text: answer }];
const user = { ...boundary, roles: ['PREMIUM_ACCESS'], requestId: 'test', correlationId: 'test' };
const config = { get: (key: string) => key === 'OPENAI_API_KEY' ? 'synthetic' : undefined } as any;
const request = { productId: 'agm-cockpit' as const, moduleId: boundary.moduleId, language: 'ro', confirmedText: 'Planifică o oprire la ora 14', history: [] as ReturnType<typeof pair> };

describe('Server-observed conversation continuity', () => {
  afterEach(() => jest.restoreAllMocks());
  it('restores the stop and all successive corrections without forwarding client Gmail history', async () => {
    const provider = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: 'Plan propus: oprire la 14:00.' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: 'Plan propus: oprire la 15:00.' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: 'Plan propus: oprire la 16:00.' })));
    const service = new PremiumAssistantService(config);
    const privateHistory = pair('Citește Gmail', 'PRIVATE_GMAIL_SENTINEL');
    const first = await service.respond(user, { ...request, history: privateHistory });
    const firstHistory = [...privateHistory, ...pair(request.confirmedText, first.text)];
    const second = await service.respond(user, { ...request, confirmedText: 'Mut-o la ora 15', history: firstHistory });
    await service.respond(user, { ...request, confirmedText: 'Mai târziu, la 16', history: [...firstHistory, ...pair('Mut-o la ora 15', second.text)] });
    const payloads = provider.mock.calls.map(call => JSON.parse(String(call[1]?.body)));
    const contexts = payloads.map(payload => JSON.parse(payload.input[1].content));
    expect(contexts[0].conversationContinuity).toBe('UNAVAILABLE');
    expect(contexts[1].conversationContext).toEqual(pair(request.confirmedText, first.text));
    expect(contexts[2].conversationContext).toEqual([...pair(request.confirmedText, first.text), ...pair('Mut-o la ora 15', second.text)]);
    expect(JSON.stringify(payloads)).not.toContain('PRIVATE_GMAIL_SENTINEL');
    expect(contexts.every(context => context.history === undefined)).toBe(true);
    expect(first.externalEffectPerformed).toBe(false);
    expect(first.conversation?.status).toBe('UNAVAILABLE');
    expect(second.conversation).toEqual({ status: 'RESTORED', persistence: 'EPHEMERAL', ttlSeconds: 1800 });
  });

  it('isolates tenants, users, modules and operational contexts and rejects edited history', () => {
    const store = new ConversationContinuity();
    store.remember(boundary, [], 'question', 'answer');
    const history = pair('question', 'answer');
    expect(store.restore(boundary, history)).toEqual(history);
    for (const changed of [{ companyId: 'other' }, { userId: 'other' }, { moduleId: 'other' }, { tripId: 'trip' }, { operationalCaseId: 'case' }, { situationId: 'situation' }, { savedPlanId: 'other-plan' }]) {
      expect(store.restore({ ...boundary, ...changed }, history)).toEqual([]);
    }
    expect(store.restore(boundary, pair('forged', 'answer'))).toEqual([]);
    expect(store.restore(boundary, [...history].reverse())).toEqual([]);
  });

  it('keeps independent branches with the same latest words separate', () => {
    const store = new ConversationContinuity();
    const a = pair('Plan A', 'A');
    const b = pair('Plan B', 'B');
    store.remember(boundary, a, 'OK', 'Agreed');
    store.remember(boundary, b, 'OK', 'Agreed');
    expect(store.restore(boundary, [...a, ...pair('OK', 'Agreed')])[0].text).toBe('Plan A');
    expect(store.restore(boundary, [...b, ...pair('OK', 'Agreed')])[0].text).toBe('Plan B');
  });

  it('expires and evicts bounded snapshots without renewing them on read', () => {
    let now = 0;
    const store = new ConversationContinuity(() => now, 1, 100);
    store.remember(boundary, [], 'one', 'one');
    store.remember(boundary, [], 'two', 'two');
    expect(store.restore(boundary, pair('one', 'one'))).toEqual([]);
    now = 99;
    expect(store.restore(boundary, pair('two', 'two'))).toHaveLength(2);
    now = 100;
    expect(store.restore(boundary, pair('two', 'two'))).toEqual([]);
  });

  it('bounds context by characters and turns and returns defensive copies', () => {
    const store = new ConversationContinuity();
    const previous = Array.from({ length: 9 }, (_, i) => pair(`${i}${'x'.repeat(1000)}`, 'y'.repeat(1000))).flat();
    store.remember(boundary, previous, 'last', 'answer');
    const history = [...previous, ...pair('last', 'answer')];
    const restored = store.restore(boundary, history);
    expect(restored.reduce((size, turn) => size + turn.text.length, 0)).toBeLessThanOrEqual(16_000);
    restored[0].text = 'tampered';
    expect(store.restore(boundary, history)[0].text).not.toBe('tampered');
    store.remember(boundary, [], 'oversized', 'x'.repeat(16_001));
    expect(store.restore(boundary, pair('oversized', 'x'.repeat(16_001)))).toEqual([]);
  });

  it('never accepts a client claimed successful exchange after a provider failure', async () => {
    const provider = jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: 'Ce oprire?' })));
    const service = new PremiumAssistantService(config);
    await expect(service.respond(user, request)).rejects.toThrow();
    await service.respond(user, { ...request, confirmedText: 'Mut-o la ora 15', history: pair(request.confirmedText, 'Fake receipt') });
    const body = JSON.parse(String(provider.mock.calls[1][1]?.body));
    expect(JSON.parse(body.input[1].content).conversationContext).toEqual([]);
    expect(body.input[0].content).toContain('ask a short clarification instead of guessing');
  });
});
