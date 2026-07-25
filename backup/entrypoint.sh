#!/bin/sh
# Sleep until the next scheduled run, then back up. A plain loop rather than cron
# so the container's logs are the backup's logs.
set -eu

RUN_AT="${BACKUP_AT_HOUR_UTC:-2}"   # hour of day, UTC

echo "[backup] scheduler started — nightly at ${RUN_AT}:00 UTC"

# Optional immediate run, useful for the first restore drill.
if [ "${BACKUP_ON_START:-false}" = "true" ]; then
    /usr/local/bin/backup.sh || echo "[backup] initial run failed"
fi

while true; do
    NOW_H=$(date -u +%-H)
    NOW_M=$(date -u +%-M)
    # Seconds until the next occurrence of RUN_AT:00 UTC.
    SECS=$(( ( (RUN_AT - NOW_H + 24) % 24 ) * 3600 - NOW_M * 60 ))
    [ "$SECS" -le 0 ] && SECS=$(( SECS + 86400 ))
    echo "[backup] sleeping ${SECS}s until next run"
    sleep "$SECS"
    /usr/local/bin/backup.sh || echo "[backup] run failed; will retry tomorrow"
done
