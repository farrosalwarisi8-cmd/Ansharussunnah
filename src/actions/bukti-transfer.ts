// src/actions/bukti-transfer.ts

"use server"

import prisma from "@/lib/prisma"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import { validateFile, kanonikEkstensiDariFile } from "@/lib/storage"
import { rateLimitAsync, getClientIpFromHeaders } from "@/lib/rate-limit"
import {
  isPendaftaranTokenValid,
  isTokenAksesBentukValid,
  isTokenAksesBelumKedaluwarsa,
} from "@/lib/pendaftaran-token"
import type { ActionResponse } from "@/types"
import { revalidatePath } from "next/cache"
import { nanoid } from "nanoid"

// Ekstensi yang diizinkan (SPI/whitelist), kombinasi dengan magic bytes di validateFile
const ALLOWED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "pdf",
])

function normalizeNomor(nomor: string): string {
  return nomor.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "")
}

/** Label tahap untuk pesan ke pendaftar (bukan istilah teknis). */
function labelTahap(tahap: "TAHAP_1" | "TAHAP_2"): string {
  return tahap === "TAHAP_1" ? "tahap 1 (biaya pendaftaran)" : "tahap 2 (daftar ulang)"
}

/**
 * Upload bukti transfer PENDAFTARAN.
 *
 * Keamanan: file DIKIRIM ke server dan diunggah oleh server (service role) ke
 * Supabase Storage. Klien tidak pernah menentukan path file — path dibuat
 * server-side dengan nanoid sehingga path/URL dari klien tidak bisa dipalsukan
 * atau digunakan untuk path traversal / bucket injection.
 */
