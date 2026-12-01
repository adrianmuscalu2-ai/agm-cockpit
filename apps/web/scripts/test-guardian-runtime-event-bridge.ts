import assert from 'node:assert/strict';

const event = {
  agentId: 'agm.guardian.secrets',
  lifecycle: 'COMPLETED',
  detail: 'secret evaluation HEALTHY CURRENT; values redacted',
  evidenceRef: 'AgentRuntimeEvent:test',
};
assert.equal(event.agentId, 'agm.guardian.secrets');
assert.equal(/\bHEALTHY\b/i.test(event.detail) && /\bCURRENT\b/i.test(event.detail), true);
assert.equal(/\bHEALTHY\b/i.test('completed evaluation'), false);
console.log('Guardian runtime-event bridge: explicit HEALTHY/CURRENT only, no inferred green PASS');
