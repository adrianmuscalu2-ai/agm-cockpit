import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CalendarLibrarianService, PERSONAL_CALENDAR_NAMESPACE } from '../src/personal-calendar/calendar-librarian.service';
import type { CreateCalendarEventDto } from '../src/personal-calendar/personal-calendar.dto';

const owner = { companyId: 'company', userId: 'owner', roles: ['PREMIUM_ACCESS'], requestId: 'test', correlationId: 'test' };
const range = { from: '2026-11-01T00:00:00Z', to: '2026-12-01T00:00:00Z' };
const dto = (): CreateCalendarEventDto => ({ requestId: randomUUID(), title: 'Atelier', description: 'Verificare program',
  startAt: '2026-11-30T09:00:00+01:00', endAt: '2026-11-30T10:00:00+01:00', timeZone: 'Europe/Berlin',
  userApprovedAt: '2026-11-30T07:00:00Z', approvalEvidence: 'EXPLICIT_CALENDAR_SAVE', surface: 'ANDROID' });
const edit = (input = dto(), expectedRevision = 1) => { const { requestId: _, ...fields } = input; return { ...fields, expectedRevision }; };

/** Shared in-memory delegate emulates conditional updates, not a live PostgreSQL test. */
function database() {
  const rows: any[] = [];
  const matches = (row: any, where: any) => Object.entries(where).every(([key, value]: [string, any]) => {
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if (key === 'payload') {
        const field = value.path.reduce((result: any, item: string) => result?.[item], row.payload);
        return 'equals' in value ? field === value.equals : field > value.gt;
      }
      if ('not' in value) return row[key] !== value.not;
      if ('lt' in value) return row[key] < value.lt;
    }
    return row[key] === value;
  });
  const delegate = {
    create: jest.fn(async ({ data }: any) => {
      if (rows.some(row => row.id === data.id)) throw Object.assign(new Error('unique id'), { code: 'P2002' });
      const row = { ...data, createdAt: new Date(), updatedAt: new Date(), deletedAt: null, revokedAt: null };
      rows.push(row); return { ...row };
    }),
    findFirst: jest.fn(async ({ where }: any) => { const row = rows.find(row => matches(row, where)); return row ? { ...row } : null; }),
    findMany: jest.fn(async ({ where, take }: any) => rows.filter(row => matches(row, where))
      .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime() || a.id.localeCompare(b.id)).slice(0, take).map(row => ({ ...row }))),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const matched = rows.filter(row => matches(row, where));
      for (const row of matched) Object.assign(row, data, { updatedAt: new Date() });
      return { count: matched.length };
    }),
  };
  return { rows, delegate, service: () => new CalendarLibrarianService({ agmSharedArchiveRecord: delegate } as never) };
}

