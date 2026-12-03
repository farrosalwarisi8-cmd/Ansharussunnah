-- docs/sql/recreate_dropped_duplicate_indexes_rollback.sql
--
-- ROLLBACK untuk migrasi 20261203000000_drop_duplicate_indexes.
-- Mengembalikan index otomatis yang dihapus (duplikat dari index ber-nama
-- eksplisit). Hanya dipakai bila benar-benar perlu kembali ke keadaan lama.
--
-- Jalankan manual di DB (bukan bagian migrasi otomatis).

CREATE INDEX IF NOT EXISTS "siswas_kelas_id_idx" ON "siswas"("kelas_id");
CREATE INDEX IF NOT EXISTS "parent_students_siswa_id_idx" ON "parent_students"("siswa_id");
CREATE INDEX IF NOT EXISTS "mata_pelajarans_jenjang_id_idx" ON "mata_pelajarans"("jenjang_id");
CREATE INDEX IF NOT EXISTS "kelas_jenjang_id_idx" ON "kelas"("jenjang_id");
CREATE INDEX IF NOT EXISTS "guru_kelas_kelas_id_idx" ON "guru_kelas"("kelas_id");
CREATE INDEX IF NOT EXISTS "guru_kelas_guru_id_idx" ON "guru_kelas"("guru_id");
CREATE INDEX IF NOT EXISTS "pendaftarans_status_idx" ON "pendaftarans"("status");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_expired_at_idx" ON "password_reset_tokens"("expired_at");
CREATE INDEX IF NOT EXISTS "materi_pembelajarans_periode_ajaran_id_idx" ON "materi_pembelajarans"("periode_ajaran_id");
CREATE INDEX IF NOT EXISTS "ujians_periode_ajaran_id_idx" ON "ujians"("periode_ajaran_id");
CREATE INDEX IF NOT EXISTS "soal_ujians_ujian_id_idx" ON "soal_ujians"("ujian_id");
CREATE INDEX IF NOT EXISTS "opsi_jawabans_soal_id_idx" ON "opsi_jawabans"("soal_id");
CREATE INDEX IF NOT EXISTS "pengerjaan_ujians_siswa_id_idx" ON "pengerjaan_ujians"("siswa_id");
CREATE INDEX IF NOT EXISTS "pengerjaan_ujians_status_idx" ON "pengerjaan_ujians"("status");
CREATE INDEX IF NOT EXISTS "jawaban_siswas_pengerjaan_id_idx" ON "jawaban_siswas"("pengerjaan_id");
CREATE INDEX IF NOT EXISTS "jawaban_siswas_soal_id_idx" ON "jawaban_siswas"("soal_id");
CREATE INDEX IF NOT EXISTS "pengumpulan_tugas_siswa_id_idx" ON "pengumpulan_tugas"("siswa_id");
CREATE INDEX IF NOT EXISTS "absensis_periode_ajaran_id_idx" ON "absensis"("periode_ajaran_id");
CREATE INDEX IF NOT EXISTS "pembayaran_siswas_tagihan_id_idx" ON "pembayaran_siswas"("tagihan_id");
CREATE INDEX IF NOT EXISTS "pembayaran_siswas_tanggal_bayar_idx" ON "pembayaran_siswas"("tanggal_bayar");
CREATE INDEX IF NOT EXISTS "transaksi_keuangans_tanggal_idx" ON "transaksi_keuangans"("tanggal");
CREATE INDEX IF NOT EXISTS "transaksi_keuangans_kategori_id_idx" ON "transaksi_keuangans"("kategori_id");
CREATE INDEX IF NOT EXISTS "login_audits_created_at_idx" ON "login_audits"("created_at");
CREATE INDEX IF NOT EXISTS "riwayat_kelas_siswas_periode_ajaran_id_idx" ON "riwayat_kelas_siswas"("periode_ajaran_id");
