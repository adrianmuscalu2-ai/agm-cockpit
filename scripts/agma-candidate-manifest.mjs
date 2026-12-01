import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Local inventory only: no application bootstrap, credentials, network, or database access.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/agma-candidate-manifest.mjs <output.json>');
const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
  'apps/api/src', 'apps/web/src', 'apps/web/android/app/src', 'packages', 'prisma',
  'package.json', 'pnpm-lock.yaml', 'apps/api/package.json', 'apps/web/package.json',
  'apps/web/android/app/build.gradle'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const files = [];
for (const file of [...new Set(paths)].sort()) {
  // Include source/configuration; exclude installed dependencies and generated binaries.
  if (/(^|\/)(node_modules|dist|build|\.git)(\/|$)/.test(file)) continue;
  try {
    const bytes = await readFile(path.join(root, file));
    files.push({ path: file, sha256: createHash('sha256').update(bytes).digest('hex') });
  } catch (error) { if (error.code !== 'ENOENT') throw error; files.push({ path: file, state: 'MISSING' }); }
}
const sourceDigest = createHash('sha256').update(JSON.stringify(files)).digest('hex');
const manifest = {
  contract: 'agma.local-candidate.v1', observedAt: new Date().toISOString(),
  classification: 'LOCAL_SOURCE_REVIEW_ONLY_NOT_DEPLOYABLE_RELEASE',
  head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  workingTreeIncluded: true, sourceDigest, files,
  validation: { databasePersistence: 'NOT_VALIDATED', liveProvider: 'NOT_VALIDATED',
    installedAndroidParity: 'NOT_VALIDATED', physicalVoice: 'NOT_VALIDATED' },
  note: 'Content identity, not execution or release evidence. Refresh after any source change; pair with dated test results. No secrets or file contents included.',
};
await mkdir(path.dirname(path.resolve(output)), { recursive: true });
await writeFile(output, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ output, sourceDigest, files: files.length, classification: manifest.classification }));
