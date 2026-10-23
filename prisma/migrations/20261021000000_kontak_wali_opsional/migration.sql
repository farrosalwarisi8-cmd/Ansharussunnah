-- Pendaftaran boleh memakai No. HP/WhatsApp SAJA (email tidak wajib).
--
-- Sebelumnya kedua kolom kontak wali NOT NULL sehingga pendaftar yang tidak
-- punya email tidak bisa mendaftar. Sekarang aturannya "minimal salah satu"
-- dan dijaga di aplikasi (pendaftaranSchema). NULL berarti jalur itu tidak
-- dipakai — bukan string kosong, supaya query pencocokan duplikat tidak
-- mencocokkan semua baris kosong satu sama lain.

ALTER TABLE "pendaftarans" ALTER COLUMN "no_hp_orang_tua" DROP NOT NULL;
ALTER TABLE "pendaftarans" ALTER COLUMN "email_orang_tua" DROP NOT NULL;

-- Normalisasi data lama ke bentuk kanonik 62… agar pencocokan duplikat
-- (nomor HP) konsisten dengan pendaftaran baru.
UPDATE "pendaftarans"
SET "no_hp_orang_tua" = CASE
  WHEN regexp_replace("no_hp_orang_tua", '\D', '', 'g') LIKE '62%'
    THEN regexp_replace("no_hp_orang_tua", '\D', '', 'g')
  WHEN regexp_replace("no_hp_orang_tua", '\D', '', 'g') LIKE '0%'
    THEN '62' || substr(regexp_replace("no_hp_orang_tua", '\D', '', 'g'), 2)
  WHEN regexp_replace("no_hp_orang_tua", '\D', '', 'g') LIKE '8%'
    THEN '62' || regexp_replace("no_hp_orang_tua", '\D', '', 'g')
  ELSE regexp_replace("no_hp_orang_tua", '\D', '', 'g')
END
WHERE "no_hp_orang_tua" IS NOT NULL
  AND "no_hp_orang_tua" <> '';

-- Pencarian pendaftaran duplikat per nomor HP wali.
CREATE INDEX "idx_pendaftaran_no_hp_ortu" ON "pendaftarans"("no_hp_orang_tua");
