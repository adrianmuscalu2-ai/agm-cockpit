/**
 * MON-011 Continuous Telemetry Contract v1
 *
 * DESIGN PRINCIPLE:
 * MON-011 is NOT a second monitoring engine.
 * It extends OPS-003 (operations-health.ts) infrastructure as a background daemon.
 *
 * ARCHITECTURE:
 * OperationSnapshot (existing) → TelemetryPoint (new aggregation) → MON-011 Collector → Storage
 *
 * GOVERNANCE:
 * MON-011 observes, collects, timestamps, aggregates, records, alerts.
 * MON-011 does NOT remediate, deploy, modify governance, or make decisions.
 *
 * STATUS: Draft for Architecture Guardian review
 * OWNER: Release & Operations (OPS-003 module)
 * IMPLEMENTATION: NEXA (agent-codex)
 */

/**
 * Monitor Self-Health Heartbeat
 * Each MON agent reports every cycle: can I reach my target?
 */
export type MonitorHeartbeat = {
  monitorId: string;                    // MON-001…MON-012
  reportedAt: Date;                     // When monitor sent this heartbeat
  lastProbeAt: Date;                    // When last probe attempt was made
  probesSucceededThisCycle: number;     // Count of successful probes this 60s cycle
  probesFailedThisCycle: number;        // Count of failed probes this 60s cycle
  targetReachable: boolean;              // Can connect to target? (not: is target healthy, but: can reach it)
  monitorStatus: 'operational' | 'degraded' | 'offline';  // Monitor itself's health
  reason?: string;                      // Why degraded/offline (e.g., "auth failed", "network unreachable")
};

/**
 * Distinction: Target vs Monitor
 *
 * SCENARIO 1: Target DOWN, Monitor OK
 *   - targetReachable: false
 *   - monitorStatus: 'operational'
 *   - snapshot.status: DEGRADED/OFFLINE
 *   - Display: "API is OFFLINE · Monitor is working"
 *
 * SCENARIO 2: Monitor DOWN, Target Unknown
 *   - targetReachable: false (or heartbeat STALE > 90s)
 *   - monitorStatus: 'offline'
 *   - snapshot.status: UNKNOWN
 *   - Display: "Monitor MON-003 is offline · API status unknown"
 *
 * SCENARIO 3: Target DEGRADED, Monitor OK
 *   - targetReachable: true
 *   - monitorStatus: 'operational'
 *   - snapshot.status: DEGRADED
 *   - Display: "API is DEGRADED · Monitor healthy"
 *
 * SCENARIO 4: Both DEGRADED
 *   - targetReachable: true (barely)
 *   - monitorStatus: 'degraded'
 *   - snapshot.status: DEGRADED
 *   - Display: "API is DEGRADED · Monitor also degraded (slow probes)"
 */

/**
 * Extended OperationSnapshot with heartbeat
 *
 * COMPATIBILITY:
 * - Existing OperationSnapshot (from operations-health.ts) is UNCHANGED
 * - heartbeat field is OPTIONAL (backward compatible)
 * - TCC rendering ignores heartbeat if absent
 * - MON-011 collector adds heartbeat field when available
 */
export type OperationSnapshotWithHeartbeat = {
  // Existing fields (unchanged from operations-health.ts:40-54)
  status: 'ONLINE' | 'READY' | 'DEGRADED' | 'OFFLINE' | 'UNKNOWN' | 'NOT CONFIGURED' | 'NOT APPLICABLE' | 'NOT IMPLEMENTED' | 'NOT VERIFIED';
  checkedAt: Date;
  latencyMs: number | null;
  changedAt: Date;
  freshness: 'LIVE' | 'STALE' | 'UNKNOWN' | 'OFFLINE';
  outcome?: 'HTTP_STATUS' | 'TIMEOUT' | 'TRANSPORT_ERROR' | 'RUNTIME_VALIDATION' | 'STALE' | 'NOT_AVAILABLE';
  httpStatus?: number | null;
  effectiveUrl?: string;
  lastSuccessAt?: Date | null;
  confirmedOffline?: boolean;
  reason?: string | null;
  lastFailureAt?: Date | null;
  lastFailureReason?: string | null;

  // NEW FIELD (MON-011 addition)
  heartbeat?: MonitorHeartbeat;
};

