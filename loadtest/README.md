# Load test (k6)

Tujuan: mengukur titik jenuh VPS (2 vCPU / 8 GB) untuk alur nyata aplikasi:
login, buka dashboard, mulai ujian, submit ujian 30 soal, dan kumpul tugas.

> **Penting:** uji ini harus dijalankan terhadap **staging**, bukan production.
> Rate limit aplikasi tetap aktif; baca bagian "Rate limit" sebelum menyimpulkan
> hasil.

## 1. Prasyarat

- [k6](https://k6.io/docs/get-started/installation/) terpasang di mesin uji
  (bukan di VPS yang diuji).
- Staging dengan Supabase staging (DB/Auth/Storage terpisah).
- Akun siswa uji yang sudah punya kelas, ujian `PUBLISHED` (bukan `inputManual`),
  dan tugas aktif.
- `psql` di VPS (untuk `collect-server-metrics.sh`).

Siapkan beberapa akun siswa (mis. 500) agar tiap VU memakai akun berbeda.
Jangan memakai akun production.

## 2. Variabel lingkungan

| Variabel | Wajib | Keterangan |
|---|---|---|
| `BASE_URL` | ya | Mis. `https://staging.domain` atau `http://IP_VPS:3000` (langsung ke app) |
| `SUPABASE_URL` | ya* | `https://<ref>.supabase.co` (staging) |
| `SUPABASE_ANON_KEY` | ya* | Anon/publishable key staging |
| `TEST_EMAILS` | ya* | Daftar email siswa dipisah koma |
| `TEST_PASSWORD` | ya* | Password semua akun uji |
| `COOKIE` | tidak | Alternatif: header `Cookie` hasil salin browser |
| `SPOOF_IP` | tidak | `1` = kirim `X-Forwarded-For` unik per VU (hanya efektif bila `BASE_URL` langsung ke app) |
| `CHECK_ACTION_RESULT` | tidak | `1` = anggap gagal bila body action berisi `"success":false` |
| `VUS`, `DURATION`, `SLEEP` | tidak | Default `10`, `2m`, `0.5` |

\* Tidak wajib bila `COOKIE` diisi.

## 3. Mengambil Action ID (sekali per build)

Server Action Next.js diidentifikasi header `Next-Action`. ID berubah setiap
build, jadi ambil dari staging yang sedang diuji:

1. Buka halaman terkait di browser (login sebagai siswa uji).
2. DevTools → **Network** → filter **Fetch/XHR**.
3. Lakukan aksinya (mulai ujian / submit / kumpul tugas).
4. Klik request `POST` ke halaman tersebut → tab **Headers**.
5. Salin nilai header **`Next-Action`**.

Yang dibutuhkan:

| Aksi | Fungsi server | Halaman (contoh) |
|---|---|---|
| Mulai ujian | `mulaiPengerjaanUjian(ujianId)` | `/dashboard/ujian/<id>/kerjakan` |
| Submit ujian | `submitPengerjaanUjian({ujianId, jawaban})` | sama |
| Kumpul tugas | `submitTugas({tugasId, urlFile, namaFile, ukuranFile})` | `/dashboard/tugas/<id>` |

## 4. Menjalankan

### Dashboard (skenario beban utama)

```bash
export BASE_URL=https://staging.domain
export SUPABASE_URL=https://xxxx.supabase.co
export SUPABASE_ANON_KEY=...
export TEST_EMAILS="siswa1@example.com,siswa2@example.com,..."
export TEST_PASSWORD=...

./loadtest/run-stages.sh dashboard
# atau satu tahap:
SCENARIO=dashboard VUS=100 DURATION=5m k6 run loadtest/k6/scenarios.js
```

### Login (Supabase Auth + dashboard pertama)

```bash
SCENARIO=login VUS=50 DURATION=2m k6 run loadtest/k6/scenarios.js
```

Catatan: skenario ini memanggil endpoint Supabase Auth langsung (bukan Server
Action login yang memakai `FormData`), lalu membuka dashboard. Ini mengukur
latensi auth + middleware + render dashboard.

### Mulai ujian / submit ujian 30 soal

```bash
export UJIAN_ID=...
export ACTION_MULAI=...
export ACTION_SUBMIT=...
export JUMLAH_SOAL=30

# Mulai: 1 iterasi per VU (tiap VU = 1 siswa)
SCENARIO=exam_start VUS=50 ITERATIONS_PER_VU=1 k6 run loadtest/k6/scenarios.js

# Submit: butuh sesi pengerjaan; ACTION_MULAI dipakai untuk memastikan sesi ada
SCENARIO=exam_submit VUS=50 ITERATIONS_PER_VU=1 k6 run loadtest/k6/scenarios.js
```

Satu siswa hanya bisa submit satu kali per ujian. Untuk 500 submit, siapkan 500
akun siswa (atau 500 ujian berbeda) dan gunakan `TEST_EMAILS` berisi 500 email.

### Kumpul tugas

```bash
export TUGAS_ID=...
export ACTION_SUBMIT_TUGAS=...
SCENARIO=tugas_submit VUS=50 ITERATIONS_PER_VU=1 k6 run loadtest/k6/scenarios.js
```

## 5. Rate limit (WAJIB dibaca)

Aplikasi membatasi per IP:

- `submit-ujian`: **5 / menit**
- `submit-tugas`: **10 / 5 menit**
- `login-ip`: 10 (aksi login aplikasi; skenario k6 login memakai Supabase langsung)

Bila semua VU berasal dari satu IP (mesin uji), submit ke-6 dan seterusnya akan
ditolak rate limit — hasil jadi tidak valid.

Pilihan:

1. **Tembak app langsung** (`BASE_URL=http://IP_VPS:3000`) + `SPOOF_IP=1`.
   Aplikasi mengambil IP paling kanan dari `X-Forwarded-For`, sehingga tiap VU
   dihitung IP berbeda. Ini mengisolasi app+DB (tanpa Nginx).
2. **Distribusikan sumber** (k6 Cloud / beberapa runner) bila ingin mengukur
   jalur penuh lewat Nginx.
3. Turunkan `VUS` submit agar tetap di bawah limit (tidak mengukur throughput).

`SPOOF_IP` **tidak** bekerja lewat Nginx, karena Nginx menambahkan IP asli di
kanan `X-Forwarded-For`.

## 6. Mengumpulkan metrik server

Di VPS, terminal terpisah:

```bash
DIRECT_URL='postgresql://...' ./loadtest/collect-server-metrics.sh /tmp/metrics.csv
```

Kolom: `timestamp,cpu_percent,ram_used_mb,db_connections`. Hentikan dengan
Ctrl-C setelah uji. Koneksi DB dibandingkan dengan batas Supabase (mis. Small =
90) dan `PM2_INSTANCES × PRISMA_CONNECTION_LIMIT`.

## 7. Membaca hasil

k6 menulis ringkasan JSON ke `loadtest/results/<skenario>-<vus>vu.json`.
Lihat `metrics.http_req_duration` (`p(50)`, `p(95)`, `p(99)`),
`metrics.http_req_failed.rate`, dan `metrics.action_failed.rate`.

Tentukan titik jenuh: VU terbesar yang masih memenuhi
`p95 < 800 ms` **dan** `error_rate < 1%` **dan** CPU < 80% **dan** koneksi DB
< 70% batas.

Isi tabel di `docs/PLAN_MIGRASI_VPS.md` (bagian "Hasil ukur").

## 8. Bersih-bersih

- Hapus data pengerjaan/pengumpulan uji di staging.
- Hapus akun uji bila dibuat khusus.
- Jangan commit `loadtest/results/` (sudah di-.gitignore).
