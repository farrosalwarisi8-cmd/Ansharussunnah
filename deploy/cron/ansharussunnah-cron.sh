#!/usr/bin/env bash
# deploy/cron/ansharussunnah-cron.sh
#
# Pemanggil cron sistem untuk route /api/cron/*. Setara dengan Vercel Cron,
# tetapi berjalan di VPS dengan zona waktu Asia/Jakarta (lihat crontab.txt).
#
# Pasang di server:
#   install -m 0755 ansharussunnah-cron.sh /opt/ansharussunnah/cron/
#   install -m 0600 /dev/null /etc/ansharussunnah/cron.env   # lalu isi
#
# Isi /etc/ansharussunnah/cron.env (JANGAN commit):
#   APP_URL=http://127.0.0.1:3000
#   CRON_SECRET=<sama dengan env aplikasi>
#
# Pemakaian: ansharussunnah-cron.sh {spp|tutup-ujian|bersihkan-token|email-outbox}

set -euo pipefail

ENV_FILE="${CRON_ENV_FILE:-/etc/ansharussunnah/cron.env}"
if [[ ! -r "$ENV_FILE" ]]; then
  echo "[cron] env file tidak ditemukan/tidak terbaca: $ENV_FILE" >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

APP_URL="${APP_URL:-http://127.0.0.1:3000}"
: "${CRON_SECRET:?CRON_SECRET belum diset di $ENV_FILE}"

case "${1:-}" in
  spp)              path="/api/cron/spp" ;;
  tutup-ujian)      path="/api/cron/tutup-ujian" ;;
  bersihkan-token)  path="/api/cron/bersihkan-token" ;;
  email-outbox)     path="/api/cron/proses-email-outbox" ;;
  *)
    echo "usage: $0 {spp|tutup-ujian|bersihkan-token|email-outbox}" >&2
    exit 2
    ;;
esac

# -f: gagal (exit != 0) pada HTTP >= 400 agar cron mencatat kegagalan.
# -sS: senyap kecuali error. --max-time mencegah cron menggantung.
curl --fail --silent --show-error --max-time 120 \
  -H "Authorization: Bearer ${CRON_SECRET}" \
  "${APP_URL}${path}" >/dev/null

echo "[cron] $(date -Is) OK ${path}"
