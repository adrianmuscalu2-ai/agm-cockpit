# Turn Automation Recovery Runbook

## Scope

This contract governs safe, local AGM task orchestration. It does not grant
Android, production, secret or destructive authority. Those gates remain
external and fail closed.

## State machine

`PENDING → RUNNING → CHECKPOINT → COMPLETED`

Retryable failures use:

`FAILED_RETRYABLE → RETRY → RUNNING`

Authorization or policy blockers use:

`BLOCKED → CONTINUE_INDEPENDENT_TASKS → RESUME_WHEN_AUTHORIZED`

The runner persists task records after every transition. A restart converts
`RUNNING` and `RETRY` to `PENDING` and resumes from the last checkpoint. A
`COMPLETED` task is never executed again. Retries are bounded per task.

## Authority rules

- HTTP 401/403, missing admin session, secrets and production actions remain
  `BLOCKED`/`AUTH REQUIRED`.
- The runner continues tasks without blocked dependencies.
- Synthetic tests are marked as synthetic and cannot create production PASS.
- Guardian promotion gates remain independent and fail closed.
