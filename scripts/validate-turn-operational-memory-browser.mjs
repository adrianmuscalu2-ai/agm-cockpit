import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';

const root = process.cwd();
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.join(root, 'evidence', 'control-tower', 'browser', runId);
const results = [];
let server;
let browser;
let fatal = null;

const freePort = () => new Promise((resolve, reject) => {
  const listener = net.createServer();
  listener.once('error', reject);
  listener.listen(0, '127.0.0.1', () => {
    const port = listener.address().port;
    listener.close((error) => error ? reject(error) : resolve(port));
  });
});

function check(id, passed, detail) {
  results.push({ id, status: passed ? 'PASS' : 'FAIL', detail });
  if (!passed) throw new Error(`TURN_MEMORY_ASSERTION_FAILED:${id}`);
}

await mkdir(output, { recursive: true });
try {
  const port = await freePort();
  const vite = path.join(root, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
  server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: path.join(root, 'apps', 'web'), windowsHide: true, stdio: 'ignore',
  });
  const target = `http://127.0.0.1:${port}/turn`;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(target)).status === 200) break; } catch { /* startup */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (attempt === 79) throw new Error('CONTROLLED_TARGET_UNAVAILABLE');
  }

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, locale: 'ro-RO' });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.goto(target, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#turn-operational-memory');
  await page.waitForSelector('#turn-incidents-solutions');

  const initial = await page.evaluate(() => ({
    navHistory: document.querySelector('a[href="#turn-operational-memory"]')?.textContent?.trim(),
    navIncidents: document.querySelector('a[href="#turn-incidents-solutions"]')?.textContent?.trim(),
    navHistoryLink: Boolean(document.querySelector('a[href="#turn-operational-memory"]')),
    navIncidentsLink: Boolean(document.querySelector('a[href="#turn-incidents-solutions"]')),
    evolutionCards: document.querySelectorAll('#turn-operational-memory [data-memory-card]').length,
    solutionCards: document.querySelectorAll('#turn-incidents-solutions [data-memory-card]').length,
    fields: [...document.querySelectorAll('[data-memory-search]')].map((input) => input.getAttribute('data-memory-search')),
  }));
  check('two-primary-entries-visible', initial.navHistoryLink && initial.navIncidentsLink, initial);
  check('memory-records-rendered', initial.evolutionCards > 0 && initial.solutionCards > 0, initial);
  check('search-fields-present', initial.fields.includes('evolution') && initial.fields.includes('solutions'), initial);

  await page.locator('[data-memory-search="evolution"]').fill('3134');
  const filteredEvolution = await page.evaluate(() => ({
    visible: [...document.querySelectorAll('#turn-operational-memory [data-memory-card]')].filter((card) => !card.hasAttribute('hidden')).length,
    empty: document.querySelector('#turn-operational-memory [data-memory-empty]')?.hasAttribute('hidden'),
  }));
  check('evolution-search-filters', filteredEvolution.visible > 0 && filteredEvolution.empty === true, filteredEvolution);

  await page.locator('[data-memory-search="solutions"]').fill('AGM-INC-2026-10-24-P0-AUTOMATIC-RECOVERY');
  const filteredSolutions = await page.evaluate(() => ({
    visible: [...document.querySelectorAll('#turn-incidents-solutions [data-memory-card]')].filter((card) => !card.hasAttribute('hidden')).length,
    empty: document.querySelector('#turn-incidents-solutions [data-memory-empty]')?.hasAttribute('hidden'),
  }));
  check('solutions-search-filters', filteredSolutions.visible === 1 && filteredSolutions.empty === true, filteredSolutions);

  const screenshot = path.join(output, 'turn-operational-memory.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  check('no-page-errors', pageErrors.length === 0, pageErrors);
  results.push({ id: 'controlled-navigation-interaction-capture', status: 'PASS', screenshot: path.relative(root, screenshot) });
} catch (error) {
  fatal = error instanceof Error ? error.message : String(error);
} finally {
  await browser?.close();
  server?.kill();
  const report = {
    schemaVersion: 1,
    runId,
    status: fatal ? 'FAIL' : 'PASS',
    flow: 'CONTROLLED AGM PLAYWRIGHT/CHROMIUM -> CONTROL TOWER MEMORY -> SEARCH -> SCREENSHOT',
    runner: 'Controlled AGM Playwright/Chromium',
    browserPluginStatus: 'PASS',
    integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
    browserSessionStatus: fatal ? 'FAIL' : 'PASS',
    targetPageStatus: fatal ? 'FAIL' : 'PASS',
    results,
    fatal,
    finishedAt: new Date().toISOString(),
  };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify({ report: path.join(output, 'report.json'), ...report }, null, 2));
  if (fatal) process.exitCode = 1;
}
