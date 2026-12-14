# Migrasi & rilis: Pembayaran PPDB dua tahap

Migration: `prisma/migrations/20261214000000_add_pembayaran_dua_tahap`

**Migration ini belum dijalankan ke database mana pun.** Jalankan hanya setelah
konfirmasi pemilik sistem, dan selalu ambil backup dulu.

## Langkah deployment

1. Backup database (dump penuh `pendaftarans` dan `bukti_transfer_pendaftarans`).
2. Hentikan proses yang menulis pendaftaran bila memungkinkan.
3. Jalankan `npx prisma migrate deploy` (produksi) atau `npx prisma migrate dev`
   (lokal).
4. Jalankan query pemeriksaan di bawah.
5. Buka `/dashboard/biaya-ppdb`, isi **biaya daftar ulang** tiap jenjang, lalu
   simpan — termasuk bila nilainya `0` (gratis). Sebelum ini, panitia tidak bisa
   menetapkan `LULUS`.
6. Pastikan `ADMIN_KEUANGAN` sudah melihat menu **Verifikasi Pendaftar**.

Catatan: nilai `0` yang baru disimpan berarti gratis. Sebelum tombol simpan
ditekan, kolom `jenjangs.biaya_daftar_ulang` tetap `NULL` dan sistem menganggap
konfigurasi tahap 2 belum siap.

## Yang dilakukan migration

- Enum baru: `StatusKelulusan`, `StatusPembayaranPPDB`, `TahapPembayaranPPDB`.
- Kolom baru di `pendaftarans`: `biaya_daftar_ulang`, `biaya_tahap_2_siap`,
  `status_kelulusan`, `status_pembayaran_tahap_1/2`, `waktu_kelulusan`,
  `lulus_oleh_id`, `catatan_kelulusan`, `waktu_daftar_ulang`.
- Kolom baru di `bukti_transfer_pendaftarans`: `tahap_pembayaran`,
  `nominal_diharapkan`, `nominal_dibayar`, `catatan_pendaftar`.
- Tidak ada `DROP` atau rename kolom. Tidak ada data yang dihapus.

## Pemetaan data lama (backfill)

| `status` lama | `status_kelulusan` | Tahap 1 | Tahap 2 | `biaya_tahap_2_siap` |
| --- | --- | --- | --- | --- |
| `DITERIMA` | `LULUS` | `DITERIMA` | `DITERIMA` | `true` |
| `MENUNGGU_VERIFIKASI` / `SEDANG_DIPROSES` | `MENUNGGU_SELEKSI` | `MENUNGGU_VERIFIKASI` | `BELUM_BAYAR` | `false` |
| `DITOLAK` | `MENUNGGU_SELEKSI` | `BELUM_BAYAR` | `BELUM_BAYAR` | `false` |
| `MENUNGGU_PEMBAYARAN` | `MENUNGGU_SELEKSI` | `BELUM_BAYAR` | `BELUM_BAYAR` | `false` |

Semua bukti transfer lama dianggap `TAHAP_1` (sebelum fitur ini hanya ada satu
tahap pembayaran) dan `nominal_diharapkan` diisi dari `biaya_pendaftaran`
pendaftarannya. Tidak ada akun yang dibuat ulang untuk pendaftar `DITERIMA`.

Alasan `DITOLAK` tidak dipetakan ke `TIDAK_LULUS`: penolakan lama bisa berarti
berkas kurang atau bukti bayar salah, bukan hasil seleksi. `TIDAK_LULUS`
bersifat permanen, jadi panitia harus memutuskannya sendiri.

## Query pemeriksaan (jalankan setelah migrate)

```sql
-- 1. Pastikan setiap pendaftar DITERIMA sudah lunas dua tahap.
SELECT COUNT(*) FROM pendaftarans
WHERE status = 'DITERIMA'
  AND (status_pembayaran_tahap_1 <> 'DITERIMA'
       OR status_pembayaran_tahap_2 <> 'DITERIMA');
-- harapan: 0

-- 2. Pastikan tidak ada bukti tanpa tahap.
SELECT COUNT(*) FROM bukti_transfer_pendaftarans
WHERE tahap_pembayaran IS NULL;
-- harapan: 0

-- 3. Sebaran bukti per tahap.
SELECT tahap_pembayaran, status, COUNT(*)
FROM bukti_transfer_pendaftarans
GROUP BY 1, 2 ORDER BY 1, 2;

-- 4. Jenjang yang biaya daftar ulangnya belum diatur (NULL = belum disimpan).
SELECT id, nama, biaya_daftar_ulang FROM jenjangs ORDER BY urutan;
-- harapan awal: semua NULL; setelah admin menyimpan: terisi (0 = gratis)

-- 5. Pendaftar LULUS yang snapshot tahap 2-nya belum siap (perlu tindakan panitia).
SELECT nomor_pendaftaran, nama_lengkap
FROM pendaftarans
WHERE status_kelulusan = 'LULUS' AND biaya_tahap_2_siap = false;
-- harapan: 0
```

## Rollback

Tidak ada rollback otomatis. Bila harus mundur, pulihkan dari backup: kolom baru
bersifat additive, tetapi status turunan (`status_kelulusan`, tahap pembayaran)
tidak bisa diturunkan kembali tanpa kehilangan jejak audit.
