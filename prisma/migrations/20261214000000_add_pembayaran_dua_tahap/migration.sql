-- Pembayaran PPDB dua tahap.
--
-- Prinsip:
--   * semua kolom baru punya DEFAULT atau NULLABLE, jadi baris lama tetap valid
--     dan tidak ada UPDATE massal yang mengubah status pendaftar.
--   * tidak ada DROP / rename kolom.
--   * backfill hanya MENGISI kolom baru dari data yang sudah ada, dan memakai
--     pemetaan paling konservatif untuk baris yang belum final.

-- 1. Enum baru ---------------------------------------------------------------

CREATE TYPE "StatusKelulusan" AS ENUM ('MENUNGGU_SELEKSI', 'LULUS', 'TIDAK_LULUS');
CREATE TYPE "TahapPembayaranPPDB" AS ENUM ('TAHAP_1', 'TAHAP_2');
CREATE TYPE "StatusPembayaranPPDB" AS ENUM ('BELUM_BAYAR', 'MENUNGGU_VERIFIKASI', 'DITERIMA', 'DITOLAK');

-- 2. Biaya daftar ulang per jenjang (diatur admin) ---------------------------

ALTER TABLE "jenjangs" ADD COLUMN "biaya_daftar_ulang" DECIMAL(12, 2);

-- 3. Snapshot + status baru pada pendaftaran ---------------------------------

ALTER TABLE "pendaftarans"
  ADD COLUMN "biaya_daftar_ulang" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  -- false = snapshot tahap 2 belum dibuat dari konfigurasi admin yang disimpan.
  ADD COLUMN "biaya_tahap_2_siap" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "status_kelulusan" "StatusKelulusan" NOT NULL DEFAULT 'MENUNGGU_SELEKSI',
  ADD COLUMN "status_pembayaran_tahap_1" "StatusPembayaranPPDB" NOT NULL DEFAULT 'BELUM_BAYAR',
  ADD COLUMN "status_pembayaran_tahap_2" "StatusPembayaranPPDB" NOT NULL DEFAULT 'BELUM_BAYAR',
  ADD COLUMN "waktu_kelulusan" TIMESTAMPTZ(3),
  ADD COLUMN "lulus_oleh_id" TEXT,
  ADD COLUMN "catatan_kelulusan" TEXT,
  ADD COLUMN "waktu_daftar_ulang" TIMESTAMPTZ(3);

ALTER TABLE "pendaftarans"
  ADD CONSTRAINT "pendaftarans_lulus_oleh_id_fkey"
  FOREIGN KEY ("lulus_oleh_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Tahap + nominal pada bukti transfer -------------------------------------

ALTER TABLE "bukti_transfer_pendaftarans"
  ADD COLUMN "tahap_pembayaran" "TahapPembayaranPPDB" NOT NULL DEFAULT 'TAHAP_1',
  ADD COLUMN "nominal_diharapkan" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "nominal_dibayar" DECIMAL(12, 2),
  ADD COLUMN "catatan_pendaftar" TEXT;

CREATE INDEX "idx_bukti_transfer_tahap"
  ON "bukti_transfer_pendaftarans" ("pendaftaran_id", "tahap_pembayaran");

-- 5. Backfill konservatif ----------------------------------------------------
--
-- Pemetaan status lama -> status baru:
--
--   DITERIMA            -> kelulusan LULUS, tahap 1 DITERIMA, tahap 2 DITERIMA
--                          (sudah final, jangan dibuat menunggu apa pun)
--   MENUNGGU_VERIFIKASI -> tahap 1 MENUNGGU_VERIFIKASI, kelulusan tetap
--   SEDANG_DIPROSES     -> sama seperti di atas (klaim panitia, bukan hasil)
--   DITOLAK             -> tahap 1 BELUM_BAYAR, kelulusan MENUNGGU_SELEKSI
--                          (penolakan lama bisa berarti berkas/pembayaran,
--                          bukan hasil seleksi; jangan mengunci sebagai
--                          TIDAK_LULUS karena itu permanen)
--   MENUNGGU_PEMBAYARAN -> semua default (BELUM_BAYAR / MENUNGGU_SELEKSI)
--
-- Semua bukti transfer lama dianggap TAHAP_1: sebelum fitur ini, hanya ada satu
-- tahap pembayaran, jadi bukti termuda itulah pembayaran pendaftaran.

UPDATE "pendaftarans"
SET
  "status_kelulusan" = CASE
    WHEN "status" = 'DITERIMA' THEN 'LULUS'::"StatusKelulusan"
    ELSE 'MENUNGGU_SELEKSI'::"StatusKelulusan"
  END,
  "status_pembayaran_tahap_1" = CASE
    WHEN "status" = 'DITERIMA' THEN 'DITERIMA'::"StatusPembayaranPPDB"
    WHEN "status" IN ('MENUNGGU_VERIFIKASI', 'SEDANG_DIPROSES')
      THEN 'MENUNGGU_VERIFIKASI'::"StatusPembayaranPPDB"
    ELSE 'BELUM_BAYAR'::"StatusPembayaranPPDB"
  END,
  "status_pembayaran_tahap_2" = CASE
    WHEN "status" = 'DITERIMA' THEN 'DITERIMA'::"StatusPembayaranPPDB"
    ELSE 'BELUM_BAYAR'::"StatusPembayaranPPDB"
  END,
  "waktu_kelulusan" = CASE
    WHEN "status" = 'DITERIMA' THEN "waktu_verifikasi"
    ELSE NULL
  END,
  "waktu_daftar_ulang" = CASE
    WHEN "status" = 'DITERIMA' THEN "waktu_verifikasi"
    ELSE NULL
  END,
  -- Pendaftar lama yang sudah DITERIMA memang sudah melewati pembayaran
  -- penuh, jadi tahap 2-nya dianggap siap. Selain itu tetap false: panitia
  -- harus menetapkan kelulusan dari konfigurasi biaya yang tersimpan.
  "biaya_tahap_2_siap" = CASE
    WHEN "status" = 'DITERIMA' THEN true
    ELSE false
  END;

-- Nominal target bukti lama = biaya pendaftaran yang di-snapshot saat itu.
UPDATE "bukti_transfer_pendaftarans" AS b
SET "nominal_diharapkan" = p."biaya_pendaftaran"
FROM "pendaftarans" AS p
WHERE p."id" = b."pendaftaran_id";

-- 6. Verifikasi hasil --------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "pendaftarans"
    WHERE "status" = 'DITERIMA' AND "status_pembayaran_tahap_2" <> 'DITERIMA'
  ) THEN
    RAISE EXCEPTION 'Backfill gagal: ada pendaftaran DITERIMA tanpa tahap 2 DITERIMA';
  END IF;
END $$;
