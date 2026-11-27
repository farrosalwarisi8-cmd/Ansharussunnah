// src/actions/rapor.ts

"use server"

import prisma from "@/lib/prisma"
import { requireRole } from "@/lib/auth"
import { verifyGuruAksesKelas } from "@/lib/guru-auth"
import {
  rekapKelasSchema,
  createCatatanRaporSchema,
  updateCatatanRaporSchema,
  type RekapKelasValues,
  type CreateCatatanRaporValues,
  type UpdateCatatanRaporValues,
} from "@/lib/validations/rapor"
import { labelJenisRapor } from "@/lib/bulan"
import type { ActionResponse } from "@/types"
import { Role, StatusPengerjaan, StatusPengumpulan } from "@prisma/client"
import { toUserFriendlyError } from "@/lib/prisma-error"
import { revalidatePath } from "next/cache"

// ========================================================
// HELPER: Filter Rapor Bulanan Berdasarkan Bulan Kalender
// ========================================================

/**
 * Rapor Bulanan (bulan = 1-12) memfilter nilai ujian/tugas & absensi ke bulan
 * kalender tertentu. Rapor Akhir Semester (bulan = 0) mencakup seluruh periode.
 * Pengecekan memakai UTC agar tanggal @db.Date (absensi) konsisten.
 */
function dalamBulan(
  date: Date | null | undefined,
  bulan?: number
): boolean {
  if (!bulan) return true
  if (!date) return false
  return date.getUTCMonth() + 1 === bulan
}

// ========================================================
// HELPER: Validasi relasi Orang Tua → Siswa
// ========================================================

async function verifyOrangTuaAksesSiswa(
  orangTuaId: string,
  siswaId: string
): Promise<boolean> {
  const relasi = await prisma.parentStudent.findFirst({
    where: { orangTuaId, siswaId },
  })
  return !!relasi
}

// ========================================================
// HELPER: Agregasi Nilai Per Mata Pelajaran
// ========================================================

interface NilaiMapel {
  mataPelajaran: string
  rataRataUjian: number
  rataRataTugas: number
  nilaiGabungan: number
  jumlahUjian: number
  jumlahTugas: number
  // ── Tambahan: UAS + Harian/MID ──
  rataUAS: number | null        // rata-rata Ujian Semester (UAS) untuk mapel ini
  rataHarianMID: number | null // rata-rata ULANGAN_HARIAN + UTS untuk mapel ini
  nilaiAkhirMapel: number | null // (rataUAS + rataHarianMID) / 2
  // ── Tambahan: Pengkatrolan ──
  pengkatrolanDiterapkan: boolean // true jika nilai ini telah digeser oleh pengkatrolan kelas
  nilaiAkhirMapelAdj: number     // nilai akhir setelah pengkatrolan ( = nilaiAkhirMapel + selisihPengkatrolan)
}

/**
 * Menghitung rata-rata nilai per mata pelajaran dari data ujian & tugas.
 * Nilai gabungan = (rata-rata ujian * 0.6) + (rata-rata tugas * 0.4)
 * Bobot bisa disesuaikan sesuai kebijakan sekolah.
 *
 * `bulan` (1-12) membatasi penilaian ke bulan kalender tertentu (Rapor Bulanan);
 * 0/undefined berarti seluruh periode (Rapor Akhir Semester).
 */
