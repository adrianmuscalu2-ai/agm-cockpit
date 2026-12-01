/**
 * CHIEF MONITORING INSPECTOR EXECUTOR
 *
 * Aggregates real-time health verdicts from MON-001…MON-012 without re-probing.
 * Generates TurnAgentRuntimeEvent for EventStore integration.
 *
 * Design: APPROVED
 * Implementation: v1 (incident side effects disabled)
 * Scope: Aggregate MON sources → Verdict → Event → TURN
 */

import { operationFreshness, type OperationFreshness, type OperationSnapshot } from './operations-health';

export type { OperationSnapshot } from './operations-health';

type AgentRuntimeLifecycle = 'STARTED' | 'WORKING' | 'COMPLETED' | 'FAILED' | 'BLOCKED';

export type AgentRuntimeEventInput = {
  eventId: string;
  mandateId: string;
  agentId: string;
  dossierId: string;
  lifecycle: AgentRuntimeLifecycle;
  sequence: number;
  occurredAt: string;
  evidenceRef: string;
  outputRef?: string;
  evidenceHash?: string;
  detail: string;
};

export type ChiefInspectorVerdict = 'HEALTHY' | 'DEGRADED' | 'FAILED' | 'UNKNOWN';

export interface ChiefInspectorMonitorSnapshot {
  monitorId: string;
  status: 'HEALTHY' | 'DEGRADED' | 'FAILED' | 'UNKNOWN';
  freshness: OperationFreshness | 'FRESH' | 'AGING';
  timestamp: Date;
  reason?: string;
}

export interface ChiefInspectorExecution {
  executionId: string;
  correlationId: string;
  startedAt: Date;
  completedAt?: Date;
  duration?: number;

  verdict: ChiefInspectorVerdict;
  monitors: ChiefInspectorMonitorSnapshot[];
  evidenceRefs: string[];
  incidentsCandidates: string[];
}

/**
 * Execute Chief Inspector verification cycle.
 * Aggregates existing MON snapshots without duplicate probing.
 */
export function executeChiefInspection(
  snapshots: Map<string, OperationSnapshot>
): ChiefInspectorExecution {
  const startedAt = new Date();
  const executionId = `chief-${startedAt.getTime()}-${crypto.randomUUID().slice(0, 8)}`;
  const correlationId = crypto.randomUUID();

  const monitors: ChiefInspectorMonitorSnapshot[] = [];

  // 1. READ and CORRELATE existing snapshots
  for (const [monitorId, snapshot] of snapshots) {
    const freshness = operationFreshness(snapshot);

    // NO TELEMETRY → UNKNOWN
    if (freshness === 'UNKNOWN') {
      monitors.push({
        monitorId,
        status: 'UNKNOWN',
        freshness: 'UNKNOWN',
        timestamp: snapshot.checkedAt || startedAt,
        reason: 'No fresh telemetry'
      });
      continue;
    }

    // STALE → UNKNOWN
    if (freshness === 'STALE') {
      monitors.push({
        monitorId,
        status: 'UNKNOWN',
        freshness: 'STALE',
        timestamp: snapshot.checkedAt,
        reason: `Data stale (${Math.round((Date.now() - snapshot.checkedAt.getTime()) / 1000)}s old)`
      });
      continue;
    }

    // FRESH evidence → map to verdict
    const statusMap: Record<string, 'HEALTHY' | 'DEGRADED' | 'FAILED' | 'UNKNOWN'> = {
      'ONLINE': 'HEALTHY',
      'READY': 'HEALTHY',
      'DEGRADED': 'DEGRADED',
      'OFFLINE': 'FAILED',
      'UNKNOWN': 'UNKNOWN',
      'NOT VERIFIED': 'UNKNOWN',
      'NOT CONFIGURED': 'UNKNOWN',
      'NOT APPLICABLE': 'UNKNOWN',
      'NOT IMPLEMENTED': 'UNKNOWN'
    };

    monitors.push({
      monitorId,
      status: statusMap[snapshot.status] || 'UNKNOWN',
      freshness,
      timestamp: snapshot.checkedAt,
      reason: snapshot.reason ?? snapshot.lastFailureReason ?? undefined
    });
  }

  // 2. AGGREGATE verdict
  const failed = monitors.filter(m => m.status === 'FAILED');
  const degraded = monitors.filter(m => m.status === 'DEGRADED');
  const unknown = monitors.filter(m => m.status === 'UNKNOWN');
  const healthy = monitors.filter(m => m.status === 'HEALTHY');

  let verdict: ChiefInspectorVerdict;
  if (unknown.length === monitors.length) {
    verdict = 'UNKNOWN';  // All data stale/missing
  } else if (failed.length > 0) {
    verdict = 'FAILED';   // Critical failures present
  } else if (degraded.length > 0 || unknown.length > 0) {
    verdict = 'DEGRADED'; // Some degradation
  } else {
    verdict = 'HEALTHY';  // All healthy
  }

  const completedAt = new Date();
  const duration = completedAt.getTime() - startedAt.getTime();

  return {
    executionId,
    correlationId,
    startedAt,
    completedAt,
    duration,
    verdict,
    monitors,
    evidenceRefs: Array.from(snapshots.entries())
      .map(([id, snap]) => `mon-${id}-${snap.checkedAt.getTime()}`)
      .sort(),
    incidentsCandidates: [
      ...failed.map(m => `CRITICAL-${m.monitorId}`),
      ...degraded.map(m => `DEGRADED-${m.monitorId}`)
    ]
  };
}

