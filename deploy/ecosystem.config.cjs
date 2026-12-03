// deploy/ecosystem.config.cjs
//
// PM2 untuk Next.js `output: "standalone"` di VPS.
//
// Prasyarat di server:
//   - File env rahasia: /etc/ansharussunnah/app.env (chmod 600, owner deploy)
//   - Direktori log:   /var/log/ansharussunnah (owner deploy)
//   - Rilis aktif:     /var/www/ansharussunnah/current -> releases/<sha>
//
// Pemakaian:
//   APP_DIR=/var/www/ansharussunnah/current \
//   pm2 start deploy/ecosystem.config.cjs
//   pm2 reload deploy/ecosystem.config.cjs --update-env
//
// Catatan mode:
//   - Default `cluster` + 2 instance berbagi PORT 3000 (Node cluster).
//     Nginx cukup satu upstream 127.0.0.1:3000.
//   - Bila hasil ukur menunjukkan masalah pada cluster mode, ganti ke
//     `fork` + 2 proses dengan PORT berbeda (3000 & 3001) dan tambahkan
//     dua `server` di upstream Nginx. Lihat docs/PLAN_MIGRASI_VPS.md.

const path = require("node:path")

// Muat env rahasia SEBELUM PM2 membaca process.env. Jangan pernah commit file ini.
require("dotenv").config({
  path: process.env.APP_ENV_FILE || "/etc/ansharussunnah/app.env",
})

const PORT = process.env.PORT || "3000"
const INSTANCES = Number.parseInt(process.env.PM2_INSTANCES || "2", 10)

module.exports = {
  apps: [
    {
      name: "ansharussunnah",
      script: ".next/standalone/server.js",
      cwd: process.env.APP_DIR || "/var/www/ansharussunnah/current",
      instances: Number.isFinite(INSTANCES) && INSTANCES > 0 ? INSTANCES : 2,
      exec_mode: "cluster",
      autorestart: true,
      watch: false,
      // 8 GB RAM, 2 vCPU: beri headroom; restart bila satu proses bocor.
      max_memory_restart: process.env.PM2_MAX_MEMORY || "1500M",
      kill_timeout: 8000,
      listen_timeout: 15000,
      min_uptime: "20s",
      max_restarts: 10,
      restart_delay: 2000,
      time: true,
      merge_logs: true,
      out_file: "/var/log/ansharussunnah/out.log",
      error_file: "/var/log/ansharussunnah/error.log",
      env: {
        NODE_ENV: "production",
        PORT,
        // Bind ke loopback; Nginx berada di host yang sama.
        // Jika Nginx di host lain, set HOSTNAME_BIND=0.0.0.0 (dan pakai firewall).
        HOSTNAME: process.env.HOSTNAME_BIND || "127.0.0.1",
      },
    },
  ],
}
