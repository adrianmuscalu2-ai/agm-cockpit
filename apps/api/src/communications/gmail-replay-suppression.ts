import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { ledgerKey } from '../data-rights/suppression-ledger';

type GuardDb = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>;
type Marker = { companyId: string; messageId: string; digest: string };
type Snapshot = { version: 1; keyId: string; markers: Marker[]; mac: string };
const hex = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const mac = (key: Buffer, domain: string, value: unknown) =>
  createHmac('sha256', key).update(JSON.stringify([domain, value])).digest('hex');

export function gmailReplayKey(env = process.env) {
  return ledgerKey(env.DSAR_SUPPRESSION_LEDGER_KEY);
}

export function assertGmailReplayTenant(companyId: string, env = process.env) {
  const account = (env.GMAIL_USER_EMAIL || env.GMAIL_FROM_ADDRESS)?.trim().toLowerCase();
  if (account && uuid.test(companyId)) {
    let mapped: string | undefined;
    if (env.COMMUNICATION_TENANT_MAP_JSON) {
      try { mapped = JSON.parse(env.COMMUNICATION_TENANT_MAP_JSON)[`gmail:${account}`]; }
      catch { throw new Error('GMAIL_REPLAY_TENANT_UNVERIFIED'); }
    }
    const bound = mapped ?? (env.COMMUNICATION_SINGLE_TENANT_MODE === 'true' ? env.COMMUNICATION_COMPANY_ID : undefined);
    if (bound === companyId) return;
  }
  throw new Error('GMAIL_REPLAY_TENANT_UNVERIFIED');
}

function keyId(key: Buffer) { return mac(key, 'agm-gmail-replay-key.v1', null); }

function messageDigest(key: Buffer, companyId: string, providerMessageId: string) {
  if (!providerMessageId || providerMessageId.length > 240 || /\s/.test(providerMessageId))
    throw new Error('GMAIL_REPLAY_PROVIDER_ID_INVALID');
  return mac(key, 'agm-gmail-replay-message.v1', [companyId.toLowerCase(), providerMessageId]);
}

export async function assertGmailReplayKey(db: GuardDb, key: Buffer) {
  const mismatched = await db.$queryRaw<{ present: number }[]>`
    SELECT 1 AS present FROM "GmailReplaySuppression" WHERE "keyId" <> ${keyId(key)} LIMIT 1
  `;
  if (mismatched.length) throw new Error('GMAIL_REPLAY_KEY_MISMATCH');
}

export async function assertGmailReplayCoverage(db: GuardDb, companyId?: string) {
  const missing = await db.$queryRaw<{ present: number }[]>`
    SELECT 1 AS present FROM "CommunicationMessage" AS m
    LEFT JOIN "GmailReplaySuppression" AS g ON g."companyId" = m."companyId" AND g."messageId" = m.id
    WHERE (${companyId ?? null}::uuid IS NULL OR m."companyId" = ${companyId ?? null}::uuid)
      AND m.provider = 'gmail' AND m.channel = 'email' AND m."bodyText" = '[deleted]'
      AND m.metadata->>'anonymized' = 'true'
      AND (g."messageId" IS NULL OR m."providerMessageId" IS NOT NULL OR m."providerEventId" IS NOT NULL)
    LIMIT 1
  `;
  if (missing.length) throw new Error('GMAIL_REPLAY_LEGACY_COVERAGE_UNVERIFIED');
}

export type AllowedGmailIds = (ids: readonly string[]) => Promise<readonly string[]>;

export function gmailReadGate(prisma: PrismaClient, companyId: string): AllowedGmailIds {
  return async ids => {
    try {
      assertGmailReplayTenant(companyId);
      const key = gmailReplayKey();
      return await prisma.$transaction(async tx => {
        await tx.$executeRaw`LOCK TABLE "CommunicationMessage" IN ROW EXCLUSIVE MODE`;
        await assertGmailReplayKey(tx, key);
        await assertGmailReplayCoverage(tx, companyId);
        const suppressed = await suppressedGmailIds(tx, key, companyId, ids);
        return ids.filter(id => !suppressed.has(id));
      }, { isolationLevel: 'ReadCommitted' });
    } catch {
      throw new Error('GMAIL_REPLAY_GUARD_UNAVAILABLE');
    }
  };
}

export async function suppressedGmailIds(db: GuardDb, key: Buffer, companyId: string, ids: readonly string[]) {
  const pairs = new Map(ids.map(id => [messageDigest(key, companyId, id), id]));
  if (!pairs.size) return new Set<string>();
  const rows = await db.$queryRaw<{ digest: string }[]>`
    SELECT digest FROM "GmailReplaySuppression"
    WHERE "companyId" = ${companyId}::uuid AND digest = ANY(${[...pairs.keys()]}::text[])
  `;
  return new Set(rows.map(({ digest }) => pairs.get(digest)!));
}

