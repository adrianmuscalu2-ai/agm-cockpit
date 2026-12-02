# LOCAL RECOVERY REPORT - 2026-12-02

## Verdict

`LOCAL RECOVERY: CLOSED - PRODUCTION LAUNCH READY`

OWNER a aprobat continuarea la `2026-12-02T11:48:39.409+01:00`.
OWNER a aprobat închiderea incidentului și terminarea lansării în producție la
`2026-12-02T13:13:52.640+01:00`.
La `2026-12-02T13:19:04.668+01:00`, OWNER a cerut lansarea în producție dacă
blocajele sunt remediate. Lansarea nu a început: remedierea critică
`OperationalAgentDutyRunner` există doar în workspace-ul local, necomis, iar
HEAD-ul remote `7fcd6aaa` nu o conține.
După rerunurile finale stabilizate, replay-ul PostgreSQL și browserul real
au trecut. Remedierea este pregătită pentru commit și push autorizat.

## Production CI rerun 46884144263 attempt 2

- FAILED: `pnpm --filter @agm/api lint`
- Exact cause: unused `randomUUID` import in
  `apps/api/src/authority-control-plane/operational-agent-duty.runner.ts`
- Remediation: removed the unused import.
- Local lint: PASS.
- Targeted Jest: 3 suites, 18 tests, PASS.
- Publish and deploy were skipped after verification failed.

## Production certification blocker remediation

- Production deployment was successful on commit `4e40d4e9`.
- Public TURN operational truth became PASS after credential maintenance.
- Post-deploy accountability remained NO TELEMETRY for premium-linguist-it/es/sv
  despite completed typed duty executions.
- Remediation: independent-validation correlation now binds on the exact
  executionEventId, agentId, target mandate and validator/digest contract, and
  no longer requires replayed evidence strings to equal stale in-memory references.
Rerun-ul post-aprobare a trecut pentru 3 suite-uri Jest și 18 teste, precum și pentru
typecheck-ul API și Web. Nu au fost executate commit, push, deploy sau migrații în
producție.

The local recovery gates are now evidenced in disposable PostgreSQL and real
Playwright/Chromium. The incident is closed and the production launch is
terminated by OWNER decision. The release freeze remains active until a
separate OWNER action. This report is not a production release approval.

## PASS

- Jest: 128 suites passed, 991 tests passed, 17 skipped.
- API TypeScript: PASS.
- Web TypeScript: PASS.
- API build: PASS.
- Web build: PASS.
- Real PostgreSQL: 40 migrations applied in a disposable Docker PostgreSQL 16
  database. No existing fixture or existing database was changed.
- Operational Linguist V1: 3/3 ATOMIC; typed persistence; append-only evidence;
  independent validation; legacy heartbeat fence; restart recovery; fault
  isolation.
- Real replay: `runId=plan-c-postgres-idempotent-run`,
  `agentId=premium-linguist-it` executed twice. The second execution reused the
  first event ID and PostgreSQL contained exactly one runtime event and one
  duty receipt.
- Real API E2E: authentication, sync, replay, persistence, tenant isolation and
  token separation passed.
- Real Browser E2E: Chromium against the real built API and disposable
  PostgreSQL passed. The canonical TURN BASIC route showed `aria-busy="false"`
  and 35 agent nodes.
- No page runtime errors and no CSS 4xx/5xx responses.
- `git diff --name-only` contains no Guardian, RK or TURN governance files.

## FAIL

- None in the final re-execution.

## BLOCKED

- None in the local Plan C scope.

## NOT VERIFIED

- Production deployment.
- Production PostgreSQL migration.
- Public production browser validation.

## PostgreSQL root cause

The original fixture conflict was caused by an attempt to create the fixed
company ID `00000000-0000-0000-0000-000000000001` in a database in which the
seed or fixture already owned that ID. The fixture was also being addressed
against the existing local database instead of a newly isolated loopback
PostgreSQL instance.

The recovery uses a fresh disposable container for each run. It applies the
canonical migrations, seeds throw-away data, validates independent
accountability, and removes the container. No drop, delete or migration was
performed against the existing PostgreSQL containers or production.

## Browser root cause

The previous timeout was caused by the probe, not by a missing TURN execution:
the canonical `/turn` entry page initializes AGMaTCC; the BASIC page is hidden
until the canonical `#turn-basic` route or page navigation is selected.

The probe incorrectly waited for the BASIC selector immediately on the AGMaTCC
entry page. The final real-browser run:

1. authenticated through `/turn-admin/unlock`;
2. opened `/turn` against the real API;
3. selected `#turn-basic`;
4. observed `[data-basic-agent-planetary-stage][aria-busy="false"]`;
5. continued through the real AGMaTCC Web/API/PostgreSQL flow.

No route stubs, mocks or response interception were used in the final browser
run.

## Evidence

- Browser report:
  `C:\Users\adria\Documents\AGM\evidence\agmatcc-real-api\2026-12-02T04-27-13-242Z\report.json`
- API real report:
  `C:\Users\adria\Documents\AGM\evidence\api-real`
- Recovery JSON:
  `C:\Users\adria\Documents\AGM\evidence\canonical-execution-restoration-20261202\report.json`

## Modified files

- `apps/api/scripts/test-operational-linguists-v1-db.ts`
- `apps/api/src/authority-control-plane/authority-control-plane.service.ts`
- `apps/api/src/authority-control-plane/operational-agent-duty.runner.ts`
- `apps/api/test/linguistic-web-api.integration.spec.ts`
- `scripts/validate-agmatcc-browser-real-api.mjs`
- `evidence/canonical-execution-restoration-20261202/report.json`
- `evidence/canonical-execution-restoration-20261202/LOCAL_RECOVERY_REPORT.md`

## Prohibited scope

No commit, push, deploy or production migration was performed. Guardian, RK,
TURN governance and append-only journals were not modified. No third linguistic
package or legacy route was introduced. No artificial telemetry, fallback or
mock masked the final real-browser result.
