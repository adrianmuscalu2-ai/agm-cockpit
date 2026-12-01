import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type AgmSharedArchiveRecord } from '@prisma/client';
import { validate } from 'class-validator';
import { createHash } from 'node:crypto';
import type { RequestContext } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { assertSharedArchiveWritePolicy, SHARED_ARCHIVE_CONTRACT_VERSION } from '../shared-archive/shared-archive.policy';
import { CalendarRangeDto, CreateCalendarEventDto, DeleteCalendarEventDto, UpdateCalendarEventDto } from './personal-calendar.dto';

export const PERSONAL_CALENDAR_NAMESPACE = 'agma.personal-calendar';
const CONTRACT = 'agma.personal-calendar.v1';
const LIMIT = 100;
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
export const CALENDAR_LIBRARIAN = Object.freeze({
  id: 'agma-personal-calendar-librarian', contractVersion: CONTRACT,
  mode: 'DETERMINISTIC_SERVICE', responsibilities: ['VALIDATE', 'STORE', 'RETRIEVE', 'DETECT_OVERLAPS', 'REVISE', 'DELETE'],
  authority: 'AUTHENTICATED_OWNER_REVIEWED_CALENDAR_ONLY', backgroundExecution: false,
});

type EventContent = { title: string; description: string; startAt: string; endAt: string; timeZone: string };
type CalendarPayload = EventContent & { contract: string; revision: number; createFingerprint: string };

