import type { UiLanguage } from './i18n/app-i18n.types';
import type { OperationalIncident } from './incident-journal';
import { turnIncidentDrillJournal, turnVersionJournal } from './turn-evidence-ledger';
import { VoiceSessionController, type VoiceSessionState } from './premium-voice-shell/voice-session';
import { currentTurnAgentRuntimeSnapshot, type TurnAgentRuntimeEvent, type TurnAgentRuntimeSnapshot } from './turn-agent-live-state';

export type TurnCopilotVerdict = 'PASS' | 'PARTIAL' | 'BLOCKED' | 'UNKNOWN' | 'REVIEW_REQUIRED';

export type TurnCopilotAnswer = {
  text: string;
  source: string;
  verdict: TurnCopilotVerdict;
  evidenceRefs: string[];
  technicalDetails?: string[];
};

type TurnCopilotOptions = { language: UiLanguage; incidents: OperationalIncident[] };

type TurnSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const historyKey = 'agm.turn.copilot.history.v1';
const sensitiveCommand = /\b(deploy|promov|rollback|șterg|sterge|delete|modific|schimb|rota(?:ție|tie)|approve|aproba|activeaz|activate|execută|executa|restart)\b/i;

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

type SemanticRecord = { id: string; date: string; title: string; text: string; summary: string; source: string; verdict: TurnCopilotVerdict; refs: string[]; related: string[] };

const stopWords = new Set(['ce', 'când', 'cand', 'a', 'fost', 'este', 'sunt', 'am', 'în', 'in', 'din', 'pe', 'la', 'cu', 'și', 'si', 'cum', 'care', 'unde', 'era', 'mai', 'avut', 'de', 'o', 'un', 'să', 'sa', 'îmi', 'imi', 'arată', 'arata', 'spune', 'prezintă', 'prezinta']);

function queryTerms(query: string): string[] {
  const value = normalize(query);
  const terms = value.split(/[^a-z0-9]+/).filter((term) => term.length > 2 && !stopWords.has(term));
  const aliases: Record<string, string[]> = {
    'incident': ['jurnal', 'istoric', 'persistenta', 'regresie'],
    'jurnal': ['incident', 'istoric', 'persistenta'],
    'regresii': ['regresie', 'fail', 'incident'],
    'regresie': ['regresii', 'fail', 'incident'],
    'recuperare': ['remediere', 'solutie', 'restore'],
    'functional': ['pass', 'known', 'validat'],
    'originala': ['sursa', 'implementare', 'artifact'],
    'manifestul': ['manifest', 'sursa', 'dovezi'],
  };
  return [...new Set([...terms, ...terms.flatMap((term) => aliases[term] ?? [])])];
}

