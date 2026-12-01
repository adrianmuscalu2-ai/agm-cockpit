import assert from 'node:assert/strict';
import {
  assertMandateEnd, assertMandateStart, assertSessionStart, calculateFinalVerdict,
  validateMandateStart, validateSessionStart,
  type MandateEndRecord, type MandateStartRecord, type SessionStartRecord,
} from '../src/mandatory-session-mandate-lifecycle';

const session: SessionStartRecord = {
  sessionId: 'session-test-001', protocolVersion: 'AGM_MANDATORY_SESSION_MANDATE_PROTOCOL',
  protocolRead: true, archiveInterrogated: true, librariansActivated: true,
  currentBaselineLoaded: true, canonicalSourcesLoaded: true, actorMatrixLoaded: true,
  worktreeRegistryLoaded: true, activeIncidentsLoaded: true, openMandatesLoaded: true,
  riskKnowledgeAvailable: true, sessionAuthorized: true,
};
const start: MandateStartRecord = {
  mandateId: 'mandate-test-001', mandateRegistered: true, archiveSearchComplete: true,
  librarianHandoffComplete: true, precedentsLoaded: true, canonicalSourcesVerified: true,
  actorsVerified: true, worktreeVerified: true, dependencyReview: true,
  riskPrecheck: 'ALLOW_WITH_CONDITIONS', snapshot: true, executionAuthorized: true,
};
const end: MandateEndRecord = {
  finalVerdictInput: { technicalResult: 'PASS', validatorResult: 'PASS', riskPostReview: 'ALLOW', governanceStatus: 'PASS', recoveryEvidence: 'PASS', candidateIdentityVerified: true, requiredEvidencePersisted: true },
  technicalResult: 'PASS', validatorResult: 'PASS', riskPostReview: 'ALLOW', finalVerdict: 'PASS',
  registriesUpdated: true, archiveUpdated: true, candidateStatus: 'VALIDATED',
  worktreeStatus: 'CLEAN', openBlockers: [], nextAction: 'NONE', mandateClosed: true,
};

// A/B: session protocol and archive are mandatory.
assert.equal(validateSessionStart({ ...session, protocolRead: false }).allowed, false);
assert.equal(validateSessionStart({ ...session, archiveInterrogated: false }).allowed, false);
// C/D/E: librarian, canonical-source and Risk precheck gates fail closed.
assert.equal(validateMandateStart({ ...start, librarianHandoffComplete: false }).allowed, false);
assert.equal(validateMandateStart({ ...start, canonicalSourcesVerified: false }).allowed, false);
assert.equal(validateMandateStart({ ...start, riskPrecheck: 'BLOCK' }).allowed, false);
// F: Risk BLOCK denies execution; G: an authorized mandate may continue.
assert.throws(() => assertMandateStart({ ...start, riskPrecheck: 'BLOCK' }), /MANDATE_EXECUTION_NOT_AUTHORIZED/);
assert.doesNotThrow(() => assertMandateStart(start));
// H/I: technical and validator PASS do not create a final PASS without post-review.
assert.notEqual(calculateFinalVerdict({ technicalResult: 'PASS', validatorResult: 'REVIEW_REQUIRED', riskPostReview: 'ALLOW', governanceStatus: 'PASS', recoveryEvidence: 'PASS', candidateIdentityVerified: true, requiredEvidencePersisted: true }), 'PASS');
assert.notEqual(calculateFinalVerdict({ technicalResult: 'PASS', validatorResult: 'PASS', riskPostReview: 'REVIEW_REQUIRED', governanceStatus: 'PASS', recoveryEvidence: 'PASS', candidateIdentityVerified: true, requiredEvidencePersisted: true }), 'PASS');
// J: Risk post-review BLOCK has final authority.
assert.equal(calculateFinalVerdict({ technicalResult: 'PASS', validatorResult: 'PASS', riskPostReview: 'BLOCK', governanceStatus: 'PASS', recoveryEvidence: 'PASS', candidateIdentityVerified: true, requiredEvidencePersisted: true }), 'BLOCK');
// K/L/M: inventory is represented by closure records; unregistered work is not closed.
assert.equal(validateMandateStart({ ...start, worktreeVerified: false }).allowed, false);
assert.equal(validateMandateStart({ ...start, mandateRegistered: false }).allowed, false);
assert.throws(() => assertMandateEnd({ ...end, archiveUpdated: false }), /MANDATE_NOT_CLOSED/);
assert.throws(() => assertMandateEnd({ ...end, finalVerdictInput: { ...end.finalVerdictInput, riskPostReview: 'BLOCK' }, finalVerdict: 'PASS' }), /FINAL_VERDICT_NOT_DERIVED/);
// N: complete lifecycle may close.
assert.doesNotThrow(() => assertSessionStart(session));
assert.doesNotThrow(() => assertMandateEnd(end));
console.log('Mandatory session and mandate lifecycle A-N: PASS');
