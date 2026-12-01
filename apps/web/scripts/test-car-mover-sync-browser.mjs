import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireWeb = createRequire(path.join(webRoot, 'package.json'));
const requireVite = createRequire(requireWeb.resolve('vite/package.json'));
const { build } = requireVite('esbuild');
const output = process.env.AGM_CAR_MOVER_BROWSER_EVIDENCE || 'D:/AGM-Development/temp/agm-car-mover-browser-20261126';
const bundle = await build({
  stdin: { contents: `import { renderCarMoverModule } from './src/car-mover/car-mover.view';
import { bindCarMoverRuntime } from './src/car-mover/car-mover.runtime';
document.body.innerHTML = renderCarMoverModule('planning', 'ro');
sessionStorage.setItem('agm.auth.accessToken', 'synthetic-only');
bindCarMoverRuntime();`, resolveDir: webRoot, loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'browser',
  define: { 'import.meta.env': '{"DEV":true}' },
});
const css = await readFile(path.join(webRoot, 'src/car-mover/car-mover.css'), 'utf8');
let scenario = 'success';
let synced = false;
let syncCalls = 0;
const requests = [];
const sampleOffer = { id: 'synthetic-offer', channel: 'email', platformName: 'Fixture Transport', pickupLabel: 'Berlin', destinationLabel: 'Hamburg', vehicleDescription: 'PKW', offeredAmount: '250', currencyCode: 'EUR', estimatedKm: 290, score: 70, status: 'NEW', extractionConfidence: 90, analysis: { reason: 'Date sintetice pentru verificarea interfeței.' } };
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/fixture.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === '/car-mover/planning') { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(`<html lang="ro"><head><style>body{font-family:Arial;margin:24px}${css}</style></head><body><script type="module" src="/fixture.js"></script></body></html>`); return; }
  requests.push({ path: url.pathname, method: request.method });
  response.setHeader('Content-Type', 'application/json');
  let data;
  switch (url.pathname) {
    case '/api/v1/communications/providers/status': data = [{ channel: 'email', provider: 'gmail', configured: true }]; break;
    case '/api/v1/communications/sync/email': syncCalls += 1; await new Promise((resolve) => setTimeout(resolve, 150)); synced = true; data = { scanned: 2, ingested: 1, duplicates: 1 }; break;
    case '/api/v1/car-mover/jobs/platform-offers/analyze': data = { scanned: 1, created: 1, duplicates: 0 }; break;
    case '/api/v1/opportunity-intelligence/intake/import-existing':
      if (scenario === 'partial-failure') { response.statusCode = 403; response.end(JSON.stringify({ message: 'FIXTURE_RK_REVIEW_REQUIRED' })); return; }
      data = { scanned: 1, ingested: 1, duplicates: 0 }; break;
    case '/api/v1/car-mover/jobs/platform-offers/list': data = synced ? [sampleOffer] : []; break;
    case '/api/v1/opportunity-intelligence/planning': data = []; break;
    case '/api/v1/opportunity-intelligence/copilot': data = { variantCount: 0, variants: [], recommendation: '', canAcceptAutomatically: false }; break;
    default: response.statusCode = 404; response.end('{}'); return;
  }
  response.end(JSON.stringify({ data }));
});
let browser;
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.notEqual(address.port, 5173);
  assert.notEqual(address.port, 5174);
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1365, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
  const navigation = await page.goto(`${origin}/car-mover/planning`);
  assert.equal(navigation.status(), 200);
  await page.locator('[data-car-mover-offers]').getByText('Nu există oferte care îndeplinesc criteriile minime.').waitFor();
  await page.locator('[data-car-mover-analyze]').click();
  assert.equal(await page.locator('[data-car-mover-analyze]').isDisabled(), true);
  await page.locator('[data-car-mover-analyze]').dispatchEvent('click');
  await page.waitForFunction(() => !document.querySelector('[data-car-mover-analyze]').disabled);
  assert.equal(syncCalls, 1);
  assert.match(await page.locator('[data-car-mover-status]').innerText(), /1 oferte noi.*1 oportunități importate/);
  assert.match(await page.locator('[data-car-mover-offers]').innerText(), /Berlin → Hamburg/);
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: path.join(output, 'success.png'), fullPage: true });
  scenario = 'partial-failure';
  await page.locator('[data-car-mover-analyze]').click();
  await page.waitForFunction(() => !document.querySelector('[data-car-mover-analyze]').disabled);
  assert.match(await page.locator('[data-car-mover-status]').innerText(), /FIXTURE_RK_REVIEW_REQUIRED.*Etape finalizate/);
  assert.match(await page.locator('[data-car-mover-offers]').innerText(), /Berlin → Hamburg/);
  assert.equal(requests.filter((request) => request.path.endsWith('/planning')).length, 3);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(output, 'partial-failure.png'), fullPage: true });
  const sources = ['car-mover.client.ts', 'car-mover.runtime.ts', 'car-mover-sync.ts', 'car-mover.view.ts'];
  const hashes = {};
  for (const source of sources) hashes[source] = createHash('sha256').update(await readFile(path.join(webRoot, 'src/car-mover', source))).digest('hex');
  const report = { timestamp: new Date().toISOString(), scope: 'Synthetic Car Mover frontend with real Chromium and mocked HTTP backend', browserPluginStatus: 'PASS', integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE', browserSessionStatus: 'PASS', targetPageStatus: 'PASS', target: `${origin}/car-mover/planning`, hashes, scenarios: ['sync and display', 'concurrent click ignored', 'partial failure shown', 'refresh offers and planning'], requests, productionRequests: 0, pageErrors: errors, liveGmailValidated: false };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ status: 'PASS', scope: report.scope, evidence: output }));
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
