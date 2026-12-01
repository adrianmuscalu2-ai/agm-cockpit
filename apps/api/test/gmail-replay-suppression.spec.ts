import { ConfigService } from '@nestjs/config';
import { CommunicationProviderRegistry } from '../src/communications/communication-provider.port';
import { CommunicationService } from '../src/communications/communication.service';
import { CommunicationWebhookController } from '../src/communications/communication-webhook.controller';
import { GmailCommunicationProvider } from '../src/communications/providers/gmail.provider';
import { PremiumAssistantGmailService } from '../src/premium-assistant/premium-assistant-gmail.service';
import type { InboundCommunication } from '../src/communications/communication.contract';
import type { PrismaService } from '../src/prisma/prisma.service';

const company = '39ff9e32-1ea2-41f9-89ee-ecc47e2a2002';
const other = '7a7dc9cb-8fc1-42e2-a84d-07c24e16742c';
const mailbox = 'owner@example.invalid';
const input: InboundCommunication = {
  contractVersion: 'communication-message.v1', provider: 'gmail', channel: 'email',
  providerMessageId: 'suppressed-id', providerEventId: 'new-provider-event',
  from: 'sender@example.invalid', to: mailbox, bodyText: 'synthetic protected body',
  occurredAt: '2026-11-25T00:00:00.000Z',
};

function fixture() {
  const messages = { findFirst: jest.fn(), create: jest.fn(async ({ data }) => ({ id: 'ordinary', ...data })) };
  const conversations = { findFirst: jest.fn(), create: jest.fn(async () => ({ id: 'conversation' })), update: jest.fn() };
  const replies: unknown[][] = [];
  const tx = {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn((query: TemplateStringsArray, ...args: unknown[]) => {
      const registered = query.join(' ').includes('ANY(');
      if (!registered) return Promise.resolve(replies.shift() ?? []);
      return Promise.resolve((replies.shift() ?? []).map(() => ({ digest: (args[1] as string[])[0] })));
    }),
    communicationMessage: messages, communicationConversation: conversations,
  };
  const prisma = { $transaction: async (action: (db: typeof tx) => unknown) => action(tx) } as unknown as PrismaService;
  return { prisma, tx, replies, messages, conversations };
}

const originalEnv = process.env;
beforeEach(() => {
  process.env = {
    ...originalEnv, GMAIL_USER_EMAIL: mailbox, COMMUNICATION_TENANT_MAP_JSON: JSON.stringify({ [`gmail:${mailbox}`]: company }),
    DSAR_SUPPRESSION_LEDGER_KEY: Buffer.alloc(32, 3).toString('base64'),
  };
});
afterEach(() => { process.env = originalEnv; });

