import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PersonalPlanController } from '../src/premium-assistant/personal-plan.controller';
import { PersonalPlanService } from '../src/premium-assistant/personal-plan.service';
import { SharedArchiveService } from '../src/shared-archive/shared-archive.service';
import { UsersService } from '../src/users/users.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { configureHttpApplication } from '../src/http-application';

const target = process.env.AGM_PLAN_TEST_DATABASE_URL;
if (target) {
  const url = new URL(target);
  if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1'
    || url.pathname !== '/agma_plan_fixture' || url.username !== 'agma_plan_fixture'
    || url.search || process.env.AGM_PLAN_DISPOSABLE_AUTHORIZATION !== 'personal-plan-validation-v1') {
    throw new Error('DISPOSABLE_PERSONAL_PLAN_TARGET_REQUIRED');
  }
}

(target ? describe : describe.skip)('Personal plans: loopback HTTP, real JWT and database-backed authorization', () => {
  let db: PrismaClient;
  let app: INestApplication;
  let companyId: string;
  let ownerId: string;
  let otherId: string;
  let roleId: string;
  const secret = randomBytes(48).toString('hex');
  const jwt = new JwtService({ secret });
  const base = '/api/v1/premium-assistant/plans';
  const auth = (userId = ownerId, extra = {}) => `Bearer ${jwt.sign({ sub: userId, companyId, scope: 'user', ...extra }, { expiresIn: '2m' })}`;
  const proposal = () => ({ saveRequestId: randomUUID(), title: 'Synthetic plan', goal: 'Proposed stop', steps: ['14:00 proposed'],
    moduleId: 'premium-cockpit', userApprovedAt: new Date().toISOString(), approvalEvidence: 'EXPLICIT_SYNTHETIC_REVIEW', surface: 'BROWSER' });

  async function startHttp() {
    const config = new ConfigService({ JWT_SECRET: secret, CORS_ALLOWED_ORIGINS: 'http://127.0.0.1' });
    const module = await Test.createTestingModule({ controllers: [PersonalPlanController], providers: [
      PersonalPlanService, SharedArchiveService, UsersService, JwtStrategy, JwtAuthGuard,
      { provide: ConfigService, useValue: config }, { provide: PrismaService, useValue: db },
    ] }).compile();
    app = module.createNestApplication(); configureHttpApplication(app, config);
    await app.listen(0, '127.0.0.1');
  }

  beforeAll(async () => {
    db = new PrismaClient({ datasources: { db: { url: target } } }); await db.$connect();
    const identity = await db.$queryRaw<Array<{ name: string; role: string }>>`SELECT current_database() AS name, current_user AS role`;
    if (identity[0]?.name !== 'agma_plan_fixture' || identity[0]?.role !== 'agma_plan_fixture') throw new Error('DISPOSABLE_DATABASE_IDENTITY_MISMATCH');
    await db.agmSharedArchiveRecord.findFirst({ select: { id: true } });
    await startHttp();
  });
  afterAll(async () => { await app?.close(); await db?.$disconnect(); });
  beforeEach(async () => {
    const company = await db.company.create({ data: { companyName: 'Synthetic HTTP tenant', countryCode: 'DE', defaultCurrencyCode: 'EUR' } });
    companyId = company.id;
    const role = await db.role.create({ data: { companyId, code: 'PREMIUM_ACCESS', displayName: 'Synthetic premium role' } }); roleId = role.id;
    const createUser = async () => {
      const user = await db.user.create({ data: { companyId, displayName: 'Synthetic owner', email: `${randomUUID()}@example.invalid`, passwordHash: 'NO_LOGIN_SYNTHETIC_FIXTURE' } });
      await db.userRole.create({ data: { companyId, userId: user.id, roleId } }); return user.id;
    };
    ownerId = await createUser(); otherId = await createUser();
  });

  it('saves, restarts the HTTP app, lists, reads and deletes a real persisted proposal', async () => {
    const saved = await request(app.getHttpServer()).post(base).set('Authorization', auth()).send(proposal()).expect(201);
    const plan = saved.body.data;
    expect(plan).toMatchObject({ scheduled: false, executionVerified: false, state: 'PROPOSED' });
    await app.close(); await startHttp();
    const list = await request(app.getHttpServer()).get(base).set('Authorization', auth()).expect(200);
    expect(list.body.data.map((item: { id: string }) => item.id)).toContain(plan.id);
    const read = await request(app.getHttpServer()).get(`${base}/${plan.id}`).set('Authorization', auth()).expect(200);
    expect(read.body.data).toEqual(plan);
    await request(app.getHttpServer()).get(`${base}/${plan.id}`).set('Authorization', auth(otherId)).expect(404);
    await request(app.getHttpServer()).delete(`${base}/${plan.id}`).set('Authorization', auth()).expect(200);
    await request(app.getHttpServer()).get(`${base}/${plan.id}`).set('Authorization', auth()).expect(404);
    const stored = await db.agmSharedArchiveRecord.findUniqueOrThrow({ where: { id: plan.id } });
    expect(stored.payload).toBeNull(); expect(stored.deletedAt).not.toBeNull();
  });

  it('deduplicates concurrent HTTP retries and rejects changed payloads', async () => {
    const dto = proposal();
    const replies = await Promise.all(Array.from({ length: 4 }, () => request(app.getHttpServer()).post(base).set('Authorization', auth()).send(dto).expect(201)));
    expect(new Set(replies.map(reply => reply.body.data.id)).size).toBe(1);
    expect(await db.agmSharedArchiveRecord.count({ where: { companyId } })).toBe(1);
    await request(app.getHttpServer()).post(base).set('Authorization', auth()).send({ ...dto, goal: 'Different' }).expect(409);
  });

  it('consults current database permissions and credential revocation on every request', async () => {
    const token = auth();
    const saved = await request(app.getHttpServer()).post(base).set('Authorization', token).send(proposal()).expect(201);
    await db.role.update({ where: { id: roleId }, data: { isActive: false } });
    await request(app.getHttpServer()).get(`${base}/${saved.body.data.id}`).set('Authorization', token).expect(403);
    await db.role.update({ where: { id: roleId }, data: { isActive: true } });
    await db.user.update({ where: { id: ownerId }, data: { credentialVersion: 1 } });
    await request(app.getHttpServer()).get(`${base}/${saved.body.data.id}`).set('Authorization', token).expect(401);
  });

  it('refuses missing/machine/expired authorization and forged execution without a write', async () => {
    const dto = proposal();
    await request(app.getHttpServer()).post(base).send(dto).expect(401);
    await request(app.getHttpServer()).post(base).set('Authorization', auth(ownerId, { scope: 'machine' })).send(dto).expect(401);
    const expired = jwt.sign({ sub: ownerId, companyId, scope: 'user' }, { expiresIn: -1 });
    await request(app.getHttpServer()).post(base).set('Authorization', `Bearer ${expired}`).send(dto).expect(401);
    await request(app.getHttpServer()).post(base).set('Authorization', auth()).send({ ...dto, scheduled: true }).expect(400);
    expect(await db.agmSharedArchiveRecord.count({ where: { companyId } })).toBe(0);
  });
});
