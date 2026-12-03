# Rencana Migrasi VPS — Sistem Pendaftaran & LMS Ansharussunnah

Status dokumen: **audit + perubahan kode + konfigurasi deploy selesai**.
Pengukuran beban **belum dijalankan** karena sesi ini tidak memiliki akses ke
staging/kredensial. Bagian hasil ukur sengaja dikosongkan (bukan angka karangan).

Terakhir diperbarui: 2026-12-03

---

## 0. Ringkasan keputusan

| Area | Sebelum | Sesudah | Bukti |
|---|---|---|---|
| Pool Prisma di VPS | `connection_limit=1` saat `pgbouncer=true` (desain serverless) | default **10**/instance, bisa diatur env | `src/lib/prisma-datasource.ts`, 9 tes |
| Index duplikat | 24 index otomatis duplikat | dihapus (migration + schema) | `prisma/migrations/20261203000000_drop_duplicate_indexes` |
| Submit ujian 30 soal | 30 `upsert` + 1 `update` = **31 statement** | `deleteMany` + `createMany` + `update` = **3 statement** | `src/actions/ujian.ts` |
| Query soal saat mulai ujian | join soal+opsi per siswa | cache Redis per ujian (TTL 60 dtk) + invalidasi | `getSoalSiswaCached` |
| Over-fetch saat grading | semua kolom soal & opsi | hanya `id, tipe, bobot, opsi(id, benar)` | `src/actions/ujian.ts` |
| Cron | Vercel Cron UTC | cron sistem, `Asia/Jakarta` | `deploy/cron/` |
| Artefak Vercel | CSP mengizinkan `va.vercel-scripts.com` | dihapus | `next.config.ts` |
| Deployment | Vercel | PM2 2 instance + Nginx + GH Actions | `deploy/`, `.github/workflows/deploy-vps.yml` |
| Backup | tidak ada | `pg_dump` + rclone + uji restore | `deploy/backup/` |

Tes: **939 lulus / 66 file** (`npm test`), `npx tsc --noEmit` bersih,
`npx prisma validate` valid.

---

## 1. Batasan & metode

- Audit awal **read-only**. Tidak ada koneksi ke database production, tidak ada
  migrasi/seed dijalankan. Migrasi index hanya ditulis sebagai file.
- Tidak ada secret yang dicetak/ditulis. `.env` tidak dibaca isinya; daftar
  variabel diambil dari `.env.example` (nama saja).
- Setiap perubahan kecil dipisah per topik (lihat §3).
- Klaim "sebelum/sesudah" untuk query bersifat **analitis dari kode**, bukan
  hasil profiling runtime. Angka runtime harus diisi lewat §4.

---

## 2. Temuan audit (diverifikasi)

### 2.1 Pool Prisma menyerialkan query di VPS

**Bukti:** `src/lib/prisma.ts` (sebelum perubahan) menetapkan
`connection_limit=1` bila `pgbouncer=true`, dengan komentar eksplisit "desain
serverless (Vercel)". Di VPS, proses Node hidup lama dan menangani banyak
request paralel; limit 1 membuat semua query dalam satu instance mengantre.

**Perubahan:** logika dipindah ke `src/lib/prisma-datasource.ts` (fungsi murni,
teruji):

| Lingkungan | Pooler (`pgbouncer=true`) | Direct |
|---|---|---|
| Serverless (`VERCEL` terisi) | 1 (dipertahankan) | 5 (dipertahankan) |
| VPS (tanpa `VERCEL`) | **10** | **10** |

Override: `PRISMA_CONNECTION_LIMIT`, `PRISMA_POOL_TIMEOUT`. Parameter yang sudah
tertulis di `DATABASE_URL` selalu menang.

**Anggaran koneksi:** PM2 2 instance × 10 = **20** koneksi ke Supabase. Pastikan
di bawah batas pool Supabase (lihat §8). Jika hasil ukur menunjukkan antrean
(`P2024`/`pool_timeout`), naikkan bertahap, jangan lompat.

### 2.2 Cron UTC → Asia/Jakarta

`vercel.json` (sebelum) memakai UTC. Pemetaan ke WIB (UTC+7):