async function hitungNilaiPerMapel(
  siswaId: string,
  periodeAjaranId: string,
  bulan?: number
): Promise<NilaiMapel[]> {
  // 1 & 2. Ambil nilai ujian + tugas siswa di periode ini SECARA PARALEL
  // (sebelumnya berurutan → 2× latency; sekarang berjalan bersamaan).
  const [pengerjaanUjian, pengumpulanTugas] = await Promise.all([
    prisma.pengerjaanUjian.findMany({
      where: {
        siswaId,
        ujian: { periodeAjaranId },
        status: StatusPengerjaan.DINILAI,
      },
      include: {
        ujian: { select: { waktuMulai: true, jenisUjian: true, mataPelajaran: { select: { nama: true } } } },
      },
    }),
    prisma.pengumpulanTugas.findMany({
      where: {
        siswaId,
        tugas: { periodeAjaranId },
        status: StatusPengumpulan.DINILAI,
      },
      include: {
        // Tugas manual (offline) memakai tanggal penilaian (waktuKumpul) sebagai
        // tanggal efektif — deadline-nya adalah fallback +1 tahun (bukan tanggal
        // pengerjaan), sehingga bila dipakai akan terlempar keluar bulan rapor.
        tugas: {
          select: {
            deadline: true,
            inputManual: true,
            mataPelajaran: { select: { nama: true } },
          },
        },
      },
    }),
  ])

  // 3. Kelompokkan per mata pelajaran (hanya yang masuk bulan rapor bila dipilih)
  // Memisahkan: UAS (Ujian Semester) vs Harian/MID (Ulangan Harian + UTS)
  const mapelMap = new Map<
    string,
    { nilaiUjian: number[]; nilaiTugas: number[]; nilaiUAS: number[]; nilaiHarianMID: number[] }
  >()

  for (const p of pengerjaanUjian) {
    if (!dalamBulan(p.ujian.waktuMulai, bulan)) continue
    const mapel = p.ujian.mataPelajaran.nama
    if (!mapelMap.has(mapel)) {
      mapelMap.set(mapel, { nilaiUjian: [], nilaiTugas: [], nilaiUAS: [], nilaiHarianMID: [] })
    }
    // BUGFIX nilai-0: Nilai 0 adalah nilai yang SAH. Pemeriksaan truthiness
    // (`if (p.nilaiTotal)`) membuang 0 sehingga nilai ujian 0 tidak pernah
    // masuk perhitungan rapor. Gunakan pemeriksaan nullish.
    if (p.nilaiTotal !== null && p.nilaiTotal !== undefined) {
      const nilai = Number(p.nilaiTotal)
      const entry = mapelMap.get(mapel)!
      entry.nilaiUjian.push(nilai)
      // Pisahkan UAS vs Harian/MID
      if (p.ujian.jenisUjian === "UJIAN_SEMESTER") {
        entry.nilaiUAS.push(nilai)
      } else {
        // ULANGAN_HARIAN dan UJIAN_TENGAH_SEMESTER (MID)
        entry.nilaiHarianMID.push(nilai)
      }
    }
  }

  for (const p of pengumpulanTugas) {
    const tanggalEfektif = p.tugas.inputManual ? p.waktuKumpul : p.tugas.deadline
    if (!dalamBulan(tanggalEfektif, bulan)) continue
    const mapel = p.tugas.mataPelajaran.nama
    if (!mapelMap.has(mapel)) {
      mapelMap.set(mapel, { nilaiUjian: [], nilaiTugas: [], nilaiUAS: [], nilaiHarianMID: [] })
    }
    // BUGFIX nilai-0: lihat catatan di atas — nilai tugas 0 harus dihitung.
    if (p.nilai !== null && p.nilai !== undefined) {
      mapelMap.get(mapel)!.nilaiTugas.push(Number(p.nilai))
    }
  }

  // 4. Hitung rata-rata per mapel
  const hasil: NilaiMapel[] = []

  for (const [mapel, data] of mapelMap.entries()) {
    const rataUjian =
      data.nilaiUjian.length > 0
        ? data.nilaiUjian.reduce((a, b) => a + b, 0) / data.nilaiUjian.length
        : 0

    const rataTugas =
      data.nilaiTugas.length > 0
        ? data.nilaiTugas.reduce((a, b) => a + b, 0) / data.nilaiTugas.length
        : 0

    // Bobot: Ujian 60%, Tugas 40%
    const BOBOT_UJIAN = 0.6
    const BOBOT_TUGAS = 0.4

    let nilaiGabungan = 0
    if (data.nilaiUjian.length > 0 && data.nilaiTugas.length > 0) {
      nilaiGabungan = rataUjian * BOBOT_UJIAN + rataTugas * BOBOT_TUGAS
    } else if (data.nilaiUjian.length > 0) {
      nilaiGabungan = rataUjian
    } else if (data.nilaiTugas.length > 0) {
      nilaiGabungan = rataTugas
    }

    // ── Hitung UAS + Harian/MID ──
    const rataUAS =
      data.nilaiUAS.length > 0
        ? data.nilaiUAS.reduce((a, b) => a + b, 0) / data.nilaiUAS.length
        : null

    const rataHarianMID =
      data.nilaiHarianMID.length > 0
        ? data.nilaiHarianMID.reduce((a, b) => a + b, 0) / data.nilaiHarianMID.length
        : null

    // Nilai Akhir Mapel = (rataUAS + rataHarianMID) / 2
    // Hanya dihitung jika keduanya ada. Jika salah satu tidak ada,
    // gunakan yang ada (fallback).
    let nilaiAkhirMapel: number | null = null
    if (rataUAS !== null && rataHarianMID !== null) {
      nilaiAkhirMapel = (rataUAS + rataHarianMID) / 2
    } else if (rataUAS !== null) {
      nilaiAkhirMapel = rataUAS
    } else if (rataHarianMID !== null) {
      nilaiAkhirMapel = rataHarianMID
    }

    hasil.push({
      mataPelajaran: mapel,
      rataRataUjian: Math.round(rataUjian * 100) / 100,
      rataRataTugas: Math.round(rataTugas * 100) / 100,
      nilaiGabungan: Math.round(nilaiGabungan * 100) / 100,
      jumlahUjian: data.nilaiUjian.length,
      jumlahTugas: data.nilaiTugas.length,
      rataUAS: rataUAS !== null ? Math.round(rataUAS * 100) / 100 : null,
      rataHarianMID: rataHarianMID !== null ? Math.round(rataHarianMID * 100) / 100 : null,
      nilaiAkhirMapel: nilaiAkhirMapel !== null ? Math.round(nilaiAkhirMapel * 100) / 100 : null,
      pengkatrolanDiterapkan: false,
      nilaiAkhirMapelAdj: nilaiAkhirMapel !== null ? Math.round(nilaiAkhirMapel * 100) / 100 : 0,
    })
  }

  // Urutkan berdasarkan nama mata pelajaran
  hasil.sort((a, b) => a.mataPelajaran.localeCompare(b.mataPelajaran))

  return hasil
}

/**
 * Menghitung persentase kehadiran siswa di periode tertentu.
 * `bulan` (1-12) membatasi ke bulan kalender tertentu (Rapor Bulanan).
 */
async function hitungKehadiran(
  siswaId: string,
  periodeAjaranId: string,
  bulan?: number
): Promise<{
  total: number
  hadir: number
  sakit: number
  izin: number
  alpha: number
  persentase: string
}> {
  // Rapor hanya menghitung presensi UMUM (mataPelajaranId null), yaitu presensi
  // harian per tanggal. Presensi per mata pelajaran dicatat sebagai baris
  // terpisah untuk rekap guru; jika ikut dijumlahkan, satu hari bisa terhitung
  // beberapa kali (1 baris umum + N baris mapel) sehingga total & persentase
  // kehadiran di rapor membengkak melebihi hari efektif.
  const absensiList = await prisma.absensi.findMany({
    where: { siswaId, periodeAjaranId, mataPelajaranId: null },
  })

  const hitung = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPHA: 0 }
  let total = 0
  for (const a of absensiList) {
    if (!dalamBulan(a.tanggal, bulan)) continue
    hitung[a.status]++
    total++
  }

  const persentase =
    total > 0 ? ((hitung.HADIR / total) * 100).toFixed(1) : "0.0"

  return {
    total,
    hadir: hitung.HADIR,
    sakit: hitung.SAKIT,
    izin: hitung.IZIN,
    alpha: hitung.ALPHA,
    persentase: `${persentase}%`,
  }
}

