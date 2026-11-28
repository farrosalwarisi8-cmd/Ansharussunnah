// src/actions/absensi.ts

"use server"

import prisma from "@/lib/prisma"
import { requireRole } from "@/lib/auth"
import { verifyGuruAksesKelas } from "@/lib/guru-auth"
import {
  inputAbsensiSingleSchema,
  inputAbsensiBulkSchema,
  rekapKehadiranSchema,
  riwayatKehadiranSiswaSchema,
  riwayatKehadiranAnakSchema,
  type InputAbsensiSingleValues,
  type InputAbsensiBulkValues,
  type RekapKehadiranValues,
  type RiwayatKehadiranSiswaValues,
  type RiwayatKehadiranAnakValues,
} from "@/lib/validations/absensi"
import { toUserFriendlyError } from "@/lib/prisma-error"
import { normalizePagination } from "@/lib/pagination"
import type { ActionResponse } from "@/types"
import { Role, StatusAbsensi } from "@prisma/client"
import { revalidatePath } from "next/cache"

// ========================================================
// HELPER: Validasi relasi Orang Tua → Siswa
// ========================================================

/**
 * Memverifikasi bahwa orang tua yang sedang login benar-benar
 * memiliki relasi ke siswa yang diminta via tabel ParentStudent.
 * Mencegah IDOR (Insecure Direct Object Reference).
 */
async function verifyOrangTuaAksesSiswa(
  orangTuaId: string,
  siswaId: string
): Promise<boolean> {
  const relasi = await prisma.parentStudent.findFirst({
    where: {
      orangTuaId,
      siswaId,
    },
  })
  return !!relasi
}

// ========================================================
// HELPER: Resolusi mata pelajaran dari payload
// ========================================================

/**
 * Menentukan mata pelajaran yang akan dicatat dari payload absensi.
 *
 * Klien bisa mengirim `mataPelajaranId`, `mataPelajaran` (nama), atau keduanya.
 * Hasil lookup selalu disertai NAMA karena `verifyGuruAksesKelas` memvalidasi
 * hak mengajar lewat nama/id mapel: tanpa nama, guru bisa mencatat presensi
 * mapel yang bukan ampuannya hanya dengan mengirim ID dari dropdown lain.
 * `mapel: null` berarti presensi umum/harian (boleh untuk semua guru yang
 * punya akses ke kelas).
 */
async function resolveMataPelajaran(
  mataPelajaranId?: string | null,
  mataPelajaran?: string
): Promise<
  { mapel: { id: string; nama: string } | null } | { error: string }
> {
  if (mataPelajaranId) {
    const mapel = await prisma.mataPelajaran.findUnique({
      where: { id: mataPelajaranId },
      select: { id: true, nama: true },
    })
    if (!mapel) {
      return { error: "Mata pelajaran yang dipilih tidak ditemukan" }
    }
    return { mapel }
  }

  if (mataPelajaran) {
    const mapel = await prisma.mataPelajaran.findFirst({
      where: { nama: mataPelajaran },
      select: { id: true, nama: true },
    })
    if (!mapel) {
      return { error: `Mata pelajaran "${mataPelajaran}" tidak ditemukan` }
    }
    return { mapel }
  }

  return { mapel: null }
}

// ========================================================
// 1. ACTIONS GURU: INPUT ABSENSI
// ========================================================

/**
 * Input absensi untuk 1 siswa pada 1 tanggal dan mata pelajaran tertentu.
 */