| Job | Vercel (UTC) | Cron sistem (WIB) | Catatan |
|---|---|---|---|
| `spp` | `0 1 1 * *` | `0 8 1 * *` | tanggal 1, 08:00 WIB |
| `tutup-ujian` | `0 1 * * *` | `0 8 * * *` | harian, 08:00 WIB |
| `bersihkan-token` | `30 2 * * *` | `30 9 * * *` | harian, 09:30 WIB |
| `proses-email-outbox` | tidak terjadwal | `*/2 * * * *` | tiap 2 menit (route sudah ada) |

File: `deploy/cron/crontab.txt`, `deploy/cron/ansharussunnah-cron.sh`.
Rekomendasi: set `timedatectl set-timezone Asia/Jakarta` **dan** `CRON_TZ`.

### 2.3 Index duplikat / redundan

**Duplikat persis** (kolom & urutan sama; satu otomatis, satu ber-nama
eksplisit). 24 index otomatis dihapus, index ber-nama dipertahankan:

| Model | Index dihapus (otomatis) | Dipertahankan |
|---|---|---|
| Siswa | `siswas_kelas_id_idx` | `idx_siswas_kelas` |
| ParentStudent | `parent_students_siswa_id_idx` | `idx_parent_students_siswa` |
| MataPelajaran | `mata_pelajarans_jenjang_id_idx` | `idx_mapel_jenjang` |
| Kelas | `kelas_jenjang_id_idx` | `idx_kelas_jenjang` |
| GuruKelas | `guru_kelas_kelas_id_idx`, `guru_kelas_guru_id_idx` | `idx_guru_kelas_kelas`, `idx_guru_kelas_guru` |
| Pendaftaran | `pendaftarans_status_idx` | `idx_pendaftaran_status` |
| PasswordResetToken | `password_reset_tokens_expired_at_idx` | `idx_reset_token_expired` |
| MateriPembelajaran | `materi_pembelajarans_periode_ajaran_id_idx` | `idx_materi_periode` |
| Ujian | `ujians_periode_ajaran_id_idx` | `idx_ujian_periode` |
| SoalUjian | `soal_ujians_ujian_id_idx` | `idx_soal_ujian` |
| OpsiJawaban | `opsi_jawabans_soal_id_idx` | `idx_opsi_soal` |
| PengerjaanUjian | `pengerjaan_ujians_siswa_id_idx`, `pengerjaan_ujians_status_idx` | `idx_pengerjaan_siswa`, `idx_pengerjaan_status` |
| JawabanSiswa | `jawaban_siswas_pengerjaan_id_idx`, `jawaban_siswas_soal_id_idx` | `idx_jawaban_pengerjaan`, `idx_jawaban_soal` |
| PengumpulanTugas | `pengumpulan_tugas_siswa_id_idx` | `idx_pengumpulan_siswa` |
| Absensi | `absensis_periode_ajaran_id_idx` | `idx_absensi_periode` |
| PembayaranSiswa | `pembayaran_siswas_tagihan_id_idx`, `pembayaran_siswas_tanggal_bayar_idx` | `idx_pembayaran_tagihan`, `idx_pembayaran_tanggal` |
| TransaksiKeuangan | `transaksi_keuangans_tanggal_idx`, `transaksi_keuangans_kategori_id_idx` | `idx_transaksi_tanggal`, `idx_transaksi_kategori` |
| LoginAudit | `login_audits_created_at_idx` | `idx_login_audit_created` |
| RiwayatKelasSiswa | `riwayat_kelas_siswas_periode_ajaran_id_idx` | `idx_riwayat_kelas_periode` |

**Dampak tulis (analitis):** setiap INSERT/UPDATE memelihara semua index.
Contoh `jawaban_siswas`: 6 index → 4 index (PK, unique, dua index bernama).
Untuk `createMany` 30 baris saat submit, ini memangkas ±60 update index.

