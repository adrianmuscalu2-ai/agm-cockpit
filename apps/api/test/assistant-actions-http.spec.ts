import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PremiumAssistantController } from '../src/premium-assistant/premium-assistant.controller';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { UsersService } from '../src/users/users.service';
import { configureHttpApplication } from '../src/http-application';

describe('AGMa action protocol over HTTP with real JWT/DTO boundaries and synthetic identities/provider', () => {
  let app: INestApplication;
  const secret = 'SYNTHETIC_LOCAL_ACTION_PROTOCOL_SECRET';
  const jwt = new JwtService({ secret });
  const auth = (sub = 'owner', scope = 'user') => `Bearer ${jwt.sign({ sub, companyId: 'tenant', scope }, { expiresIn: '1m' })}`;
  const body = { productId: 'agm-cockpit', moduleId: 'premium-cockpit', language: 'ro', confirmedText: 'Ajută-mă cu următorul pas.', history: [], actionProtocol: 'agma.actions.v1', surface: 'ANDROID' };
  beforeAll(async () => {
    const config = new ConfigService({ JWT_SECRET: secret, OPENAI_API_KEY: 'SYNTHETIC_PROVIDER_KEY', CORS_ALLOWED_ORIGINS: 'http://127.0.0.1' });
    const module = await Test.createTestingModule({ controllers: [PremiumAssistantController], providers: [PremiumAssistantService, JwtAuthGuard, JwtStrategy,
      { provide: ConfigService, useValue: config },
      { provide: UsersService, useValue: { findById: async (id: string) => ({ id, companyId: 'tenant', status: 'Active', credentialVersion: 0, roles: id === 'basic' ? [] : [{ companyId: 'tenant', role: { companyId: 'tenant', isActive: true, code: 'PREMIUM_ACCESS' } }] }) } },
    ] }).compile();
    app = module.createNestApplication(); configureHttpApplication(app, config); await app.init();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => app?.close());
  it('advertises proposals only to an authenticated Premium user', async () => {
    await request(app.getHttpServer()).get('/api/v1/premium-assistant/capabilities').expect(401);
    const basic = await request(app.getHttpServer()).get('/api/v1/premium-assistant/capabilities').set('Authorization', auth('basic')).expect(200);
    expect(basic.body.data.actionProtocol).toBeNull();
    const premium = await request(app.getHttpServer()).get('/api/v1/premium-assistant/capabilities').set('Authorization', auth()).expect(200);
    expect(premium.body.data.actionProtocol).toBe('agma.actions.v1');
  });
  it('rejects forged protocol/authority fields and missing entitlement before calling the provider', async () => {
    const fetch = jest.spyOn(global, 'fetch');
    for (const extra of [{ actionProtocol: 'execute_without_review' }, { deviceNow: 'tomorrow' }, { agmConfirmed: true }]) {
      await request(app.getHttpServer()).post('/api/v1/premium-assistant/respond').set('Authorization', auth()).send({ ...body, ...extra }).expect(400);
    }
    await request(app.getHttpServer()).post('/api/v1/premium-assistant/respond').set('Authorization', auth('basic')).send(body).expect(403);
    await request(app.getHttpServer()).post('/api/v1/premium-assistant/respond').set('Authorization', auth('owner', 'machine')).send(body).expect(401);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('returns a proposal, not an execution receipt, through the actual controller', async () => {
    const args = { action: 'NAVIGATION', value: 'Synthetic destination', contextText: null, contactName: null, subject: null, startIso: null, hour: null, minute: null };
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'function_call', name: 'prepare_phone_action', arguments: JSON.stringify(args) }] })));
    const result = await request(app.getHttpServer()).post('/api/v1/premium-assistant/respond').set('Authorization', auth()).send(body).expect(201);
    expect(result.body.data.actionProposal.arguments.value).toBe(args.value);
    expect(result.body.data.externalEffectPerformed).toBe(false);
  });
});