describe('Personal calendar librarian: owner-scoped persistent events', () => {
  it('persists reviewed event and retrieves after service reconstruction without claiming notifications', async () => {
    const db = database(); const saved = await db.service().create(owner, dto());
    expect(saved).toMatchObject({ status: 'CREATED', notificationScheduled: false, externalEffectPerformed: false,
      librarian: { id: 'agma-personal-calendar-librarian', mode: 'DETERMINISTIC_SERVICE', backgroundExecution: false } });
    expect(saved.event).toMatchObject({ revision: 1, startAt: '2026-11-30T08:00:00.000Z', endAt: '2026-11-30T09:00:00.000Z' });
    expect((await db.service().list(owner, range)).events).toEqual([saved.event]);
    expect(db.rows[0]).toMatchObject({ namespace: PERSONAL_CALENDAR_NAMESPACE, companyId: owner.companyId,
      ownerUserId: owner.userId, category: 'USER_CREATED', persistence: 'USER_APPROVED_PERSISTENT' });
  });

  it('deduplicates concurrent create retries and preserves request semantics', async () => {
    const db = database(); const input = dto();
    const results = await Promise.all([db.service().create(owner, input), db.service().create(owner, input)]);
    expect(results[0].event.id).toEqual(results[1].event.id); expect(db.rows).toHaveLength(1);
    expect(results.map(result => result.replayed).sort()).toEqual([false, true]);
    expect((await db.service().create(owner, { ...input, userApprovedAt: '2026-11-30T07:01:00Z' })).replayed).toBe(true);
    await expect(db.service().create(owner, { ...input, title: 'Changed' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('isolates owner, tenant, namespace and revoked rows on reads and all mutations', async () => {
    const db = database(); const saved = await db.service().create(owner, dto());
    for (const identity of [{ ...owner, userId: 'other' }, { ...owner, companyId: 'other' }]) {
      expect((await db.service().list(identity, range)).events).toHaveLength(0);
      await expect(db.service().update(identity, saved.event.id, edit())).rejects.toBeInstanceOf(NotFoundException);
      await expect(db.service().remove(identity, saved.event.id, { expectedRevision: 1 })).rejects.toBeInstanceOf(NotFoundException);
    }
    db.rows[0].namespace = 'agma.personal-plan';
    expect((await db.service().list(owner, range)).events).toHaveLength(0);
    await expect(db.service().update(owner, saved.event.id, edit())).rejects.toBeInstanceOf(NotFoundException);
    db.rows[0].namespace = PERSONAL_CALENDAR_NAMESPACE; db.rows[0].revokedAt = new Date();
    expect((await db.service().list(owner, range)).events).toHaveLength(0);
  });

  it('scopes create idempotency keys to owner and tenant', async () => {
    const db = database(); const input = dto();
    const ids = await Promise.all([owner, { ...owner, userId: 'other' }, { ...owner, companyId: 'other' }]
      .map(async ctx => (await db.service().create(ctx, input)).event.id));
    expect(new Set(ids).size).toBe(3);
  });

  it('uses revision compare-and-swap so concurrent edits cannot silently overwrite', async () => {
    const db = database(); const saved = await db.service().create(owner, dto());
    const attempts = await Promise.allSettled([
      db.service().update(owner, saved.event.id, { ...edit(), title: 'First' }),
      db.service().update(owner, saved.event.id, { ...edit(), title: 'Second' }),
    ]);
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const failure = attempts.find(result => result.status === 'rejected') as PromiseRejectedResult;
    expect(failure.reason).toBeInstanceOf(ConflictException);
    expect(db.rows[0].payload.revision).toBe(2);
    await expect(db.service().remove(owner, saved.event.id, { expectedRevision: 1 })).rejects.toBeInstanceOf(ConflictException);
  });

  it('scrubs deleted content, prevents resurrection on create retry and denies deleted reads', async () => {
    const db = database(); const input = dto(); const saved = await db.service().create(owner, input);
    expect(await db.service().remove(owner, saved.event.id, { expectedRevision: 1 })).toMatchObject({ status: 'DELETED', deleted: true });
    expect(db.rows[0]).toMatchObject({ title: '[deleted]', searchText: '', approvalEvidence: 'EXPLICIT_CALENDAR_DELETE' });
    expect(db.rows[0].deletedAt).toBeInstanceOf(Date); expect(db.rows[0].payload).not.toHaveProperty('description');
    expect((await db.service().list(owner, range)).events).toHaveLength(0);
    await expect(db.service().create(owner, input)).rejects.toBeInstanceOf(NotFoundException);
    expect(db.rows).toHaveLength(1);
  });

  it('reports overlap within owner namespace, excludes adjacent events and itself', async () => {
    const db = database(); const first = await db.service().create(owner, dto());
    const overlap = await db.service().create(owner, { ...dto(), startAt: '2026-11-30T09:30:00+01:00', endAt: '2026-11-30T10:30:00+01:00' });
    expect(overlap.overlaps.map((event: { id: string }) => event.id)).toEqual([first.event.id]);
    const adjacent = await db.service().create(owner, { ...dto(), startAt: '2026-11-30T10:30:00+01:00', endAt: '2026-11-30T11:30:00+01:00' });
    expect(adjacent.overlaps).toHaveLength(0);
    const other = await db.service().create({ ...owner, userId: 'other' }, dto()); expect(other.overlaps).toHaveLength(0);
  });

  it('requires bounded explicit range, includes events crossing boundary and exposes truncation', async () => {
    const db = database();
    await db.service().create(owner, { ...dto(), startAt: '2026-10-31T23:00:00Z', endAt: '2026-11-01T01:00:00Z' });
    expect((await db.service().list(owner, range)).events).toHaveLength(1);
    for (let index = 0; index < 101; index++) await db.service().create(owner, dto());
    expect(await db.service().list(owner, range)).toMatchObject({ truncated: true, limit: 100 });
    expect((await db.service().list(owner, range)).events).toHaveLength(100);
    for (const invalid of [{}, { ...range, to: range.from }, { ...range, to: '2028-11-01T00:00:00Z' }, { ...range, namespace: 'other' }]) {
      await expect(db.service().list(owner, invalid as never)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('rejects absent entitlement, unreviewed data, unknown properties and sensitive archive content', async () => {
    const db = database();
    for (const ctx of [{ ...owner, roles: [] }, { ...owner, userId: '' }, { ...owner, companyId: '' }]) {
      await expect(db.service().create(ctx, dto())).rejects.toBeInstanceOf(ForbiddenException);
      await expect(db.service().list(ctx, range)).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const invalid of [{ title: ' ' }, { requestId: 'bad' }, { userApprovedAt: undefined }, { approvalEvidence: ' ' },
      { surface: 'MODEL' }, { ownerUserId: 'other' }, { description: 'password=secret' }, { description: 'data:image/png;base64,a' },
      { title: 'x'.repeat(181) }, { description: 'x'.repeat(4001) }, { timeZone: 'Invalid/Zone' }]) {
      await expect(db.service().create(owner, { ...dto(), ...invalid } as never)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(db.rows).toHaveLength(0);
  });

  it('rejects offsetless, impossible, reversed and zero-duration dates', async () => {
    const db = database();
    for (const invalid of [{ startAt: '2026-11-30T09:00:00' }, { startAt: '2026-02-30T09:00:00Z' },
      { startAt: '2026-11-30T24:00:00Z' }, { startAt: '2026-11-30T09:00:00+14:01' },
      { endAt: '2026-11-30T09:00:00+01:00' }, { endAt: '2026-11-29T09:00:00Z' }]) {
      await expect(db.service().create(owner, { ...dto(), ...invalid })).rejects.toBeInstanceOf(BadRequestException);
    }
    // Explicit offsets keep the two repeated DST wall-clock hours distinct.
    const dst = await db.service().create(owner, { ...dto(), startAt: '2026-10-25T02:30:00+02:00', endAt: '2026-10-25T02:30:00+01:00' });
    expect(Date.parse(dst.event.endAt) - Date.parse(dst.event.startAt)).toBe(3600000);
  });

  it('does not accept unversioned mutations or expose malformed stored records', async () => {
    const db = database(); const saved = await db.service().create(owner, dto());
    await expect(db.service().update(owner, saved.event.id, { ...edit(), expectedRevision: 0 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(db.service().remove(owner, saved.event.id, {} as never)).rejects.toBeInstanceOf(BadRequestException);
    db.rows[0].payload.contract = 'unknown';
    await expect(db.service().list(owner, range)).rejects.toBeInstanceOf(ConflictException);
  });
});
