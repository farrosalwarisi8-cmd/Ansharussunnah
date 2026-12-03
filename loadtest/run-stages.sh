#!/usr/bin/env bash
# loadtest/run-stages.sh
#
# Jalankan skenario k6 bertahap (default 50, 100, 250, 500 VU) dan simpan
# ringkasan JSON per tahap. Hentikan otomatis bila error rate melewati batas?
# Tidak — k6 tetap menyelesaikan tahap; evaluasi manual dari JSON.
#
# Pemakaian:
#   export BASE_URL=https://staging.example.com
#   export SUPABASE_URL=https://xxxx.supabase.co
#   export SUPABASE_ANON_KEY=...
#   export TEST_EMAILS="siswa1@example.com,siswa2@example.com,..."
#   export TEST_PASSWORD=...
#   ./loadtest/run-stages.sh dashboard
#   STAGES="50 100 250 500" DURATION=5m ./loadtest/run-stages.sh dashboard
#
# Untuk skenario action, set juga UJIAN_ID/ACTION_* (lihat README).

set -euo pipefail

SCENARIO="${1:-dashboard}"
STAGES="${STAGES:-50 100 250 500}"
DURATION="${DURATION:-3m}"
OUT_DIR="${OUT_DIR:-loadtest/results}"
SLEEP_BETWEEN="${SLEEP_BETWEEN:-30}"

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 belum terpasang. Lihat loadtest/README.md." >&2
  exit 1
fi

: "${BASE_URL:?BASE_URL belum diset}"

mkdir -p "$OUT_DIR"

for vus in $STAGES; do
  out="$OUT_DIR/${SCENARIO}-${vus}vu.json"
  echo "== ${SCENARIO} | ${vus} VU | durasi ${DURATION} =="
  SCENARIO="$SCENARIO" VUS="$vus" DURATION="$DURATION" \
    k6 run --summary-export "$out" loadtest/k6/scenarios.js
  echo "   ringkasan: $out"
  echo "   jeda ${SLEEP_BETWEEN}s agar sistem kembali idle..."
  sleep "$SLEEP_BETWEEN"
done

echo "Selesai. Isi tabel hasil di docs/PLAN_MIGRASI_VPS.md."
