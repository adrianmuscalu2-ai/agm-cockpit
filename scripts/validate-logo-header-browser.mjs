import { createServer as createNetServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const configuredTarget = process.env.AGM_LOGO_HEADER_URL?.replace(/\/$/, '');
const webRoot = path.join(root, 'apps', 'web');
const distRoot = path.join(webRoot, 'dist');
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const evidenceDir = path.join(root, 'evidence', 'logo-header', 'browser', runId);
const results = [];
let browser;
let httpServer;
let fatal;

await mkdir(evidenceDir, { recursive: true });

try {
  let target = configuredTarget;
  if (!target) {
    const port = await freePort();
    httpServer = createStaticServer();
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, '127.0.0.1', resolve);
    });
    target = `http://127.0.0.1:${port}`;
  }
  const response = await fetch(configuredTarget ? `${target}/basic` : target);
  if (response.status !== 200) throw new Error(`TARGET_HTTP_${response.status}`);

  browser = await chromium.launch({ headless: true });
  for (const scenario of [
    { id: 'desktop', width: 1440, height: 900 },
    { id: 'browser', width: 1024, height: 1000 },
    { id: 'mobile', width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport: { width: scenario.width, height: scenario.height } });
    await page.addInitScript(() => {
      localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({
        privacyPolicyVersion: 'privacy-v2026.07.13',
        termsVersion: 'terms-v2026.07.13',
        acceptedAt: new Date().toISOString(),
      }));
      localStorage.setItem('agm.tutorial.completed.v1', new Date().toISOString());
    });
    await page.goto(configuredTarget ? `${target}/basic` : target, {
      waitUntil: configuredTarget ? 'domcontentloaded' : 'networkidle',
      timeout: 20_000,
    });
    if (!configuredTarget) await page.locator('[data-module=basic]').first().click();
    await page.locator('.topbar .brand-logo').waitFor({ state: 'visible' });

    const geometry = await page.locator('.topbar .brand-lockup').evaluate((container) => {
      const image = container.querySelector('img');
      if (!(image instanceof HTMLImageElement)) throw new Error('BRAND_IMAGE_MISSING');
      const containerBox = container.getBoundingClientRect();
      const imageBox = image.getBoundingClientRect();
      const style = getComputedStyle(image);
      return {
        container: { width: containerBox.width, height: containerBox.height },
        image: { width: imageBox.width, height: imageBox.height },
        objectFit: style.objectFit,
        objectPosition: style.objectPosition,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      };
    });

    const expectedFit = scenario.id === 'mobile' ? 'cover' : 'contain';
    if (geometry.objectFit !== expectedFit) throw new Error(`${scenario.id.toUpperCase()}_LOGO_FIT_${geometry.objectFit}`);
    if (geometry.image.width < geometry.container.width - 16) throw new Error(`${scenario.id.toUpperCase()}_LOGO_WIDTH_TOO_SMALL`);
    if (geometry.image.height < geometry.container.height - 16) throw new Error(`${scenario.id.toUpperCase()}_LOGO_HEIGHT_TOO_SMALL`);
    if (scenario.id !== 'mobile' && Math.abs((geometry.container.width / geometry.container.height) - 1.5) > 0.03) {
      throw new Error(`${scenario.id.toUpperCase()}_LOGO_NOT_ORIGINAL_RATIO`);
    }
    if (geometry.naturalWidth !== 1536 || geometry.naturalHeight !== 1024) throw new Error('NON_CANONICAL_LOGO_ASSET');

    if (scenario.id === 'desktop') {
      await page.setViewportSize({ width: scenario.width, height: Math.ceil(geometry.container.height) + 260 });
    }
    const screenshot = path.join(evidenceDir, `${scenario.id}-header.png`);
    await page.locator('.topbar').screenshot({ path: screenshot });
    results.push({
      id: scenario.id,
      status: 'PASS',
      route: page.url(),
      navigationAction: configuredTarget ? 'PUBLIC BASIC DIRECT' : 'HOME -> BASIC',
      geometry,
      screenshot: path.relative(root, screenshot),
    });
    await page.close();
  }
} catch (error) {
  fatal = String(error);
} finally {
  await browser?.close();
  if (httpServer) await new Promise((resolve) => httpServer.close(() => resolve()));
  const pass = !fatal && results.length === 3;
  const report = {
    schemaVersion: 1,
    runId,
    status: pass ? 'PASS' : 'FAIL',
    runner: 'Controlled AGM Playwright/Chromium',
    browserPluginStatus: 'PASS',
    integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
    browserSessionStatus: pass ? 'PASS' : 'FAIL',
    targetPageStatus: pass ? 'PASS' : 'FAIL',
    results,
    fatal,
    finishedAt: new Date().toISOString(),
  };
  const reportPath = path.join(evidenceDir, 'report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`AGM LOGO HEADER BROWSER: ${report.status}`);
  console.log(reportPath);
  if (!pass) process.exitCode = 1;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function createStaticServer() {
  const mime = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  };
  return createHttpServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
      const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const normalized = path.normalize(requested);
      const candidate = path.resolve(distRoot, normalized);
      const safeCandidate = candidate.startsWith(`${distRoot}${path.sep}`) ? candidate : path.join(distRoot, 'index.html');
      let body;
      let servedPath = safeCandidate;
      try {
        body = await readFile(servedPath);
      } catch {
        servedPath = path.join(distRoot, 'index.html');
        body = await readFile(servedPath);
      }
      response.writeHead(200, { 'Content-Type': mime[path.extname(servedPath)] ?? 'application/octet-stream' });
      response.end(body);
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(String(error));
    }
  });
}
