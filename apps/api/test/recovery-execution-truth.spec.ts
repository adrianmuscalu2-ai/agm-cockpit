import { AuthorityControlPlaneService } from '../src/authority-control-plane/authority-control-plane.service';
import { isVerifiedRecovery } from '../src/authority-control-plane/recovery-result';

// Isolated database double. No Nest bootstrap, credentials or external services.
function fixture() {
  const ctx = { companyId: 'synthetic-company', userId: 'synthetic-owner', roles: ['OWNER'], requestId: 'recovery-test', correlationId: 'recovery-test' };
  const dto = { executionKey: 'refresh-1', runbookId: 'runbook', mandateId: 'mandate', decisionId: 'decision', authorityLeaseId: 'lease', fencingToken: 1, actions: ['telemetry.refresh'] };
  const runbook = { id: 'runbook', runbookKey: 'premium.telemetry.refresh', version: 1, allowedScopeId: 'premium.recovery', allowedActions: ['telemetry.refresh'], status: 'APPROVED', parameterSchema: { additionalProperties: false }, preconditions: ['valid-authority-chain', 'guardian-boundary-intact'] };
  const lease = { id: 'lease', agentId: 'premium.recovery-executor', mandateId: 'mandate', decisionId: 'decision', epoch: 1, fencingToken: 1, state: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), scopeId: 'premium.recovery', writeSet: ['recovery.runbook.execute'], resourceSelectors: [] };
  const mandate = { id: 'mandate', agentId: lease.agentId, status: 'APPROVED', revokedAt: null, expiresAt: null };
  const decision = { id: 'decision', mandateId: 'mandate', status: 'APPROVED' };
  let saved: any = null;
  let heartbeats: any[] = [];
  const journal: any[] = [];
  const db: any = {
    authorityLease: { findFirst: jest.fn(async () => lease) },
    authorityMandate: { findFirst: jest.fn(async () => mandate) },
    authorityDecision: { findFirst: jest.fn(async () => decision) },
    recoveryRunbook: { findFirst: jest.fn(async () => runbook) },
    recoveryExecution: {
      findUnique: jest.fn(async () => saved),
      create: jest.fn(async ({ data }: any) => { saved = { id: 'execution', ...data }; return saved; }),
      update: jest.fn(async ({ data }: any) => { saved = { ...saved, ...data }; return saved; }),
    },
    componentHeartbeat: {
      upsert: jest.fn(async ({ create }: any) => { heartbeats.push(create); return create; }),
      findMany: jest.fn(async () => heartbeats),
    },
    authorityAuditJournal: { create: jest.fn(async ({ data }: any) => { journal.push(data); return data; }) },
    $queryRaw: jest.fn(async () => [{ result: 1 }]),
    $executeRaw: jest.fn(async () => 1),
    $transaction: jest.fn(async (work: any) => {
      const previous = saved; const previousRows = [...heartbeats]; const previousJournal = journal.length;
      try { return await work(db); }
      catch (error) { saved = previous; heartbeats = previousRows; journal.splice(previousJournal); throw error; }
    }),
  };
  // Missing providers deliberately produce DEGRADED observations. Refreshing
  // telemetry must not manufacture healthy components.
  const service = new AuthorityControlPlaneService(db, {} as never, { getProviders: () => [] } as never, {} as never);
  return { service, db, ctx, dto, runbook, lease, mandate, decision, journal, saved: () => saved };
}

