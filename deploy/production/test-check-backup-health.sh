#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/agm-backup-health.XXXXXXXX")
trap 'rm -rf -- "$test_dir"' EXIT
mkdir "$test_dir/bin" "$test_dir/backups"

cat >"$test_dir/bin/docker" <<'EOF'
#!/bin/sh
[ "$*" = "exec -i agm-postgres pg_restore --list" ] || exit 1
[ "$(cat)" = "synthetic-pg-dump" ]
EOF
chmod +x "$test_dir/bin/docker"
PATH="$test_dir/bin:$PATH"
export PATH

dump="$test_dir/backups/agm-postgres-20261206T000000Z.dump"
manifest="${dump%.dump}.sha256"
printf 'synthetic-pg-dump' >"$dump"
write_manifest() {
  digest=$(sha256sum "$dump" | awk '{print $1}')
  printf '%s  %s\n' "$digest" "$(basename "$dump")" >"$manifest"
}
expect_blocked() {
  if output=$("$script_dir/check-backup-health.sh" "$test_dir/backups" 2>&1); then
    printf 'Unexpected success: %s\n' "$1" >&2
    exit 1
  fi
  printf '%s\n' "$output" | grep -F "reason=$1" >/dev/null
}

write_manifest
output=$("$script_dir/check-backup-health.sh" "$test_dir/backups")
printf '%s\n' "$output" | grep -F 'BACKUP_HEALTH status=PASS' >/dev/null

rm -- "$manifest"
expect_blocked NO_SHA256_MANIFEST
write_manifest
printf '%064d  unrelated.dump\n' 0 >"$manifest"
expect_blocked INVALID_SHA256_MANIFEST
write_manifest
printf 'tampered' >"$dump"
expect_blocked HASH_MISMATCH
write_manifest
expect_blocked INVALID_DUMP
printf 'synthetic-pg-dump' >"$dump"
write_manifest
touch -t 200001010000 "$dump"
expect_blocked STALE_DUMP
rm -- "$dump"
expect_blocked NO_READABLE_DUMP

printf 'Backup health checks: PASS\n'