// ========================================================
// 1. ACTIONS GURU: REKAP RAPOR SELURUH KELAS
// ========================================================

/**
 * Rekap rapor untuk seluruh siswa dalam 1 kelas di 1 periode.
 * Mengembalikan ringkasan per siswa: rata-rata, kehadiran, ranking.
 */
export async function getRekapRaporKelas(
  payload: RekapKelasValues
): Promise<ActionResponse> {
  try {
    const validated = rekapKelasSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter rekap tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { kelasId, periodeAjaranId, bulan = 0 } = validated.data

    await verifyGuruAksesKelas(kelasId)

    // Muat detail periode & daftar siswa kelas SECARA PARALEL.
    const [periode, siswaList] = await Promise.all([
      prisma.periodeAjaran.findUnique({
        where: { id: periodeAjaranId },
      }),
      prisma.siswa.findMany({
        where: { kelasId, deleted_at: null },
        include: {
          user: { select: { nama: true } },
        },
        orderBy: { user: { nama: "asc" } },
      }),
    ])
    if (!periode) {
      return { success: false, message: "Periode ajaran tidak ditemukan" }
    }

    // Batch: ambil semua data mentah untuk SELURUH siswa di kelas ini (4 query)
    // menggantikan N×4 query per siswa (N+1 pattern)
    const siswaIdList = siswaList.map((s) => s.id)

    const [semuaPengerjaanUjian, semuaPengumpulanTugas, semuaAbsensi, semuaCatatan] =
      await Promise.all([
        // 1. Semua pengerjaan ujian yang sudah dinilai untuk siswa di kelas ini
        prisma.pengerjaanUjian.findMany({
          where: {
            siswaId: { in: siswaIdList },
            ujian: { periodeAjaranId },
            status: StatusPengerjaan.DINILAI,
          },
          select: {
            siswaId: true,
            nilaiTotal: true,
            ujian: {
              select: {
                waktuMulai: true,
                jenisUjian: true,
                mataPelajaran: { select: { nama: true } },
              },
            },
          },
        }),
        // 2. Semua pengumpulan tugas yang sudah dinilai
        prisma.pengumpulanTugas.findMany({
          where: {
            siswaId: { in: siswaIdList },
            tugas: { periodeAjaranId },
            status: StatusPengumpulan.DINILAI,
          },
          select: {
            siswaId: true,
            nilai: true,
            waktuKumpul: true,
            tugas: {
              select: {
                deadline: true,
                inputManual: true,
                mataPelajaran: { select: { nama: true } },
              },
            },
          },
        }),
        // 3. Semua absensi UMUM untuk siswa di kelas ini (lihat hitungKehadiran:
        // presensi per mapel tidak dihitung di rapor agar tidak dobel per hari).
        prisma.absensi.findMany({
          where: {
            siswaId: { in: siswaIdList },
            periodeAjaranId,
            mataPelajaranId: null,
          },
          select: {
            siswaId: true,
            tanggal: true,
            status: true,
          },
        }),
        // 4. Semua catatan rapor untuk siswa di kelas ini
        prisma.catatanRapor.findMany({
          where: {
            siswaId: { in: siswaIdList },
            periodeAjaranId,
            bulan,
          },
          select: {
            siswaId: true,
            ranking: true,
            catatan: true,
          },
        }),
      ])

    // --- Agregasi nilai per siswa di JavaScript ---
    // Struktur: Map<siswaId, Map<mapel, { nilaiUjian[], nilaiTugas[], nilaiUAS[], nilaiHarianMID[] }>>
    const nilaiPerSiswa = new Map<string, Map<string, { nilaiUjian: number[]; nilaiTugas: number[]; nilaiUAS: number[]; nilaiHarianMID: number[] }>>()

    for (const p of semuaPengerjaanUjian) {
      if (!dalamBulan(p.ujian.waktuMulai, bulan)) continue
      if (!nilaiPerSiswa.has(p.siswaId)) {
        nilaiPerSiswa.set(p.siswaId, new Map())
      }
      const mapelMap = nilaiPerSiswa.get(p.siswaId)!
      const mapel = p.ujian.mataPelajaran.nama
      if (!mapelMap.has(mapel)) {
        mapelMap.set(mapel, { nilaiUjian: [], nilaiTugas: [], nilaiUAS: [], nilaiHarianMID: [] })
      }
      // BUGFIX nilai-0: nilai ujian 0 adalah nilai sah.
      if (p.nilaiTotal !== null && p.nilaiTotal !== undefined) {
        const nilai = Number(p.nilaiTotal)
        const entry = mapelMap.get(mapel)!
        entry.nilaiUjian.push(nilai)
        // Pisahkan UAS vs Harian/MID
        if (p.ujian.jenisUjian === "UJIAN_SEMESTER") {
          entry.nilaiUAS.push(nilai)
        } else {
          entry.nilaiHarianMID.push(nilai)
        }
      }
    }

    for (const p of semuaPengumpulanTugas) {
      // Tugas manual memakai tanggal penilaian (waktuKumpul), bukan deadline
      // fallback +1 tahun (lihat komentar di hitungNilaiPerMapel).
      const tanggalEfektif = p.tugas.inputManual ? p.waktuKumpul : p.tugas.deadline
      if (!dalamBulan(tanggalEfektif, bulan)) continue
      if (!nilaiPerSiswa.has(p.siswaId)) {
        nilaiPerSiswa.set(p.siswaId, new Map())
      }
      const mapelMap = nilaiPerSiswa.get(p.siswaId)!
      const mapel = p.tugas.mataPelajaran.nama
      if (!mapelMap.has(mapel)) {
        mapelMap.set(mapel, { nilaiUjian: [], nilaiTugas: [], nilaiUAS: [], nilaiHarianMID: [] })
      }
      // BUGFIX nilai-0: nilai tugas 0 adalah nilai sah.
      if (p.nilai !== null && p.nilai !== undefined) {
        mapelMap.get(mapel)!.nilaiTugas.push(Number(p.nilai))
      }
    }

    // Hitung rata-rata per mapel per siswa (reproduksi EXACT logic hitungNilaiPerMapel)
    const BOBOT_UJIAN = 0.6
    const BOBOT_TUGAS = 0.4

    const rekapNilaiPerSiswa = new Map<string, NilaiMapel[]>()

    for (const [siswaId, mapelMap] of nilaiPerSiswa.entries()) {
      const hasil: NilaiMapel[] = []
      for (const [mapel, data] of mapelMap.entries()) {
        const rataUjian =
          data.nilaiUjian.length > 0
            ? data.nilaiUjian.reduce((a, b) => a + b, 0) / data.nilaiUjian.length
            : 0
        const rataTugas =
          data.nilaiTugas.length > 0
            ? data.nilaiTugas.reduce((a, b) => a + b, 0) / data.nilaiTugas.length
            : 0

        let nilaiGabungan = 0
        if (data.nilaiUjian.length > 0 && data.nilaiTugas.length > 0) {
          nilaiGabungan = rataUjian * BOBOT_UJIAN + rataTugas * BOBOT_TUGAS
        } else if (data.nilaiUjian.length > 0) {
          nilaiGabungan = rataUjian
        } else if (data.nilaiTugas.length > 0) {
          nilaiGabungan = rataTugas
        }

        // ── Hitung UAS + Harian/MID ──
        const rataUAS =
          data.nilaiUAS.length > 0
            ? data.nilaiUAS.reduce((a, b) => a + b, 0) / data.nilaiUAS.length
            : null

        const rataHarianMID =
          data.nilaiHarianMID.length > 0
            ? data.nilaiHarianMID.reduce((a, b) => a + b, 0) / data.nilaiHarianMID.length
            : null

        let nilaiAkhirMapel: number | null = null
        if (rataUAS !== null && rataHarianMID !== null) {
          nilaiAkhirMapel = (rataUAS + rataHarianMID) / 2
        } else if (rataUAS !== null) {
          nilaiAkhirMapel = rataUAS
        } else if (rataHarianMID !== null) {
          nilaiAkhirMapel = rataHarianMID
        }

        hasil.push({
          mataPelajaran: mapel,
          rataRataUjian: Math.round(rataUjian * 100) / 100,
          rataRataTugas: Math.round(rataTugas * 100) / 100,
          nilaiGabungan: Math.round(nilaiGabungan * 100) / 100,
          jumlahUjian: data.nilaiUjian.length,
          jumlahTugas: data.nilaiTugas.length,
          rataUAS: rataUAS !== null ? Math.round(rataUAS * 100) / 100 : null,
          rataHarianMID: rataHarianMID !== null ? Math.round(rataHarianMID * 100) / 100 : null,
          nilaiAkhirMapel: nilaiAkhirMapel !== null ? Math.round(nilaiAkhirMapel * 100) / 100 : null,
          pengkatrolanDiterapkan: false,
          nilaiAkhirMapelAdj: nilaiAkhirMapel !== null ? Math.round(nilaiAkhirMapel * 100) / 100 : 0,
        })
      }
      hasil.sort((a, b) => a.mataPelajaran.localeCompare(b.mataPelajaran))
      rekapNilaiPerSiswa.set(siswaId, hasil)
    }

    // ========================================================
    // PENGKATROLAN NILAI KELAS
    // Jika ada nilai akhir mapel (UAS+Harian/MID) < 50, geser semua
    // nilai akhir mapel di seluruh kelas agar nilai terendah = 50.
    // ========================================================
    const AMBANG_BATAS_PENGKATROLAN = 50

    // Kumpulkan semua nilaiAkhirMapel yang non-null dari semua siswa
    const semuaNilaiAkhir: number[] = []
    for (const [, mapelList] of rekapNilaiPerSiswa.entries()) {
      for (const m of mapelList) {
        if (m.nilaiAkhirMapel !== null) {
          semuaNilaiAkhir.push(m.nilaiAkhirMapel)
        }
      }
    }

    // Tentukan apakah pengkatrolan diperlukan
    const nilaiTerendah = semuaNilaiAkhir.length > 0 ? Math.min(...semuaNilaiAkhir) : null
    const selisihPengkatrolan =
      nilaiTerendah !== null && nilaiTerendah < AMBANG_BATAS_PENGKATROLAN
        ? AMBANG_BATAS_PENGKATROLAN - nilaiTerendah
        : 0

    // Terapkan pengkatrolan ke semua siswa
    if (selisihPengkatrolan > 0) {
      for (const [, mapelList] of rekapNilaiPerSiswa.entries()) {
        for (const m of mapelList) {
          if (m.nilaiAkhirMapel !== null) {
            m.nilaiAkhirMapelAdj = Math.round((m.nilaiAkhirMapel + selisihPengkatrolan) * 100) / 100
            m.pengkatrolanDiterapkan = true
          }
        }
      }
    } else {
      // Tidak ada pengkatrolan — nilaiAkhirMapelAdj = nilaiAkhirMapel
      for (const [, mapelList] of rekapNilaiPerSiswa.entries()) {
        for (const m of mapelList) {
          if (m.nilaiAkhirMapel !== null) {
            m.nilaiAkhirMapelAdj = m.nilaiAkhirMapel
          }
        }
      }
    }

    // --- Agregasi kehadiran per siswa di JavaScript ---
    const hitungPerSiswa = new Map<string, { HADIR: number; SAKIT: number; IZIN: number; ALPHA: number; total: number }>()

    for (const a of semuaAbsensi) {
      if (!dalamBulan(a.tanggal, bulan)) continue
      if (!hitungPerSiswa.has(a.siswaId)) {
        hitungPerSiswa.set(a.siswaId, { HADIR: 0, SAKIT: 0, IZIN: 0, ALPHA: 0, total: 0 })
      }
      const h = hitungPerSiswa.get(a.siswaId)!
      h[a.status]++
      h.total++
    }

    // --- Map catatan rapor per siswa ---
    const catatanPerSiswa = new Map<string, { ranking: number | null; catatan: string }>()
    for (const c of semuaCatatan) {
      catatanPerSiswa.set(c.siswaId, { ranking: c.ranking, catatan: c.catatan })
    }

    // --- Bangun rekap per siswa (identik dengan struktur sebelumnya) ---
    // Peringkat otomatis (1..N) dihitung dari rata-rata keseluruhan di kelas,
    // disimpan terpisah dari `ranking` manual yang diisi wali kelas/admin.
    const rataPerSiswa = new Map<string, number>()
    const rataAdjPerSiswa = new Map<string, number>()
    for (const siswa of siswaList) {
      const nilaiMapel = rekapNilaiPerSiswa.get(siswa.id) || []
      const rata =
        nilaiMapel.length > 0
          ? nilaiMapel.reduce((acc, m) => acc + m.nilaiGabungan, 0) /
            nilaiMapel.length
          : 0
      rataPerSiswa.set(siswa.id, rata)
      // Rata-rata nilai akhir (UAS+Harian/MID) setelah pengkatrolan
      const nilaiAkhirList = nilaiMapel.filter((m) => m.nilaiAkhirMapel !== null)
      const rataAdj =
        nilaiAkhirList.length > 0
          ? nilaiAkhirList.reduce((acc, m) => acc + m.nilaiAkhirMapelAdj, 0) /
            nilaiAkhirList.length
          : 0
      rataAdjPerSiswa.set(siswa.id, rataAdj)
    }
    const urutRata = siswaList
      .slice()
      .sort(
        (a, b) => (rataPerSiswa.get(b.id) ?? 0) - (rataPerSiswa.get(a.id) ?? 0)
      )
    const peringkatOtomatis = new Map<string, number>(
      urutRata.map((s, i) => [s.id, i + 1])
    )

    const rekap = siswaList.map((siswa) => {
      const nilaiMapel = rekapNilaiPerSiswa.get(siswa.id) || []

      const rataKeseluruhan = rataPerSiswa.get(siswa.id) ?? 0

      const h = hitungPerSiswa.get(siswa.id)
      const total = h ? h.total : 0
      const persentase = total > 0 ? ((h!.HADIR / total) * 100).toFixed(1) : "0.0"

      const catatan = catatanPerSiswa.get(siswa.id) || null

      // Rata-rata keseluruhan setelah pengkatrolan (jika ada)
      const nilaiAkhirList = nilaiMapel.filter((m) => m.nilaiAkhirMapel !== null)
      const rataKeseluruhanAdj =
        nilaiAkhirList.length > 0
          ? nilaiAkhirList.reduce((acc, m) => acc + m.nilaiAkhirMapelAdj, 0) / nilaiAkhirList.length
          : 0

      return {
        siswaId: siswa.id,
        nama: siswa.user.nama,
        nisn: siswa.nisn,
        rataRataKeseluruhan: Math.round(rataKeseluruhan * 100) / 100,
        rataRataKeseluruhanAdj: Math.round(rataKeseluruhanAdj * 100) / 100,
        pengkatrolanDiterapkan: selisihPengkatrolan > 0,
        selisihPengkatrolan: Math.round(selisihPengkatrolan * 100) / 100,
        jumlahMapel: nilaiMapel.length,
        nilaiMapel,
        kehadiran: `${persentase}%`,
        totalAlpha: h ? h.ALPHA : 0,
        totalHadir: h ? h.HADIR : 0,
        totalSakit: h ? h.SAKIT : 0,
        totalIzin: h ? h.IZIN : 0,
        ranking: catatan?.ranking || null,
        peringkatOtomatis: peringkatOtomatis.get(siswa.id) ?? null,
        hasCatatan: !!catatan,
      }
    })

    // Urutkan berdasarkan ranking (jika ada), lalu rata-rata descending
    rekap.sort((a, b) => {
      if (a.ranking && b.ranking) return a.ranking - b.ranking
      if (a.ranking) return -1
      if (b.ranking) return 1
      return b.rataRataKeseluruhan - a.rataRataKeseluruhan
    })

    return {
      success: true,
      message: "Rekap rapor kelas berhasil dimuat",
      data: {
        kelasId,
        periode: {
          id: periode.id,
          nama: periode.nama,
          tahunAjaran: periode.tahunAjaran,
          tanggalRapor: periode.tanggalRapor,
        },
        bulan,
        jenisRapor: labelJenisRapor(bulan),
        totalSiswa: siswaList.length,
        pengkatrolan: selisihPengkatrolan > 0
          ? {
              diterapkan: true,
              nilaiTerendah: Math.round(nilaiTerendah! * 100) / 100,
              selisih: Math.round(selisihPengkatrolan * 100) / 100,
              ambangBatas: AMBANG_BATAS_PENGKATROLAN,
              deskripsi: `Ada nilai di bawah ${AMBANG_BATAS_PENGKATROLAN}. Semua nilai akhir mapel digeser naik ${Math.round(selisihPengkatrolan * 100) / 100} poin agar nilai terendah mencapai ${AMBANG_BATAS_PENGKATROLAN}.`,
            }
          : {
              diterapkan: false,
              nilaiTerendah: nilaiTerendah !== null ? Math.round(nilaiTerendah * 100) / 100 : null,
              selisih: 0,
              ambangBatas: AMBANG_BATAS_PENGKATROLAN,
              deskripsi: null,
            },
        rekap,
      },
    }
  } catch (error: unknown) {
    console.error("Error getRekapRaporKelas:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menghitung rekap rapor kelas. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 3. ACTIONS GURU: CRUD CATATAN RAPOR
// ========================================================

/**
 * Buat/update catatan rapor untuk 1 siswa di 1 periode.
 * Hanya wali kelas atau guru yang mengajar di kelas siswa yang bisa mengisi.
 */
export async function createOrUpdateCatatanRapor(
  payload: CreateCatatanRaporValues
): Promise<ActionResponse> {
  try {
    const validated = createCatatanRaporSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data catatan rapor tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const {
      siswaId,
      periodeAjaranId,
      bulan = 0,
      catatan,
      ranking,
      kedisiplinan,
      kemandirian,
      tingkahLaku,
      prestasi,
    } = validated.data

    // Ambil data siswa untuk validasi kelas
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId, deleted_at: null },
      include: { kelas: true },
    })

    if (!siswa || !siswa.kelas) {
      return { success: false, message: "Data siswa tidak ditemukan" }
    }

    const { user, guru, roleInKelas } = await verifyGuruAksesKelas(siswa.kelas.id)

    // Wali kelas atau admin akademik/super admin boleh menulis catatan rapor
    if (roleInKelas !== "WALI_KELAS" && roleInKelas !== "ADMIN") {
      return { success: false, message: "Akses ditolak: Hanya wali kelas yang dapat menulis catatan rapor" }
    }

    // Admin akademik/super admin tidak wajib punya profil Guru, sehingga
    // `guru` bisa null. Kolom waliKelasId pada CatatanRapor adalah FK wajib,
    // jadi jatuhkan ke wali kelas kelas tersebut (data existing, bukan tebakan).
    const waliKelasId = guru?.id ?? siswa.kelas.waliKelasId
    if (!waliKelasId) {
      return {
        success: false,
        message:
          "Kelas ini belum memiliki wali kelas. Tetapkan wali kelas terlebih dahulu sebelum menyimpan catatan rapor.",
      }
    }

    // Upsert catatan rapor (uniqueness: siswa × periode × bulan; 0 = rapor akhir semester)
    await prisma.catatanRapor.upsert({
      where: {
        siswaId_periodeAjaranId_bulan: { siswaId, periodeAjaranId, bulan },
      },
      update: {
        catatan,
        ranking,
        kedisiplinan,
        kemandirian,
        tingkahLaku,
        prestasi,
        dibuatOlehId: user.id,
      },
      create: {
        siswaId,
        periodeAjaranId,
        bulan,
        waliKelasId,
        catatan,
        ranking,
        kedisiplinan,
        kemandirian,
        tingkahLaku,
        prestasi,
        dibuatOlehId: user.id,
      },
    })

    revalidatePath(`/dashboard/rapor`)
    return {
      success: true,
      message: "Catatan rapor berhasil disimpan",
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menyimpan catatan rapor"),
    }
  }
}

