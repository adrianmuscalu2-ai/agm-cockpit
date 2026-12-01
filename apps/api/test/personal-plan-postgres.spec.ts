import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PersonalPlanService } from '../src/premium-assistant/personal-plan.service';
import { SharedArchiveService } from '../src/shared-archive/shared-archive.service';

// Explicit opt-in to a separately authorized disposable database. No DDL or migrations.
// Skipped means NOT_VALIDATED, never persistence PASS.
const target = process.env.AGM_PLAN_TEST_DATABASE_URL;
if (target) {
  const url = new URL(target);
  if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1'
    || url.pathname !== '/agma_plan_fixture' || url.username !== 'agma_plan_fixture'
    || url.search || process.env.AGM_PLAN_DISPOSABLE_AUTHORIZATION !== 'personal-plan-validation-v1') {
    throw new Error('DISPOSABLE_PERSONAL_PLAN_TARGET_REQUIRED');
  }
}

(target ? describe : describe.skip)('Personal plans: real PostgreSQL, synthetic owners, no model', () => {
  let db: PrismaClient;
  let ctx: { companyId: string; userId: string; roles: string[]; requestId: string; correlationId: string };
  const connect = async () => {
    db = new PrismaClient({ datasources: { db: { url: target } } });
    await db.$connect();
  };
  const archive = () => new SharedArchiveService(db as never);
  const plans = () => new PersonalPlanService(archive());
  const proposal = () => ({ saveRequestId: randomUUID(), title: 'Synthetic test plan', goal: 'Proposed stop',
    steps: ['Proposed 14:00'], moduleId: 'premium-cockpit', userApprovedAt: new Date().toISOString(),
    approvalEvidence: 'EXPLICIT_SYNTHETIC_REVIEW', surface: 'BROWSER' as const });

  beforeAll(async () => {
    await connect();
    const identity = await db.$queryRaw<Array<{ name: string; role: string }>>`SELECT current_database() AS name, current_user AS role`;
    if (identity[0]?.name !== 'agma_plan_fixture' || identity[0]?.role !== 'agma_plan_fixture') {
      throw new Error('DISPOSABLE_DATABASE_IDENTITY_MISMATCH');
    }
    // Prove the archive is already provisioned before any fixture writes.
    await db.agmSharedArchiveRecord.findFirst({ select: { id: true } });
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    const company = await db.company.create({ data: { companyName: 'Disposable plan fixture', countryCode: 'DE', defaultCurrencyCode: 'EUR' } });
    const user = await db.user.create({ data: { companyId: company.id, displayName: 'Synthetic owner',
      email: `${randomUUID()}@example.invalid`, passwordHash: 'NO_LOGIN_SYNTHETIC_FIXTURE' } });
    ctx = { companyId: company.id, userId: user.id, roles: ['PREMIUM_ACCESS'], requestId: randomUUID(), correlationId: randomUUID() };
  });

  it('recovers the exact saved proposal in a fresh Node process and after reconnect', async () => {
    const input = proposal(); const saved = await plans().save(ctx, input);
    await db.$disconnect();
    const child = spawnSync(process.execPath, [resolve(__dirname, 'helpers/personal-plan-restart-probe.cjs')], {
      env: { ...process.env, NODE_PATH: [resolve(__dirname, '../node_modules'), resolve(__dirname, '../../../node_modules')].join(delimiter), AGM_PLAN_RESTART_PROBE: JSON.stringify({ ctx, id: saved.id, boundary: input }) },
      encoding: 'utf8', timeout: 30_000,
    });
    expect(child.error).toBeUndefined();
    expect({ status: child.status, stderr: child.stderr }).toEqual({ status: 0, stderr: '' });
    expect(child.stdout.trim()).not.toBe('');
    const recovered = JSON.parse(child.stdout);
    expect(recovered.pid).not.toBe(process.pid);
    expect(recovered.plan).toEqual(saved);
    await connect();
    expect(await plans().resume(ctx, saved.id, input)).toEqual(saved);
    expect(await plans().save(ctx, input)).toEqual(saved);
    expect(saved).toMatchObject({ scheduled: false, executionVerified: false });
  }, 45_000);

  it('arbitrates concurrent saves through the real primary key', async () => {
    const input = proposal();
    const results = await Promise.all(Array.from({ length: 6 }, () => plans().save(ctx, input)));
    expect(new Set(results.map(plan => plan.id)).size).toBe(1);
    expect(await db.agmSharedArchiveRecord.count({ where: { companyId: ctx.companyId } })).toBe(1);
    await expect(plans().save(ctx, { ...input, steps: ['Changed proposal'] })).rejects.toBeInstanceOf(ConflictException);
  });

  it('cannot restore deleted or revoked records by replaying a save', async () => {
    for (const action of ['delete', 'revoke']) {
      const input = proposal(); const saved = await plans().save(ctx, input);
      if (action === 'delete') await plans().remove(ctx, saved.id);
      else await archive().revoke(ctx, saved.id, 'Synthetic withdrawal');
      await expect(plans().save(ctx, input)).rejects.toBeInstanceOf(NotFoundException);
      await expect(plans().resume(ctx, saved.id, input)).rejects.toBeInstanceOf(NotFoundException);
    }
  });

  it('rejects foreign identity and context without returning the plan', async () => {
    const input = proposal(); const saved = await plans().save(ctx, input);
    await expect(plans().get({ ...ctx, userId: randomUUID() }, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(plans().get({ ...ctx, companyId: randomUUID() }, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(plans().resume(ctx, saved.id, { moduleId: 'other-context' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
