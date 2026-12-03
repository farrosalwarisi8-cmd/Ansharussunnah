#!/usr/bin/env bash
# deploy/backup/restore-test.sh
#
# UJI RESTORE ke database STAGING/LOKAL. Skrip ini menolak berjalan bila
# RESTORE_DATABASE_URL sama dengan DIRECT_URL (production) atau bila
# ALLOW_RESTORE bukan "yes".
#
# Pemakaian:
#   sudo ALLOW_RESTORE=yes \
#     RESTORE_DATABASE_URL='postgresql://...staging...' \
#     DIRECT_URL='postgresql://...production...' \
#     ./restore-test.sh /var/backups/ansharussunnah/ansharussunnah-XXXX.dump
#
# PERINGATAN: pg_restore --clean akan MENGHAPUS objek di database tujuan.
# Jangan pernah arahkan ke production.

set -euo pipefail
umask 077

dump="${1:-}"
if [[ -z "$dump" || ! -r "$dump" ]]; then
  echo "usage: $0 <file.dump>" >&2
  exit 2
fi

if [[ "${ALLOW_RESTORE:-}" != "yes" ]]; then
  echo "[restore] tolak: set ALLOW_RESTORE=yes untuk konfirmasi" >&2
  exit 1
fi

: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL (staging/lokal) wajib diset}"

if [[ -n "${DIRECT_URL:-}" && "$RESTORE_DATABASE_URL" == "$DIRECT_URL" ]]; then
  echo "[restore] tolak: RESTORE_DATABASE_URL sama dengan DIRECT_URL (production)" >&2
  exit 1
fi

echo "[restore] $(date -Is) uji restore $dump"
pg_restore \
  --dbname="$RESTORE_DATABASE_URL" \
  --clean --if-exists \
  --no-owner --no-privileges \
  --exit-on-error \
  "$dump"

echo "[restore] sanity check"
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "SELECT 'users' AS tabel, count(*) FROM users
   UNION ALL SELECT 'siswa', count(*) FROM siswas
   UNION ALL SELECT 'pendaftaran', count(*) FROM pendaftarans;"

echo "[restore] OK — verifikasi aplikasi terhadap DB staging sebelum menyatakan backup sah."