export async function uploadBuktiTransferPendaftaran(
  formData: FormData
): Promise<ActionResponse> {
  try {
    // Rate Limit: maksimal 10 upload per 10 menit per IP
    const ip = await getClientIpFromHeaders()
    const limiter = await rateLimitAsync(`upload-bukti-transfer:${ip}`, {
      maxRequests: 10,
      windowMs: 10 * 60 * 1000, // 10 menit
    })
    if (!limiter.success) {
      return {
        success: false,
        message: "Terlalu banyak percobaan upload. Silakan coba lagi dalam 10 menit.",
      }
    }

    const nomorPendaftaran = normalizeNomor(
      (formData.get("nomorPendaftaran") as string) || ""
    )
    const file = formData.get("file") as File | null

    if (!nomorPendaftaran || !file) {
      return {
        success: false,
        message: "Data bukti transfer tidak lengkap",
      }
    }

    // KEAMANAN: token akses rahasia pemilik pendaftaran — wajib selain nomor.
    const tokenAkses = (formData.get("tokenAkses") as string) || ""
    if (!isTokenAksesBentukValid(tokenAkses)) {
      return {
        success: false,
        message: "Kredensial akses pendaftaran tidak valid",
      }
    }

    // Rate limit per NOMOR pendaftaran (anti brute-force token satu pendaftaran).
    const nomorLimiter = await rateLimitAsync(
      `upload-bukti-transfer:${nomorPendaftaran}`,
      { maxRequests: 20, windowMs: 10 * 60 * 1000 }
    )
    if (!nomorLimiter.success) {
      return {
        success: false,
        message:
          "Terlalu banyak percobaan untuk nomor ini. Silakan coba lagi dalam 10 menit.",
      }
    }

    // Validasi magic bytes + ukuran file (server-side, bukan hanya klien)
    const validation = await validateFile(file)
    if (!validation.valid) {
      return {
        success: false,
        message: validation.error || "Berkas yang diunggah tidak valid",
      }
    }

    // Ekstensi kanonik dari magic bytes (D2) — bukan dari file.name klien.
    const fileExt = await kanonikEkstensiDariFile(file, validation)
    if (!fileExt || !ALLOWED_EXTENSIONS.has(fileExt)) {
      return {
        success: false,
        message:
          "Format berkas tidak valid (gunakan JPG, PNG, WEBP, atau PDF)",
      }
    }

    // Cek apakah pendaftaran ada + valid untuk upload
    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { nomorPendaftaran, deleted_at: null },
    })

    if (!pendaftaran) {
      return {
        success: false,
        message: "Nomor pendaftaran tidak ditemukan",
      }
    }

    // KEAMANAN: verifikasi token pemilik terhadap hash yang tersimpan
    // (timing-safe). Dicek SEBELUM status agar pemegang token salah tidak bisa
    // melihat/menebak status pendaftaran.
    if (!isPendaftaranTokenValid(pendaftaran.tokenAksesHash, tokenAkses)) {
      return {
        success: false,
        message: "Kredensial akses pendaftaran tidak valid",
      }
    }

    // Masa berlaku token: 90 hari sejak pendaftaran dibuat. Setelah lewat,
    // alur publik mengunci dan pemilik diarahkan menghubungi panitia.
    if (!isTokenAksesBelumKedaluwarsa(pendaftaran.tokenAksesExpiraAt)) {
      return {
        success: false,
        message:
          "Masa berlaku akses pendaftaran sudah habis (90 hari). Silakan hubungi panitia PPDB.",
      }
    }

    // CATATAN (OTP DIHAPUS): gerbang emailOrangTuaTerverifikasiAt dibuang.
    // OTP tidak lagi syarat upload bukti pembayaran; keaslian pendaftaran
    // tetap terjaga token akses + rate limit per IP & per nomor. Pemeriksaan
    // keabsahan kontak wali kini dilakukan panitia sebelum approval
    // (konfirmasi kontak wali), bukan lewat OTP email.

    // ============ TAHAP PEMBAYARAN (divalidasi DI SERVER) ============
    //
    // Tahap tidak boleh ditentukan browser begitu saja: nilai hanya diterima
    // bila persis TAHAP_1 atau TAHAP_2, dan hak upload tiap tahap diperiksa
    // dari status pendaftaran, bukan dari tombol yang diklik.
    //
    //   TAHAP_1 (biaya pendaftaran) boleh diunggah selama belum DITERIMA dan
    //           tahap 1 belum menunggu-verifikasi/lunas.
    //   TAHAP_2 (daftar ulang + uang gedung + sarpras) hanya boleh setelah
    //           panitia menetapkan LULUS. TIDAK_LULUS mengunci tahap 2.
    const tahapRaw = ((formData.get("tahapPembayaran") as string) || "TAHAP_1").trim()
    if (tahapRaw !== "TAHAP_1" && tahapRaw !== "TAHAP_2") {
      return { success: false, message: "Tahap pembayaran tidak valid" }
    }
    const tahapPembayaran = tahapRaw

    if (pendaftaran.status === "DITERIMA") {
      return {
        success: false,
        message:
          "Pendaftaran sudah diterima (final). Tidak ada pembayaran lain yang perlu diunggah.",
      }
    }

    const statusTahap =
      tahapPembayaran === "TAHAP_1"
        ? pendaftaran.statusPembayaranTahap1
        : pendaftaran.statusPembayaranTahap2

    if (statusTahap === "DITERIMA") {
      return {
        success: false,
        message: `Pembayaran ${labelTahap(tahapPembayaran)} sudah diverifikasi dan lunas. Tidak perlu upload ulang.`,
      }
    }
    if (statusTahap === "MENUNGGU_VERIFIKASI") {
      return {
        success: false,
        message: `Bukti pembayaran ${labelTahap(tahapPembayaran)} sedang menunggu verifikasi panitia. Mohon tunggu hasilnya.`,
      }
    }

    if (tahapPembayaran === "TAHAP_2") {
      if (pendaftaran.statusKelulusan === "TIDAK_LULUS") {
        return {
          success: false,
          message:
            "Calon santri dinyatakan tidak lulus seleksi, jadi pembayaran tahap 2 tidak dibuka. Hubungi panitia PPDB bila ada pertanyaan.",
        }
      }
      if (pendaftaran.statusKelulusan !== "LULUS") {
        return {
          success: false,
          message:
            "Pembayaran tahap 2 baru dibuka setelah panitia menyatakan calon santri LULUS seleksi.",
        }
      }
      // LULUS saja belum cukup: nominal tahap 2 harus sudah di-snapshot dari
      // konfigurasi biaya yang DISIMPAN admin (0 pun sah bila daftar ulang gratis).
      if (!pendaftaran.biayaTahap2Siap) {
        return {
          success: false,
          message:
            "Tagihan tahap 2 belum dibuka karena konfigurasi biaya daftar ulang belum disimpan. Silakan hubungi panitia PPDB.",
        }
      }
    }

    // Nominal target dihitung dari snapshot biaya pendaftaran — bukan dari
    // angka yang dikirim browser.
    const nominalDiharapkan =
      tahapPembayaran === "TAHAP_1"
        ? Number(pendaftaran.biayaPendaftaran)
        : Number(pendaftaran.biayaDaftarUlang) +
          Number(pendaftaran.biayaUangGedung) +
          Number(pendaftaran.biayaSarpras)

    // Nominal yang DIKLAIM pendaftar (opsional). Disimpan sebagai klaim untuk
    // membantu admin mencocokkan; tidak pernah dipakai menentukan status lunas.
    const nominalDibayarRaw = ((formData.get("nominalDibayar") as string) || "")
      .replace(/[^\d]/g, "")
      .trim()
    let nominalDibayar: number | null = null
    if (nominalDibayarRaw) {
      const n = Number(nominalDibayarRaw)
      if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) {
        return {
          success: false,
          message: "Nominal yang dibayar tidak valid (isi angka rupiah, maksimal Rp 100.000.000)",
        }
      }
      nominalDibayar = n
    }

    const catatanPendaftar =
      ((formData.get("catatanPendaftar") as string) || "").trim().slice(0, 200) || null

    // Server-side upload dengan service role. Path ditentukan server,
    // tidak menerima input path apapun dari klien.
    const supabaseAdmin = createSupabaseAdmin()
    const generatedName = `${nanoid(12)}.${fileExt}`
    const filePath = `transfer/${nomorPendaftaran}/${generatedName}`

    const arrayBuffer = await file.arrayBuffer()
    const { error: uploadError } = await supabaseAdmin.storage
      .from("bukti-transfer")
      .upload(filePath, arrayBuffer, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || undefined,
      })

    if (uploadError) {
      console.error("Storage upload error:", uploadError)
      return {
        success: false,
        message:
          "Gagal mengunggah bukti transfer. Pastikan format dan ukuran file sesuai (maks. 5 MB).",
      }
    }

    // Buat record bukti transfer + update status pendaftaran secara ATOMIC.
    // Jika record gagal dibuat, file yang barusan diunggah dibersihkan.
    try {
      await prisma.$transaction(
        async (tx) => {
          await tx.buktiTransferPendaftaran.create({
            data: {
              pendaftaranId: pendaftaran.id,
              urlFile: filePath,
              namaFile: file.name,
              ukuranFile: file.size,
              status: "PENDING",
              tahapPembayaran,
              nominalDiharapkan,
              nominalDibayar,
              catatanPendaftar,
            },
          })

          // Update status pendaftaran: hanya tahap yang sedang diunggah yang
          // berubah. Tahap lain tidak disentuh supaya bukti satu tahap tidak
          // bisa "menghidupkan" tahap yang belum waktunya.
          await tx.pendaftaran.update({
            where: { id: pendaftaran.id },
            data: {
              status: "MENUNGGU_VERIFIKASI",
              alasanPenolakan: null,
              ...(tahapPembayaran === "TAHAP_1"
                ? { statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" }
                : { statusPembayaranTahap2: "MENUNGGU_VERIFIKASI" }),
            },
          })
        },
        { timeout: 10000, maxWait: 3000 }
      )
    } catch (dbError) {
      // Cleanup: hapus file yang baru diunggah agar tidak jadi file yatim
      await supabaseAdmin.storage
        .from("bukti-transfer")
        .remove([filePath])
        .catch(() => {})
      throw dbError
    }

    revalidatePath("/dashboard/pendaftaran")

    return {
      success: true,
      message: `Bukti pembayaran ${labelTahap(tahapPembayaran)} berhasil diupload. Menunggu verifikasi panitia.`,
    }
  } catch (error) {
    console.error("Error uploadBuktiTransfer:", error)
    return {
      success: false,
      message: "Gagal mengupload bukti transfer. Silakan coba lagi.",
    }
  }
}