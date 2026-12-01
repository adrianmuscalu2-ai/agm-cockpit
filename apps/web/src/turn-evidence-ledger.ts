import { evaluateTurnRelease } from './turn-release-guardian';
import { currentAgmaIncident } from './incident-journal';

export type TurnEvidenceStatus = 'PASS' | 'PARTIAL' | 'FAIL' | 'BLOCKED' | 'UNKNOWN';

export type TurnVersionRecord = {
  id: string;
  version: string;
  artifact: string;
  source: string;
  recordedAt: string;
  status: TurnEvidenceStatus;
  incidentIds: string[];
  evidenceRefs: string[];
  versionCode?: string;
  apkSha256?: string;
  certificateSha256?: string;
  physicalStatus?: TurnEvidenceStatus;
  versionName?: string;
  buildDate?: string;
  functionsPass?: string[];
  functionsFail?: string[];
  functionsPending?: string[];
  regressions?: string[];
  installationStatus?: string;
  replacementReason?: string;
};

export type TurnIncidentDrillRecord = {
  id: string;
  module: string;
  openedAt: string;
  owner: string;
  supervisor: string;
  observedSymptom: string;
  causeStatus: string;
  attemptedSolutions: string;
  appliedSolution: string;
  status: TurnEvidenceStatus;
  tests: string;
  humanValidation: string;
  versionRef: string;
};

const currentIncidentId = 'AGM-INC-20261023-ANDROID-FUNCTION-REPEAT';

export const turnVersionJournal: TurnVersionRecord[] = [
  {
    id: 'TURN-VERSION-20261020-WEB-160',
    version: 'AGM Web 1.6.0',
    artifact: 'apps/web/package.json',
    source: 'workspace existent; provenanta APK nu este dedusa din acest artefact',
    recordedAt: '2026-10-20T00:00:00.000Z',
    status: 'PARTIAL',
    incidentIds: [currentIncidentId],
    evidenceRefs: ['TURN Incident Drill', 'Incident Journal'],
  },
  {
    id: 'TURN-VERSION-20261020-ANDROID-VC54',
    version: '1.8.0-assistant-rc1 / VC54',
    artifact: 'C:\\Users\\adria\\AGM-VC54-Release-20261019\\APK original recuperat de pe telefon',
    source: 'APK conservat; sursa Git exacta nu este demonstrata aici',
    recordedAt: '2026-10-20T00:00:00.000Z',
    status: 'FAIL',
    incidentIds: [currentIncidentId],
    evidenceRefs: ['Incident Drill', 'raport fizic utilizator', 'manifest APK VC54'],
  },
  {
    id: 'TURN-VERSION-20261023-VC55', version: 'AGM Android VC55',
    artifact: 'app-release.apk · SHA-256 031B37C0FBC9EDB87B84666EFE99E721615B4BCE5BCF5206913F3B5EC0987AA7',
    source: 'Sursa exactă și commitul nu sunt consemnate în evidența disponibilă', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'FAIL', physicalStatus: 'FAIL', versionCode: '55',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['export Android nefinalizat', 'raport fizic VC55'],
  },
  {
    id: 'TURN-VERSION-20261023-VC56', version: 'AGM Android VC56',
    artifact: 'app-release.apk · SHA-256 4D14704267695F551CA27DF50F876086BD55E8310E6AF54122E8907F815B24B3',
    source: 'Sursa exactă și commitul nu sunt consemnate în evidența disponibilă', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'FAIL', physicalStatus: 'FAIL', versionCode: '56',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['export fizic 0 bytes', 'Incident Drill'],
  },
  {
    id: 'TURN-VERSION-20261023-VC57', version: 'AGM Android VC57',
    artifact: 'app-release.apk · SHA-256 CF232FBC07CFFF5797DBC6B08806FFC1D848CE06CB51BB1F9F7CB36C3D839727',
    source: 'Sursa exactă și commitul nu sunt consemnate în evidența disponibilă', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'FAIL', physicalStatus: 'FAIL', versionCode: '57',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['crash Android', 'export fizic eșuat'],
  },
  {
    id: 'TURN-VERSION-20261023-VC58', version: 'AGM Android VC58',
    artifact: 'app-release.apk · SHA-256 6580C1D5BF8DCA0E9EEF76960AA0C2818EEF48819B4A4CC5D3EDA3C8EB5B89F8',
    source: 'Sursa exactă și commitul nu sunt consemnate în evidența disponibilă', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'FAIL', physicalStatus: 'FAIL', versionCode: '58',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['TransactionTooLargeException', 'export fizic eșuat'],
  },
  {
    id: 'TURN-VERSION-20261023-VC59', version: 'AGM Android VC59',
    artifact: 'app-release.apk · SHA-256 7ADE852F714A5AC70486174615E597C569112D3DCF8CA51F31411B265EB77E4D',
    source: 'Sursa exactă și commitul nu sunt consemnate în evidența disponibilă', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'FAIL', physicalStatus: 'FAIL', versionCode: '59',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['CACHE_WRITE/FileNotFoundException', 'export scriere eșuată'],
  },
  {
    id: 'TURN-VERSION-20261023-VC60', version: 'AGM Android VC60', artifact: 'NECONSEMNAT · artifact absent din dovezile disponibile',
    source: 'Sursa Git, buildul și artifactul nu sunt disponibile', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'UNKNOWN', physicalStatus: 'UNKNOWN', versionCode: '60',
    incidentIds: [currentIncidentId], evidenceRefs: ['NO EVIDENCE'],
  },
  {
    id: 'TURN-VERSION-20261023-VC61', version: 'AGM Android VC61',
    artifact: 'APK instalat · SHA-256 2446305226F6BBFCB6B25FCD5031C1F34C8BA467418287E9D3F348E93AFB6525',
    source: 'Sursa corecțiilor fizice nu este demonstrată ca identică cu APK-ul instalat', recordedAt: '2026-10-23T00:00:00.000Z',
    status: 'PARTIAL', physicalStatus: 'PARTIAL', versionCode: '61',
    certificateSha256: '6E182B67BDA9E4C4F6EE93D795F619AF0688D3967F9B74B5379A42FE67ACC8C1',
    incidentIds: [currentIncidentId], evidenceRefs: ['backup fizic PASS · 21 contacte', 'acțiuni Android FAIL/PARTIAL'],
  },
];