export async function inputAbsensiSingle(
  payload: InputAbsensiSingleValues
): Promise<ActionResponse> {
  try {
    const validated = inputAbsensiSingleSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data absensi tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const {
      siswaId,
      kelasId,
      periodeAjaranId,
      mataPelajaranId,
      mataPelajaran,
      tanggal,
      status,
      keterangan,
    } = validated.data

    // Otorisasi: guru harus punya akses ke kelas ini DAN ke mapel yang dicatat.
    // Mapel di-resolve lebih dulu (id ATAU nama) agar validasi memakai nama
    // mapel yang sebenarnya, bukan hanya yang dikirim klien.
    const resolved = await resolveMataPelajaran(mataPelajaranId, mataPelajaran)
    if ("error" in resolved) {
      return { success: false, message: resolved.error }
    }
    const { user, roleInKelas } = await verifyGuruAksesKelas(
      kelasId,
      resolved.mapel?.nama
    )
    const resolvedMapelId = resolved.mapel?.id ?? null

    // Validasi siswa benar-benar terdaftar di kelas ini
    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, kelasId, deleted_at: null },
    })
    if (!siswa) {
      return {
        success: false,
        message: "Siswa tidak terdaftar di kelas yang dipilih",
      }
    }

    // Validasi periode ajaran
    const periode = await prisma.periodeAjaran.findUnique({
      where: { id: periodeAjaranId },
    })
    if (!periode) {
      return { success: false, message: "Periode ajaran tidak ditemukan" }
    }

    const tanggalDate = new Date(tanggal)

    // KEAMANAN (overwrite-guard): catatan absensi yang sudah diinput guru lain
    // hanya boleh diubah oleh guru yang SAMA, wali kelas, atau admin.
    const existing = await prisma.absensi.findFirst({
      where: {
        siswaId,
        tanggal: tanggalDate,
        mataPelajaranId: resolvedMapelId,
        kelasId,
        periodeAjaranId,
      },
      select: { id: true, diinputOlehId: true },
    })
    const isPrivileged =
      roleInKelas === "WALI_KELAS" || roleInKelas === "ADMIN"
    if (existing && existing.diinputOlehId !== user.id && !isPrivileged) {
      return {
        success: false,
        message:
          "Absensi siswa pada tanggal dan mapel ini sudah diinput guru lain. Hanya wali kelas atau pihak berwenang yang dapat mengubahnya.",
      }
    }

    if (existing) {
      await prisma.absensi.update({
        where: { id: existing.id },
        data: {
          status: status as StatusAbsensi,
          keterangan,
          diinputOlehId: user.id,
          kelasId,
          periodeAjaranId,
          mataPelajaranId: resolvedMapelId,
        },
      })
    } else {
      await prisma.absensi.create({
        data: {
          siswaId,
          kelasId,
          periodeAjaranId,
          mataPelajaranId: resolvedMapelId,
          tanggal: tanggalDate,
          status: status as StatusAbsensi,
          keterangan,
          diinputOlehId: user.id,
        },
      })
    }

    revalidatePath(`/dashboard/absensi`)
    revalidatePath(`/dashboard/materi`)
    return {
      success: true,
      message: `Absensi siswa berhasil disimpan (${status})`,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menyimpan absensi"),
    }
  }
}

/**
 * Input absensi massal (bulk) untuk seluruh siswa dalam 1 kelas pada 1 tanggal dan mapel.
 * Menggunakan transaction agar atomik — semua berhasil atau semua gagal.
 */