describe('Recovery execution truth', () => {
  it('executes a real probe, reads persisted effects and completes only with matching evidence', async () => {
    const f = fixture();
    const result = await f.service.executeRecovery(f.dto, f.ctx);
    expect(result.status).toBe('COMPLETED');
    expect(f.db.componentHeartbeat.upsert).toHaveBeenCalled();
    expect(f.db.componentHeartbeat.findMany).toHaveBeenCalled();
    expect(isVerifiedRecovery(result.result)).toBe(true);
    expect((result.result as any).observations.every((row: any) => row.reportedStatus === 'DEGRADED')).toBe(true);
    expect(f.journal.filter(row => row.eventType === 'RECOVERY_RUNBOOK_COMPLETED')).toHaveLength(1);
    expect(f.db.componentHeartbeat.upsert.mock.calls.some(([input]: any) => input.create.componentId === 'agm.guardian.secrets')).toBe(false);
  });

  it('replays a verified receipt without executing twice', async () => {
    const f = fixture();
    const first = await f.service.executeRecovery(f.dto, f.ctx);
    const probes = f.db.componentHeartbeat.upsert.mock.calls.length;
    expect(await f.service.executeRecovery(f.dto, f.ctx)).toEqual(first);
    expect(f.db.componentHeartbeat.upsert).toHaveBeenCalledTimes(probes);
    expect(f.db.recoveryExecution.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a changed request under the same execution key', async () => {
    const f = fixture();
    await f.service.executeRecovery(f.dto, f.ctx);
    f.lease.id = 'other-lease';
    await expect(f.service.executeRecovery({ ...f.dto, authorityLeaseId: 'other-lease' }, f.ctx)).rejects.toThrow('RECOVERY_IDEMPOTENCY_REUSE_MISMATCH');
    expect(f.db.recoveryExecution.create).toHaveBeenCalledTimes(1);
  });

  it('does not accept legacy completed records as verified execution', async () => {
    const f = fixture();
    f.db.recoveryExecution.findUnique.mockResolvedValue({ ...f.dto, requestedActions: f.dto.actions, status: 'COMPLETED', result: { outcome: 'PASS', executedActions: f.dto.actions } });
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('RECOVERY_EXECUTION_NOT_VERIFIED');
    expect(f.db.componentHeartbeat.upsert).not.toHaveBeenCalled();
  });

  it('rolls back refresh and completion when persistence does not match', async () => {
    const f = fixture();
    f.db.componentHeartbeat.findMany.mockResolvedValue([]);
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('RECOVERY_PERSISTENCE_VERIFICATION_FAILED');
    expect(f.saved()).toBeNull();
    expect(f.journal.some(row => row.eventType === 'RECOVERY_RUNBOOK_COMPLETED')).toBe(false);
    expect(f.journal.some(row => row.eventType === 'RECOVERY_RUNBOOK_FAILED')).toBe(true);
  });

  it('reports executor failure without passing through arbitrary error text to the journal', async () => {
    const f = fixture();
    f.db.componentHeartbeat.upsert.mockRejectedValue(new Error('sensitive provider detail'));
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('sensitive provider detail');
    expect(f.saved()).toBeNull();
    expect(JSON.stringify(f.journal)).not.toContain('sensitive provider detail');
    expect(f.journal.some(row => row.eventType === 'RECOVERY_RUNBOOK_COMPLETED')).toBe(false);
  });

  it('rejects an approved but unsupported action before any effect', async () => {
    const f = fixture();
    f.runbook.allowedActions = ['service.restart'];
    await expect(f.service.executeRecovery({ ...f.dto, actions: ['service.restart'] }, f.ctx)).rejects.toThrow('RECOVERY_EXECUTOR_NOT_IMPLEMENTED');
    expect(f.db.$transaction).not.toHaveBeenCalled();
  });

  it('rechecks revocation at the transactional execution boundary', async () => {
    const f = fixture();
    f.db.authorityLease.findFirst.mockResolvedValueOnce(f.lease).mockResolvedValueOnce(f.lease).mockResolvedValueOnce({ ...f.lease, state: 'REVOKED' });
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('STALE_AUTHORITY_STATE');
    expect(f.db.componentHeartbeat.upsert).not.toHaveBeenCalled();
  });

  it('rejects mismatched mandate bindings', async () => {
    const f = fixture(); f.lease.mandateId = 'other';
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('RECOVERY_EXECUTOR_CHAIN_MISMATCH');
    expect(f.db.componentHeartbeat.upsert).not.toHaveBeenCalled();
  });

  it('rejects missing or tampered completion evidence', async () => {
    const f = fixture(); const result = await f.service.executeRecovery(f.dto, f.ctx);
    expect(isVerifiedRecovery({ outcome: 'PASS' })).toBe(false);
    expect(isVerifiedRecovery({ ...(result.result as object), outputHash: 'forged' })).toBe(false);
    expect(isVerifiedRecovery({ ...(result.result as object), observations: [] })).toBe(false);
  });

  it('rejects changed runbook preconditions and protected Guardian scope', async () => {
    const f = fixture(); f.runbook.preconditions.push('unimplemented-precondition');
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('RECOVERY_EXECUTOR_NOT_IMPLEMENTED');
    f.runbook.allowedScopeId = 'premium.security.secrets';
    f.lease.scopeId = 'premium.security.secrets';
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('GUARDIAN_BOUNDARY_PROTECTED');
    expect(f.db.componentHeartbeat.upsert).not.toHaveBeenCalled();
  });

  it('rejects a revoked mandate before the executor', async () => {
    const f = fixture();
    f.db.authorityMandate.findFirst.mockResolvedValueOnce(f.mandate).mockResolvedValueOnce(null);
    await expect(f.service.executeRecovery(f.dto, f.ctx)).rejects.toThrow('RECOVERY_AUTHORITY_NO_LONGER_VALID');
    expect(f.db.componentHeartbeat.upsert).not.toHaveBeenCalled();
  });
});
