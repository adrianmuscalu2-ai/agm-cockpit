import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const output = path.resolve(root, '../../evidence/agma-lockscreen-20261129');
await mkdir(output, { recursive: true });
const mocks = {
  '@capacitor/core': `export const Capacitor={isNativePlatform:()=>true};export const registerPlugin=()=>({close:async()=>{window.closedCount++},unlock:async()=>{window.unlockCount++}});`,
  '../native-audio': `export const NativeAudio={checkMicrophonePermission:async()=>({state:window.permission}),speak:async({text})=>{window.spoken.push(text)},startListening:async()=>{window.listens++;return {text:window.inputs.shift()||'stop'}},stopListening:async()=>{window.stops++},stopSpeaking:async()=>{window.stops++}};`,
  '../android-action-layer/permission-guardian.client': `export async function evaluatePermissionRequest(){window.guardianCalls++;if(window.delayGuardian)await new Promise(r=>window.releaseGuardian=r);return {authorityGranted:window.approved}};`,
};
const bundle = await build({ entryPoints: [path.join(root, 'src/locked-assistant/main.ts')], bundle: true, write: false, format: 'esm', plugins: [{ name: 'explicit-native-fixtures', setup(b) {
  b.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
} }] });
const html = (await readFile(path.join(root, 'locked-assistant.html'), 'utf8')).replace('/src/locked-assistant/main.ts', '/fixture.js');
const server = createServer((req, res) => {
  res.setHeader('Content-Type', req.url === '/fixture.js' ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(req.url === '/fixture.js' ? bundle.outputFiles[0].text : html);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const scenario of [
    { name: 'time-and-stop', inputs: ['ce ora este', 'stop'], approved: true, expectedListens: 2 },
    { name: 'date-help-and-stop', inputs: ['ce zi este azi', 'ce poti face', 'stop'], approved: true, expectedListens: 3 },
    { name: 'spoken-unlock', inputs: ['deblocheaza telefonul'], approved: true, expectedListens: 1 },
    { name: 'private-request-needs-unlock', inputs: ['citeste emailul meu'], approved: true, expectedListens: 1 },
    { name: 'compound-command-needs-unlock', inputs: ['ce ora este si trimite email'], approved: true, expectedListens: 1 },
    { name: 'guardian-denied-no-audio', inputs: [], approved: false, expectedListens: 0 },
    { name: 'permission-denied-no-audio', inputs: [], approved: true, permission: 'denied', expectedListens: 0 },
    { name: 'cancel-before-guardian-result', inputs: [], approved: true, delayGuardian: true, expectedListens: 0 },
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(s => Object.assign(window, { permission: 'granted', spoken: [], listens: 0, stops: 0, guardianCalls: 0, unlockCount: 0, closedCount: 0, ...s }), scenario);
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    if (scenario.delayGuardian) {
      await page.waitForFunction(() => typeof window.releaseGuardian === 'function');
      await page.click('#stop');
      await page.evaluate(() => window.releaseGuardian());
    }
    await page.waitForFunction(() => window.stops >= 2);
    const state = await page.evaluate(() => ({ listens: window.listens, spoken: window.spoken, text: document.querySelector('#status').textContent }));
    assert.equal(state.listens, scenario.expectedListens, scenario.name);
    if (!scenario.approved || scenario.permission === 'denied' || scenario.delayGuardian) assert.equal(state.spoken.length, 0);
    if (scenario.name.includes('needs-unlock')) {
      assert.match(state.text, /deblochează telefonul/);
      await page.click('#unlock');
      await page.waitForFunction(() => window.unlockCount === 1);
    }
    if (scenario.name === 'time-and-stop') assert.ok(state.spoken.some(text => text.startsWith('Este ora ')));
    if (scenario.name === 'date-help-and-stop') assert.ok(state.spoken.some(text => text.startsWith('Astăzi este ')));
    if (scenario.name === 'spoken-unlock') await page.waitForFunction(() => window.unlockCount === 1);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(output, `${scenario.name}.png`), fullPage: true });
    results.push({ name: scenario.name, status: 'PASS', scope: 'CONTROLLED_BROWSER_NATIVE_AND_GUARDIAN_FIXTURES' });
    await page.close();
  }
  await writeFile(path.join(output, 'browser-tests.json'), JSON.stringify({ results, physicalPhoneValidated: false, browserPluginStatus: 'PASS', integratedBrowserControlStatus: 'PLATFORM_LIMITATION_SESSION_ATTACHMENT_MISSING', browserSessionStatus: 'PASS', targetPageStatus: 'PASS' }, null, 2));
  console.log(JSON.stringify(results));
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
