export const releasePhases = [
  'CANDIDATE',
  'DEPLOYMENT',
  'RUNTIME_VERIFY',
  'AUTHORITY_CERTIFY',
  'ANDROID_VERIFY',
  'OWNER_APPROVAL',
  'PUBLISHED',
] as const;

export type ReleasePhase = typeof releasePhases[number];
export type ReleaseArtifact = {
  readonly kind: 'api-image' | 'web-image' | 'android-aab' | 'android-apk';
  readonly sha256: string;
  readonly sourceSha: string;
};
export type CanonicalReleaseManifest = {
  readonly contract: 'agm-canonical-release-manifest.v1';
  readonly runId: string;
  readonly attempt: number;
  readonly sourceSha: string;
  readonly phase: ReleasePhase;
  readonly artifacts: readonly ReleaseArtifact[];
  readonly rollbackRevision: string;
  readonly authorityActions: readonly string[];
  readonly ownerApprovals: readonly string[];
};

const allowedTransitions: Record<ReleasePhase, readonly ReleasePhase[]> = {
  CANDIDATE: ['DEPLOYMENT'],
  DEPLOYMENT: ['RUNTIME_VERIFY'],
  RUNTIME_VERIFY: ['AUTHORITY_CERTIFY', 'ANDROID_VERIFY'],
  AUTHORITY_CERTIFY: ['ANDROID_VERIFY'],
  ANDROID_VERIFY: ['OWNER_APPROVAL'],
  OWNER_APPROVAL: ['PUBLISHED'],
  PUBLISHED: [],
};

export function transitionRelease(
  manifest: CanonicalReleaseManifest,
  next: ReleasePhase,
): CanonicalReleaseManifest {
  if (!allowedTransitions[manifest.phase].includes(next)) {
    throw new Error(`RELEASE_INVALID_TRANSITION:${manifest.phase}->${next}`);
  }
  return { ...manifest, phase: next };
}

export function validateCanonicalReleaseManifest(
  manifest: CanonicalReleaseManifest,
): { valid: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!/^[a-f0-9]{40,64}$/i.test(manifest.sourceSha)) missing.push('SOURCE_SHA');
  if (!manifest.runId.trim()) missing.push('RUN_ID');
  if (!manifest.artifacts.length) missing.push('ARTIFACTS');
  if (!manifest.rollbackRevision.trim()) missing.push('ROLLBACK_REVISION');
  if (manifest.phase === 'PUBLISHED') {
    if (!manifest.ownerApprovals.includes('FINAL_PUBLICATION')) missing.push('OWNER_FINAL_PUBLICATION');
    if (!manifest.ownerApprovals.includes('ANDROID_RELEASE')) missing.push('OWNER_ANDROID_RELEASE');
  }
  return { valid: missing.length === 0, missing };
}
