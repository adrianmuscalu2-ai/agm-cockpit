# GitHub Actions Continuity — 2026-12-14

Status: operational handoff; not a Production release verdict.
Canonical source: `agm-canonical-20260820` at `870ff81d143823681588960f7a2cd2c06c8e0855`.

## Incident and cause

On 2026-12-14, the Owner reported that GitHub Support confirmed remediation
under ticket `5148585` for Production Release run `#441`
(`47900502687`). The run was a `workflow_dispatch` on the older commit
`0cfbdf096d5c25eb2ceb5dccb35924d72995fa96`. It remained `queued` without
jobs and the cancellation attempts through the authenticated UI and the
official force-cancel route did not complete. GitHub subsequently recorded the
run as `completed / cancelled` at 13:31 UTC. The support correspondence itself
is not included in this repository; the remediation confirmation is recorded
as Owner-reported.

The verified proximate queue cause was the shared workflow concurrency group
`agm-production-release` with `cancel-in-progress: false`. Scheduled
`credential-maintenance` jobs target the protected `Production` environment.
Run `#446` was waiting for that environment approval while the stale `#441`
dispatch remained queued. The scheduled job's waiting state and the old
dispatch occupied the release queue; this was a scheduling/queue blockage,
not evidence of a source failure.

## Resolution and recurrence prevention

- Support remediation was followed by GitHub marking `#441` cancelled; its
  history was preserved and the run was not re-executed.
- Runs `#470` and `#471` were cancelled without approving credential
  maintenance. The later scheduled run `#472` was also cancelled before any
  job step executed, so no credential action ran.
- PR #57 proposes distinct concurrency groups for scheduled or explicitly
  requested credential maintenance and regular releases. It is not merged;
  existing workflow runs retain their original concurrency group until they
  finish or are cancelled.
- A new regular release run `#473` was dispatched on the canonical SHA with
  `credential_maintenance_only=false` and `provision_car_mover=false`. At
  recording time, CI `verify` was in progress and `credential-maintenance` was
  skipped. No Production deployment or certification PASS is implied by
  dispatch or by a running CI job.

## Baseline separation

| Baseline | Recorded state |
| --- | --- |
| Source | Canonical branch and commit above; PR #57 is a separate, unmerged change. |
| Validation | Earlier continuity run `49229552005` on the canonical commit failed at 24/25 duty checks because Production M2M readiness reported expired credentials for `premium.architecture-inspector` and `premium.recovery-executor`. This blocks operational certification, not unrelated source development. |
| Production | Keep separate from source and CI status. The new run has not established deployment health, post-deploy certification, or Browser PASS. |

## Operational ownership and boundaries

- Turn Commander / Product Owner owns release authorization and final verdict.
- Release & Operations owns the release workflow and operational coordination.
- The Secret & Credentials Guardian remains the sole credential custodian; a
  waiting approval is not authorization to rotate credentials.
- Independent assurance validates results and does not execute or approve its
  own implementation.
- No permissions, secrets, credential values, security mechanisms, or
  certification criteria were changed for this incident. AGMa remains frozen;
  AGM Mentor and the standalone website are outside this handoff.

## Evidence references

- Actions run `47900502687` (`#441`): queued without jobs, later cancelled.
- Actions run `47957896289` (`#446`): Production `credential-maintenance`
  environment wait, later cancelled.
- Actions runs `49189458382` (`#470`) and `49232983487` (`#471`): cancelled.
- Actions run `49291149538` (`#472`): cancelled with zero credential-maintenance
  steps.
- Actions run `49306983813` (`#473`): new regular run; inspect its live job
  results before updating any release or certification verdict.
- PR #57: proposed concurrency separation; open and subject to review.

Update this handoff only with new, attributable run evidence. Do not infer
Production PASS from queue recovery, CI, package publication, or a pending
environment approval.
