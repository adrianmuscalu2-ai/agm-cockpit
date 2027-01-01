import { AuthorityControlPlaneService } from '../src/authority-control-plane/authority-control-plane.service';
import { evaluateWriteBoundary, scopeContains, scopesOverlap } from '../src/authority-control-plane/authority-scope';
import { authorityScopeSeed } from '../src/authority-control-plane/premium-network.seed';

const ctx = { companyId: 'fixture', userId: 'test', roles: [], requestId: 'test', correlationId: 'fixture' };
const agentId = 'premium.recovery-executor';
const input = { executionKey: 'fixture', runbookId: 'rb', authorityLeaseId: 'lease', fencingToken: 5,
  mandateId: 'mandate', decisionId: 'decision', actions: ['telemetry.refresh'] };
const command = 'recovery.runbook.execute';
const write = { leaseId: 'lease', epoch: 2, fencingToken: 5, scopeId: 'premium.recovery', command };

function fixture() {
  const lease = { ...write, id: 'lease', mandateId: 'mandate', decisionId: 'decision', agentId,
    state: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), writeSet: [command], resourceSelectors: [] };
  const book = { id: 'rb', runbookKey: 'premium.telemetry.refresh', version: 1, allowedScopeId: write.scopeId,
    allowedActions: input.actions, parameterSchema: { additionalProperties: false },
    preconditions: ['valid-authority-chain', 'guardian-boundary-intact'] };
  const row = { componentId: 'fixture', reportedStatus: 'ONLINE', observedAt: '2026-12-19T10:00:00.000Z' };
  const db = {
    authorityLease: { findFirst: jest.fn().mockResolvedValue(lease) },
    authorityMandate: { findFirst: jest.fn().mockResolvedValue({ id: 'mandate', agentId }) },
    authorityDecision: { findFirst: jest.fn().mockResolvedValue({ id: 'decision', mandateId: 'mandate' }) },
    recoveryRunbook: { findFirst: jest.fn().mockResolvedValue(book) },
    authorityAuditJournal: { create: jest.fn() },
    recoveryExecution: { findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(({data}) => ({...data, id: 'fixture'})), update: jest.fn(({data}) => ({...data, ...input, requestedActions: input.actions})) },
    componentHeartbeat: { findMany: jest.fn().mockResolvedValue([{...row, lastSeenAt: new Date(row.observedAt)}]) },
    $executeRaw: jest.fn(), $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  const service = new AuthorityControlPlaneService(db as never, {} as never, {} as never, {} as never);
  const probe = jest.fn().mockResolvedValue([row]);
  Object.assign(service, {recordRuntimeCapabilityProbes: probe});
  return {service, db, lease, probe};
}

describe('Cockpit authority boundaries and recovery with synthetic storage', () => {
  it('retains every seed scope and its segment ancestry', () => {
    expect(authorityScopeSeed.length).toBeGreaterThan(1);
    for (const {scopeId, parentScopeId} of authorityScopeSeed) {
      expect(scopeContains(scopeId, scopeId.toUpperCase())).toBe(true);
      expect(scopeContains(scopeId, scopeId + '.child')).toBe(true);
      expect(scopeContains(scopeId, scopeId + '-adjacent')).toBe(false);
      if (parentScopeId) expect(scopeContains(parentScopeId, scopeId)).toBe(true);
    }
    expect(scopesOverlap('premium.recovery','premium.recovery2')).toBe(false);
    expect(scopesOverlap('premium.recovery.x','premium.recovery')).toBe(true);
  });
  it.each(['', ' ', '.', '.premium.recovery','premium..recovery','premium.recovery.', 'premium.recovery..child', 'premium.recovery bad'])('refuses malformed scope %j', scope => {
    expect(scopeContains(scope, write.scopeId)).toBe(false);
    expect(scopeContains('premium', scope)).toBe(false);
  });
  it('rejects invalid time and does not widen a nested grant', () => {
    const {lease} = fixture();
    expect(evaluateWriteBoundary({...lease, expiresAt: new Date(NaN)}, write)).toBe('AUTHORITY_LEASE_EXPIRED');
    expect(scopeContains('premium.recovery','premium')).toBe(false);
  });
  it('records a rejected sibling without blocking an eligible child', async () => {
    const {service, db} = fixture();
    await expect(service.validateWrite({...write,scopeId:'premium.recoveryOther'},ctx)).rejects.toThrow('DOMAIN_BOUNDARY_VIOLATION');
    expect(db.authorityAuditJournal.create).toHaveBeenCalledWith({data:expect.objectContaining({eventType:'WRITE_BOUNDARY_REJECTED',outcome:'REJECTED'})});
    await expect(service.validateWrite({...write,scopeId:'premium.recovery.telemetry'},ctx)).resolves.toMatchObject({admitted:true});
    expect(db.authorityLease.findFirst).toHaveBeenCalledWith({where:{id:write.leaseId,companyId:ctx.companyId}});
  });
  it.each([
    [{state:'SUSPENDED'},'STALE_AUTHORITY_STATE'],[{state:'REVOKED'},'STALE_AUTHORITY_STATE'],
    [{expiresAt:new Date(0)},'AUTHORITY_LEASE_EXPIRED'],[{epoch:3},'STALE_FENCING_TOKEN'],
    [{fencingToken:6},'STALE_FENCING_TOKEN'],[{scopeId:'premium.rec'},'DOMAIN_BOUNDARY_VIOLATION'],
    [{writeSet:[]},'COMMAND_OUTSIDE_WRITE_SET']
  ] as const)('rechecks authority at the transactional boundary %j', async (change,reason) => {
    const {service,db,lease,probe}=fixture();
    db.authorityLease.findFirst.mockResolvedValueOnce(lease).mockResolvedValueOnce(lease).mockResolvedValueOnce({...lease,...change});
    await expect(service.executeRecovery(input,ctx)).rejects.toThrow(reason);
    expect(db.recoveryExecution.create).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
  });
  it('rejects a mandate revoked before the transaction can write', async () => {
    const {service,db,probe}=fixture();
    db.authorityMandate.findFirst.mockResolvedValueOnce({id:'mandate',agentId}).mockResolvedValueOnce(null);
    await expect(service.executeRecovery(input,ctx)).rejects.toThrow('RECOVERY_AUTHORITY_NO_LONGER_VALID');
    expect(db.recoveryExecution.create).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
  });
  it('quarantines uncertain work rather than retrying the effect', async () => {
    const {service,db,probe}=fixture();
    db.recoveryExecution.findUnique.mockResolvedValue({...input,requestedActions:input.actions,status:'RUNNING'});
    await expect(service.executeRecovery(input,ctx)).rejects.toThrow('RECOVERY_EXECUTION_NOT_VERIFIED');
    expect(probe).not.toHaveBeenCalled();
  });
  it('returns a verified receipt on retry without repeating the effect', async () => {
    const {service,db,probe}=fixture();
    const receipt=await service.executeRecovery(input,ctx);
    expect(receipt.status).toBe('COMPLETED');
    db.recoveryExecution.findUnique.mockResolvedValue(receipt);
    await expect(service.executeRecovery(input,ctx)).resolves.toEqual(receipt);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(db.recoveryExecution.create).toHaveBeenCalledTimes(1);
  });
});
