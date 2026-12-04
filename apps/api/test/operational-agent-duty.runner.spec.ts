import {
  canonicalLinguisticResourceCounts,
  LINGUISTIC_RESOURCE_CONTRACT_DIGEST,
  OPERATIONAL_LINGUIST_V1_COMPONENTS,
} from '@agm/shared';
import { OperationalAgentDutyRunner } from '../src/authority-control-plane/operational-agent-duty.runner';
import type { PrismaService } from '../src/prisma/prisma.service';

describe('OperationalAgentDutyRunner linguistic recovery', () => {
  it('maps routing duty to ROUTE and rejects unavailable or rate-limited route records', async () => {
    for (const status of ['UNAVAILABLE', 'RATE_LIMITED']) {
      const findMany = jest.fn(async () => [{
        id: 'route-snapshot-1',
        contractType: 'RouteResult',
        providerId: 'tomtom',
        validUntil: new Date('2026-12-04T00:00:00.000Z'),
        payloadHash: 'route-hash',
      }]);
      const telemetrySnapshot = jest.fn(async () => [{
        id: 'route-telemetry-1',
        category: 'ROUTE',
        status,
      }]);
      const runner = new OperationalAgentDutyRunner(
        { liveMobilitySnapshot: { findMany } } as unknown as PrismaService,
        {} as never,
        { getProviders: () => [{ instance: { constructor: { name: 'LiveAdapterService' }, telemetrySnapshot } }] } as never,
      );
      const result = await (runner as unknown as {
        adapterDuty(agentId: string, ctx: unknown, probeId: string): Promise<{ passed: boolean; checks: Record<string, unknown> }>;
      }).adapterDuty(
        'premium.adapters.routing',
        { companyId: '11111111-1111-1111-1111-111111111111' },
        'route-probe',
      );
      expect(result).toMatchObject({
        passed: false,
        checks: {
          category: 'ROUTE',
          telemetryRecords: 1,
          snapshotRecords: 1,
          unhealthyRecords: 1,
          workloadState: 'OUTPUT_AVAILABLE',
        },
      });
    }
  });

  it('reads active V1 typed state and its server receipt without consulting legacy lastDetail', async () => {
    const counts = canonicalLinguisticResourceCounts();
    const componentHeartbeatFind = jest.fn();
    const state = {
      baselineId: 'baseline-v1', componentId: 'premium-linguist-it', language: 'it', operationalState: 'ONLINE',
      authorityScope: 'premium.linguistic.it', mandateId: 'mandate-it', mandateVersion: 1,
      currentEvidenceId: 'evidence-v1', observedAt: new Date('2026-09-19T04:02:30.000Z'), authorityEpoch: 3, sequence: 7,
      contractVersion: 'agm.linguistic-resource-counts.v1', contractDigest: LINGUISTIC_RESOURCE_CONTRACT_DIGEST,
      catalogDigest: OPERATIONAL_LINGUIST_V1_COMPONENTS.it.catalogDigest,
      appCount: counts.app, operationalCount: counts.operational, carMoverCount: counts.carMover, premiumCount: counts.premium, totalCount: counts.total, errorCount: 0,
      currentEvidence: { publisher: { writerId: 'agm.operational-linguist.workflow-auditor', writerVersion: '1.0.0', buildRevision: 'a'.repeat(40) } },
    };
    const runner = new OperationalAgentDutyRunner({
      operationalLinguistBaseline: { findUnique: jest.fn(async () => ({ id: 'baseline-v1', status: 'ACTIVE' })) },
      operationalLinguistState: { findUnique: jest.fn(async () => state) },
      operationalLinguistReceipt: { findUnique: jest.fn(async () => ({ id: 'receipt-v1', outcome: 'ACCEPTED', reasonCode: 'CANONICAL_EVIDENCE_PERSISTED' })) },
      componentHeartbeat: { findUnique: componentHeartbeatFind },
    } as unknown as PrismaService, {} as never, {} as never);

    const result = await (runner as unknown as { linguisticDuty(agentId: string, companyId: string, now: Date): Promise<{ passed: boolean; evidenceReferences: string[]; checks: Record<string, unknown> }> }).linguisticDuty(
      'premium-linguist-it', '11111111-1111-1111-1111-111111111111', new Date('2026-09-19T04:03:00.000Z'),
    );

    expect(result).toMatchObject({ passed: true, checks: { persistence: 'OPERATIONAL_LINGUIST_V1', receiptAccepted: true, authorityEpoch: 3, sequence: 7 } });
    expect(result.evidenceReferences).toEqual(['OperationalLinguistEvidence:evidence-v1', 'OperationalLinguistReceipt:receipt-v1']);
    expect(componentHeartbeatFind).not.toHaveBeenCalled();
  });

  it('rejects an inactive V1 baseline without consulting the legacy heartbeat store', async () => {
    const legacyFind = jest.fn();
    const runner = new OperationalAgentDutyRunner({ componentHeartbeat: { findUnique: legacyFind }, operationalLinguistBaseline: { findUnique: jest.fn(async () => null) } } as unknown as PrismaService, {} as never, {} as never);

    const result = await (runner as unknown as { linguisticDuty(agentId: string, companyId: string, now: Date): Promise<{ passed: boolean; checks: Record<string, unknown> }> }).linguisticDuty(
      'premium-linguist-it',
      '11111111-1111-1111-1111-111111111111',
      new Date('2026-09-19T04:03:00.000Z'),
    );

    expect(result).toMatchObject({ passed: false, reason: 'LINGUISTIC_V1_BASELINE_NOT_ACTIVE', checks: { persistence: 'OPERATIONAL_LINGUIST_V1', baselineStatus: 'MISSING', legacyHeartbeatFallback: 'FENCED' } });
    expect(legacyFind).not.toHaveBeenCalled();
  });
});
