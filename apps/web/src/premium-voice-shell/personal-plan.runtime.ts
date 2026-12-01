import type { createPremiumAssistantClient, PersonalPlan, SavePersonalPlan } from './premium-assistant.client';

const copy = {
  ro: { title: 'Planuri personale', hint: 'Salvează doar planul pe care l-ai verificat. Salvarea nu programează evenimente și nu execută pașii.', name: 'Titlu', goal: 'Obiectiv', steps: 'Pași propuși, câte unul pe rând', save: 'Salvează planul verificat', load: 'Arată planurile salvate', resume: 'Reia planul selectat', remove: 'Șterge versiunea selectată', clear: 'Plan nou / încheie reluarea', saved: 'Plan salvat. Pașii rămân propuși.', resumed: 'Plan reluat pentru conversație. Pașii nu au fost executați.', deleted: 'Versiunea a fost ștearsă. Alte versiuni se păstrează.', failure: 'Operația nu a fost confirmată. Verifică sesiunea și conexiunea înainte să reîncerci.', choose: 'Alege un plan', wrongContext: 'Planul aparține altui context. Deschide contextul potrivit pentru a-l relua.', empty: 'Completează titlul, obiectivul și cel puțin un pas.' },
  en: { title: 'Personal plans', hint: 'Save only a plan you have reviewed. Saving does not schedule events or execute steps.', name: 'Title', goal: 'Goal', steps: 'Proposed steps, one per line', save: 'Save reviewed plan', load: 'Show saved plans', resume: 'Resume selected plan', remove: 'Delete selected version', clear: 'New plan / stop resuming', saved: 'Plan saved. Steps remain proposed.', resumed: 'Plan resumed for conversation. Steps have not been executed.', deleted: 'Version deleted. Other versions are retained.', failure: 'The operation was not confirmed. Check your session and connection before retrying.', choose: 'Choose a plan', wrongContext: 'This plan belongs to another context. Open that context to resume it.', empty: 'Enter a title, goal and at least one step.' },
  de: { title: 'Persönliche Pläne', hint: 'Speichern Sie nur einen geprüften Plan. Speichern legt keine Termine an und führt keine Schritte aus.', name: 'Titel', goal: 'Ziel', steps: 'Vorgeschlagene Schritte, einer pro Zeile', save: 'Geprüften Plan speichern', load: 'Gespeicherte Pläne anzeigen', resume: 'Ausgewählten Plan fortsetzen', remove: 'Ausgewählte Version löschen', clear: 'Neuer Plan / Fortsetzung beenden', saved: 'Plan gespeichert. Die Schritte bleiben Vorschläge.', resumed: 'Plan für das Gespräch geladen. Schritte wurden nicht ausgeführt.', deleted: 'Version gelöscht. Andere Versionen bleiben erhalten.', failure: 'Vorgang nicht bestätigt. Prüfen Sie Sitzung und Verbindung vor einem neuen Versuch.', choose: 'Plan auswählen', wrongContext: 'Dieser Plan gehört zu einem anderen Kontext. Öffnen Sie diesen, um fortzufahren.', empty: 'Titel, Ziel und mindestens einen Schritt eingeben.' },
};
const messages = (language: string) => copy[language as keyof typeof copy] ?? copy.en;

export function renderPersonalPlans(language: string) {
  const m = messages(language);
  return `<style>[data-personal-plans].premium-module{display:block}[data-personal-plans] .premium-module-content{width:100%;min-width:0}[data-personal-plans] label{display:grid;gap:6px;margin:12px 0}[data-personal-plans] input,[data-personal-plans] textarea,[data-personal-plans] select{box-sizing:border-box;width:100%;min-height:44px;padding:10px;font:inherit;color:inherit;background:transparent;border:1px solid #63758b;border-radius:8px}[data-personal-plans] button{min-height:44px;padding:8px;white-space:normal}[data-personal-plans] .premium-assistant-controls{display:flex;flex-wrap:wrap;gap:8px}</style><section class="premium-module" data-personal-plans><div class="premium-module-content"><h2>${m.title}</h2><p>${m.hint}</p>
    <button type="button" data-plan-prepare>${language==='ro'?'Pregătește din conversație':'Prepare from conversation'}</button><p>${language==='ro'?'Lista arată cele mai recente 40 de versiuni.':'The list shows the latest 40 versions.'}</p><label>${m.name}<input data-plan-title maxlength="180"></label>
    <label>${m.goal}<textarea data-plan-goal maxlength="2000" rows="2"></textarea></label>
    <label>${m.steps}<textarea data-plan-steps maxlength="10020" rows="4"></textarea></label>
    <div class="premium-assistant-controls"><button type="button" data-plan-save>${m.save}</button><button type="button" data-plan-clear>${m.clear}</button><button type="button" data-plan-list>${m.load}</button></div>
    <label>${m.choose}<select data-plan-select><option value="">${m.choose}</option></select></label>
    <div class="premium-assistant-controls"><button type="button" data-plan-resume>${m.resume}</button><button type="button" data-plan-delete>${m.remove}</button></div>
    <p role="status" aria-live="polite" data-plan-status></p></div></section>`;
}

