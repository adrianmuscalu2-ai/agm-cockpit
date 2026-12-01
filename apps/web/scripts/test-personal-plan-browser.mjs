import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireWeb = createRequire(path.join(webRoot, 'package.json'));
const { build } = createRequire(requireWeb.resolve('vite/package.json'))('esbuild');
const output = process.env.AGM_PLAN_BROWSER_EVIDENCE || 'D:/AGM-Development/temp/agma-evolution-20261129/browser';
const bundle = await build({ stdin: { contents: `import { renderPremiumAssistantView } from './src/premium-voice-shell/premium-assistant.view';
import { bindPremiumAssistantRuntime } from './src/premium-voice-shell/premium-assistant.runtime';
document.body.innerHTML=renderPremiumAssistantView('ro',value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'));
sessionStorage.setItem('agm.auth.accessToken','SYNTHETIC_FIXTURE_ONLY');
bindPremiumAssistantRuntime();`, resolveDir: webRoot, loader: 'ts' }, bundle: true, write: false, outfile: 'fixture.js', format: 'esm', platform: 'browser', define: { 'import.meta.env': '{"DEV":true}' } });
let styles = await readFile(path.join(webRoot, 'src/styles.css'), 'utf8');
for (const match of [...styles.matchAll(/@import '([^']+)';/g)]) {
  styles = styles.replace(match[0], await readFile(path.resolve(webRoot, 'src', match[1]), 'utf8'));
}
const plans = new Map(); const providerRequests = []; const saveRequests = [];
let saveCalls = 0; let rejectWrites = false; let loseNextResponse = false;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === '/premium/assistant') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<html lang="ro"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style></head><body><script type="module" src="/fixture.js"></script></body></html>`); return; }
  let body = ''; for await (const chunk of req) body += chunk;
  const input = body ? JSON.parse(body) : null;
  res.setHeader('Content-Type', 'application/json');
  const base = '/api/v1/premium-assistant/plans'; let data;
  if (url.pathname === base && req.method === 'POST') {
    saveCalls++; saveRequests.push(input); await new Promise(resolve => setTimeout(resolve, 100));
    if (rejectWrites) { res.statusCode = 503; res.end('{}'); return; }
    const { moduleId, tripId, operationalCaseId, situationId } = input;
    data = [...plans.values()].find(plan => plan.saveRequestId === input.saveRequestId)
      ?? { ...input, id: randomUUID(), boundary: { moduleId, tripId, operationalCaseId, situationId }, contractVersion: 'agma.personal-plan.v1', state: 'PROPOSED', executionVerified: false, scheduled: false };
    plans.set(data.id, data);
    if (loseNextResponse) { loseNextResponse = false; res.end('{'); return; }
  } else if (url.pathname === base && req.method === 'GET') data = [...plans.values()];
  else if (url.pathname.startsWith(base + '/')) {
    const id = url.pathname.slice(base.length + 1);
    if (!plans.has(id)) { res.statusCode = 404; res.end('{}'); return; }
    if (req.method === 'DELETE') { plans.delete(id); data = { id, deleted: true }; } else data = plans.get(id);
  } else if (url.pathname === '/api/v1/premium-assistant/respond') {
    providerRequests.push(input);
    data = { contractVersion: 'premium-assistant.v1', kind: 'answer', provider: 'agm', text: 'Propun oprirea la 15:00. Nu am programat un eveniment.', productId: 'agm-cockpit', moduleId: input.moduleId, contextRefs: [], sourceTrace: { traceId: 'fixture', status: 'NO_VERIFIED_SOURCES', counts: { total: 0, library: 0, live: 0, cache: 0 } }, externalEffectPerformed: false, cache: { disposition: 'MISS', ttlSeconds: 0 }, timing: { serverTotalMs: 1, timeToFirstTokenMs: 1 } };
  } else { res.statusCode = 404; res.end('{}'); return; }
  res.end(JSON.stringify({ data }));
});
let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  assert.equal((await page.goto(origin + '/premium/assistant')).status(), 200);
  await page.locator('[data-plan-title]').fill('Oprire de test');
  await page.locator('[data-plan-goal]').fill('Organizează oprirea de mâine');
  await page.locator('[data-plan-steps]').fill('Oprire propusă la ora 14');
  await page.locator('[data-plan-save]').evaluate(button => { button.click(); button.dispatchEvent(new MouseEvent('click')); });
  await page.locator('[data-plan-status]').filter({ hasText: 'Plan salvat.' }).waitFor(); assert.equal(saveCalls, 1);
  const first = [...plans.keys()][0];
  await page.reload();
  await page.locator('[data-plan-list]').click(); await page.locator(`[data-plan-select] option[value="${first}"]`).waitFor({ state: 'attached' });
  await page.locator('[data-plan-select]').selectOption(first); await page.locator('[data-plan-resume]').click();
  await page.locator('[data-plan-status]').filter({ hasText: 'Plan reluat' }).waitFor();
  assert.equal(await page.locator('[data-plan-steps]').inputValue(), 'Oprire propusă la ora 14');
  await page.locator('[data-assistant-transcript]').fill('Mut-o la ora 15'); await page.locator('[data-assistant-confirm]').click();
  await page.locator('[data-assistant-response]').filter({ hasText: 'Propun oprirea' }).waitFor();
  assert.equal(providerRequests.at(-1).savedPlanId, first);
  await mkdir(output, { recursive: true });
  await page.locator('[data-personal-plans]').screenshot({ path: path.join(output, 'desktop-resumed.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-personal-plans]').screenshot({ path: path.join(output, 'mobile-resumed.png') });
  const widths = await page.locator('[data-personal-plans]').evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  assert.ok(widths.scroll <= widths.client + 1, 'personal plan panel must not overflow');
  rejectWrites = true; await page.locator('[data-plan-save]').click();
  await page.locator('[data-plan-status]').filter({ hasText: 'Operația nu a fost confirmată' }).waitFor(); assert.equal(plans.size, 1);
  await page.locator('[data-plan-delete]').click(); await page.locator('[data-plan-status]').filter({ hasText: 'Versiunea a fost ștearsă' }).waitFor();
  await page.locator('[data-assistant-transcript]').fill('Salut');
  await Promise.all([page.waitForResponse(response => response.url().endsWith('/premium-assistant/respond')), page.locator('[data-assistant-confirm]').click()]);
  assert.equal(providerRequests.at(-1).savedPlanId, undefined);
  assert.equal(plans.size, 0); assert.deepEqual(errors, []);
  rejectWrites = false; loseNextResponse = true;
  await page.locator('[data-plan-clear]').click();
  await page.locator('[data-plan-title]').fill('Retry test');
  await page.locator('[data-plan-goal]').fill('Lost response');
  await page.locator('[data-plan-steps]').fill('Reviewed proposal');
  await page.locator('[data-plan-save]').click();
  await page.locator('[data-plan-status]').filter({ hasText: 'Operația nu a fost confirmată' }).waitFor();
  assert.equal(plans.size, 1);
  const ambiguous = saveRequests.at(-1);
  assert.match(ambiguous.saveRequestId, /^[0-9a-f-]{36}$/i);
  await page.locator('[data-plan-save]').click();
  await page.locator('[data-plan-status]').filter({ hasText: 'Plan salvat.' }).waitFor();
  assert.deepEqual(saveRequests.at(-1), ambiguous, 'retry must retain exact reviewed payload and request key');
  assert.equal(plans.size, 1, 'lost response retry must not duplicate the proposal');
  await page.locator('[data-plan-steps]').fill('Changed proposal');
  await page.locator('[data-plan-save]').click();
  await page.waitForFunction(() => !document.querySelector('[data-plan-save]').disabled);
  assert.notEqual(saveRequests.at(-1).saveRequestId, ambiguous.saveRequestId);
  assert.equal(plans.size, 2);
  assert.deepEqual(errors, []);
  const savesBeforePrepare=saveCalls;
  await page.locator('[data-assistant-transcript]').fill('Pregateste un plan scurt');
  await Promise.all([page.waitForResponse(response => response.url().endsWith('/premium-assistant/respond')), page.locator('[data-assistant-confirm]').click()]);
  await page.waitForFunction(()=>document.querySelector('[data-assistant-response]').dataset.planEligible==='true');
  await page.locator('[data-plan-prepare]').click();
  assert.equal(await page.locator('[data-plan-goal]').inputValue(),'Pregateste un plan scurt');
  assert.ok((await page.locator('[data-plan-steps]').inputValue()).includes('Propun oprirea'));
  assert.equal(saveCalls,savesBeforePrepare,'prepare must never save automatically');
  const preparedSteps=await page.locator('[data-plan-steps]').inputValue();
  await page.locator('[data-assistant-transcript]').fill('Different unsent request');
  await page.locator('[data-plan-prepare]').click();
  assert.equal(await page.locator('[data-plan-steps]').inputValue(),preparedSteps,'stale answer is not a new plan');
  const hashes = {};
  for (const file of ['personal-plan.runtime.ts','premium-assistant.runtime.ts','premium-assistant.view.ts','premium-assistant.client.ts']) hashes[file] = createHash('sha256').update(await readFile(path.join(webRoot,'src/premium-voice-shell',file))).digest('hex');
  await writeFile(path.join(output,'report.json'),JSON.stringify({ at: new Date().toISOString(), status: 'PASS_LOCAL_FIXTURE', target: origin + '/premium/assistant', browserPluginStatus: 'PASS', integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE', browserSessionStatus: 'PASS', targetPageStatus: 'PASS', scenarios: ['explicit save','double click suppression','reload/list/resume','selected plan in real runtime request','mobile overflow','server failure not reported saved','delete','prepare from conversation without save','reject stale conversation preparation'], hashes, pageErrors: errors, productionRequests: 0, physicalAudioValidated: false, liveDatabaseValidated: false },null,2));
  console.log('PASS_LOCAL_FIXTURE personal plans: ' + output);
} finally { await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
