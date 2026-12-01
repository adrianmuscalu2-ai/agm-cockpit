import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const { assistantActionReview } = require('@agm/shared');
const output = path.resolve(root, '../../evidence/agma-200-20261130');
await mkdir(output, { recursive: true });
const mocks = {
  '../native-audio': `export const isNativeAudioAvailable=()=>true;export const NativeAudio={addListener:async()=>({remove:async()=>{}}),stopListening:async()=>{},stopSpeaking:async()=>({queueFlushed:true}),speak:async({text})=>{window.spoken.push(text)},checkMicrophonePermission:async()=>({state:'granted'})};`,
  '../library-control-plane/profile-personal-contacts.resolver': `export const resolveProfilePersonalContactThroughAuthority=async()=>({command:{handled:false},package:{status:'VERIFIED_NO_DATA'}});`,
  '../android-action-layer/android-action.executor': `export const readAndroidActionReceipts=()=>[];export async function executeAndroidAction(text,resolution,options={}){if(options.stillAuthorized&&!options.stillAuthorized())throw Error('STALE');window.preparations.push(resolution);if(options.agmConfirmed)window.executions.push(resolution);return {resolution,request:{text},result:options.agmConfirmed?'OPENED':'CONFIRMATION_REQUIRED',target:options.agmConfirmed?'fixture.navigation':null,fallback:null};}`,
};
const bundle = await build({ stdin: { resolveDir: root, loader: 'ts', contents: `
import {renderCopilot} from './src/premium-copilot/copilot.view';
import {bindCopilotRuntime} from './src/premium-copilot/copilot.runtime';
import {bindPremiumAssistantRuntime} from './src/premium-voice-shell/premium-assistant.runtime';
document.body.innerHTML=renderCopilot('ro',v=>v);
sessionStorage.setItem('agm.wave2a.slice1.enabled','true');
sessionStorage.setItem('agm.auth.accessToken','SYNTHETIC_FIXTURE_ONLY');
window.spoken=[];window.executions=[];window.preparations=[];bindCopilotRuntime();bindPremiumAssistantRuntime();` },
  bundle: true, write: false, outfile: 'fixture.js', format: 'esm', define: { 'import.meta.env': '{"DEV":true}' },
  plugins: [{ name: 'controlled-native-fixtures', setup(b) {
    b.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }],
});
let styles = await readFile(path.join(root, 'src/styles.css'), 'utf8');
for (const m of [...styles.matchAll(/@import '([^']+)';/g)]) styles = styles.replace(m[0], await readFile(path.resolve(root, 'src', m[1]), 'utf8'));
let legacy = false;
const requests = [];
const server = createServer(async (req, res) => {
  if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style></head><body><script type="module" src="/fixture.js"></script></body></html>`); return; }
  res.setHeader('Content-Type', 'application/json');
  if (req.url?.endsWith('/capabilities')) { res.statusCode = legacy ? 404 : 200; res.end(JSON.stringify({ data: { actionProtocol: 'agma.actions.v1' } })); return; }
  if (req.url?.endsWith('/respond')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const request = JSON.parse(body); requests.push(request);
    const args = { action: 'NAVIGATION', value: request.confirmedText.includes('Hamburg') ? 'Atelier Hamburg' : 'Atelier Berlin', contactName: null, contextText: null, subject: null, startIso: null, hour: null, minute: null };
    const proposal = { protocol: 'agma.actions.v1', id: randomUUID(), expiresAtEpochMs: Date.now() + 300000, arguments: args };
    res.end(JSON.stringify({ data: { contractVersion: 'premium-assistant.v1', kind: 'answer', text: legacy ? 'Putem continua conversația.' : assistantActionReview(args, 'ro'), provider: 'agm', productId: 'agm-cockpit', moduleId: 'premium-cockpit', contextRefs: [], sourceTrace: { traceId: 'fixture' }, timing: {}, externalEffectPerformed: false, ...(legacy ? {} : { actionProposal: proposal, conversation: { status: 'RESTORED', persistence: 'EPHEMERAL', ttlSeconds: 1800 } }) } })); return;
  }
  res.end(JSON.stringify({ data: [] }));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  async function ask(text, destination) {
    await page.locator('[data-assistant-transcript]').fill(text);
    await page.locator('[data-copilot-route]').click();
    await page.locator('[data-assistant-action-summary]').filter({ hasText: destination }).waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-premium-copilot]').dataset.activeVoiceTurn);
  }
  await ask('Trebuie sa ajung la gara centrala din Berlin. Te rog sa pregatesti navigatia; asteapta confirmarea mea.', 'Atelier Berlin');
  assert.equal(await page.locator('[data-capability-preview]').isVisible(), false);
  assert.equal(await page.evaluate(() => window.executions.length), 0);
  await page.locator('[data-assistant-transcript]').fill('Ce oră este?');
  await page.locator('[data-copilot-route]').click();
  await page.locator('[data-assistant-response]').filter({ hasText: 'Este ora' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-premium-copilot]').dataset.activeVoiceTurn);
  await ask('De fapt, prefer Hamburg.', 'Atelier Hamburg');
  assert.equal(requests.length, 2);
  assert.ok(requests[1].history.some(turn => turn.text.includes('Atelier Berlin')));
  assert.ok(!requests[1].history.some(turn => turn.text.includes('Este ora')));
  assert.equal(await page.evaluate(() => window.executions.length), 0);
  await page.locator('[data-assistant-action-panel]').screenshot({ path: path.join(output, 'proposal-review-mobile.png') });
  await page.locator('[data-assistant-action-confirm]').evaluate(button => { button.click(); button.click(); });
  await page.waitForFunction(() => window.executions.length === 1);
  assert.equal(await page.evaluate(() => window.executions[0].payload.value), 'Atelier Hamburg');
  assert.equal(await page.evaluate(() => window.executions.length), 1);
  await ask('Ajută-mă să duc la capăt următorul pas.', 'Atelier Berlin');
  await page.locator('[data-assistant-action-reject]').click();
  assert.equal(await page.evaluate(() => window.executions.length), 1);
  legacy = true;
  await page.reload();
  await page.locator('[data-assistant-transcript]').fill('Ajută-mă să duc la capăt următorul pas.');
  await page.locator('[data-copilot-route]').click();
  await page.locator('[data-assistant-response]').filter({ hasText: 'Putem continua' }).waitFor();
  const last = requests.at(-1);
  assert.equal(last.actionProtocol, undefined); assert.equal(last.deviceNow, undefined); assert.equal(last.deviceTimeZone, undefined);
  assert.deepEqual(errors, []);
  const result = { status: 'PASS', scope: 'REAL_UI_CLIENT_WITH_PROVIDER_AND_NATIVE_EXECUTOR_FIXTURES', checks: ['review-before-execution', 'local-interruption-keeps-server-context', 'natural-correction', 'only-latest-destination', 'double-confirm-single-handoff', 'cancel-no-handoff', 'legacy-capability-negotiation'], physicalValidation: false };
  await writeFile(path.join(output, 'browser-tests.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); await new Promise(r => server.close(r)); }
