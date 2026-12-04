#!/bin/sh
set -eu

backup_dir=${1:-/opt/agm/backups/daily}
latest=$(sudo ls -1t "$backup_dir"/agm-postgres-*.dump 2>/dev/null | head -n 1)
[ -n "$latest" ] || { echo "BACKUP_HEALTH status=BLOCKED reason=NO_LATEST_DUMP"; exit 1; }

manifest="${latest}.sha256"
[ -f "$manifest" ] || { echo "BACKUP_HEALTH status=BLOCKED reason=NO_SHA256_MANIFEST"; exit 1; }

(cd "$(dirname "$latest")" && sha256sum -c "$(basename "$manifest")")
docker exec agm-postgres pg_restore --list "$latest" >/dev/null 2>&1 || {
  echo "BACKUP_HEALTH status=BLOCKED reason=INVALID_DUMP"
  exit 1
}

age_seconds=$(($(date -u +%s) - $(date -u -r "$latest" +%s)))
[ "$age_seconds" -le 129600 ] || {
  echo "BACKUP_HEALTH status=BLOCKED reason=STALE_DUMP"
  exit 1
}

printf 'BACKUP_HEALTH status=PASS latest=%s ageSeconds=%s\n' "$(basename "$latest")" "$age_seconds"
