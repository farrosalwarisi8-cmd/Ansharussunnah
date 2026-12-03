-- Drop index DUPLIKAT PERSIS (kolom & urutan sama) yang dibuat otomatis oleh
-- Prisma, sementara index ber-nama eksplisit dengan definisi identik tetap
-- dipertahankan. Tidak ada index unik/constraint yang dihapus.
--
-- AMAN:
--  * `IF EXISTS` → idempoten, tidak gagal bila index sudah tidak ada.
--  * Setiap pasangan di bawah terbukti duplikat dari prisma/schema.prisma
--    sebelum baris `@@index(...)` duplikatnya dihapus.
--  * Jalankan di STAGING dulu. Verifikasi dengan query di
--    docs/PLAN_MIGRASI_VPS.md (bagian "Verifikasi index") sebelum production.
--
-- Catatan operasional: DROP INDEX memakai lock singkat. Untuk tabel besar,
-- pertimbangkan `DROP INDEX CONCURRENTLY` di luar transaksi Prisma (migration
-- Prisma berjalan dalam transaksi, jadi CONCURRENTLY tidak bisa dipakai di sini).

DROP INDEX IF EXISTS "siswas_kelas_id_idx";
DROP INDEX IF EXISTS "parent_students_siswa_id_idx";
DROP INDEX IF EXISTS "mata_pelajarans_jenjang_id_idx";
DROP INDEX IF EXISTS "kelas_jenjang_id_idx";
DROP INDEX IF EXISTS "guru_kelas_kelas_id_idx";
DROP INDEX IF EXISTS "guru_kelas_guru_id_idx";
DROP INDEX IF EXISTS "pendaftarans_status_idx";
DROP INDEX IF EXISTS "password_reset_tokens_expired_at_idx";
DROP INDEX IF EXISTS "materi_pembelajarans_periode_ajaran_id_idx";
DROP INDEX IF EXISTS "ujians_periode_ajaran_id_idx";
DROP INDEX IF EXISTS "soal_ujians_ujian_id_idx";
DROP INDEX IF EXISTS "opsi_jawabans_soal_id_idx";
DROP INDEX IF EXISTS "pengerjaan_ujians_siswa_id_idx";
DROP INDEX IF EXISTS "pengerjaan_ujians_status_idx";
DROP INDEX IF EXISTS "jawaban_siswas_pengerjaan_id_idx";
DROP INDEX IF EXISTS "jawaban_siswas_soal_id_idx";
DROP INDEX IF EXISTS "pengumpulan_tugas_siswa_id_idx";
DROP INDEX IF EXISTS "absensis_periode_ajaran_id_idx";
DROP INDEX IF EXISTS "pembayaran_siswas_tagihan_id_idx";
DROP INDEX IF EXISTS "pembayaran_siswas_tanggal_bayar_idx";
DROP INDEX IF EXISTS "transaksi_keuangans_tanggal_idx";
DROP INDEX IF EXISTS "transaksi_keuangans_kategori_id_idx";
DROP INDEX IF EXISTS "login_audits_created_at_idx";
DROP INDEX IF EXISTS "riwayat_kelas_siswas_periode_ajaran_id_idx";
