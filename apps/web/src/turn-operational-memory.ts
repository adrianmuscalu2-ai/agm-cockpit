import { turnIncidentDrillJournal, turnVersionJournal } from './turn-evidence-ledger';

type EvolutionRecord = {
  id: string;
  date: string;
  version: string;
  component: string;
  functionName: string;
  commit: string;
  status: string;
  summary: string;
  knownGood: string;
  evidence: string;
  evidenceHref?: string;
};

type SolutionRecord = {
  id: string;
  date: string;
  component: string;
  symptom: string;
  cause: string;
  solution: string;
  validation: string;
  status: string;
  evidence: string;
  evidenceHref?: string;
};

const evolutionRecords: EvolutionRecord[] = [
  ...turnVersionJournal.map((record) => ({
    id: record.id,
    date: record.recordedAt.slice(0, 10),
    version: record.version,
    component: record.artifact,
    functionName: [...(record.functionsPass ?? []), ...(record.functionsFail ?? []), ...(record.functionsPending ?? [])].join(' ') || 'versiune și artifact',
    commit: record.source,
    status: record.status,
    summary: record.replacementReason ?? `Registru ${record.status}; fără deducții peste dovada disponibilă.`,
    knownGood: record.status === 'PASS' ? 'KNOWN GOOD' : record.status === 'PARTIAL' ? 'KNOWN PARTIAL' : 'NU ESTE KNOWN GOOD',
    evidence: record.evidenceRefs.join(' · '),
    evidenceHref: undefined,
  })),
  {
    id: 'TURN-EVOLUTION-20261024-API-RECOVERY',
    date: '2026-10-24',
    version: 'AGM P0 recovery v1',
    component: 'AGM Services + AGM Service Monitor',
    functionName: 'detectare → trigger → restart izolat → health/readiness → jurnal',
    commit: 'working tree · Start-AGM-Services.ps1 / Monitor-AGM-Services.ps1',
    status: 'PASS ISOLAT',
    summary: 'Recuperarea automată a fost demonstrată pe portul 3134; traficul operațional nu a fost activat.',
    knownGood: 'KNOWN GOOD · IZOLAT',
    evidence: 'AGM_P0_AUTOMATIC_FAILOVER_VALIDATION_20261024.md',
    evidenceHref: '/evidence/automation/AGM_P0_AUTOMATIC_FAILOVER_VALIDATION_20261024.md',
  },
];

const solutionRecords: SolutionRecord[] = [
  ...turnIncidentDrillJournal.map((record) => ({
    id: record.id,
    date: record.openedAt.slice(0, 10),
    component: record.module,
    symptom: record.observedSymptom,
    cause: record.causeStatus,
    solution: record.appliedSolution,
    validation: record.tests,
    status: record.status,
    evidence: record.versionRef,
    evidenceHref: undefined,
  })),
  {
    id: 'AGM-INC-2026-10-24-P0-AUTOMATIC-RECOVERY',
    date: '2026-10-24',
    component: 'API continuity',
    symptom: 'API-ul izolat a devenit indisponibil.',
    cause: 'Monitorul detecta transport error, dar nu avea trigger configurabil către AGM Services.',
    solution: 'Trigger opțional în monitor, serviciu izolat în entrypoint-ul AGM Services și jurnal de recovery.',
    validation: 'TRANSPORT_ERROR → recovery-trigger PASS → live/ready PASS → recovery event.',
    status: 'PASS IZOLAT',
    evidence: 'AGM_P0_AUTOMATIC_FAILOVER_VALIDATION_20261024.md',
    evidenceHref: '/evidence/automation/AGM_P0_AUTOMATIC_FAILOVER_VALIDATION_20261024.md',
  },
];

function escapeMemoryHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character));
}

function renderEvolutionCard(record: EvolutionRecord): string {
  const search = Object.values(record).filter(Boolean).join(' ').toLocaleLowerCase();
  const evidence = record.evidenceHref ? `<a href="${escapeMemoryHtml(record.evidenceHref)}" target="_blank" rel="noreferrer">${escapeMemoryHtml(record.evidence)}</a>` : escapeMemoryHtml(record.evidence);
  return `<article class="turn-memory-card" data-memory-card data-search="${escapeMemoryHtml(search)}" data-status="${escapeMemoryHtml(record.status)}" data-component="${escapeMemoryHtml(record.component)}" data-date="${escapeMemoryHtml(record.date)}"><header><span>${escapeMemoryHtml(record.knownGood)}</span><strong>${escapeMemoryHtml(record.version)}</strong><time>${escapeMemoryHtml(record.date)}</time></header><dl><div><dt>Componentă</dt><dd>${escapeMemoryHtml(record.component)}</dd></div><div><dt>Funcție</dt><dd>${escapeMemoryHtml(record.functionName)}</dd></div><div><dt>Commit / sursă</dt><dd><code>${escapeMemoryHtml(record.commit)}</code></dd></div><div><dt>Rezumat</dt><dd>${escapeMemoryHtml(record.summary)}</dd></div><div><dt>Dovezi</dt><dd>${evidence}</dd></div></dl></article>`;
}

