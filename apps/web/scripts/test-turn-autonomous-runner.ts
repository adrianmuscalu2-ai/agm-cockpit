import assert from 'node:assert/strict';
import { AuthRequiredAutomationError, BlockedAutomationError, RetryableAutomationError, TurnAutonomousRunner } from '../src/turn-autonomous-runner';

function memoryStore() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
}

const store = memoryStore();
assert.throws(() => new TurnAutonomousRunner(store, 'missing-protocol', { mandateId: 'missing', approvedBy: 'test-owner', authority: 'local-read-only', sessionStart: {} } as never), /SESSION_EXECUTION_NOT_AUTHORIZED/);
let retries = 0;
const calls: string[] = [];
const mandate = { mandateId: 'test-mandate-v1', approvedBy: 'test-owner', authority: 'local-read-only', sessionStart: {
  sessionId: 'session-test-runner', protocolVersion: 'AGM_MANDATORY_SESSION_MANDATE_PROTOCOL',
  protocolRead: true, archiveInterrogated: true, librariansActivated: true, currentBaselineLoaded: true,
  canonicalSourcesLoaded: true, actorMatrixLoaded: true, worktreeRegistryLoaded: true,
  activeIncidentsLoaded: true, openMandatesLoaded: true, riskKnowledgeAvailable: true, sessionAuthorized: true,
}, protocol: {
  version: 'AGM_Protocol_Operational_Autonom_v1.0' as const,
  source: 'https://app.agmcockpit.com/operations/AGM_Protocol_Operational_Autonom_v1.0.txt',
  sequence: ['READ-ONLY', 'KNOWN-GOOD', 'ROOT CAUSE', 'MINIMAL PATCH', 'STATIC PASS', 'RUNTIME PASS', 'HEALTH PASS', 'STABILITY', 'RESTART TEST', 'FINAL VERDICT'],
} };
const runner = new TurnAutonomousRunner(store, 'test.autonomous-runner.v1', mandate).register([
  { taskId: 'first', executorId: 'local-inspector', run: async ({ attempt }) => { calls.push(`first:${attempt}`); return { checkpoint: 'first-done', evidenceRef: 'local:first', outputRef: 'local:first-output' }; } },
  { taskId: 'retry', executorId: 'local-inspector', dependsOn: ['first'], maxRetries: 2, run: async ({ attempt }) => { retries += 1; if (retries === 1) throw new RetryableAutomationError('temporary'); calls.push(`retry:${attempt}`); return { evidenceRef: 'local:retry' }; } },
  { taskId: 'blocked', run: async () => { throw new AuthRequiredAutomationError('TURN_ADMIN_SESSION_REQUIRED'); } },
  { taskId: 'independent', run: async () => { calls.push('independent'); return { evidenceRef: 'local:independent' }; } },
]);
assert.throws(() => new TurnAutonomousRunner(store, 'bad-protocol', { ...mandate, protocol: { ...mandate.protocol, version: 'bad' } } as never), /PROTOCOL_PREFLIGHT_REQUIRED/);
const result = await runner.run();
assert.equal(result.status, 'CONTINUE_INDEPENDENT_TASKS');
assert.equal(result.records.find((r) => r.taskId === 'retry')?.status, 'COMPLETED');
assert.equal(result.records.find((r) => r.taskId === 'first')?.mandateId, 'test-mandate-v1');
assert.equal(result.records.find((r) => r.taskId === 'first')?.evidenceRef, 'local:first');
assert.equal(result.records.find((r) => r.taskId === 'blocked')?.status, 'BLOCKED');
assert.equal(result.records.find((r) => r.taskId === 'blocked')?.blockedReason, 'AUTH_REQUIRED');
assert.ok(calls.includes('independent'));
assert.deepEqual(calls.filter((call) => call.startsWith('first')), ['first:1']);
assert.equal(retries, 2);

const restarted = new TurnAutonomousRunner(store, 'test.autonomous-runner.v1', undefined, 'TEST_ONLY').register([
  { taskId: 'first', run: async () => { throw new Error('must not duplicate completed task'); } },
  { taskId: 'retry', dependsOn: ['first'], run: async () => { throw new Error('must not duplicate completed task'); } },
  { taskId: 'blocked', run: async () => undefined },
  { taskId: 'independent', run: async () => undefined },
]);
const resumed = restarted.resumeAuthorized('blocked');
assert.equal(resumed, true);
const restartResult = await restarted.run();
assert.equal(restartResult.skipped.includes('first'), true);
assert.equal(restartResult.skipped.includes('retry'), true);
assert.equal(restartResult.records.find((r) => r.taskId === 'blocked')?.status, 'COMPLETED');

const interruptedStore = memoryStore();
interruptedStore.data.set('interrupted', JSON.stringify([{ taskId: 'task', status: 'RUNNING', attempts: 1, checkpoint: 'safe-point', updatedAt: new Date().toISOString() }]));
let recoveredCheckpoint = '';
const interrupted = new TurnAutonomousRunner(interruptedStore, 'interrupted', undefined, 'TEST_ONLY').register([{ taskId: 'task', run: async ({ checkpoint }) => { recoveredCheckpoint = checkpoint ?? ''; } }]);
const interruptedResult = await interrupted.run();
assert.equal(interruptedResult.status, 'COMPLETED');
assert.equal(recoveredCheckpoint, 'safe-point');
assert.throws(() => new TurnAutonomousRunner(store, 'unclassified'), /RUNNER_MODE_NOT_AUTHORIZED/);
assert.throws(() => new TurnAutonomousRunner(store, 'mismatched', mandate, 'TEST_ONLY'), /MANDATE_RUNNER_MODE_MISMATCH/);

console.log('Turn autonomous runner: checkpoint, retry, resume, idempotency and independent continuation PASS');
