import assert from 'node:assert/strict';
import { runMandateContinuously, type ContinuityStep } from '../src/mandate-continuity';

const executed: string[] = [];
const steps: ContinuityStep<string>[] = [
  ...(['backend-gate-wiring', 'recovery-execute', 'execute-inspector'].map((task) => ({ decision: { action: 'CONTINUE' as const, realBlocker: false as const, taskRemaining: true as const }, task }))),
  { decision: { action: 'TERMINATE', state: 'PASS' } },
];
const terminal = await runMandateContinuously(async () => steps.shift(), async (task) => { executed.push(task); });
assert.deepEqual(executed, ['backend-gate-wiring', 'recovery-execute', 'execute-inspector']);
assert.equal(terminal, 'PASS');
console.log('MANDATE_CONTINUITY_FAIL_TEST: CONTINUE executed remaining tasks; RETURN_TO_USER forbidden: PASS');
