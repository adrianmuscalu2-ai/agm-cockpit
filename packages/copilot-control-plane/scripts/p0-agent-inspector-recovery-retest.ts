import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { DeclarativeAgentRegistry, RuntimeAdmissionController, EphemeralDossierRuntime } from '../src/p3-runtime';
import { InMemoryTurnLifecycleEventStore, P3TurnLifecycleAdapter, executeP3AgentInspector } from '../src/p3-turn-adapter';

const root = resolve(process.cwd());
const mandateId = 'mandate-p0-agent-inspector-recovery-retest';
const registry = new DeclarativeAgentRegistry('turn-runtime-e2e.v1');
registry.register({ agentId: 'agent-inspector', packageId: '@agm/agent-inspector', role: 'evidence inspector', capabilities: ['evidence:read'], tools: ['filesystem:read'], tenantScope: ['premium-e2e'], riskClasses: ['LOW'], runtimePlacement: 'P3', dossierScoped: true, parkingPolicy: 'DESCRIPTOR_ONLY', enabled: true });
const runtime = new EphemeralDossierRuntime(new RuntimeAdmissionController(registry));
const store = new InMemoryTurnLifecycleEventStore();
const adapter = new P3TurnLifecycleAdapter(store);
const evidenceRef = 'evidence/turn-reality/p0-agent-runtime-live/PRODUCTION_E2E_2026-08-23.md';
const outputRoot = resolve(root, 'evidence/turn-reality/p0-agent-inspector-recovery-retest');

void (async () => {
  const execution = await executeP3AgentInspector({ agentId: 'agent-inspector', mandateId, tenantId: 'premium-e2e', dossierId: `dossier-${mandateId}`, riskClass: 'LOW', capabilities: ['evidence:read'], tools: ['filesystem:read'], now: new Date().toISOString(), leaseMs: 30_000, evidenceRef, evidenceRoot: root, outputRoot }, runtime, adapter);
  const events = await store.read(mandateId);
  assert.deepEqual(events.map((event) => event.lifecycle), ['STARTED', 'WORKING', 'COMPLETED']);
  assert.equal(execution.result.verdict, 'PASS');
  assert.equal(execution.session.mandateId, mandateId);
  console.log(JSON.stringify({ status: 'PASS', mandateId, agentId: execution.result.agentId, lifecycle: events.map((event) => event.lifecycle), evidenceRef: execution.result.evidenceRef, outputRef: execution.result.outputRef, evidenceHash: execution.result.evidenceHash, outputHash: execution.result.outputHash }, null, 2));
})().catch((error) => { console.error(error); process.exitCode = 1; });
