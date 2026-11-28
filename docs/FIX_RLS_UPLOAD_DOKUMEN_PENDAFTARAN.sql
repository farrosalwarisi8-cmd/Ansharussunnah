-- =====================================================
-- FIX: Upload dokumen pendaftaran selalu ditolak (RLS 403)
-- =====================================================
-- Gejala: submit pendaftaran yang menyertakan berkas (KK/akte/foto) gagal
-- terus dengan "Gagal mengunggah file ke server", sedangkan pendaftaran tanpa
-- berkas tetap berhasil. Tidak ada hubungannya dengan jam kerja/server.
--
-- Penyebab (policy produksi `dokumen_pendaftaran_upload`):
--   1. WITH CHECK mensyaratkan (storage.foldername(name))[1] = 'pendaftaran',
--      padahal aplikasi menyimpan object key
--      `dokumen-pendaftaran/pendaftaran/temp-<id>/<file>` sehingga folder
--      pertama adalah 'dokumen-pendaftaran' → selalu ditolak.
--   2. Klausa ukuran `(metadata->>'size')::integer <= 5242880` dievaluasi saat
--      INSERT ketika metadata belum memuat `size`, sehingga hasilnya NULL dan
--      policy gagal. Batas 5 MB sudah ditegakkan oleh `file_size_limit` bucket,
--      jadi klausa itu tidak diperlukan.
--
-- Perbaikan: folder pertama = 'dokumen-pendaftaran' (cocok dengan konvensi
-- object di aplikasi: form pendaftaran, upload-dokumen, dan salin dokumen ke
-- berkas siswa) dan tanpa klausa metadata. Ekstensi tetap dibatasi.
--
-- Cara pakai: Supabase SQL Editor (sudah diterapkan 2026-11-28).
-- =====================================================

DROP POLICY IF EXISTS dokumen_pendaftaran_upload ON storage.objects;

CREATE POLICY dokumen_pendaftaran_upload
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'dokumen-pendaftaran'
  -- Object key aplikasi: dokumen-pendaftaran/pendaftaran/temp-<id>/<file>
  AND (storage.foldername(name))[1] = 'dokumen-pendaftaran'
  AND lower(storage.extension(name)) = ANY (
    ARRAY['jpg', 'jpeg', 'png', 'webp', 'pdf']
  )
);

-- Verifikasi cepat: policy yang aktif harus memuat folder pertama
-- 'dokumen-pendaftaran' dan TIDAK memuat (metadata->>'size').
SELECT policyname, cmd, roles, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname = 'dokumen_pendaftaran_upload';