/**
 * Update catatan rapor yang sudah ada.
 */
export async function updateCatatanRapor(
  payload: UpdateCatatanRaporValues
): Promise<ActionResponse> {
  try {
    const validated = updateCatatanRaporSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data update tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { catatanId, catatan, ranking, kedisiplinan, kemandirian, tingkahLaku, prestasi } =
      validated.data

    const catatanRapor = await prisma.catatanRapor.findUnique({
      where: { id: catatanId },
      include: {
        siswa: { include: { kelas: true } },
      },
    })

    if (!catatanRapor) {
      return { success: false, message: "Catatan rapor tidak ditemukan" }
    }

    // KEAMANAN (H2): Sebelumnya blok verifikasi guru di-skip ketika siswa
    // belum memiliki kelas, sehingga action bisa di-RPC tanpa otentikasi sama
    // sekali. Kini siswa tanpa kelas ditolak di sini — tidak ada cara aman
    // menentukan wali kelas yang berhak mengubah catatan.
    if (!catatanRapor.siswa.kelas) {
      return {
        success: false,
        message: "Akses ditolak: Data kelas siswa tidak ditemukan",
      }
    }

    const { user, roleInKelas } = await verifyGuruAksesKelas(catatanRapor.siswa.kelas.id)
    if (roleInKelas !== "WALI_KELAS" && roleInKelas !== "ADMIN") {
      return { success: false, message: "Akses ditolak: Hanya wali kelas yang dapat mengubah catatan rapor" }
    }
    const pembuatId = user.id

    await prisma.catatanRapor.update({
      where: { id: catatanId },
      data: {
        catatan,
        ranking,
        kedisiplinan,
        kemandirian,
        tingkahLaku,
        prestasi,
        dibuatOlehId: pembuatId,
      },
    })

    revalidatePath(`/dashboard/rapor`)
    return { success: true, message: "Catatan rapor berhasil diperbarui" }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memperbarui catatan rapor"),
    }
  }
}

