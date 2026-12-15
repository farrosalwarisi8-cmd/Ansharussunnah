// src/actions/verifikasi-tahap.ts
//
// Verifikasi pembayaran PPDB DUA TAHAP dan penetapan kelulusan.
//
// Kenapa dipisah dari src/actions/verifikasi.ts:
//   `verifikasiPendaftaran` adalah satu action besar yang mencampur pemeriksaan
//   bukti, keputusan, dan pembuatan akun. Alur dua tahap butuh tiga keputusan
//   yang berbeda dan berurutan:
//
//     1. verifikasiPembayaranTahap1  → biaya pendaftaran lunas, masuk seleksi
//     2. tetapkanKelulusan           → LULUS / TIDAK_LULUS (dengan alasan)
//     3. verifikasiPembayaranTahap2  → daftar ulang lunas → penerimaan final
//
//   Ketiganya memakai state machine klaim (`status`, SEDANG_DIPROSES) yang sudah
//   ada untuk penerimaan final, sehingga dua admin yang menekan tombol bersamaan
//   tetap tidak bisa membuat akun ganda.
//
// Aturan akses (mengikuti pola repository):
//   - verifikasi pembayaran  : SUPER_ADMIN, ADMIN_AKADEMIK, ADMIN_KEUANGAN, GURU(isAdmin)
//   - penetapan kelulusan    : requireGuruAdmin (akademik)
//   - penerimaan final       : requireGuruAdmin (karena membuat akun Auth/User)

"use server"

import prisma from "@/lib/prisma"
import { requireGuruAdmin, requireRole } from "@/lib/auth"
import { Prisma, Role, StatusPembayaranPPDB } from "@prisma/client"
import { AppError, toUserFriendlyError } from "@/lib/prisma-error"
import { bolehVerifikasiPembayaranPPDB } from "@/lib/akses-ppdb"
import { normalisasiNoHp } from "@/lib/kontak"
import {
  REKENING_PPDB_DEFAULT,
  hitungBiayaTahap2,
  resolveBiayaJenjang,
} from "@/lib/biaya-ppdb"
import {
  kirimNotifikasiWali,
  labelDaftarKanal,
  ringkasanKanalGagal,
  type HasilNotifikasi,
} from "@/lib/notifikasi-wali"
import {
  sendPendaftaranBerhasilWhatsapp,
  sendKelulusanWhatsapp,
  sendPembayaranTahap1DiterimaWhatsapp,
  sendPembayaranTahap2DiterimaWhatsapp,
  sendPendaftaranDitolakWhatsapp,
  sendTokenBaruWhatsapp,
} from "@/lib/whatsapp"
import {
  sendPendaftaranBerhasilEmail,
  sendPendaftaranDitolakEmail,
} from "@/lib/email"
import {
  sendKelulusanEmail,
  sendPembayaranTahap1DiterimaEmail,
  sendPembayaranTahap2DiterimaEmail,
  sendTokenBaruEmail,
} from "@/lib/email-ppdb-tahap"
import { verifikasiPendaftaran } from "./verifikasi"
import type { ActionResponse } from "@/types"
import { revalidatePath } from "next/cache"
import { nanoid } from "nanoid"
import {
  hashTokenAkses,
  hitungTokenAksesExpiraAt,
} from "@/lib/pendaftaran-token"

type Tahap = "TAHAP_1" | "TAHAP_2"

function labelTahap(tahap: Tahap): string {
  return tahap === "TAHAP_1" ? "tahap 1 (biaya pendaftaran)" : "tahap 2 (daftar ulang)"
}

/** Guard khusus domain keuangan: ADMIN_KEUANGAN boleh memverifikasi pembayaran. */
async function requireAdminPembayaranPPDB() {
  const user = await requireRole([
    Role.SUPER_ADMIN,
    Role.ADMIN_AKADEMIK,
    Role.ADMIN_KEUANGAN,
    Role.GURU,
  ])
  if (!bolehVerifikasiPembayaranPPDB(user.role, user.isAdmin)) {
    throw new AppError("Akses ditolak: Fitur ini hanya untuk admin")
  }
  return user
}

/** Ringkasan singkat hasil kirim notifikasi untuk pesan balikan admin. */
function ringkasNotifikasi(hasil: HasilNotifikasi): string {
  if (hasil.terkirim) {
    const gagal = ringkasanKanalGagal(hasil)
    return ` Pemberitahuan dikirim via ${labelDaftarKanal(hasil.kanalTerkirim)}.${gagal ? ` Catatan: ${gagal}.` : ""}`
  }
  return ` Pemberitahuan GAGAL terkirim${hasil.error ? ` (${hasil.error})` : ""}. Mohon informasikan manual ke wali.`
}

const pilihPendaftaran = {
  id: true,
  nomorPendaftaran: true,
  namaLengkap: true,
  namaOrangTua: true,
  noHpOrangTua: true,
  emailOrangTua: true,
  kontakWa: true,
  dokKartuKeluarga: true,
  dokAkteLahir: true,
  dokFoto: true,
  status: true,
  statusKelulusan: true,
  statusPembayaranTahap1: true,
  statusPembayaranTahap2: true,
  biayaPendaftaran: true,
  biayaDaftarUlang: true,
  biayaUangGedung: true,
  biayaSarpras: true,
  biayaTahap2Siap: true,
  bankNama: true,
  bankNoRekening: true,
  bankAtasNama: true,
  jenjangTujuan: {
    select: {
      nama: true,
      biayaDaftarUlang: true,
      biayaUangGedung: true,
      biayaSarpras: true,
    },
  },
} as const

