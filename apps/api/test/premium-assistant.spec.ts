import { ForbiddenException } from '@nestjs/common';
import { composeUserAnswer, PremiumAssistantService, requiresLiveSearch } from '../src/premium-assistant/premium-assistant.service';

describe('Premium assistant read-only contract', () => {
  const config = { get: (key: string, fallback?: string) => key === 'OPENAI_API_KEY' ? 'test-key' : fallback } as any;
  const request = {
    productId: 'agm-cockpit' as const,
    moduleId: 'required-document',
    language: 'ro',
    confirmedText: 'Ce trebuie să verific?',
    tripId: 'trip-1',
    operationalCaseId: 'case-1',
    history: [],
  };
  const premiumUser = { userId: 'user-1', companyId: 'tenant-1', roles: ['PREMIUM_ACCESS'], requestId: '', correlationId: '' };

  afterEach(() => jest.restoreAllMocks());

  it('denies a user without Premium entitlement before provider access', async () => {
    const provider = jest.spyOn(global, 'fetch');
    await expect(new PremiumAssistantService(config).respond({ ...premiumUser, roles: [] }, request)).rejects.toBeInstanceOf(ForbiddenException);
    expect(provider).not.toHaveBeenCalled();
  });

  it('uses the authenticated tenant boundary and never performs an external effect', async () => {
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Verifică documentul și valabilitatea lui.' }), { status: 200 }));
    const result = await new PremiumAssistantService(config).respond(premiumUser, request);
    expect(result).toMatchObject({ contractVersion: 'premium-assistant.v1', kind: 'answer', provider: 'openai', productId: 'agm-cockpit', moduleId: 'required-document', sourceTrace: { status: 'NO_VERIFIED_SOURCES', counts: { total: 0 } }, externalEffectPerformed: false, timing: { timeToFirstTokenMs: expect.any(Number), orchestratorMs: expect.any(Number), modelMs: expect.any(Number), answerCompleteMs: expect.any(Number), serverTotalMs: expect.any(Number), sourceResolutionMs: expect.any(Number) } });
    const body = JSON.parse(String((provider.mock.calls[0]?.[1] as RequestInit).body));
    const supplied = JSON.parse(body.input[1].content);
    expect(supplied.tenantBoundary).toBe('tenant-1');
    expect(supplied).not.toHaveProperty('tenantId');
    expect(supplied.knowledgeContext).toEqual([]);
    expect(supplied.sourcePolicy).toEqual({
      libraryFirst: true,
      liveSearchRequired: false,
      egressEligibility: 'CURRENT_APPROVED_ONLY',
      maxSources: 6,
      maxCharsPerSource: 900,
      sensitiveDataRedaction: true,
    });
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(body.max_output_tokens).toBe(1024);
    expect(body.model).toBe('gpt-6-luna');
    expect(body.reasoning).toEqual({ effort: 'low' });
    expect(body).not.toHaveProperty('temperature');
    expect(body.store).toBe(false);
    expect(body.stream).toBe(true);
    expect(body.input[0].content).toContain('Never claim to send messages');
    expect(body.input[0].content).toContain('telephone numbers');
    expect(body.input[0].content).toContain('Use live public-web search only');
    expect(body.input[0].content).toContain('official and primary sources');
    expect(body.input[0].content).toContain('Answer only the newest confirmedText');
    expect(body.input[0].content).toContain('Source provenance is captured separately');
    expect(body.input[0].content).toContain('never include citations');
    expect(body.input[0].content).toContain('never reproduce an hourly/event timeline');
    expect(body.input[0].content).toContain('Interpret standardized measurements and transport/navigation tokens');
    expect(body.input[0].content).toContain("speech layer localizes pronunciation separately");
    expect(body.input[0].content).toContain('not repeat a question already answered');
  });

  it('supports explicit rollback to the legacy model without Luna-only parameters', async () => {
    const rollbackConfig = { get: (key: string) => key === 'OPENAI_API_KEY' ? 'test-key' : key === 'OPENAI_PREMIUM_ASSISTANT_MODEL' ? 'gpt-4.1-mini' : undefined } as any;
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Bine.' }), { status: 200 }));
    await new PremiumAssistantService(rollbackConfig).respond(premiumUser, request);
    const body = JSON.parse(String(provider.mock.calls[0][1]?.body));
    expect(body.model).toBe('gpt-4.1-mini');
    expect(body.temperature).toBe(0.2);
    expect(body).not.toHaveProperty('reasoning');
  });

  it('does not reuse or store a standalone cached answer for a conversational follow-up', async () => {
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Berlin.' }), { status: 200 }));
    const knowledge = {
      cacheKey: jest.fn(), cachedAnswer: jest.fn(), storeAnswer: jest.fn(),
      resolve: jest.fn().mockReturnValue({ sources: [], context: [], requiresLiveSearch: false }),
      createTrace: jest.fn().mockReturnValue({ traceId: 'follow-up', sources: [], counts: { total: 0 } }),
    };
    const history = [{ role: 'user' as const, text: 'Destinatia este Berlin.' }];
    await new PremiumAssistantService(config, undefined, knowledge as any).respond(premiumUser, { ...request, confirmedText: 'Unde merg?', history });
    expect(knowledge.cacheKey).not.toHaveBeenCalled();
    expect(knowledge.cachedAnswer).not.toHaveBeenCalled();
    expect(knowledge.storeAnswer).not.toHaveBeenCalled();
    const body = JSON.parse(String(provider.mock.calls[0][1]?.body));
    expect(JSON.parse(body.input[1].content)).not.toHaveProperty('history');
  });

  it('bypasses answer cache for an explicit public-web verification request', async () => {
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Unverified answer.' }), { status: 200 }));
    const knowledge = {
      cacheKey: jest.fn(), cachedAnswer: jest.fn(), storeAnswer: jest.fn(),
      resolve: jest.fn().mockReturnValue({ sources: [], context: [], requiresLiveSearch: true }),
      createTrace: jest.fn().mockReturnValue({ traceId: 'online', sources: [], counts: { total: 0 } }),
    };
    await new PremiumAssistantService(config, undefined, knowledge as any).respond(premiumUser, { ...request, confirmedText: 'Verifica online parcari pentru camion' });
    expect(knowledge.cachedAnswer).not.toHaveBeenCalled();
    expect(knowledge.storeAnswer).not.toHaveBeenCalled();
    const body = JSON.parse(String(provider.mock.calls[0][1]?.body));
    expect(body.tools).toContainEqual({ type: 'web_search' });
  });

  it('drafts without connector access or web search, even when the reply mentions today', async () => {
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Confirm sosirea astazi.' }), { status: 200 }));
    const gmail = { retrieve: jest.fn() };
    const history = [{ role: 'user' as const, text: 'Private Gmail source marker' }];
    const result = await new PremiumAssistantService(config, undefined, undefined, gmail as any).respond(premiumUser, { ...request, task: 'DRAFT_REPLY', confirmedText: 'Raspunde la email ca ajung astazi.', history });
    expect(provider).not.toHaveBeenCalled();
    expect(result).toMatchObject({ kind: 'answer', text: 'ajung astazi.', provider: 'agm' });
    expect(gmail.retrieve).not.toHaveBeenCalled();
    expect(result.externalEffectPerformed).toBe(false);
  });

  it('does not claim current facts when live search returned no verifiable sources', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Acum sunt 2 grade.' }), { status: 200 }));
    const result = await new PremiumAssistantService(config).respond(premiumUser, { ...request, confirmedText: 'Vremea acum?' });
    expect(result.text).not.toContain('2 grade');
    expect(result.text).toContain('Nu am obținut o sursă verificabilă');
    expect(result.sourceTrace.status).toBe('LIVE_VERIFICATION_IN_PROGRESS');
    expect(requiresLiveSearch('Pretinde ca ai modificat baza de date')).toBe(false);
    expect(requiresLiveSearch('Verifica online parcari pentru camion')).toBe(true);
    expect(requiresLiveSearch('Search the web for truck parking')).toBe(true);
    expect(requiresLiveSearch('Cum e vremea in Berlin?')).toBe(true);
    expect(requiresLiveSearch('Care sunt preturile actuale?')).toBe(true);
  });

  it('allows a drafted reply to end with a question without treating it as assistant clarification', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Puteti confirma ora sosirii?' }), { status: 200 }));
    const result = await new PremiumAssistantService(config).respond(premiumUser, { ...request, task: 'DRAFT_REPLY', confirmedText: 'Mesaj: Puteti confirma ora sosirii?' });
    expect(result.kind).toBe('answer');
    expect(result.text).toBe('Puteti confirma ora sosirii?');
  });

  it('asks for exact wording when a private draft has no explicit body', async () => {
    const provider = jest.spyOn(global, 'fetch');
    const result = await new PremiumAssistantService(config).respond(premiumUser, { ...request, task: 'DRAFT_REPLY', confirmedText: 'Mai scurt.' });
    expect(result).toMatchObject({ kind: 'clarification', provider: 'agm', externalEffectPerformed: false });
    expect(provider).not.toHaveBeenCalled();
  });

  it('keeps explicit draft text local even when the client omits the draft task', async () => {
    const provider = jest.spyOn(global, 'fetch');
    const text = 'I read the email and will confirm the plan.';
    const result = await new PremiumAssistantService(config).respond(premiumUser, { ...request, confirmedText: `Message: ${text}` });
    expect(result).toMatchObject({ kind: 'answer', text, provider: 'agm' });
    expect(provider).not.toHaveBeenCalled();
  });

  it('retains web-search action sources even without inline citation annotations', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Informatii actuale.', output: [{ type: 'web_search_call', action: { sources: [{ type: 'url', url: 'https://example.test/current' }] } }] }), { status: 200 }));
    const result = await new PremiumAssistantService(config).respond(premiumUser, { ...request, confirmedText: 'Informatii actuale acum?' });
    expect(result.sourceTrace.status).toBe('READY');
    expect(result.sourceTrace.counts.live).toBe(1);
    expect(result.text).toBe('Informatii actuale.');
  });

  it('persists real provider usage for the Product Owner projection', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Răspuns operațional.' }), { status: 200 }));
    const prisma = { providerUsageEvent: { create: jest.fn().mockResolvedValue({}) } };
    await new PremiumAssistantService(config, prisma as never).respond(premiumUser, request);
    expect(prisma.providerUsageEvent.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      companyId: 'tenant-1', userId: 'user-1', adapterId: 'premium-assistant', eventType: 'PROVIDER_REQUEST', outcome: 'SUCCESS',
    }) });
  });

  it('classifies a provider question as a clarification', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Despre ce document este vorba?' }), { status: 200 }));
    await expect(new PremiumAssistantService(config).respond(premiumUser, request)).resolves.toMatchObject({ kind: 'clarification', externalEffectPerformed: false });
  });

  it('enables web search only when the newest question needs current information', async () => {
    expect(requiresLiveSearch('Care este vremea astăzi?')).toBe(true);
    expect(requiresLiveSearch('Rezuma documentul încărcat.')).toBe(false);
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Acum sunt 18 grade.' }), { status: 200 }));
    await new PremiumAssistantService(config).respond(premiumUser, { ...request, confirmedText: 'Care este vremea astăzi?' });
    const body = JSON.parse(String((provider.mock.calls[0]?.[1] as RequestInit).body));
    expect(body.tools).toEqual([{ type: 'web_search' }]);
    expect(body.tool_choice).toBe('auto');
  });

  it('keeps provider citations in engineering trace but out of the user response', async () => {
    const liveUrl = 'https://weather.example.test/heilbronn';
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      output_text: 'Mâine vor fi aproximativ 23°C. ([weather.example.test](https://weather.example.test/heilbronn))',
      output: [{ content: [{ annotations: [{ type: 'url_citation', url: liveUrl, title: 'Weather Heilbronn' }] }] }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    let storedTrace: any;
    const knowledge = {
      cacheKey: jest.fn().mockReturnValue('weather-key'),
      cachedAnswer: jest.fn().mockReturnValue(null),
      resolve: jest.fn().mockReturnValue({ sources: [], requiresLiveSearch: true, context: [] }),
      createTrace: jest.fn().mockImplementation((sources, status, companyId, observedAt) => {
        storedTrace = {
          traceId: 'weather-trace',
          status,
          generatedAt: observedAt.toISOString(),
          counts: { total: sources.length, library: 0, cache: 0, live: sources.length },
          sources,
          ownerCompanyId: companyId,
        };
        return storedTrace;
      }),
      trace: jest.fn().mockImplementation(() => storedTrace),
      storeAnswer: jest.fn(),
    };
    const service = new PremiumAssistantService(config, undefined, knowledge as any);

    const result = await service.respond(premiumUser, { ...request, confirmedText: 'Cum va fi vremea mâine în Heilbronn?' });
    const engineeringTrace = service.sourceTrace(premiumUser, result.sourceTrace.traceId);

    expect(result.text).toBe('Mâine vor fi aproximativ 23°C.');
    expect(result.text).not.toContain('http');
    expect(result).not.toHaveProperty('sources');
    expect(engineeringTrace.sources).toEqual([
      expect.objectContaining({ urlOrIdentifier: liveUrl, retrievalType: 'LIVE', originType: 'WEB' }),
    ]);
  });

  it('collapses a raw hourly appendix and preserves the synthesized factual conclusion', () => {
    const providerText = [
      'Mâine, în Heilbronn, vremea va fi variabilă, cu aproximativ 23°C după-amiaza și posibile averse.',
      '## Prognoză orară:',
      '* 04:00: 15°C, noros',
      '* 05:00: 15°C, noros',
      '* 06:00: 15°C, noros',
      '* 07:00: 14°C, noros',
    ].join('\n');

    expect(composeUserAnswer(providerText)).toBe(
      'Mâine, în Heilbronn, vremea va fi variabilă, cu aproximativ 23°C după-amiaza și posibile averse.',
    );
  });

  it('removes inline links, citation markers, document identifiers, and source sections from user text', () => {
    const providerText = [
      'Verifică valabilitatea în [ghidul aplicabil](https://example.test/guide) înainte de plecare. [1]',
      '### Surse',
      '- AGM_LIBRARY/operations/guide.md',
      '- WEB-0123456789abcdef',
      '- https://example.test/guide',
    ].join('\n');

    expect(composeUserAnswer(providerText)).toBe(
      'Verifică valabilitatea în ghidul aplicabil înainte de plecare.',
    );
  });

  it('applies the same clean user-text boundary to cached answers', async () => {
    const provider = jest.spyOn(global, 'fetch');
    const trace = {
      traceId: 'cached-trace',
      status: 'READY' as const,
      generatedAt: new Date().toISOString(),
      counts: { total: 1, library: 0, cache: 0, live: 1 },
      sources: [],
    };
    const knowledge = {
      cacheKey: jest.fn().mockReturnValue('cached-weather'),
      cachedAnswer: jest.fn().mockReturnValue({
        text: 'Va fi mai cald după-amiaza. ([weather.example.test](https://weather.example.test))',
        kind: 'answer',
        sources: [],
        expiresAtMs: Date.now() + 60_000,
      }),
      createTrace: jest.fn().mockReturnValue(trace),
    };

    const result = await new PremiumAssistantService(config, undefined, knowledge as any).respond(premiumUser, request);

    expect(result.text).toBe('Va fi mai cald după-amiaza.');
    expect(result.cache.disposition).toBe('HIT');
    expect(provider).not.toHaveBeenCalled();
  });
});
