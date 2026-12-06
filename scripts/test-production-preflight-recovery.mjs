import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../apps/api/src/production-preflight/production-preflight.service.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, experimentalDecorators: true } });
let report;
const require = createRequire(import.meta.url);
const module = { exports: {} };
vm.runInNewContext(compiled.outputText, {
  module,
  exports: module.exports,
  process,
  Date,
  require: (id) => {
    if (id === '@nestjs/common') return { Injectable: () => (target) => target };
    if (id === 'node:fs') return { readFileSync: () => JSON.stringify(report) };
    if (id === 'node:path') return require(id);
    throw new Error(`Unexpected dependency ${id}`);
  },
});
const ids = ['ssh-identity', 'ssh-agent', 'ssh-connectivity', 'ssh-authentication', 'console-rescue', 'production-api', 'guardian-telemetry', 'recovery-procedure'];
const checkedAt = '2026-09-05T16:00:00Z';
report = {
  contract: 'agm-production-preflight.v1', environment: 'production', revision: 'r1',
  producer: 'AGM_PRODUCTION_RELEASE', checkedAt, recoveryVerified: true,
  checks: ids.map((id) => ({ id, status: 'PASS', checkedAt, safeDetail: 'claimed pass', verified: true })),
};
const config = { get: (key) => key === 'AGM_REVISION' ? 'r1' : undefined };
const prisma = { $queryRaw: async () => [] };
const guardian = { snapshot: () => ({ contract: 'secret-telemetry.v1', overallStatus: 'CONFIGURED', secrets: [] }) };
const service = new module.exports.ProductionPreflightService(config, prisma, guardian);
let snapshot = await service.snapshot();
assert.equal(snapshot.overallStatus, 'ATTENTION');
assert.equal(snapshot.checks.find((check) => check.id === 'production-api').status, 'PASS');
for (const id of ['console-rescue', 'recovery-procedure']) {
  assert.equal(snapshot.checks.find((check) => check.id === id).status, 'NOT CONFIGURED');
}
report.checks.find((check) => check.id === 'recovery-procedure').status = 'FAIL';
snapshot = await service.snapshot();
assert.equal(snapshot.checks.find((check) => check.id === 'recovery-procedure').status, 'FAIL');
report.revision = 'old';
snapshot = await service.snapshot();
assert.equal(snapshot.overallStatus, 'ATTENTION');
assert.equal(snapshot.checks[0].status, 'NOT CONFIGURED');
console.log('Production preflight recovery evidence contract: PASS');
