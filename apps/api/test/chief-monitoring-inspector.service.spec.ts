import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../src/prisma/prisma.service';
import {
  CHIEF_MONITORING_INSPECTOR_ID,
  ChiefMonitoringInspectorService,
} from '../src/chief-monitoring-inspector/chief-monitoring-inspector.service';

describe('ChiefMonitoringInspectorService', () => {
  it('records a real canary, CHECK_STARTED, CHECK_COMPLETED, and heartbeat in one batch transaction', async () => {
    const create = jest.fn(async (_input: { data: Record<string, unknown> }) => undefined);
    const upsert = jest.fn(async (_input: { create: Record<string, unknown> }) => undefined);
    const queryRaw = jest.fn(async () => [{ '?column?': 1 }]);
    const prisma = {
      $queryRaw: queryRaw,
      $transaction: jest.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
      agentRuntimeEvent: { create },
      componentHeartbeat: { upsert },
    } as unknown as PrismaService;
    const service = new ChiefMonitoringInspectorService(prisma, new ConfigService());

    const result = await service.runCompanyCycle('11111111-1111-1111-1111-111111111111');

    expect(result.status).toBe('HEALTHY');
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].data).toMatchObject({
      agentId: CHIEF_MONITORING_INSPECTOR_ID,
      lifecycle: 'STARTED',
      sequence: 1,
      evidenceRef: 'chief-inspection-initiated',
    });
    expect(create.mock.calls[1][0].data).toMatchObject({
      agentId: CHIEF_MONITORING_INSPECTOR_ID,
      lifecycle: 'COMPLETED',
      sequence: 2,
      evidenceRef: 'chief-inspection-result-HEALTHY',
    });
    expect(upsert.mock.calls[0][0].create).toMatchObject({
      componentId: CHIEF_MONITORING_INSPECTOR_ID,
      reportedStatus: 'ONLINE',
    });
  });

  it('records CHECK_BLOCKED as degraded, never healthy, when the real canary fails', async () => {
    const create = jest.fn(async (_input: { data: Record<string, unknown> }) => undefined);
    const upsert = jest.fn(async (_input: { create: Record<string, unknown> }) => undefined);
    const transaction = jest.fn(async (operations: Promise<unknown>[]) => Promise.all(operations));
    const prisma = {
      $queryRaw: jest.fn(async () => { throw new Error('database unavailable'); }),
      $transaction: transaction,
      agentRuntimeEvent: { create },
      componentHeartbeat: { upsert },
    } as unknown as PrismaService;
    const service = new ChiefMonitoringInspectorService(prisma, new ConfigService());

    await expect(service.runCompanyCycle('11111111-1111-1111-1111-111111111111')).rejects.toThrow('database unavailable');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data).toMatchObject({ lifecycle: 'BLOCKED', evidenceRef: 'chief-inspection-blocked' });
    expect(upsert.mock.calls[0][0].create).toMatchObject({ reportedStatus: 'DEGRADED', lastFailureReason: 'CHIEF_CHECK_BLOCKED' });
    expect(create.mock.calls.some(([input]) => input.data.lifecycle === 'COMPLETED')).toBe(false);
    expect(upsert.mock.calls.some(([input]) => input.create.reportedStatus === 'ONLINE')).toBe(false);
  });
});
