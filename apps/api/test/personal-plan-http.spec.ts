import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PersonalPlanController } from '../src/premium-assistant/personal-plan.controller';
import { PersonalPlanService } from '../src/premium-assistant/personal-plan.service';
import { SharedArchiveService } from '../src/shared-archive/shared-archive.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { UsersService } from '../src/users/users.service';
import { configureHttpApplication } from '../src/http-application';

describe('Personal plans HTTP boundary: real JWT guard, synthetic identity and storage', () => {
  let app: INestApplication;
  const rows: any[] = [];
  const secret = 'SYNTHETIC_LOCAL_TEST_ONLY_PERSONAL_PLAN_SECRET';
  const jwt = new JwtService({ secret });
  const auth = (sub = 'owner', extra = {}) => `Bearer ${jwt.sign({ sub, companyId: 'tenant', scope: 'user', ...extra }, { expiresIn: '1m' })}`;
  const dto = { title: 'Plan de test', goal: 'Oprire propusă', steps: ['14:00 propus'], moduleId: 'premium-cockpit', userApprovedAt: new Date().toISOString(), approvalEvidence: 'EXPLICIT_SAVE_PLAN', surface: 'BROWSER' };
  beforeAll(async () => {
    const config = new ConfigService({ JWT_SECRET: secret, CORS_ALLOWED_ORIGINS: 'http://127.0.0.1' });
    const archive = new SharedArchiveService({ agmSharedArchiveRecord: {
      create: async ({ data }: any) => {
        if (data.id && rows.some(row => row.id === data.id)) throw Object.assign(new Error('unique id'), { code: 'P2002' });
        const row = { ...data, id: data.id ?? randomUUID(), createdAt: new Date(), updatedAt: new Date(), revokedAt: null, deletedAt: null }; rows.push(row); return row;
      },
      findFirst: async ({ where }: any) => rows.find(row => Object.entries(where).every(([key, value]) => row[key] === value)) ?? null,
      findMany: async ({ where, take }: any) => rows.filter(row => Object.entries(where).every(([key, value]) => row[key] === value)).slice(0, take),
      update: async ({ where, data }: any) => Object.assign(rows.find(row => row.id === where.id), data),
    } } as never);
    const module = await Test.createTestingModule({
      controllers: [PersonalPlanController], providers: [PersonalPlanService, JwtAuthGuard, JwtStrategy,
        { provide: ConfigService, useValue: config }, { provide: SharedArchiveService, useValue: archive },
        { provide: UsersService, useValue: { findById: async (id: string) => ({ id, companyId: 'tenant', status: 'Active', credentialVersion: 0,
          roles: id === 'basic' ? [] : [{ companyId: 'tenant', role: { companyId: 'tenant', isActive: true, code: 'PREMIUM_ACCESS' } }],
        }) } },
      ],
    }).compile();
    app = module.createNestApplication(); configureHttpApplication(app, config); await app.init();
  });
  afterAll(async () => { await app?.close(); });

  it('denies missing credentials, machine scope, expired and revoked-version tokens', async () => {
    const url = '/api/v1/premium-assistant/plans';
    await request(app.getHttpServer()).post(url).send(dto).expect(401);
    await request(app.getHttpServer()).post(url).set('Authorization', auth('owner', { scope: 'machine' })).send(dto).expect(401);
    await request(app.getHttpServer()).post(url).set('Authorization', auth('owner', { credentialVersion: 1 })).send(dto).expect(401);
    const expired = jwt.sign({ sub: 'owner', companyId: 'tenant', scope: 'user' }, { expiresIn: -1 });
    await request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${expired}`).send(dto).expect(401);
    expect(rows).toHaveLength(0);
  });
  it('denies missing entitlement and rejects forged execution fields', async () => {
    await request(app.getHttpServer()).post('/api/v1/premium-assistant/plans').set('Authorization', auth('basic')).send(dto).expect(403);
    await request(app.getHttpServer()).post('/api/v1/premium-assistant/plans').set('Authorization', auth()).send({ ...dto, scheduled: true }).expect(400);
    expect(rows).toHaveLength(0);
  });
  it('saves, reads and deletes only the authenticated owner proposal', async () => {
    const saved = await request(app.getHttpServer()).post('/api/v1/premium-assistant/plans').set('Authorization', auth()).send(dto).expect(201);
    const id = saved.body.data.id;
    expect(saved.body.data).toMatchObject({ state: 'PROPOSED', scheduled: false, executionVerified: false });
    await request(app.getHttpServer()).get(`/api/v1/premium-assistant/plans/${id}`).set('Authorization', auth('another-user')).expect(404);
    const read = await request(app.getHttpServer()).get(`/api/v1/premium-assistant/plans/${id}`).set('Authorization', auth()).expect(200);
    expect(read.body.data.steps).toEqual(dto.steps);
    const list = await request(app.getHttpServer()).get('/api/v1/premium-assistant/plans').set('Authorization', auth()).expect(200);
    expect(list.body.data.map((plan: { id: string }) => plan.id)).toContain(id);
    await request(app.getHttpServer()).delete(`/api/v1/premium-assistant/plans/${id}`).set('Authorization', auth()).expect(200);
    await request(app.getHttpServer()).get(`/api/v1/premium-assistant/plans/${id}`).set('Authorization', auth()).expect(404);
  });
  it('deduplicates authenticated retries and refuses conflicting or deleted operations', async () => {
    const url = '/api/v1/premium-assistant/plans';
    const input = { ...dto, saveRequestId: randomUUID() };
    const first = await request(app.getHttpServer()).post(url).set('Authorization', auth()).send(input).expect(201);
    const retry = await request(app.getHttpServer()).post(url).set('Authorization', auth()).send(input).expect(201);
    expect(retry.body.data).toEqual(first.body.data);
    await request(app.getHttpServer()).post(url).set('Authorization', auth()).send({ ...input, goal: 'changed' }).expect(409);
    await request(app.getHttpServer()).delete(`${url}/${first.body.data.id}`).set('Authorization', auth()).expect(200);
    await request(app.getHttpServer()).post(url).set('Authorization', auth()).send(input).expect(404);
  });
});
