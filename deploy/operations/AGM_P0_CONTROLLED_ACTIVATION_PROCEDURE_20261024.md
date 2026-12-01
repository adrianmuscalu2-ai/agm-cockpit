# AGM P0 — Procedură unică de activare controlată

Status: RECOVERY PROBE IMPLEMENTED — activation/transitions remain prohibited; Gate 1 requires OWNER ADMINISTRATIVE DECISION; Gate 2 is `ROLLBACK BASELINE UNAVAILABLE`.

Această procedură continuă mandatul original și nu creează executor,
orchestrator sau mecanism de autoritate nou. Se aplică numai într-un context
administrativ Windows oficial, cu Guardian fail-closed și FREEZE Android activ.

## Gate 0 — baseline

Înregistrează înainte de orice schimbare:

- checkpoint-ul și manifestul `AGM_P0_RECOVERY_COVERAGE_20261024.txt`;
- arhiva working-tree și manifestul cu checksumuri;
- dovada backupului PostgreSQL restaurabil și planul de rollback;
- hash-ul buildului API pregătit și configurația Task Scheduler;
- PID-ul curent, portul și ruta buildului încărcat.

Dacă un element lipsește, oprește procedura (`BLOCKED — BASELINE INCOMPLETE`).

## Recovery probe — validated, non-disruptive

The existing `scripts\Start-AGM-Services.ps1` now exposes the bounded
`-RecoveryProbe -RecoveryPort 3133` mode. It is a probe of the existing
entrypoint, not a second supervisor and not automatic failover.

The probe must:

1. confirm the listener identity and `/ready` state of the active API on `3000`;
2. treat the healthy AGM listener on `3000` as protected, never as an abort
   condition and never as a process to stop;
3. verify that `3133` is free and that `apps\api\dist\main.js` exists;
4. decrypt the existing per-user DPAPI binding in memory and inject the value
   only into the temporary child process;
5. verify the child PID owns `3133`, then verify `/live`, `/ready` and database
   availability on `3133`;
6. stop only that child, confirm `3133` is released, and retain a report without
   secret values.

Exit `0` means the bounded fallback probe and cleanup passed. Exit `20` means
the probe failed or cleanup/port release was not proven. No `3000` restart,
Task Scheduler change, Guardian change, Android action or automatic routing is
performed by this mode.

The validated manual execution is recorded in
`evidence/automation/AGM_P0_RECOVERY_VALIDATION_20261024.md`. Automatic
failover remains **NOT TESTED** and must not be inferred from this probe.

## Automatic recovery — isolated validation

The separate isolated validation used the existing Monitor and Services scripts
with a test-only config and port `3134`. It stopped only the test child,
confirmed `TRANSPORT_ERROR`, invoked AGM Services, then confirmed one recovered
child and a following monitor-cycle `recovery` event. Evidence is recorded in
`evidence/automation/AGM_P0_AUTOMATIC_FAILOVER_VALIDATION_20261024.md`.

The production Task Scheduler configuration remains unchanged and has no
automatic recovery command enabled. Therefore production automatic
failover/routing remains **NOT TESTED**.

## Gate 1 — Job Object în laborator autorizat

Current finding: the existing `AGM Services` and `AGM Service Monitor` tasks
run at Highest/Interactive and point to the operational scripts. Their actions
include a persistent `-ExecutionPolicy Bypass`, which is not an authorization
available to this Codex tool context. No separate, policy-compliant official
test context for `Test-AGM-ProcessJobIsolation.ps1` was found read-only.

Required decision: `OWNER ADMINISTRATIVE DECISION REQUIRED` — designate an
official Windows administrative context permitted by policy for the isolated
test. Until then Gate 1 is `BLOCKED — TOOL POLICY / NOT STARTED`.

1. Verifică semnătura/integritatea scriptului existent
   `Test-AGM-ProcessJobIsolation.ps1`.
2. Rulează-l numai printr-un context oficial permis de politica Windows, pe
   procese și porturi de test distincte.
3. Confirmă Job Object, arborele copil, `KILL_ON_JOB_CLOSE` controlat,
   eliberarea portului, lipsa orfanilor și restartul fără duplicate.
4. Dacă politica instrumentului blochează execuția, consemnează
   `BLOCKED — TOOL POLICY / NOT STARTED` și nu încerca bypass, alt task sau
   altă formă de execuție.

Tranziția către API este interzisă până la PASS runtime al acestui gate.

## Gate 2 — rollback și tranziție API

Current finding: the archives contain source manifests, Git commit references,
Android release artifacts, and module evidence, but no independently preserved
prior Windows API bundle containing `dist`, runtime configuration, Node/Prisma
versions and matching checksum. The existing production rollback runbook
requires the approved pre-change image/revision bundle and a separate
deployment/rollback mandate; it is not permission to treat a Git commit, Linux
image or Android APK as a Windows API rollback target. Gate 2 is therefore
`ROLLBACK BASELINE UNAVAILABLE` and cannot begin.

Într-un context administrativ autorizat:

1. Reconfirmă identitatea PID-ului și relația cu taskul `AGM Services`; nu
   prelua și nu termina procese neasociate fără dovadă de ownership.
2. Salvează checkpoint-ul și verifică rollback-ul înainte de oprire.
3. Folosește mecanismul oficial al supervisorului pentru stop controlat al
   arborelui și start; nu folosi `taskkill`, bypass, proces paralel sau
   modificare globală de ExecutionPolicy.
4. Confirmă că PID-ul vechi a ieșit, că portul este liber și că există exact
   un proces API nou.
5. Verifică buildul efectiv încărcat, migrarea `AuthorityExecutionClaim`,
   health/readiness, bootstrap, stability și logurile Prisma.
6. La orice eșec, aplică numai rollback-ul pregătit și oprește cu
   `BLOCKED — ROLLBACK REQUIRED`.

Fără control demonstrat al arborelui, PID-ul activ rămâne neatins.

## Gate 3 — Authority/P3

După activarea confirmată a buildului:

1. Prin Authority Control Plane oficial, verifică mandat read-only aprobat
   pentru `agent-inspector`, lease temporar, provider binding și scope.
2. Nu crea, reactiva sau modifica mandate/lease-uri în afara fluxului aprobat.
3. Confirmă `AUTHORITY_VALIDATED → DISPATCHED → EXECUTED` prin P3 unic,
   claim persistent și idempotency.
4. Confirmă `AgentRuntimeEvent`, `AuthorityAuditJournal` și validarea
   independentă; numai după aceasta se poate emite verdictul final.
5. Verifică lipsa dublurilor și fail-closed la mandat/lease absent, revocat
   sau expirat.
6. Expiră sau revocă lease-ul de test prin mecanismul oficial și păstrează
   dovada.

## Verdict

`PASS OPERATIONAL` este permis numai după runtime, health, stability și
restart recovery în mediul țintă, cu dovezi persistente și autoritate reală.
Buildul, HTTP 200, testele izolate sau heartbeat-ul nu sunt suficiente.

Owner action necesar doar pentru un context administrativ oficial dacă
`TOOL POLICY` împiedică Gate 1 sau pentru aprobarea explicită cerută de
Authority Control Plane. Nu se solicită Product Owner Acceptance înaintea
validării funcționale.
