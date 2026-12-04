import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const checks = [];
const check = (name, pass, details) => checks.push({ name, pass, details });
const sha = (path) => createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex');
const expected = {
  'AGM_LIBRARY/REGISTRY/canonical-sources.json': '7fd9d416180d98b96d92b29f9f76570bbb008af320a74190fccca40e56b3cdf8',
  'AGM_LIBRARY/VIEWS/legislation-safety.view.json': 'c6d45d7c4fcc86574790add0491e37727691909f287d461e356be05f69a1b0ab',
  'AGM_LIBRARY/VIEWS/routing-toll.view.json': '049deb2d0714ffee8f71ff6ac6945ab2a084b69981a1e9f7e81910d0bf9f62b0',
};
for (const [path, digest] of Object.entries(expected)) {
  const actual = existsSync(resolve(root, path)) ? sha(path) : null;
  check(`canonical:${path}`, actual === digest, { expected: digest, actual });
}

let gitStatus = null;
let gitHead = null;
try {
  gitHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim();
  execFileSync('git', ['diff', '--quiet'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  check('workspace-clean', true, { unstagedTrackedChanges: false, untrackedItemsClassifiedSeparately: true });
} catch (error) {
  check('workspace-clean', false, { unstagedTrackedChanges: error?.status === 1 });
}

try {
  const classification = JSON.parse(execFileSync(
    process.execPath,
    [resolve(root, 'scripts/classify-rc-workspace.mjs')],
    { cwd: root, encoding: 'utf8' },
  ));
  check('workspace-items-classified', classification.unclassifiedWorkspaceItems === 0, {
    unclassifiedWorkspaceItems: classification.unclassifiedWorkspaceItems,
    totalEntries: classification.totalEntries,
  });
  check('temporary-release-residue', classification.temporaryReleaseResidue === 0, {
    temporaryReleaseResidue: classification.temporaryReleaseResidue,
  });
  check('workspace-secret-risk', classification.secretRiskUnresolved === 0, {
    secretRiskUnresolved: classification.secretRiskUnresolved,
  });
} catch (error) {
  check('workspace-items-classified', false, { error: error instanceof Error ? error.message : String(error) });
}

try {
  const websiteRoot = resolve(root, 'agmcockpit-website');
  const safeDirectory = websiteRoot.replaceAll('\\', '/');
  const websiteStatus = execFileSync(
    'git',
    ['-c', `safe.directory=${safeDirectory}`, '-C', websiteRoot, 'status', '--porcelain=v1', '--untracked-files=all'],
    { encoding: 'utf8' },
  ).trim();
  const websiteIsInReleaseScope = process.env.AGM_RELEASE_WEBSITE === '1';
  check('website-workspace-clean', !websiteIsInReleaseScope || websiteStatus.length === 0, {
    inReleaseScope: websiteIsInReleaseScope,
    changedEntries: websiteStatus ? websiteStatus.split(/\r?\n/).length : 0,
  });
} catch (error) {
  const websiteIsInReleaseScope = process.env.AGM_RELEASE_WEBSITE === '1';
  check('website-workspace-clean', !websiteIsInReleaseScope, { inReleaseScope: websiteIsInReleaseScope, error: error instanceof Error ? error.message : String(error) });
}

check('lockfile-present', existsSync(resolve(root, 'pnpm-lock.yaml')), { sha256: existsSync(resolve(root, 'pnpm-lock.yaml')) ? sha('pnpm-lock.yaml') : null });
const appModule = readFileSync(resolve(root, 'apps/api/src/app.module.ts'), 'utf8');
check('canonical-runtime-registered', /CanonicalAuthorityModule/.test(appModule), {});
check('freshness-runtime-registered', /SourceFreshnessModule/.test(appModule), {});
const schema = readFileSync(resolve(root, 'prisma/schema.prisma'), 'utf8');
check('freshness-persistence-schema', ['SourceFreshnessRuntimeState', 'SourceFreshnessAlertLedger', 'SourceFreshnessReviewQueue'].every((name) => schema.includes(`model ${name}`)), {});

const androidBuild = readFileSync(resolve(root, 'apps/web/android/app/build.gradle'), 'utf8');
check('android-release-identity',
  /applicationId\s+["']com\.agm\.cockpit["']/.test(androidBuild)
    && /versionName\s+["']2\.0\.0["']/.test(androidBuild)
    && /versionCode\s+64\b/.test(androidBuild),
  { applicationId: 'com.agm.cockpit', versionName: '2.0.0', versionCode: 64 },
);

  const signingNames = ['AGM_ANDROID_RELEASE_KEYSTORE', 'AGM_ANDROID_RELEASE_STORE_PASSWORD', 'AGM_ANDROID_RELEASE_KEY_ALIAS', 'AGM_ANDROID_RELEASE_KEY_PASSWORD'];
const missingSigning = signingNames.filter((name) => !process.env[name]?.trim());
let keystorePresent = false;
if (!missingSigning.length) {
  const configured = process.env.AGM_ANDROID_RELEASE_KEYSTORE;
  const path = isAbsolute(configured) ? configured : resolve(root, configured);
  keystorePresent = existsSync(path) && statSync(path).isFile();
}
const secureBuildStatusPath = process.env.LOCALAPPDATA
  ? resolve(process.env.LOCALAPPDATA, 'AGM', 'state', 'secure-aab-build-status.json')
  : null;
let secureBuildPassed = false;
if (secureBuildStatusPath && existsSync(secureBuildStatusPath)) {
  try {
    secureBuildPassed = JSON.parse(readFileSync(secureBuildStatusPath, 'utf8').replace(/^\uFEFF/, '')).state === 'PASS';
  } catch {
    secureBuildPassed = false;
  }
}
check('android-release-signing', (missingSigning.length === 0 && keystorePresent) || secureBuildPassed, {
  missing: missingSigning,
  keystorePresent,
  secureBuildPassed,
  secretsPrinted: false,
});

const aab = 'apps/web/android/app/build/outputs/bundle/release/app-release.aab';
check('android-release-aab', existsSync(resolve(root, aab)), { path: aab, sha256: existsSync(resolve(root, aab)) ? sha(aab) : null });

const localProperties = resolve(root, 'apps/web/android/local.properties');
const sdkFromProperties = existsSync(localProperties)
  ? readFileSync(localProperties, 'utf8').match(/^sdk\.dir=(.+)$/m)?.[1]?.replaceAll('\\\\', '\\')
  : null;
const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? sdkFromProperties;
const adb = sdkRoot ? resolve(sdkRoot, 'platform-tools', 'adb.exe') : null;
let physicalDevices = [];
let installedVersion = null;
if (adb && existsSync(adb)) {
  try {
    const lines = execFileSync(adb, ['devices', '-l'], { encoding: 'utf8' }).split(/\r?\n/).slice(1).filter(Boolean);
    physicalDevices = lines.filter((line) => /\sdevice\s/.test(line) && !/^emulator-/i.test(line)).map((line) => line.split(/\s+/)[0]);
    if (physicalDevices.length === 1) {
      const packageInfo = execFileSync(adb, ['-s', physicalDevices[0], 'shell', 'dumpsys', 'package', 'com.agm.cockpit'], { encoding: 'utf8' });
      installedVersion = packageInfo.match(/versionName=([^\s]+)/)?.[1] ?? null;
    }
  } catch {
    physicalDevices = [];
  }
}
const androidDeviceRequired = process.env.AGM_RELEASE_REQUIRE_ANDROID_DEVICE === '1';
check('android-current-physical-device', !androidDeviceRequired || (physicalDevices.length === 1 && installedVersion === '2.0.0'), {
  requiredForRelease: androidDeviceRequired,
  adbPresent: Boolean(adb && existsSync(adb)),
  authorizedPhysicalDevices: physicalDevices.length,
  installedVersion,
  expectedVersion: '2.0.0',
});

const websiteLanguage = readFileSync(resolve(root, 'agmcockpit-website/src/data/language-capability.ts'), 'utf8');
check('website-language-claim-current', /availableInApplication:\s*12/.test(websiteLanguage) && /nextWave:\s*0/.test(websiteLanguage), {});

const passed = checks.every((item) => item.pass);
const report = {
  schemaVersion: 1,
  status: passed ? 'READY_FOR_RELEASE_CANDIDATE_FREEZE' : 'BLOCKED',
  generatedAt: new Date().toISOString(),
  gitHead,
  noMutationPerformed: true,
  checks,
};
console.log(JSON.stringify(report, null, 2));
if (!passed) process.exitCode = 1;
