// src/app/pendaftaran/[nomor]/upload-bukti/page.tsx

import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Lock } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { UploadBuktiForm } from "@/components/pendaftaran/upload-bukti-form"
import { isTokenAksesBelumKedaluwarsa } from "@/lib/pendaftaran-token"
import prisma from "@/lib/prisma"

interface UploadBuktiPageProps {
  params: Promise<{ nomor: string }>
}

// Server component: menolak menampilkan form bila pendaftaran tidak memenuhi
// syarat, sehingga pengguna tidak sempat mengisi form yang pasti ditolak.
// Penegakan yang menentukan tetap ada di server action
// uploadBuktiTransferPendaftaran (yang juga memeriksa token, status, dan masa
// berlaku token) — pemeriksaan di sini murni untuk UX.
export default async function UploadBuktiPage({ params }: UploadBuktiPageProps) {
  const { nomor } = await params

  const pendaftaran = await prisma.pendaftaran.findUnique({
    where: { nomorPendaftaran: nomor, deleted_at: null },
    select: {
      nomorPendaftaran: true,
      status: true,
      tokenAksesExpiraAt: true,
      statusKelulusan: true,
      statusPembayaranTahap1: true,
      statusPembayaranTahap2: true,
      biayaPendaftaran: true,
      biayaDaftarUlang: true,
      biayaUangGedung: true,
      biayaSarpras: true,
      biayaTahap2Siap: true,
    },
  })

  if (!pendaftaran) {
    notFound()
  }

  // OTP email dihapus dari alur: gerbang upload = status + masa berlaku token.
  // Kolom legacy emailOrangTuaTerverifikasiAt sengaja tidak lagi dipilih di
  // query ini supaya tidak ada jalur yang diam-diam bergantung padanya.
  const tokenMasihBerlaku = isTokenAksesBelumKedaluwarsa(
    pendaftaran.tokenAksesExpiraAt
  )
  // ============ PEMBAYARAN DUA TAHAP ============
  //
  // Tahap 1 (biaya pendaftaran) terbuka selama belum lunas/menunggu verifikasi.
  // Tahap 2 (daftar ulang + gedung + sarpras) hanya terbuka setelah panitia
  // menetapkan LULUS. Server action tetap memeriksa ulang semua ini; pemeriksaan
  // di sini hanya agar pengguna tidak mengisi form yang pasti ditolak.
  const final = pendaftaran.status === "DITERIMA"
  const bolehTahap1 =
    !final &&
    pendaftaran.statusPembayaranTahap1 !== "DITERIMA" &&
    pendaftaran.statusPembayaranTahap1 !== "MENUNGGU_VERIFIKASI"
  const bolehTahap2 =
    !final &&
    pendaftaran.statusKelulusan === "LULUS" &&
    // Nominal tahap 2 harus sudah di-snapshot dari konfigurasi admin yang
    // disimpan; tanpa itu tagihan belum boleh ditagihkan/diupload.
    pendaftaran.biayaTahap2Siap &&
    pendaftaran.statusPembayaranTahap2 !== "DITERIMA" &&
    pendaftaran.statusPembayaranTahap2 !== "MENUNGGU_VERIFIKASI"

  const tahap = bolehTahap1 ? "TAHAP_1" : bolehTahap2 ? "TAHAP_2" : null
  const nominalDiharapkan = tahap
    ? tahap === "TAHAP_1"
      ? Number(pendaftaran.biayaPendaftaran)
      : Number(pendaftaran.biayaDaftarUlang) +
        Number(pendaftaran.biayaUangGedung) +
        Number(pendaftaran.biayaSarpras)
    : 0
  const uploadTerbuka = tokenMasihBerlaku && tahap !== null

  const pesanTerkunci = !tokenMasihBerlaku
    ? "Masa berlaku akses pendaftaran sudah habis (90 hari). Silakan hubungi panitia PPDB untuk lebih lanjut."
    : "Tidak ada pembayaran yang sedang dibuka untuk pendaftaran ini. Bila bukti Anda sedang diperiksa panitia, mohon tunggu hasilnya."

  if (uploadTerbuka) {
    return (
      <UploadBuktiForm
        nomorPendaftaran={pendaftaran.nomorPendaftaran}
        tahapPembayaran={tahap}
        nominalDiharapkan={nominalDiharapkan}
      />
    )
  }

  return (
    <div className="min-h-screen batik-light flex items-center justify-center">
      <div className="container mx-auto px-4 py-8 max-w-lg">
        <Card>
          <CardContent className="p-8 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-amber-100 rounded-full">
              <Lock className="h-8 w-8 text-amber-700" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">
              Upload Bukti Transfer Terkunci
            </h1>
            <p className="text-gray-600 text-sm">{pesanTerkunci}</p>
            <Link
              href={`/pendaftaran/sukses?nomor=${pendaftaran.nomorPendaftaran}`}
            >
              <div className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                <ArrowLeft className="h-4 w-4" />
                Kembali ke halaman hasil pendaftaran
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