export async function inputAbsensiBulk(
  payload: InputAbsensiBulkValues
): Promise<ActionResponse<{ berhasil: number; gagal: number }>> {
  try {
    const validated = inputAbsensiBulkSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data absensi bulk tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const {
      kelasId,
      periodeAjaranId,
      mataPelajaranId,
      mataPelajaran,
      tanggal,
      absensi,
    } = validated.data

    // Lihat inputAbsensiSingle: mapel di-resolve dulu agar otorisasi mapel
    // tetap berlaku walau klien hanya mengirim `mataPelajaranId`.
    const resolved = await resolveMataPelajaran(mataPelajaranId, mataPelajaran)
    if ("error" in resolved) {
      return { success: false, message: resolved.error }
    }
    const { user, roleInKelas } = await verifyGuruAksesKelas(
      kelasId,
      resolved.mapel?.nama
    )
    const resolvedMapelId = resolved.mapel?.id ?? null

    const periode = await prisma.periodeAjaran.findUnique({
      where: { id: periodeAjaranId },
    })
    if (!periode) {
      return { success: false, message: "Periode ajaran tidak ditemukan" }
    }

    const tanggalDate = new Date(tanggal)

    // Validasi semua siswa terdaftar di kelas ini
    const siswaIds = absensi.map((a) => a.siswaId)
    const siswaTerdaftar = await prisma.siswa.findMany({
      where: {
        id: { in: siswaIds },
        kelasId,
        deleted_at: null,
      },
      select: { id: true },
    })

    const siswaValidIds = new Set(siswaTerdaftar.map((s) => s.id))
    const siswaInvalid = siswaIds.filter((id) => !siswaValidIds.has(id))

    if (siswaInvalid.length > 0) {
      return {
        success: false,
        message: `${siswaInvalid.length} siswa tidak terdaftar di kelas yang dipilih`,
      }
    }

    // KEAMANAN (overwrite-guard bulk): catatan absensi yang diinput guru lain
    // hanya boleh diubah oleh guru yang SAMA / wali kelas / admin.
    const existingList = await prisma.absensi.findMany({
      where: {
        tanggal: tanggalDate,
        siswaId: { in: siswaIds },
        mataPelajaranId: resolvedMapelId,
        kelasId,
        periodeAjaranId,
      },
      select: { id: true, siswaId: true, diinputOlehId: true },
    })
    const isPrivileged =
      roleInKelas === "WALI_KELAS" || roleInKelas === "ADMIN"
    const conflicts = existingList.filter((r) => r.diinputOlehId !== user.id)
    if (conflicts.length > 0 && !isPrivileged) {
      return {
        success: false,
        message: `${conflicts.length} catatan absensi tanggal dan mapel ini sudah diinput guru lain. Hanya wali kelas atau pihak berwenang yang dapat mengubahnya.`,
      }
    }

    const existingMap = new Map(existingList.map((e) => [e.siswaId, e.id]))

    // Eksekusi bulk upsert dalam transaction
    let berhasil = 0

    await prisma.$transaction(
      async (tx) => {
        for (const item of absensi) {
          const existingId = existingMap.get(item.siswaId)
          if (existingId) {
            await tx.absensi.update({
              where: { id: existingId },
              data: {
                status: item.status as StatusAbsensi,
                keterangan: item.keterangan,
                diinputOlehId: user.id,
                kelasId,
                periodeAjaranId,
                mataPelajaranId: resolvedMapelId,
              },
            })
          } else {
            await tx.absensi.create({
              data: {
                siswaId: item.siswaId,
                kelasId,
                periodeAjaranId,
                mataPelajaranId: resolvedMapelId,
                tanggal: tanggalDate,
                status: item.status as StatusAbsensi,
                keterangan: item.keterangan,
                diinputOlehId: user.id,
              },
            })
          }
          berhasil++
        }
      },
      { timeout: 10000, maxWait: 3000 }
    )

    revalidatePath(`/dashboard/absensi`)
    revalidatePath(`/dashboard/materi`)
    return {
      success: true,
      message: `Absensi bulk berhasil: ${berhasil} siswa tercatat`,
      data: { berhasil, gagal: 0 },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menyimpan absensi bulk"),
    }
  }
}

// ========================================================
// 2. ACTIONS GURU: REKAP KEHADIRAN
// ========================================================

/**
 * Rekap persentase kehadiran per siswa dalam satu kelas untuk periode tertentu.
 * Mendukung filter opsional per mata pelajaran.
 */
