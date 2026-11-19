// src/actions/guru-kelas.ts

"use server"

import prisma from "@/lib/prisma"
import { requireGuru, requireGuruAdmin, isAcademicAdminRole } from "@/lib/auth"
import { verifyGuruAksesKelas } from "@/lib/guru-auth"
import {
  assignGuruKeKelasSchema,
  type AssignGuruKeKelasValues,
} from "@/lib/validations/guru"
import { guruCocokKelas } from "@/lib/guru-kelas-gender"
import { Prisma } from "@prisma/client"
import { toUserFriendlyError } from "@/lib/prisma-error"
import type { ActionResponse } from "@/types"
import { revalidatePath } from "next/cache"

// ========================================================
// 1. ASSIGN GURU KE KELAS
// ========================================================

/**
 * Menugaskan guru ke kelas untuk mata pelajaran tertentu.
 * Hanya wali kelas atau admin yang bisa melakukan ini.
 */
export async function assignGuruKeKelas(
  payload: AssignGuruKeKelasValues
): Promise<ActionResponse> {
  try {
    await requireGuruAdmin()

    const validated = assignGuruKeKelasSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data penugasan tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { guruId, kelasId, mataPelajaran } = validated.data

    // Validasi guru exists
    const guru = await prisma.guru.findUnique({ where: { id: guruId, deleted_at: null } })
    if (!guru) {
      return { success: false, message: "Guru tidak ditemukan" }
    }

    // Validasi kelas exists
    const kelas = await prisma.kelas.findUnique({ where: { id: kelasId } })
    if (!kelas) {
      return { success: false, message: "Kelas tidak ditemukan" }
    }

    // Cek kecocokan gender guru dengan jenis kelamin kelas
    if (!guruCocokKelas(guru.jenisKelamin, kelas.jenisKelamin)) {
      const labelGuru = guru.jenisKelamin === "LAKI_LAKI" ? "ikhwan" : "akhwat"
      const labelKelas =
        kelas.jenisKelamin === "LAKI_LAKI" ? "kelas Ikhwan" : "kelas Akhwat"
      return {
        success: false,
        message: `Guru berjenis kelamin ${labelGuru} tidak dapat ditugaskan di ${labelKelas} (kelas khusus gender).`,
      }
    }

    // Resolusi mapel SEBELUM cek duplikat: nama dibandingkan setelah trim dan
    // case-insensitive, lalu semua pengecekan memakai ID. Dengan begitu cek
    // duplikat tidak lagi meleset hanya karena spasi/kapitalisasi nama mapel
    // berbeda antara nilai dropdown dan data di DB.
    const mapelKandidat = await prisma.mataPelajaran.findMany({
      where: { aktif: true },
      select: {
        id: true,
        nama: true,
        jenisKelamin: true,
        jenjangId: true,
        mapelKelas: { where: { kelasId }, select: { id: true } },
      },
    })
    const targetMapel = mataPelajaran.trim().toLowerCase()
    const mapelCocok = mapelKandidat.filter(
      (m) => m.nama.trim().toLowerCase() === targetMapel,
    )
    // Utamakan mapel yang memang terdaftar untuk kelas ini, lalu yang sejenjang,
    // lalu mapel global. Nama mapel boleh sama di jenjang berbeda.
    const mapel =
      mapelCocok.find((m) => m.mapelKelas.length > 0) ??
      mapelCocok.find((m) => m.jenjangId === kelas.jenjangId) ??
      mapelCocok.find((m) => m.jenjangId === null) ??
      mapelCocok[0]
    if (!mapel) {
      return { success: false, message: `Mata pelajaran "${mataPelajaran}" tidak ditemukan` }
    }

    // Cek apakah kombinasi guru+kelas+mapel sudah ada (berbasis ID).
    const existing = await prisma.guruKelas.findFirst({
      where: { guruId, kelasId, mataPelajaranId: mapel.id },
    })
    if (existing) {
      return {
        success: false,
        message: `Guru ini sudah ditugaskan untuk mapel "${mapel.nama}" di kelas ini`,
      }
    }

    // Validasi gender mapel khusus gender terhadap guru & kelas
    if (mapel.jenisKelamin) {
      const labelMapel = mapel.jenisKelamin === "LAKI_LAKI" ? "khusus Ikhwan" : "khusus Akhwat"
      if (!guruCocokKelas(guru.jenisKelamin, mapel.jenisKelamin)) {
        const labelGuru = guru.jenisKelamin === "LAKI_LAKI" ? "ikhwan" : "akhwat"
        return {
          success: false,
          message: `Mapel "${mataPelajaran}" adalah mapel ${labelMapel}, tidak dapat diampu oleh guru berjenis kelamin ${labelGuru}.`,
        }
      }
      if (kelas.jenisKelamin !== null && kelas.jenisKelamin !== mapel.jenisKelamin) {
        const labelKelas =
          kelas.jenisKelamin === "LAKI_LAKI" ? "kelas Ikhwan" : "kelas Akhwat"
        return {
          success: false,
          message: `Mapel "${mataPelajaran}" adalah mapel ${labelMapel}, tidak dapat diampu di ${labelKelas}.`,
        }
      }
    }

    await prisma.guruKelas.create({
      data: { guruId, kelasId, mataPelajaranId: mapel.id },
    })

    revalidatePath("/dashboard/guru")
    return {
      success: true,
      message: `Guru berhasil ditugaskan ke kelas untuk mapel "${mataPelajaran}"`,
    }
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        success: false,
        message: "Guru ini sudah ditugaskan untuk mapel di kelas ini",
      }
    }
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menugaskan guru ke kelas"),
    }
  }
}

