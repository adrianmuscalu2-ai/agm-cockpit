import type { OperationProbeOutcome, OperationSnapshot, OperationStatus } from './operations-health';

export type GuardianRuntimeHealth = 'HEALTHY' | 'ATTENTION' | 'UNKNOWN';
export type GuardianRuntimeFreshness = 'CURRENT' | 'STALE' | 'UNKNOWN';
export type GuardianProbeStatus = 'READY' | 'AUTH_REQUIRED' | 'ERROR' | 'NOT_PROBED';

export type GuardianRuntimeEvidence = {
  health: GuardianRuntimeHealth;
  freshness: GuardianRuntimeFreshness;
  evidenceRefs: string[];
  evaluatedAt: string;
};

export type GuardianReconciliation = {
  runtimeHealth: GuardianRuntimeHealth;
  runtimeFreshness: GuardianRuntimeFreshness;
  probeStatus: GuardianProbeStatus;
  probeHttpStatus: number | null;
  runtimeEvidenceRefs: string[];
  operationalStatus: 'ACTIVE' | 'DEGRADED' | 'NO TELEMETRY' | 'FAILED';
};

export function reconcileGuardianEvidence(
  snapshot: Pick<OperationSnapshot, 'status' | 'outcome' | 'httpStatus'> & { runtimeEvidence?: GuardianRuntimeEvidence },
): GuardianReconciliation {
  const runtimeHealth = snapshot.runtimeEvidence?.health ?? 'UNKNOWN';
  const runtimeFreshness = snapshot.runtimeEvidence?.freshness ?? 'UNKNOWN';
  const probeStatus: GuardianProbeStatus = snapshot.httpStatus === 401 || snapshot.httpStatus === 403
    ? 'AUTH_REQUIRED'
    : snapshot.outcome === 'HTTP_STATUS' && snapshot.status !== 'NOT VERIFIED'
      ? 'READY'
      : snapshot.outcome
        ? 'ERROR'
        : 'NOT_PROBED';
  const runtimeCurrent = runtimeHealth !== 'UNKNOWN' && runtimeFreshness === 'CURRENT';
  const operationalStatus = runtimeCurrent
    ? runtimeHealth === 'HEALTHY' && snapshot.status !== 'DEGRADED' ? 'ACTIVE' : 'DEGRADED'
    : snapshot.status === 'OFFLINE' ? 'FAILED' : 'NO TELEMETRY';
  return {
    runtimeHealth,
    runtimeFreshness,
    probeStatus,
    probeHttpStatus: snapshot.httpStatus ?? null,
    runtimeEvidenceRefs: snapshot.runtimeEvidence?.evidenceRefs ?? [],
    operationalStatus,
  };
}

export function guardianProbeOutcome(status: number): { status: OperationStatus; outcome: OperationProbeOutcome } {
  if (status === 401 || status === 403) return { status: 'NOT VERIFIED', outcome: 'HTTP_STATUS' };
  if (status >= 200 && status < 300) return { status: 'READY', outcome: 'HTTP_STATUS' };
  return { status: 'DEGRADED', outcome: 'HTTP_STATUS' };
}
