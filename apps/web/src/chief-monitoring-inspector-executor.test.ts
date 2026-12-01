/**
 * CHIEF INSPECTOR EXECUTOR — VALIDATION TESTS
 *
 * Local validation of executor contract implementation.
 * These tests verify design requirements without EventStore integration.
 */

import {
  executeChiefInspection,
  createCheckStartedEvent,
  createCheckCompletedEvent,
  createCheckBlockedEvent,
  type ChiefInspectorExecution,
  type OperationSnapshot,
} from './chief-monitoring-inspector-executor';

// ============================================================================
// Test 1: HEALTHY verdict when all MON fresh + healthy
// ============================================================================

function testHealthyVerdict() {
  const snapshots = new Map<string, OperationSnapshot>([
    ['MON-001', {
      status: 'ONLINE',
      checkedAt: new Date(Date.now() - 30_000),  // 30s ago = FRESH
      latencyMs: 45,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: undefined
    } as OperationSnapshot],
    ['MON-003', {
      status: 'READY',
      checkedAt: new Date(Date.now() - 25_000),  // 25s ago = FRESH
      latencyMs: 62,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: undefined
    } as OperationSnapshot],
  ]);

  const result = executeChiefInspection(snapshots);

  console.log('✅ TEST 1: HEALTHY VERDICT');
  console.log(`   Verdict: ${result.verdict} (expected: HEALTHY)`);
  console.log(`   Monitors healthy: ${result.monitors.filter(m => m.status === 'HEALTHY').length}/${result.monitors.length}`);
  console.assert(result.verdict === 'HEALTHY', 'Expected HEALTHY verdict');
  console.assert(result.monitors.every(m => m.status === 'HEALTHY'), 'Expected all monitors HEALTHY');
  return result.verdict === 'HEALTHY';
}

// ============================================================================
// Test 2: DEGRADED verdict when fresh data shows degradation
// ============================================================================

function testDegradedVerdict() {
  const snapshots = new Map<string, OperationSnapshot>([
    ['MON-001', {
      status: 'ONLINE',
      checkedAt: new Date(Date.now() - 30_000),  // FRESH
      latencyMs: 45,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: undefined
    } as OperationSnapshot],
    ['MON-003', {
      status: 'DEGRADED',
      checkedAt: new Date(Date.now() - 25_000),  // FRESH
      latencyMs: 2500,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: 'High latency'
    } as OperationSnapshot],
  ]);

  const result = executeChiefInspection(snapshots);

  console.log('✅ TEST 2: DEGRADED VERDICT');
  console.log(`   Verdict: ${result.verdict} (expected: DEGRADED)`);
  console.log(`   Degraded count: ${result.monitors.filter(m => m.status === 'DEGRADED').length}`);
  console.assert(result.verdict === 'DEGRADED', 'Expected DEGRADED verdict');
  return result.verdict === 'DEGRADED';
}

// ============================================================================
// Test 3: FAILED verdict when fresh data shows critical failure
// ============================================================================

function testFailedVerdict() {
  const snapshots = new Map<string, OperationSnapshot>([
    ['MON-001', {
      status: 'OFFLINE',
      checkedAt: new Date(Date.now() - 30_000),  // FRESH
      latencyMs: null,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: 'Connection refused'
    } as OperationSnapshot],
    ['MON-003', {
      status: 'ONLINE',
      checkedAt: new Date(Date.now() - 25_000),  // FRESH
      latencyMs: 60,
      changedAt: new Date(),
      freshness: 'LIVE',
      reason: undefined
    } as OperationSnapshot],
  ]);

  const result = executeChiefInspection(snapshots);

  console.log('✅ TEST 3: FAILED VERDICT');
  console.log(`   Verdict: ${result.verdict} (expected: FAILED)`);
  console.log(`   Failed count: ${result.monitors.filter(m => m.status === 'FAILED').length}`);
  console.assert(result.verdict === 'FAILED', 'Expected FAILED verdict');
  return result.verdict === 'FAILED';
}

// ============================================================================
// Test 4: UNKNOWN verdict when all MON data stale/missing
// ============================================================================

function testUnknownVerdict() {
  const snapshots = new Map<string, OperationSnapshot>([
    ['MON-001', {
      status: 'UNKNOWN',
      checkedAt: new Date(Date.now() - 120_000),  // 120s ago = STALE
      latencyMs: null,
      changedAt: new Date(),
      freshness: 'STALE',
      reason: undefined
    } as OperationSnapshot],
    ['MON-003', {
      status: 'UNKNOWN',
      checkedAt: new Date(Date.now() - 150_000),  // 150s ago = STALE
      latencyMs: null,
      changedAt: new Date(),
      freshness: 'STALE',
      reason: undefined
    } as OperationSnapshot],
  ]);

  const result = executeChiefInspection(snapshots);

  console.log('✅ TEST 4: UNKNOWN VERDICT');
  console.log(`   Verdict: ${result.verdict} (expected: UNKNOWN)`);
  console.log(`   Unknown count: ${result.monitors.filter(m => m.status === 'UNKNOWN').length}/${result.monitors.length}`);
  console.assert(result.verdict === 'UNKNOWN', 'Expected UNKNOWN verdict');
  console.assert(result.monitors.every(m => m.status === 'UNKNOWN'), 'Expected all monitors UNKNOWN');
  return result.verdict === 'UNKNOWN';
}

// ============================================================================
// Test 5: Event contract CHECK_STARTED
// ============================================================================

