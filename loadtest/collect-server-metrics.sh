#!/usr/bin/env bash
# loadtest/collect-server-metrics.sh
#
# Dijalankan DI VPS selama uji beban, mencatat CPU, RAM, dan jumlah koneksi
# Postgres ke file CSV. Jalankan di terminal terpisah sebelum run-stages.sh,
# hentikan dengan Ctrl-C setelah selesai.
#
# Pemakaian:
#   DIRECT_URL='postgresql://...' ./collect-server-metrics.sh /tmp/metrics.csv
#
# Catatan: DIRECT_URL hanya dibaca oleh psql; jangan echo nilainya.

set -euo pipefail
umask 077

OUT="${1:-/tmp/ansharussunnah-metrics.csv}"
: "${DIRECT_URL:?DIRECT_URL wajib diset (koneksi direct/session)}"

if [[ ! -f "$OUT" ]]; then
  echo "timestamp,cpu_percent,ram_used_mb,db_connections" > "$OUT"
fi

echo "Menulis metrik ke $OUT setiap 2 detik. Ctrl-C untuk berhenti."

while true; do
  ts="$(date -Is)"
  # CPU terpakai = 100 - idle (snapshot top)
  cpu="$(top -bn1 | awk '/Cpu\\(s\\)/ {printf "%.1f", 100-$8; exit}')"
  ram="$(free -m | awk '/Mem:/ {print $3}')"
  db="$(psql "$DIRECT_URL" -tAc \
    "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()" \
    2>/dev/null || echo "NA")"
  echo "$ts,$cpu,$ram,$db" >> "$OUT"
  sleep 2
done
