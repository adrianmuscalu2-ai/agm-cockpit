import 'dotenv/config';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const baseUrl = process.env.AGM_CHIEF_VALIDATION_API_URL ?? 'http://127.0.0.1:3101/api/v1';
const email = process.env.SEED_OWNER_EMAIL;
const password = process.env.SEED_OWNER_PASSWORD;
assert(email && password, 'SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD are required for API validation');

async function main() {
 const prisma = new PrismaClient();
 try {
  const heartbeat = await prisma.componentHeartbeat.findFirst({
    where: { componentId: 'chief-monitoring-inspector' },
    orderBy: { lastSeenAt: 'desc' },
  });
  assert(heartbeat, 'Chief Inspector heartbeat was not persisted');
  assert.equal(heartbeat.reportedStatus, 'ONLINE');
  assert(Date.now() - heartbeat.lastSeenAt.getTime() <= 90_000, 'Chief Inspector heartbeat is stale');

  const events = await prisma.agentRuntimeEvent.findMany({
    where: { companyId: heartbeat.companyId, agentId: 'chief-monitoring-inspector' },
    orderBy: [{ recordedAt: 'desc' }, { sequence: 'desc' }],
    take: 2,
  });
  const ordered = [...events].sort((left, right) => left.sequence - right.sequence);
  assert.deepEqual(ordered.map((event) => event.lifecycle), ['STARTED', 'COMPLETED']);
  assert.equal(ordered[0]?.mandateId, ordered[1]?.mandateId);
  assert.equal(ordered[1]?.evidenceRef, 'chief-inspection-result-HEALTHY');

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 201, `Login failed with HTTP ${login.status}`);
  const loginPayload = await login.json() as { data: { accessToken: string } };
  const headers = { Authorization: `Bearer ${loginPayload.data.accessToken}`, Accept: 'application/json' };

  const [eventResponse, healthResponse] = await Promise.all([
    fetch(`${baseUrl}/agent-runtime-events?after=${encodeURIComponent(new Date(heartbeat.lastSeenAt.getTime() - 5_000).toISOString())}&limit=20`, { headers }),
    fetch(`${baseUrl}/operations/components/chief-monitoring-inspector/health`, { headers }),
  ]);
  assert.equal(eventResponse.status, 200);
  assert.equal(healthResponse.status, 200);
  const eventPayload = await eventResponse.json() as { data: { events: Array<{ eventId: string }> } };
  const healthPayload = await healthResponse.json() as { data: { status: string; freshness: string; lastSeenAt: string } };
  assert(ordered.every((event) => eventPayload.data.events.some((candidate) => candidate.eventId === event.eventId)));
  assert.equal(healthPayload.data.status, 'ONLINE');
  assert.equal(healthPayload.data.freshness, 'LIVE');

  console.log(JSON.stringify({
    verdict: 'PASS',
    flow: 'REAL_CANARY -> HEARTBEAT -> EVENTSTORE -> API',
    mandateId: ordered[0]?.mandateId,
    events: ordered.map((event) => ({
      eventId: event.eventId,
      lifecycle: event.lifecycle,
      occurredAt: event.occurredAt.toISOString(),
      recordedAt: event.recordedAt.toISOString(),
      evidenceRef: event.evidenceRef,
    })),
    heartbeat: {
      status: healthPayload.data.status,
      freshness: healthPayload.data.freshness,
      lastSeenAt: healthPayload.data.lastSeenAt,
    },
  }, null, 2));
 } finally {
   await prisma.$disconnect();
 }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