function sanitizeSemanticText(value: string) {
  return value
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, ' ')
    .replace(/\b[0-9a-f]{64}\b/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\/api(?:\/v\d+)?\/\S*/gi, ' ')
    .replace(/\b(?:AGM-(?:INC|MON|FU|EVT|EVENT)-[A-Z0-9-]+|TURN-VERSION-[A-Z0-9-]+)\b/gi, ' ')
    .replace(/\b(?:agent|agm|turn)[-_][a-z0-9][a-z0-9._-]*\b/gi, ' ')
    .replace(/\b(?:AGM|TURN)\s+(?:Web\s+)?\d+(?:\.\d+){1,2}\b/gi, ' ')
    .replace(/\b(?:VC\d+|(?:version|versiunea|v)\s*\d+(?:\.\d+){1,2}|SHA-?256)\b/gi, ' ')
    .replace(/\b(?:PASS|FAIL(?:ED)?|BLOCKED|UNKNOWN|WORKING|STARTED|COMPLETED)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function requestsTechnicalDetails(query: string) {
  return /\b(id\w*|identificator\w*|hash\w*|endpoint\w*|audit\w*|dovez\w*|detalii tehnice|detalii de audit)\b/.test(normalize(query));
}

function incidentState(status: OperationalIncident['status']) {
  return ({
    new: 'nou',
    analysis: 'în analiză',
    remediation: 'în remediere',
    'ready-test': 'gata de retestare',
    reopened: 'redeschis',
    validated: 'validat',
    archived: 'arhivat',
  })[status];
}

function incidentSeverity(severity: OperationalIncident['severity']) {
  return ({
    informational: 'informativ',
    minor: 'minor',
    major: 'major',
    critical: 'critic',
  })[severity];
}

function semanticRecords(incidents: OperationalIncident[]): SemanticRecord[] {
  const incidentRecords = incidents.map((incident) => ({
    id: incident.id,
    date: incident.occurredAt.slice(0, 10),
    title: `${incident.module} ${incident.id}`,
    text: `${incident.id} ${incident.module} ${incident.owner} ${incident.symptom} ${incident.cause} ${incident.attemptedSolutions} ${incident.appliedSolution} ${incident.fixedInVersion} ${incident.tests} ${incident.humanValidation} ${incident.history.map((entry) => `${entry.actor} ${entry.action} ${entry.note}`).join(' ')} ${incident.relatedIncidentIds.join(' ')} incident journal jurnal incidente regresie persistenta istoric`,
    summary: `${incidentSeverity(incident.severity)} · ${incidentState(incident.status)} · ${sanitizeSemanticText(incident.symptom)}`,
    source: 'Incident Journal · proiecție locală browser / date inițiale',
    verdict: ['validated', 'archived'].includes(incident.status) ? 'PASS' as const : 'PARTIAL' as const,
    refs: ['apps/web/src/incident-journal.ts', incident.id],
    related: incident.relatedIncidentIds,
  }));
  const versions = turnVersionJournal.map((record) => ({
    id: record.id,
    date: record.recordedAt.slice(0, 10),
    title: record.version,
    text: `${record.id} ${record.version} ${record.artifact} ${record.source} ${record.status} ${record.incidentIds.join(' ')} ${record.evidenceRefs.join(' ')} ${record.functionsPass?.join(' ') ?? ''} ${record.functionsFail?.join(' ') ?? ''} ${record.functionsPending?.join(' ') ?? ''} ${record.regressions?.join(' ') ?? ''} versiune deploy regresie functional known good`,
    summary: record.status === 'FAIL' || record.status === 'BLOCKED'
      ? `Au fost raportate probleme de validare${sanitizeSemanticText((record.functionsFail ?? []).concat(record.regressions ?? []).join('; ')) ? `: ${sanitizeSemanticText((record.functionsFail ?? []).concat(record.regressions ?? []).join('; '))}` : '.'}`
      : record.status === 'PASS' ? 'Validarea înregistrată a fost încheiată cu succes.'
        : record.status === 'PARTIAL' ? 'Validarea înregistrată este incompletă.'
          : 'Starea validării nu este cunoscută.',
    source: 'Version Journal · proiecție statică turnVersionJournal',
    verdict: record.status === 'FAIL' || record.status === 'BLOCKED' ? 'PARTIAL' as const : record.status === 'PASS' ? 'PASS' as const : 'UNKNOWN' as const,
    refs: [record.id, ...record.evidenceRefs],
    related: record.incidentIds,
  }));
  const drills = turnIncidentDrillJournal.map((record) => ({
    id: record.id,
    date: record.openedAt.slice(0, 10),
    title: `Incident Drill · ${record.module}`,
    text: `${record.id} ${record.module} ${record.owner} ${record.supervisor} ${record.observedSymptom} ${record.causeStatus} ${record.attemptedSolutions} ${record.appliedSolution} ${record.tests} ${record.humanValidation} ${record.versionRef} incident regresie recuperare remediere`,
    summary: `${record.status === 'FAIL' ? 'Eșuat' : record.status === 'BLOCKED' ? 'Blocat' : record.status === 'PASS' ? 'Încheiat cu succes' : 'Stare necunoscută'} · ${sanitizeSemanticText(record.observedSymptom)}`,
    source: 'Incident Drill · proiecție statică turnIncidentDrillJournal',
    verdict: record.status === 'FAIL' ? 'PARTIAL' as const : record.status,
    refs: [record.id, record.versionRef],
    related: [record.versionRef],
  }));
  return [...incidentRecords, ...versions, ...drills];
}

function semanticAnswer(query: string, incidents: OperationalIncident[]): TurnCopilotAnswer | undefined {
  if (/\b\d+\.\d+(?:\.\d+)?\b/.test(query)) return undefined;
  const terms = queryTerms(query);
  const lower = normalize(query);
  if (/manifest/.test(lower)) return {
    text: 'Manifestul nu este disponibil în sursele conectate.',
    source: 'Căutare locală · arhive externe neindexate',
    verdict: 'UNKNOWN',
    evidenceRefs: ['SOURCE_UNAVAILABLE: arhive/manifeste externe neindexate'],
  };
  if (!terms.length && !/manifest|istoric|incident|jurnal|regres/i.test(lower)) return undefined;
  const records = semanticRecords(incidents).map((record) => ({ record, score: terms.reduce((score, term) => score + (normalize(`${record.title} ${record.text}`).includes(term) ? 1 : 0), 0) })).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.record.date.localeCompare(b.record.date)).slice(0, 8).map((item) => item.record);
  if (!records.length) return { text: 'Nu am găsit o potrivire în proiecțiile locale consultate. Sursele istorice neindexate nu sunt tratate ca inexistente.', source: 'Căutare lexicală locală · surse parțiale', verdict: 'UNKNOWN', evidenceRefs: ['SOURCE_UNAVAILABLE: arhive/manifeste externe neindexate'] };
  const relatedIds = new Set(records.flatMap((record) => [record.id, ...record.related]));
  const hasConflict = records.some((record) => record.verdict === 'UNKNOWN') && records.some((record) => record.verdict === 'PASS');
  const detail = requestsTechnicalDetails(query);
  const lines = records.map((record) => `${record.date} · ${record.title} · ${record.verdict} · ${record.source}${record.related.length ? ` · referințe: ${record.related.join(', ')}` : ''}`);
  const summaries = records.map((record) => `${record.date}: ${record.summary}`);
  const text = `${summaries.join(' ')}${/manifest/.test(lower) ? ' Manifestul nu este disponibil în sursele conectate.' : ''}`;
  const technicalDetails = [
    ...lines,
    ...(relatedIds.size > records.length ? [`Relații identificate: ${relatedIds.size} înregistrări/refs corelate.`] : []),
  ];
  return {
    text: detail ? `${text}\n\n${technicalDetails.join('\n')}` : text,
    source: 'Căutare lexicală locală · Incident Journal, Version Journal și Incident Drill',
    verdict: hasConflict || records.some((record) => record.verdict !== 'UNKNOWN') ? 'PARTIAL' : 'UNKNOWN',
    evidenceRefs: [...new Set(records.flatMap((record) => record.refs))].slice(0, 12),
    technicalDetails,
  };
}

