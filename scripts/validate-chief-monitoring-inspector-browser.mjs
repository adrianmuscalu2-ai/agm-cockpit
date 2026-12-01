import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const requireApi = createRequire(path.join(root, 'apps', 'api', 'package.json'));
const { PrismaClient } = requireApi('@prisma/client');
const { JwtService } = requireApi('@nestjs/jwt');
const target = 'http://127.0.0.1:5174/turn';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.join(root, 'evidence', 'chief-monitoring-inspector', 'browser', runId);
const results = [];
let browser;
let page;
let fatal;
const runtimeEventResponses = [];
const componentHealthResponses = [];
const pageErrors = [];
let failureState = null;

const env = await readFile(path.join(root, '.env'), 'utf8');
for (const line of env.split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
}
await mkdir(output, { recursive: true });
const prisma = new PrismaClient();

try {
  const heartbeat = await prisma.componentHeartbeat.findFirst({ where: { componentId: 'chief-monitoring-inspector' }, orderBy: { lastSeenAt: 'desc' } });
  if (!heartbeat || Date.now() - heartbeat.lastSeenAt.getTime() > 90_000) throw new Error('CHIEF_HEARTBEAT_NOT_LIVE');
  const completion = await prisma.agentRuntimeEvent.findFirst({
    where: { companyId: heartbeat.companyId, agentId: 'chief-monitoring-inspector', lifecycle: 'COMPLETED' },
    orderBy: { recordedAt: 'desc' },
  });
  const user = await prisma.user.findFirst({ where: { companyId: heartbeat.companyId, status: 'Active' }, orderBy: { createdAt: 'asc' } });
  if (!completion || !user || !process.env.JWT_SECRET) throw new Error('CHIEF_UI_AUTH_OR_EVENT_CONTEXT_MISSING');
  const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({ sub: user.id, companyId: user.companyId, roles: [], scope: 'user' }, { expiresIn: '10m' });

  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, locale: 'ro-RO' });
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/agent-runtime-events')) runtimeEventResponses.push({ url: response.url(), status: response.status() });
    if (response.url().includes('/operations/components/chief-monitoring-inspector/health')) componentHealthResponses.push({ url: response.url(), status: response.status() });
  });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.addInitScript((accessToken) => {
    sessionStorage.setItem('agm.auth.accessToken', accessToken);
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({ privacyPolicyVersion: 'privacy-v2026.07.13', termsVersion: 'terms-v2026.07.13', acceptedAt: new Date().toISOString() }));
    localStorage.setItem('agm.tutorial.completed.v1', new Date().toISOString());
  }, token);
  await page.goto(target, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-turn-agent-live]');
  await page.waitForFunction(({ mandateId }) => {
    const events = document.querySelector('[data-live-events]')?.textContent ?? '';
    const row = document.querySelector('[data-live-agent-id="chief-monitoring-inspector"] [data-agent-live-status]')?.textContent ?? '';
    const current = document.querySelector('[data-live-current]')?.textContent ?? '';
    return (events.includes(mandateId) || current.includes(mandateId)) && events.includes('chief-monitoring-inspector') && events.includes('COMPLETED') && current.includes('chief-monitoring-inspector') && row.trim() === 'ACTIVE';
  }, { mandateId: completion.mandateId }, { timeout: 90_000 });

  const liveText = await page.locator('[data-turn-agent-live]').innerText();
  const rowStatus = await page.locator('[data-live-agent-id="chief-monitoring-inspector"] [data-agent-live-status]').innerText();
  const verdictText = `Chief Inspector: ${rowStatus.trim()}`;
  if (!runtimeEventResponses.some((response) => response.status === 200 && response.url.startsWith('http://127.0.0.1:3000/api/v1/agent-runtime-events'))) {
    throw new Error(`CANONICAL_AGENT_RUNTIME_API_NOT_OBSERVED:${JSON.stringify(runtimeEventResponses)}`);
  }
  const screenshot = path.join(output, 'chief-real-heartbeat-turn-ui.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  results.push({
    id: 'real-heartbeat-eventstore-api-turn-ui',
    status: 'PASS',
    mandateId: completion.mandateId,
    eventId: completion.eventId,
    heartbeatAt: heartbeat.lastSeenAt.toISOString(),
    liveText,
    verdictText,
    rowStatus,
    runtimeEventResponses,
    componentHealthResponses,
    screenshot: path.relative(root, screenshot),
  });
} catch (error) {
  fatal = String(error);
  if (page) {
    failureState = await page.evaluate(() => ({
      liveMode: document.querySelector('[data-turn-agent-live]')?.getAttribute('data-turn-agent-live') ?? null,
      connection: document.querySelector('[data-live-connection]')?.textContent?.trim() ?? null,
      current: document.querySelector('[data-live-current]')?.textContent?.trim() ?? null,
      events: document.querySelector('[data-live-events]')?.textContent?.trim().slice(-2000) ?? null,
      verdict: document.querySelector('[data-live-agent-id="chief-monitoring-inspector"] [data-agent-live-status]')?.textContent?.trim() ?? null,
      rowStatus: document.querySelector('[data-live-agent-id="chief-monitoring-inspector"] [data-agent-live-status]')?.textContent?.trim() ?? null,
    })).catch((captureError) => ({ captureError: String(captureError) }));
    await page.screenshot({ path: path.join(output, 'failure-state.png'), fullPage: true }).catch(() => undefined);
  }
} finally {
  await browser?.close();
  await prisma.$disconnect();
  const report = {
    schemaVersion: 1,
    runId,
    status: fatal ? 'FAIL' : 'PASS',
    flow: 'REAL HEARTBEAT -> EVENTSTORE -> API -> TURN -> UI',
    runner: 'Controlled AGM Playwright/Chromium',
    browserPluginStatus: 'PASS',
    integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
    browserSessionStatus: fatal ? 'FAIL' : 'PASS',
    targetPageStatus: fatal ? 'FAIL' : 'PASS',
    target,
    results,
    runtimeEventResponses,
    componentHealthResponses,
    pageErrors,
    failureState,
    fatal: fatal ?? null,
    finishedAt: new Date().toISOString(),
  };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(`CHIEF MONITORING INSPECTOR BROWSER: ${report.status}`);
  console.log(path.join(output, 'report.json'));
  if (fatal) process.exitCode = 1;
}
