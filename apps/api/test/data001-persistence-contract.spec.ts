import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { DATA001_PERSISTENCE_CONTRACT } from '../src/prisma/persistence.contract';

const repositoryRoot = resolve(__dirname, '../../..');
const schema = readFileSync(resolve(repositoryRoot, 'prisma/schema.prisma'), 'utf8');
const migrationsRoot = resolve(repositoryRoot, 'prisma/migrations');
// Local candidate only. Production approval does not follow from this integrity check.
const gmailReplayCandidate = '20261125210000_gmail_replay_suppression';
const gmailReplayCandidateSha256 = 'a3640207ecc62fcaa432d9a6094509f829eefc215e50c00da8974a384ca448ef';
const operationalLinguistMandateCandidate = '20261201180000_reconcile_operational_linguist_v1_mandates';
const operationalLinguistMandateCandidateSha256 = '734084aac6c9ba69e29b7522f7d3db51e8fc1c1413d223cc7569ceb935993946';
const operationalLinguistP1Candidate = '20261204030000_reconcile_operational_linguist_v1_p1';
const operationalLinguistP1CandidateSha256 = '9c119e57d1418057d08f365eb4f7e72c7334b3c22327ebb2f7d34c813f4ce311';

describe('DATA-001 persistence contract', () => {
  it('keeps PostgreSQL as the explicit datasource provider', () => {
    expect(schema).toMatch(/datasource db\s*\{[\s\S]*?provider\s*=\s*"postgresql"/);
    expect(schema).toMatch(/url\s*=\s*env\("DATABASE_URL"\)/);
  });

  it('keeps every critical model in the canonical schema', () => {
    for (const model of DATA001_PERSISTENCE_CONTRACT.criticalModels) {
      expect(schema).toMatch(new RegExp(`model ${model}\\s*\\{`));
    }
  });

  it('keeps tenant ownership explicit on tenant-scoped models', () => {
    for (const model of DATA001_PERSISTENCE_CONTRACT.tenantScopedModels) {
      const body = modelBody(schema, model);
      expect(body).toMatch(/\bcompanyId\s+String\s+@db\.Uuid/);
    }
  });

  it('preserves the approved migration history byte-for-byte', () => {
    const directories = readdirSync(migrationsRoot)
      .filter((name) => statSync(resolve(migrationsRoot, name)).isDirectory())
      .sort();
    expect(directories).toEqual([
      ...DATA001_PERSISTENCE_CONTRACT.expectedMigrations.map(([name]) => name),
      gmailReplayCandidate,
      operationalLinguistMandateCandidate,
      operationalLinguistP1Candidate,
    ].sort());
    for (const [name, expectedHash] of DATA001_PERSISTENCE_CONTRACT.expectedMigrations) {
      const sql = readFileSync(resolve(migrationsRoot, name, 'migration.sql'));
      expect(createHash('sha256').update(sql).digest('hex')).toBe(expectedHash);
    }
  });

  it('pins the additive Gmail candidate without changing the approved migration hashes', () => {
    const sql = readFileSync(resolve(migrationsRoot, gmailReplayCandidate, 'migration.sql'));
    expect(createHash('sha256').update(sql).digest('hex')).toBe(gmailReplayCandidateSha256);
    const statements = sql.toString('utf8').split(';').map(statement => statement.trim()).filter(Boolean);
    expect(statements).toHaveLength(3);
    for (const statement of statements) expect(statement).toMatch(/^CREATE (?:TABLE|(?:UNIQUE )?INDEX) IF NOT EXISTS /);
    const model = modelBody(schema, 'GmailReplaySuppression');
    expect(model).toMatch(/@@id\(\[companyId, digest\]\)/);
    expect(model).toMatch(/@@unique\(\[companyId, messageId\]\)/);
  });

  it('pins the additive operational linguist mandate reconciliation', () => {
    const sql = readFileSync(resolve(migrationsRoot, operationalLinguistMandateCandidate, 'migration.sql'));
    expect(createHash('sha256').update(sql).digest('hex')).toBe(operationalLinguistMandateCandidateSha256);
    const value = sql.toString('utf8');
    expect(value).toContain("ON CONFLICT (\"companyId\", \"mandateKey\") DO UPDATE");
    for (const identity of ['agm.authority.control-plane', 'premium-linguist-it', 'premium-linguist-es', 'premium-linguist-sv']) {
      expect(value).toContain(identity);
    }
  });

  it('pins the additive operational linguist P1 reconciliation', () => {
    const sql = readFileSync(resolve(migrationsRoot, operationalLinguistP1Candidate, 'migration.sql'), 'utf8');
    expect(createHash('sha256').update(sql).digest('hex')).toBe(operationalLinguistP1CandidateSha256);
    expect(sql).toContain('sha256:4f702ac92e7ac042eddb916e65e0e621751742829932079486457f03984499aa');
    expect(sql).toContain('"appCount" = 1184');
    expect(sql).toContain('"totalCount" = 1728');
    expect(sql).not.toMatch(/\b(?:DROP\s+(?:TABLE|SCHEMA|DATABASE)|TRUNCATE)\b/i);
  });

  it('contains no destructive operation in the approved migration baseline', () => {
    for (const [name] of DATA001_PERSISTENCE_CONTRACT.expectedMigrations) {
      const sql = readFileSync(resolve(migrationsRoot, name, 'migration.sql'), 'utf8');
      expect(sql).not.toMatch(/\b(?:DROP\s+(?:TABLE|SCHEMA|DATABASE)|(?<!BEFORE\s)TRUNCATE)\b/i);
    }
  });

  it('provisions every heartbeat-emitting Premium linguist without asserting runtime state', () => {
    const sql = readFileSync(resolve(migrationsRoot, '20260905010000_reconcile_premium_linguist_registry', 'migration.sql'), 'utf8');
    for (const identity of ['premium-linguist-it', 'premium-linguist-es', 'premium-linguist-sv']) {
      expect(sql).toContain(identity);
    }
    expect(sql).toMatch(/ON CONFLICT \("companyId", "canonicalId"\) DO UPDATE/);
    expect(sql).toMatch(/ON CONFLICT \("companyId", "scopeId"\) DO UPDATE/);
    expect(sql).not.toMatch(/"lifecycleStatus"[^;]*(?:PASS|ONLINE|HEALTHY)/);
  });
});

function modelBody(value: string, model: string) {
  const start = value.indexOf(`model ${model} {`);
  if (start < 0) throw new Error(`Missing model ${model}`);
  const end = value.indexOf('\n}', start);
  if (end < 0) throw new Error(`Unclosed model ${model}`);
  return value.slice(start, end);
}