@Injectable()
export class CalendarLibrarianService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ctx: RequestContext, input: CalendarRangeDto) {
    this.authorize(ctx);
    await validateInput(CalendarRangeDto, input);
    const from = canonicalInstant(input.from); const to = canonicalInstant(input.to);
    assertRange(from, to);
    const rows = await this.prisma.agmSharedArchiveRecord.findMany({
      where: { ...this.owned(ctx), observedAt: { lt: new Date(to) }, payload: { path: ['endAt'], gt: from } },
      orderBy: [{ observedAt: 'asc' }, { id: 'asc' }], take: LIMIT + 1,
    });
    return { events: rows.slice(0, LIMIT).map(row => this.project(row)), truncated: rows.length > LIMIT,
      limit: LIMIT, range: { from, to }, librarian: CALENDAR_LIBRARIAN };
  }

  async create(ctx: RequestContext, input: CreateCalendarEventDto) {
    this.authorize(ctx);
    await validateInput(CreateCalendarEventDto, input);
    const content = this.content(input); this.approve(input);
    const fingerprint = hash(JSON.stringify(content));
    const digest = hash(JSON.stringify([PERSONAL_CALENDAR_NAMESPACE, ctx.companyId, ctx.userId, input.requestId.toLowerCase()]));
    const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
    const payload: CalendarPayload = { contract: CONTRACT, ...content, revision: 1, createFingerprint: fingerprint };
    let row: AgmSharedArchiveRecord; let replayed = false;
    try {
      row = await this.prisma.agmSharedArchiveRecord.create({ data: {
        id, companyId: ctx.companyId, ownerUserId: ctx.userId, category: 'USER_CREATED', namespace: PERSONAL_CALENDAR_NAMESPACE,
        title: content.title, payload: payload as Prisma.InputJsonValue, searchText: searchText(content),
        observedAt: new Date(content.startAt), syncPolicy: 'SYNC_ALLOWED', persistence: 'USER_APPROVED_PERSISTENT',
        sourceSurface: input.surface, userApprovedAt: new Date(input.userApprovedAt), approvalEvidence: input.approvalEvidence.trim(),
        contractVersion: SHARED_ARCHIVE_CONTRACT_VERSION,
      } });
    } catch (error) {
      if ((error as { code?: string })?.code !== 'P2002') throw error;
      row = await this.getOwned(ctx, id);
      if (this.payload(row).createFingerprint !== fingerprint) throw new ConflictException('CALENDAR_REQUEST_ID_CONFLICT');
      replayed = true;
    }
    return this.receipt(ctx, row, replayed ? 'RETRIEVED_EXISTING' : 'CREATED', replayed);
  }

  async update(ctx: RequestContext, id: string, input: UpdateCalendarEventDto) {
    this.authorize(ctx); assertUuid(id);
    await validateInput(UpdateCalendarEventDto, input);
    const content = this.content(input); this.approve(input);
    const before = await this.getOwned(ctx, id); const previous = this.payload(before);
    if (previous.revision !== input.expectedRevision) throw new ConflictException('CALENDAR_REVISION_CONFLICT');
    const payload: CalendarPayload = { ...previous, ...content, revision: previous.revision + 1 };
    const data = { title: content.title, payload: payload as Prisma.InputJsonValue, searchText: searchText(content),
      observedAt: new Date(content.startAt), sourceSurface: input.surface, userApprovedAt: new Date(input.userApprovedAt),
      approvalEvidence: input.approvalEvidence.trim() };
    const result = await this.prisma.agmSharedArchiveRecord.updateMany({
      where: { ...this.owned(ctx), id, payload: { path: ['revision'], equals: input.expectedRevision } }, data,
    });
    if (result.count !== 1) throw new ConflictException('CALENDAR_REVISION_CONFLICT');
    // This receipt describes the revision committed by this operation, even if another writer subsequently advances it.
    return this.receipt(ctx, { ...before, ...data, payload: payload as Prisma.JsonObject, updatedAt: new Date() }, 'UPDATED', false);
  }

  async remove(ctx: RequestContext, id: string, input: DeleteCalendarEventDto) {
    this.authorize(ctx); assertUuid(id);
    await validateInput(DeleteCalendarEventDto, input);
    const row = await this.getOwned(ctx, id);
    if (this.payload(row).revision !== input.expectedRevision) throw new ConflictException('CALENDAR_REVISION_CONFLICT');
    const result = await this.prisma.agmSharedArchiveRecord.updateMany({
      where: { ...this.owned(ctx), id, payload: { path: ['revision'], equals: input.expectedRevision } },
      data: { deletedAt: new Date(), payload: Prisma.JsonNull, title: '[deleted]', searchText: '', observedAt: new Date(0), approvalEvidence: 'EXPLICIT_CALENDAR_DELETE' },
    });
    if (result.count !== 1) throw new ConflictException('CALENDAR_REVISION_CONFLICT');
    return { id, status: 'DELETED', deleted: true, librarian: CALENDAR_LIBRARIAN, notificationScheduled: false, externalEffectPerformed: false };
  }

  private async receipt(ctx: RequestContext, row: AgmSharedArchiveRecord, status: string, replayed: boolean) {
    const event = this.project(row);
    const overlapping = await this.prisma.agmSharedArchiveRecord.findMany({
      where: { ...this.owned(ctx), id: { not: row.id }, observedAt: { lt: new Date(event.endAt) }, payload: { path: ['endAt'], gt: event.startAt } },
      orderBy: [{ observedAt: 'asc' }, { id: 'asc' }], take: 21,
    });
    return { status, event, replayed, overlaps: overlapping.slice(0, 20).map(item => this.project(item)), overlapsTruncated: overlapping.length > 20,
      librarian: CALENDAR_LIBRARIAN, notificationScheduled: false, externalEffectPerformed: false };
  }

  private content(input: CreateCalendarEventDto | UpdateCalendarEventDto): EventContent {
    const startAt = canonicalInstant(input.startAt); const endAt = canonicalInstant(input.endAt); assertRange(startAt, endAt);
    const title = input.title.trim(); const description = input.description?.trim() ?? ''; const timeZone = input.timeZone.trim();
    if (!title || !timeZone) throw new BadRequestException('CALENDAR_FIELDS_REQUIRED');
    try { new Intl.DateTimeFormat('en', { timeZone }).format(new Date(startAt)); }
    catch { throw new BadRequestException('CALENDAR_TIME_ZONE_INVALID'); }
    const result = { title, description, startAt, endAt, timeZone };
    // Preserve the existing archive's sensitive-content prohibition.
    if (/data:image\/|authorization|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|password|cookie/i.test(JSON.stringify(result))) {
      throw new BadRequestException('ARCHIVE_PROHIBITED_SENSITIVE_PAYLOAD');
    }
    return result;
  }

  private approve(input: CreateCalendarEventDto | UpdateCalendarEventDto) {
    canonicalInstant(input.userApprovedAt);
    try { assertSharedArchiveWritePolicy({ category: 'USER_CREATED', syncPolicy: 'SYNC_ALLOWED', persistence: 'USER_APPROVED_PERSISTENT',
      userApprovedAt: input.userApprovedAt, approvalEvidence: input.approvalEvidence }); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'ARCHIVE_POLICY_REJECTED'); }
  }

  private owned(ctx: RequestContext) {
    return { companyId: ctx.companyId, ownerUserId: ctx.userId, namespace: PERSONAL_CALENDAR_NAMESPACE,
      category: 'USER_CREATED', deletedAt: null, revokedAt: null };
  }

  private async getOwned(ctx: RequestContext, id: string) {
    const row = await this.prisma.agmSharedArchiveRecord.findFirst({ where: { ...this.owned(ctx), id } });
    if (!row) throw new NotFoundException('CALENDAR_EVENT_NOT_FOUND');
    this.payload(row); return row;
  }

  private payload(row: AgmSharedArchiveRecord): CalendarPayload {
    const value = row.payload as unknown as CalendarPayload | null;
    if (!value || value.contract !== CONTRACT || !Number.isInteger(value.revision) || value.revision < 1
      || !['title', 'description', 'startAt', 'endAt', 'timeZone', 'createFingerprint'].every(key => typeof (value as unknown as Record<string, unknown>)[key] === 'string')) {
      throw new ConflictException('CALENDAR_RECORD_INVALID');
    }
    return value;
  }

  private project(row: AgmSharedArchiveRecord) {
    const value = this.payload(row);
    return { id: row.id, title: value.title, description: value.description, startAt: value.startAt, endAt: value.endAt,
      timeZone: value.timeZone, revision: value.revision, contractVersion: CONTRACT, persistence: 'USER_APPROVED_PERSISTENT',
      notificationScheduled: false, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
  }

  private authorize(ctx: RequestContext) {
    if (!ctx.companyId?.trim() || !ctx.userId?.trim() || !ctx.roles?.includes('PREMIUM_ACCESS')) throw new ForbiddenException('PREMIUM_ACCESS_REQUIRED');
  }
}

