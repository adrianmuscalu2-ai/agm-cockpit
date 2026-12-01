const path = require('node:path');
const Module = require('node:module');

async function main() {
  const target = new URL(process.env.AGM_PLAN_TEST_DATABASE_URL ?? 'invalid:');
  if (target.protocol !== 'postgresql:' || target.hostname !== '127.0.0.1'
    || target.pathname !== '/agma_plan_fixture' || target.username !== 'agma_plan_fixture'
    || target.search || process.env.AGM_PLAN_DISPOSABLE_AUTHORIZATION !== 'personal-plan-validation-v1') {
    throw new Error('DISPOSABLE_PERSONAL_PLAN_TARGET_REQUIRED');
  }
  if (!process.env.AGM_PLAN_COMPILED_API_DIR || !process.env.AGM_PLAN_TEST_PRISMA_CLIENT) throw new Error('EXPLICIT_COMPILED_FIXTURE_REQUIRED');
  // Child-process-only equivalent of the existing Jest Prisma module mapping.
  const prisma = require(process.env.AGM_PLAN_TEST_PRISMA_CLIENT);
  const load = Module._load;
  Module._load = function (request, ...args) { return request === '@prisma/client' ? prisma : load.call(this, request, ...args); };
  require('reflect-metadata');
  const { SharedArchiveService } = require(path.join(process.env.AGM_PLAN_COMPILED_API_DIR, 'shared-archive/shared-archive.service.js'));
  const { PersonalPlanService } = require(path.join(process.env.AGM_PLAN_COMPILED_API_DIR, 'premium-assistant/personal-plan.service.js'));
  const db = new prisma.PrismaClient({ datasources: { db: { url: target.toString() } } });
  try {
    const { ctx, id, boundary } = JSON.parse(process.env.AGM_PLAN_RESTART_PROBE ?? '{}');
    const plan = await new PersonalPlanService(new SharedArchiveService(db)).resume(ctx, id, boundary);
    process.stdout.write(JSON.stringify({ pid: process.pid, plan }));
  } finally { await db.$disconnect(); }
}

main().catch(error => {
  process.stderr.write(`PLAN_RESTART_PROBE_FAILED:${error.name}:${error.code ?? 'NO_CODE'}`);
  process.exitCode = 1;
});
