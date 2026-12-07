import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const output = path.resolve(root, '../../evidence/assistant-handoff', new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(output, { recursive: true });
const mocks = {
  '../native-audio': `export const isNativeAudioAvailable=()=>true;export const NativeAudio={addListener:async()=>({remove:async()=>{}}),stopListening:async()=>{},stopSpeaking:async()=>({queueFlushed:true}),speak:async()=>{},checkMicrophonePermission:async()=>({state:'granted'})};`,
  '../library-control-plane/profile-personal-contacts.resolver': `export const resolveProfilePersonalContactThroughAuthority=async()=>{window.contactLookups++;return {command:{handled:false},package:{status:'VERIFIED_NO_DATA'}}};`,
  '../android-action-layer/android-action.executor': `export const readAndroidActionReceipts=()=>[];export async function executeAndroidAction(text,resolution){window.handoffs.push({text,resolution});return {resolution,request:{text},result:'OPENED',target:'synthetic.android',fallback:resolution.payload?.contextText?'ASSISTANT_TEXT_CHOOSER_OPENED':null};}`,
};
const bundle = await build({ stdin: { resolveDir: root, loader: 'ts', contents: `
import {renderCopilot} from './src/premium-copilot/copilot.view';
import {bindCopilotRuntime} from './src/premium-copilot/copilot.runtime';
import {bindPremiumAssistantRuntime} from './src/premium-voice-shell/premium-assistant.runtime';
document.body.innerHTML=renderCopilot('ro',v=>v);
sessionStorage.setItem('agm.wave2a.slice1.enabled','true');
sessionStorage.setItem('agm.auth.accessToken','SYNTHETIC_FIXTURE_ONLY');
localStorage.setItem('agm.profile.application-access.v1',JSON.stringify({schemaVersion:1,driverSafetyMode:'NORMAL',entries:[{packageName:'com.synthetic.tool',appName:'Synthetic Tool',enabled:true,allowedActions:['OPEN_APP'],availability:'AVAILABLE'}]}));
window.handoffs=[];window.contactLookups=0;bindCopilotRuntime();bindPremiumAssistantRuntime();` },
  bundle: true, write: false, outfile:'fixture.js', format: 'esm', define: { 'import.meta.env': '{"DEV":true}' },
  plugins: [{ name: 'native-boundary-fixtures', setup(b) {
    b.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }],
});
let providerCalls = 0;
let styles = await readFile(path.join(root,'src/styles.css'),'utf8');
for (const match of [...styles.matchAll(/@import '([^']+)';/g)]) styles=styles.replace(match[0],await readFile(path.resolve(root,'src',match[1]),'utf8'));
const server = createServer(async (req, res) => {
  if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style><body><script type="module" src="/fixture.js"></script></body></html>`); return; }
  res.setHeader('Content-Type', 'application/json');
  if (req.url?.endsWith('/respond')) { providerCalls++; res.statusCode=503; res.end('{}'); return; }
  if (req.url?.endsWith('/capabilities')) { res.end(JSON.stringify({data:{actionProtocol:'agma.actions.v1'}})); return; }
  res.end(JSON.stringify({data:[]}));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:412,height:915}});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const cases = [
    ['Deschide AI Android','ASSISTANT',undefined],
    ['Întreabă asistentul Android cum ajung la München?','ASSISTANT','cum ajung la München?'],
    ['Transferă către asistentul Android: Sună la service și pune întâlnirea în calendar.','ASSISTANT','Sună la service și pune întâlnirea în calendar.'],
    ['Te rog, deschide aplicația Synthetic Tool.','OPEN_APP',undefined],
  ];
  for (const [index,[text,action,context]] of cases.entries()) {
    await page.locator('[data-assistant-transcript]').fill(text);
    await page.locator('[data-copilot-route]').click();
    await page.waitForFunction(count => window.handoffs.length === count, index+1);
    await page.waitForFunction(() => !document.querySelector('[data-premium-copilot]').dataset.activeVoiceTurn);
    const observed = await page.evaluate(() => window.handoffs.at(-1));
    assert.equal(observed.resolution.action,action);
    assert.equal(observed.resolution.payload?.contextText,context);
    if(context) assert.match(await page.locator('[data-assistant-response]').textContent(),/nu revine automat/);
    if(action==='ASSISTANT')assert.equal(await page.evaluate(()=>window.contactLookups),0);
    else assert.equal(observed.resolution.payload.value,'com.synthetic.tool');
  }
  assert.equal(providerCalls,0,'Explicit handoffs must work without the model provider');
  assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(output,'handoff.png'),fullPage:true});
  const report={status:'PASS',scope:'REAL_RUNTIME_SYNTHETIC_NATIVE',cases:cases.length,providerCalls,privateContactLookupsForAssistant:0,browserPluginStatus:'PASS',browserSessionStatus:'PASS',targetPageStatus:'PASS',integratedBrowserControlStatus:'PLATFORM_LIMITATION_OPTIONAL_EVIDENCE_UNAVAILABLE',phoneValidation:false};
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({output,...report}));
} finally { await browser.close(); await new Promise(r=>server.close(r)); }