/**
 * TelemetryPoint: Atomic unit of telemetry
 *
 * One TelemetryPoint = one snapshot from one MON in one cycle
 * MON-011 collects these into batches for aggregation
 */
export type TelemetryPoint = {
  id: string;                           // UUID for traceability
  monitorId: string;                    // MON-001…MON-012
  snapshot: OperationSnapshotWithHeartbeat;
  collectedAt: Date;                    // When MON-011 collected this (timestamp for archival)
  batchId?: string;                     // MON-011 batch identifier (for grouping)
  sourceSystem: 'OPS-003' | 'MON-011';  // Who collected it
};

/**
 * MON-011 Collector Configuration
 *
 * PRINCIPLE: Rate limiting is NOT hardcoded (60s global).
 * Each MON can have different cadence if operational requirements demand it.
 */
export type Mon011ProbeConfig = {
  monitorId: string;
  enabled: boolean;
  probeIntervalMs?: number;             // Override global interval (default: operationsHealthPollIntervalMs)
  timeoutMs?: number;                   // Probe timeout (default: 5000)
  freshnessThresholdMs?: number;        // When stale (default: operationFreshnessLimitMs)
  maxConcurrentProbes?: number;         // Rate limiting per monitor
};

/**
 * MON-011 Storage Boundary
 *
 * NOT DECIDED YET (Task #8 will clarify).
 * This contract defines what MON-011 COLLECTS, not where it persists.
 */
export type TelemetryStorageBoundary = {
  // HOT TELEMETRY (live data, real-time)
  // - Last 2 hours of snapshots
  // - In-memory cache or browser localStorage
  // - Used by TCC for live rendering
  // - Cleared on new session (acceptable)
  hotRetentionMs: 7_200_000;             // 2 hours (design constant)

  // AGGREGATED TELEMETRY (summaries, trends)
  // - Hourly aggregates (median latency, error rate, etc.)
  // - Server-side storage (PostgreSQL)
  // - Used for historical analysis
  // - Retention: TBD by Release & Operations
  aggregatedRetention: 'TBD' | '7d' | '30d' | '90d' | 'permanent';

  // INCIDENT / AUDIT EVIDENCE
  // - Correlation between MON alerts and incidents
  // - Owned by Chronicler (AGM archive)
  // - Retention: Permanent (governance requirement)
  auditRetention: 'permanent';

  // TIMESTAMP TRACEABILITY
  // - Every TelemetryPoint must have checkedAt + collectedAt
  // - Every storage write must have timestamp
  // - Enable forensics: "what did we know at 15:30?"
};

/**
 * MON-011 Freshness Contract
 *
 * REUSES existing freshness logic from operations-health.ts
 * NO NEW PARALLEL MECHANISM
 */
export type TelemetryFreshnessState = 'FRESH' | 'AGING' | 'STALE' | 'UNKNOWN';

export function evaluateFreshness(
  checkedAt: Date,
  now: Date = new Date(),
  agingThresholdMs: number = 90_000 * 0.5,      // Half of stale threshold (~45s)
  staleThresholdMs: number = 90_000,
): TelemetryFreshnessState {
  if (!checkedAt) return 'UNKNOWN';
  const age = now.getTime() - checkedAt.getTime();
  if (age < agingThresholdMs) return 'FRESH';
  if (age < staleThresholdMs) return 'AGING';
  return 'STALE';
}

/**
 * MON Registry Reconciliation
 *
 * Task #2 Infrastructure Reuse Report stated:
 * "8 MON agents configured (MON-001…008, MON-012)"
 *
 * Analysis reveals:
 * - 8 agents explicitly defined in operations-health.json
 * - MON-009 (UI LIVE) referenced but not in JSON
 * - MON-010 (Incidents) referenced but not in JSON
 * - MON-011 (Telemetry) does not exist
 * - MON-012 (Security) exists in JSON
 *
 * CLARIFICATION: MON REGISTRY
 */
