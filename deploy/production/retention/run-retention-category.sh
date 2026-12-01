#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly category="${1:-}"
readonly mode="${2:---verify-only}"
readonly policy='/opt/agm/production/retention/retention-policy.production-authorized.json'
readonly policy_sha='7167b5e0fdea785771168c9062c62adc6f54e433b0081976412790ff234d358e'
readonly env_file='/opt/agm/production/secrets/agm-production.env'
readonly evidence_dir='/opt/agm/production/retention/evidence'
readonly api='agm-production-api'

case "$category" in
  expiredAuthSessions|revokedAuthSessions|completedDsarRecords|generatedDsarExports|postgresBackups|suppressionLedgerEntries|identifierAuditLogs) ;;
  *) printf 'RETENTION_STOP reason=CATEGORY_NOT_ALLOWED\n' >&2; exit 1;;
esac
[[ "$#" -le 2 && "$mode" == '--verify-only' ]] ||
  { printf 'RETENTION_STOP reason=OWNER_DISPOSAL_AUTHORIZATION_REQUIRED\n' >&2; exit 1; }
printf '%s  %s\n' "$policy_sha" "$policy" | sha256sum -c - >/dev/null
grep -q '"productionActivationAuthorized": true' "$policy"
if grep -Eq '^(RETENTION_ENGINE_ENABLED|RETENTION_EXECUTE)=true$' "$env_file"; then
  printf 'RETENTION_STOP reason=LEGACY_EXECUTION_FLAG_PRESENT\n' >&2
  exit 1
else
  [[ "$?" == 1 ]] || { printf 'RETENTION_STOP reason=LEGACY_FLAG_CHECK_FAILED\n' >&2; exit 1; }
fi
install -d -o root -g root -m 0700 "$evidence_dir"
exec 9>/run/lock/agm-retention-production.lock
flock --wait 30 9 || { printf 'RETENTION_STOP reason=GLOBAL_LOCK_BUSY\n' >&2; exit 1; }

run_id="$(date -u +%Y%m%dT%H%M%SZ)-${category}"
proof="$evidence_dir/${run_id}.jsonl"
started="$(date -u +%FT%TZ)"
failure() { printf '{"contract":"agm-retention-proof.v1","runId":"%s","category":"%s","state":"FAILED","at":"%s","contentIncluded":false}\n' "$run_id" "$category" "$(date -u +%FT%TZ)" >> "$proof";chmod 0600 "$proof"; }
trap failure ERR

docker exec "$api" node /app/apps/api/dsar-foundation/verify-foundation.mjs >/dev/null
printf '{"contract":"agm-retention-proof.v1","runId":"%s","category":"%s","state":"VERIFIED_NO_EXECUTION","at":"%s","contentIncluded":false}\n' "$run_id" "$category" "$started" >> "$proof"
chmod 0600 "$proof"
trap - ERR
printf 'RETENTION_VERIFY_ONLY category=%s\n' "$category"
