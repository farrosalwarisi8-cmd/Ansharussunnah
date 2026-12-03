#!/usr/bin/env bash
# deploy/backup/backup-db.sh
#
# Backup logis Postgres (Supabase) dengan pg_dump, lalu unggah ke bucket
# S3-compatible via rclone. TIDAK menyentuh database production selain READ.
#
# Pasang di server:
#   install -m 0755 backup-db.sh /opt/ansharussunnah/backup/
#   install -m 0600 /dev/null /etc/ansharussunnah/backup.env   # lalu isi
#
# Isi /etc/ansharussunnah/backup.env (JANGAN commit):
#   # Gunakan koneksi DIRECT (port 5432) atau session pooler — BUKAN
#   # transaction pooler (pgbouncer 6543), karena pg_dump butuh sesi.
#   DIRECT_URL=postgresql://...
#   BACKUP_DIR=/var/backups/ansharussunnah
#   RETENTION_DAYS=14
#   RCLONE_REMOTE=r2:ansharussunnah-backup/postgres
#
# Jadwal (contoh, /etc/cron.d/ansharussunnah-backup):
#   15 2 * * * root /opt/ansharussunnah/backup/backup-db.sh >> /var/log/ansharussunnah/backup.log 2>&1

set -euo pipefail
umask 077

ENV_FILE="${BACKUP_ENV_FILE:-/etc/ansharussunnah/backup.env}"
if [[ ! -r "$ENV_FILE" ]]; then
  echo "[backup] env file tidak ditemukan/tidak terbaca: $ENV_FILE" >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

: "${DIRECT_URL:?DIRECT_URL belum diset di $ENV_FILE}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/ansharussunnah}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$BACKUP_DIR/ansharussunnah-$stamp.dump"

echo "[backup] $(date -Is) mulai pg_dump -> $out"
# Jangan pernah `echo "$DIRECT_URL"` — berisi kredensial.
pg_dump \
  --dbname="$DIRECT_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$out"

# Verifikasi dump bisa dibaca (daftar isi) sebelum dianggap sukses.
pg_restore --list "$out" >/dev/null
size="$(stat -c %s "$out")"
echo "[backup] selesai: $out (${size} bytes)"

# Retensi lokal.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'ansharussunnah-*.dump' \
  -mtime "+${RETENTION_DAYS}" -print -delete

if [[ -n "$RCLONE_REMOTE" ]]; then
  echo "[backup] unggah ke $RCLONE_REMOTE"
  rclone copy "$out" "$RCLONE_REMOTE" --checksum --immutable
else
  echo "[backup] RCLONE_REMOTE kosong — backup hanya lokal"
fi

echo "[backup] $(date -Is) OK"
