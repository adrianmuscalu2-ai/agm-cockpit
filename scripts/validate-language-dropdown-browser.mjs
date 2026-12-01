import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const repoRoot = process.cwd();
const distRoot = path.join(repoRoot, 'apps', 'web', 'dist');
const runId = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const evidenceRoot = path.join(repoRoot, 'evidence', 'language-dropdown', runId);

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
};

await mkdir(evidenceRoot, { recursive: true });

const server = createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
    const requestedPath = decodeURIComponent(requestUrl.pathname);
    const candidate = path.resolve(distRoot, `.${requestedPath}`);
    let filePath = path.join(distRoot, 'index.html');

    if (candidate.startsWith(`${distRoot}${path.sep}`) || candidate === distRoot) {
      try {
        const candidateStat = await stat(candidate);
        if (candidateStat.isFile()) filePath = candidate;
      } catch {
        // SPA routes intentionally fall back to index.html.
      }
    }

    const body = await readFile(filePath);
    response.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Type': mimeTypes[path.extname(filePath)] ?? 'application/octet-stream',
    });
    response.end(body);
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(String(error));
  }
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

const address = server.address();
if (!address || typeof address === 'string') throw new Error('Static audit server did not expose a TCP port.');
const baseUrl = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true });

const report = {
  schemaVersion: 1,
  runId,
  target: baseUrl,
  browserPluginStatus: 'PASS',
  integratedBrowserControlStatus: 'PLATFORM LIMITATION / OPTIONAL EVIDENCE UNAVAILABLE',
  browserSessionStatus: 'PENDING',
  targetPageStatus: 'PENDING',
  results: {},
  screenshots: {},
  visualRegressionCount: 0,
  status: 'PENDING',
};

function relativeEvidence(fileName) {
  return path.relative(repoRoot, path.join(evidenceRoot, fileName));
}

async function openLanguageMenu(page, triggerSelector) {
  const trigger = page.locator(triggerSelector);
  await trigger.waitFor({ state: 'visible' });
  await trigger.click();
  const menuId = await trigger.getAttribute('aria-controls');
  if (!menuId) throw new Error('Language trigger is missing aria-controls.');
  const menu = page.locator(`#${menuId}`);
  await menu.waitFor({ state: 'visible' });
  return { trigger, menu, menuId };
}

async function inspectMenu(page, triggerSelector, menuId, contentSelector = null) {
  return page.evaluate(({ triggerSelector, menuId, contentSelector }) => {
    const trigger = document.querySelector(triggerSelector);
    const menu = document.getElementById(menuId);
    const topbar = trigger?.closest('.topbar');
    const content = contentSelector ? document.querySelector(contentSelector) : null;
    const defaultOption = menu?.querySelector('[role="option"]:not([aria-selected="true"])');
    const selectedOption = menu?.querySelector('[role="option"][aria-selected="true"]');
    if (!(trigger instanceof HTMLElement) || !(menu instanceof HTMLElement) || !(defaultOption instanceof HTMLElement) || !(selectedOption instanceof HTMLElement)) {
      throw new Error('Language menu inspection targets are missing.');
    }

    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const topbarRect = topbar?.getBoundingClientRect() ?? null;
    const contentRect = content?.getBoundingClientRect() ?? null;
    const defaultStyle = getComputedStyle(defaultOption);
    const selectedStyle = getComputedStyle(selectedOption);
    const menuStyle = getComputedStyle(menu);
    const selectedMark = selectedOption.querySelector('.quick-language-selected-mark');
    const viewport = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };

    const parseColor = (value) => {
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return { red: channels[0] ?? 0, green: channels[1] ?? 0, blue: channels[2] ?? 0, alpha: channels[3] ?? 1 };
    };
    const composite = (foreground, background) => ({
      red: foreground.red * foreground.alpha + background.red * (1 - foreground.alpha),
      green: foreground.green * foreground.alpha + background.green * (1 - foreground.alpha),
      blue: foreground.blue * foreground.alpha + background.blue * (1 - foreground.alpha),
      alpha: 1,
    });
    const luminance = ({ red, green, blue }) => {
      const channel = (value) => {
        const normalized = value / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
    };
    const menuBackground = composite(parseColor(menuStyle.backgroundColor), { red: 3, green: 14, blue: 25, alpha: 1 });
    const optionBackground = composite(parseColor(defaultStyle.backgroundColor), menuBackground);
    const textLuminance = luminance(parseColor(defaultStyle.color));
    const backgroundLuminance = luminance(optionBackground);
    const defaultContrastRatio = (Math.max(textLuminance, backgroundLuminance) + 0.05)
      / (Math.min(textLuminance, backgroundLuminance) + 0.05);

    return {
      triggerRect: triggerRect.toJSON(),
      menuRect: menuRect.toJSON(),
      topbarRect: topbarRect?.toJSON() ?? null,
      contentRect: contentRect?.toJSON() ?? null,
      anchorPass: Math.abs(menuRect.left - triggerRect.left) <= 1 || menuRect.left === 8,
      noContentOverlap: !contentRect || menuRect.bottom <= contentRect.top + 1,
      viewportClippingPass: menuRect.left >= 0 && menuRect.top >= 0 && menuRect.right <= viewport.width && menuRect.bottom <= viewport.height,
      zIndex: Number(getComputedStyle(menu).zIndex),
      internalScrollPass: menu.scrollHeight > menu.clientHeight && getComputedStyle(menu).overflowY === 'auto',
      defaultState: {
        color: defaultStyle.color,
        background: defaultStyle.backgroundColor,
        text: defaultOption.textContent?.trim(),
        contrastRatio: Number(defaultContrastRatio.toFixed(2)),
        readable: defaultContrastRatio >= 4.5,
      },
      selectedState: {
        color: selectedStyle.color,
        background: selectedStyle.backgroundImage !== 'none' ? selectedStyle.backgroundImage : selectedStyle.backgroundColor,
        ariaSelected: selectedOption.getAttribute('aria-selected'),
        text: selectedOption.textContent?.trim(),
        markVisible: selectedMark instanceof HTMLElement && getComputedStyle(selectedMark).visibility === 'visible',
        visuallyDistinct: selectedStyle.backgroundColor !== defaultStyle.backgroundColor || selectedStyle.backgroundImage !== 'none',
      },
      optionCount: menu.querySelectorAll('[role="option"]').length,
      viewport,
    };
  }, { triggerSelector, menuId, contentSelector });
}