/**
 * Verifikasi bukti pembayaran TAHAP 1 (biaya pendaftaran).
 *
 * Menerima pembayaran TIDAK membuat akun dan TIDAK mengubah status menjadi
 * DITERIMA. Setelah diterima, pendaftar hanya masuk antrean seleksi.
 */
export async function verifikasiPembayaranTahap1(payload: {
  pendaftaranId: string
  buktiId: string
  aksi: "TERIMA" | "TOLAK"
  catatan?: string
}): Promise<ActionResponse> {
  try {
    const petugas = await requireAdminPembayaranPPDB()

    if (payload.aksi !== "TERIMA" && payload.aksi !== "TOLAK") {
      return { success: false, message: "Aksi verifikasi tidak valid" }
    }
    const catatan = (payload.catatan ?? "").trim().slice(0, 500)
    if (payload.aksi === "TOLAK" && catatan.length < 5) {
      return {
        success: false,
        message: "Alasan penolakan wajib diisi (minimal 5 karakter)",
      }
    }

    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: payload.pendaftaranId, deleted_at: null },
      select: { ...pilihPendaftaran, buktiTransfer: { where: { id: payload.buktiId } } },
    })
    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" }
    }
    const bukti = pendaftaran.buktiTransfer[0]
    if (!bukti) {
      return { success: false, message: "Bukti pembayaran tidak ditemukan" }
    }
    if (bukti.tahapPembayaran !== "TAHAP_1") {
      return {
        success: false,
        message:
          "Bukti ini bukan bukti pembayaran tahap 1. Gunakan verifikasi tahap 2.",
      }
    }
    if (pendaftaran.status === "DITERIMA") {
      return {
        success: true,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah DITERIMA (final). Tidak ada yang diubah.`,
      }
    }
    if (bukti.status === "DITERIMA" && pendaftaran.statusPembayaranTahap1 === "DITERIMA") {
      return {
        success: true,
        message: `Pembayaran ${labelTahap("TAHAP_1")} sudah diverifikasi sebelumnya. Tidak ada perubahan.`,
      }
    }
    if (bukti.status !== "PENDING") {
      return {
        success: false,
        message: "Bukti ini sudah diproses admin lain. Mohon refresh halaman.",
      }
    }

    await prisma.$transaction(
      async (tx) => {
        // Klaim atomik: hanya satu admin yang bisa memindahkan PENDING → final.
        const claimed = await tx.buktiTransferPendaftaran.updateMany({
          where: { id: bukti.id, status: "PENDING", tahapPembayaran: "TAHAP_1" },
          data: {
            status: payload.aksi === "TERIMA" ? "DITERIMA" : "DITOLAK",
            catatanVerifikasi: catatan || null,
            diverifikasiOlehId: petugas.id,
            waktuVerifikasi: new Date(),
          },
        })
        if (claimed.count === 0) {
          throw new AppError(
            "Bukti ini sudah diproses admin lain. Silakan refresh halaman."
          )
        }

        await tx.pendaftaran.update({
          where: { id: pendaftaran.id },
          data: {
            statusPembayaranTahap1:
              payload.aksi === "TERIMA"
                ? StatusPembayaranPPDB.DITERIMA
                : StatusPembayaranPPDB.DITOLAK,
            // Diterima = masuk antrean seleksi; ditolak = tetap di antrean
            // verifikasi supaya pendaftar bisa mengunggah ulang bukti.
            ...(payload.aksi === "TERIMA"
              ? { status: "MENUNGGU_VERIFIKASI" }
              : {}),
          },
        })
      },
      { timeout: 10000, maxWait: 5000 }
    )

    revalidatePath("/dashboard/verifikasi-pendaftaran")

    if (payload.aksi === "TOLAK") {
      const hasilNotif = await kirimNotifikasiPenolakan({
        pendaftaran,
        tahap: "TAHAP_1",
        buktiId: bukti.id,
        alasan: catatan,
        catatanAdmin: null,
      })
      return {
        success: true,
        message:
          `Bukti ${labelTahap("TAHAP_1")} ${pendaftaran.nomorPendaftaran} DITOLAK. Pendaftar masih bisa mengunggah bukti baru.` +
          ringkasNotifikasi(hasilNotif),
      }
    }

    const hasilNotif = await kirimNotifikasiTahap1Diterima(pendaftaran, bukti.id)
    return {
      success: true,
      message:
        `Pembayaran ${labelTahap("TAHAP_1")} ${pendaftaran.nomorPendaftaran} DITERIMA. Pendaftar masuk antrean seleksi; belum ada akun yang dibuat.` +
        ringkasNotifikasi(hasilNotif),
    }
  } catch (error: unknown) {
    console.error("Error verifikasiPembayaranTahap1:", error)
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal memverifikasi pembayaran tahap 1. Silakan coba lagi."
      ),
    }
  }
}

/**
 * Tetapkan hasil seleksi.
 *
 * `LULUS` membuka tahap 2 dan mengirim rincian biaya daftar ulang. Akun TIDAK
 * dibuat di sini. `TIDAK_LULUS` mewajibkan alasan dan menutup pendaftaran.
 *
 * Override: `paksaTanpaPembayaran` hanya boleh dipakai bila admin menulis
 * `paksaAlasan` (minimal 10 karakter) — jejaknya tersimpan di catatanKelulusan.
 */
export async function tetapkanKelulusan(payload: {
  pendaftaranId: string
  hasil: "LULUS" | "TIDAK_LULUS"
  catatan?: string
  alasanPenolakan?: string
  paksaTanpaPembayaran?: boolean
  paksaAlasan?: string
}): Promise<ActionResponse> {
  try {
    const petugas = await requireGuruAdmin()

    if (payload.hasil !== "LULUS" && payload.hasil !== "TIDAK_LULUS") {
      return { success: false, message: "Hasil seleksi tidak valid" }
    }
    const catatan = (payload.catatan ?? "").trim().slice(0, 500)
    const alasan = (payload.alasanPenolakan ?? "").trim().slice(0, 500)
    if (payload.hasil === "TIDAK_LULUS" && alasan.length < 5) {
      return {
        success: false,
        message: "Alasan tidak lulus wajib diisi (minimal 5 karakter)",
      }
    }
    const paksaAlasan = (payload.paksaAlasan ?? "").trim()
    if (payload.paksaTanpaPembayaran && paksaAlasan.length < 10) {
      return {
        success: false,
        message:
          "Override tanpa pembayaran tahap 1 wajib disertai alasan tertulis (minimal 10 karakter).",
      }
    }

    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: payload.pendaftaranId, deleted_at: null },
      select: pilihPendaftaran,
    })
    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" }
    }

    // Idempoten: keputusan yang sudah ada tidak ditimpa diam-diam. Pengecualian:
    // LULUS yang tercatat saat konfigurasi tahap 2 belum siap → snapshot tahap 2
    // boleh disusulkan supaya tagihan bisa dibuka.
    if (
      pendaftaran.statusKelulusan === payload.hasil &&
      !(payload.hasil === "LULUS" && !pendaftaran.biayaTahap2Siap)
    ) {
      return {
        success: true,
        message: `Status kelulusan ${pendaftaran.nomorPendaftaran} sudah ${payload.hasil}. Tidak ada perubahan.`,
      }
    }
    if (pendaftaran.statusKelulusan !== "MENUNGGU_SELEKSI") {
      return {
        success: false,
        message: `Status kelulusan ${pendaftaran.nomorPendaftaran} sudah final (${pendaftaran.statusKelulusan}). Hubungi super admin bila perlu koreksi.`,
      }
    }
    if (pendaftaran.status === "DITERIMA") {
      return {
        success: false,
        message: "Pendaftaran sudah diterima final; status kelulusan tidak diubah.",
      }
    }

    // Syarat: pembayaran tahap 1 sudah diverifikasi, kecuali override tercatat.
    if (
      pendaftaran.statusPembayaranTahap1 !== "DITERIMA" &&
      !payload.paksaTanpaPembayaran
    ) {
      return {
        success: false,
        message:
          "Pembayaran tahap 1 belum diverifikasi. Verifikasi bukti tahap 1 dulu, atau pakai override dengan alasan tertulis.",
      }
    }

    // Syarat membuka tahap 2: konfigurasi biaya daftar ulang sudah DISIMPAN
    // admin. Nilai 0 sah (daftar ulang gratis) — yang ditolak adalah menagih
    // dari konfigurasi yang belum pernah disimpan.
    const biayaJenjang = resolveBiayaJenjang(pendaftaran.jenjangTujuan.nama, {
      biayaPendaftaranPPDB: pendaftaran.biayaPendaftaran.toString(),
      biayaDaftarUlang:
        pendaftaran.jenjangTujuan.biayaDaftarUlang != null
          ? pendaftaran.jenjangTujuan.biayaDaftarUlang.toString()
          : null,
      biayaUangGedung:
        pendaftaran.jenjangTujuan.biayaUangGedung != null
          ? pendaftaran.jenjangTujuan.biayaUangGedung.toString()
          : null,
      biayaSarpras:
        pendaftaran.jenjangTujuan.biayaSarpras != null
          ? pendaftaran.jenjangTujuan.biayaSarpras.toString()
          : null,
    })
    const bukaTahap2 = payload.hasil === "LULUS"
    if (bukaTahap2 && !biayaJenjang.daftarUlangDiatur) {
      return {
        success: false,
        message:
          "Konfigurasi biaya tahap 2 belum disimpan. Simpan biaya daftar ulang terlebih dahulu di menu Biaya PPDB. Nilai 0 boleh digunakan jika daftar ulang gratis.",
      }
    }

    const catatanKelulusan = [
      catatan || null,
      payload.paksaTanpaPembayaran
        ? `OVERRIDE tanpa pembayaran tahap 1: ${paksaAlasan}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 1000)

    await prisma.$transaction(
      async (tx) => {
        const claimed = await tx.pendaftaran.updateMany({
          where: {
            id: pendaftaran.id,
            statusKelulusan: "MENUNGGU_SELEKSI",
            status: { not: "DITERIMA" },
          },
          data:
            payload.hasil === "LULUS"
              ? {
                  statusKelulusan: "LULUS",
                  waktuKelulusan: new Date(),
                  lulusOlehId: petugas.id,
                  catatanKelulusan: catatanKelulusan || null,
                  status: "MENUNGGU_VERIFIKASI",
                  // Snapshot tahap 2 diambil dari konfigurasi yang DISIMPAN
                  // admin saat ini, bukan dari angka yang dikarang sistem.
                  biayaDaftarUlang: new Prisma.Decimal(biayaJenjang.biayaDaftarUlang),
                  biayaUangGedung: new Prisma.Decimal(biayaJenjang.biayaUangGedung),
                  biayaSarpras: new Prisma.Decimal(biayaJenjang.biayaSarpras),
                  biayaTahap2Siap: true,
                }
              : {
                  statusKelulusan: "TIDAK_LULUS",
                  waktuKelulusan: new Date(),
                  lulusOlehId: petugas.id,
                  catatanKelulusan: catatanKelulusan || null,
                  status: "DITOLAK",
                  alasanPenolakan: alasan,
                  diverifikasiOlehId: petugas.id,
                  waktuVerifikasi: new Date(),
                },
        })
        if (claimed.count === 0) {
          throw new AppError(
            "Status kelulusan sudah diproses admin lain. Silakan refresh halaman."
          )
        }
      },
      { timeout: 10000, maxWait: 5000 }
    )

    revalidatePath("/dashboard/verifikasi-pendaftaran")

    const hasilNotif =
      payload.hasil === "LULUS"
        ? await kirimNotifikasiLulus(pendaftaran, {
            biayaDaftarUlang: biayaJenjang.biayaDaftarUlang,
            biayaUangGedung: biayaJenjang.biayaUangGedung,
            biayaSarpras: biayaJenjang.biayaSarpras,
          })
        : await kirimNotifikasiPenolakan({
            pendaftaran,
            tahap: null,
            buktiId: null,
            alasan,
            catatanAdmin: catatan || null,
          })

    return {
      success: true,
      message:
        payload.hasil === "LULUS"
          ? `Pendaftaran ${pendaftaran.nomorPendaftaran} dinyatakan LULUS. Pembayaran tahap 2 (total Rp ${hitungBiayaTahap2(biayaJenjang).toLocaleString("id-ID")}) dibuka; akun belum dibuat.` +
            ringkasNotifikasi(hasilNotif)
          : `Pendaftaran ${pendaftaran.nomorPendaftaran} dinyatakan TIDAK LULUS.` +
            ringkasNotifikasi(hasilNotif),
    }
  } catch (error: unknown) {
    console.error("Error tetapkanKelulusan:", error)
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal menetapkan kelulusan. Silakan coba lagi."
      ),
    }
  }
}

