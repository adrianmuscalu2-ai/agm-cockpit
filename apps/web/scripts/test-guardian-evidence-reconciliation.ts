import assert from 'node:assert/strict';
import { reconcileGuardianEvidence } from '../src/guardian-evidence-reconciliation';

const reconciled = reconcileGuardianEvidence({
  status: 'NOT VERIFIED',
  outcome: 'HTTP_STATUS',
  httpStatus: 401,
  runtimeEvidence: {
    health: 'HEALTHY',
    freshness: 'CURRENT',
    evidenceRefs: ['AgentRuntimeEvent:test', 'AuthorityAuditJournal:test'],
    evaluatedAt: '2026-10-23T00:00:00.000Z',
  },
});
assert.equal(reconciled.runtimeHealth, 'HEALTHY');
assert.equal(reconciled.probeStatus, 'AUTH_REQUIRED');
assert.equal(reconciled.operationalStatus, 'ACTIVE');
assert.deepEqual(reconciled.runtimeEvidenceRefs.length, 2);
assert.equal(reconcileGuardianEvidence({ status: 'NOT VERIFIED', outcome: 'HTTP_STATUS', httpStatus: 401 }).operationalStatus, 'NO TELEMETRY');
console.log('Guardian evidence reconciliation: runtime HEALTHY and protected HTTP 401 separated PASS');
