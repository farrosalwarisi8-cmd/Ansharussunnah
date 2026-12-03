#!/usr/bin/env bash
# deploy/backup/backup-storage.sh
#
# OPSIONAL: cadangkan isi Supabase Storage (bucket dokumen) ke bucket backup
# S3-compatible memakai rclone. Membutuhkan kredensial S3 Supabase.
#
# Konfigurasi rclone (sekali, di server):
#   rclone config create supabase_s3 s3 \
#     provider=Other \
#     endpoint='https://<PROJECT_REF>.storage.supabase.co/storage/v1/s3' \
#     region='<REGION>' \
#     access_key_id='<S3_ACCESS_KEY>' \
#     secret_access_key='<S3_SECRET_KEY>'
#   (Ambil Access Key di Supabase Dashboard > Storage > S3 Connection.)
#
# Isi /etc/ansharussunnah/backup.env:
#   STORAGE_REMOTE=supabase_s3
#   STORAGE_BUCKETS="dokumen-pendaftaran berkas-siswa materi tugas-siswa soal-ujian"
#   STORAGE_BACKUP_REMOTE=r2:ansharussunnah-backup/storage
#
# Catatan: rclone S3 ke Supabase memerlukan `--s3-no-check-bucket` dan
# mungkin perlu `--s3-chunk-size`. Uji dulu dengan `rclone lsd`.

set -euo pipefail
umask 077

ENV_FILE="${BACKUP_ENV_FILE:-/etc/ansharussunnah/backup.env}"
# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

: "${STORAGE_REMOTE:?STORAGE_REMOTE wajib diset}"
: "${STORAGE_BACKUP_REMOTE:?STORAGE_BACKUP_REMOTE wajib diset}"
: "${STORAGE_BUCKETS:?STORAGE_BUCKETS wajib diset}"

for bucket in $STORAGE_BUCKETS; do
  echo "[storage] $(date -Is) sync $bucket"
  rclone sync \
    "${STORAGE_REMOTE}:${bucket}" \
    "${STORAGE_BACKUP_REMOTE}/${bucket}" \
    --fast-list --transfers 8 --checkers 16 \
    --s3-no-check-bucket
done

echo "[storage] $(date -Is) OK"
