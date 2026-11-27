// src/actions/rapor-kehadiran.test.ts
//
// Regresi: kehadiran di rapor hanya boleh menghitung presensi UMUM
// (mataPelajaranId = null). Presensi per mata pelajaran dicatat sebagai baris
// terpisah; jika ikut dijumlahkan, satu hari bisa terhitung beberapa kali
// (1 baris umum + N baris mapel) sehingga total & persentase kehadiran rapor
// membengkak melebihi hari efektif.
//
// Prisma tiruan di sini MENGHORMATI filter `mataPelajaranId`, sehingga bila
// filter dihapus dari rapor.ts, baris mapel ikut terhitung dan tes gagal.

import { describe, it, expect, vi, beforeEach } from "vitest"

type AbsensiRow = {
  siswaId: string
  tanggal: Date
  status: "HADIR" | "SAKIT" | "IZIN" | "ALPHA"
  mataPelajaranId: string | null
}

const {
  mockVerifyGuruAksesKelas,
  mockPeriodeFindUnique,
  mockSiswaFindMany,
  mockPengerjaanFindMany,
  mockPengumpulanFindMany,
  mockAbsensiFindMany,
  mockCatatanFindMany,
} = vi.hoisted(() => ({
  mockVerifyGuruAksesKelas: vi.fn(),
  mockPeriodeFindUnique: vi.fn(),
  mockSiswaFindMany: vi.fn(),
  mockPengerjaanFindMany: vi.fn(),
  mockPengumpulanFindMany: vi.fn(),
  mockAbsensiFindMany: vi.fn(),
  mockCatatanFindMany: vi.fn(),
}))

vi.mock("@/lib/guru-auth", () => ({
  verifyGuruAksesKelas: mockVerifyGuruAksesKelas,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  default: {
    periodeAjaran: { findUnique: mockPeriodeFindUnique },
    siswa: { findMany: mockSiswaFindMany },
    pengerjaanUjian: { findMany: mockPengerjaanFindMany },
    pengumpulanTugas: { findMany: mockPengumpulanFindMany },
    absensi: { findMany: mockAbsensiFindMany },
    catatanRapor: { findMany: mockCatatanFindMany },
  },
}))

import { getRekapRaporKelas } from "@/actions/rapor"

// 1 hari presensi umum (HADIR) + 1 hari presensi umum (ALPHA)
// + 3 baris presensi per mapel pada hari yang sama (SAKIT) yang TIDAK boleh ikut.
const barisAbsensi: AbsensiRow[] = [
  { siswaId: "siswa-1", tanggal: new Date("2026-09-01T00:00:00Z"), status: "HADIR", mataPelajaranId: null },
  { siswaId: "siswa-1", tanggal: new Date("2026-09-02T00:00:00Z"), status: "ALPHA", mataPelajaranId: null },
  { siswaId: "siswa-1", tanggal: new Date("2026-09-03T00:00:00Z"), status: "SAKIT", mataPelajaranId: "mapel-fiqih" },
  { siswaId: "siswa-1", tanggal: new Date("2026-09-03T00:00:00Z"), status: "SAKIT", mataPelajaranId: "mapel-matematika" },
  { siswaId: "siswa-1", tanggal: new Date("2026-09-03T00:00:00Z"), status: "SAKIT", mataPelajaranId: "mapel-bahasa-arab" },
]

describe("getRekapRaporKelas — kehadiran hanya dari presensi umum", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockVerifyGuruAksesKelas.mockResolvedValue({
      user: { id: "guru-1" },
      roleInKelas: "WALI_KELAS",
    })
    mockPeriodeFindUnique.mockResolvedValue({
      id: "periode-1",
      nama: "Ganjil 2026/2027",
      tahunAjaran: "2026/2027",
      tanggalRapor: null,
    })
    mockSiswaFindMany.mockResolvedValue([
      { id: "siswa-1", nisn: null, user: { nama: "Ahmad Fauzi" } },
    ])
    mockPengerjaanFindMany.mockResolvedValue([])
    mockPengumpulanFindMany.mockResolvedValue([])
    mockCatatanFindMany.mockResolvedValue([])

    // Tiruan Prisma yang benar-benar menerapkan filter `mataPelajaranId`.
    mockAbsensiFindMany.mockImplementation(
      async (args: { where?: { mataPelajaranId?: unknown } }) => {
        const where = args?.where ?? {}
        if (Object.prototype.hasOwnProperty.call(where, "mataPelajaranId")) {
          return barisAbsensi.filter(
            (r) => r.mataPelajaranId === where.mataPelajaranId
          )
        }
        return barisAbsensi
      }
    )
  })

  it("meminta absensi dengan filter mataPelajaranId = null", async () => {
    await getRekapRaporKelas({
      kelasId: "kelas-1",
      periodeAjaranId: "periode-1",
      bulan: 0,
    })

    expect(mockAbsensiFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ mataPelajaranId: null }),
      })
    )
  })

  it("tidak menghitung baris presensi per mapel sebagai hari ketidakhadiran", async () => {
    const result = await getRekapRaporKelas({
      kelasId: "kelas-1",
      periodeAjaranId: "periode-1",
      bulan: 0,
    })

    expect(result.success).toBe(true)
    const data = result.data as unknown as {
      rekap: Array<{
        kehadiran: string
        totalHadir: number
        totalSakit: number
        totalIzin: number
        totalAlpha: number
      }>
    }

    const siswa = data.rekap[0]
    // Hanya 2 baris umum: 1 HADIR, 1 ALPHA → 50.0%
    expect(siswa.totalHadir).toBe(1)
    expect(siswa.totalAlpha).toBe(1)
    expect(siswa.totalSakit).toBe(0)
    expect(siswa.totalIzin).toBe(0)
    expect(siswa.kehadiran).toBe("50.0%")
  })
})