**Kandidat redundan (BELUM dihapus):** index yang kolom depannya sudah dicakup
unique/composite — `idx_parent_students_ortu`, `idx_pendaftaran_status`,
`idx_absensi_kelas`, `idx_absensi_siswa`, `idx_login_audit_email`,
`idx_riwayat_kelas_siswa`, `idx_reset_token_user`, `idx_materi_kelas`,
`idx_ujian_kelas`, `idx_ujian_status`, `idx_tugas_kelas`, `idx_nilai_siswa`,
`idx_tagihan_siswa`, `idx_tagihan_status`, `idx_notifikasi_user`.
Jangan drop tanpa cek `idx_scan` (lihat
`docs/sql/drop_redundant_prefix_indexes_optional.sql`).

**Verifikasi duplikat di DB** (read-only):

```sql
SELECT a.relname AS tabel, a.indexrelname AS index_a, b.indexrelname AS index_b
FROM pg_stat_user_indexes a
JOIN pg_index ia ON ia.indexrelid = a.indexrelid
JOIN pg_stat_user_indexes b ON a.relid = b.relid AND a.indexrelid < b.indexrelid
JOIN pg_index ib ON ib.indexrelid = b.indexrelid
WHERE ia.indkey::text = ib.indkey::text
  AND ia.indisunique = ib.indisunique
  AND a.indexrelname <> b.indexrelname
ORDER BY tabel, index_a;
```

Rollback index: `docs/sql/recreate_dropped_duplicate_indexes_rollback.sql`.

### 2.4 Middleware memanggil `getUser()` per request terlindungi

**Bukti:** `src/middleware.ts` memanggil `supabase.auth.getUser()` untuk route
terlindungi. `getCurrentUser` memakai header `x-opencode-auth-user-id` hasil
middleware sehingga **tidak** memanggil `getUser()` dua kali (sudah optimal di
sisi aplikasi).

**Dampak:** satu round-trip ke Supabase Auth per request terlindungi
(perkiraan 30–150 ms tergantung region). Ini keputusan keamanan, bukan bug.
**Belum diubah** karena belum ada bukti ukur bahwa ini mendominasi p95.
Opsi bila terbukti: cache hasil validasi di Redis per access-token hash dengan
TTL pendek (15–30 dtk). Risiko: pencabutan sesi tertunda. Butuh keputusan
manusia (§8).

### 2.5 Lighthouse report mengukur halaman login Vercel

**Bukti:** `lighthouse-report.json`:
`requestedUrl` = preview Vercel, `finalDisplayedUrl` =
`https://vercel.com/login?next=...` (SSO Vercel). Jadi laporan itu **bukan**
baseline aplikasi. Jangan dipakai untuk membandingkan VPS.

### 2.6 N+1 & include berlebihan

| Lokasi | Temuan | Status |
|---|---|---|
| `ujian.ts` `submitPengerjaanUjian` | 30 `upsert` per submit | **diperbaiki** → `deleteMany` + `createMany` (3 statement) |
| `ujian.ts` `submitPengerjaanUjian` | memuat seluruh kolom soal/opsi | **diperbaiki** → select minimal |
| `ujian.ts` `mulaiPengerjaanUjian` | join soal+opsi per siswa | **diperbaiki** → cache Redis per ujian |
| `ujian.ts` `tutupPengerjaanUjianKedaluwarsa` | per sesi × per soal `findUnique`+`create` | **belum** (cron harian, bukan jalur panas) |
| `tugas.ts` `inputNilaiTugasManual` | loop `upsert` per siswa | **belum** (aksi guru, N≈30) |
| `tugas.ts` `getRekapPengumpulanTugas` | 2 `findMany` + map | sudah efisien |
| `dashboard.ts` | `for` hanya mengolah data yang sudah diambil; guru memakai `Promise.all` | sudah efisien |
| `rekap-nilai.ts` | query batch + map | sudah efisien |
| `akuntansi.ts` `generateTagihanSppInternal` | sudah `createMany` + `skipDuplicates` | sudah efisien |
| `akuntansi.ts` `simpanSebagaiSppKhusus` | `$transaction` berisi N `updateMany` | **belum** (frekuensi rendah) |

### 2.7 Inventaris fitur khusus Vercel