export const monitoringAgentsInScope: Record<string, {
  id: string;
  code: string;
  status: 'ACTIVE' | 'STATIC' | 'PLANNED' | 'INACTIVE';
  description: string;
}> = {
  'MON-001': {
    id: 'server-primary',
    code: 'MON-001',
    status: 'ACTIVE',
    description: 'Server Principal · HTTP health/live probe',
  },
  'MON-002': {
    id: 'server-backup',
    code: 'MON-002',
    status: 'STATIC',
    description: 'Server Backup · Static NOT VERIFIED (backup system not live)',
  },
  'MON-003': {
    id: 'api',
    code: 'MON-003',
    status: 'ACTIVE',
    description: 'API · HTTP health/ready probe',
  },
  'MON-004': {
    id: 'browser',
    code: 'MON-004',
    status: 'ACTIVE',
    description: 'Browser Client · Self-origin HTTP probe',
  },
  'MON-005': {
    id: 'android',
    code: 'MON-005',
    status: 'ACTIVE',
    description: 'Android Client · Component heartbeat (requires auth)',
  },
  'MON-006': {
    id: 'ai',
    code: 'MON-006',
    status: 'ACTIVE',
    description: 'AI Provider · HTTP dependency check (translationProvider)',
  },
  'MON-007': {
    id: 'databases',
    code: 'MON-007',
    status: 'ACTIVE',
    description: 'PostgreSQL Database · HTTP dependency check',
  },
  'MON-008': {
    id: 'cloudflare-public',
    code: 'MON-008',
    status: 'ACTIVE',
    description: 'Cloudflare / Public Routes · External HTTP probe',
  },
  'MON-009': {
    id: 'ui-live',
    code: 'MON-009',
    status: 'STATIC',
    description: 'UI LIVE Audit · Static (last audit status, not live probe)',
  },
  'MON-010': {
    id: 'incidents',
    code: 'MON-010',
    status: 'ACTIVE',
    description: 'Incident Journal · Registry sync (implicit, can be formalized)',
  },
  'MON-011': {
    id: 'telemetry-daemon',
    code: 'MON-011',
    status: 'PLANNED',
    description: 'Continuous Telemetry Collector · Background daemon (THIS CONTRACT)',
  },
  'MON-012': {
    id: 'security',
    code: 'MON-012',
    status: 'ACTIVE',
    description: 'Secret & Credentials Guardian · HTTP guardian evaluator (requires auth)',
  },
};

/**
 * MON-011 COLLECTOR CONTRACT
 *
 * DEFINITION:
 * MON-011 is a background daemon that:
 * - Collects snapshots from MON-001…MON-010, MON-012
 * - Decorates with heartbeat metadata
 * - Timestamps for traceability
 * - Batches for efficiency
 * - Hands off to storage (TBD)
 * - Alerts on state changes (via existing MonitoringEvent)
 *
 * MON-011 DOES NOT:
 * - Probe independently (reuses MON-001…010 probes)
 * - Make remediation decisions
 * - Modify governance registry
 * - Deploy or change Production
 * - Validate its own findings
 */