/**
 * Generate TurnAgentRuntimeEvent for execution start.
 */
export function createCheckStartedEvent(
  execution: ChiefInspectorExecution
): AgentRuntimeEventInput {
  return {
    eventId: crypto.randomUUID(),
    mandateId: `chief-${execution.executionId}`,
    agentId: 'chief-monitoring-inspector',
    dossierId: `chief-dossier-${execution.executionId}`,
    lifecycle: 'STARTED' as AgentRuntimeLifecycle,
    sequence: 1,
    occurredAt: execution.startedAt.toISOString(),
    evidenceRef: 'chief-inspection-initiated',
    detail: 'Chief Inspector started verification cycle for MON-001…MON-012'
  };
}

/**
 * Generate TurnAgentRuntimeEvent for execution completion.
 */
export function createCheckCompletedEvent(
  execution: ChiefInspectorExecution
): AgentRuntimeEventInput {
  const healthy = execution.monitors.filter(m => m.status === 'HEALTHY').length;
  const total = execution.monitors.length;

  return {
    eventId: crypto.randomUUID(),
    mandateId: `chief-${execution.executionId}`,
    agentId: 'chief-monitoring-inspector',
    dossierId: `chief-dossier-${execution.executionId}`,
    lifecycle: 'COMPLETED' as AgentRuntimeLifecycle,
    sequence: 2,
    occurredAt: execution.completedAt?.toISOString() || new Date().toISOString(),
    evidenceRef: `chief-inspection-result-${execution.verdict}`,
    outputRef: `chief-report-${execution.executionId}.json`,
    detail: `Verdict: ${execution.verdict} · Healthy: ${healthy}/${total} · Duration: ${execution.duration}ms`
  };
}

/**
 * Generate TurnAgentRuntimeEvent for execution blocked.
 */
export function createCheckBlockedEvent(
  executionId: string,
  reason: string
): AgentRuntimeEventInput {
  const startedAt = new Date();

  return {
    eventId: crypto.randomUUID(),
    mandateId: `chief-${executionId}`,
    agentId: 'chief-monitoring-inspector',
    dossierId: `chief-dossier-${executionId}`,
    lifecycle: 'BLOCKED' as AgentRuntimeLifecycle,
    sequence: 1,
    occurredAt: startedAt.toISOString(),
    evidenceRef: 'mon-sources-unavailable',
    detail: `Chief Inspector cannot execute: ${reason}`
  };
}

/**
 * Idempotency helper: Generate stable eventId for duplicate detection.
 * Uses executionId for uniqueness per run.
 */
export function generateExecutionId(baseTimestamp: Date = new Date()): string {
  return `chief-${baseTimestamp.getTime()}-${crypto.randomUUID().slice(0, 8)}`;
}