// ========================================================
// 2. REMOVE GURU DARI KELAS
// ========================================================

/**
 * Menghapus penugasan guru dari kelas tertentu.
 */
export async function removeGuruDariKelas(
  guruKelasId: string
): Promise<ActionResponse> {
  try {
    await requireGuruAdmin()

    const guruKelas = await prisma.guruKelas.findUnique({
      where: { id: guruKelasId },
      include: {
        guru: { include: { user: { select: { nama: true } } } },
        kelas: { select: { nama: true } },
      },
    })

    if (!guruKelas) {
      return { success: false, message: "Data penugasan tidak ditemukan" }
    }

    await prisma.guruKelas.delete({ where: { id: guruKelasId } })

    revalidatePath("/dashboard/guru")
    return {
      success: true,
      message: `Penugasan ${guruKelas.guru.user.nama} di kelas ${guruKelas.kelas.nama} berhasil dihapus`,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menghapus penugasan guru"),
    }
  }
}

// ========================================================
// 3. GET DAFTAR PENGAJAR KELAS
// ========================================================

/**
 * Mengambil daftar semua guru yang mengajar di kelas tertentu.
 */
export async function getDaftarPengajarKelas(
  kelasId: string
): Promise<ActionResponse> {
  try {
    const user = await requireGuru()

    const kelas = await prisma.kelas.findUnique({ where: { id: kelasId } })
    if (!kelas) {
      return { success: false, message: "Kelas tidak ditemukan" }
    }

    // KEAMANAN (L2): hanya SUPER_ADMIN/ADMIN_AKADEMIK yang boleh melihat
    // pengajar kelas mana pun. Guru biasa dibatasi ke kelas yang diajarnya
    // (verifyGuruAksesKelas) — mencegah IDOR membuka kelas lain dan bocor
    // email rekan guru.
    if (!isAcademicAdminRole(user.role)) {
      await verifyGuruAksesKelas(kelasId)
    }

    const pengajarList = await prisma.guruKelas.findMany({
      where: { kelasId },
      include: {
        guru: {
          include: {
            user: { select: { nama: true, email: true, aktif: true } },
          },
        },
        mataPelajaran: {
          select: { id: true, nama: true, kode: true },
        },
      },
      orderBy: { mataPelajaranId: "asc" },
    })

    const formatted = pengajarList.map((p) => ({
      id: p.id,
      guruId: p.guruId,
      nama: p.guru.user.nama,
      email: p.guru.user.email,
      aktif: p.guru.user.aktif,
      jenisKelamin: p.guru.jenisKelamin,
      mataPelajaran: {
        id: p.mataPelajaran.id,
        nama: p.mataPelajaran.nama,
        kode: p.mataPelajaran.kode,
      },
      createdAt: p.createdAt,
    }))

    return {
      success: true,
      message: "Daftar pengajar kelas berhasil dimuat",
      data: formatted,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar pengajar"),
    }
  }
}

// ========================================================
// 4. GET DAFTAR KELAS YANG DIAJAR GURU
// ========================================================

