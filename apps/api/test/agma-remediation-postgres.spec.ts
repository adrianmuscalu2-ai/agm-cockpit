import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../src/audit/audit.service';
import { CarMoverService } from '../src/car-mover/car-mover.service';
import { OpportunityIntelligenceService } from '../src/opportunity-intelligence/opportunity-intelligence.service';
import { AuthorityControlPlaneService } from '../src/authority-control-plane/authority-control-plane.service';
import { isVerifiedRecovery } from '../src/authority-control-plane/recovery-result';

// Opt-in only. An existing AGM database is never a valid test target.
const target = process.env.AGM_ISOLATED_DATABASE_URL;
if (target) {
  const url = new URL(target);
  if (url.hostname !== '127.0.0.1' || url.pathname !== '/agma_fixture' || url.username !== 'agma_fixture'
    || process.env.AGM_DISPOSABLE_POSTGRES !== 'agma-remediation-test-20261128') throw new Error('ISOLATED_TEST_TARGET_REQUIRED');
}
const isolated = target ? describe : describe.skip;

isolated('AGMa remediation on disposable PostgreSQL', () => {
  let db: PrismaClient;
  let ctx: { companyId: string; userId: string; roles: string[]; requestId: string; correlationId: string };
  let service: OpportunityIntelligenceService;
  let carMover: CarMoverService;
  beforeAll(async () => { db = new PrismaClient({ datasources: { db: { url: target } } }); await db.$connect(); });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    const company = await db.company.create({ data: { companyName: 'Disposable synthetic test', countryCode: 'DE', defaultCurrencyCode: 'EUR' } });
    ctx = { companyId: company.id, userId: randomUUID(), roles: ['OWNER', 'PREMIUM_ACCESS'], requestId: randomUUID(), correlationId: randomUUID() };
    const audit = new AuditService(db as never);
    carMover = new CarMoverService(db as never, audit);
    service = new OpportunityIntelligenceService(db as never, {} as never, carMover, audit);
  });
  const input = (overrides: Record<string, unknown> = {}) => ({ idempotencyKey: randomUUID(), channel: 'email' as const, provider: 'synthetic', pickupLocation: 'Berlin', deliveryLocation: 'Hamburg', priceAmount: 500, currencyCode: 'EUR', declaredKm: 290, vehicleType: 'car', sourceTimestamp: new Date().toISOString(), ...overrides });

  async function plan(opportunityId: string) {
    const leaseId = randomUUID(); const routeId = randomUUID();
    const route = await db.opportunityRouteAssessment.create({ data: {
      companyId: ctx.companyId, routeAssessmentId: routeId, assessmentKey: randomUUID(), version: 1, opportunityId,
      providerId: 'synthetic', authorityLeaseId: leaseId, epoch: 1, fencingToken: 1,
      distanceKm: 290, durationMinutes: 180, distanceToPickupKm: 10, repositionKm: 10, repositionMinutes: 15,
      mobilityModes: ['ROAD'], tolls: [], restrictions: [], feasible: true, sources: ['synthetic'], assumptions: [], confidence: 90,
      calculation: {}, warnings: [], inputHash: 'a'.repeat(64), validUntil: new Date(Date.now() + 60000),
    } });
    const chain = await db.opportunityChain.create({ data: { companyId: ctx.companyId, chainKey: randomUUID(), version: 1, opportunityIds: [opportunityId], routeAssessmentIds: [routeId], costAssessmentIds: [], providerId: 'synthetic', authorityLeaseId: leaseId, epoch: 1, fencingToken: 1, objective: 'test', metrics: {}, feasible: true, inputHash: 'b'.repeat(64) } });
    const verdict = await db.opportunityVerdict.create({ data: { companyId: ctx.companyId, chainId: chain.id, version: 1, classification: 'ACCEPT', reasons: [], advantages: [], risks: [], confidence: 90, freshnessStatus: 'FRESH', assumptions: [], routeAssessmentRefs: [routeId], costAssessmentRefs: [], contractVersion: 'opportunity-intelligence.v1', inputHash: 'c'.repeat(64), providerId: 'synthetic', authorityLeaseId: leaseId, epoch: 1, fencingToken: 1 } });
    return { route, chain, verdict };
  }

  it('deduplicates concurrent intake with one opportunity, intake and audit', async () => {
    const dto = input();
    const results = await Promise.all(Array.from({ length: 6 }, () => service.intake(dto, ctx)));
    expect(new Set(results.map(row => row.normalizedOpportunityId)).size).toBe(1);
    expect(await db.normalizedOpportunity.count({ where: { companyId: ctx.companyId } })).toBe(1);
    expect(await db.opportunityIntakeRecord.count({ where: { companyId: ctx.companyId } })).toBe(1);
    expect(await db.auditEvent.count({ where: { companyId: ctx.companyId, actionCode: 'OPPORTUNITY_INTAKE_RECORDED' } })).toBe(1);
  });

  it('creates one new revision under concurrency and invalidates the old route and verdict', async () => {
    const firstInput = input(); const first = await service.intake(firstInput, ctx);
    const old = await plan(first.normalizedOpportunityId!);
    const next = input({ sourceTimestamp: firstInput.sourceTimestamp, declaredKm: 350 });
    const results = await Promise.all(Array.from({ length: 4 }, () => service.intake({ ...next, idempotencyKey: randomUUID() }, ctx)));
    const rows = await db.normalizedOpportunity.findMany({ where: { companyId: ctx.companyId }, orderBy: { version: 'asc' } });
    expect(rows.map(row => [row.version, row.declaredKm, row.status])).toEqual([[1, 290, 'SUPERSEDED'], [2, 350, 'AVAILABLE']]);
    expect(new Set(results.map(row => row.normalizedOpportunityId))).toEqual(new Set([rows[1].id]));
    expect((await db.opportunityRouteAssessment.findUniqueOrThrow({ where: { id: old.route.id } })).validUntil.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await db.opportunityVerdict.findUniqueOrThrow({ where: { id: old.verdict.id } })).freshnessStatus).toBe('STALE');
    await expect(service.decide(old.verdict.id, { decisionKey: randomUUID(), decision: 'ACCEPT' }, ctx)).rejects.toThrow('OPPORTUNITY_RECALCULATION_REQUIRED');
    expect(await db.carMoverJob.count({ where: { companyId: ctx.companyId } })).toBe(0);
  });

  it('does not downgrade current facts when an older message arrives later', async () => {
    const first = await service.intake(input(), ctx);
    await service.intake(input({ declaredKm: 100, sourceTimestamp: new Date(Date.now() - 3600000).toISOString() }), ctx);
    const rows = await db.normalizedOpportunity.findMany({ where: { companyId: ctx.companyId } });
    expect(rows).toHaveLength(1); expect(rows[0].id).toBe(first.normalizedOpportunityId); expect(rows[0].declaredKm).toBe(290);
  });

  it('preserves terminal opportunities without reopening them or colliding on version 1', async () => {
    const first = await service.intake(input(), ctx);
    await db.normalizedOpportunity.update({ where: { id: first.normalizedOpportunityId! }, data: { status: 'ACCEPTED' } });
    await service.intake(input({ declaredKm: 360 }), ctx);
    const rows = await db.normalizedOpportunity.findMany({ where: { companyId: ctx.companyId } });
    expect(rows).toHaveLength(1); expect(rows[0].status).toBe('ACCEPTED'); expect(rows[0].declaredKm).toBe(290);
  });

  it('rejects a late analysis of a superseded member even if its verdict says FRESH', async () => {
    const first = await service.intake(input(), ctx);
    await service.intake(input({ declaredKm: 350 }), ctx);
    const late = await plan(first.normalizedOpportunityId!);
    expect((await service.planning(ctx))[0].verdict.freshnessStatus).toBe('STALE');
    await expect(service.decide(late.verdict.id, { decisionKey: randomUUID(), decision: 'ACCEPT' }, ctx)).rejects.toThrow('OPPORTUNITY_RECALCULATION_REQUIRED');
  });

  it('serializes concurrent acceptance and creates exactly one job with atomic audit/events', async () => {
    const first = await service.intake(input(), ctx); const candidate = await plan(first.normalizedOpportunityId!);
    const dto = { decisionKey: randomUUID(), decision: 'ACCEPT' as const };
    const results = await Promise.all(Array.from({ length: 4 }, () => service.decide(candidate.verdict.id, dto, ctx)));
    expect(new Set(results.map(row => row.decision.id)).size).toBe(1);
    expect(await db.carMoverJob.count({ where: { companyId: ctx.companyId } })).toBe(1);
    expect(await db.opportunityJobLink.count({ where: { companyId: ctx.companyId } })).toBe(1);
    expect(await db.operationalEvent.count({ where: { companyId: ctx.companyId, eventType: 'CAR_MOVER_JOB_CREATED' } })).toBe(1);
    await expect(service.decide(candidate.verdict.id, { ...dto, decision: 'REJECT' }, ctx)).rejects.toThrow('OPPORTUNITY_DECISION_IDEMPOTENCY_REUSE_MISMATCH');
  });

  it('rolls back the decision and job when job creation fails after writing', async () => {
    const first = await service.intake(input(), ctx); const candidate = await plan(first.normalizedOpportunityId!);
    const create = carMover.create.bind(carMover);
    jest.spyOn(carMover, 'create').mockImplementation(async (...args) => { await create(...args); throw new Error('injected after job write'); });
    await expect(service.decide(candidate.verdict.id, { decisionKey: randomUUID(), decision: 'ACCEPT' }, ctx)).rejects.toThrow('injected after job write');
    expect(await db.carMoverJob.count({ where: { companyId: ctx.companyId } })).toBe(0);
    expect(await db.opportunityHumanDecision.count({ where: { companyId: ctx.companyId } })).toBe(0);
    expect(await db.operationalEvent.count({ where: { companyId: ctx.companyId } })).toBe(0);
    expect(await db.auditEvent.count({ where: { companyId: ctx.companyId, actionCode: 'OPPORTUNITY_ACCEPT' } })).toBe(0);
  });

  it('cannot accept a superseded opportunity when revision races the human decision', async () => {
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const original = input({ pickupLocation: `Synthetic pickup ${iteration}` });
      const first = await service.intake(original, ctx); const candidate = await plan(first.normalizedOpportunityId!);
      const [revision, decision] = await Promise.allSettled([
        service.intake({ ...original, idempotencyKey: randomUUID(), declaredKm: 370 }, ctx),
        service.decide(candidate.verdict.id, { decisionKey: randomUUID(), decision: 'ACCEPT' }, ctx),
      ]);
      expect(revision.status).toBe('fulfilled');
      const previous = await db.normalizedOpportunity.findUniqueOrThrow({ where: { id: first.normalizedOpportunityId! } });
      const links = await db.opportunityJobLink.count({ where: { companyId: ctx.companyId, normalizedOpportunityId: previous.id } });
      if (decision.status === 'fulfilled') { expect(previous.status).toBe('ACCEPTED'); expect(links).toBe(1); }
      else { expect(previous.status).toBe('SUPERSEDED'); expect(links).toBe(0); }
    }
  });

  it('executes and verifies the existing telemetry refresh against real PostgreSQL', async () => {
    const mandate = await db.authorityMandate.create({ data: { companyId: ctx.companyId, mandateKey: randomUUID(), scopeId: 'premium.recovery', agentId: 'premium.recovery-executor', mode: 'EXECUTIVE', contractHash: 'd'.repeat(64), readSet: [], writeSet: ['recovery.runbook.execute'], resourceSelectors: [], prohibitedActions: [], approvedByUserId: ctx.userId } });
    const decision = await db.authorityDecision.create({ data: { companyId: ctx.companyId, decisionKey: randomUUID(), mandateId: mandate.id, actionType: 'RECOVERY_RUNBOOK_EXECUTION', decision: { approved: true }, decidedByUserId: ctx.userId } });
    const lease = await db.authorityLease.create({ data: { companyId: ctx.companyId, leaseKey: randomUUID(), requestId: randomUUID(), mandateId: mandate.id, decisionId: decision.id, scopeId: 'premium.recovery', agentId: 'premium.recovery-executor', providerId: 'synthetic', mode: 'EXECUTIVE', state: 'ACTIVE', epoch: 1, fencingToken: 1, readSet: [], writeSet: ['recovery.runbook.execute'], resourceSelectors: [], inheritedContractHash: 'd'.repeat(64), issuedByUserId: ctx.userId, expiresAt: new Date(Date.now() + 60000) } });
    const runbook = await db.recoveryRunbook.create({ data: { companyId: ctx.companyId, runbookKey: 'premium.telemetry.refresh', name: 'Synthetic refresh validation', allowedScopeId: 'premium.recovery', allowedActions: ['telemetry.refresh'], parameterSchema: { additionalProperties: false }, preconditions: ['valid-authority-chain', 'guardian-boundary-intact'], approvedByUserId: ctx.userId } });
    const recovery = new AuthorityControlPlaneService(db as never, {} as never, { getProviders: () => [] } as never, {} as never);
    const dto = { executionKey: randomUUID(), runbookId: runbook.id, mandateId: mandate.id, decisionId: decision.id, authorityLeaseId: lease.id, fencingToken: 1, actions: ['telemetry.refresh'] };
    const concurrent = await Promise.all(Array.from({ length: 4 }, () => recovery.executeRecovery(dto, ctx)));
    const result = concurrent[0];
    expect(new Set(concurrent.map(row => row.id)).size).toBe(1);
    expect(isVerifiedRecovery(result.result)).toBe(true);
    expect(await db.componentHeartbeat.count({ where: { companyId: ctx.companyId } })).toBeGreaterThan(0);
    expect((await recovery.executeRecovery(dto, ctx)).id).toBe(result.id);
    expect(await db.recoveryExecution.count({ where: { companyId: ctx.companyId } })).toBe(1);
    expect(await db.authorityAuditJournal.count({ where: { companyId: ctx.companyId, eventType: 'RECOVERY_RUNBOOK_COMPLETED' } })).toBe(1);
    jest.spyOn(db, '$transaction').mockRejectedValueOnce(new Error('synthetic transaction failure'));
    await expect(recovery.executeRecovery({ ...dto, executionKey: randomUUID() }, ctx)).rejects.toThrow('synthetic transaction failure');
    const activity = await (recovery as unknown as { domainActivity(companyId: string): Promise<Map<string, { status: string }>> }).domainActivity(ctx.companyId);
    expect(activity.get('premium.recovery-executor')?.status).toBe('FAIL');
    expect(isVerifiedRecovery((await db.recoveryExecution.findUniqueOrThrow({ where: { id: result.id } })).result)).toBe(true);
  });
});