export const turnIncidentDrillJournal: TurnIncidentDrillRecord[] = [
  {
    id: currentIncidentId,
    module: 'AGMa / Android Assistant',
    openedAt: '2026-10-20T00:00:00.000Z',
    owner: 'Agent Incident Drill',
    supervisor: 'Inspector Sef Monitorizare',
    observedSymptom: 'AGMa se deschide la apasarea lunga laterala, dar nu acceseaza contacte sau alte actiuni.',
    causeStatus: 'ANALYSIS_REQUIRED; lansarea interfetei nu demonstreaza rutarea capabilitatilor Android.',
    attemptedSolutions: 'Diagnostice ADB read-only, verificari de rol/serviciu/permisiuni si test software al rutelor.',
    appliedSolution: 'NONE; remedierea nu este finalizata si nu se marcheaza PASS.',
    status: 'FAIL',
    tests: 'ADB/software evidence only; testul fizic raportat de utilizator este AGMa FAIL TOTAL.',
    humanValidation: 'Confirmare umana: Basic este functional, AGMa este FAIL TOTAL. Aceasta este dovada de defect.',
    versionRef: 'VC61 instalat · source/artifact mismatch neînchis',
  },
];

export function turnPassGate(record: TurnVersionRecord): { allowed: boolean; reason: string } {
  const guardian = evaluateTurnRelease({
    version: record.version,
    artifact: record.artifact,
    source: record.source,
    status: record.status,
    physicalStatus: record.physicalStatus,
    incidentIds: record.incidentIds,
    evidenceRefs: record.evidenceRefs,
    retestEvidence: record.physicalStatus === 'PASS',
    backupEvidence: record.evidenceRefs.some((ref) => /backup/i.test(ref)),
    unresolvedRegressions: (record.regressions ?? []).some((item) => !/none|niciuna|0/i.test(item)),
    contradictoryDocumentation: record.source.includes('contradic') || record.artifact.includes('contradic'),
    criticalOpenIncident: currentAgmaIncident.status !== 'validated' && currentAgmaIncident.status !== 'archived',
  });
  return guardian.verdict === 'ALLOW'
    ? { allowed: true, reason: 'complete evidence record' }
    : { allowed: false, reason: guardian.reasons.join(', ') || `status=${record.status}` };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
}

export function renderTurnEvidenceLedger(): string {
  return `
    <section id="turn-version-journal" class="turn-evidence-ledger" aria-label="Jurnal versi si Incident Drill">
      <div class="turn-section-heading">
        <span class="turn-eyebrow">CONTROL EVIDENCE</span>
        <h2>Jurnal versi + Incident Drill</h2>
        <p>Poarta TURN: niciun PASS fara incident, versiune, teste si validare umana inregistrate corect.</p>
      </div>
      <div class="turn-evidence-gate" data-turn-pass-gate="blocked">
        <strong>PASS BLOCAT</strong>
        <span>AGMa VC54 ramane FAIL pana la remediere si retest fizic.</span>
      </div>
      <div class="turn-evidence-grid">
        ${turnVersionJournal.map((record) => `<article class="turn-evidence-card" data-version-id="${escapeHtml(record.id)}"><strong>${escapeHtml(record.version)}</strong><span>Verdict software: ${escapeHtml(record.status)} · fizic: ${escapeHtml(record.physicalStatus ?? 'UNKNOWN')}</span><small>VC: ${escapeHtml(record.versionCode ?? 'NECONSEMNAT')}</small><small>${escapeHtml(record.artifact)}</small><small>Certificat: ${escapeHtml(record.certificateSha256 ?? 'NECONSEMNAT')}</small><small>Dovezi: ${escapeHtml(record.evidenceRefs.join(' · '))}</small></article>`).join('')}
        ${turnIncidentDrillJournal.map((record) => `<article class="turn-evidence-card turn-incident-drill-record" data-incident-id="${escapeHtml(record.id)}"><strong>Incident Drill · ${escapeHtml(record.module)}</strong><span>Verdict: ${escapeHtml(record.status)}</span><small>${escapeHtml(record.observedSymptom)}</small><small>Solutie aplicata: ${escapeHtml(record.appliedSolution)}</small><small>Supervizor: ${escapeHtml(record.supervisor)}</small></article>`).join('')}
      </div>
    </section>`;
}