/**
 * Ambil detail catatan rapor (termasuk penilaian sikap) untuk 1 siswa pada
 * periode & bulan tertentu. Dipakai guru saat mengisi rapor; bulan 0 =
 * rapor akhir semester, 1-12 = rapor bulanan. Boleh null jika belum diisi.
 */
export async function getCatatanRaporDetail(
  siswaId: string,
  periodeAjaranId: string,
  bulan?: number
): Promise<ActionResponse> {
  try {
    if (!siswaId || !periodeAjaranId) {
      return { success: false, message: "Parameter siswa dan periode wajib ada" }
    }

    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId, deleted_at: null },
      include: { kelas: true },
    })
    if (!siswa || !siswa.kelas) {
      return { success: false, message: "Data siswa tidak ditemukan" }
    }

    const { user, roleInKelas } = await verifyGuruAksesKelas(siswa.kelas.id)
    if (roleInKelas !== "WALI_KELAS" && roleInKelas !== "ADMIN") {
      return { success: false, message: "Akses ditolak: Hanya wali kelas yang dapat mengisi rapor" }
    }

    const raporBulan = bulan ?? 0
    const catatanRapor = await prisma.catatanRapor.findUnique({
      where: {
        siswaId_periodeAjaranId_bulan: { siswaId, periodeAjaranId, bulan: raporBulan },
      },
    })

    return {
      success: true,
      message: "Detail catatan rapor berhasil dimuat",
      data: {
        siswaId,
        bulan: raporBulan,
        jenisRapor: labelJenisRapor(raporBulan),
        _pembuat: {
          id: user.id,
          roleInKelas,
        },
        catatan: catatanRapor
          ? {
              id: catatanRapor.id,
              catatan: catatanRapor.catatan,
              ranking: catatanRapor.ranking,
              // BUGFIX nilai-0: kedisiplinan/kemandirian 0 harus tampil, bukan null.
              kedisiplinan: catatanRapor.kedisiplinan !== null
                ? Number(catatanRapor.kedisiplinan)
                : null,
              kemandirian: catatanRapor.kemandirian !== null
                ? Number(catatanRapor.kemandirian)
                : null,
              tingkahLaku: catatanRapor.tingkahLaku,
              prestasi: catatanRapor.prestasi,
            }
          : null,
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat detail catatan rapor"),
    }
  }
}

