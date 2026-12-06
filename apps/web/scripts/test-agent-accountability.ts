import assert from 'node:assert/strict';
import { agentGovernanceRegistry } from '../src/agent-governance.registry';
import { agentRoleContracts, authorizeDutyExecution, canonicalAgentId, detectRoleDrift, dutyState, latestDutyReceipt, recordDutyReceipt, roleContractFor, validateRoleContract, type DutyExecutionReceipt } from '../src/agent-accountability';
import { evaluateIncidentTruth } from '../src/incident-truth';
import { renderAgentRuntimeSnapshot, type AgentRuntimeAccountabilitySnapshot } from '../src/agent-runtime-accountability';

assert.equal(canonicalAgentId('architecture-inspector'), 'architecture-guardian');
assert.equal(canonicalAgentId('version-custodian'), 'version-guardian');
assert.equal(canonicalAgentId('mentor'), 'agent-mentor');
const contractIds = new Set(agentRoleContracts.map((contract) => contract.agentId));
assert.ok([...new Set(agentGovernanceRegistry.map((agent) => canonicalAgentId(agent.id)))].every((agentId) => contractIds.has(agentId)));
for (const persistentId of ['rescue', 'agm-central-librarian', 'p3-safe-observer', 'chief-monitoring-inspector']) assert.ok(contractIds.has(persistentId));
assert.ok(agentRoleContracts.every((contract) => validateRoleContract(contract).length === 0));
assert.equal(roleContractFor('agent-qa'), undefined, 'QA must remain an independent role per mandate, not an artificial permanent agent.');

const storageMap = new Map<string, string>();
const storage = { getItem: (key: string) => storageMap.get(key) ?? null, setItem: (key: string, value: string) => void storageMap.set(key, value) } as Storage;
assert.equal(dutyState(undefined), 'UNKNOWN / NO CURRENT EVIDENCE', 'Registry identity without a receipt must never become ACTIVE.');
const contract = roleContractFor('monitor-browser')!;
const receipt: DutyExecutionReceipt = { agentId: 'monitor-browser', roleContractVersion: contract.roleContractVersion, mandateId: 'test-monitor-browser', trigger: 'PERIODIC_CHECK', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), source: ['controlled origin probe'], coverage: 'browser route', result: 'PASS', evidenceRef: 'evidence:test', freshness: 'CURRENT', openResponsibility: 'NONE', escalation: 'NONE', validator: 'chief-monitoring-inspector', executedActions: ['observe', 'verify', 'record'] };
recordDutyReceipt(receipt, storage);
assert.equal(dutyState(receipt), 'DUTY VERIFIED');
const fixedNow = new Date('2026-12-06T12:00:00.000Z');
const fixedReceipt = { ...receipt, startedAt: '2026-12-06T11:59:50.000Z', completedAt: '2026-12-06T11:59:55.000Z' };
assert.equal(dutyState(fixedReceipt, fixedNow), 'DUTY VERIFIED');
assert.equal(dutyState({ ...fixedReceipt, completedAt: '2026-12-06T12:00:01.000Z' }, fixedNow), 'UNKNOWN / NO CURRENT EVIDENCE', 'A future receipt cannot establish current evidence.');
assert.equal(dutyState({ ...fixedReceipt, startedAt: '2026-12-06T11:59:56.000Z' }, fixedNow), 'UNKNOWN / NO CURRENT EVIDENCE', 'Completion before execution cannot establish current evidence.');
assert.equal(dutyState({ ...fixedReceipt, result: 'FAIL', completedAt: '2026-12-06T12:00:01.000Z' }, fixedNow), 'FAILED', 'An explicit failure must not be hidden by clock skew.');
const skewedStorageMap = new Map<string, string>();
const skewedStorage = { getItem: (key: string) => skewedStorageMap.get(key) ?? null, setItem: (key: string, value: string) => void skewedStorageMap.set(key, value) } as Storage;
const failedReceipt = { ...fixedReceipt, mandateId: 'clock-failure', result: 'FAIL' as const };
recordDutyReceipt(failedReceipt, skewedStorage);
recordDutyReceipt({ ...fixedReceipt, mandateId: 'clock-future', completedAt: '2026-12-06T12:00:01.000Z' }, skewedStorage);
assert.equal(dutyState(latestDutyReceipt('monitor-browser', skewedStorage, fixedNow), fixedNow), 'FAILED', 'A future PASS must not hide a current failure.');
recordDutyReceipt({ ...fixedReceipt, mandateId: 'clock-reversed', startedAt: '2026-12-06T11:59:59.000Z', completedAt: '2026-12-06T11:59:58.000Z' }, skewedStorage);
assert.equal(dutyState(latestDutyReceipt('monitor-browser', skewedStorage, fixedNow), fixedNow), 'FAILED', 'A reversed PASS must not hide a current failure.');
const drift = { ...receipt, executedActions: ['restart services'] };
assert.equal(latestDutyReceipt('monitor-browser', storage)?.mandateId, receipt.mandateId, 'Duty receipt must survive a storage-backed restart/reload.');
assert.equal(dutyState({ ...receipt, result: 'FAIL', freshness: 'UNKNOWN' }), 'FAILED', 'An explicit failed check must not be hidden by unavailable-source freshness.');
assert.match(detectRoleDrift(drift).join(','), /FORBIDDEN_ACTION/);
assert.equal(dutyState(drift), 'ROLE DRIFT');
assert.equal(authorizeDutyExecution('monitor-browser', 'PERIODIC_CHECK', ['observe']).agentId, 'monitor-browser');
assert.throws(() => authorizeDutyExecution('monitor-browser', 'PERIODIC_CHECK', ['restart services']), /ROLE_DRIFT_BLOCKED.*FORBIDDEN_ACTION/);
assert.throws(() => authorizeDutyExecution('monitor-browser', 'DEPLOYMENT', ['observe']), /ROLE_DRIFT_BLOCKED.*UNAUTHORIZED_TRIGGER/);

