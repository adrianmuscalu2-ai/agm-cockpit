import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const output = path.resolve(root, '../../evidence/agma-device-clock-20261129');
await mkdir(output, { recursive: true });
const bundle = await build({ stdin: { resolveDir: root, loader: 'ts', contents: `
import {renderPremiumAssistantView} from './src/premium-voice-shell/premium-assistant.view';
import {bindPremiumAssistantRuntime} from './src/premium-voice-shell/premium-assistant.runtime';
import {deviceClockAnswer} from './src/premium-voice-shell/device-clock';
import {lockedReply} from './src/locked-assistant/commands';
window.clockAnswer=deviceClockAnswer;window.lockedReply=lockedReply;
document.body.innerHTML=renderPremiumAssistantView('ro',v=>v);
bindPremiumAssistantRuntime();` }, bundle: true, write: false, outfile: 'fixture.js', format: 'esm', define: { 'import.meta.env': '{"DEV":true}' } });
let providerCalls = 0;
const server = createServer((req, res) => {
  if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (req.url?.includes('/api/')) { providerCalls++; res.writeHead(503); res.end('{}'); return; }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<html><body><script type="module" src="/fixture.js"></script></body></html>');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const timezoneId of ['Europe/Berlin', 'America/New_York']) {
    const page = await browser.newPage({ timezoneId });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, getVoices() { return []; }, speak(u) { setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0); } } });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const check = await page.evaluate(() => {
      const now = new Date('2026-11-29T14:05:00Z');
      return { time: window.clockAnswer('Ce oră este?', 'ro', now), locked: window.lockedReply('Ce oră este?', now).text,
        date: window.clockAnswer('Ce zi este azi?', 'ro', now),
        refused: ['ce ora este la New York', 'ce ora este si trimite email', 'muta intalnirea la ora 15'].map(v => window.clockAnswer(v, 'ro', now)) };
    });
    assert.equal(check.time, timezoneId === 'Europe/Berlin' ? 'Este ora 15:05.' : 'Este ora 09:05.');
    assert.equal(check.locked, check.time);
    assert.match(check.date, /29 noiembrie 2026/);
    assert.deepEqual(check.refused, [null, null, null]);
    for (const question of ['Ce oră este?', 'Cât este ceasul acum?', 'Ce zi este azi?']) {
      await page.locator('[data-assistant-transcript]').fill(question);
      await page.locator('[data-assistant-confirm]').click();
      await page.waitForFunction(q => {
        const history = JSON.parse(sessionStorage.getItem('agm.premium.assistant.history.v2') || '[]');
        return history.at(-2)?.text === q && history.at(-1)?.role === 'assistant';
      }, question);
      await page.locator('[data-assistant-response]').filter({ hasText: question.includes('zi') ? 'Astăzi este' : 'Este ora' }).waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-premium-assistant]')?.dataset.activeVoiceTurn);
    }
    results.push({ timezoneId, status: 'PASS', fixedTimeAnswer: check.time, runtimeQuestions: 3 });
    await page.close();
  }
  assert.equal(providerCalls, 0, 'Clock requests must never reach API/LLM');
  await writeFile(path.join(output, 'tests.json'), JSON.stringify({ results, apiCalls: providerCalls, physicalValidation: 'NOT_VALIDATED' }, null, 2));
  console.log(JSON.stringify({ results, apiCalls: providerCalls }));
} finally { await browser.close(); await new Promise(r => server.close(r)); }