function renderSolutionCard(record: SolutionRecord): string {
  const search = Object.values(record).filter(Boolean).join(' ').toLocaleLowerCase();
  const evidence = record.evidenceHref ? `<a href="${escapeMemoryHtml(record.evidenceHref)}" target="_blank" rel="noreferrer">${escapeMemoryHtml(record.evidence)}</a>` : escapeMemoryHtml(record.evidence);
  return `<article class="turn-memory-card" data-memory-card data-search="${escapeMemoryHtml(search)}" data-status="${escapeMemoryHtml(record.status)}" data-component="${escapeMemoryHtml(record.component)}" data-date="${escapeMemoryHtml(record.date)}"><header><span>${escapeMemoryHtml(record.status)}</span><strong>${escapeMemoryHtml(record.id)}</strong><time>${escapeMemoryHtml(record.date)}</time></header><dl><div><dt>Componentă</dt><dd>${escapeMemoryHtml(record.component)}</dd></div><div><dt>Simptom</dt><dd>${escapeMemoryHtml(record.symptom)}</dd></div><div><dt>Cauză</dt><dd>${escapeMemoryHtml(record.cause)}</dd></div><div><dt>Soluție</dt><dd>${escapeMemoryHtml(record.solution)}</dd></div><div><dt>Validare</dt><dd>${escapeMemoryHtml(record.validation)}</dd></div><div><dt>Dovezi</dt><dd>${evidence}</dd></div></dl></article>`;
}

function renderMemoryControls(scope: string, records: Array<EvolutionRecord | SolutionRecord>): string {
  const statuses = [...new Set(records.map((record) => record.status))].sort();
  const components = [...new Set(records.map((record) => record.component))].sort();
  return `<div class="turn-memory-controls" data-memory-controls="${scope}"><label><span>Expresie exactă / cuvinte-cheie</span><input type="search" data-memory-search="${scope}" placeholder="Caută în memoria verificată" /></label><label><span>Status</span><select data-memory-status="${scope}"><option value="">Toate statusurile</option>${statuses.map((status) => `<option value="${escapeMemoryHtml(status)}">${escapeMemoryHtml(status)}</option>`).join('')}</select></label><label><span>Componentă</span><select data-memory-component="${scope}"><option value="">Toate componentele</option>${components.map((component) => `<option value="${escapeMemoryHtml(component)}">${escapeMemoryHtml(component)}</option>`).join('')}</select></label><output data-memory-count="${scope}"></output></div>`;
}

export function renderTurnOperationalMemory(): string {
  return `<section id="turn-operational-memory" class="turn-operational-memory" aria-label="Memorie operațională AGM"><header class="turn-section-heading"><span class="turn-eyebrow">CONTROL TOWER · MEMORY</span><h2>Istoric &amp; Evoluție</h2><p>Memorie read-only, căutabilă, legată de versiunile și dovezile deja păstrate în Turn. Statusurile istorice nu reprezintă starea operațională curentă.</p></header>${renderMemoryControls('evolution', evolutionRecords)}<div class="turn-memory-grid" data-memory-results="evolution">${evolutionRecords.map(renderEvolutionCard).join('')}</div><p class="turn-memory-empty" data-memory-empty="evolution" hidden>Nu există rezultate în memoria verificată.</p></section><section id="turn-incidents-solutions" class="turn-operational-memory" aria-label="Incidente și soluții"><header class="turn-section-heading"><span class="turn-eyebrow">CONTROL TOWER · INCIDENT MEMORY</span><h2>Incidente &amp; Soluții</h2><p>Simptom, cauză, soluție și validare; absența dovezii rămâne explicită ca NOT PROVEN.</p></header>${renderMemoryControls('solutions', solutionRecords)}<div class="turn-memory-grid" data-memory-results="solutions">${solutionRecords.map(renderSolutionCard).join('')}</div><p class="turn-memory-empty" data-memory-empty="solutions" hidden>Nu există rezultate în memoria verificată.</p></section>`;
}

export function bindTurnOperationalMemory(): void {
  document.querySelectorAll<HTMLElement>('[data-memory-controls]').forEach((controls) => {
    const scope = controls.dataset.memoryControls ?? '';
    const apply = () => {
      const input = controls.querySelector<HTMLInputElement>('[data-memory-search]');
      const status = controls.querySelector<HTMLSelectElement>('[data-memory-status]')?.value ?? '';
      const component = controls.querySelector<HTMLSelectElement>('[data-memory-component]')?.value ?? '';
      const query = input?.value.trim().toLocaleLowerCase() ?? '';
      const cards = [...document.querySelectorAll<HTMLElement>(`[data-memory-results="${scope}"] [data-memory-card]` )];
      let visible = 0;
      cards.forEach((card) => {
        const match = (!query || (card.dataset.search ?? '').includes(query)) && (!status || card.dataset.status === status) && (!component || card.dataset.component === component);
        card.hidden = !match;
        if (match) visible += 1;
      });
      const empty = document.querySelector<HTMLElement>(`[data-memory-empty="${scope}"]`);
      if (empty) empty.hidden = visible !== 0;
      const count = controls.querySelector<HTMLOutputElement>('[data-memory-count]');
      if (count) count.value = `${visible} rezultat${visible === 1 ? '' : 'e'} · sursă verificată`;
    };
    controls.querySelectorAll('input, select').forEach((control) => control.addEventListener('input', apply));
    controls.querySelectorAll('select').forEach((control) => control.addEventListener('change', apply));
    apply();
  });
}
