import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { validate } from 'class-validator';
import type { RequestContext } from '../common/request-context';
import { SharedArchiveService } from '../shared-archive/shared-archive.service';
import { SavePersonalPlanDto } from './dto/personal-plan.dto';
import { PREMIUM_ASSISTANT_CONTRACT } from './premium-assistant.contract';

const CONTRACT = 'agma.personal-plan.v1';
const NAMESPACE = 'agma.personal-plan';
type Boundary = { moduleId: string; tripId?: string; operationalCaseId?: string; situationId?: string };
const boundaryKeys = ['moduleId', 'tripId', 'operationalCaseId', 'situationId'] as const;

@Injectable()
export class PersonalPlanService {
  constructor(private readonly archive: SharedArchiveService) {}

  async save(ctx: RequestContext, input: SavePersonalPlanDto) {
    this.authorize(ctx);
    await assertInput(input);
    // A revision is a new immutable proposal; concurrent branches cannot overwrite each other.
    if (input.previousPlanId) await this.resume(ctx, input.previousPlanId, input);
    const recordId = input.saveRequestId ? requestRecordId(ctx, input.saveRequestId) : undefined;
    const fingerprint = saveFingerprint(input);
    let record: { id: string };
    try {
      record = await this.archive.create(ctx, {
      ...(recordId ? { recordId } : {}),
      category: 'USER_CREATED', namespace: NAMESPACE, title: input.title,
      payload: {
        contract: CONTRACT, state: 'PROPOSED', goal: input.goal, steps: [...input.steps],
        boundary: boundaryValue(input), previousPlanId: input.previousPlanId ?? null,
        ...(recordId ? { saveFingerprint: fingerprint } : {}),
      },
      searchText: `${input.goal}\n${input.steps.join('\n')}`.slice(0, 8_000),
      syncPolicy: 'SYNC_ALLOWED', persistence: 'USER_APPROVED_PERSISTENT',
      sourceSurface: input.surface, userApprovedAt: input.userApprovedAt,
      approvalEvidence: input.approvalEvidence,
      });
    } catch (error) {
      // The existing primary key arbitrates concurrent retries across workers/restarts.
      // Never upsert: deleted/revoked records must remain inaccessible.
      if (!recordId || (error as { code?: string })?.code !== 'P2002') throw error;
      const existing = await this.archive.get(ctx, recordId);
      if (existing.namespace !== NAMESPACE || (existing.payload as Record<string, unknown>)?.saveFingerprint !== fingerprint) {
        throw new ConflictException('PERSONAL_PLAN_SAVE_REQUEST_CONFLICT');
      }
      record = existing;
    }
    return this.get(ctx, record.id);
  }

  async get(ctx: RequestContext, id: string) {
    this.authorize(ctx);
    const record = await this.archive.get(ctx, id);
    return this.project(record);
  }

  private async project(record: Awaited<ReturnType<SharedArchiveService['get']>>) {
    const payload = record.payload as Record<string, unknown> | null;
    if (record.namespace !== NAMESPACE || record.category !== 'USER_CREATED'
      || !payload || payload.contract !== CONTRACT || payload.state !== 'PROPOSED'
      || !payload.boundary || typeof payload.boundary !== 'object') throw new NotFoundException('PERSONAL_PLAN_NOT_FOUND');
    const boundary = payload.boundary as Boundary;
    const input = Object.assign(new SavePersonalPlanDto(), {
      title: record.title, goal: payload.goal, steps: payload.steps,
      ...boundaryValue(boundary), previousPlanId: payload.previousPlanId ?? undefined,
      surface: record.sourceSurface, userApprovedAt: record.createdAt,
      approvalEvidence: record.provenance.approvalEvidence,
    });
    try { await assertInput(input); } catch { throw new NotFoundException('PERSONAL_PLAN_INVALID'); }
    return {
      id: record.id, contractVersion: CONTRACT, title: input.title, goal: input.goal,
      steps: [...input.steps], boundary: boundaryValue(input), previousPlanId: input.previousPlanId ?? null,
      state: 'PROPOSED' as const, persistence: 'USER_APPROVED_PERSISTENT' as const,
      createdAt: record.createdAt, executionVerified: false as const, scheduled: false as const,
    };
  }

  async list(ctx: RequestContext) {
    this.authorize(ctx);
    const records = await this.archive.listNamespace(ctx, NAMESPACE);
    const plans = [];
    for (const record of records) {
      try { plans.push(await this.project(record)); }
      catch (error) { if (!(error instanceof NotFoundException)) throw error; }
    }
    return plans;
  }

  async resume(ctx: RequestContext, id: string, boundary: Boundary) {
    const plan = await this.get(ctx, id);
    if (boundaryKeys.some(key => (plan.boundary[key] ?? null) !== (boundary[key] ?? null))) {
      throw new NotFoundException('PERSONAL_PLAN_NOT_FOUND');
    }
    return plan;
  }

  async remove(ctx: RequestContext, id: string) {
    await this.get(ctx, id);
    await this.archive.delete(ctx, id);
    return { id, deleted: true, executionCancelled: false };
  }

  private authorize(ctx: RequestContext) {
    if (!ctx.companyId?.trim() || !ctx.userId?.trim() || !ctx.roles.includes(PREMIUM_ASSISTANT_CONTRACT.requiredRole)) {
      throw new ForbiddenException('PREMIUM_ACCESS_REQUIRED');
    }
  }
}

function requestRecordId(ctx: RequestContext, requestId: string) {
  const hash = createHash('sha256').update(JSON.stringify([NAMESPACE, ctx.companyId, ctx.userId, requestId.toLowerCase()])).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function saveFingerprint(input: SavePersonalPlanDto) {
  return createHash('sha256').update(JSON.stringify([
    input.title, input.goal, input.steps, boundaryValue(input), input.previousPlanId ?? null,
    input.surface, input.userApprovedAt, input.approvalEvidence,
  ])).digest('hex');
}

function boundaryValue(value: Boundary) {
  return { moduleId: value.moduleId, ...(value.tripId ? { tripId: value.tripId } : {}),
    ...(value.operationalCaseId ? { operationalCaseId: value.operationalCaseId } : {}),
    ...(value.situationId ? { situationId: value.situationId } : {}) };
}

async function assertInput(input: SavePersonalPlanDto) {
  const dto = Object.assign(new SavePersonalPlanDto(), input);
  if ((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length
    || [dto.title, dto.goal, dto.moduleId, dto.approvalEvidence, ...(dto.steps ?? [])].some(text => !text.trim())) {
    throw new BadRequestException('PERSONAL_PLAN_REVIEW_REQUIRED');
  }
}
