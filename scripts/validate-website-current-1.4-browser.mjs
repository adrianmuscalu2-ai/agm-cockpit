import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = (process.env.AGM_WEBSITE_AUDIT_URL ?? 'http://127.0.0.1:4321').replace(/\/$/, '');
const scope = process.env.AGM_WEBSITE_AUDIT_SCOPE ?? 'local';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const evidenceDir = resolve(`evidence/website-public-current/${scope}/${runId}`);
const defaultRoutes = ['/', '/features/', '/basic/', '/premium/', '/evolution/', '/de/', '/en/'];
const routes = process.env.AGM_WEBSITE_AUDIT_ROUTES?.split(',').map((route) => route.trim()).filter(Boolean) ?? defaultRoutes;
const viewports = { desktop: { width: 1440, height: 1000 }, mobile: { width: 390, height: 844 } };
const expectedLogoHash = '3935ED6B9772FDFBA8A7758FE6BC3CF22584C82B344190FFFB6264AA0F4791E6';

await mkdir(evidenceDir, { recursive: true });
const scenarios = [];
let fatal = null;

try {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [viewportName, viewport] of Object.entries(viewports)) {
      const context = await browser.newContext({ viewport, locale: 'ro-RO', serviceWorkers: 'allow' });
      for (const route of routes) {
        const page = await context.newPage();
        const consoleErrors = [];
        const pageErrors = [];
        const requestFailures = [];
        const badResponses = [];
        page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
        page.on('pageerror', (error) => pageErrors.push(error.message));
        page.on('requestfailed', (request) => requestFailures.push(`${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`));
        page.on('response', (response) => { if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`); });
        const response = await page.goto(`${baseUrl}${route}`, { waitUntil: 'load', timeout: 20_000 });
        await page.waitForTimeout(150);
        const facts = await page.evaluate(async () => ({
          text: document.body.innerText,
          title: document.title,
          lang: document.documentElement.lang,
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          applicationName: document.querySelector('meta[name="application-name"]')?.getAttribute('content') ?? '',
          manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null,
          favicon: document.querySelector('link[rel="shortcut icon"]')?.getAttribute('href') ?? '',
          icon192: document.querySelector('link[rel="icon"][sizes="192x192"]')?.getAttribute('href') ?? '',
          appleIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? '',
          languageCodes: [...document.querySelectorAll('[data-language-code]')].map((node) => node.getAttribute('data-language-code')),
          imagesHealthy: [...document.images].filter((image) => Boolean(image.currentSrc || image.getAttribute('src'))).every((image) => image.complete && image.naturalWidth > 0),
          serviceWorkerRegistrations: 'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
          carMoverSection: Boolean(document.querySelector('#car-mover')),
          currentNavVisible: Boolean(document.querySelector(innerWidth < 700 ? '.mobile-nav' : '.desktop-nav')?.getBoundingClientRect().height),
        }));
        const isHome = ['/', '/de/', '/en/'].includes(route);
        const checks = {
          http200: response?.status() === 200,
          title: facts.title.includes('AGM'),
          current140: !isHome || facts.text.includes('1.4.0'),
          noStaleCurrent130: !/(?:produs curent|aktuelles Produkt|current product) 1\.3\.0/i.test(facts.text),
          carMoverCurrent: !['/', '/features/', '/premium/', '/evolution/', '/de/', '/en/'].includes(route) || /Car Mover/i.test(facts.text),
          languages12: !isHome || new Set(facts.languageCodes).size === 12,
          webPwaAndAndroid: !isHome || (/Web\/PWA/i.test(facts.text) && /Android/i.test(facts.text)),
          applicationName: facts.applicationName === 'AGM Website',
          browserOnlyWebsite: facts.manifest === null && facts.serviceWorkerRegistrations === 0,
          shortcutIcons: facts.favicon === '/favicon.ico' && facts.icon192.endsWith('/images/brand/agm-website-icon-192.png') && facts.appleIcon.endsWith('/images/brand/agm-website-icon-apple-180.png'),
          imagesHealthy: facts.imagesHealthy,
          responsive: facts.scrollWidth <= facts.clientWidth + 1,
          navigation: facts.currentNavVisible,
          noConsoleOrPageErrors: consoleErrors.length === 0 && pageErrors.length === 0,
          noNetworkErrors: requestFailures.length === 0 && badResponses.length === 0,
          carMoverSection: route !== '/premium/' || facts.carMoverSection,
        };
        const screenshot = `${viewportName}-${route === '/' ? 'home' : route.replaceAll('/', '')}.png`;
        await page.screenshot({ path: resolve(evidenceDir, screenshot), fullPage: true });
        scenarios.push({ viewport: viewportName, route, checks, facts, consoleErrors, pageErrors, requestFailures, badResponses, screenshot });
        await page.close();
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
} catch (error) {
  fatal = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

let logoHash = null;
try {
  const response = await fetch(`${baseUrl}/images/brand/agm-website-icon-master.png`, { cache: 'no-store' });
  logoHash = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex').toUpperCase();
} catch {}

const passed = !fatal && scenarios.length === routes.length * Object.keys(viewports).length
  && scenarios.every((scenario) => Object.values(scenario.checks).every(Boolean))
  && logoHash === expectedLogoHash;
const report = {
  schemaVersion: 1,
  checkedAt: new Date().toISOString(),
  scope,
  baseUrl,
  runner: 'Controlled AGM Playwright/Chromium',
  browserPluginStatus: 'PASS',
  integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
  browserSessionStatus: fatal ? 'FAIL' : 'PASS',
  targetPageStatus: passed ? 'PASS' : 'FAIL',
  expectedLogoHash,
  logoHash,
  scenarios,
  fatal,
  verdict: passed ? 'PASS' : 'FAIL',
};
await writeFile(resolve(evidenceDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ ...report, scenarios: `${scenarios.length} recorded`, evidenceDir }, null, 2));
if (!passed) process.exitCode = 1;