function eventTime(event: TurnAgentRuntimeEvent) {
  return Date.parse(event.occurredAt) || Date.parse(event.recordedAt) || 0;
}

function orderedEvents(events: readonly TurnAgentRuntimeEvent[]) {
  return [...events].sort((left, right) => eventTime(left) - eventTime(right) || left.sequence - right.sequence || left.recordedAt.localeCompare(right.recordedAt));
}

function technicalEventDetails(event: TurnAgentRuntimeEvent) {
  return [
    `ID eveniment: ${event.eventId}`,
    'Endpoint: /api/v1/agent-runtime-events',
    `Tip: ${event.lifecycle}`,
    `Agent: ${event.agentId}`,
    `Mandat: ${event.mandateId}`,
    `Dossier: ${event.dossierId}`,
    `Secvență: ${event.sequence}`,
    `Data evenimentului: ${event.occurredAt}`,
    `Referință dovadă: ${event.evidenceRef}`,
    ...(event.outputRef ? [`Referință rezultat: ${event.outputRef}`] : []),
    ...(event.evidenceHash ? [`Hash dovadă: ${event.evidenceHash}`] : []),
    `Detaliu: ${event.detail}`,
  ];
}

function eventJournalAnswer(query: string, runtime: TurnAgentRuntimeSnapshot): TurnCopilotAnswer | undefined {
  const normalized = normalize(query);
  const mentionsEventJournal = /\b(eveniment\w*|event\w*|jurnal\w*|log\w*)\b/.test(normalized);
  const asksForEventId = mentionsEventJournal && requestsTechnicalDetails(query);
  const events = orderedEvents(runtime.events);
  const queriedId = events.find((event) => query.includes(event.eventId));
  if (asksForEventId) {
    const event = queriedId ?? events.at(-1);
    if (!event) return {
      text: runtime.status === 'empty'
        ? 'Nu există un eveniment în jurnalul conectat pentru care să pot furniza un identificator.'
        : 'Jurnalul nu este disponibil acum, deci nu pot confirma un identificator.',
      source: 'EventStore runtime · read-only',
      verdict: 'UNKNOWN',
      evidenceRefs: [],
    };
    const requested = /\b(hash\w*)\b/.test(normalized) ? event.evidenceHash
      : /\b(endpoint\w*)\b/.test(normalized) ? '/api/v1/agent-runtime-events'
        : event.eventId;
    const requestLabel = /\b(hash\w*)\b/.test(normalized) ? 'Hash-ul solicitat este'
      : /\b(endpoint\w*)\b/.test(normalized) ? 'Endpointul este'
        : 'ID-ul evenimentului este';
    return {
      text: requested
        ? `${requestLabel} ${requested}.`
        : `Evenimentul ${event.eventId} nu are un hash înregistrat.`,
      source: 'EventStore runtime · read-only',
      verdict: event.lifecycle === 'FAILED' ? 'PARTIAL' : event.lifecycle === 'BLOCKED' ? 'BLOCKED' : 'PASS',
      evidenceRefs: [event.eventId],
      technicalDetails: technicalEventDetails(event),
    };
  }

  const asksWhatHappenedLast = /\b(ultima|ultimul|last)\b/.test(normalized) || normalized.includes('ultima data');
  if (asksWhatHappenedLast && !events.length) return {
    text: runtime.status === 'empty'
      ? 'Jurnalul conectat nu conține evenimente, deci nu există o ultimă execuție de raportat.'
      : 'Jurnalul nu este disponibil acum; nu pot confirma ce s-a întâmplat ultima dată.',
    source: 'EventStore runtime · read-only',
    verdict: 'UNKNOWN',
    evidenceRefs: [],
  };
  if (asksWhatHappenedLast && events.length) {
    const event = events.at(-1)!;
    const detail = sanitizeSemanticText(event.detail);
    const semanticType = ({
      STARTED: 'a început',
      WORKING: 'este în desfășurare',
      COMPLETED: 's-a încheiat cu succes',
      FAILED: 'a eșuat',
      BLOCKED: 'a fost blocată',
    })[event.lifecycle];
    return {
      text: `Ultima înregistrare arată că execuția ${semanticType}.${detail ? ` ${detail}` : ''}`,
      source: 'EventStore runtime · read-only',
      verdict: event.lifecycle === 'FAILED' ? 'PARTIAL' : event.lifecycle === 'BLOCKED' ? 'BLOCKED' : event.lifecycle === 'COMPLETED' ? 'PASS' : 'UNKNOWN',
      evidenceRefs: [event.eventId],
      technicalDetails: technicalEventDetails(event),
    };
  }

  if (!/\b(jurnal\w*|log\w*)\b/.test(normalized) || !/\b(server\w*|execu\w*|eveniment\w*|event\w*|runtime|agent\w*)\b/.test(normalized)) return undefined;
  if (!events.length) {
    const confirmedEmpty = runtime.status === 'empty';
    return {
      text: confirmedEmpty
        ? 'Jurnalul conectat nu conține evenimente de execuție.'
        : 'Nu pot citi jurnalul de execuție acum; nu pot confirma dacă există evenimente.',
      source: 'EventStore runtime · read-only',
      verdict: confirmedEmpty ? 'PASS' : 'UNKNOWN',
      evidenceRefs: [],
    };
  }

  const counts = events.reduce<Record<TurnAgentRuntimeEvent['lifecycle'], number>>((result, event) => {
    result[event.lifecycle] += 1;
    return result;
  }, { STARTED: 0, WORKING: 0, COMPLETED: 0, FAILED: 0, BLOCKED: 0 });
  const types = [
    counts.COMPLETED ? `${counts.COMPLETED} încheiat${counts.COMPLETED === 1 ? '' : 'e'} cu succes` : '',
    counts.FAILED ? `${counts.FAILED} eșuat${counts.FAILED === 1 ? '' : 'e'}` : '',
    counts.BLOCKED ? `${counts.BLOCKED} blocat${counts.BLOCKED === 1 ? '' : 'e'}` : '',
    counts.WORKING ? `${counts.WORKING} în desfășurare` : '',
    counts.STARTED ? `${counts.STARTED} început${counts.STARTED === 1 ? '' : 'e'}` : '',
  ].filter(Boolean);
  const problems = counts.FAILED + counts.BLOCKED;
  const summary = `Jurnalul de execuție consultat conține ${events.length} ${events.length === 1 ? 'eveniment' : 'evenimente'}: ${types.join(', ')}.`;
  const conclusion = problems
    ? `Sunt ${counts.FAILED ? `${counts.FAILED} eșec${counts.FAILED === 1 ? '' : 'uri'}` : ''}${counts.FAILED && counts.BLOCKED ? ' și ' : ''}${counts.BLOCKED ? `${counts.BLOCKED} blocaj${counts.BLOCKED === 1 ? '' : 'e'}` : ''}; jurnalul necesită atenție.`
    : 'Nu apar execuții eșuate sau blocate în evenimentele consultate.';
  const recentEvents = events.slice(-3).map((event) => {
    const detail = sanitizeSemanticText(event.detail);
    const status = ({
      STARTED: 'Execuția a început',
      WORKING: 'Execuția continuă',
      COMPLETED: 'Execuția s-a încheiat cu succes',
      FAILED: 'Execuția a eșuat',
      BLOCKED: 'Execuția a fost blocată',
    })[event.lifecycle];
    return `${status}${detail ? `: ${detail}` : '.'}`;
  });
  const technicalDetails = events.flatMap(technicalEventDetails);
  return {
    text: `${summary} ${conclusion}${recentEvents.length ? ` ${recentEvents.join(' ')}` : ''}`,
    source: 'EventStore runtime · read-only',
    verdict: problems ? (counts.BLOCKED ? 'BLOCKED' : 'PARTIAL') : counts.WORKING || counts.STARTED ? 'UNKNOWN' : 'PASS',
    evidenceRefs: events.map((event) => event.eventId),
    technicalDetails,
  };
}