async function saveMarker(db: GuardDb, marker: Marker, key: Buffer) {
  await db.$executeRaw`
    INSERT INTO "GmailReplaySuppression" ("companyId", "messageId", digest, "keyId")
    VALUES (${marker.companyId}::uuid, ${marker.messageId}::uuid, ${marker.digest}, ${keyId(key)})
    ON CONFLICT DO NOTHING
  `;
  const rows = await db.$queryRaw<{ digest: string }[]>`
    SELECT digest FROM "GmailReplaySuppression"
    WHERE "companyId" = ${marker.companyId}::uuid AND "messageId" = ${marker.messageId}::uuid AND "keyId" = ${keyId(key)}
  `;
  if (rows[0]?.digest !== marker.digest) throw new Error('GMAIL_REPLAY_MARKER_CONFLICT');
}

export async function protectGmailMessage(db: GuardDb, key: Buffer, companyId: string, row: { id: string; providerMessageId: string | null }) {
  if (row.providerMessageId) {
    await saveMarker(db, { companyId, messageId: row.id, digest: messageDigest(key, companyId, row.providerMessageId) }, key);
    return;
  }
  const rows = await db.$queryRaw<{ present: number }[]>`
    SELECT 1 AS present FROM "GmailReplaySuppression"
    WHERE "companyId" = ${companyId}::uuid AND "messageId" = ${row.id}::uuid AND "keyId" = ${keyId(key)}
  `;
  if (!rows.length) throw new Error('GMAIL_REPLAY_PROVIDER_ID_UNRECOVERABLE');
}

export async function exportGmailReplaySnapshot(prisma: PrismaClient, key: Buffer): Promise<Snapshot> {
  return prisma.$transaction(async tx => {
    await assertGmailReplayKey(tx, key);
    await assertGmailReplayCoverage(tx);
    const markers = await tx.$queryRaw<Marker[]>`
      SELECT "companyId"::text, "messageId"::text, digest FROM "GmailReplaySuppression"
      ORDER BY "companyId", "messageId"
    `;
    const unsigned = { version: 1 as const, keyId: keyId(key), markers };
    return { ...unsigned, mac: mac(key, 'agm-gmail-replay-snapshot.v1', unsigned) };
  }, { isolationLevel: 'RepeatableRead' });
}

export function parseGmailReplaySnapshot(raw: string, key: Buffer): Snapshot {
  const value = JSON.parse(raw) as Partial<Snapshot>;
  if (!value || value.version !== 1 || value.keyId !== keyId(key) ||
      typeof value.mac !== 'string' || !hex.test(value.mac) || !Array.isArray(value.markers))
    throw new Error('GMAIL_REPLAY_SNAPSHOT_INVALID');
  const markers = value.markers.map(marker => {
    if (!marker || !uuid.test(marker.companyId) || !uuid.test(marker.messageId) || !hex.test(marker.digest))
      throw new Error('GMAIL_REPLAY_SNAPSHOT_INVALID');
    return { companyId: marker.companyId, messageId: marker.messageId, digest: marker.digest };
  });
  const unsigned = { version: 1 as const, keyId: value.keyId, markers };
  const expected = mac(key, 'agm-gmail-replay-snapshot.v1', unsigned);
  if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(value.mac, 'hex')))
    throw new Error('GMAIL_REPLAY_SNAPSHOT_MAC_INVALID');
  return { ...unsigned, mac: value.mac };
}

export async function importGmailReplaySnapshot(db: GuardDb, key: Buffer, snapshot: Snapshot) {
  for (const marker of snapshot.markers) await saveMarker(db, marker, key);
}

export async function assertNoSuppressedGmailPayload(tx: Prisma.TransactionClient, key: Buffer) {
  // Scope by tenant, then page only provider identifiers. No payload is fetched.
  const tenants = await tx.$queryRaw<{ companyId: string }[]>`
    SELECT DISTINCT "companyId"::text FROM "GmailReplaySuppression"
  `;
  for (const { companyId } of tenants) {
    let cursor: string | undefined;
    for (;;) {
      const rows: { id: string; providerMessageId: string | null }[] = await tx.communicationMessage.findMany({
        where: { companyId, provider: 'gmail', channel: 'email', providerMessageId: { not: null }, ...(cursor ? { id: { gt: cursor } } : {}) },
        select: { id: true, providerMessageId: true }, orderBy: { id: 'asc' }, take: 500,
      });
      if (!rows.length) break;
      if ((await suppressedGmailIds(tx, key, companyId, rows.map(row => row.providerMessageId!))).size)
        throw new Error('GMAIL_REPLAY_RESTORED_PAYLOAD_PRESENT');
      cursor = rows.at(-1)!.id;
    }
  }
}