/**
 * Mengambil daftar semua kelas yang berhak dikelola oleh user akademik saat ini:
 * - SUPER_ADMIN / ADMIN_AKADEMIK: seluruh kelas aktif (akses penuh).
 * - Role.GURU: hanya kelas yang diajarnya (via GuruKelas) ATAU kelas yang
 *   menjadi wali kelasnya.
 * Dipakai sebagai sumber tunggal & konsisten untuk dropdown "Pilih Kelas"
 * di semua fitur akademik (absensi, rapor, ujian, tugas, materi, dll).
 */
export async function getDaftarKelasYangDiajarGuru(
  _guruId?: string
): Promise<ActionResponse> {
  try {
    const user = await requireGuru()

    const isAdmin = isAcademicAdminRole(user.role) || user.isAdmin

    // Admin akademik / super admin melihat seluruh kelas aktif
    if (isAdmin) {
      const kelasList = await prisma.kelas.findMany({
        where: { aktif: true },
        include: {
          jenjang: { select: { nama: true } },
          // Hitung hanya siswa yang aktif (belum soft-deleted)
          _count: {
            select: {
              siswa: {
                where: { deleted_at: null },
              },
            },
          },
        },
        orderBy: [{ jenjang: { urutan: "asc" } }, { nama: "asc" }],
      })

      const formatted = kelasList.map((k) => ({
        guruKelasId: null,
        kelasId: k.id,
        namaKelas: k.nama,
        jenjang: k.jenjang.nama,
        jenisKelamin: k.jenisKelamin,
        mataPelajaranId: null,
        jumlahSiswa: k._count.siswa,
        // Admin: untuk memberitahu relasi wali kelas ASLI-nya kepada admin
        peran: k.waliKelasId === user.guru?.id ? ("WALI_KELAS" as const) : ("ADMIN" as const),
      }))

      return {
        success: true,
        message: "Daftar kelas berhasil dimuat",
        data: formatted,
      }
    }

    // Non-admin: paksa pakai ID guru sendiri, abaikan parameter guruId (cegah IDOR).
    const targetGuruId = user.guru?.id
    if (!targetGuruId) {
      return { success: false, message: "Data guru tidak ditemukan" }
    }

    const guruKelasList = await prisma.guruKelas.findMany({
      where: { guruId: targetGuruId },
      include: {
        kelas: {
          include: {
            jenjang: { select: { nama: true } },
            _count: {
              select: {
                siswa: { where: { deleted_at: null } },
              },
            },
          },
        },
      },
      orderBy: [{ kelas: { jenjang: { urutan: "asc" } } }, { mataPelajaranId: "asc" }],
    })

    // Tambahkan kelas yang menjadi wali kelas (walau tidak mengajar mapel apa pun)
    const taughtKelasIds = guruKelasList.map((gk) => gk.kelasId)
    const waliKelasList = await prisma.kelas.findMany({
      where: { aktif: true, waliKelasId: targetGuruId, id: { notIn: taughtKelasIds } },
      include: {
        jenjang: { select: { nama: true } },
        _count: {
          select: {
            siswa: { where: { deleted_at: null } },
          },
        },
      },
      orderBy: [{ jenjang: { urutan: "asc" } }, { nama: "asc" }],
    })

    const formatted = [
      ...guruKelasList.map((gk) => ({
        guruKelasId: gk.id,
        kelasId: gk.kelasId,
        namaKelas: gk.kelas.nama,
        jenjang: gk.kelas.jenjang.nama,
        jenisKelamin: gk.kelas.jenisKelamin,
        mataPelajaranId: gk.mataPelajaranId,
        // Hitung hanya siswa yang aktif (belum soft-deleted)
        jumlahSiswa: gk.kelas._count.siswa,
        // Kelas diajarkan = Guru Mapel; bila sekaligus wali kelas → tandai keduanya
        peran: (gk.kelas.waliKelasId === targetGuruId
          ? "WALI_KELAS_PENGAJAR"
          : "PENGAJAR") as "WALI_KELAS_PENGAJAR" | "PENGAJAR",
      })),
      ...waliKelasList.map((k) => ({
        guruKelasId: null,
        kelasId: k.id,
        namaKelas: k.nama,
        jenjang: k.jenjang.nama,
        jenisKelamin: k.jenisKelamin,
        mataPelajaranId: null,
        // Hitung hanya siswa yang aktif (belum soft-deleted)
        jumlahSiswa: k._count.siswa,
        // Hanya wali kelas (tidak mengajar mapel apa pun di kelas ini)
        peran: "WALI_KELAS" as const,
      })),
    ]

    return {
      success: true,
      message: "Daftar kelas yang diajar berhasil dimuat",
      data: formatted,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar kelas"),
    }
  }
}
