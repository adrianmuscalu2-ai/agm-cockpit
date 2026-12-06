import { Prisma, type PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  assertGmailReplayCoverage, assertGmailReplayKey, assertNoSuppressedGmailPayload,
  importGmailReplaySnapshot, parseGmailReplaySnapshot, protectGmailMessage,
} from '../communications/gmail-replay-suppression';
import {
  effectiveActions,
  ledgerKey,
  readVerifiedLedger,
  subjectPseudonym,
  type SuppressionAction,
  type SuppressionLedgerRecord,
} from './suppression-ledger';

type RestoreUser = { id: string; companyId: string; email: string; legalRetentionReason: string | null; retentionUntil: Date | null };
type RestoreResult = { eventId: string; action: SuppressionAction; status: 'SUBJECT_ABSENT' | 'APPLIED' };
type IndexedReference = { sourceTable: string; sourceColumn: string; matchKind: string; records: number };

export async function applyRestoreSuppressions(prisma: PrismaClient, env: Record<string, string | undefined>) {
  const path = env.DSAR_SUPPRESSION_LEDGER_PATH;
  if (!path) throw new Error('SUPPRESSION_LEDGER_PATH_MISSING');
  const key = ledgerKey(env.DSAR_SUPPRESSION_LEDGER_KEY);
  const records = await readVerifiedLedger(path, key);
  if (records.some((record) => record.action === 'COMPACTION_CHECKPOINT'))
    throw new Error('RESTORE_SUPPRESSION_LEDGER_COVERAGE_UNVERIFIED');
  const authorization = (record: SuppressionLedgerRecord) =>
    JSON.stringify([record.subjectPseudonym, record.action, record.applicationEvidence]);
  const applied = records.filter((record) => record.status === 'APPLIED');
  const appliedAuthorizations = new Set(applied.map(authorization));
  if (records.some((record) => !appliedAuthorizations.has(authorization(record))))
    throw new Error('RESTORE_SUPPRESSION_ACTION_NOT_APPLIED');
  assertArchiveRestoreCoverage();
  const actions = effectiveActions(applied);
  const snapshotPath = env.GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH;
  if (!snapshotPath) throw new Error('GMAIL_REPLAY_SNAPSHOT_REQUIRED');
  const snapshot = parseGmailReplaySnapshot(await readFile(snapshotPath, 'utf8'), key);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "CommunicationMessage", "User", "AuthSession", "UserRole", "CommunicationConversation", "EvidenceMetadata", "SubjectDataIndex", "AgmSharedArchiveRecord" IN SHARE ROW EXCLUSIVE MODE`;
    await assertGmailReplayKey(tx, key);
    await importGmailReplaySnapshot(tx, key, snapshot);
    const proof = await replayAndVerify(tx, actions, key, records, env.DSAR_SUPPRESSION_FAIL_AFTER);
    await assertGmailReplayCoverage(tx);
    await assertNoSuppressedGmailPayload(tx, key);
    return proof;
  }, { isolationLevel: 'Serializable', timeout: 60_000 });
}

function assertArchiveRestoreCoverage(): void {
  // Neither the account ledger nor the Gmail snapshot covers individual archive deletions.
  throw new Error('RESTORE_ARCHIVE_TOMBSTONE_COVERAGE_UNVERIFIED');
}

const isErasure = (action: SuppressionAction) => action === 'DELETE' || action === 'ANONYMIZE';
const gmailEmail = { provider: 'gmail', channel: 'email' } as const;

async function replayAndVerify(
  tx: Prisma.TransactionClient, actions: SuppressionLedgerRecord[], key: Buffer,
  records: SuppressionLedgerRecord[], failAfter?: string,
) {
  const users: RestoreUser[] = await tx.user.findMany({
    select: { id: true, companyId: true, email: true, legalRetentionReason: true, retentionUntil: true },
  });
  const bySubject = new Map(users.map((user) => [subjectPseudonym(user.companyId, user.id, key), user]));
  const results: RestoreResult[] = [];
  let verifiedMessages = 0;
  let verifiedConversations = 0;

  for (const action of actions) {
    const user = bySubject.get(action.subjectPseudonym);
    if (!user) {
      if (isErasure(action.action)) throw new Error('RESTORE_SUPPRESSION_SUBJECT_SCOPE_UNVERIFIED');
      results.push({ eventId: action.eventId, action: action.action, status: 'SUBJECT_ABSENT' });
      continue;
    }
    const anonymous = gmailAnonymousAddress(action.subjectPseudonym);
    await tx.authSession.updateMany({ where: { userId: user.id, companyId: user.companyId, revokedAt: null }, data: { revokedAt: new Date(action.effectiveAt) } });
    if (isErasure(action.action)) {
        if (user.legalRetentionReason || (user.retentionUntil && user.retentionUntil > new Date()))
          throw new Error('RESTORE_SUPPRESSION_LEGAL_HOLD');
        const scope = await anonymizeSubjectGmail(tx, user, anonymous, key);
        await tx.authSession.deleteMany({ where: { userId: user.id, companyId: user.companyId } });
        await tx.userRole.deleteMany({ where: { userId: user.id, companyId: user.companyId } });
        await scrubSubjectArchive(tx, user, new Date(action.effectiveAt));
        await tx.communicationMessage.updateMany({ where: { createdByUserId: user.id, companyId: user.companyId }, data: { fromAddress: anonymous, toAddress: anonymous, subject: null, bodyText: '[deleted]', createdByUserId: null, metadata: { anonymized: true, restoreSuppression: true } } });
        await tx.evidenceMetadata.updateMany({ where: { uploadedByUserId: user.id, companyId: user.companyId }, data: { originalFileName: null, description: null, metadata: { anonymized: true, restoreSuppression: true } } });
        await tx.user.update({ where: { id: user.id }, data: { displayName: 'Deleted user', email: anonymous, phoneNumber: null, passwordHash: 'ACCOUNT_DELETED', status: 'Deleted', personalDataStatus: 'Anonymized', anonymizedAt: new Date(action.effectiveAt), lastLoginAt: null } });
        await verifyGmailScope(tx, user, anonymous, scope);
        verifiedMessages += scope.messageIds.length;
        verifiedConversations += scope.conversationIds.length;
    } else {
        await tx.user.update({ where: { id: user.id }, data: { status: 'Restricted', personalDataStatus: action.action === 'PARTIAL_LEGAL_RESTRICTION' ? 'DeletionRestricted' : 'ProcessingRestricted' } });
    }
    results.push({ eventId: action.eventId, action: action.action, status: 'APPLIED' });
    if (failAfter && results.length === Number(failAfter)) throw new Error('SYNTHETIC_PARTIAL_RESTORE_FAILURE');
  }

  const indexed = await verifyIndexedReferences(tx, users, actions, key);
  return {
    contract: 'agm-restore-suppression-proof.v3',
    runId: randomUUID(),
    ledgerSha256: createHash('sha256').update(JSON.stringify(records)).digest('hex'),
    records: records.length,
    effectiveActions: actions.length,
    results,
    indexed,
    gmail: { status: 'VERIFIED', replayProtection: 'VERIFIED', messages: verifiedMessages, conversations: verifiedConversations },
    completedAt: new Date().toISOString(),
    status: 'PASS',
  };
}

export function gmailAnonymousAddress(subject: string) {
  return `suppressed-${createHash('sha256').update(subject).digest('hex').slice(0, 24)}@deleted.invalid`;
}

export async function anonymizeSubjectGmail(
  tx: Prisma.TransactionClient, user: RestoreUser, anonymous: string, key: Buffer | undefined, mode: 'RESTORE' | 'ACCOUNT' = 'RESTORE',
) {
  const scope = await resolveGmailScope(tx, user, anonymous, mode);
  if (!scope.messageIds.length && !scope.conversationIds.length) return scope;
  if (!key) throw new Error('SUPPRESSION_LEDGER_KEY_MISSING');
  if (mode === 'ACCOUNT') await assertGmailReplayKey(tx, key);
  for (const row of scope.messages) await protectGmailMessage(tx, key, user.companyId, row);
  await tx.communicationMessage.updateMany({
    where: { ...gmailEmail, companyId: user.companyId, id: { in: scope.messageIds } },
    data: { fromAddress: anonymous, toAddress: anonymous, subject: null, bodyText: '[deleted]',
      createdByUserId: null, metadata: { anonymized: true, restoreSuppression: true },
      clientMessageId: null, providerMessageId: null, providerEventId: null, lastErrorCode: null },
  });
  await tx.communicationConversation.updateMany({
    where: { ...gmailEmail, companyId: user.companyId, id: { in: scope.conversationIds } },
    data: { participantKey: anonymous, displayLabel: null, externalThreadId: null, tripId: null },
  });
  return scope;
}

async function resolveGmailScope(tx: Prisma.TransactionClient, user: RestoreUser, anonymous: string, mode: 'RESTORE' | 'ACCOUNT') {
  const rows = await tx.communicationMessage.findMany({
    where: { ...gmailEmail, companyId: user.companyId },
    select: { id: true, conversationId: true, createdByUserId: true, fromAddress: true, toAddress: true,
      subject: true, bodyText: true, providerMessageId: true, providerEventId: true, clientMessageId: true, lastErrorCode: true, metadata: true },
  });
  const sanitized = (row: typeof rows[number]) =>
    row.bodyText === '[deleted]' && row.subject === null && row.fromAddress === row.toAddress &&
    /^suppressed-[0-9a-f]{24}@deleted\.invalid$/.test(row.fromAddress) &&
    row.providerMessageId === null && row.providerEventId === null && row.clientMessageId === null && row.lastErrorCode === null &&
    row.metadata !== null && typeof row.metadata === 'object' && !Array.isArray(row.metadata) &&
    Object.keys(row.metadata).length === 2 && row.metadata.anonymized === true && row.metadata.restoreSuppression === true;
  if (mode === 'RESTORE' && rows.some((row) => row.createdByUserId === null && !sanitized(row)))
    throw new Error('RESTORE_GMAIL_MESSAGE_ASSOCIATION_UNVERIFIED');
  const scoped = rows.filter((row) => row.createdByUserId === user.id || sanitized(row) && row.fromAddress === anonymous);
  const normalizedEmail = user.email.trim().toLowerCase();
  if (rows.some((row) => row.createdByUserId !== user.id && !sanitized(row) &&
      [row.fromAddress, row.toAddress].some((address) => address.trim().toLowerCase() === normalizedEmail)))
    throw new Error('RESTORE_GMAIL_MESSAGE_ASSOCIATION_UNVERIFIED');
  for (const row of scoped) {
    const metadata = row.metadata;
    if (metadata !== null && (typeof metadata !== 'object' || Array.isArray(metadata) ||
      ['legalHold', 'incidentHold'].some((field) => field in metadata && metadata[field] !== false)))
      throw new Error('RESTORE_GMAIL_MESSAGE_HOLD_UNRESOLVED');
  }
  const addresses = [user.email, anonymous];
  const directConversations = await tx.communicationConversation.findMany({
    where: { ...gmailEmail, companyId: user.companyId, OR: [
      { participantKey: { in: addresses, mode: 'insensitive' } },
      { displayLabel: { in: addresses, mode: 'insensitive' } },
    ] },
    select: { id: true },
  });
  const messageIds = scoped.map(({ id }) => id);
  const conversationIds = [...new Set([...scoped.map(({ conversationId }) => conversationId), ...directConversations.map(({ id }) => id)])];
  const indexed = await tx.subjectDataIndex.findMany({
    where: { subjectId: user.id, sourceTable: { in: ['CommunicationMessage', 'CommunicationConversation'] } },
    select: { companyId: true, sourceTable: true, recordId: true, locator: true },
  });
  for (const entry of indexed) {
    const inScope = (entry.sourceTable === 'CommunicationMessage' ? messageIds : conversationIds).includes(entry.recordId);
    if (!inScope && mode === 'ACCOUNT' && (entry.companyId === null || entry.companyId === user.companyId)) {
      const where = { id: entry.recordId, companyId: user.companyId, NOT: gmailEmail };
      const nonGmail = entry.sourceTable === 'CommunicationMessage'
        ? await tx.communicationMessage.findFirst({ where, select: { id: true } })
        : await tx.communicationConversation.findFirst({ where, select: { id: true } });
      if (nonGmail) continue;
    }
    const locator = entry.locator;
    const supportedLocator = locator === null ||
      typeof locator === 'object' && !Array.isArray(locator) &&
      Object.keys(locator).length === 1 && ['uuid', 'text', 'character varying', 'json', 'jsonb'].some((type) => locator.dataType === type);
    if (entry.companyId !== null && entry.companyId !== user.companyId ||
        !inScope ||
        !supportedLocator)
      throw new Error('RESTORE_COMMUNICATION_REFERENCE_UNVERIFIED');
  }
  if (await tx.communicationConversation.count({ where: { ...gmailEmail, companyId: user.companyId, id: { in: conversationIds } } }) !== conversationIds.length ||
      await tx.communicationMessage.count({ where: { conversationId: { in: conversationIds }, id: { notIn: messageIds } } }))
    throw new Error('RESTORE_GMAIL_CONVERSATION_SHARED_OR_UNVERIFIED');
  if (messageIds.length && await tx.carMoverPlatformOffer.count({ where: { companyId: user.companyId, sourceMessageId: { in: messageIds } } }))
    throw new Error('RESTORE_GMAIL_DERIVED_DATA_UNVERIFIED');
  return { messageIds, conversationIds, messages: scoped };
}

async function verifyGmailScope(tx: Prisma.TransactionClient, user: RestoreUser, anonymous: string,
  scope: { messageIds: string[]; conversationIds: string[] }) {
  const messages = await tx.communicationMessage.count({
    where: { ...gmailEmail, companyId: user.companyId, id: { in: scope.messageIds }, fromAddress: anonymous,
      toAddress: anonymous, subject: null, bodyText: '[deleted]', createdByUserId: null,
      clientMessageId: null, providerMessageId: null, providerEventId: null, lastErrorCode: null,
      metadata: { equals: { anonymized: true, restoreSuppression: true } } },
  });
  const conversations = await tx.communicationConversation.count({
    where: { ...gmailEmail, companyId: user.companyId, id: { in: scope.conversationIds }, participantKey: anonymous,
      externalThreadId: null, displayLabel: null, tripId: null },
  });
  if (messages !== scope.messageIds.length || conversations !== scope.conversationIds.length)
    throw new Error('RESTORE_GMAIL_POSTCONDITION_FAILED');
  const evidenceScope = { companyId: user.companyId, uploadedByUserId: user.id };
  const evidenceCount = await tx.evidenceMetadata.count({ where: evidenceScope });
  const scrubbedEvidence = await tx.evidenceMetadata.count({ where: {
    ...evidenceScope, originalFileName: null, description: null,
    metadata: { equals: { anonymized: true, restoreSuppression: true } },
  } });
  if (evidenceCount !== scrubbedEvidence ||
      await tx.authSession.count({ where: { userId: user.id, companyId: user.companyId } }) ||
      await tx.userRole.count({ where: { userId: user.id, companyId: user.companyId } }) ||
      await tx.communicationMessage.count({ where: { createdByUserId: user.id, companyId: user.companyId } }))
    throw new Error('RESTORE_ASSOCIATED_DATA_POSTCONDITION_FAILED');
}

async function verifyIndexedReferences(prisma: Prisma.TransactionClient, users: RestoreUser[], actions: SuppressionLedgerRecord[], key: Buffer) {
  const output: Array<{ subjectPseudonym: string; references: IndexedReference[]; status: 'VERIFIED' }> = [];
  for (const action of actions) {
    const user = users.find((candidate) => subjectPseudonym(candidate.companyId, candidate.id, key) === action.subjectPseudonym);
    if (!user) continue;
    const rows = await prisma.$queryRawUnsafe<IndexedReference[]>('SELECT "sourceTable","sourceColumn","matchKind",count(*)::int AS records FROM "SubjectDataIndex" WHERE "subjectId"=$1::uuid GROUP BY 1,2,3 ORDER BY 1,2', user.id);
    if (isErasure(action.action) && rows.some(({ sourceTable }) =>
      !['User', 'AuthSession', 'UserRole', 'CommunicationMessage', 'CommunicationConversation', 'EvidenceMetadata', 'AgmSharedArchiveRecord'].includes(sourceTable)))
      throw new Error('RESTORE_ASSOCIATED_REFERENCE_UNVERIFIED');
    const current = await prisma.user.findUnique({ where: { id: user.id }, select: { status: true, personalDataStatus: true, email: true, displayName: true } });
    const suppressed = action.action === 'DELETE' || action.action === 'ANONYMIZE'
      ? current?.personalDataStatus === 'Anonymized' && current.email.endsWith('@deleted.invalid') && current.displayName === 'Deleted user'
      : current?.status === 'Restricted';
    if (!suppressed) throw new Error('RESTORE_SUPPRESSION_POSTCONDITION_FAILED');
    output.push({ subjectPseudonym: action.subjectPseudonym.slice(0, 16), references: rows, status: 'VERIFIED' });
  }
  return output;
}

/** Scrub every retained archive record, including revoked/deleted revisions, inside the caller's erasure transaction. */
export async function scrubSubjectArchive(tx: Prisma.TransactionClient, user: { id: string; companyId: string }, at: Date) {
  const scope = { ownerUserId: user.id, companyId: user.companyId };
  await tx.agmSharedArchiveRecord.updateMany({ where: scope, data: {
    payload: Prisma.JsonNull, title: '[deleted]', searchText: '', observedAt: new Date(0), userApprovedAt: new Date(0),
    approvalEvidence: 'DSAR_ERASURE', revocationReason: 'DSAR_ERASURE', revokedAt: at, deletedAt: at,
  } });
  const total = await tx.agmSharedArchiveRecord.count({ where: scope });
  const erased = await tx.agmSharedArchiveRecord.count({ where: {
    ...scope, payload: { equals: Prisma.JsonNull }, title: '[deleted]', searchText: '', observedAt: new Date(0), userApprovedAt: new Date(0),
    approvalEvidence: 'DSAR_ERASURE', revocationReason: 'DSAR_ERASURE',
    revokedAt: { not: null }, deletedAt: { not: null },
  } });
  if (total !== erased) throw new Error('ARCHIVE_ERASURE_POSTCONDITION_FAILED');
}