function incidentJournalAnswer(query: string, incidents: OperationalIncident[]): TurnCopilotAnswer | undefined {
  if (!/\b(incident\w*)\b/.test(normalize(query))) return undefined;
  if (/\b(jurnal\w*|log\w*)\b/.test(normalize(query)) && /\b(server\w*|execu\w*|eveniment\w*|runtime|agent\w*)\b/.test(normalize(query))) return undefined;
  const active = incidents.filter((incident) => !['validated', 'archived'].includes(incident.status))
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
  if (!active.length) return {
    text: 'Nu apar incidente active în jurnalul conectat. Aceasta confirmă doar sursa consultată, nu arhivele indisponibile.',
    source: 'Incident Journal · sursă conectată',
    verdict: 'PASS',
    evidenceRefs: ['apps/web/src/incident-journal.ts'],
  };
  const severityOrder: OperationalIncident['severity'][] = ['critical', 'major', 'minor', 'informational'];
  const highest = [...active].sort((left, right) => severityOrder.indexOf(left.severity) - severityOrder.indexOf(right.severity))[0];
  const summary = active.slice(0, 2).map((incident) =>
    `Incident ${incidentSeverity(incident.severity)}, ${incidentState(incident.status)}: ${sanitizeSemanticText(incident.symptom)}`,
  );
  const count = active.length === 1 ? 'Este 1 incident activ' : `Sunt ${active.length} incidente active`;
  const conclusion = active.length === 1
    ? 'Incidentul rămâne deschis și necesită urmărire.'
    : `${active.length} incidente rămân deschise și necesită urmărire.`;
  const text = `${count} în jurnalul conectat. ${summary.join(' ')}${active.length > summary.length ? ` Mai sunt ${active.length - summary.length} incidente active.` : ''} ${conclusion}`;
  const technicalDetails = active.map((incident) => `${incident.id} · ${incident.status} · ${incident.severity} · ${incident.occurredAt} · ${incident.symptom}`);
  return {
    text: requestsTechnicalDetails(query) ? `${text}\n\n${technicalDetails.join('\n')}` : text,
    source: 'Incident Journal · sursă conectată',
    verdict: highest.severity === 'critical' ? 'BLOCKED' : 'PARTIAL',
    evidenceRefs: active.map((incident) => incident.id),
    technicalDetails,
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
}

export function answerTurnCopilot(
  query: string,
  incidents: OperationalIncident[],
  runtime: TurnAgentRuntimeSnapshot = currentTurnAgentRuntimeSnapshot(),
): TurnCopilotAnswer {
  const value = query.trim();
  if (!value) return { text: 'Scrie sau dictează o interogare TURN.', source: 'TURN Copilot', verdict: 'UNKNOWN', evidenceRefs: [] };
  if (sensitiveCommand.test(value)) {
    return {
      text: 'Comanda pare sensibilă. AGMaTCC nu execută deploy, rollback, ștergeri, modificări de mandat sau acțiuni Production din voce. Este necesară o revizuire și confirmare explicită prin fluxul autorizat.',
      source: 'TURN authority policy · read-only copilot',
      verdict: 'REVIEW_REQUIRED',
      evidenceRefs: ['Turn Command Center read-only contract'],
    };
  }

  const runtimeAnswer = eventJournalAnswer(value, runtime);
  if (runtimeAnswer) return runtimeAnswer;

  const normalized = normalize(value);
  const mentionsVersion = /\b\d+\.\d+(?:\.\d+)?\b/.test(value);
  if (!mentionsVersion) {
    const incidentAnswer = incidentJournalAnswer(value, incidents);
    if (incidentAnswer) return incidentAnswer;
  }

  const semantic = semanticAnswer(value, incidents);
  if (semantic) return semantic;

  const versionMatches = turnVersionJournal.filter((record) => normalize(`${record.version} ${record.id} ${record.artifact}`).includes(normalized) || normalized.includes(normalize(record.version)));
  if (normalized.includes('incident') || normalized.includes('regres') || normalized.includes('jurnal')) {
    const matches = incidents.filter((incident) => {
      const haystack = normalize(`${incident.id} ${incident.module} ${incident.symptom} ${incident.cause} ${incident.fixedInVersion} ${incident.status}`);
      const version = value.match(/\b\d+\.\d+(?:\.\d+)?\b/)?.[0];
      return version ? haystack.includes(normalize(version)) || normalize(incident.fixedInVersion).includes(normalize(version)) : true;
    });
    if (!matches.length) return { text: 'Nu am găsit incidente potrivite în jurnalul conectat; arhivele indisponibile nu pot fi confirmate.', source: 'Incident Journal · sursă conectată', verdict: 'UNKNOWN', evidenceRefs: ['apps/web/src/incident-journal.ts'] };
    const limited = matches.slice(0, 12);
    const hasOpen = limited.some((incident) => !['validated', 'archived'].includes(incident.status));
    const technicalDetails = limited.map((incident) => `${incident.id} · ${incident.status} · ${incident.severity} · ${incident.occurredAt} · ${incident.symptom}`);
    const summary = limited.map((incident) => `${incidentSeverity(incident.severity)} · ${incidentState(incident.status)}: ${sanitizeSemanticText(incident.symptom)}`);
    return {
      text: `${limited.length} ${limited.length === 1 ? 'incident' : 'incidente'} potrivit${limited.length === 1 ? '' : 'e'} versiunii cerute: ${summary.join(' ')}`,
      source: 'Incident Journal · sursă conectată',
      verdict: hasOpen ? 'PARTIAL' : 'PASS',
      evidenceRefs: limited.map((incident) => incident.id),
      technicalDetails,
    };
  }

  if (normalized.includes('versiune') || normalized.includes('deploy') || normalized.includes('evolut') || normalized.includes('production')) {
    const records = versionMatches.length ? versionMatches : turnVersionJournal.slice(-5);
    const details = semanticRecords([]).filter((record) => records.some((version) => version.id === record.id));
    const technicalDetails = records.map((record) => `${record.version} · ${record.status} · ${record.source} · ${record.artifact} · ${record.evidenceRefs.join(', ')}`);
    const summary = details.map((record) => record.summary);
    const answer = `${records.length} înregistrări de versiune consultate. ${summary.join(' ')}`;
    return {
      text: requestsTechnicalDetails(value) ? `${answer}\n\n${technicalDetails.join('\n')}` : answer,
      source: 'TURN Evidence Ledger',
      verdict: records.some((record) => record.status === 'FAIL' || record.status === 'BLOCKED') ? 'PARTIAL' : records.some((record) => record.status === 'UNKNOWN') ? 'UNKNOWN' : 'PASS',
      evidenceRefs: records.flatMap((record) => record.evidenceRefs).slice(0, 8),
      technicalDetails,
    };
  }

  if (normalized.includes('inspector') || normalized.includes('rk') || normalized.includes('risk') || normalized.includes('knowledge')) {
    const record = turnIncidentDrillJournal[0];
    return {
      text: record?.status === 'FAIL'
        ? `Există o problemă nerezolvată în testul de incident: ${sanitizeSemanticText(record.observedSymptom)}. RK și Guardian își păstrează rolurile și verdictul independent.`
        : 'Nu am suficiente date conectate pentru a confirma o problemă. RK și Guardian își păstrează rolurile și verdictul independent.',
      source: 'TURN Evidence Ledger · Risk & Knowledge boundary',
      verdict: record?.status === 'FAIL' ? 'PARTIAL' : 'UNKNOWN',
      evidenceRefs: ['apps/web/src/turn-evidence-ledger.ts', 'Risk & Knowledge review required'],
      technicalDetails: record ? [record.id, record.status, record.versionRef, record.tests, record.humanValidation] : [],
    };
  }

  return { text: 'Nu am găsit suficiente informații conectate pentru un răspuns sigur. Încearcă să întrebi despre jurnal, incidente sau istoric.', source: 'TURN connected sources', verdict: 'UNKNOWN', evidenceRefs: [] };
}

export function renderTurnCopilot({ language: _language, incidents }: TurnCopilotOptions) {
  return `<section id="turn-agma-copilot" class="turn-copilot" data-turn-copilot data-language="ro-RO" aria-labelledby="turn-copilot-title">
    <div class="turn-copilot-shellbar" aria-label="AGMaTCC cockpit">
      <div class="turn-copilot-brand"><span class="turn-copilot-brand-mark" aria-hidden="true">◉</span><div><strong>AGMaTCC Copilot</strong><small>Interogare · Analiză · Asistență operațională</small></div></div>
      <nav class="turn-copilot-topnav" aria-label="Module AGMaTCC"><a href="#turn-agma-copilot" aria-current="page">Copilot</a><a href="#turn-copilot-history">Jurnale</a><a href="#turn-copilot-answer">Răspuns</a><a href="#turn-copilot-evidence">Dovezi</a></nav>
      <div class="turn-copilot-runtime"><span><i></i>Online</span><span><i></i>Jurnale</span><span><i></i>Read-only</span><small data-turn-copilot-clock>Local · conectat</small></div>
    </div>
    <nav class="turn-copilot-rail" aria-label="TURN Copilot navigation">
      <strong>TURN</strong>
      <a href="#turn-agma-copilot" aria-current="page">◉ AGMaTCC Copilot</a>
      <a href="#turn-copilot-history">▣ Jurnale</a>
      <a href="#turn-copilot-answer">▤ Incidente</a>
      <a href="#turn-copilot-answer">▥ Versiuni</a>
      <a href="#turn-copilot-evidence">▧ Dovezi</a>
      <a href="#turn-copilot-answer">⌁ Risk &amp; Knowledge</a>
    </nav>
    <div class="turn-copilot-visual"><button type="button" class="turn-copilot-hotspot turn-copilot-glasses" data-turn-copilot-semantic aria-label="Ochelari: pornește căutarea semantică"></button><div class="turn-copilot-face-hud" aria-hidden="true"><i></i><i></i><b></b></div><div class="turn-copilot-visual-label"><strong class="turn-copilot-visual-title">AGMaTCC Copilot</strong><div class="turn-copilot-state-legend" aria-label="Stări AGMaTCC"><span data-state="LISTENING"><i></i>Ascultare</span><span data-state="SPEAKING"><i></i>Vorbire</span><span data-state="PROCESSING"><i></i>Procesare</span><span data-state="UNKNOWN"><i></i>Sursă indisponibilă</span></div></div></div>
    <header class="turn-copilot-header"><div><span class="turn-eyebrow">AGMaTCC · READ-ONLY</span><h2 id="turn-copilot-title">Copilot TURN</h2><p>Interoghează incidentele, versiunile și dovezile conectate. Comenzile sensibile nu sunt executate.</p></div><span class="turn-copilot-authority">Sursă + verdict obligatorii</span></header>
    <details id="turn-copilot-history" class="turn-copilot-history-panel" open><summary>Istoric conversațional · sesiune curentă și local persistentă</summary><ol class="turn-copilot-history" data-turn-copilot-history aria-live="polite"></ol></details>
    <div class="turn-copilot-transcript"><label for="turn-copilot-input">Interogare sau transcriere</label><textarea id="turn-copilot-input" data-turn-copilot-input rows="3" placeholder="Ex.: Arată incidentele versiunii 1.9.1."></textarea></div>
    <div class="turn-copilot-controls"><button type="button" class="turn-copilot-send primary" data-turn-copilot-send>Trimite întrebarea</button><button type="button" class="turn-copilot-voice turn-copilot-mic" aria-label="Pornește sau oprește microfonul" data-turn-copilot-mic><span aria-hidden="true">🎙</span><small>Ascultă</small></button><button type="button" class="turn-copilot-voice turn-copilot-speak" aria-label="Redă răspunsul vocal" data-turn-copilot-speak><span aria-hidden="true">🔊</span><small>Redă</small></button><button type="button" class="turn-copilot-voice turn-copilot-stop" aria-label="Oprește ascultarea sau redarea" data-turn-copilot-stop><span aria-hidden="true">■</span><small>Oprește</small></button></div>
    <p class="turn-copilot-status" data-turn-copilot-status data-voice-state="OFF">Pregătit · read-only</p>
    <article id="turn-copilot-answer" class="turn-copilot-answer" data-turn-copilot-answer hidden><div><strong>Răspuns AGMaTCC</strong></div><p data-turn-copilot-answer-text></p><details class="turn-copilot-audit"><summary>Detalii tehnice și dovezi</summary><span data-turn-copilot-verdict></span><small data-turn-copilot-source></small><ul data-turn-copilot-technical></ul><ul id="turn-copilot-evidence" data-turn-copilot-evidence></ul></details></article>
    <nav class="turn-copilot-quick-actions" aria-label="Acțiuni rapide read-only"><strong>ACȚIUNI RAPIDE</strong><a href="#turn-copilot-input">⌕ Căutare</a><a href="#turn-copilot-history">▤ Jurnale</a><a href="#turn-copilot-answer">▧ Incidente</a><a href="#turn-copilot-answer">◌ Versiuni</a><a href="#turn-copilot-evidence">▣ Dovezi</a><a href="#turn-copilot-answer">⌁ Istoric</a></nav>
  </section>`;
}

function readHistory(): Array<{ role: 'user' | 'assistant'; text: string; verdict?: TurnCopilotVerdict; semantic?: boolean }> {
  try {
    const raw = localStorage.getItem(historyKey) ?? sessionStorage.getItem(historyKey) ?? '[]';
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function bindTurnCopilot(incidents: OperationalIncident[]) {
  const root = document.querySelector<HTMLElement>('[data-turn-copilot]');
  if (!root) return;
  const navigation = (selector: string, links: Array<[string, string]>) => {
    const nav = root.querySelector<HTMLElement>(selector);
    if (!nav) return;
    nav.replaceChildren(...links.map(([label, href], index) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      if (index === 0 && selector.includes('topnav')) link.setAttribute('aria-current', 'page');
      return link;
    }));
    if (selector.includes('rail')) {
      const heading = document.createElement('strong');
      heading.textContent = 'TURN';
      nav.prepend(heading);
    }
  };
  navigation('.turn-copilot-topnav', [
    ['Copilot', '#turn-agma-copilot'],
    ['Incident Journal', '#incident-journal'],
    ['Version Journal', '#turn-version-journal'],
    ['History & Evolution', '#turn-operational-memory'],
    ['Evidence Ledger · proiecție', '#turn-version-journal'],
    ['Risk & Knowledge · guvernanță', '#turn-authority-control-plane'],
  ]);
  navigation('.turn-copilot-rail', [
    ['TURN Basic', '/basic'],
    ['TURN Premium', '/premium'],
    ['Orchestratori · registru', '#turn-dashboard'],
    ['Machine / Runtime Truth', '#turn-reality'],
    ['Governance', '#turn-authority-control-plane'],
    ['Monitorizare', '#turn-monitoring'],
    ['Operațiuni', '#turn-operations'],
  ]);
  const input = root.querySelector<HTMLTextAreaElement>('[data-turn-copilot-input]')!;
  const historyRoot = root.querySelector<HTMLOListElement>('[data-turn-copilot-history]')!;
  const answerRoot = root.querySelector<HTMLElement>('[data-turn-copilot-answer]')!;
  const alertsPanel = document.createElement('section');
  alertsPanel.id = 'turn-copilot-alerts';
  alertsPanel.className = 'turn-copilot-alerts';
  alertsPanel.setAttribute('aria-live', 'polite');
  const activeIncidents = incidents.filter((incident) => !['validated', 'archived'].includes(incident.status));
  alertsPanel.innerHTML = `<header><strong>Alerte TURN</strong><span>${activeIncidents.length} în proiecția incidentelor</span></header><small>Sursă: Incident Journal · acoperire runtime neconfirmată</small>`;
  if (activeIncidents.length) {
    const list = document.createElement('ul');
    activeIncidents.slice(0, 5).forEach((incident) => {
      const item = document.createElement('li');
      item.innerHTML = `<a href="#incident-journal"><strong>${escapeHtml(incident.id)} · ${escapeHtml(incident.module)}</strong><span>${escapeHtml(incident.severity)} · ${escapeHtml(incident.status)}</span></a>`;
      list.append(item);
    });
    alertsPanel.append(list);
  } else {
    const empty = document.createElement('p');
    empty.textContent = 'UNKNOWN · nu există telemetrie activă în proiecția conectată.';
    alertsPanel.append(empty);
  }
  answerRoot.insertAdjacentElement('afterend', alertsPanel);
  const visual = root.querySelector<HTMLElement>('.turn-copilot-visual')!;
  const rail = root.querySelector<HTMLElement>('.turn-copilot-rail')!;
  const history = root.querySelector<HTMLElement>('.turn-copilot-history-panel')!;
  const question = root.querySelector<HTMLElement>('.turn-copilot-transcript')!;
  const controls = root.querySelector<HTMLElement>('.turn-copilot-controls')!;
  const sidebar = document.createElement('div');
  sidebar.className = 'turn-copilot-sidebar';
  rail.before(sidebar);
  sidebar.append(rail, history);
  const right = document.createElement('div');
  right.className = 'turn-copilot-right';
  question.before(right);
  right.append(question, alertsPanel);
  const send = controls.querySelector<HTMLElement>('[data-turn-copilot-send]')!;
  question.append(send);
  for (const selector of ['[data-turn-copilot-mic]', '[data-turn-copilot-speak]', '[data-turn-copilot-stop]']) {
    visual.append(controls.querySelector<HTMLElement>(selector)!);
  }
  answerRoot.hidden = false;
  const answerText = root.querySelector<HTMLElement>('[data-turn-copilot-answer-text]')!;
  const verdict = root.querySelector<HTMLElement>('[data-turn-copilot-verdict]')!;
  const source = root.querySelector<HTMLElement>('[data-turn-copilot-source]')!;
  const evidence = root.querySelector<HTMLUListElement>('[data-turn-copilot-evidence]')!;
  const technical = root.querySelector<HTMLUListElement>('[data-turn-copilot-technical]')!;
  const status = root.querySelector<HTMLElement>('[data-turn-copilot-status]')!;
  const runtime = root.querySelector<HTMLElement>('.turn-copilot-runtime');
  if (runtime) runtime.textContent = 'READ-ONLY · stare surse: verifică alertele TURN';
  answerText.textContent = 'Răspunsul va apărea aici după trimiterea întrebării.';
  const session = new VoiceSessionController((state) => renderVoiceState(state, status));
  let lastAnswer = '';
  let recognition: TurnSpeechRecognition | undefined;

  const renderHistory = () => { historyRoot.replaceChildren(...readHistory().map((item) => { const li = document.createElement('li'); li.dataset.role = item.role; const text = item.role === 'assistant' && !item.semantic ? 'Răspuns anterior disponibil în jurnalul tehnic.' : item.text; li.textContent = `${item.role === 'user' ? 'Tu' : 'AGMaTCC'}: ${text}`; return li; })); };
  const saveTurn = (role: 'user' | 'assistant', text: string) => { const history = [...readHistory(), { role, text, ...(role === 'assistant' ? { semantic: true } : {}) }]; localStorage.setItem(historyKey, JSON.stringify(history)); renderHistory(); };
  const answer = () => {
    const query = input.value.trim();
    if (!query) return;
    const result = answerTurnCopilot(query, incidents, currentTurnAgentRuntimeSnapshot());
    lastAnswer = result.text;
    answerText.textContent = result.text;
    verdict.textContent = result.verdict;
    verdict.dataset.verdict = result.verdict;
    source.textContent = `Sursă: ${result.source}`;
    technical.replaceChildren(...(result.technicalDetails ?? []).map((detail) => { const li = document.createElement('li'); li.textContent = detail; return li; }));
    evidence.replaceChildren(...result.evidenceRefs.map((ref) => { const li = document.createElement('li'); li.textContent = ref; return li; }));
    answerRoot.hidden = false;
    saveTurn('user', query);
    saveTurn('assistant', result.text);
    status.textContent = `Răspuns ${result.verdict} · ${result.source}`;
  };
  root.querySelector('[data-turn-copilot-send]')?.addEventListener('click', answer);
  root.querySelector('[data-turn-copilot-semantic]')?.addEventListener('click', () => { if (!input.value.trim()) { input.focus(); status.textContent = 'Căutare semantică · introdu o întrebare TURN.'; return; } status.textContent = 'Căutare semantică · procesare…'; answer(); });
  input.addEventListener('keydown', (event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') answer(); });
  root.querySelector('[data-turn-copilot-mic]')?.addEventListener('click', () => {
    if (recognition) { recognition.stop(); return; }
    const Recognition = (window as Window & { SpeechRecognition?: new () => TurnSpeechRecognition; webkitSpeechRecognition?: new () => TurnSpeechRecognition }).SpeechRecognition ?? (window as Window & { webkitSpeechRecognition?: new () => TurnSpeechRecognition }).webkitSpeechRecognition;
    if (!Recognition) { status.textContent = 'STT UNKNOWN · browserul nu expune SpeechRecognition'; return; }
    recognition = new Recognition(); recognition.lang = 'ro-RO'; recognition.interimResults = true; recognition.continuous = false; session.on(); session.beginCycle(); session.transition('LISTENING'); recognition.onresult = (event) => { const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? '').join(''); input.value = transcript; session.markSpeech(); session.markTranscript(); session.transition('TRANSCRIBING'); status.textContent = 'Am transcris întrebarea. O poți corecta și trimite.'; }; recognition.onerror = (event) => { recognition = undefined; session.transition('ERROR'); status.textContent = `STT BLOCKED · ${event.error}`; }; recognition.onend = () => { recognition = undefined; if (session.state() !== 'ERROR') { session.settle(); status.textContent = 'Transcriere disponibilă pentru corectare și trimitere.'; } }; recognition.start();
  });
  root.querySelector('[data-turn-copilot-speak]')?.addEventListener('click', () => { if (!lastAnswer) { status.textContent = 'TTS UNKNOWN · nu există răspuns'; return; } if (!('speechSynthesis' in window)) { status.textContent = 'TTS UNKNOWN · speechSynthesis indisponibil'; return; } window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(lastAnswer); utterance.lang = 'ro-RO'; utterance.onstart = () => { session.on(); session.transition('SPEAKING'); status.textContent = 'TTS PASS · redare activă'; }; utterance.onend = () => { session.settle(); status.textContent = 'Redare încheiată.'; }; utterance.onerror = () => { session.transition('ERROR'); status.textContent = 'TTS BLOCKED · redarea a eșuat'; }; window.speechSynthesis.speak(utterance); });
  root.querySelector('[data-turn-copilot-stop]')?.addEventListener('click', () => { recognition?.stop(); recognition = undefined; window.speechSynthesis?.cancel(); session.interrupt(); status.textContent = 'Oprit · nicio comandă nu a fost executată.'; });
  renderHistory();
}

function renderVoiceState(state: VoiceSessionState, target: HTMLElement) { target.dataset.voiceState = state; }
