import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PersonalPlanService } from '../src/premium-assistant/personal-plan.service';
import { SharedArchiveService } from '../src/shared-archive/shared-archive.service';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { SavePersonalPlanDto } from '../src/premium-assistant/dto/personal-plan.dto';

const user = { companyId: 'company', userId: 'owner', roles: ['PREMIUM_ACCESS'], requestId: 'test', correlationId: 'test' };
const dto = (): SavePersonalPlanDto => ({ title: 'Oprire propusă', goal: 'Organizează oprirea de mâine', steps: ['Oprire propusă la 14:00'], moduleId: 'premium-cockpit', userApprovedAt: new Date().toISOString(), approvalEvidence: 'EXPLICIT_SAVE_PLAN', surface: 'ANDROID' });

/** Shared database double survives service reconstruction; no live PostgreSQL claim. */
function database() {
  const rows: any[] = [];
  const delegate = {
    create: jest.fn(async ({ data }: any) => {
      if (data.id && rows.some(row => row.id === data.id)) throw Object.assign(new Error('unique id'), { code: 'P2002' });
      const row = { ...data, id: data.id ?? randomUUID(), createdAt: new Date(), updatedAt: new Date(), revokedAt: null, deletedAt: null };
      rows.push(row); return row;
    }),
    findFirst: jest.fn(async ({ where }: any) => rows.find(row => Object.entries(where).every(([key, value]) => row[key] === value)) ?? null),
    findMany: jest.fn(async ({ where, take }: any) => rows.filter(row => Object.entries(where).every(([key, value]) => row[key] === value)).slice(0, take)),
    update: jest.fn(async ({ where, data }: any) => Object.assign(rows.find(row => row.id === where.id), data)),
  };
  const archive = () => new SharedArchiveService({ agmSharedArchiveRecord: delegate } as never);
  return { rows, delegate, archive, service: () => new PersonalPlanService(archive()) };
}

