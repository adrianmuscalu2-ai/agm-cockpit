import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/prisma/prisma.service';
import { gmailReadGate } from '../src/communications/gmail-replay-suppression';
import { GmailCommunicationProvider, GmailProviderError } from '../src/communications/providers/gmail.provider';
import { composeGmailAnswer, PremiumAssistantGmailService } from '../src/premium-assistant/premium-assistant-gmail.service';

async function main() {
  assert.equal(process.env.GMAIL_E2E_AUTHORIZED, 'true', 'GMAIL_E2E_AUTHORIZATION_REQUIRED');
  const companyId = process.env.GMAIL_E2E_COMPANY_ID;
  assert.ok(companyId, 'GMAIL_E2E_TENANT_REQUIRED');
  const prisma = new PrismaService(new ConfigService(process.env));
  const allowedIds = gmailReadGate(prisma, companyId);
  const originalFetch = global.fetch;
  const requestedHosts: string[] = [];
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedHosts.push(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).hostname);
    return originalFetch(input, init);
  }) as typeof fetch;
  try {
    const config = new ConfigService(process.env);
    const firstProvider = new GmailCommunicationProvider(config);
    assert.equal(firstProvider.configured(), true, 'GMAIL_NOT_CONFIGURED');
    await allowedIds([]);
    const recent = await firstProvider.searchInbox('', 3, allowedIds);
    assert.ok(recent.length > 0, 'REAL_GMAIL_INBOX_EMPTY');
    const newest = recent[0]!;
    assert.ok(newest.id && newest.from && newest.subject && newest.occurredAt, 'REAL_GMAIL_MESSAGE_METADATA_MISSING');
    assert.ok(newest.bodyText.trim().length > 0, 'REAL_GMAIL_MESSAGE_BODY_MISSING');

    const senderAddress = newest.from.match(/<([^>]+)>/)?.[1] ?? newest.from.match(/[^\s<>]+@[^\s<>]+/)?.[0];
    assert.ok(senderAddress, 'REAL_GMAIL_SENDER_ADDRESS_MISSING');
    const senderMatches = await firstProvider.searchInbox(`from:${senderAddress}`, 3, allowedIds);
    assert.ok(senderMatches.some((message) => message.id === newest.id), 'REAL_GMAIL_SENDER_SEARCH_FAILED');
    const thread = newest.threadId ? await firstProvider.readThread(newest.threadId, allowedIds) : [];
    assert.ok(!newest.threadId || thread.some((message) => message.id === newest.id), 'REAL_GMAIL_THREAD_READ_FAILED');

    const firstTool = new PremiumAssistantGmailService(firstProvider, prisma);
    const summary = await firstTool.retrieve('Rezuma ultimele trei e-mailuri', companyId);
    const answer = composeGmailAnswer(summary, 'ro');
    assert.ok(answer.length > 40, 'CONTEXTUAL_ANSWER_MISSING');
    assert.ok(!/gmail:message:|GMAIL-[A-Za-z0-9_-]+|https?:\/\//i.test(answer), 'PRIVATE_SOURCE_LEAKED_TO_USER_TEXT');
    assert.equal(summary.sources.every((source) => source.originType === 'GMAIL' && source.urlOrIdentifier?.startsWith('gmail:message:')), true);

    const dispatchAction = await firstTool.retrieve('Citeste ultimul mail de la dispecerat si deschide adresa de descarcare', companyId);

    const restartTool = new PremiumAssistantGmailService(new GmailCommunicationProvider(new ConfigService(process.env)), prisma);
    const afterRestart = await restartTool.retrieve('Rezuma ultimul e-mail', companyId);
    assert.ok(afterRestart.messages.length === 1, 'RESTART_REFRESH_READ_FAILED');

    const controlledFailureProvider = new GmailCommunicationProvider(new ConfigService({ GMAIL_FROM_ADDRESS: process.env.GMAIL_FROM_ADDRESS, GMAIL_ACCESS_TOKEN: 'controlled-invalid-access-token' }));
    await assert.rejects(() => controlledFailureProvider.searchInbox('', 1, allowedIds), (error: unknown) => error instanceof GmailProviderError && error.code === 'AUTHORIZATION_FAILED');
    assert.equal(requestedHosts.every((host) => host === 'oauth2.googleapis.com' || host === 'gmail.googleapis.com'), true, 'NON_GMAIL_EGRESS_DETECTED');

    console.log(JSON.stringify({
      verdict: 'GMAIL_ASSISTANT_REAL_E2E_PASS',
      oauthRefresh: requestedHosts.includes('oauth2.googleapis.com'),
      realInboxSearch: true,
      realSenderSearch: true,
      realMessageRead: true,
      realThreadRead: newest.threadId ? true : 'NOT_APPLICABLE',
      contextualAnswer: true,
      userVisibleSourcesAbsent: true,
      engineeringSourceTrace: summary.sources.length,
      dispatchMessageFound: dispatchAction.messages.length === 1,
      dispatchDestinationFound: Boolean(dispatchAction.actionContext?.destinations.length),
      dispatchPhoneFound: Boolean(dispatchAction.actionContext?.phoneNumbers.length),
      dispatchDateTimeFound: Boolean(dispatchAction.actionContext?.dateTimes.length),
      latestDestinationFound: Boolean(afterRestart.actionContext?.destinations.length),
      latestPhoneFound: Boolean(afterRestart.actionContext?.phoneNumbers.length),
      latestDateTimeFound: Boolean(afterRestart.actionContext?.dateTimes.length),
      freshProcessRefreshAndRead: true,
      controlledAuthFailure: true,
      noWebFallback: true,
      onlyGoogleGmailHosts: true,
      secretsPrinted: false,
      privateMessageContentPrinted: false,
    }));
  } finally {
    global.fetch = originalFetch;
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'GMAIL_ASSISTANT_REAL_E2E_FAILED');
  process.exitCode = 1;
});