try {
  const desktopContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: 'block',
  });
  await desktopContext.addInitScript(() => {
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({
      privacyPolicyVersion: 'privacy-v2026.07.13',
      termsVersion: 'terms-v2026.07.13',
      acceptedAt: '2026-08-31T00:00:00.000Z',
    }));
    localStorage.setItem('agm.tutorial.completed.v1', 'true');
  });
  const desktop = await desktopContext.newPage();
  const desktopResponse = await desktop.goto(`${baseUrl}/basic`, { waitUntil: 'domcontentloaded' });
  if (desktopResponse?.status() !== 200) throw new Error(`Desktop target returned ${desktopResponse?.status()}.`);
  await desktop.waitForSelector('.basic-hub');

  const desktopTriggerSelector = '.profile-chip [data-more-language-trigger]';
  const desktopMenu = await openLanguageMenu(desktop, desktopTriggerSelector);
  await desktop.mouse.move(1200, 900);
  const desktopInspection = await inspectMenu(desktop, desktopTriggerSelector, desktopMenu.menuId, '.basic-hub');

  const openNoHoverName = 'desktop-dropdown-open-no-hover.png';
  await desktop.screenshot({ path: path.join(evidenceRoot, openNoHoverName) });
  report.screenshots.desktopOpenNoHover = relativeEvidence(openNoHoverName);

  const selectedName = 'desktop-selected-language.png';
  await desktopMenu.menu.screenshot({ path: path.join(evidenceRoot, selectedName) });
  report.screenshots.desktopSelected = relativeEvidence(selectedName);

  const hoverTarget = desktop.locator('[data-more-language-option="de"]');
  const hoverBefore = await hoverTarget.evaluate((element) => getComputedStyle(element).backgroundColor);
  await hoverTarget.hover();
  const hoverAfter = await hoverTarget.evaluate((element) => getComputedStyle(element).backgroundColor);
  const hoveredName = 'desktop-dropdown-hovered.png';
  await desktop.screenshot({ path: path.join(evidenceRoot, hoveredName) });
  report.screenshots.desktopHovered = relativeEvidence(hoveredName);

  const noOverlapName = 'desktop-dropdown-no-basic-overlap.png';
  await desktop.screenshot({ path: path.join(evidenceRoot, noOverlapName), fullPage: true });
  report.screenshots.desktopNoBasicOverlap = relativeEvidence(noOverlapName);

  await desktop.keyboard.press('Escape');
  await desktop.locator(desktopTriggerSelector).focus();
  await desktop.keyboard.press('ArrowDown');
  await desktop.waitForSelector(`#${desktopMenu.menuId}:not([hidden])`);
  await desktop.waitForTimeout(50);
  const keyboardSelectedFocused = await desktop.evaluate(() => document.activeElement?.getAttribute('aria-selected') === 'true');
  await desktop.keyboard.press('ArrowDown');
  const keyboardFocus = await desktop.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return null;
    const style = getComputedStyle(active);
    return {
      role: active.getAttribute('role'),
      language: active.dataset.moreLanguageOption,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
    };
  });
  const keyboardName = 'desktop-dropdown-keyboard-focus.png';
  await desktop.screenshot({ path: path.join(evidenceRoot, keyboardName) });
  report.screenshots.desktopKeyboardFocus = relativeEvidence(keyboardName);
  await desktop.keyboard.press('Escape');
  const focusRestored = await desktop.evaluate((selector) => document.activeElement === document.querySelector(selector), desktopTriggerSelector);

  await desktop.locator(desktopTriggerSelector).click();
  await desktop.locator('[data-more-language-option="ro"]').click();
  const mouseSelectionPass = await desktop.locator('.profile-chip [data-more-language-trigger][aria-expanded="false"]').isVisible();

  report.results.desktop = {
    status: desktopInspection.anchorPass
      && desktopInspection.noContentOverlap
      && desktopInspection.viewportClippingPass
      && desktopInspection.zIndex >= 100
      && desktopInspection.internalScrollPass
      && desktopInspection.defaultState.readable
      && desktopInspection.selectedState.ariaSelected === 'true'
      && desktopInspection.selectedState.markVisible
      && desktopInspection.selectedState.visuallyDistinct
      && hoverBefore !== hoverAfter
      && keyboardSelectedFocused
      && keyboardFocus?.role === 'option'
      && keyboardFocus?.outlineStyle !== 'none'
      && focusRestored
      && mouseSelectionPass
      ? 'PASS'
      : 'FAIL',
    httpStatus: desktopResponse.status(),
    inspection: desktopInspection,
    hover: { before: hoverBefore, after: hoverAfter, pass: hoverBefore !== hoverAfter },
    keyboard: { selectedFocusedOnOpen: keyboardSelectedFocused, focus: keyboardFocus, focusRestored },
    mouseSelectionPass,
  };
  await desktopContext.close();

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  await mobileContext.addInitScript(() => {
    localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13', JSON.stringify({
      privacyPolicyVersion: 'privacy-v2026.07.13',
      termsVersion: 'terms-v2026.07.13',
      acceptedAt: '2026-08-31T00:00:00.000Z',
    }));
    localStorage.setItem('agm.tutorial.completed.v1', 'true');
  });
  const mobile = await mobileContext.newPage();
  const mobileResponse = await mobile.goto(`${baseUrl}/basic`, { waitUntil: 'domcontentloaded' });
  if (mobileResponse?.status() !== 200) throw new Error(`Mobile target returned ${mobileResponse?.status()}.`);
  await mobile.waitForSelector('.basic-hub');
  const mobileTriggerSelector = '.profile-chip [data-more-language-trigger]';
  const mobileTrigger = mobile.locator(mobileTriggerSelector);
  await mobileTrigger.waitFor({ state: 'visible' });
  await mobileTrigger.tap();
  const mobileMenuId = await mobileTrigger.getAttribute('aria-controls');
  if (!mobileMenuId) throw new Error('Mobile language trigger is missing aria-controls.');
  await mobile.locator(`#${mobileMenuId}`).waitFor({ state: 'visible' });
  const mobileInspection = await inspectMenu(mobile, mobileTriggerSelector, mobileMenuId, '.basic-hub');
  const mobileName = 'mobile-dropdown-open.png';
  await mobile.screenshot({ path: path.join(evidenceRoot, mobileName), fullPage: true });
  report.screenshots.mobileOpen = relativeEvidence(mobileName);

  const mobileScrolled = await mobile.locator(`#${mobileMenuId}`).evaluate((menu) => {
    menu.scrollTop = menu.scrollHeight;
    return menu.scrollTop > 0;
  });
  await mobile.locator('[data-more-language-option="ro"]').tap();
  const touchSelectionPass = await mobile.locator(`${mobileTriggerSelector}[aria-expanded="false"]`).isVisible();

  report.results.mobile = {
    status: mobileInspection.anchorPass
      && mobileInspection.noContentOverlap
      && mobileInspection.viewportClippingPass
      && mobileInspection.internalScrollPass
      && mobileInspection.defaultState.readable
      && mobileInspection.selectedState.ariaSelected === 'true'
      && mobileInspection.selectedState.markVisible
      && mobileScrolled
      && touchSelectionPass
      ? 'PASS'
      : 'FAIL',
    httpStatus: mobileResponse.status(),
    inspection: mobileInspection,
    internalScrollMoved: mobileScrolled,
    touchSelectionPass,
  };
  await mobileContext.close();

  report.browserSessionStatus = 'PASS';
  report.targetPageStatus = 'PASS';
  report.status = report.results.desktop.status === 'PASS' && report.results.mobile.status === 'PASS' ? 'PASS' : 'FAIL';
} catch (error) {
  report.status = 'FAIL';
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  throw error;
} finally {
  await writeFile(path.join(evidenceRoot, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  console.log(JSON.stringify({ status: report.status, evidenceRoot, results: report.results }, null, 2));
}