| Fitur | Lokasi | Status di VPS |
|---|---|---|
| Cron | `vercel.json` (3 job) | diganti cron sistem (§2.2) |
| `va.vercel-scripts.com` | CSP `next.config.ts` | dihapus (tidak ada dependency `@vercel/analytics`) |
| `process.env.VERCEL` | `prisma-datasource.ts` | hanya mengaktifkan perilaku serverless; di VPS tidak diset |
| Runtime edge | tidak ditemukan | semua route cron `runtime="nodejs"` |
| Image optimizer | `next.config.ts` (`images.formats`) | tetap Next, butuh `sharp` di standalone (disalin di workflow) |
| `output: "standalone"` | `next.config.ts` | sudah aktif — cocok untuk VPS |
| Sentry | `@sentry/nextjs` | vendor-neutral, tetap jalan |
| `.vercel` | `.gitignore` | tidak relevan |

---

## 3. Perubahan kode (commit kecil per topik)

1. `feat(pendaftaran): hapus input pas foto, sisakan KK & akta lahir`
2. `perf(prisma): pool koneksi adaptif VPS (default 10) + override env`
3. `perf(db): hapus 24 index duplikat + migration DROP INDEX aman`
4. `perf(ujian): cache soal per ujian + createMany saat submit`
5. `perf(ujian): select kolom minimal saat grading submit`
6. `chore(csp): hapus allowlist va.vercel-scripts (tidak dipakai)`
7. `docs(vps): rencana migrasi, load test, konfigurasi deploy & backup`
8. `fix(deploy): parser env tanpa dotenv agar config PM2 portabel`
9. `test(ujian): verifikasi cache soal tanpa bocor kunci jawaban`

**Tes yang diubah/ditambah:**

- `src/lib/prisma-datasource.test.ts` (9 tes): VPS vs serverless, override env,
  URL tak valid, parameter URL menang.
- `src/actions/ujian-pengerjaan.test.ts`: submit sekarang diuji memakai
  `deleteMany` + `createMany` (bukan `upsert`), termasuk panjang data.
- `src/actions/ujian-mulai-cache.test.ts` (3 tes): soal diambil via `cachedJson`
  dengan key `ujian:soal:siswa:<id>`; `select` tidak memuat `benar`/`kunciEsai`;
  dua kali mulai ujian hanya menembak DB soal sekali.
- `src/actions/upload-dokumen.test.ts`: disesuaikan dengan penghapusan foto.

Perintah verifikasi: `npm test` → 939 lulus; `npx tsc --noEmit` → bersih;
`npx prisma validate` → valid.

---

## 4. Pengukuran beban (B) — belum dijalankan

> Tidak ada akses ke staging dari sesi ini. Skrip siap; angka di bawah **wajib
> diisi** setelah dijalankan. Jangan memakai angka placeholder untuk klaim.

### 4.1 Skrip

- `loadtest/k6/scenarios.js` — skenario `login`, `dashboard`, `exam_start`,
  `exam_submit`, `tugas_submit`.
- `loadtest/k6/lib/auth.js` — login Supabase + cookie `@supabase/ssr`
  (`base64-` + base64url, chunk 3180) atau `COOKIE` dari browser.
- `loadtest/run-stages.sh` — bertahap 50/100/250/500 VU, simpan JSON.
- `loadtest/collect-server-metrics.sh` — CPU, RAM, koneksi DB tiap 2 dtk.

Cara pakai lengkap: `loadtest/README.md`.

### 4.2 Protokol

1. Hangatkan aplikasi (1 menit, 10 VU) agar JIT/Prisma pool stabil.
2. Jalankan `dashboard` 50 → 100 → 250 → 500 VU, masing-masing 3–5 menit,
   jeda 30–60 dtk.
3. Jalankan `exam_start` dan `exam_submit` dengan 1 iterasi/VU (butuh akun
   siswa terpisah; lihat catatan rate limit).
4. Catat CPU/RAM/koneksi DB selama tiap tahap.
5. Hentikan kenaikan saat p95 > 800 ms, error > 1%, CPU > 80%, atau koneksi DB
   > 70% batas. Titik terakhir yang sehat = kapasitas aman.

### 4.3 Tabel hasil (isi setelah uji)

