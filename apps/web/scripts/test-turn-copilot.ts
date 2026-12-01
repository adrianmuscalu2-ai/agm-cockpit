import assert from 'node:assert/strict';
import { answerTurnCopilot } from '../src/turn-copilot';
import { currentAgmaIncident, type OperationalIncident } from '../src/incident-journal';

const incident = (id: string, status: OperationalIncident['status'], fixedInVersion = ''): OperationalIncident => ({
  id, occurredAt: '2026-08-01T00:00:00.000Z', updatedAt: '2026-08-01T00:00:00.000Z', module: 'TURN', environments: ['Web'], category: 'technical', symptom: 'x', severity: 'major', reproduction: '', cause: '', attemptedSolutions: '', appliedSolution: '', owner: 'Turn Operations', fixedInVersion, tests: '', humanValidation: '', preventiveMeasure: '', status, relatedIncidentIds: [], reusableSolution: false, history: [],
});

const incidents = [incident('AGM-INC-1', 'validated', '1.9.1'), incident('AGM-INC-2', 'remediation')];
const found = answerTurnCopilot('Arată incidentele versiunii 1.9.1', incidents);
assert.equal(found.verdict, 'PASS');
assert.match(found.text, /validat/);
assert.doesNotMatch(found.text, /AGM-INC-1|AGM-INC-2/);
assert.ok(found.technicalDetails?.some((detail) => detail.includes('AGM-INC-1')));
assert.equal(answerTurnCopilot('execută deploy Production', incidents).verdict, 'REVIEW_REQUIRED');
assert.equal(answerTurnCopilot('ce se întâmplă?', incidents).verdict, 'UNKNOWN');
const semantic = answerTurnCopilot('Ce regresii a avut AGMa?', incidents);
assert.doesNotMatch(semantic.text, /TURN-VERSION|AGM-INC|PARTIAL|PASS|apps\/web/);
assert.ok(semantic.evidenceRefs.length > 0);
const manifest = answerTurnCopilot('Ce prevedea manifestul din 26 octombrie?', incidents);
assert.match(manifest.text, /Manifestul nu este disponibil/);
const actor = answerTurnCopilot('Agent Incident Drill', [currentAgmaIncident]);
assert.doesNotMatch(actor.text, /AGM-INC-20261023-ANDROID-FUNCTION-REPEAT|Incident Journal|Incident Drill/);
assert.ok(actor.technicalDetails?.some((detail) => detail.includes('AGM-INC-20261023-ANDROID-FUNCTION-REPEAT')));
assert.match(actor.source, /Incident Journal/);
const crossJournal = answerTurnCopilot('AGM-INC-20261023-ANDROID-FUNCTION-REPEAT', [currentAgmaIncident]);
assert.doesNotMatch(crossJournal.text, /Incident Journal|Incident Drill|Version Journal/);
assert.ok(crossJournal.evidenceRefs.includes('AGM-INC-20261023-ANDROID-FUNCTION-REPEAT'));
assert.equal(answerTurnCopilot('Atlas', [currentAgmaIncident]).verdict, 'UNKNOWN');

const runtimeEvents = [
  {
    eventId: '4a31587c-f27a-4b1a-ae13-17a862b89a1f', mandateId: 'e1111111-e111-4111-a111-111111111111',
    agentId: 'agent-inspector', dossierId: 'dossier-private', lifecycle: 'COMPLETED' as const, sequence: 1,
    occurredAt: '2026-11-07T08:00:00.000Z', recordedAt: '2026-11-07T08:00:01.000Z',
    evidenceRef: 'evidence/private', outputRef: 'https://private.example/output', evidenceHash: 'a'.repeat(64),
    detail: 'Inspecția jurnalului s-a încheiat.',
  },
  {
    eventId: '4a31587c-f27a-4b1a-ae13-17a862b89a2f', mandateId: 'e2222222-e222-4222-a222-222222222222',
    agentId: 'agent-inspector', dossierId: 'dossier-private', lifecycle: 'FAILED' as const, sequence: 2,
    occurredAt: '2026-11-07T08:01:00.000Z', recordedAt: '2026-11-07T08:01:01.000Z',
    evidenceRef: 'evidence/failure', detail: 'O verificare a eșuat.',
  },
  {
    eventId: '4a31587c-f27a-4b1a-ae13-17a862b89a3f', mandateId: 'e3333333-e333-4333-a333-333333333333',
    agentId: 'agent-guardian', dossierId: 'dossier-private', lifecycle: 'BLOCKED' as const, sequence: 3,
    occurredAt: '2026-11-07T08:02:00.000Z', recordedAt: '2026-11-07T08:02:01.000Z',
    evidenceRef: 'evidence/blocked', detail: 'Execuția a fost blocată.',
  },
];
const runtime = { events: runtimeEvents, status: 'live' as const };
const journal = answerTurnCopilot('Citește jurnalul serverului', incidents, runtime);
assert.match(journal.text, /3 evenimente/);
assert.match(journal.text, /încheiat cu succes/);
assert.match(journal.text, /1 eșuat/);
assert.match(journal.text, /1 blocat/);
assert.match(journal.text, /jurnalul necesită atenție/);
assert.doesNotMatch(journal.text, /4a31587c|e1111111|agent-inspector|dossier-private|evidence\/|private\.example|a{64}|FAILED|BLOCKED/);
assert.equal(journal.verdict, 'BLOCKED');

const latest = answerTurnCopilot('Ce s-a întâmplat ultima dată?', incidents, runtime);
assert.match(latest.text, /Ultima înregistrare.*a fost blocată/);
assert.match(latest.text, /Execuția a fost blocată/);
assert.doesNotMatch(latest.text, /4a31587c|agent-guardian|BLOCKED/);

const eventId = answerTurnCopilot('Dă-mi ID-ul evenimentului', incidents, runtime);
assert.equal(eventId.text, 'ID-ul evenimentului este 4a31587c-f27a-4b1a-ae13-17a862b89a3f.');
const eventHash = answerTurnCopilot('Dă-mi hash-ul evenimentului 4a31587c-f27a-4b1a-ae13-17a862b89a1f', incidents, runtime);
assert.equal(eventHash.text, `Hash-ul solicitat este ${'a'.repeat(64)}.`);
const endpoint = answerTurnCopilot('Care este endpointul jurnalului?', incidents, runtime);
assert.equal(endpoint.text, 'Endpointul este /api/v1/agent-runtime-events.');

const noIncidents = answerTurnCopilot('Avem incidente?', [], runtime);
assert.match(noIncidents.text, /Nu apar incidente active/);
assert.equal(noIncidents.verdict, 'PASS');
const activeIncidents = answerTurnCopilot('Avem incidente?', [currentAgmaIncident], runtime);
assert.match(activeIncidents.text, /Este 1 incident activ/);
assert.match(activeIncidents.text, /critic/);
assert.match(activeIncidents.text, /Incidentul rămâne deschis și necesită urmărire/);
assert.doesNotMatch(activeIncidents.text, /AGM-INC-20261023|remediation|critical/);
const noEvents = answerTurnCopilot('Citește jurnalul serverului', [], { events: [], status: 'empty' });
assert.match(noEvents.text, /nu conține evenimente/);
console.log('TURN AGMaTCC copilot contract: PASS');
