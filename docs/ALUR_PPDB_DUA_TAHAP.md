# Alur PPDB Dua Tahap — Panduan Panitia

Sumber: kode di repo (`src/actions/verifikasi-tahap.ts`, `src/lib/akses-ppdb.ts`,
`prisma/migrations/20261214000000_add_pembayaran_dua_tahap`). Bagian yang ditandai
**[tidak pasti]** tidak ditegaskan dari kode.

## Arti status

| Kelompok | Nilai | Arti |
|---|---|---|
| Status pendaftaran (`status`) | `MENUNGGU_PEMBAYARAN` | Belum ada bukti tahap 1 yang masuk verifikasi. |
| | `MENUNGGU_VERIFIKASI` | Ada bukti menunggu diperiksa panitia. |
| | `SEDANG_DIPROSES` | Sedang diklaim satu admin (cegah proses ganda). Bukan hasil akhir. |
| | `DITERIMA` | Final. Akun siswa/orang tua sudah dibuat. |
| | `DITOLAK` | Jalur lama. Setelah migrasi artinya lihat juga kelulusan di bawah. |
| Kelulusan (`statusKelulusan`) | `MENUNGGU_SELEKSI` | Belum diputuskan. |
| | `LULUS` | Lolos seleksi. Tagihan tahap 2 dibuka. |
| | `TIDAK_LULUS` | Gagal seleksi (final). |
| Tahap 1 (`statusPembayaranTahap1`) | `BELUM_BAYAR` / `MENUNGGU_VERIFIKASI` / `DITERIMA` / `DITOLAK` | Keadaan biaya pendaftaran per tahap. |
| Tahap 2 (`statusPembayaranTahap2`) | sama seperti tahap 1 | Keadaan daftar ulang + uang gedung + sarpras. |

**Tahap 1** = biaya pendaftaran. **Tahap 2** = daftar ulang + uang gedung + sarpras,
dalam satu transfer dan satu bukti upload.

## Urutan kerja admin

1. **Atur biaya dulu.** Di menu Biaya PPDB, simpan biaya daftar ulang per jenjang.
   Sistem menolak menetapkan LULUS sebelum konfigurasi tahap 2 disimpan.
   Nilai `0` boleh disimpan bila daftar ulang gratis — itu berbeda dari "belum disimpan".
2. **Pendaftar membayar tahap 1** lalu mengunggah bukti (pakai token akses dari halaman sukses).
3. **Verifikasi tahap 1** (`verifikasiPembayaranTahap1`): terima → tahap 1 `DITERIMA`;
   tolak wajib alasan (minimal 5 karakter) → tahap 1 `DITOLAK`.
4. **Tetapkan kelulusan** (`tetapkanKelulusan`, hanya akademik): `LULUS` membuka tagihan
   tahap 2 dari konfigurasi jenjang saat itu; `TIDAK_LULUS` wajib alasan.
5. **Pendaftar membayar tahap 2** (satu transfer, satu bukti).
6. **Verifikasi tahap 2** (`verifikasiPembayaranTahap2`): terima → penerimaan final
   otomatis (`DITERIMA`, akun diterbitkan); tolak wajib alasan.
7. **Daftar ulang selesai** bersama penerimaan final. Tidak ada langkah daftar ulang terpisah
   di kode — `waktuDaftarUlang` diisi saat final. **[tidak pasti bila panitia punya langkah
   daftar ulang di luar sistem]**

Hak akses: `ADMIN_KEUANGAN` boleh verifikasi tahap 1 dan 2, tidak boleh menetapkan
LULUS/TIDAK_LULUS. Penetapan kelulusan dan token baru: `SUPER_ADMIN`/`ADMIN_AKADEMIK`
(atau GURU `isAdmin`).

## Nasib pendaftar lama setelah migrasi (`20261214000000`)

| Status lama | Hasil backfill |
|---|---|
| `DITERIMA` | `LULUS`, tahap 1+2 `DITERIMA`, tahap 2 siap. Tetap final, akun tidak dibuat ulang. |
| `MENUNGGU_VERIFIKASI`, `SEDANG_DIPROSES` | Kelulusan tetap menunggu, tahap 1 `MENUNGGU_VERIFIKASI`. |
| `DITOLAK` | Tahap 1 `BELUM_BAYAR`, kelulusan `MENUNGGU_SELEKSI` (bukan `TIDAK_LULUS`). |
| `MENUNGGU_PEMBAYARAN` | Semua default awal. |

Semua bukti lama dianggap bukti tahap 1; `nominal_diharapkan` diisi dari biaya
pendaftaran pendaftar itu.

## Notifikasi ke wali (WhatsApp utama, email cadangan)

| Langkah | Pesan |
|---|---|
| Pendaftaran berhasil (`createPendaftaran`) | Konfirmasi pendaftaran + token akses awal. |
| Tahap 1 diterima | "Pembayaran Tahap 1 Diterima". |
| Ditetapkan LULUS | Instruksi bayar tahap 2 (nominal + rekening). |
| Ditolak / TIDAK_LULUS | Alasan penolakan. |
| Tahap 2 diterima | "Pembayaran Tahap 2 Diterima" — pesan terpisah dari kredensial akun. |
| "Kirim Ulang Tagihan" | Tagihan tahap yang masih terbuka (tahap 1 sebelum LULUS; tahap 2 sesudah LULUS). Tanpa ubah status. |
| "Terbitkan Token Baru" | Token akses baru (token lama langsung tidak berlaku, berlaku 90 hari). |

Bila pengiriman gagal, status tidak berubah; pesan balasan ke admin menyuruh menekan
tombol lagi / memberi tahu wali manual. **[tidak pasti: isi persis tiap template ada di
`src/lib/whatsapp.ts` dan `src/lib/email-ppdb-tahap.ts`; ringkasan di atas dari
fungsi pengirimnya]**