/**
 * Verifikasi bukti pembayaran TAHAP 2 dan penerimaan final.
 *
 * TERIMA: menandai tahap 2 lunas, lalu menjalankan penerimaan final
 * (pembuatan akun + kredensial) yang sudah ada di `verifikasiPendaftaran`.
 * Bila penerimaan final gagal, status tahap 2 dikembalikan agar tidak ada
 * "lunas" tanpa akun. State machine SEDANG_DIPROSES di sana yang menjamin
 * hanya satu admin bisa menyelesaikan penerimaan.
 *
 * TOLAK: status kelulusan TETAP LULUS supaya pendaftar bisa mengunggah ulang.
 */
export async function verifikasiPembayaranTahap2(payload: {
  pendaftaranId: string
  buktiId: string
  aksi: "TERIMA" | "TOLAK"
  catatan?: string
  kelasTujuanId?: string
}): Promise<ActionResponse> {
  try {
    if (payload.aksi !== "TERIMA" && payload.aksi !== "TOLAK") {
      return { success: false, message: "Aksi verifikasi tidak valid" }
    }
    // ADMIN_KEUANGAN boleh memverifikasi pembayaran tahap 2. Penerimaan final
    // berjalan OTOMATIS setelah syaratnya lengkap, jadi guard di sini adalah
    // guard domain pembayaran — bukan keputusan akademik.
    const petugas = await requireAdminPembayaranPPDB()

    const catatan = (payload.catatan ?? "").trim().slice(0, 500)
    if (payload.aksi === "TOLAK" && catatan.length < 5) {
      return {
        success: false,
        message: "Alasan penolakan wajib diisi (minimal 5 karakter)",
      }
    }

    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: payload.pendaftaranId, deleted_at: null },
      select: { ...pilihPendaftaran, buktiTransfer: { where: { id: payload.buktiId } } },
    })
    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" }
    }
    const bukti = pendaftaran.buktiTransfer[0]
    if (!bukti) {
      return { success: false, message: "Bukti pembayaran tidak ditemukan" }
    }
    if (bukti.tahapPembayaran !== "TAHAP_2") {
      return {
        success: false,
        message:
          "Bukti ini bukan bukti pembayaran tahap 2. Gunakan verifikasi tahap 1.",
      }
    }
    if (pendaftaran.statusKelulusan !== "LULUS") {
      return {
        success: false,
        message:
          "Pembayaran tahap 2 hanya berlaku untuk calon santri berstatus LULUS.",
      }
    }
    if (!pendaftaran.biayaTahap2Siap) {
      return {
        success: false,
        message:
          "Tagihan tahap 2 belum disiapkan: konfigurasi biaya daftar ulang belum disimpan admin.",
      }
    }
    if (pendaftaran.status === "DITERIMA") {
      return {
        success: true,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah DITERIMA (final). Tidak ada akun baru yang dibuat.`,
      }
    }
    if (bukti.status !== "PENDING") {
      return {
        success: false,
        message: "Bukti ini sudah diproses admin lain. Mohon refresh halaman.",
      }
    }

    if (payload.aksi === "TOLAK") {
      await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.buktiTransferPendaftaran.updateMany({
            where: { id: bukti.id, status: "PENDING", tahapPembayaran: "TAHAP_2" },
            data: {
              status: "DITOLAK",
              catatanVerifikasi: catatan,
              diverifikasiOlehId: petugas.id,
              waktuVerifikasi: new Date(),
            },
          })
          if (claimed.count === 0) {
            throw new AppError(
              "Bukti ini sudah diproses admin lain. Silakan refresh halaman."
            )
          }
          await tx.pendaftaran.update({
            where: { id: pendaftaran.id },
            data: { statusPembayaranTahap2: StatusPembayaranPPDB.DITOLAK },
          })
        },
        { timeout: 10000, maxWait: 5000 }
      )

      revalidatePath("/dashboard/verifikasi-pendaftaran")

      const hasilNotif = await kirimNotifikasiPenolakan({
        pendaftaran,
        tahap: "TAHAP_2",
        buktiId: bukti.id,
        alasan: catatan,
        catatanAdmin: null,
      })
      return {
        success: true,
        message:
          `Bukti ${labelTahap("TAHAP_2")} ${pendaftaran.nomorPendaftaran} DITOLAK. Status LULUS dipertahankan; pendaftar dapat mengunggah ulang.` +
          ringkasNotifikasi(hasilNotif),
      }
    }

    // ---- TERIMA: tandai lunas, lalu jalankan penerimaan final ----
    await prisma.$transaction(
      async (tx) => {
        const claimed = await tx.buktiTransferPendaftaran.updateMany({
          where: { id: bukti.id, status: "PENDING", tahapPembayaran: "TAHAP_2" },
          data: {
            status: "DITERIMA",
            catatanVerifikasi: catatan || null,
            diverifikasiOlehId: petugas.id,
            waktuVerifikasi: new Date(),
          },
        })
        if (claimed.count === 0) {
          throw new AppError(
            "Bukti ini sudah diproses admin lain. Silakan refresh halaman."
          )
        }
        await tx.pendaftaran.update({
          where: { id: pendaftaran.id },
          data: {
            statusPembayaranTahap2: StatusPembayaranPPDB.DITERIMA,
            waktuDaftarUlang: new Date(),
          },
        })
      },
      { timeout: 10000, maxWait: 5000 }
    )

    const hasilFinal = await verifikasiPendaftaran({
      pendaftaranId: pendaftaran.id,
      status: "DITERIMA",
      catatanAdmin: catatan || undefined,
      kelasTujuanId: payload.kelasTujuanId,
    })

    if (!hasilFinal.success) {
      // Kompensasi: jangan tinggalkan tahap 2 "lunas" tanpa penerimaan.
      await prisma.$transaction(
        async (tx) => {
          await tx.pendaftaran.updateMany({
            where: { id: pendaftaran.id, status: { not: "DITERIMA" } },
            data: {
              statusPembayaranTahap2: StatusPembayaranPPDB.MENUNGGU_VERIFIKASI,
              waktuDaftarUlang: null,
            },
          })
          await tx.buktiTransferPendaftaran.updateMany({
            where: { id: bukti.id, status: "DITERIMA" },
            data: { status: "PENDING", waktuVerifikasi: null },
          })
        },
        { timeout: 10000, maxWait: 5000 }
      ).catch((err) => {
        console.error("Gagal mengembalikan status tahap 2:", err)
      })
      return {
        success: false,
        message: `Pembayaran tahap 2 tersimpan, tetapi penerimaan final gagal: ${hasilFinal.message}`,
      }
    }

    revalidatePath("/dashboard/verifikasi-pendaftaran")

    const hasilNotif = await kirimNotifikasiTahap2Diterima(pendaftaran, bukti.id)
    return {
      success: true,
      message: `${hasilFinal.message}${ringkasNotifikasi(hasilNotif)}`,
    }
  } catch (error: unknown) {
    console.error("Error verifikasiPembayaranTahap2:", error)
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal memverifikasi pembayaran tahap 2. Silakan coba lagi."
      ),
    }
  }
}

/**
 * Kirim ulang tagihan pembayaran ke wali (dipakai tombol "Kirim Ulang
 * Notifikasi Pembayaran" untuk ADMIN_KEUANGAN dan akademik).
 *
 * Yang dikirim selalu tagihan yang PALING RELEVAN: tahap 1 bila belum lunas,
 * atau tahap 2 bila sudah LULUS dan konfigurasinya siap. Tidak membuat
 * perubahan status apa pun.
 */
export async function kirimUlangTagihanPembayaran(payload: {
  pendaftaranId: string
}): Promise<ActionResponse> {
  try {
    await requireAdminPembayaranPPDB()

    const p = await prisma.pendaftaran.findUnique({
      where: { id: payload.pendaftaranId, deleted_at: null },
      select: pilihPendaftaran,
    })
    if (!p) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" }
    }
    if (p.status === "DITERIMA") {
      return {
        success: false,
        message: "Pendaftaran sudah final (DITERIMA); tidak ada tagihan yang perlu dikirim.",
      }
    }

    const { noHp, email, kontakWa } = kontakWali(p)
    const tagihTahap1 = p.statusPembayaranTahap1 !== "DITERIMA"
    const tagihTahap2 =
      !tagihTahap1 &&
      p.statusKelulusan === "LULUS" &&
      p.biayaTahap2Siap &&
      p.statusPembayaranTahap2 !== "DITERIMA"

    if (!tagihTahap1 && !tagihTahap2) {
      return {
        success: false,
        message:
          "Tidak ada tagihan yang perlu dikirim ulang. Pembayaran tahap 1 sudah diterima dan tahap 2 belum/tidak dibuka.",
      }
    }

    const hasilNotif = tagihTahap1
      ? await amanKirim(`tagihan tahap 1 ${p.nomorPendaftaran}`, () =>
          kirimNotifikasiWali({
            noHp,
            email,
            kirimWhatsapp: noHp
              ? () =>
                  sendPendaftaranBerhasilWhatsapp({
                    noHpOrangTua: noHp,
                    namaOrangTua: p.namaOrangTua,
                    namaSiswa: p.namaLengkap,
                    nomorPendaftaran: p.nomorPendaftaran,
                    jenjangNama: p.jenjangTujuan.nama,
                    biayaPendaftaran: Number(p.biayaPendaftaran),
                    biayaUangGedung: Number(p.biayaUangGedung),
                    biayaSarpras: Number(p.biayaSarpras),
                    bankNama: p.bankNama ?? REKENING_PPDB_DEFAULT.bankNama,
                    bankNoRekening:
                      p.bankNoRekening ?? REKENING_PPDB_DEFAULT.bankNoRekening,
                    bankAtasNama:
                      p.bankAtasNama ?? REKENING_PPDB_DEFAULT.bankAtasNama,
                    kontakWa,
                    sudahUploadKartuKeluarga: Boolean(p.dokKartuKeluarga),
                    sudahUploadAkteLahir: Boolean(p.dokAkteLahir),
                    sudahUploadPasFoto: Boolean(p.dokFoto),
                  })
              : undefined,
            kirimEmail: email
              ? () =>
                  sendPendaftaranBerhasilEmail({
                    namaOrangTua: p.namaOrangTua,
                    emailOrangTua: email,
                    namaSiswa: p.namaLengkap,
                    jenjangNama: p.jenjangTujuan.nama,
                    nomorPendaftaran: p.nomorPendaftaran,
                    biayaPendaftaran: Number(p.biayaPendaftaran),
                    biayaUangGedung: Number(p.biayaUangGedung),
                    biayaSarpras: Number(p.biayaSarpras),
                    bankNama: p.bankNama ?? REKENING_PPDB_DEFAULT.bankNama,
                    bankNoRekening:
                      p.bankNoRekening ?? REKENING_PPDB_DEFAULT.bankNoRekening,
                    bankAtasNama:
                      p.bankAtasNama ?? REKENING_PPDB_DEFAULT.bankAtasNama,
                    kontakWa,
                    namaKontakWa: REKENING_PPDB_DEFAULT.namaKontakWa,
                    sudahUploadKartuKeluarga: Boolean(p.dokKartuKeluarga),
                    sudahUploadAkteLahir: Boolean(p.dokAkteLahir),
                    sudahUploadPasFoto: Boolean(p.dokFoto),
                  })
              : undefined,
          })
        )
      : await kirimNotifikasiLulus(p)

    return {
      success: true,
      message:
        `Tagihan ${tagihTahap1 ? "tahap 1 (biaya pendaftaran)" : "tahap 2 (daftar ulang)"} ${p.nomorPendaftaran} dikirim ulang.` +
        ringkasNotifikasi(hasilNotif),
    }
  } catch (error: unknown) {
    console.error("Error kirimUlangTagihanPembayaran:", error)
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal mengirim ulang tagihan. Silakan coba lagi."
      ),
    }
  }
}

/**
 * Terbitkan token akses pendaftaran BARU untuk wali.
 *
 * Dipakai bila token lama hilang/rusak/kedaluwarsa: token lama langsung
 * tidak berlaku begitu hash baru tersimpan, dan token baru dikirim ke wali
 * lewat WhatsApp/email. Hanya admin akademik (requireGuruAdmin).
 *
 * Keamanan: token plaintext TIDAK pernah dikembalikan ke client dan tidak
 * dicatat di log. Yang tersimpan hanya SHA-256-nya, sama seperti pembuatan
 * pendaftaran. Bila pengiriman gagal, admin diminta menekan tombol lagi
 * (penerbitan berikutnya membuat token lain dan menggantikan yang ini).
 */
export async function terbitkanTokenBaruPendaftaran(payload: {
  pendaftaranId: string
}): Promise<ActionResponse> {
  // Token plaintext hanya hidup di scope fungsi ini: dipakai untuk hash dan
  // pesan ke wali, lalu dibuang. Jangan taruh di return value / log.
  let tokenBaru: string | null = null
  let waktuTerbit: Date | null = null
  try {
    await requireGuruAdmin()

    const p = await prisma.pendaftaran.findUnique({
      where: { id: payload.pendaftaranId, deleted_at: null },
      select: pilihPendaftaran,
    })
    if (!p) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" }
    }
    if (p.status === "DITERIMA" || p.status === "DITOLAK") {
      return {
        success: false,
        message: `Pendaftaran ${p.nomorPendaftaran} sudah ${p.status} (final); token akses tidak dapat diterbitkan ulang.`,
      }
    }

    // tokenAksesHash @unique: tabrakan hash nyaris mustahil (~192 bit),
    // tapi bila terjadi (P2002) coba sekali lagi dengan token segar.
    for (let attempt = 0; attempt < 2; attempt++) {
      tokenBaru = nanoid(32)
      waktuTerbit = new Date()
      try {
        await prisma.pendaftaran.update({
          where: { id: p.id },
          data: {
            tokenAksesHash: hashTokenAkses(tokenBaru),
            tokenAksesExpiraAt: hitungTokenAksesExpiraAt(waktuTerbit),
          },
          select: { id: true },
        })
        break
      } catch (error) {
        const kode =
          error instanceof Prisma.PrismaClientKnownRequestError
            ? error.code
            : null
        if (kode === "P2002" && attempt === 0) continue
        throw error
      }
    }
    if (!tokenBaru || !waktuTerbit) {
      return {
        success: false,
        message: "Gagal menerbitkan token baru. Silakan coba lagi.",
      }
    }

    revalidatePath("/dashboard/verifikasi-pendaftaran")

    const hasilNotif = await kirimNotifikasiTokenBaru(p, tokenBaru, waktuTerbit)
    const tokenDikirim = tokenBaru
    tokenBaru = null
    void tokenDikirim

    if (!hasilNotif.terkirim) {
      return {
        success: false,
        message:
          `Token baru ${p.nomorPendaftaran} sudah tersimpan, tetapi pengiriman ke wali GAGAL${hasilNotif.error ? ` (${hasilNotif.error})` : ""}.` +
          " Token lama sudah tidak berlaku. Tekan tombol Terbitkan Token Baru lagi agar token berikutnya terkirim ke wali.",
      }
    }

    return {
      success: true,
      message:
        `Token akses baru ${p.nomorPendaftaran} diterbitkan (berlaku 90 hari); token lama tidak berlaku lagi.` +
        ringkasNotifikasi(hasilNotif),
    }
  } catch (error: unknown) {
    // Jangan log error mentah: payload Prisma bisa memuat tokenAksesHash/data baru.
    const kode =
      error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null
    console.error(
      "Error terbitkanTokenBaruPendaftaran:",
      kode ? `Prisma error ${kode}` : "error non-Prisma (detail tidak dicatat)"
    )
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal menerbitkan token baru. Silakan coba lagi."
      ),
    }
  } finally {
    tokenBaru = null
  }
}

// ============================================================
// Notifikasi (selalu setelah transaksi; kegagalan tidak membatalkan status)
// ============================================================

type PendaftaranNotif = Prisma.PendaftaranGetPayload<{
  select: typeof pilihPendaftaran
}>

function kontakWali(p: NonNullable<PendaftaranNotif>) {
  return {
    noHp: normalisasiNoHp(p.noHpOrangTua),
    email: (p.emailOrangTua ?? "").trim(),
    kontakWa: p.kontakWa || REKENING_PPDB_DEFAULT.kontakWa,
  }
}

async function amanKirim(
  label: string,
  kirim: () => Promise<HasilNotifikasi>
): Promise<HasilNotifikasi> {
  try {
    return await kirim()
  } catch (error) {
    console.error(`[notifikasi] ${label} gagal:`, error)
    return {
      terkirim: false,
      kanal: null,
      kanalTerkirim: [],
      hasil: {},
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

async function kirimNotifikasiTahap1Diterima(
  p: NonNullable<PendaftaranNotif>,
  buktiId: string
): Promise<HasilNotifikasi> {
  const { noHp, email, kontakWa } = kontakWali(p)
  return amanKirim(`tahap 1 diterima ${p.nomorPendaftaran}`, () =>
    kirimNotifikasiWali({
      noHp,
      email,
      kirimWhatsapp: noHp
        ? () =>
            sendPembayaranTahap1DiterimaWhatsapp({
              noHpOrangTua: noHp,
              namaOrangTua: p.namaOrangTua,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              kontakWa,
              buktiId,
            })
        : undefined,
      kirimEmail: email
        ? () =>
            sendPembayaranTahap1DiterimaEmail({
              namaOrangTua: p.namaOrangTua,
              emailOrangTua: email,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              kontakWa,
              namaKontakWa: REKENING_PPDB_DEFAULT.namaKontakWa,
              buktiId,
            })
        : undefined,
    })
  )
}

async function kirimNotifikasiLulus(
  p: NonNullable<PendaftaranNotif>,
  /** Snapshot tahap 2 yang BARU ditulis saat LULUS (bila ada). */
  biayaTerbaru?: {
    biayaDaftarUlang: number
    biayaUangGedung: number
    biayaSarpras: number
  }
): Promise<HasilNotifikasi> {
  const { noHp, email, kontakWa } = kontakWali(p)
  // Pakai nominal yang baru di-snapshot supaya tagihan di pesan sama persis
  // dengan yang tersimpan (dan tidak memakai nilai lama dari record).
  const biaya = biayaTerbaru ?? {
    biayaDaftarUlang: Number(p.biayaDaftarUlang),
    biayaUangGedung: Number(p.biayaUangGedung),
    biayaSarpras: Number(p.biayaSarpras),
  }
  return amanKirim(`kelulusan ${p.nomorPendaftaran}`, () =>
    kirimNotifikasiWali({
      noHp,
      email,
      kirimWhatsapp: noHp
        ? () =>
            sendKelulusanWhatsapp({
              noHpOrangTua: noHp,
              namaOrangTua: p.namaOrangTua,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              jenjangNama: p.jenjangTujuan.nama,
              ...biaya,
              bankNama: p.bankNama ?? REKENING_PPDB_DEFAULT.bankNama,
              bankNoRekening: p.bankNoRekening ?? REKENING_PPDB_DEFAULT.bankNoRekening,
              bankAtasNama: p.bankAtasNama ?? REKENING_PPDB_DEFAULT.bankAtasNama,
              kontakWa,
            })
        : undefined,
      kirimEmail: email
        ? () =>
            sendKelulusanEmail({
              namaOrangTua: p.namaOrangTua,
              emailOrangTua: email,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              jenjangNama: p.jenjangTujuan.nama,
              ...biaya,
              bankNama: p.bankNama ?? REKENING_PPDB_DEFAULT.bankNama,
              bankNoRekening: p.bankNoRekening ?? REKENING_PPDB_DEFAULT.bankNoRekening,
              bankAtasNama: p.bankAtasNama ?? REKENING_PPDB_DEFAULT.bankAtasNama,
              kontakWa,
              namaKontakWa: REKENING_PPDB_DEFAULT.namaKontakWa,
            })
        : undefined,
    })
  )
}

async function kirimNotifikasiPenolakan(input: {
  pendaftaran: NonNullable<PendaftaranNotif>
  tahap: Tahap | null
  buktiId: string | null
  alasan: string
  catatanAdmin: string | null
}): Promise<HasilNotifikasi> {
  const p = input.pendaftaran
  const { noHp, email, kontakWa } = kontakWali(p)
  return amanKirim(`penolakan ${p.nomorPendaftaran}`, () =>
    kirimNotifikasiWali({
      noHp,
      email,
      kirimWhatsapp: noHp
        ? () =>
            sendPendaftaranDitolakWhatsapp({
              noHpOrangTua: noHp,
              namaOrangTua: p.namaOrangTua,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              alasanPenolakan: input.alasan,
              catatanAdmin: input.catatanAdmin,
              kontakWa,
              tahapPembayaran: input.tahap ?? undefined,
              buktiId: input.buktiId ?? undefined,
            })
        : undefined,
      kirimEmail: email
        ? () =>
            sendPendaftaranDitolakEmail({
              namaOrangTua: p.namaOrangTua,
              emailOrangTua: email,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              alasanPenolakan: input.alasan,
              catatanAdmin: input.catatanAdmin,
              kontakWa,
              tahapPembayaran: input.tahap ?? undefined,
              buktiId: input.buktiId ?? undefined,
            })
        : undefined,
    })
  )
}

async function kirimNotifikasiTahap2Diterima(
  p: NonNullable<PendaftaranNotif>,
  buktiId: string
): Promise<HasilNotifikasi> {
  const { noHp, email, kontakWa } = kontakWali(p)
  return amanKirim(`tahap 2 diterima ${p.nomorPendaftaran}`, () =>
    kirimNotifikasiWali({
      noHp,
      email,
      kirimWhatsapp: noHp
        ? () =>
            sendPembayaranTahap2DiterimaWhatsapp({
              noHpOrangTua: noHp,
              namaOrangTua: p.namaOrangTua,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              kontakWa,
              buktiId,
              akunSudahDibuat: true,
            })
        : undefined,
      kirimEmail: email
        ? () =>
            sendPembayaranTahap2DiterimaEmail({
              namaOrangTua: p.namaOrangTua,
              emailOrangTua: email,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              kontakWa,
              namaKontakWa: REKENING_PPDB_DEFAULT.namaKontakWa,
              buktiId,
              akunSudahDibuat: true,
            })
        : undefined,
    })
  )
}

async function kirimNotifikasiTokenBaru(
  p: NonNullable<PendaftaranNotif>,
  tokenBaru: string,
  waktuTerbit: Date
): Promise<HasilNotifikasi> {
  const { noHp, email, kontakWa } = kontakWali(p)
  return amanKirim(`token baru ${p.nomorPendaftaran}`, () =>
    kirimNotifikasiWali({
      noHp,
      email,
      kirimWhatsapp: noHp
        ? () =>
            sendTokenBaruWhatsapp({
              noHpOrangTua: noHp,
              namaOrangTua: p.namaOrangTua,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              tokenBaru,
              kontakWa,
              waktuTerbit,
            })
        : undefined,
      kirimEmail: email
        ? () =>
            sendTokenBaruEmail({
              namaOrangTua: p.namaOrangTua,
              emailOrangTua: email,
              namaSiswa: p.namaLengkap,
              nomorPendaftaran: p.nomorPendaftaran,
              tokenBaru,
              kontakWa,
              namaKontakWa: REKENING_PPDB_DEFAULT.namaKontakWa,
              waktuTerbit,
            })
        : undefined,
    })
  )
}