describe('Gmail replay protection across active entry points', () => {
  test('intake takes the synchronized lock and acknowledges a suppressed message without writes', async () => {
    const { prisma, tx, replies, messages, conversations } = fixture();
    replies.push([], [], [{}]);
    const service = new CommunicationService(prisma, new CommunicationProviderRegistry([]));
    await expect(service.ingest(input, company)).resolves.toEqual({ status: 'suppressed', duplicate: true });
    expect(tx.$executeRaw.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([expect.stringContaining('ROW EXCLUSIVE')]));
    expect(messages.findFirst).not.toHaveBeenCalled();
    expect(conversations.create).not.toHaveBeenCalled();
    expect(messages.create).not.toHaveBeenCalled();
    await expect(service.ingest(input, other)).rejects.toThrow();
  });

  test('absence of a replay marker allows an ordinary message to be created', async () => {
    const { prisma, messages, conversations } = fixture();
    const service = new CommunicationService(prisma, new CommunicationProviderRegistry([]));
    await expect(service.ingest(input, company)).resolves.toMatchObject({ duplicate: false });
    expect(conversations.create).toHaveBeenCalledTimes(1);
    expect(messages.create).toHaveBeenCalledTimes(1);
  });

  test.each(['key mismatch', 'legacy coverage', 'unavailable schema'])('fails closed on %s before a conversation is written', async issue => {
    const { prisma, tx, replies, messages, conversations } = fixture();
    if (issue === 'key mismatch') replies.push([{ present: 1 }]);
    if (issue === 'legacy coverage') replies.push([], [{ present: 1 }]);
    if (issue === 'unavailable schema') tx.$queryRaw.mockRejectedValueOnce(new Error('synthetic SQL failure'));
    const service = new CommunicationService(prisma, new CommunicationProviderRegistry([]));
    await expect(service.ingest(input, company)).rejects.toMatchObject({ response: { code: 'GMAIL_REPLAY_GUARD_UNAVAILABLE' } });
    expect(messages.create).not.toHaveBeenCalled();
    expect(conversations.create).not.toHaveBeenCalled();
  });

  test('Premium drops a message marked while the provider was returning its body', async () => {
    const { prisma, replies } = fixture();
    replies.push([], [], [], [], [{}]);
    const gmail = { searchInbox: jest.fn(async () => [{ id: input.providerMessageId, bodyText: input.bodyText }]) };
    const tool = new PremiumAssistantGmailService(gmail as unknown as GmailCommunicationProvider, prisma);
    const result = await tool.retrieve('List the latest Gmail messages', company);
    expect(gmail.searchInbox).toHaveBeenCalledTimes(1);
    expect(result.messages).toEqual([]);
    expect(result.sources).toEqual([]);
    expect(result.actionContext).toBeNull();
  });

  test('Premium never calls Google for a tenant outside the mapped mailbox', async () => {
    const { prisma } = fixture();
    const gmail = { searchInbox: jest.fn() };
    const tool = new PremiumAssistantGmailService(gmail as unknown as GmailCommunicationProvider, prisma);
    await expect(tool.retrieve('List the latest Gmail messages', other)).rejects.toThrow('GMAIL_REPLAY_GUARD_UNAVAILABLE');
    expect(gmail.searchInbox).not.toHaveBeenCalled();
  });

  test('Gmail transport avoids fetching marked message bodies in history, sync, search and thread', async () => {
    const gmail = new GmailCommunicationProvider(new ConfigService({ GMAIL_FROM_ADDRESS: mailbox, GMAIL_ACCESS_TOKEN: 'fixture' }));
    const body = (id: string) => ({
      id, payload: { mimeType: 'text/plain', body: { data: Buffer.from('synthetic allowed').toString('base64url') } },
    });
    const ids = [{ id: 'suppressed-id' }, { id: 'ordinary-id' }];
    const fetch = jest.spyOn(gmail as never, 'gmail' as never).mockImplementation((async (route: string) => {
      if (route.startsWith('/history')) return Response.json({ history: [{ messagesAdded: ids.map(message => ({ message })) }] });
      if (route.startsWith('/threads')) return Response.json({ messages: ids });
      if (route.startsWith('/messages?')) return Response.json({ messages: ids });
      return Response.json(body('ordinary-id'));
    }) as never);
    const allow = async (values: readonly string[]) => values.filter(id => id !== 'suppressed-id');
    await expect(gmail.readHistory('history', 'event', allow)).resolves.toHaveLength(1);
    await expect(gmail.readRecent(10, allow)).resolves.toHaveLength(1);
    await expect(gmail.searchInbox('', 10, allow)).resolves.toHaveLength(1);
    await expect(gmail.readThread('thread', allow)).resolves.toHaveLength(1);
    await expect(gmail.readWebhookMessage('suppressed-id', 'event', allow)).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/messages/suppressed-id'));
  });

  test('an in-flight outbound completion cannot restore cleared message or conversation identifiers', async () => {
    const message = {
      id: 'fixture-outbound', companyId: company, conversationId: 'fixture-thread',
      channel: 'email', provider: 'gmail', direction: 'outbound', status: 'failed',
      retryCount: 0, createdByUserId: 'fixture-user', bodyText: 'synthetic',
    };
    let stillAssociated = true;
    const update = jest.fn(async ({ where }: { where: { createdByUserId?: { not: null } } }) => {
      if (!stillAssociated && where.createdByUserId?.not === null) throw new Error('Synthetic lost association');
      return message;
    });
    const conversationUpdate = jest.fn();
    const tx = { communicationMessage: { update }, communicationConversation: { update: conversationUpdate } };
    const prisma = {
      ...tx, communicationMessage: { findFirst: jest.fn().mockResolvedValue(message), update },
      $transaction: async (action: (db: typeof tx) => unknown) => action(tx),
    } as unknown as PrismaService;
    const gmail = {
      channel: 'email' as const, provider: 'gmail', configured: () => true,
      send: jest.fn(async () => {
        stillAssociated = false;
        return { providerMessageId: 'reply-id', externalThreadId: 'remote-thread', status: 'sent' as const };
      }),
    };
    const service = new CommunicationService(prisma, new CommunicationProviderRegistry([gmail]));
    await expect(service.retry(message.id, { companyId: company } as never)).rejects.toThrow('Synthetic lost association');
    expect(conversationUpdate).not.toHaveBeenCalled();
    expect(update.mock.calls.every(([params]) => params.where.createdByUserId?.not === null)).toBe(true);
  });

  test('signed bridge ingests canonical provider content and ignores the signed body payload', async () => {
    const { createHmac } = await import('node:crypto');
    const secret = 'fixture-secret';
    const body = { ...input, bodyText: 'untrusted bridge payload' };
    const rawBody = Buffer.from(JSON.stringify(body));
    const signature = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
    const canonical = { ...input, bodyText: 'canonical synthetic Gmail payload' };
    const service = { gmailReadGate: jest.fn(() => async (ids: string[]) => ids), ingest: jest.fn() };
    const gmail = { readWebhookMessage: jest.fn().mockResolvedValue(canonical) };
    const controller = new CommunicationWebhookController(service as unknown as CommunicationService,
      new ConfigService({ EMAIL_INBOUND_WEBHOOK_SECRET: secret, COMMUNICATION_SINGLE_TENANT_MODE: 'true', COMMUNICATION_COMPANY_ID: company }),
      gmail as unknown as GmailCommunicationProvider);
    await controller.email({ body, rawBody } as never, signature);
    expect(gmail.readWebhookMessage).toHaveBeenCalledWith(body.providerMessageId, body.providerEventId, expect.any(Function));
    expect(service.ingest).toHaveBeenCalledWith(canonical, company);
  });
});