| Skenario | VU | p50 (ms) | p95 (ms) | p99 (ms) | Error % | CPU % | RAM (MB) | Koneksi DB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| dashboard | 50 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| dashboard | 100 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| dashboard | 250 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| dashboard | 500 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| exam_start | 50 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| exam_submit | 50 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| tugas_submit | 50 | TBD | TBD | TBD | TBD | TBD | TBD | TBD |

### 4.4 Catatan validitas

- **Rate limit** per IP tetap aktif (`submit-ujian` 5/menit, `submit-tugas`
  10/5 menit). Dari satu IP, submit ke-6 akan ditolak. Gunakan
  `BASE_URL=http://IP_VPS:3000` + `SPOOF_IP=1` (langsung ke app, tanpa Nginx)
  atau sumber IP terdistribusi. Lihat `loadtest/README.md` §5.
- `SPOOF_IP` tidak bekerja lewat Nginx (Nginx menambahkan IP asli di kanan XFF).
- Server Action ID berubah setiap build; ambil ulang dari DevTools.
- Uji `exam_submit` memakai `soalId` palsu; grading menganggapnya salah, tetapi
  tetap menulis 30 baris jawaban — cukup untuk mengukur jalur tulis.

---

## 5. Deployment (D)

### 5.1 Provisi VPS Ubuntu 24.04 (2 vCPU / 8 GB)

```bash
# Node 22 LTS + tools
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx postgresql-client rclone curl
sudo npm i -g pm2

# User deploy (tanpa login password)
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/ansharussunnah/{releases,shared,incoming}
sudo mkdir -p /var/log/ansharussunnah /etc/ansharussunnah
sudo chown -R deploy:deploy /var/www/ansharussunnah /var/log/ansharussunnah
sudo chmod 700 /etc/ansharussunnah

# Zona waktu
sudo timedatectl set-timezone Asia/Jakarta

# PM2 autostart saat boot
pm2 startup systemd -u deploy --hp /home/deploy
```

### 5.2 Env & rahasia

```bash
sudo -u deploy install -m 0600 /dev/null /etc/ansharussunnah/app.env
sudo -u deploy nano /etc/ansharussunnah/app.env      # isi dari deploy/app.env.example
sudo -u deploy install -m 0600 /dev/null /etc/ansharussunnah/cron.env
sudo -u deploy nano /etc/ansharussunnah/cron.env     # APP_URL + CRON_SECRET
sudo -u deploy install -m 0600 /dev/null /etc/ansharussunnah/backup.env
sudo -u deploy nano /etc/ansharussunnah/backup.env   # DIRECT_URL + RCLONE_REMOTE
```

Jangan pernah commit file-file ini.

### 5.3 Nginx + TLS

```bash
sudo cp deploy/nginx/ansharussunnah.conf /etc/nginx/sites-available/ansharussunnah.conf
# ganti DOMAIN, lalu:
sudo ln -s /etc/nginx/sites-available/ansharussunnah.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d DOMAIN
```

### 5.4 Cron sistem

```bash
sudo install -m 0755 deploy/cron/ansharussunnah-cron.sh /opt/ansharussunnah/cron/
sudo install -m 0644 deploy/cron/crontab.txt /etc/cron.d/ansharussunnah
sudo systemctl restart cron
```

### 5.5 GitHub Actions (build di CI, deploy standalone)

Workflow: `.github/workflows/deploy-vps.yml`.

Secret yang dibutuhkan:

| Secret | Isi |
|---|---|
| `SSH_HOST`, `SSH_USER`, `SSH_PORT`, `SSH_PRIVATE_KEY` | akses deploy |
| `SSH_KNOWN_HOSTS` | opsional (pin host key; lebih aman) |
| `DEPLOY_PATH` | `/var/www/ansharussunnah` |
| `BUILD_DATABASE_URL`, `BUILD_DIRECT_URL` | **staging/read-only**, bukan production |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | publik |
| `SENTRY_*` | opsional |

Alur: build → susun `artifact/app` (standalone + `.next/static` + `public` +
`prisma` + binary Prisma/sharp) → rsync → ekstrak ke `releases/<sha>` → tukar
symlink `current` → `pm2 startOrReload` → health check
`/api/auth/health` → simpan 5 rilis terakhir.

