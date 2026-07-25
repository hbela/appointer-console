#!/bin/sh
# Nightly encrypted pg_dump → Hetzner Storage Box, with a healthchecks.io
# dead-man's switch (PRD §10.4). Mirrors the companion repo's backup pattern.
#
# A backup that has never been restored is not a backup — see the restore drill
# in docs/DEPLOYMENT.md.
set -eu

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE="appointer-console-${TIMESTAMP}.sql.gz"
ENCRYPTED="${ARCHIVE}.gpg"
WORKDIR="/tmp/backup"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

log() { echo "[backup $(date -u +%H:%M:%S)] $*"; }

ping_hc() {
    # $1: "" for success, "/fail" or "/start" for the other endpoints.
    [ -n "${HEALTHCHECK_URL:-}" ] || return 0
    wget -qO- --timeout=10 "${HEALTHCHECK_URL}$1" >/dev/null 2>&1 || true
}

fail() {
    log "FAILED: $*"
    ping_hc "/fail"
    exit 1
}

mkdir -p "$WORKDIR"
cd "$WORKDIR"
ping_hc "/start"

# ── Dump ─────────────────────────────────────────────────────────────────────
log "Dumping database…"
pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$ARCHIVE" \
    || fail "pg_dump failed"

SIZE=$(wc -c < "$ARCHIVE")
[ "$SIZE" -gt 1000 ] || fail "dump suspiciously small (${SIZE} bytes)"
log "Dump complete (${SIZE} bytes)"

# ── Encrypt ──────────────────────────────────────────────────────────────────
# Symmetric, passphrase from the environment. Without BACKUP_PASSPHRASE we refuse
# to upload: an unencrypted off-site dump is not acceptable.
[ -n "${BACKUP_PASSPHRASE:-}" ] || fail "BACKUP_PASSPHRASE is not set"

log "Encrypting…"
echo "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet \
    --passphrase-fd 0 --symmetric --cipher-algo AES256 \
    -o "$ENCRYPTED" "$ARCHIVE" || fail "encryption failed"
rm -f "$ARCHIVE"

# ── Upload ───────────────────────────────────────────────────────────────────
if [ -n "${STORAGE_BOX_HOST:-}" ] && [ -n "${STORAGE_BOX_USER:-}" ]; then
    log "Uploading to Storage Box…"
    REMOTE_DIR="${STORAGE_BOX_PATH:-./backups/appointer-console}"

    # Key-based auth; the key is mounted read-only into the container.
    SSH_OPTS="-i /keys/id_ed25519 -o StrictHostKeyChecking=accept-new -p ${STORAGE_BOX_PORT:-23}"

    # shellcheck disable=SC2086
    sftp $SSH_OPTS "${STORAGE_BOX_USER}@${STORAGE_BOX_HOST}" <<EOF || fail "upload failed"
-mkdir ${REMOTE_DIR}
cd ${REMOTE_DIR}
put ${ENCRYPTED}
bye
EOF
    log "Uploaded ${ENCRYPTED}"

    # Prune remote archives older than the retention window.
    CUTOFF=$(date -u -d "-${RETENTION_DAYS} days" +%Y%m%d 2>/dev/null || true)
    if [ -n "$CUTOFF" ]; then
        # shellcheck disable=SC2086
        OLD=$(sftp $SSH_OPTS "${STORAGE_BOX_USER}@${STORAGE_BOX_HOST}" <<EOF 2>/dev/null | awk '/appointer-console-/ {print $NF}'
cd ${REMOTE_DIR}
ls -1
bye
EOF
)
        for f in $OLD; do
            base=$(basename "$f")
            stamp=$(echo "$base" | sed -n 's/appointer-console-\([0-9]\{8\}\)T.*/\1/p')
            [ -n "$stamp" ] || continue
            if [ "$stamp" -lt "$CUTOFF" ]; then
                log "Pruning old backup $base"
                # shellcheck disable=SC2086
                sftp $SSH_OPTS "${STORAGE_BOX_USER}@${STORAGE_BOX_HOST}" <<EOF >/dev/null 2>&1 || true
cd ${REMOTE_DIR}
rm ${base}
bye
EOF
            fi
        done
    fi
else
    log "No Storage Box configured — keeping ${ENCRYPTED} in the local volume only."
    mkdir -p /backups
    cp "$ENCRYPTED" /backups/
fi

rm -f "$ENCRYPTED"
ping_hc ""
log "Backup complete."