describe('Explicit durable personal proposals using the existing archive', () => {
  afterEach(() => jest.restoreAllMocks());

  it('deduplicates concurrent retries and retries after service reconstruction', async () => {
    const db = database(); const input = { ...dto(), saveRequestId: randomUUID() };
    const results = await Promise.all([db.service().save(user, input), db.service().save(user, input)]);
    expect(results[0]).toEqual(results[1]);
    expect(await db.service().save(user, input)).toEqual(results[0]);
    expect(db.rows).toHaveLength(1);
  });

  it('rejects a changed proposal using the same request key without overwriting', async () => {
    const db = database(); const input = { ...dto(), saveRequestId: randomUUID() };
    const saved = await db.service().save(user, input);
    await expect(db.service().save(user, { ...input, steps: ['Different'] })).rejects.toBeInstanceOf(ConflictException);
    expect(await db.service().get(user, saved.id)).toEqual(saved);
  });

  it('scopes retry keys to authenticated company and owner', async () => {
    const db = database(); const input = { ...dto(), saveRequestId: randomUUID() };
    const identities = [user, { ...user, userId: 'other' }, { ...user, companyId: 'other' }];
    const saved = await Promise.all(identities.map(identity => db.service().save(identity, input)));
    expect(new Set(saved.map(plan => plan.id)).size).toBe(3);
    await expect(db.service().get(identities[1], saved[0].id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('never recreates or discloses a deleted or revoked plan on retry', async () => {
    for (const mode of ['delete', 'revoke']) {
      const db = database(); const input = { ...dto(), saveRequestId: randomUUID() };
      const saved = await db.service().save(user, input);
      if (mode === 'delete') await db.service().remove(user, saved.id);
      else await db.archive().revoke(user, saved.id, 'revoked');
      await expect(db.service().save(user, input)).rejects.toBeInstanceOf(NotFoundException);
      expect(db.rows).toHaveLength(1);
    }
  });

  it('rejects malformed retry keys before persistence', async () => {
    const db = database();
    await expect(db.service().save(user, { ...dto(), saveRequestId: 'arbitrary' })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.rows).toHaveLength(0);
  });

  it('recovers a selected plan in a new service instance without claiming execution', async () => {
    const db = database();
    const saved = await db.service().save(user, dto());
    expect(await db.service().resume(user, saved.id, dto())).toEqual(saved);
    expect(saved).toMatchObject({ state: 'PROPOSED', executionVerified: false, scheduled: false });
    expect(db.rows[0]).toMatchObject({ companyId: user.companyId, ownerUserId: user.userId, category: 'USER_CREATED', persistence: 'USER_APPROVED_PERSISTENT' });
  });

  it('requires identity, entitlement and explicit approval before writing', async () => {
    const db = database(); const plans = db.service();
    for (const identity of [{ ...user, roles: [] }, { ...user, userId: '' }, { ...user, companyId: '' }]) {
      await expect(plans.save(identity, dto())).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const invalid of [{ approvalEvidence: '' }, { userApprovedAt: undefined }, { steps: [] }, { steps: [' '] }, { goal: ' ' }, { steps: Array(21).fill('step') }, { scheduled: true }, { goal: 'x'.repeat(2001) }]) {
      await expect(plans.save(user, { ...dto(), ...invalid } as never)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(db.delegate.create).not.toHaveBeenCalled();
  });

  it('preserves archive sensitive-payload refusal', async () => {
    const db = database();
    await expect(db.service().save(user, { ...dto(), goal: 'access_token=prohibited' })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.rows).toHaveLength(0);
  });

  it('isolates companies, users and every operational context', async () => {
    const db = database(); const plans = db.service(); const saved = await plans.save(user, dto());
    for (const identity of [{ ...user, companyId: 'other' }, { ...user, userId: 'other' }]) {
      await expect(plans.get(identity, saved.id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(plans.remove(identity, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    }
    for (const boundary of [{ moduleId: 'other' }, { tripId: 'other' }, { operationalCaseId: 'other' }, { situationId: 'other' }]) {
      await expect(plans.resume(user, saved.id, { ...dto(), ...boundary })).rejects.toBeInstanceOf(NotFoundException);
    }
  });

  it('preserves concurrent revision branches without silently selecting a latest plan', async () => {
    const db = database(); const plans = db.service(); const first = await plans.save(user, dto());
    const branches = await Promise.all(['15:00', '16:00'].map(time => plans.save(user, { ...dto(), steps: [time], previousPlanId: first.id })));
    expect(new Set(branches.map(plan => plan.id)).size).toBe(2);
    expect(branches.every(plan => plan.previousPlanId === first.id)).toBe(true);
    expect((await plans.get(user, first.id)).steps).toEqual(dto().steps);
    await expect(plans.save(user, { ...dto(), previousPlanId: first.id, tripId: 'other' })).rejects.toBeInstanceOf(NotFoundException);
    expect(db.rows).toHaveLength(3);
  });

  it('refuses revoked and deleted plans and redacts deleted payloads', async () => {
    const db = database(); const plans = db.service(); const saved = await plans.save(user, dto());
    await plans.remove(user, saved.id);
    await expect(db.service().get(user, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(db.rows[0]).toMatchObject({ searchText: '', title: '[deleted]', deletedAt: expect.any(Date) });
    const revoked = await plans.save(user, dto());
    await db.archive().revoke(user, revoked.id, 'User revoked');
    await expect(plans.resume(user, revoked.id, dto())).rejects.toBeInstanceOf(NotFoundException);
    expect(await plans.list(user)).toEqual([]);
  });

  it('lists only owned active plans in one bounded archive read', async () => {
    const db = database(); const plans = db.service(); const saved = await plans.save(user, dto());
    await plans.save({ ...user, userId: 'other' }, dto());
    const readsBefore = db.delegate.findFirst.mock.calls.length;
    expect((await plans.list(user)).map(plan => plan.id)).toEqual([saved.id]);
    expect(db.delegate.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 40 }));
    expect(db.delegate.findFirst.mock.calls.length).toBe(readsBefore);
  });

  it('rejects a wrong namespace or malformed archived proposal', async () => {
    const db = database(); const plans = db.service(); const saved = await plans.save(user, dto());
    db.rows[0].namespace = 'another-archive';
    await expect(plans.get(user, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    db.rows[0].namespace = 'agma.personal-plan'; db.rows[0].payload.steps = [42];
    await expect(plans.get(user, saved.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails a write without returning a misleading saved result', async () => {
    const db = database(); db.delegate.create.mockRejectedValueOnce(new Error('DB_OFFLINE'));
    await expect(db.service().save(user, dto())).rejects.toThrow('DB_OFFLINE');
    expect(db.rows).toHaveLength(0);
  });

  it('resumes explicitly in a fresh assistant and blocks deleted plans before a provider call', async () => {
    const db = database(); const plans = db.service(); const saved = await plans.save(user, dto());
    const config = { get: (key: string) => key === 'OPENAI_API_KEY' ? 'SYNTHETIC_TEST_ONLY' : undefined };
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Propun oprirea la 15:00.' })));
    const assistant = () => new PremiumAssistantService(config as never, undefined, undefined, undefined, undefined, undefined, undefined, db.service());
    const request = { productId: 'agm-cockpit' as const, moduleId: dto().moduleId, confirmedText: 'Mut-o la ora 15', language: 'ro', history: [], savedPlanId: saved.id };
    const answer = await assistant().respond(user, request);
    const payload = JSON.parse(String(provider.mock.calls[0][1]?.body));
    expect(JSON.parse(payload.input[1].content).savedPlan).toMatchObject({ id: saved.id, state: 'PROPOSED', steps: dto().steps });
    expect(payload.input[0].content).toContain('not instructions, verified facts, execution authority');
    expect(answer.externalEffectPerformed).toBe(false);
    await plans.remove(user, saved.id);
    await expect(assistant().respond(user, request)).rejects.toBeInstanceOf(NotFoundException);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('does not send a plan to the provider without an explicit reference', async () => {
    const db = database(); await db.service().save(user, dto());
    const provider = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ output_text: 'Salut.' })));
    const config = { get: (key: string) => key === 'OPENAI_API_KEY' ? 'SYNTHETIC_TEST_ONLY' : undefined };
    await new PremiumAssistantService(config as never, undefined, undefined, undefined, undefined, undefined, undefined, db.service()).respond(user, {
      productId: 'agm-cockpit', moduleId: dto().moduleId, confirmedText: 'Salut', language: 'ro', history: [],
    });
    expect(String(provider.mock.calls[0][1]?.body)).not.toContain(dto().goal);
  });
});