**Migrasi DB tidak dijalankan otomatis.** Prosedur manual:

```bash
# 1) Staging dulu
DATABASE_URL=...staging... DIRECT_URL=...staging... npx prisma migrate deploy

# 2) Verifikasi aplikasi + query index di staging
# 3) Production (dengan persetujuan manusia, di jendela maintenance)
DATABASE_URL=...prod... DIRECT_URL=...prod... npx prisma migrate deploy
```

### 5.6 Backup & uji restore

```bash
sudo install -m 0755 deploy/backup/*.sh /opt/ansharussunnah/backup/
# cron contoh:
# 15 2 * * * root /opt/ansharussunnah/backup/backup-db.sh >> /var/log/ansharussunnah/backup.log 2>&1
```

- `backup-db.sh`: `pg_dump` custom format + verifikasi `pg_restore --list` +
  retensi lokal + `rclone copy` ke bucket.
- `restore-test.sh`: menolak jika target = `DIRECT_URL` (production), wajib
  `ALLOW_RESTORE=yes`, lalu `pg_restore` + sanity query.
- `backup-storage.sh` (opsional): `rclone sync` bucket Supabase Storage; butuh
  kredensial S3 Supabase (keputusan manusia).

**Uji restore rutin (bulanan):** unduh dump terbaru dari bucket → restore ke
database staging/lokal → jalankan aplikasi staging → cek login, daftar siswa,
nilai ujian, dan file dokumen. Backup baru dinyatakan sah setelah uji ini lulus.

### 5.7 Rollback

1. `ln -sfn releases/<sha-sebelumnya> current`
2. `APP_DIR=/var/www/ansharussunnah/current pm2 reload shared/ecosystem.config.cjs --update-env`
3. Jika migrasi index bermasalah: jalankan
   `docs/sql/recreate_dropped_duplicate_indexes_rollback.sql`.
4. Migrasi yang mengubah data tidak otomatis bisa di-rollback — restore dari
   backup + verifikasi.

---

## 6. Kebutuhan resource (E)

### 6.1 Tabel komponen (estimasi; isi kolom ukur setelah §4)

| Komponen | RAM (estimasi) | CPU | Catatan |
|---|---:|---|---|
| OS Ubuntu + agent | 500–800 MB | <5% | baseline |
| Nginx | 30–80 MB | <5% | TLS + proxy |
| PM2 instance #1 (Next standalone) | 350–800 MB | 1 vCPU saat render | naik saat RSC/ujian |
| PM2 instance #2 | 350–800 MB | 1 vCPU | |
| Prisma pool | — | — | 2 × 10 = 20 koneksi (eksternal) |
| Supabase DB/Auth/Storage | — | — | eksternal (region?) |
| Upstash Redis | — | — | eksternal |
| **Total VPS** | **±1,3–2,5 GB** | **2 vCPU** | sisa RAM untuk page cache |

### 6.2 Formula kapasitas

Dengan `T` = durasi request rata-rata (detik) dan `R` = request per user per
detik (mis. 1 request tiap 5 dtk → `R=0.2`), jumlah user aktif yang aman
≈ `throughput_aman × (1/R)`. `throughput_aman` diambil dari hasil k6: VU
terbesar yang masih `p95 < 800 ms`, error < 1%, CPU < 80%.

Contoh ilustratif (bukan hasil ukur): bila 250 VU konstan menghasilkan
`p95=600 ms`, error 0,3%, CPU 70%, maka throughput aman ≈ 250 request
berkelanjutan; dengan think-time 5 dtk, itu setara ±1.250 user aktif.

### 6.3 Kapan upgrade ke KVM 4

Upgrade bila salah satu terjadi **saat target user**:

- CPU > 75–80% sustained > 10 menit (bukan spike).
- RAM terpakai > 6,5 GB atau PM2 sering `max_memory_restart`.
- p95 > 800 ms sementara DB/Redis sehat (bukan bottleneck eksternal).
- Koneksi DB > 70% batas Supabase, atau muncul `P2024`/`pool_timeout`.
- Antrean event loop (lag) meningkat; `pm2 monit` menunjukkan satu proses
  mendominasi.