function testCheckStartedEvent() {
  const execution: ChiefInspectorExecution = {
    executionId: 'test-exec-123',
    correlationId: 'test-corr-456',
    startedAt: new Date('2026-09-01T10:00:00Z'),
    verdict: 'HEALTHY',
    monitors: [],
    evidenceRefs: [],
    incidentsCandidates: []
  };

  const event = createCheckStartedEvent(execution);

  console.log('✅ TEST 5: CHECK_STARTED EVENT CONTRACT');
  console.log(`   eventId: ${event.eventId}`);
  console.log(`   mandateId: ${event.mandateId}`);
  console.log(`   agentId: ${event.agentId}`);
  console.log(`   lifecycle: ${event.lifecycle}`);
  console.assert(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.eventId), 'Expected UUID eventId');
  console.assert(event.agentId === 'chief-monitoring-inspector', 'Expected agentId');
  console.assert(event.lifecycle === 'STARTED', 'Expected lifecycle STARTED');
  console.assert(event.sequence === 1, 'Expected sequence 1');
  return event.lifecycle === 'STARTED' && event.agentId === 'chief-monitoring-inspector';
}

// ============================================================================
// Test 6: Event contract CHECK_COMPLETED
// ============================================================================

function testCheckCompletedEvent() {
  const execution: ChiefInspectorExecution = {
    executionId: 'test-exec-123',
    correlationId: 'test-corr-456',
    startedAt: new Date('2026-09-01T10:00:00Z'),
    completedAt: new Date('2026-09-01T10:00:05Z'),
    duration: 5000,
    verdict: 'DEGRADED',
    monitors: [
      { monitorId: 'MON-001', status: 'HEALTHY', freshness: 'FRESH', timestamp: new Date() },
      { monitorId: 'MON-003', status: 'DEGRADED', freshness: 'FRESH', timestamp: new Date() }
    ],
    evidenceRefs: ['mon-001-123', 'mon-003-456'],
    incidentsCandidates: ['DEGRADED-MON-003']
  };

  const event = createCheckCompletedEvent(execution);

  console.log('✅ TEST 6: CHECK_COMPLETED EVENT CONTRACT');
  console.log(`   lifecycle: ${event.lifecycle}`);
  console.log(`   sequence: ${event.sequence}`);
  console.log(`   detail: ${event.detail}`);
  console.log(`   evidenceRef: ${event.evidenceRef}`);
  console.assert(event.lifecycle === 'COMPLETED', 'Expected lifecycle COMPLETED');
  console.assert(event.sequence === 2, 'Expected sequence 2');
  console.assert(event.evidenceRef === 'chief-inspection-result-DEGRADED', 'Expected evidenceRef');
  return event.lifecycle === 'COMPLETED' && event.sequence === 2;
}

// ============================================================================
// Test 7: Idempotency — executionId uniqueness
// ============================================================================

function testIdempotency() {
  const exec1 = executeChiefInspection(new Map());
  const exec2 = executeChiefInspection(new Map());

  const event1 = createCheckStartedEvent(exec1);
  const event2 = createCheckStartedEvent(exec2);

  console.log('✅ TEST 7: IDEMPOTENCY');
  console.log(`   Exec1 ID: ${exec1.executionId}`);
  console.log(`   Exec2 ID: ${exec2.executionId}`);
  console.log(`   Same execution? ${exec1.executionId === exec2.executionId} (expected: false)`);
  console.log(`   Same event? ${event1.eventId === event2.eventId} (expected: false)`);
  console.assert(exec1.executionId !== exec2.executionId, 'Expected unique executionIds');
  console.assert(event1.eventId !== event2.eventId, 'Expected unique eventIds');
  return exec1.executionId !== exec2.executionId;
}

// ============================================================================
// Test 8: CHECK_BLOCKED event
// ============================================================================

function testCheckBlockedEvent() {
  const event = createCheckBlockedEvent('test-exec-789', 'MON sources API unavailable');

  console.log('✅ TEST 8: CHECK_BLOCKED EVENT');
  console.log(`   lifecycle: ${event.lifecycle}`);
  console.log(`   detail: ${event.detail}`);
  console.assert(event.lifecycle === 'BLOCKED', 'Expected lifecycle BLOCKED');
  console.assert(event.detail.includes('MON sources'), 'Expected reason in detail');
  return event.lifecycle === 'BLOCKED';
}

// ============================================================================
// TEST RUNNER
// ============================================================================

export function runValidationTests() {
  console.log('\n=== CHIEF INSPECTOR EXECUTOR VALIDATION TESTS ===\n');

  const results = [
    { name: 'HEALTHY Verdict', pass: testHealthyVerdict() },
    { name: 'DEGRADED Verdict', pass: testDegradedVerdict() },
    { name: 'FAILED Verdict', pass: testFailedVerdict() },
    { name: 'UNKNOWN Verdict', pass: testUnknownVerdict() },
    { name: 'CHECK_STARTED Event', pass: testCheckStartedEvent() },
    { name: 'CHECK_COMPLETED Event', pass: testCheckCompletedEvent() },
    { name: 'Idempotency', pass: testIdempotency() },
    { name: 'CHECK_BLOCKED Event', pass: testCheckBlockedEvent() }
  ];

  console.log('\n=== TEST SUMMARY ===\n');
  results.forEach(r => {
    console.log(`${r.pass ? '✅' : '❌'} ${r.name}`);
  });

  const passed = results.filter(r => r.pass).length;
  const total = results.length;
  console.log(`\nPassed: ${passed}/${total}`);

  return {
    passed,
    total,
    all_pass: passed === total
  };
}

// ============================================================================
// EXPORT for use in main monitoring cycle
// ============================================================================

export const chiefInspectorTests = { runValidationTests };