// ========================================================
// 4. ACTIONS SISWA: LIHAT RAPOR SENDIRI (Read-Only)
// ========================================================

/**
 * Siswa melihat rapor dirinya sendiri untuk periode tertentu.
 * SiswaId diambil dari session, bukan dari input client.
 * `bulan`: 0 = rapor akhir semester (default), 1-12 = rapor bulanan.
 */
export async function getRaporSiswa(
  periodeAjaranId: string,
  bulan?: number
): Promise<ActionResponse> {
  try {
    const user = await requireRole([Role.SISWA])
    if (!user.siswa) {
      return { success: false, message: "Data siswa tidak ditemukan" }
    }

    const siswaId = user.siswa.id // ✅ Dari session

    // Muat data siswa & periode secara paralel (independen satu sama lain).
    const [siswa, periode] = await Promise.all([
      prisma.siswa.findUnique({
        where: { id: siswaId, deleted_at: null },
        include: {
          user: { select: { nama: true } },
          kelas: {
            include: {
              jenjang: { select: { nama: true } },
              waliKelas: {
                where: { deleted_at: null },
                include: { user: { select: { nama: true } } },
              },
            },
          },
        },
      }),
      prisma.periodeAjaran.findUnique({
        where: { id: periodeAjaranId },
      }),
    ])

    if (!siswa || !siswa.kelas) {
      return { success: false, message: "Data kelas siswa tidak valid" }
    }

    if (!periode) {
      return { success: false, message: "Periode ajaran tidak ditemukan" }
    }

    const raporBulan = bulan ?? 0
    // Hitung nilai, kehadiran & baca catatan rapor SECARA PARALEL —
    // sebelumnya 3 query berurutan (≈3×latency), sekarang max dari 3.
    const [nilaiPerMapel, kehadiran, catatanRapor, mapelKelas] = await Promise.all([
      hitungNilaiPerMapel(siswaId, periodeAjaranId, raporBulan),
      hitungKehadiran(siswaId, periodeAjaranId, raporBulan),
      prisma.catatanRapor.findUnique({
        where: {
          siswaId_periodeAjaranId_bulan: {
            siswaId,
            periodeAjaranId,
            bulan: raporBulan,
          },
        },
      }),
      prisma.mataPelajaran.findMany({
        where: { aktif: true, mapelKelas: { some: { kelasId: siswa.kelas.id } } },
        select: { nama: true },
        orderBy: { nama: "asc" },
      }),
    ])

    const mapelFallback =
      mapelKelas.length > 0
        ? mapelKelas
        : await prisma.mataPelajaran.findMany({
            where: { aktif: true },
            select: { nama: true },
            orderBy: { nama: "asc" },
          })

    const rataKeseluruhan =
      nilaiPerMapel.length > 0
        ? nilaiPerMapel.reduce((acc, m) => acc + m.nilaiGabungan, 0) /
          nilaiPerMapel.length
        : 0

    const nilaiAkhirList = nilaiPerMapel.filter((m) => m.nilaiAkhirMapel !== null)
    const rataKeseluruhanAkhir =
      nilaiAkhirList.length > 0
        ? nilaiAkhirList.reduce((acc, m) => acc + (m.nilaiAkhirMapel ?? 0), 0) /
          nilaiAkhirList.length
        : 0

    return {
      success: true,
      message: "Rapor berhasil dimuat",
      data: {
        identitas: {
          nama: siswa.user.nama,
          nisn: siswa.nisn,
          kelas: siswa.kelas.nama,
          jenjang: siswa.kelas.jenjang.nama,
        },
        periode: {
          nama: periode.nama,
          tahunAjaran: periode.tahunAjaran,
          semester: periode.semester,
          tanggalRapor: periode.tanggalRapor,
        },
        bulan: raporBulan,
        jenisRapor: labelJenisRapor(raporBulan),
        // Samakan bentuk dengan rekap kelas: sediakan nilaiAkhir resmi untuk cetakan.
        // Daftar mapel kelas disertakan agar template cetak tidak polos saat
        // nilai kosong: baris mapel tetap tampil dengan kolom nilai kosong.
        daftarMapel: mapelFallback.map((m) => m.nama),
        nilaiPerMapel: nilaiPerMapel.map((m) => ({
          ...m,
          nilaiAkhir: m.nilaiAkhirMapelAdj ?? m.nilaiAkhirMapel ?? m.nilaiGabungan,
        })),
        rataRataKeseluruhan: Math.round(rataKeseluruhan * 100) / 100,
        rataRataKeseluruhanAkhir: Math.round(rataKeseluruhanAkhir * 100) / 100,
        kehadiran,
        catatan: catatanRapor?.catatan || null,
        ranking: catatanRapor?.ranking || null,
        sikap: {
          // BUGFIX nilai-0: kedisiplinan/kemandirian 0 harus tampil, bukan null.
          kedisiplinan: catatanRapor?.kedisiplinan != null
            ? Number(catatanRapor.kedisiplinan)
            : null,
          kemandirian: catatanRapor?.kemandirian != null
            ? Number(catatanRapor.kemandirian)
            : null,
          tingkahLaku: catatanRapor?.tingkahLaku || null,
          prestasi: catatanRapor?.prestasi || null,
        },
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rapor"),
    }
  }
}

// ========================================================


// 5. ACTIONS ORANG TUA: LIHAT RAPOR ANAK (Read-Only)
// ========================================================

/**
 * Orang tua melihat rapor anaknya.
 * ✅ KEAMANAN: Validasi relasi ParentStudent.
 * `bulan`: 0 = rapor akhir semester (default), 1-12 = rapor bulanan.
 */
export async function getRaporAnak(
  siswaId: string,
  periodeAjaranId: string,
  bulan?: number
): Promise<ActionResponse> {
  try {
    const user = await requireRole([Role.ORANG_TUA])
    if (!user.orangTua) {
      return { success: false, message: "Data orang tua tidak ditemukan" }
    }

    // ✅ Validasi relasi orang tua → siswa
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

    // Muat data siswa & periode secara paralel (independen satu sama lain).
    const [siswa, periode] = await Promise.all([
      prisma.siswa.findUnique({
        where: { id: siswaId, deleted_at: null },
        include: {
          user: { select: { nama: true } },
          kelas: {
            include: {
              jenjang: { select: { nama: true } },
            },
          },
        },
      }),
      prisma.periodeAjaran.findUnique({
        where: { id: periodeAjaranId },
      }),
    ])

    if (!siswa || !siswa.kelas) {
      return { success: false, message: "Data siswa tidak valid" }
    }

    if (!periode) {
      return { success: false, message: "Periode ajaran tidak ditemukan" }
    }

    const raporBulan = bulan ?? 0
    // Hitung nilai, kehadiran & baca catatan rapor SECARA PARALEL.
    const [nilaiPerMapel, kehadiran, catatanRapor, mapelKelas] = await Promise.all([
      hitungNilaiPerMapel(siswaId, periodeAjaranId, raporBulan),
      hitungKehadiran(siswaId, periodeAjaranId, raporBulan),
      prisma.catatanRapor.findUnique({
        where: {
          siswaId_periodeAjaranId_bulan: {
            siswaId,
            periodeAjaranId,
            bulan: raporBulan,
          },
        },
      }),
      prisma.mataPelajaran.findMany({
        where: { aktif: true, mapelKelas: { some: { kelasId: siswa.kelas.id } } },
        select: { nama: true },
        orderBy: { nama: "asc" },
      }),
    ])

    const mapelFallback =
      mapelKelas.length > 0
        ? mapelKelas
        : await prisma.mataPelajaran.findMany({
            where: { aktif: true },
            select: { nama: true },
            orderBy: { nama: "asc" },
          })

    const rataKeseluruhan =
      nilaiPerMapel.length > 0
        ? nilaiPerMapel.reduce((acc, m) => acc + m.nilaiGabungan, 0) /
          nilaiPerMapel.length
        : 0

    const nilaiAkhirList = nilaiPerMapel.filter((m) => m.nilaiAkhirMapel !== null)
    const rataKeseluruhanAkhir =
      nilaiAkhirList.length > 0
        ? nilaiAkhirList.reduce((acc, m) => acc + (m.nilaiAkhirMapel ?? 0), 0) /
          nilaiAkhirList.length
        : 0

    return {
      success: true,
      message: "Rapor anak berhasil dimuat",
      data: {
        identitas: {
          namaSiswa: siswa.user.nama,
          nisn: siswa.nisn,
          kelas: siswa.kelas.nama,
          jenjang: siswa.kelas.jenjang.nama,
        },
        periode: {
          nama: periode.nama,
          tahunAjaran: periode.tahunAjaran,
          semester: periode.semester,
          tanggalRapor: periode.tanggalRapor,
        },
        bulan: raporBulan,
        jenisRapor: labelJenisRapor(raporBulan),
        daftarMapel: mapelFallback.map((m) => m.nama),
        nilaiPerMapel: nilaiPerMapel.map((m) => ({
          ...m,
          nilaiAkhir: m.nilaiAkhirMapelAdj ?? m.nilaiAkhirMapel ?? m.nilaiGabungan,
        })),
        rataRataKeseluruhan: Math.round(rataKeseluruhan * 100) / 100,
        rataRataKeseluruhanAkhir: Math.round(rataKeseluruhanAkhir * 100) / 100,
        kehadiran,
        catatan: catatanRapor?.catatan || null,
        ranking: catatanRapor?.ranking || null,
        sikap: {
          // BUGFIX nilai-0: kedisiplinan/kemandirian 0 harus tampil, bukan null.
          kedisiplinan: catatanRapor?.kedisiplinan != null
            ? Number(catatanRapor.kedisiplinan)
            : null,
          kemandirian: catatanRapor?.kemandirian != null
            ? Number(catatanRapor.kemandirian)
            : null,
          tingkahLaku: catatanRapor?.tingkahLaku || null,
          prestasi: catatanRapor?.prestasi || null,
        },
      },
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rapor anak"),
    }
  }
}