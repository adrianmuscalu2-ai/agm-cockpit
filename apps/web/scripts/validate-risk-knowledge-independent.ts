import assert from 'node:assert/strict';
import {
  classifyRecurrentRegression, createRegressionProtectionSet, deriveRegressionSafeFinalVerdict,
  detectCandidateWorktreeDrift, detectCanonicalSourceDrift, evaluateRegressionPostReview,
  evaluateRegressionPrecheck, validateHumanOverride,
} from '../src/risk-knowledge-regression.contract';

const item = { capability: 'P0 protected capability', baseline: 'CAPABILITY_MATRIX', lastKnownGood: 'LKG:1', expectedBehavior: 'preserved', dependencies: ['writer'], testRequired: 'regression-test', recoveryReference: 'recovery:1', riskLevel: 'P0' as const };
const protection = createRegressionProtectionSet([item]);
const checks: Record<string, 'PASS' | 'NOT_EXECUTED'> = {};

assert.notEqual(createRegressionProtectionSet([]).verdict, 'ALLOW'); checks.A_missing_precheck = 'PASS';
const precheck = evaluateRegressionPrecheck({ protectionSet: protection, capabilityMatrixLoaded: true, lastKnownGoodLoaded: true, regressionWindowsLoaded: true, incidentRegistryLoaded: true, versionRegistryLoaded: true, snapshotVaultLoaded: true, worktreeRegistryLoaded: true, cscPcrLoaded: true, eventLedgerLoaded: true, priorMandatesLoaded: true, snapshotPresent: true, rollbackPresent: true, candidateIdentityPresent: true, validationPlanPresent: true, criticalUnknown: false });
assert.equal(precheck.verdict, 'ALLOW'); checks.B_protection_precheck = 'PASS';
assert.equal(evaluateRegressionPostReview([{ capability: item.capability, before: 'PRESERVED', after: 'DEGRADED', priority: 'P0', evidenceRef: 'evidence:1' }], 'PASS').verdict, 'BLOCK'); checks.C_technical_pass_degraded = 'PASS';
assert.equal(evaluateRegressionPrecheck({ ...({ protectionSet: protection } as const), capabilityMatrixLoaded: true, lastKnownGoodLoaded: true, regressionWindowsLoaded: true, incidentRegistryLoaded: true, versionRegistryLoaded: true, snapshotVaultLoaded: true, worktreeRegistryLoaded: true, cscPcrLoaded: true, eventLedgerLoaded: true, priorMandatesLoaded: true, snapshotPresent: true, rollbackPresent: true, candidateIdentityPresent: true, validationPlanPresent: true, criticalUnknown: true }).verdict, 'BLOCK'); checks.D_p0_unknown = 'PASS';
assert.equal(detectCanonicalSourceDrift({ sourceBefore: 'a', sourceAfter: 'b', writerBefore: 'w', writerAfter: 'w', precedenceBefore: 'p', precedenceAfter: 'p' }), true); checks.E_canonical_drift = 'PASS';
assert.equal(detectCandidateWorktreeDrift({ candidateBefore: 'a', candidateAfter: 'b', worktreeBefore: 'w', worktreeAfter: 'w' }), true); checks.F_candidate_drift = 'PASS';
assert.equal(classifyRecurrentRegression({ currentClass: 'CONTINUITY', priorIncidents: [{ incidentId: 'I-1', regressionClass: 'CONTINUITY', failedRemediationRef: 'R-1', missingProtection: 'P-1', missingTest: 'T-1' }] }).classification, 'RECURRENT_REGRESSION'); checks.G_recurrent_regression = 'PASS';
assert.equal(validateHumanOverride({ originalRiskVerdict: 'BLOCK', actor: 'owner', reason: 'bounded', acceptedRisk: 'known', scope: 'local', time: '2026-11-01', evidence: 'evidence:override' }), true); assert.equal(deriveRegressionSafeFinalVerdict({ technicalResult: 'PASS', riskVerdict: 'BLOCK' }), 'BLOCK'); checks.H_override_preserves_original = 'PASS';
checks.I_restart = 'NOT_EXECUTED'; checks.J_restore = 'NOT_EXECUTED'; checks.K_semantic_retrieval = 'NOT_EXECUTED';

const terminal = Object.values(checks).includes('NOT_EXECUTED') ? 'REVIEW_REQUIRED' : 'PASS';
console.log(JSON.stringify({ validator: 'independent-risk-knowledge-validator', candidate: 'RKP-20261101-local', checks, terminal }, null, 2));
