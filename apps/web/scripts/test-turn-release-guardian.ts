import assert from 'node:assert/strict';
import { evaluateTurnRelease } from '../src/turn-release-guardian';

const base = {
  version: 'VC61', artifact: 'app-release.apk · SHA-256 abc', source: 'source: recorded',
  status: 'PARTIAL' as const, physicalStatus: 'PARTIAL' as const,
  incidentIds: ['AGM-INC-20261023-ANDROID-FUNCTION-REPEAT'], evidenceRefs: ['backup fizic PASS'],
};

assert.equal(evaluateTurnRelease(base).verdict, 'BLOCK');
assert.ok(evaluateTurnRelease({ ...base, status: 'PASS', physicalStatus: 'PARTIAL' }).reasons.includes('PASS_WITHOUT_PHYSICAL_EVIDENCE'));
assert.ok(evaluateTurnRelease({ ...base, artifact: 'NECONSEMNAT' }).reasons.includes('ARTIFACT_IDENTITY_MISSING'));
assert.equal(evaluateTurnRelease({ ...base, status: 'PASS', physicalStatus: 'PASS', backupEvidence: true, retestEvidence: true }).verdict, 'ALLOW');
assert.ok(evaluateTurnRelease({ ...base, unresolvedRegressions: true }).reasons.includes('UNRESOLVED_REGRESSIONS'));
assert.ok(evaluateTurnRelease({ ...base, criticalOpenIncident: true }).reasons.includes('CRITICAL_OPEN_INCIDENT'));
console.log('Turn Release Guardian negative/positive gate: PASS');
