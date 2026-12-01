import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

export const CHIEF_MONITORING_INSPECTOR_ID = 'chief-monitoring-inspector';
export const CHIEF_MONITORING_INSPECTOR_INTERVAL_MS = 60_000;

@Injectable()
export class ChiefMonitoringInspectorService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ChiefMonitoringInspectorService.name);
  private timer?: NodeJS.Timeout;
  private cycleInProgress = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap() {
    if (this.config.get<string>('AGM_CHIEF_MONITORING_INSPECTOR_ENABLED') === 'false') return;
    void this.runAllCompanies().catch((error) => this.logCycleFailure(error));
    this.timer = setInterval(
      () => void this.runAllCompanies().catch((error) => this.logCycleFailure(error)),
      CHIEF_MONITORING_INSPECTOR_INTERVAL_MS,
    );
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async runAllCompanies() {
    if (this.cycleInProgress) return [];
    this.cycleInProgress = true;
    try {
      const companies = await this.prisma.company.findMany({ where: { isActive: true }, select: { id: true } });
      return await Promise.all(companies.map(({ id }) => this.runCompanyCycle(id)));
    } finally {
      this.cycleInProgress = false;
    }
  }

  async runCompanyCycle(companyId: string) {
    const startedAt = new Date();
    const executionId = `chief-${startedAt.getTime()}-${randomUUID().slice(0, 8)}`;
    const mandateId = `chief-${executionId}`;
    const dossierId = `chief-dossier-${executionId}`;
    const startedEventId = randomUUID();
    const completedEventId = randomUUID();

    // This is a real dependency probe. A successful SELECT is required before
    // the executor may record itself as live; no status or timestamp is reset.
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      await this.recordBlockedCycle(companyId, executionId, mandateId, dossierId, error).catch((persistenceError) => {
        this.logCycleFailure(persistenceError);
      });
      throw error;
    }

    const completedAt = new Date();
    const detail = `CHECK_COMPLETED · DB_CANARY_OK · EventStore transaction committed · ${completedAt.getTime() - startedAt.getTime()}ms`;
    await this.prisma.$transaction([
      this.prisma.agentRuntimeEvent.create({
        data: {
          companyId,
          eventId: startedEventId,
          mandateId,
          agentId: CHIEF_MONITORING_INSPECTOR_ID,
          dossierId,
          lifecycle: 'STARTED',
          sequence: 1,
          occurredAt: startedAt,
          evidenceRef: 'chief-inspection-initiated',
          detail: 'CHECK_STARTED · Chief Inspector runtime and canonical database probe started',
        },
      }),
      this.prisma.agentRuntimeEvent.create({
        data: {
          companyId,
          eventId: completedEventId,
          mandateId,
          agentId: CHIEF_MONITORING_INSPECTOR_ID,
          dossierId,
          lifecycle: 'COMPLETED',
          sequence: 2,
          occurredAt: completedAt,
          evidenceRef: 'chief-inspection-result-HEALTHY',
          outputRef: `agent-runtime-events:${completedEventId}`,
          detail,
        },
      }),
      this.prisma.componentHeartbeat.upsert({
        where: { companyId_componentId: { companyId, componentId: CHIEF_MONITORING_INSPECTOR_ID } },
        create: {
          companyId,
          componentId: CHIEF_MONITORING_INSPECTOR_ID,
          reportedStatus: 'ONLINE',
          lastSeenAt: completedAt,
          lastSuccessAt: completedAt,
          lastDetail: `${detail} · mandate=${mandateId}`,
        },
        update: {
          reportedStatus: 'ONLINE',
          lastSeenAt: completedAt,
          lastSuccessAt: completedAt,
          lastDetail: `${detail} · mandate=${mandateId}`,
        },
      }),
    ]);

    return { companyId, mandateId, startedAt, completedAt, status: 'HEALTHY' as const };
  }

  private async recordBlockedCycle(companyId: string, executionId: string, mandateId: string, dossierId: string, error: unknown) {
    const blockedAt = new Date();
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, 220);
    await this.prisma.$transaction([
      this.prisma.agentRuntimeEvent.create({
        data: {
          companyId,
          eventId: randomUUID(),
          mandateId,
          agentId: CHIEF_MONITORING_INSPECTOR_ID,
          dossierId,
          lifecycle: 'BLOCKED',
          sequence: 1,
          occurredAt: blockedAt,
          evidenceRef: 'chief-inspection-blocked',
          detail: `CHECK_BLOCKED · ${reason}`,
        },
      }),
      this.prisma.componentHeartbeat.upsert({
        where: { companyId_componentId: { companyId, componentId: CHIEF_MONITORING_INSPECTOR_ID } },
        create: {
          companyId,
          componentId: CHIEF_MONITORING_INSPECTOR_ID,
          reportedStatus: 'DEGRADED',
          lastSeenAt: blockedAt,
          lastFailureAt: blockedAt,
          lastFailureReason: 'CHIEF_CHECK_BLOCKED',
          lastDetail: `execution=${executionId} · ${reason}`.slice(0, 500),
        },
        update: {
          reportedStatus: 'DEGRADED',
          lastSeenAt: blockedAt,
          lastFailureAt: blockedAt,
          lastFailureReason: 'CHIEF_CHECK_BLOCKED',
          lastDetail: `execution=${executionId} · ${reason}`.slice(0, 500),
        },
      }),
    ]);
  }

  private logCycleFailure(error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    this.logger.error(`CHECK_BLOCKED · Chief Inspector cycle could not persist evidence: ${detail}`);
  }
}