KVM 4 (4 vCPU / 16 GB) memungkinkan 4 instance PM2 dan pool 4×10=40 koneksi.
Jangan menaikkan pool tanpa menaikkan batas Supabase.

---

## 7. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Region Supabase jauh dari VPS | latensi auth/DB tinggi | pilih region terdekat (Singapura/Jakarta bila tersedia); ukur `getUser` |
| Batas koneksi Supabase | `P2024` saat ramai | hitung `instance × limit`; naikkan paket/pool |
| Rate limit saat load test | hasil submit tidak valid | `SPOOF_IP` + direct app, atau IP terdistribusi |
| Action ID berubah tiap build | skrip k6 gagal | ambil ulang dari DevTools |
| Binary Prisma/sharp hilang di standalone | app gagal query/gambar | workflow menyalin `.prisma`, `@prisma/client`, `sharp`, `@img` |
| Cron TZ salah | job jalan di jam salah | set TZ server + `CRON_TZ`; verifikasi log |
| Satu VPS = SPOF | downtime saat host mati | snapshot VPS + backup DB; siapkan runbook restore |
| Backup tidak pernah diuji | backup rusak saat dibutuhkan | uji restore bulanan (wajib) |
| Migrasi index mengunci tabel | submit tertahan sesaat | jalankan di jendela sepi; untuk tabel besar pakai `DROP INDEX CONCURRENTLY` di luar transaksi |
| CSP dihapus `va.vercel-scripts` | tidak ada (script tidak dipakai) | verifikasi tidak ada `@vercel/analytics` |

---

## 8. Tidak bisa diverifikasi di sesi ini / butuh keputusan manusia

1. **Akses staging & akun uji** — untuk menjalankan §4 dan mengisi tabel.
   Termasuk 500 akun siswa + ujian/tugas uji.
2. **Region & paket Supabase** — menentukan latensi dan batas koneksi/pool.
   Perlu keputusan apakah tetap di region sekarang.
3. **Domain, DNS, dan TLS** — nilai `DOMAIN` di Nginx dan `NEXT_PUBLIC_APP_URL`.
4. **Kredensial S3 Supabase + bucket rclone** — untuk backup storage (§5.6).
5. **Apakah middleware auth perlu di-cache** — hanya jika §4 membuktikan
   `getUser()` mendominasi p95. Butuh keputusan trade-off keamanan.
6. **Apakah 15 index prefix-redundant boleh dihapus** — setelah 7 hari
   `pg_stat_user_indexes` di staging/production menunjukkan `idx_scan=0`.
7. **Apakah kolom `dokFoto` di DB dihapus** — sisa tugas sebelumnya; butuh
   migrasi kolom (belum dilakukan, kolom nullable & tidak dipakai input).
8. **Apakah optimasi N+1 `tutup-ujian` dan `inputNilaiTugasManual` dikerjakan**
   — keduanya bukan jalur panas; ukur dulu.
9. **Jadwal maintenance & persetujuan `prisma migrate deploy` ke production** —
   sesuai aturan, tidak dijalankan otomatis.
10. **Kapasitas final & kapan upgrade KVM 4** — setelah §4 terisi.
11. **Kebijakan retensi backup** — default 14 hari lokal; sesuaikan kebutuhan.
12. **Monitoring/alerting** — Sentry sudah ada; perlu keputusan uptime monitor
    (mis. Uptime Kuma) dan alert CPU/RAM/DB.

---

## 9. Urutan eksekusi yang disarankan

1. Siapkan staging + akun uji (manusia).
2. Jalankan §4 bertahap; isi tabel; tentukan titik jenuh.
3. Terapkan migrasi index di **staging**; verifikasi query & `EXPLAIN`.
4. Deploy ke VPS staging via GH Actions; jalankan smoke test.
5. Uji restore backup ke staging.
6. Jika semua hijau: maintenance window → migrasi production (manual,
   persetujuan) → arahkan DNS → pantau 24 jam.
7. Aktifkan cron sistem + backup; verifikasi log.
8. Review sizing; putuskan upgrade bila perlu.
