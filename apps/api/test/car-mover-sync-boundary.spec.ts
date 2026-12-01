import { CommunicationService } from '../src/communications/communication.service';
import { CommunicationProviderRegistry } from '../src/communications/communication-provider.port';
import type { InboundCommunication } from '../src/communications/communication.contract';
import type { AllowedGmailIds } from '../src/communications/gmail-replay-suppression';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { PilotOperationsService } from '../src/pilot-operations/pilot-operations.service';

// The service receives the synthetic transaction adapter below. Loading the
// generated database client is unnecessary for these isolated boundary tests.
jest.mock('../src/prisma/prisma.service', () => ({ PrismaService: class {} }));

const companyId = '39ff9e32-1ea2-41f9-89ee-ecc47e2a2002';
const mailbox = 'owner@example.invalid';
const context = { companyId, userId: 'synthetic-owner', roles: ['company_owner'], requestId: 'sync-test', correlationId: 'sync-test' };
const originalEnv = process.env;

beforeEach(() => {
  process.env = {
    ...originalEnv,
    GMAIL_USER_EMAIL: mailbox,
    COMMUNICATION_TENANT_MAP_JSON: JSON.stringify({ [`gmail:${mailbox}`]: companyId }),
    DSAR_SUPPRESSION_LEDGER_KEY: Buffer.alloc(32, 3).toString('base64'),
  };
});
afterEach(() => { process.env = originalEnv; });

function fixture() {
  const message: InboundCommunication = {
    contractVersion: 'communication-message.v1', channel: 'email', provider: 'gmail',
    providerMessageId: 'synthetic-recent', providerEventId: 'synthetic-sync-event',
    from: 'transport@example.invalid', to: mailbox, subject: 'Transport offer',
    bodyText: 'Synthetic transport offer', occurredAt: new Date().toISOString(),
  };
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    $queryRaw: jest.fn().mockResolvedValue([]),
    communicationMessage: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'created-message', ...data })),
    },
    communicationConversation: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'conversation' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = { $transaction: jest.fn(async (work: (db: typeof tx) => unknown) => work(tx)) };
  const provider = {
    channel: 'email' as const, provider: 'gmail', configured: () => true,
    send: jest.fn(),
    readRecent: jest.fn(async (_limit?: number, allowedIds?: AllowedGmailIds) => {
      if (!allowedIds) throw new Error('MISSING_REAL_REPLAY_GATE');
      const ids = await allowedIds([message.providerMessageId]);
      return ids.includes(message.providerMessageId) ? [message] : [];
    }),
  };
  const pilot = {
    eligibility: jest.fn().mockResolvedValue({ allowed: true, activation: { dailyRequestLimit: 5 }, used: 0 }),
    recordGmailSync: jest.fn().mockResolvedValue({}), record: jest.fn().mockResolvedValue({}),
  };
  const service = new CommunicationService(prisma as unknown as PrismaService,
    new CommunicationProviderRegistry([provider]), pilot as unknown as PilotOperationsService);
  return { service, provider, pilot, prisma, tx };
}

describe('Car Mover shared Gmail synchronization boundaries', () => {
  it('imports an eligible message through the actual replay gate with reserved request budget', async () => {
    const { service, provider, pilot, tx } = fixture();
    await expect(service.syncRecent('email', context)).resolves.toMatchObject({ scanned: 1, ingested: 1, duplicates: 0 });
    expect(provider.readRecent).toHaveBeenCalledWith(3, expect.any(Function));
    expect(tx.communicationMessage.create).toHaveBeenCalledTimes(1);
    expect(tx.communicationMessage.create.mock.calls[0][0].data.companyId).toBe(companyId);
    expect(pilot.recordGmailSync).toHaveBeenCalledWith(context, expect.objectContaining({ processed: 1, duplicates: 0 }));
  });

  it('rejects pilot denial before fetching or touching message storage', async () => {
    const { service, provider, pilot, prisma, tx } = fixture();
    pilot.eligibility.mockResolvedValueOnce({ allowed: false, reason: 'PILOT_WINDOW_CLOSED' });
    await expect(service.syncRecent('email', context)).rejects.toMatchObject({ response: { code: 'PILOT_WINDOW_CLOSED' } });
    expect(provider.readRecent).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.communicationMessage.create).not.toHaveBeenCalled();
  });

  it('fails closed before provider fetching when replay coverage cannot be verified', async () => {
    const { service, provider, pilot, tx } = fixture();
    tx.$queryRaw.mockRejectedValueOnce(new Error('synthetic missing suppression table'));
    await expect(service.syncRecent('email', context)).rejects.toThrow('GMAIL_REPLAY_GUARD_UNAVAILABLE');
    expect(provider.readRecent).not.toHaveBeenCalled();
    expect(tx.communicationMessage.create).not.toHaveBeenCalled();
    expect(tx.communicationConversation.create).not.toHaveBeenCalled();
    expect(pilot.recordGmailSync).toHaveBeenCalledWith(context, expect.objectContaining({ errorCode: 'GMAIL_REPLAY_GUARD_UNAVAILABLE' }));
  });
});
