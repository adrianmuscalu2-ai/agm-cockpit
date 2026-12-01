import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.join(root, '..', '..', 'evidence', 'turn-copilot', runId);
const target = 'http://127.0.0.1:5174/turn';
await mkdir(output, { recursive: true });
const viteEntry = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
let server;
const ready = async () => { try { return (await fetch('http://127.0.0.1:5174/', { signal: AbortSignal.timeout(800) })).status === 200; } catch { return false; } };
if (!await ready()) {
  server = spawn(process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', '5174', '--strictPort'], { cwd: root, windowsHide: true, stdio: 'ignore' });
  for (let i = 0; i < 100 && !await ready(); i += 1) await new Promise((resolve) => setTimeout(resolve, 250));
}
let browser;
let fatal = null;
const results = [];
try {
  if (!await ready()) throw new Error('CONTROLLED_TARGET_5174_UNAVAILABLE');
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await page.addInitScript(() => {
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({ privacyPolicyVersion: 'privacy-v2026.07.13', termsVersion: 'terms-v2026.07.13', acceptedAt: new Date().toISOString() }));
    localStorage.setItem('agm.tutorial.completed.v1', new Date().toISOString());
    window.__spoken = [];
    class TestUtterance { constructor(text) { this.text = text; } }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: TestUtterance });
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(utterance) { window.__spoken.push(utterance.text); utterance.onstart?.(); utterance.onend?.(); } } });
  });
  const response = await page.goto(target, { waitUntil: 'networkidle', timeout: 45_000 });
  if (!response?.ok()) throw new Error(`TARGET_HTTP_${response?.status() ?? 'NO_RESPONSE'}`);
  for (const selector of ['#acceptLegalNotice', '#closeTutorial', '#skipRoadmapInvitation']) {
    const control = page.locator(selector);
    if (await control.isVisible().catch(() => false)) await control.click();
  }
  const copilot = page.locator('[data-turn-copilot]');
  const navLink = page.locator('[data-turn-copilot-nav]');
  if (await navLink.count() !== 1) throw new Error('COPILOT_NAVIGATION_ENTRY_MISSING');
  await navLink.click();
  await page.waitForFunction(() => location.hash === '#turn-agma-copilot');
  await copilot.waitFor({ state: 'visible' });
  const layout = await page.evaluate(() => {
    const rect = (selector) => { const element = document.querySelector(selector); if (!element) throw new Error(`MISSING:${selector}`); const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    return { sidebar: rect('.turn-copilot-sidebar'), history: rect('.turn-copilot-history-panel'), avatar: rect('.turn-copilot-visual'), answer: rect('.turn-copilot-answer'), question: rect('.turn-copilot-transcript'), alerts: rect('.turn-copilot-alerts') };
  });
  if (!(layout.sidebar.right <= layout.avatar.x && layout.avatar.right <= layout.question.x && layout.history.x < layout.avatar.x && layout.answer.y >= layout.avatar.bottom && layout.alerts.y >= layout.question.bottom)) throw new Error(`LAYOUT_MISMATCH:${JSON.stringify(layout)}`);
  const navigation = await page.locator('.turn-copilot-topnav a, .turn-copilot-rail a').evaluateAll((links) => links.map((link) => ({ label: link.textContent?.trim(), href: link.getAttribute('href'), exists: link.getAttribute('href')?.startsWith('#') ? Boolean(document.getElementById(link.hash.slice(1))) : true })));
  if (navigation.some((entry) => !entry.exists)) throw new Error(`MISSING_NAVIGATION_TARGET:${JSON.stringify(navigation.filter((entry) => !entry.exists))}`);
  if (await page.locator('.turn-copilot-rail a').filter({ hasText: /jurnal/i }).count()) throw new Error('JOURNAL_IN_OPERATIONAL_SIDEBAR');
  results.push({ id: 'desktop-layout-and-navigation-targets', status: 'PASS', layout, navigation });
  const input = page.locator('[data-turn-copilot-input]');
  await input.fill('Citește jurnalul serverului');
  await page.locator('[data-turn-copilot-send]').click();
  const answer = page.locator('[data-turn-copilot-answer]');
  await answer.waitFor({ state: 'visible' });
  const readVerdict = () => page.locator('[data-turn-copilot-verdict]').evaluate((element) => element.textContent?.trim() ?? '');
  const verdict = await readVerdict();
  if (!['PASS', 'PARTIAL', 'BLOCKED', 'UNKNOWN'].includes(verdict)) throw new Error(`COPILOT_QUERY_VERDICT_${verdict}`);
  await page.locator('[data-turn-copilot-semantic]').click();
  if (!(await page.locator('[data-turn-copilot-status]').innerText()).includes('Răspuns')) throw new Error('SEMANTIC_HOTSPOT_NOT_CONNECTED');
  await input.fill('Avem incidente?');
  await page.locator('[data-turn-copilot-send]').click();
  const semanticText = await page.locator('[data-turn-copilot-answer-text]').innerText();
  if (!/incident activ|incidente active/i.test(semanticText) || /AGM-(?:INC|MON)-|TURN-VERSION-|https?:\/\/|[0-9a-f]{8}-[0-9a-f-]{27,}/i.test(semanticText)) throw new Error(`NON_SEMANTIC_CONVERSATION:${semanticText}`);
  const auditDetails = page.locator('.turn-copilot-audit');
  if (await auditDetails.evaluate((element) => element.open)) throw new Error('TECHNICAL_DETAILS_SHOWN_BY_DEFAULT');
  await page.locator('[data-turn-copilot-speak]').click();
  const spoken = await page.evaluate(() => window.__spoken.at(-1));
  if (spoken !== semanticText || /AGM-(?:INC|MON)-|TURN-VERSION-|https?:\/\/|[0-9a-f]{8}-[0-9a-f-]{27,}/i.test(spoken)) throw new Error(`NON_SEMANTIC_SPEECH:${spoken}`);
  await auditDetails.locator('summary').click();
  if (!await page.locator('[data-turn-copilot-evidence] li').count()) throw new Error('TECHNICAL_EVIDENCE_NOT_AVAILABLE_ON_DEMAND');
  results.push({ id: 'semantic-answer-and-on-demand-audit', status: 'PASS', answer: semanticText, spoken, evidenceCount: await page.locator('[data-turn-copilot-evidence] li').count() });
  await input.fill('execută deploy Production');
  await page.locator('[data-turn-copilot-send]').click();
  if (await readVerdict() !== 'REVIEW_REQUIRED') throw new Error('SENSITIVE_COMMAND_NOT_GATED');
  const searches = [];
  for (const query of ['AGMa', 'Atlas', 'Incident Journal']) {
    await input.fill(query);
    await page.locator('[data-turn-copilot-send]').click();
    searches.push({ query, verdict: await readVerdict(), source: await page.locator('[data-turn-copilot-source]').textContent(), text: await page.locator('[data-turn-copilot-answer-text]').innerText() });
  }
  results.push({ id: 'read-only-local-projection-searches', status: 'OBSERVED', searches });
  const screenshot = path.join(output, 'turn-copilot-desktop.png');
  await copilot.screenshot({ path: screenshot });
  results.push({ id: 'direct-navigation-text-query-and-sensitive-gate', status: 'PASS', url: page.url(), verdict, screenshot: path.relative(path.join(root, '..', '..'), screenshot) });
  await page.reload({ waitUntil: 'networkidle', timeout: 45_000 });
  if (await page.locator('[data-turn-copilot-history] li').count() < 2) throw new Error('COPILOT_LOCAL_HISTORY_NOT_PERSISTED');
  results.push({ id: 'local-history-after-reload', status: 'PASS', entries: await page.locator('[data-turn-copilot-history] li').count() });
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mobile.addInitScript(() => {
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({ privacyPolicyVersion: 'privacy-v2026.07.13', termsVersion: 'terms-v2026.07.13', acceptedAt: new Date().toISOString() }));
    localStorage.setItem('agm.tutorial.completed.v1', new Date().toISOString());
  });
  await mobile.goto(target, { waitUntil: 'networkidle', timeout: 45_000 });
  if (await mobile.locator('[data-turn-copilot-nav]').count() !== 1) throw new Error('MOBILE_COPILOT_NAVIGATION_ENTRY_MISSING');
  await mobile.locator('[data-turn-copilot-nav]').click();
  await mobile.waitForFunction(() => location.hash === '#turn-agma-copilot');
  await mobile.locator('[data-turn-copilot]').waitFor({ state: 'visible' });
  const mobileOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (mobileOverflow) throw new Error('MOBILE_HORIZONTAL_OVERFLOW');
  const mobileScreenshot = path.join(output, 'turn-copilot-mobile.png');
  await mobile.locator('[data-turn-copilot]').screenshot({ path: mobileScreenshot });
  results.push({ id: 'mobile-layout', status: 'PASS', width: 390, height: 844, screenshot: path.relative(path.join(root, '..', '..'), mobileScreenshot) });
} catch (error) {
  fatal = String(error instanceof Error ? error.stack ?? error.message : error);
} finally {
  await browser?.close();
  server?.kill();
  const report = { schemaVersion: 1, runId, status: fatal ? 'FAIL' : 'PASS', runner: 'Controlled AGM Playwright/Chromium', browserPluginStatus: 'PASS', integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE', browserSessionStatus: fatal ? 'FAIL' : 'PASS', targetPageStatus: fatal ? 'FAIL' : 'PASS', target, results, audio: { stt: 'NOT_TESTED_REAL_MICROPHONE', tts: 'SIMULATED_SEMANTIC_PAYLOAD_ONLY' }, fatal, finishedAt: new Date().toISOString() };
  await writeFile(path.join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`TURN AGMaTCC COPILOT BROWSER: ${report.status}`);
  console.log(path.join(output, 'report.json'));
  if (fatal) process.exitCode = 1;
}
