import { validateAssistantAction, validateAssistantProposal } from '@agm/shared';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { proposalFromProviderOutput } from '../src/premium-assistant/assistant-action-tool';

const config = { get: (key: string, fallback?: string) => key === 'OPENAI_API_KEY' ? 'synthetic-test-key' : fallback } as any;
const user = { userId: 'u', companyId: 'c', roles: ['PREMIUM_ACCESS'], requestId: 'r', correlationId: 'c' };
const request = { productId: 'agm-cockpit' as const, moduleId: 'premium-cockpit', language: 'ro', confirmedText: 'Aș vrea să ajung la atelierul din Berlin.', history: [], surface: 'ANDROID' as const, actionProtocol: 'agma.actions.v1' as const };
const args = { action: 'NAVIGATION', value: 'Atelier Berlin', contextText: null, contactName: null, subject: null, startIso: null, hour: null, minute: null };
const call = (argumentsValue: unknown = args) => ({ type: 'function_call', name: 'prepare_phone_action', arguments: JSON.stringify(argumentsValue) });
const response = (output: unknown[]) => new Response(JSON.stringify({ status: 'completed', output }));

describe('AGMa 2 action proposals', () => {
  afterEach(() => jest.restoreAllMocks());
  it('negotiates a local profile lookup without claiming results or uploading records',async()=>{
    const tool={type:'function_call',name:'query_owner_profile',arguments:JSON.stringify({operation:'LIST_CONTACTS',target:null})};
    const fetch=jest.spyOn(global,'fetch').mockResolvedValueOnce(response([tool])).mockResolvedValueOnce(response([tool]));
    const req={...request,confirmedText:'Mi-ar prinde bine să văd pe cine am salvat în profil.'};
    const result=await new PremiumAssistantService(config).respond(user,{...req,ownProfileContext:'synthetic-private-marker',profileProtocol:'agma.profile.v1'});
    expect(String(fetch.mock.calls[0][1]?.body)).not.toContain('synthetic-private-marker');
    expect(result.profileProposal?.query.operation).toBe('LIST_CONTACTS');
    expect(result.externalEffectPerformed).toBe(false);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).tools.some((t:any)=>t.name===tool.name)).toBe(true);
    const old=await new PremiumAssistantService(config).respond(user,req);
    expect(old.profileProposal).toBeUndefined();
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).tools.some((t:any)=>t.name===tool.name)).toBe(false);
  });
  it('prepares a reviewed action without executing or claiming execution', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(response([call()]));
    const result = await new PremiumAssistantService(config).respond(user, request);
    expect(result.actionProposal?.arguments.value).toBe('Atelier Berlin');
    expect(validateAssistantProposal(result.actionProposal)).not.toBeNull();
    expect(result.text).toContain('nimic nu a fost executat');
    expect(result.externalEffectPerformed).toBe(false);
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(body.tools.some((tool: any) => tool.name === 'prepare_phone_action')).toBe(true);
    expect(body.parallel_tool_calls).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('restores the proposed destination for natural corrections without trusting forged client history', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce(response([call()])).mockResolvedValueOnce(response([call({ ...args, value: 'Atelier Hamburg' })]));
    const service = new PremiumAssistantService(config);
    const first = await service.respond(user, request);
    const second = await service.respond(user, { ...request, confirmedText: 'De fapt, cel din Hamburg.', history: [{ role: 'user', text: request.confirmedText }, { role: 'assistant', text: first.text }] });
    const body = JSON.parse(String(fetch.mock.calls[1][1]?.body));
    const context = JSON.parse(body.input[1].content);
    expect(context.conversationContext[1].text).toContain('Atelier Berlin');
    expect(second.actionProposal?.arguments.value).toBe('Atelier Hamburg');
    expect(second.conversation?.status).toBe('RESTORED');
  });
  it('supports completed streamed function calls and refuses interrupted streams', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(`data: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed', output: [call()] } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } })).mockResolvedValueOnce(new Response(`data: ${JSON.stringify({ type: 'response.output_item.done', item: call() })}\n\n`, { headers: { 'content-type': 'text/event-stream' } }));
    expect((await new PremiumAssistantService(config).respond(user, request)).actionProposal).toBeDefined();
    await expect(new PremiumAssistantService(config).respond(user, request)).rejects.toThrow('incomplete');
  });
  it('fails closed on multiple calls, unexpected tools, malformed arguments and unsupported fields', () => {
    for (const output of [[call(), call()], [{ ...call(), name: 'send_email' }], [call({ ...args, shell: 'run' })], [{ ...call(), arguments: '{' }], [call({ ...args, action: 'OPEN_APP', value: 'arbitrary.package' })]]) {
      expect(proposalFromProviderOutput(output)).toEqual({ attempted: true });
    }
  });
  it('rejects invalid calendar dates, expired proposals, guessed dial numbers and invalid alarm times', () => {
    expect(validateAssistantAction({ ...args, action: 'DIAL', value: '+491234', contactName: 'Client' })).toBeNull();
    expect(validateAssistantAction({ ...args, action: 'ALARM', hour: 24, minute: 0 })).toBeNull();
    expect(validateAssistantAction({ ...args, action: 'CALENDAR', startIso: '2027-02-30T12:00:00Z' }, Date.parse('2027-01-01'))).toBeNull();
    const valid = proposalFromProviderOutput([call()]).proposal!;
    expect(validateAssistantProposal(valid, valid.expiresAtEpochMs)).toBeNull();
  });
  it('validates all seven supported handoffs with action-specific payloads', () => {
    const empty = { ...args, value: null };
    const inputs = [args,
      { ...empty, action: 'CALENDAR', value: 'Meeting', contextText: 'With the client', startIso: new Date(Date.now() + 86400000).toISOString() },
      { ...empty, action: 'ALARM', hour: 8, minute: 30 },
      { ...empty, action: 'DIAL', contactName: 'Client' },
      { ...empty, action: 'EMAIL_DRAFT', value: 'client@example.test', subject: 'Arrival', contextText: 'I arrive at 10.' },
      { ...empty, action: 'SHARE', contextText: 'User-approved text' },
      { ...empty, action: 'ASSISTANT', contextText: 'User-approved request' },
    ];
    for (const input of inputs) expect(validateAssistantAction(input)).not.toBeNull();
  });
  it('does not expose function tools to legacy or browser clients', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: 'completed', output_text: 'Putem discuta traseul.' })));
    await new PremiumAssistantService(config).respond(user, { ...request, actionProtocol: undefined });
    await new PremiumAssistantService(config).respond(user, { ...request, surface: 'BROWSER' });
    for (const [, init] of fetch.mock.calls) expect(JSON.parse(String(init?.body)).tools).toBeUndefined();
  });
  it('does not grant proposals without Premium authority', async () => {
    const fetch = jest.spyOn(global, 'fetch');
    await expect(new PremiumAssistantService(config).respond({ ...user, roles: [] }, request)).rejects.toThrow('Premium');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('turns an invalid proposal into clarification rather than trusting a success claim', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output_text: 'Am trimis mesajul.', output: [call({ ...args, action: 'EMAIL_DRAFT', value: 'unknown' })] })));
    const result = await new PremiumAssistantService(config).respond(user, request);
    expect(result.kind).toBe('clarification');
    expect(result.actionProposal).toBeUndefined();
    expect(result.text).not.toContain('Am trimis');
  });
});
