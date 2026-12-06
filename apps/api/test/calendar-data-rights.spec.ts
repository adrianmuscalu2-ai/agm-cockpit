import { Prisma } from '@prisma/client';
import { DataRightsService } from '../src/data-rights/data-rights.service';
import { applyRestoreSuppressions, scrubSubjectArchive } from '../src/data-rights/restore-suppression.service';
import { readVerifiedLedger, subjectPseudonym } from '../src/data-rights/suppression-ledger';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { spawnSync } from 'node:child_process';

jest.mock('../src/data-rights/suppression-ledger', () => ({
  ...jest.requireActual('../src/data-rights/suppression-ledger'), readVerifiedLedger: jest.fn(),
}));
// Root includes the separately developed Gmail guard; the isolated release does not.
// These stubs isolate archive behavior without changing either production variant.
jest.mock('../src/communications/gmail-replay-suppression', () => ({
  assertGmailReplayCoverage: jest.fn(), assertGmailReplayKey: jest.fn(), assertNoSuppressedGmailPayload: jest.fn(),
  importGmailReplaySnapshot: jest.fn(), parseGmailReplaySnapshot: jest.fn(), protectGmailMessage: jest.fn(),
}));

const ctx = { userId: '11111111-1111-4111-8111-111111111111', companyId: '22222222-2222-4222-8222-222222222222', roles: ['USER'], requestId: 'fixture', correlationId: 'fixture' };
const empty = () => jest.fn().mockResolvedValue([]);
const user = () => ({ id: ctx.userId, companyId: ctx.companyId, email: 'fixture@example.invalid', legalRetentionReason: null, retentionUntil: null, status: 'Active', personalDataStatus: 'Active' });
function fixture() {
  const tx: any = {
    $executeRaw: jest.fn(), $queryRawUnsafe: empty(),
    user: { findFirst: jest.fn().mockResolvedValue(user()), findMany: jest.fn().mockResolvedValue([user()]), findUnique: jest.fn().mockResolvedValue({ email: 'gone@deleted.invalid', displayName: 'Deleted user', personalDataStatus: 'Anonymized' }), update: jest.fn() },
    dataSubjectRequest: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'request' }), update: jest.fn() },
    agmSharedArchiveRecord: { findMany: empty(), updateMany: jest.fn().mockResolvedValue({ count: 2 }), count: jest.fn().mockResolvedValue(2) },
  };
  for (const name of ['authSession', 'userRole', 'preDepartureSession', 'incidentReport', 'communicationMessage', 'communicationConversation', 'transportJob', 'transportJobStateHistory', 'financialLedger', 'evidenceMetadata', 'operationalEventStream', 'operationalEvent', 'carMoverJob', 'auditEvent', 'subjectDataIndex', 'carMoverPlatformOffer']) {
    tx[name] = { findMany: empty(), findFirst: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn(), count: jest.fn().mockResolvedValue(0) };
  }
  tx.$transaction = jest.fn(async (fn: any) => fn(tx));
  return tx;
}