export const mon011TelemetryCollectorContract = {
  id: 'MON-011',
  name: 'Continuous Telemetry Daemon',
  version: 'mon-011.v1',
  mode: 'background-daemon',

  // POLLING CONFIGURATION
  defaultProbeIntervalMs: 60_000,        // 60s poll cycle (from operationsHealthPollIntervalMs)
  probeTimeoutMs: 5_000,                 // 5s timeout per probe (from checkSource)
  freshnessThresholdMs: 90_000,          // 90s stale threshold (from operationFreshnessLimitMs)

  // CONCURRENCY & RATE LIMITING
  maxConcurrentProbes: 10,               // Do not overwhelm network (configurable)
  batchIntervalMs: 30_000,               // Batch results every 30s

  // MONITORED SOURCES
  monitoredAgents: ['MON-001', 'MON-002', 'MON-003', 'MON-004', 'MON-005', 'MON-006', 'MON-007', 'MON-008', 'MON-010', 'MON-012'],
  // Note: MON-009 (UI LIVE) is static; MON-011 is self-definition

  // HEARTBEAT PROTOCOL
  heartbeatReportingIntervalMs: 60_000,  // MON agents report heartbeat every 60s
  heartbeatStaleThresholdMs: 90_000,     // MON heartbeat STALE after 90s

  // GOVERNANCE BOUNDARIES
  capabilities: ['OBSERVE', 'COLLECT', 'TIMESTAMP', 'AGGREGATE', 'RECORD', 'ALERT'],
  restrictions: ['NO_REMEDIATE', 'NO_DEPLOY', 'NO_GOVERNANCE_MUTATIONS', 'NO_SELF_VALIDATION', 'NO_PRODUCTION_CHANGES'],

  // STORAGE (BOUNDARY ONLY — NOT IMPLEMENTATION)
  storageBoundary: {
    hotRetention: 2 * 60 * 60 * 1000,    // 2 hours
    aggregatedRetention: 'TBD_BY_RELEASE_OPS',
    auditRetention: 'permanent',
  },

  // DEPENDENCIES
  dependsOn: ['OPS-003', 'operations-health.ts', 'MonitoringEvent contract', 'incident-journal'],
  integrations: {
    probeScheduling: 'FROM operations-health.ts (runHealthCycle)',
    freshnesCalculation: 'FROM operations-health.ts (operationFreshness)',
    incidentCorrelation: 'FROM operations-health-incidents.ts (operationsHealthEvent)',
    uiRendering: 'TO turn-command-center.view.ts (renderRealStatusBoard)',
  },

  // OWNERSHIP
  owner: 'Release & Operations (OPS-003)',
  implementer: 'NEXA (agent-codex)',
  guardian: 'Chief Inspector (read-only oversight)',
  approver: 'Architecture Guardian',

  // OUTPUT CONTRACT
  outputs: {
    telemetryPoints: 'TelemetryPoint[]',
    alerts: 'MonitoringEvent[] (to incident journal)',
    uiSnapshots: 'OperationSnapshotWithHeartbeat[] (to TCC)',
  },
};

/**
 * ARCHITECTURE GUARDIAN CHECKLIST
 *
 * For Architecture Guardian review:
 * ✅ No parallel monitoring engine (reuses OPS-003)
 * ✅ OperationSnapshot backward compatible (heartbeat optional)
 * ✅ Governance boundaries explicit (observe/collect/alert only)
 * ✅ Storage boundary defined (not implemented)
 * ✅ MON registry reconciled (12 agents documented)
 * ✅ Rate limiting configurable (not hardcoded)
 * ✅ Timestamp traceability throughout
 * ✅ Zero Production mutations
 * ✅ Zero governance registry changes
 *
 * RECOMMENDATION:
 * [ ] ACCEPT — Ready for implementation
 * [ ] ACCEPT WITH CHANGES — Minor adjustments needed
 * [ ] REJECT — Architectural concerns (specify)
 */

/**
 * NEXT STEPS (OUT OF SCOPE FOR THIS CONTRACT)
 *
 * Task #5: Collector Runtime Implementation
 * - Implement Mon011Collector class with start/stop/pause
 * - Integrate with existing runHealthCycle
 *
 * Task #6: Monitor Heartbeat Protocol
 * - Each MON agent extends with heartbeat reporting
 * - Heartbeat collection in MON-011 daemon
 *
 * Task #7: Data Freshness Tracking
 * - Expose FRESH/AGING/STALE/UNKNOWN states to TCC
 * - Operator-visible freshness timestamps
 *
 * Task #8: Storage & Retention Design
 * - Decide server-side persistence (PostgreSQL? Redis?)
 * - Define aggregation logic (hourly summaries)
 * - Retention SLA (Release Ops decision)
 */