export function bindPersonalPlans(root: HTMLElement, language: string, client: ReturnType<typeof createPremiumAssistantClient>, boundary: () => PersonalPlan['boundary'], surface: 'ANDROID' | 'BROWSER') {
  const section = root.querySelector<HTMLElement>('[data-personal-plans]');
  let selected: string | undefined; let disposed = false; let busy = false;
  let pendingSave: { content: string; request: SavePersonalPlan } | undefined;
  if (!section) return { selectedId: () => selected, dispose: () => { disposed = true; } };
  const m = messages(language);
  const title = section.querySelector<HTMLInputElement>('[data-plan-title]')!;
  const goal = section.querySelector<HTMLTextAreaElement>('[data-plan-goal]')!;
  const steps = section.querySelector<HTMLTextAreaElement>('[data-plan-steps]')!;
  const select = section.querySelector<HTMLSelectElement>('[data-plan-select]')!;
  const status = section.querySelector<HTMLElement>('[data-plan-status]')!;
  const listeners: Array<() => void> = [];
  const on = (selector: string, action: () => Promise<void>) => {
    const button = section.querySelector<HTMLButtonElement>(selector)!;
    const handler = async () => {
      if (busy || disposed) return;
      busy = true; section.querySelectorAll('button').forEach(item => { item.disabled = true; });
      try { await action(); } catch { if (!disposed) status.textContent = m.failure; }
      finally { busy = false; if (!disposed) section.querySelectorAll('button').forEach(item => { item.disabled = false; }); }
    };
    button.addEventListener('click', handler); listeners.push(() => button.removeEventListener('click', handler));
  };
  const display = (plan: PersonalPlan) => {
    title.value = plan.title; goal.value = plan.goal; steps.value = plan.steps.join('\n'); selected = plan.id; pendingSave = undefined;
  };
  const options = (plans: PersonalPlan[]) => {
    select.replaceChildren(new Option(m.choose, ''), ...plans.map(plan => new Option(plan.title, plan.id)));
  };
  on('[data-plan-prepare]', async () => {
    const transcript=root.querySelector<HTMLTextAreaElement>('[data-assistant-transcript]');
    const response=root.querySelector<HTMLElement>('[data-assistant-response]');
    if(!transcript?.value.trim() || response?.dataset.planEligible!=='true' || response.dataset.answerFor!==transcript.value.trim() || !response.textContent?.trim()) { status.textContent=language==='ro'?'Cere mai întâi un plan în conversație, apoi verifică răspunsul.':'First request a plan in conversation and review the response.'; return; }
    const proposed=response.textContent.trim().split(/\n+|(?<=[.!?])\s+/).flatMap(line=>line.match(/.{1,500}(?:\s|$)|.{1,500}/g)??[]).map(line=>line.trim()).filter(Boolean);
    if(proposed.length>20){status.textContent=language==='ro'?'Cere un plan mai scurt, cu maximum 20 de pași.':'Request a shorter plan, at most 20 steps.';return;}
    selected=undefined;pendingSave=undefined;select.value='';title.value=transcript.value.trim().slice(0,180);goal.value=transcript.value.trim();steps.value=proposed.join('\n');
    status.textContent=language==='ro'?'Plan pregătit pentru verificare. Nu este încă salvat.':'Plan prepared for review. Not saved yet.';
  });
  on('[data-plan-list]', async () => { const plans = await client.listPlans(); if (!disposed) options(plans); });
  on('[data-plan-save]', async () => {
    const proposedSteps = steps.value.split('\n').map(step => step.trim()).filter(Boolean);
    if (!title.value.trim() || !goal.value.trim() || !proposedSteps.length) { status.textContent = m.empty; return; }
    const proposal = { ...boundary(), title: title.value.trim(), goal: goal.value.trim(), steps: proposedSteps,
      ...(selected ? { previousPlanId: selected } : {}), approvalEvidence: 'EXPLICIT_PERSONAL_PLAN_SAVE_BUTTON', surface };
    const content = JSON.stringify(proposal);
    // Retain the exact reviewed request after an ambiguous network failure.
    // A changed proposal or explicit new-plan action starts a new operation.
    if (!pendingSave || pendingSave.content !== content) pendingSave = { content,
      request: { ...proposal, saveRequestId: crypto.randomUUID(), userApprovedAt: new Date().toISOString() } };
    const plan = await client.savePlan(pendingSave.request);
    if (disposed) return; display(plan); options([plan]); select.value = plan.id; status.textContent = m.saved;
  });
  on('[data-plan-resume]', async () => {
    if (!select.value) { status.textContent = m.choose; return; }
    const plan = await client.getPlan(select.value); if (disposed) return;
    const current = boundary();
    if ((['moduleId', 'tripId', 'operationalCaseId', 'situationId'] as const).some(key => (plan.boundary[key] ?? null) !== (current[key] ?? null))) { status.textContent = m.wrongContext; return; }
    display(plan); status.textContent = m.resumed;
  });
  on('[data-plan-delete]', async () => {
    const id = select.value; if (!id) { status.textContent = m.choose; return; }
    await client.deletePlan(id); if (disposed) return;
    pendingSave = undefined;
    if (selected === id) { selected = undefined; title.value = ''; goal.value = ''; steps.value = ''; }
    select.querySelectorAll('option').forEach(option => { if (option.value === id) option.remove(); }); status.textContent = m.deleted;
  });
  on('[data-plan-clear]', async () => { selected = undefined; pendingSave = undefined; title.value = ''; goal.value = ''; steps.value = ''; select.value = ''; status.textContent = ''; });
  return { selectedId: () => selected, dispose: () => { disposed = true; listeners.forEach(remove => remove()); } };
}
