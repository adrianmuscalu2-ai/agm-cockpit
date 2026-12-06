#!/usr/bin/env bash
set -euo pipefail
umask 077

fail(){ printf 'AGM_DSAR_RESTORE status=failed reason=%s\n' "$1" >&2; exit 1; }
[[ "${AGM_RESTORE_GATE_PATH:-}" == /*.json ]] || fail gate_path_invalid
for output in "$AGM_RESTORE_GATE_PATH" "${AGM_RESTORE_GATE_PATH}.proof" "${AGM_RESTORE_GATE_PATH}.lock"; do
  [[ ! -L "$output" ]] || fail gate_path_symlink
  output_path="$(realpath -m -- "$output")"
  for artifact in "${AGM_RESTORE_DUMP:-}" "${DSAR_SUPPRESSION_LEDGER_PATH:-}" "${GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH:-}"; do
    [[ -n "$artifact" ]] || continue
    [[ "$output_path" != "$(realpath -m -- "$artifact")" && ! "$output" -ef "$artifact" ]] || fail gate_input_alias
  done
done
gate_dir="$(dirname "$AGM_RESTORE_GATE_PATH")";install -d -m 0700 "$gate_dir"
exec 9>>"${AGM_RESTORE_GATE_PATH}.lock"
flock --nonblock 9 || fail restore_gate_locked
work="$(mktemp -d "$gate_dir/.restore-gate.XXXXXXXX")"
trap 'rm -f -- "$work/gate.json" "$work/proof.json"; rmdir -- "$work"' EXIT
printf '{"status":"BLOCKED","reason":"RESTORE_SUPPRESSION_NOT_VERIFIED"}\n' >"$work/gate.json"
mv -T -- "$work/gate.json" "$AGM_RESTORE_GATE_PATH"
# Individual archive deletions have no independently verified replay coverage.
fail archive_tombstone_coverage_unverified
for name in AGM_RESTORE_DUMP AGM_RESTORE_DUMP_SHA256 AGM_RESTORE_DATABASE_URL DSAR_SUPPRESSION_LEDGER_PATH AGM_RESTORE_LEDGER_SHA256 DSAR_SUPPRESSION_LEDGER_KEY GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH AGM_RESTORE_GMAIL_SNAPSHOT_SHA256; do [[ -n "${!name:-}" ]]||fail "${name}_required"; done
[[ "$AGM_RESTORE_DUMP" == /* && -f "$AGM_RESTORE_DUMP" && ! -L "$AGM_RESTORE_DUMP" ]]||fail dump_path_invalid
[[ "$DSAR_SUPPRESSION_LEDGER_PATH" == /* && -f "$DSAR_SUPPRESSION_LEDGER_PATH" && ! -L "$DSAR_SUPPRESSION_LEDGER_PATH" ]]||fail ledger_path_invalid
[[ "$GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH" == /* && -f "$GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH" && ! -L "$GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH" ]]||fail gmail_snapshot_path_invalid
matches_digest(){
  local expected="$1" artifact="$2" digest
  [[ "$expected" =~ ^[a-f0-9]{64}$ ]] || return 1
  digest="$(sha256sum <"$artifact")" || return 1
  [[ "${digest%% *}" == "$expected" ]]
}
verify_artifacts(){
  matches_digest "$AGM_RESTORE_DUMP_SHA256" "$AGM_RESTORE_DUMP" || fail dump_digest_mismatch
  matches_digest "$AGM_RESTORE_LEDGER_SHA256" "$DSAR_SUPPRESSION_LEDGER_PATH" || fail ledger_digest_mismatch
  matches_digest "$AGM_RESTORE_GMAIL_SNAPSHOT_SHA256" "$GMAIL_REPLAY_SUPPRESSION_SNAPSHOT_PATH" || fail gmail_snapshot_digest_mismatch
}
verify_artifacts
[[ -x apps/api/node_modules/.bin/ts-node ]]||fail suppression_runner_missing
schema='prisma/migrations/20261125210000_gmail_replay_suppression/migration.sql'
[[ -f "$schema" ]] || fail gmail_schema_missing
target="$(node -e '
try {
  const url = new URL(process.env.AGM_RESTORE_DATABASE_URL);
  const db = url.pathname.slice(1);
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !["127.0.0.1", "[::1]"].includes(url.hostname) || url.search || url.hash ||
      !/^agm_restore_[a-z0-9_]+$/.test(db)) process.exit(1);
  process.stdout.write(db);
} catch { process.exit(1); }
')" || fail restore_target_not_disposable
target_state="$(psql "$AGM_RESTORE_DATABASE_URL" -X -qAt -v ON_ERROR_STOP=1 -c "SELECT current_database(), count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND c.relkind IN ('r','p','v','m','f','S')" 2>/dev/null)" || fail restore_target_preflight_failed
[[ "$target_state" == "$target|0" ]] || fail restore_target_not_empty
pg_restore --list "$AGM_RESTORE_DUMP" >/dev/null||fail dump_invalid
pg_restore --dbname "$AGM_RESTORE_DATABASE_URL" --single-transaction --no-owner --no-privileges --exit-on-error "$AGM_RESTORE_DUMP" >/dev/null 2>&1||fail restore_failed
psql "$AGM_RESTORE_DATABASE_URL" -X -q --single-transaction -v ON_ERROR_STOP=1 --file "$schema" >/dev/null 2>&1 || fail gmail_schema_apply_failed
(cd apps/api && DATABASE_URL="$AGM_RESTORE_DATABASE_URL" DSAR_SUPPRESSION_PROOF_PATH="$work/proof.json" ./node_modules/.bin/ts-node scripts/apply-restore-suppressions.ts) >/dev/null 2>&1||fail suppression_apply_failed
node -e '
try {
  const p = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (p.contract !== "agm-restore-suppression-proof.v3" || p.status !== "PASS" ||
      !/^[a-f0-9]{64}$/.test(p.ledgerSha256) || p.gmail?.status !== "VERIFIED" || p.gmail?.replayProtection !== "VERIFIED" ||
      !count(p.gmail.messages) || !count(p.gmail.conversations) || !count(p.effectiveActions) ||
      p.results?.length !== p.effectiveActions || !p.results.every(r => r.status === "APPLIED" || r.status === "SUBJECT_ABSENT") ||
      !Array.isArray(p.indexed) || !p.indexed.every(r => r.status === "VERIFIED")) process.exit(1);
} catch { process.exit(1); }
' "$work/proof.json" || fail suppression_proof_invalid
verify_artifacts
proof_hash="$(sha256sum "$work/proof.json"|awk '{print $1}')"
mv -T -- "$work/proof.json" "${AGM_RESTORE_GATE_PATH}.proof"
printf '{"status":"PASS","target":"%s","dumpSha256":"%s","ledgerFileSha256":"%s","gmailSnapshotSha256":"%s","proofSha256":"%s"}\n' \
  "$target" "$AGM_RESTORE_DUMP_SHA256" "$AGM_RESTORE_LEDGER_SHA256" "$AGM_RESTORE_GMAIL_SNAPSHOT_SHA256" "$proof_hash" >"$work/gate.json"
mv -T -- "$work/gate.json" "$AGM_RESTORE_GATE_PATH"
printf 'AGM_DSAR_RESTORE status=success gate=PASS proof_sha256=%s\n' "$proof_hash"
