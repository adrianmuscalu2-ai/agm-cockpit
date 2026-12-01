import { createHash } from 'node:crypto';

export const RECOVERY_RESULT_CONTRACT = 'recovery-execution.verified.v1';
export type RecoveryObservation = { componentId: string; reportedStatus: string; observedAt: string };

export function recoveryOutputHash(observations: readonly RecoveryObservation[]) {
  // PostgreSQL JSONB may reorder object keys. Hash a stable field sequence,
  // not the serializer's incidental property order.
  return createHash('sha256').update(JSON.stringify(observations.map(row => [row.componentId, row.reportedStatus, row.observedAt]))).digest('hex');
}

/** Legacy COMPLETED records are retained, but are not execution receipts. */
export function isVerifiedRecovery(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  const value = result as Record<string, unknown>;
  if (value.contract !== RECOVERY_RESULT_CONTRACT || value.outcome !== 'PASS'
    || value.action !== 'telemetry.refresh' || value.persistenceVerified !== true
    || !Array.isArray(value.observations) || value.observations.length === 0) return false;
  const observations = value.observations as RecoveryObservation[];
  if (observations.some(row => !row || typeof row.componentId !== 'string'
    || !['ONLINE', 'DEGRADED'].includes(row.reportedStatus)
    || typeof row.observedAt !== 'string' || !Number.isFinite(Date.parse(row.observedAt)))) return false;
  return new Set(observations.map(row => row.componentId)).size === observations.length
    && value.outputHash === recoveryOutputHash(observations);
}
