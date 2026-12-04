import assert from 'node:assert/strict';
import {
  transitionRelease,
  validateCanonicalReleaseManifest,
  type CanonicalReleaseManifest,
} from '../src/release-lifecycle.ts';

const manifest: CanonicalReleaseManifest = {
  contract: 'agm-canonical-release-manifest.v1',
  runId: 'release-isolated-20261204',
  attempt: 1,
  sourceSha: 'd8f54d6cb9d21c4e5df2e28edb8e505fa0750d2f',
  phase: 'CANDIDATE',
  artifacts: [{ kind: 'api-image', sha256: 'a'.repeat(64), sourceSha: 'd8f54d6cb9d21c4e5df2e28edb8e505fa0750d2f' }],
  rollbackRevision: 'd8f54d6cb9d21c4e5df2e28edb8e505fa0750d2f',
  authorityActions: ['C1-NAMED-AUTHORIZATION', 'C4-ISOLATED-FIRST'],
  ownerApprovals: [],
};

assert.equal(validateCanonicalReleaseManifest(manifest).valid, true);
assert.throws(() => transitionRelease(manifest, 'PUBLISHED'), /RELEASE_INVALID_TRANSITION/);
let candidate = transitionRelease(manifest, 'DEPLOYMENT');
candidate = transitionRelease(candidate, 'RUNTIME_VERIFY');
candidate = transitionRelease(candidate, 'AUTHORITY_CERTIFY');
candidate = transitionRelease(candidate, 'ANDROID_VERIFY');
candidate = transitionRelease(candidate, 'OWNER_APPROVAL');
assert.equal(validateCanonicalReleaseManifest({ ...candidate, phase: 'PUBLISHED' }).valid, false);
candidate = { ...candidate, ownerApprovals: ['FINAL_PUBLICATION', 'ANDROID_RELEASE'] };
candidate = transitionRelease(candidate, 'PUBLISHED');
assert.equal(validateCanonicalReleaseManifest(candidate).valid, true);
console.log('Canonical release lifecycle: PASS');