export async function getRekapKehadiranKelas(
  payload: RekapKehadiranValues
): Promise<ActionResponse> {
  try {
    const validated = rekapKehadiranSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter rekap tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { kelasId, periodeAjaranId, mataPelajaranId, tanggalMulai, tanggalSelesai } =
      validated.data

    await verifyGuruAksesKelas(kelasId)

    // Build filter tanggal
    const tanggalFilter: Record<string, unknown> = {}
    if (tanggalMulai) {
      tanggalFilter.gte = new Date(tanggalMulai)
    }
    if (tanggalSelesai) {
      tanggalFilter.lte = new Date(tanggalSelesai)
    }

    // Ambil semua siswa di kelas
    const siswaList = await prisma.siswa.findMany({
      where: { kelasId, deleted_at: null },
      include: {
        user: { select: { nama: true } },
      },
      orderBy: { user: { nama: "asc" } },
    })

    // Ambil semua absensi untuk kelas + periode + filter tanggal + filter mapel
    const whereAbsensi: Record<string, unknown> = {
      kelasId,
      periodeAjaranId,
    }
    if (mataPelajaranId && mataPelajaranId !== "SEMUA") {
      whereAbsensi.mataPelajaranId = mataPelajaranId
    }
    if (Object.keys(tanggalFilter).length > 0) {
      whereAbsensi.tanggal = tanggalFilter
    }

    const semuaAbsensi = await prisma.absensi.findMany({
      where: whereAbsensi,
      include: {
        mataPelajaran: { select: { id: true, nama: true } },
      },
    })

    // Agregasi per siswa
    const rekap = siswaList.map((siswa) => {
      const absensiSiswa = semuaAbsensi.filter(
        (a) => a.siswaId === siswa.id
      )

      const hitung = {
        HADIR: 0,
        SAKIT: 0,
        IZIN: 0,
        ALPHA: 0,
      }

      for (const a of absensiSiswa) {
        hitung[a.status]++
      }

      const total = absensiSiswa.length
      const persentaseKehadiran =
        total > 0 ? ((hitung.HADIR / total) * 100).toFixed(1) : "0.0"

      return {
        siswaId: siswa.id,
        nama: siswa.user.nama,
        nisn: siswa.nisn,
        totalHari: total,
        hadir: hitung.HADIR,
        sakit: hitung.SAKIT,
        izin: hitung.IZIN,
        alpha: hitung.ALPHA,
        persentaseKehadiran: `${persentaseKehadiran}%`,
      }
    })

    return {
      success: true,
      message: "Rekap kehadiran berhasil dimuat",
      data: {
        kelasId,
        periodeAjaranId,
        mataPelajaranId: mataPelajaranId || null,
        totalSiswa: siswaList.length,
        rekap,
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rekap kehadiran"),
    }
  }
}

// ========================================================
// 3. ACTIONS SISWA: RIWAYAT KEHADIRAN (Read-Only)
// ========================================================

/**
 * Siswa melihat riwayat kehadiran dirinya sendiri.
 * Hanya bisa akses data miliknya sendiri (validasi via session).
 */
export async function getRiwayatKehadiranSiswa(
  payload?: RiwayatKehadiranSiswaValues
): Promise<ActionResponse> {
  try {
    const user = await requireRole([Role.SISWA])
    if (!user.siswa) {
      return { success: false, message: "Data siswa tidak ditemukan" }
    }

    if (payload !== undefined) {
      const validated = riwayatKehadiranSiswaSchema.safeParse(payload)
      if (!validated.success) {
        return {
          success: false,
          message: "Parameter tidak valid",
          errors: validated.error.flatten().fieldErrors,
        }
      }
      payload = validated.data
    }

    const siswaId = user.siswa.id

    const tanggalFilter: Record<string, unknown> = {}
    if (payload?.tanggalMulai) {
      tanggalFilter.gte = new Date(payload.tanggalMulai)
    }
    if (payload?.tanggalSelesai) {
      tanggalFilter.lte = new Date(payload.tanggalSelesai)
    }

    const whereClause: Record<string, unknown> = { siswaId }
    if (payload?.mataPelajaranId && payload.mataPelajaranId !== "SEMUA") {
      whereClause.mataPelajaranId = payload.mataPelajaranId
    }
    if (Object.keys(tanggalFilter).length > 0) {
      whereClause.tanggal = tanggalFilter
    }

    const pagination = normalizePagination({
      page: payload?.page,
      pageSize: payload?.pageSize,
    })

    // Daftar mapel untuk filter dihitung TANPA filter mapel, supaya tombol
    // filter tidak hilang saat salah satu mapel sedang dipilih.
    const whereDaftarMapel: Record<string, unknown> = { siswaId }
    if (Object.keys(tanggalFilter).length > 0) {
      whereDaftarMapel.tanggal = tanggalFilter
    }

    const [riwayat, total, ringkasanRaw, mapelRaw] = await Promise.all([
      prisma.absensi.findMany({
        where: whereClause,
        include: {
          kelas: { select: { nama: true } },
          periodeAjaran: { select: { nama: true } },
          mataPelajaran: { select: { id: true, nama: true } },
        },
        orderBy: [{ tanggal: "desc" }, { id: "desc" }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.absensi.count({ where: whereClause }),
      prisma.absensi.groupBy({
        by: ["status"],
        where: whereClause,
        _count: { _all: true },
      }),
      prisma.absensi.findMany({
        where: whereDaftarMapel,
        select: { mataPelajaranId: true, mataPelajaran: { select: { nama: true } } },
        distinct: ["mataPelajaranId"],
      }),
    ])

    // Agregasi ringkas dihitung server dari SELURUH baris terfilter, bukan hanya
    // baris pada halaman ini.
    const ringkasan = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPHA: 0 }
    for (const row of ringkasanRaw) {
      ringkasan[row.status] = row._count._all
    }

    const mataPelajaranList: Array<{ id: string; nama: string }> = []
    for (const m of mapelRaw) {
      if (m.mataPelajaranId && m.mataPelajaran?.nama) {
        mataPelajaranList.push({ id: m.mataPelajaranId, nama: m.mataPelajaran.nama })
      }
    }

    return {
      success: true,
      message: "Riwayat kehadiran berhasil dimuat",
      data: {
        siswaId,
        nama: user.nama,
        total,
        ringkasan,
        mataPelajaranList,
        page: pagination.page,
        pageSize: pagination.pageSize,
        totalPages: Math.max(1, Math.ceil(total / pagination.pageSize)),
        riwayat: riwayat.map((r) => ({
          id: r.id,
          mataPelajaranId: r.mataPelajaran?.id || null,
          tanggal: r.tanggal,
          status: r.status,
          keterangan: r.keterangan,
          kelas: r.kelas.nama,
          mataPelajaran: r.mataPelajaran?.nama || "Umum / Harian",
          periode: r.periodeAjaran.nama,
        })),
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat riwayat kehadiran"),
    }
  }
}

// ========================================================
// 4. ACTIONS ORANG TUA: RIWAYAT KEHADIRAN ANAK (Read-Only)
// ========================================================

/**
 * Orang tua melihat riwayat kehadiran anaknya.
 * Validasi relasi ParentStudent sebelum mengizinkan akses.
 */
export async function getRiwayatKehadiranAnak(
  payload: RiwayatKehadiranAnakValues
): Promise<ActionResponse> {
  try {
    const validated = riwayatKehadiranAnakSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const user = await requireRole([Role.ORANG_TUA])
    if (!user.orangTua) {
      return { success: false, message: "Data orang tua tidak ditemukan" }
    }

    const { siswaId, mataPelajaranId, tanggalMulai, tanggalSelesai } = validated.data

    const hasAkses = await verifyOrangTuaAksesSiswa(
      user.orangTua.id,
      siswaId
    )
    if (!hasAkses) {
      return {
        success: false,
        message: "Anda tidak memiliki akses ke data siswa ini",
      }
    }

    const tanggalFilter: Record<string, unknown> = {}
    if (tanggalMulai) {
      tanggalFilter.gte = new Date(tanggalMulai)
    }
    if (tanggalSelesai) {
      tanggalFilter.lte = new Date(tanggalSelesai)
    }

    const whereClause: Record<string, unknown> = { siswaId }
    if (mataPelajaranId && mataPelajaranId !== "SEMUA") {
      whereClause.mataPelajaranId = mataPelajaranId
    }
    if (Object.keys(tanggalFilter).length > 0) {
      whereClause.tanggal = tanggalFilter
    }

    const pagination = normalizePagination({
      page: validated.data.page,
      pageSize: validated.data.pageSize,
    })

    const whereDaftarMapel: Record<string, unknown> = { siswaId }
    if (Object.keys(tanggalFilter).length > 0) {
      whereDaftarMapel.tanggal = tanggalFilter
    }

    const [riwayat, total, ringkasanRaw, mapelRaw, siswa] = await Promise.all([
      prisma.absensi.findMany({
        where: whereClause,
        include: {
          kelas: { select: { nama: true } },
          periodeAjaran: { select: { nama: true } },
          mataPelajaran: { select: { id: true, nama: true } },
        },
        orderBy: [{ tanggal: "desc" }, { id: "desc" }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.absensi.count({ where: whereClause }),
      prisma.absensi.groupBy({
        by: ["status"],
        where: whereClause,
        _count: { _all: true },
      }),
      prisma.absensi.findMany({
        where: whereDaftarMapel,
        select: { mataPelajaranId: true, mataPelajaran: { select: { nama: true } } },
        distinct: ["mataPelajaranId"],
      }),
      prisma.siswa.findUnique({
        where: { id: siswaId, deleted_at: null },
        include: { user: { select: { nama: true } } },
      }),
    ])

    const ringkasan = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPHA: 0 }
    for (const row of ringkasanRaw) {
      ringkasan[row.status] = row._count._all
    }

    const mataPelajaranList: Array<{ id: string; nama: string }> = []
    for (const m of mapelRaw) {
      if (m.mataPelajaranId && m.mataPelajaran?.nama) {
        mataPelajaranList.push({ id: m.mataPelajaranId, nama: m.mataPelajaran.nama })
      }
    }

    return {
      success: true,
      message: "Riwayat kehadiran anak berhasil dimuat",
      data: {
        siswaId,
        namaSiswa: siswa?.user.nama || "Siswa",
        total,
        ringkasan,
        mataPelajaranList,
        page: pagination.page,
        pageSize: pagination.pageSize,
        totalPages: Math.max(1, Math.ceil(total / pagination.pageSize)),
        riwayat: riwayat.map((r) => ({
          id: r.id,
          mataPelajaranId: r.mataPelajaran?.id || null,
          tanggal: r.tanggal,
          status: r.status,
          keterangan: r.keterangan,
          kelas: r.kelas.nama,
          mataPelajaran: r.mataPelajaran?.nama || "Umum / Harian",
          periode: r.periodeAjaran.nama,
        })),
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat riwayat kehadiran anak"),
    }
  }
}

// ========================================================
// 5. ACTIONS GURU: AMBIL DAFTAR SISWA BERDASARKAN KELAS
// ========================================================

/**
 * Guru mengambil daftar siswa di kelas tertentu untuk input absensi.
 * Validasi akses guru terhadap kelas via verifyGuruAksesKelas.
 */
export async function getSiswaByKelas(
  kelasId: string
): Promise<ActionResponse> {
  try {
    await verifyGuruAksesKelas(kelasId)

    const siswaList = await prisma.siswa.findMany({
      where: { kelasId, user: { aktif: true }, deleted_at: null },
      include: {
        user: { select: { nama: true, email: true } },
      },
      orderBy: { user: { nama: "asc" } },
    })

    const formatted = siswaList.map((s) => ({
      siswaId: s.id,
      nama: s.user.nama,
      nisn: s.nisn,
      email: s.user.email,
      jenisKelamin: s.jenisKelamin,
    }))

    return {
      success: true,
      message: `Daftar siswa kelas berhasil dimuat (${formatted.length} siswa)`,
      data: formatted,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar siswa"),
    }
  }
}