assert.equal(evaluateIncidentTruth({}).state, 'UNKNOWN / NOT CHECKED');
assert.equal(evaluateIncidentTruth({ attemptedAt: new Date().toISOString(), failure: 'API unavailable' }).state, 'INCIDENT DATA UNAVAILABLE');
assert.equal(evaluateIncidentTruth({ attemptedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), coverage: 'COMPLETE', activeRecords: 0 }).state, 'NO ACTIVE INCIDENTS');
assert.equal(evaluateIncidentTruth({ attemptedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), coverage: 'COMPLETE', activeRecords: 2 }).state, 'ACTIVE INCIDENT');
assert.equal(evaluateIncidentTruth({ attemptedAt: new Date().toISOString(), checkedAt: new Date(Date.now() - 90_001).toISOString(), coverage: 'COMPLETE', activeRecords: 0 }).state, 'UNKNOWN / NOT CHECKED');

const runtimeSnapshot: AgentRuntimeAccountabilitySnapshot = {
  contractVersion: 'agent-runtime-accountability.v2',
  generatedAt: new Date().toISOString(),
  agents: [{
    identity: 'premium.architecture-inspector', responsibility: 'Independent validation', executable: 'YES', mandate: 'PROVEN', mandateId: 'mandate-secondary',
    declaredOperational: true, operationalDeclaration: 'ACTIVE_AUTHORITY_MANDATE', authorizationSource: 'AUTHORITY_MANDATE',
    trigger: 'INSPECTOR_FAILURE', executionCondition: 'ON_FAILURE', lastExecution: new Date().toISOString(), lastResult: 'COMPLETED',
    executionEventId: 'runtime-secondary',
    outputRef: 'urn:output:secondary', executionEvidenceRef: 'EventStore:secondary', validation: 'PROVEN', validator: 'premium.architecture-inspector',
    validationEvidenceRef: 'AuthorityAuditJournal:secondary', lastValidation: new Date().toISOString(), freshness: 'CURRENT', freshnessWindowSeconds: 90, status: 'ACTIVE', statusSource: 'IDENTITY_MANDATE_EXECUTION_EVIDENCE_VALIDATION_ENGINE',
    reason: 'Full chain proven.', openResponsibilities: [], failover: 'PROVEN',
  }],
  fleet: { total: 1, healthy: 1, degraded: 0, failed: 0, noTelemetry: 0, standby: 0 },
  operationalFleet: { total: 1, active: 1, degraded: 0, failed: 0, noTelemetry: 0, mandateNotDemonstrated: 0, inactive: 0 },
  inspector: {
    primaryInspector: 'premium.release-inspector', primaryStatus: 'COMPLETED', secondaryInspector: 'premium.architecture-inspector', secondaryStatus: 'COMPLETED',
    activeValidator: 'premium.architecture-inspector', mandateTransferred: true, transferReason: 'PRIMARY_INSPECTOR_FAILED', transferredAt: new Date().toISOString(),
    lastValidation: new Date().toISOString(), transferEvidenceRef: 'AuthorityAuditJournal:transfer', status: 'PASS', controlStatus: 'PRIMARY_RECOVERED_FAILOVER_PROVEN', primaryRecovered: true, failoverPreserved: true,
  },
  incidents: { open: 0, inspectorFailureIncident: null, controlCoverageIncident: null },
  verdict: { controlSystem: 'PASS', overallOperationalState: 'PASS', agentAccountability: 'PASS', inspectorFailover: 'PASS', controlCoverage: 'COMPLETE', falseActive: 0, unexplainedDegraded: 0, unexplainedStandby: 0, expiredRuntimeEvidence: 0, noTelemetry: 0, failed: 0, mandateNotDemonstrated: 0, primaryRecovered: true, openIncidents: 0, finalAgentRuntimePass: 'PASS' },
};
const runtimeMarkup = renderAgentRuntimeSnapshot(runtimeSnapshot);
for (const required of [
  'OVERALL OPERATIONAL STATE',
  'CONTROL SYSTEM',
  'AGENT ACCOUNTABILITY',
  'INSPECTOR FAILOVER',
  'CONTROL COVERAGE',
  'FALSE ACTIVE',
  'UNEXPLAINED DEGRADED',
  'NO TELEMETRY - ACTIVE MANDATES',
  'UNEXPLAINED STANDBY',
  'EXPIRED RUNTIME EVIDENCE',
  'MANDATE NOT DEMONSTRATED - OPERATIONAL',
  'Mandated operational fleet',
  'FINAL AGENT RUNTIME PASS',
  'premium.release-inspector',
  'premium.architecture-inspector',
  'PRIMARY_INSPECTOR_FAILED',
  'AuthorityAuditJournal:transfer',
  'EventStore:secondary',
]) assert.ok(runtimeMarkup.includes(required), `Runtime TURN markup must expose ${required}.`);
assert.equal((runtimeMarkup.match(/data-runtime-status="ACTIVE"/g) ?? []).length, 1);
assert.ok(runtimeMarkup.includes('data-inspector-failover="PASS"'));

console.log('Agent accountability, role drift and incident truth contracts: PASS');
