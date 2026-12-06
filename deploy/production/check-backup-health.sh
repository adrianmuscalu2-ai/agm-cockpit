#!/bin/sh
set -eu

backup_dir=${1:-/opt/agm/backups/daily}
fail() {
  printf 'BACKUP_HEALTH status=BLOCKED reason=%s\n' "$1" >&2
  exit 1
}

listing=$(ls -1t "$backup_dir"/agm-postgres-*.dump 2>/dev/null) || fail "NO_READABLE_DUMP"
latest=$(printf '%s\n' "$listing" | head -n 1)
[ -f "$latest" ] && [ -r "$latest" ] && [ -s "$latest" ] || fail "NO_READABLE_DUMP"

manifest="${latest%.dump}.sha256"
[ -f "$manifest" ] && [ -r "$manifest" ] || fail "NO_SHA256_MANIFEST"
awk -v file="$(basename "$latest")" '
  NR == 1 && NF == 2 && length($1) == 64 && $1 ~ /^[0-9a-f]+$/ && ($2 == file || $2 == "*" file) { valid = 1 }
  END { exit !(NR == 1 && valid) }
' "$manifest" || fail "INVALID_SHA256_MANIFEST"
(cd "$(dirname "$latest")" && sha256sum -c "$(basename "$manifest")" >/dev/null 2>&1) \
  || fail "HASH_MISMATCH"
docker exec -i agm-postgres pg_restore --list <"$latest" >/dev/null 2>&1 || fail "INVALID_DUMP"

age_seconds=$(($(date -u +%s) - $(date -u -r "$latest" +%s)))
[ "$age_seconds" -ge 0 ] && [ "$age_seconds" -le 129600 ] || fail "STALE_DUMP"

printf 'BACKUP_HEALTH status=PASS latest=%s ageSeconds=%s\n' "$(basename "$latest")" "$age_seconds"