async function validateInput<T extends object>(ctor: new () => T, input: T) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || (await validate(Object.assign(new ctor(), input), { whitelist: true, forbidNonWhitelisted: true })).length) {
    throw new BadRequestException('CALENDAR_INPUT_INVALID');
  }
}

function canonicalInstant(value: string) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw new BadRequestException('CALENDAR_OFFSET_REQUIRED');
  const [, year, month, day, hour, minute, second, , offset] = match;
  const days = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  const offsetHours = offset === 'Z' ? 0 : Number(offset.slice(1, 3)); const offsetMinutes = offset === 'Z' ? 0 : Number(offset.slice(4, 6));
  if (Number(year) < 1000 || Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > days
    || Number(hour) > 23 || Number(minute) > 59 || Number(second ?? 0) > 59 || offsetHours > 14 || offsetMinutes > 59
    || (offsetHours === 14 && offsetMinutes !== 0) || !Number.isFinite(Date.parse(value))) throw new BadRequestException('CALENDAR_DATE_INVALID');
  return new Date(value).toISOString();
}
function assertRange(from: string, to: string) {
  const duration = Date.parse(to) - Date.parse(from);
  if (duration <= 0 || duration > MAX_RANGE_MS) throw new BadRequestException('CALENDAR_RANGE_INVALID');
}
function assertUuid(value: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new BadRequestException('CALENDAR_ID_INVALID');
}
function hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
function searchText(value: EventContent) { return `${value.title}\n${value.description}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().slice(0, 12000); }