describe('personal calendar archive data rights', () => {
  beforeEach(() => { delete process.env.DSAR_SUPPRESSION_LEDGER_REQUIRED; });
  it('exports every owned archive record under both identity boundaries and records only counts', async () => {
    const db = fixture();
    const records = [{ id: 'calendar-fixture', namespace: 'agma.personal-calendar', payload: { title: 'Private fixture' } }];
    db.agmSharedArchiveRecord.findMany.mockResolvedValue(records);
    const result = await new DataRightsService(db).exportSelf(ctx);
    expect(result.data.sharedArchive).toEqual(records);
    expect(db.agmSharedArchiveRecord.findMany).toHaveBeenCalledWith({ where: { companyId: ctx.companyId, ownerUserId: ctx.userId }, orderBy: { createdAt: 'asc' } });
    const journal = db.dataSubjectRequest.update.mock.calls.at(-1)[0].data;
    expect(journal.metadata.recordCounts.sharedArchive).toBe(1);
    expect(JSON.stringify(journal)).not.toContain('Private fixture');
  });

  it('scrubs active and revoked revisions without touching another owner or company', async () => {
    const db = fixture(); const at = new Date('2026-11-30T10:00:00Z');
    await scrubSubjectArchive(db, user(), at);
    expect(db.agmSharedArchiveRecord.updateMany).toHaveBeenCalledWith({
      where: { companyId: ctx.companyId, ownerUserId: ctx.userId },
      data: { payload: Prisma.JsonNull, title: '[deleted]', searchText: '', observedAt: new Date(0), userApprovedAt: new Date(0), approvalEvidence: 'DSAR_ERASURE', revocationReason: 'DSAR_ERASURE', revokedAt: at, deletedAt: at },
    });
    expect(db.agmSharedArchiveRecord.count).toHaveBeenCalledTimes(2);
    expect(db.agmSharedArchiveRecord.count).toHaveBeenLastCalledWith({ where: expect.objectContaining({ observedAt: new Date(0), userApprovedAt: new Date(0) }) });
  });

  it('fails erasure when the postcondition cannot prove all content scrubbed', async () => {
    const db = fixture(); db.agmSharedArchiveRecord.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    await expect(scrubSubjectArchive(db, user(), new Date())).rejects.toThrow('ARCHIVE_ERASURE_POSTCONDITION_FAILED');
  });

  it('includes archive scrub in account deletion transaction and refuses completion on failure', async () => {
    const db = fixture();
    db.agmSharedArchiveRecord.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    await expect(new DataRightsService(db).deleteSelf(ctx)).rejects.toThrow('ARCHIVE_ERASURE_POSTCONDITION_FAILED');
    expect(db.$transaction).toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.dataSubjectRequest.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });

  it('preserves the legal retention restriction before calendar erasure', async () => {
    const db = fixture(); db.user.findFirst.mockResolvedValue({ ...user(), legalRetentionReason: 'fixture hold' });
    await expect(new DataRightsService(db).deleteSelf(ctx)).resolves.toMatchObject({ status: 'RESTRICTED' });
    expect(db.agmSharedArchiveRecord.updateMany).not.toHaveBeenCalled();
  });

  it.each(['DELETE', 'RESTRICT'])('blocks restore without archive tombstone coverage even with a valid %s action', async (action) => {
    const db = fixture(); const key = Buffer.alloc(32, 7);
    (readVerifiedLedger as jest.Mock).mockResolvedValue([{
      sequence: 1, eventId: 'fixture-event', subjectPseudonym: subjectPseudonym(ctx.companyId, ctx.userId, key),
      action, status: 'APPLIED', effectiveAt: '2026-11-30T10:00:00Z', applicationEvidence: 'fixture',
    }]);
    await expect(applyRestoreSuppressions(db, {
      DSAR_SUPPRESSION_LEDGER_PATH: 'synthetic-ledger.jsonl', DSAR_SUPPRESSION_LEDGER_KEY: key.toString('base64'),
      GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH: 'synthetic-snapshot.json',
    })).rejects.toThrow('RESTORE_ARCHIVE_TOMBSTONE_COVERAGE_UNVERIFIED');
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.agmSharedArchiveRecord.updateMany).not.toHaveBeenCalled();
  });

  it('continues to reject unverified ledger checkpoints', async () => {
    const db = fixture();
    (readVerifiedLedger as jest.Mock).mockResolvedValue([{ action: 'COMPACTION_CHECKPOINT' }]);
    await expect(applyRestoreSuppressions(db, {
      DSAR_SUPPRESSION_LEDGER_PATH: 'synthetic-ledger.jsonl',
      DSAR_SUPPRESSION_LEDGER_KEY: Buffer.alloc(32, 7).toString('base64'),
    })).rejects.toThrow('RESTORE_SUPPRESSION_LEDGER_COVERAGE_UNVERIFIED');
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('blocks the restore wrapper before importing any dump', () => {
    const root = join(__dirname, '..', '..', '..');
    const dir = mkdtempSync(join(root, '.archive-gate-test-'));
    const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
    const bash = process.env.AGM_TEST_BASH || (process.platform === 'win32' && existsSync(gitBash) ? gitBash : 'bash');
    try {
      const windowsShims = process.platform === 'win32'
        ? 'install() { mkdir -p -- "$4"; }; flock() { return 0; }; export -f install flock; '
        : '';
      const result = spawnSync(bash, ['-c',
        `${windowsShims}AGM_RESTORE_GATE_PATH="$(pwd)/$1/gate.json" bash deploy/operations/restore-with-dsar-gate.sh`,
        'archive-gate-test', basename(dir)], { cwd: root, encoding: 'utf8' });
      expect(result.error).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('reason=archive_tombstone_coverage_unverified');
      expect(JSON.parse(readFileSync(join(dir, 'gate.json'), 'utf8'))).toMatchObject({ status: 'BLOCKED' });
      expect(existsSync(join(dir, 'gate.json.proof'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
