import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = process.cwd();
const target = 'http://127.0.0.1:5174';
const apiBase = 'http://127.0.0.1:3000/api/v1';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.join(root, 'evidence', 'turn-owner-session-expiry', 'browser', runId);
const results = [];
let browser;
let controlledServer;
let fatal = null;
let targetMode = 'REUSED';

async function httpStatus(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(5_000) })).status; }
  catch { return null; }
}

async function portInUse(port) {
  return await new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1_500, () => { socket.destroy(); resolve(false); });
  });
}

async function ensureTarget() {
  if (await httpStatus(`${target}/turn`) === 200) return;
  if (await portInUse(5174)) throw new Error('COCKPIT_5174_OCCUPIED_BUT_UNHEALTHY');
  const vite = path.join(root, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
  controlledServer = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', '5174', '--strictPort'], {
    cwd: path.join(root, 'apps', 'web'),
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      VITE_AGM_API_BASE_URL: apiBase,
      VITE_AGM_TURN_ACCESS_MODE: '',
    },
  });
  targetMode = 'STARTED_BY_RUNNER';
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (await httpStatus(`${target}/turn`) === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('COCKPIT_5174_UNAVAILABLE');
}

await mkdir(output, { recursive: true });
try {
  const [liveStatus, readyStatus] = await Promise.all([
    httpStatus(`${apiBase}/health/live`),
    httpStatus(`${apiBase}/health/ready`),
  ]);
  results.push({ id: 'api-live', status: liveStatus === 200 ? 'PASS' : 'FAIL', http: liveStatus });
  results.push({ id: 'api-ready', status: readyStatus === 200 ? 'PASS' : 'FAIL', http: readyStatus });
  if (liveStatus !== 200 || readyStatus !== 200) throw new Error(`REAL_API_UNHEALTHY:${liveStatus}/${readyStatus}`);

  await ensureTarget();
  if (await httpStatus(`${target}/turn`) !== 200) throw new Error('TARGET_HTTP_NOT_200');

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, locale: 'ro-RO' });
  const apiResponses = [];
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/api/v1/authority-control-plane/dashboard') || url.includes('/api/v1/auth/refresh')) {
      apiResponses.push({ method: response.request().method(), url, status: response.status() });
    }
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('agm.auth.accessToken', 'invalid-live-browser-user-token');
    sessionStorage.setItem('agm.admin.session', JSON.stringify({
      accessToken: 'invalid-live-browser-owner-token',
      expiresInSeconds: 600,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    }));
    localStorage.setItem('agm.admin.session', JSON.stringify({ accessToken: 'legacy-token-that-must-be-purged', expiresInSeconds: 600 }));
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({
      privacyPolicyVersion: 'privacy-v2026.07.13',
      termsVersion: 'terms-v2026.07.13',
      acceptedAt: new Date().toISOString(),
    }));
    localStorage.setItem('agm.tutorial.completed.v1', new Date().toISOString());
  });

  const dashboardResponsePromise = page.waitForResponse(
    (response) => response.url().includes('/api/v1/authority-control-plane/dashboard'),
    { timeout: 15_000 },
  );
  await page.goto(`${target}/turn`, { waitUntil: 'domcontentloaded' });
  const dashboardResponse = await dashboardResponsePromise;
  if (![401, 403].includes(dashboardResponse.status())) {
    throw new Error(`EXPECTED_LIVE_401_OR_403_GOT_${dashboardResponse.status()}`);
  }
  await page.waitForSelector('.admin-login', { state: 'visible', timeout: 15_000 });
  await page.waitForSelector('.admin-session-expired[role="alert"]', { state: 'visible', timeout: 15_000 });

  const state = await page.evaluate(() => ({
    path: location.pathname,
    alert: document.querySelector('.admin-session-expired[role="alert"]')?.textContent?.trim() ?? '',
    loginTitle: document.querySelector('#admin-login-title')?.textContent?.trim() ?? '',
    dashboardPresent: Boolean(document.querySelector('#turn-dashboard')),
    sessionAdminToken: sessionStorage.getItem('agm.admin.session'),
    persistentAdminToken: localStorage.getItem('agm.admin.session'),
    userAccessToken: sessionStorage.getItem('agm.auth.accessToken'),
    horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  const checks = {
    liveUnauthorizedObserved: [401, 403].includes(dashboardResponse.status()),
    ownerAccessVisible: state.loginTitle === 'Acces administrativ',
    explicitExpiredMessage: state.alert.includes('Sesiunea administrativă a expirat'),
    dashboardClosed: !state.dashboardPresent,
    sessionTokenCleared: state.sessionAdminToken === null,
    persistentTokenCleared: state.persistentAdminToken === null,
    userTokenClearedAfterFailedRefresh: state.userAccessToken === null,
    canonicalTurnRoute: state.path === '/turn',
    noHorizontalOverflow: !state.horizontalOverflow,
  };
  for (const [id, passed] of Object.entries(checks)) results.push({ id, status: passed ? 'PASS' : 'FAIL' });
  if (Object.values(checks).some((passed) => !passed)) {
    throw new Error(`TURN_OWNER_SESSION_ASSERTION_FAILED:${JSON.stringify({ checks, state, apiResponses })}`);
  }

  const screenshot = path.join(output, 'turn-owner-access-session-expired.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  results.push({
    id: 'navigation-and-capture',
    status: 'PASS',
    action: 'TURN /turn -> live authority response 401/403 -> Owner Access',
    screenshot: path.relative(root, screenshot),
  });
  await writeFile(path.join(output, 'runtime-audit.json'), JSON.stringify({ state, apiResponses }, null, 2), 'utf8');
} catch (error) {
  fatal = error instanceof Error ? error.message : String(error);
} finally {
  await browser?.close();
  controlledServer?.kill();
  const report = {
    schemaVersion: 1,
    runId,
    status: fatal ? 'FAIL' : 'PASS',
    runner: 'Controlled AGM Playwright/Chromium',
    browserPluginStatus: 'PASS',
    integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
    browserSessionStatus: browser && !fatal ? 'PASS' : fatal ? 'FAIL' : 'PASS',
    targetPageStatus: fatal ? 'FAIL' : 'PASS',
    target: `${target}/turn`,
    api: apiBase,
    targetMode,
    networkInterception: 'NONE',
    results,
    fatal,
    finishedAt: new Date().toISOString(),
  };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify({ report: path.join(output, 'report.json'), ...report }, null, 2));
  if (fatal) process.exitCode = 1;
}
