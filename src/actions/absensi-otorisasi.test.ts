// src/actions/absensi-otorisasi.test.ts
//
// Regresi celah otorisasi absensi: klien hanya mengirim `mataPelajaranId`
// (tanpa nama), sehingga `verifyGuruAksesKelas` tidak pernah memvalidasi hak
// mengajar mapel tersebut. Aksi kini me-resolve mapel lebih dulu dan meneruskan
// NAMA mapel ke pemeriksaan akses, di jalur single maupun bulk.
//
// Presensi umum (tanpa mapel) tetap boleh untuk guru yang punya akses kelas.

import { describe, it, expect, vi, beforeEach } from "vitest"

const { mocks } = vi.hoisted(() => ({
  mocks: {
    verifyGuruAksesKelas: vi.fn(),
    mapelFindUnique: vi.fn(),
    mapelFindFirst: vi.fn(),
    siswaFindFirst: vi.fn(),
    siswaFindMany: vi.fn(),
    periodeFindUnique: vi.fn(),
    absensiFindFirst: vi.fn(),
    absensiFindMany: vi.fn(),
    absensiCreate: vi.fn(),
    absensiUpdate: vi.fn(),
    txAbsensiCreate: vi.fn(),
    txAbsensiUpdate: vi.fn(),
    revalidatePath: vi.fn(),
  },
}))

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(),
  requireAuth: vi.fn(),
}))

vi.mock("@/lib/guru-auth", () => ({
  verifyGuruAksesKelas: mocks.verifyGuruAksesKelas,
}))

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))

vi.mock("@/lib/prisma", () => ({
  default: {
    mataPelajaran: {
      findUnique: mocks.mapelFindUnique,
      findFirst: mocks.mapelFindFirst,
    },
    siswa: {
      findFirst: mocks.siswaFindFirst,
      findMany: mocks.siswaFindMany,
    },
    periodeAjaran: { findUnique: mocks.periodeFindUnique },
    absensi: {
      findFirst: mocks.absensiFindFirst,
      findMany: mocks.absensiFindMany,
      create: mocks.absensiCreate,
      update: mocks.absensiUpdate,
    },
    $transaction: async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        absensi: {
          create: mocks.txAbsensiCreate,
          update: mocks.txAbsensiUpdate,
        },
      }),
  },
}))

import { inputAbsensiBulk, inputAbsensiSingle } from "@/actions/absensi"

const FIQIH = { id: "mapel-fiqih", nama: "Fiqih" }

const payloadDasar = {
  siswaId: "siswa-1",
  kelasId: "kelas-1",
  periodeAjaranId: "periode-1",
  tanggal: "2026-09-01",
  status: "HADIR" as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.mapelFindUnique.mockResolvedValue(FIQIH)
  mocks.mapelFindFirst.mockResolvedValue(FIQIH)
  mocks.siswaFindFirst.mockResolvedValue({ id: "siswa-1" })
  mocks.siswaFindMany.mockResolvedValue([{ id: "siswa-1" }])
  mocks.periodeFindUnique.mockResolvedValue({ id: "periode-1" })
  mocks.absensiFindFirst.mockResolvedValue(null)
  mocks.absensiFindMany.mockResolvedValue([])
  mocks.absensiCreate.mockResolvedValue({ id: "abs-1" })
  mocks.absensiUpdate.mockResolvedValue({ id: "abs-1" })
  mocks.txAbsensiCreate.mockResolvedValue({ id: "abs-1" })
  mocks.txAbsensiUpdate.mockResolvedValue({ id: "abs-1" })
  mocks.verifyGuruAksesKelas.mockResolvedValue({
    user: { id: "guru-1" },
    guru: { id: "guru-1" },
    roleInKelas: "PENGAJAR",
  })
})

describe("inputAbsensiSingle — otorisasi mapel", () => {
  it("meneruskan NAMA mapel ke pemeriksaan akses walau klien hanya mengirim id", async () => {
    await inputAbsensiSingle({
      ...payloadDasar,
      mataPelajaranId: "mapel-fiqih",
    })

    expect(mocks.verifyGuruAksesKelas).toHaveBeenCalledWith("kelas-1", "Fiqih")
  })

  it("menolak dan tidak menyimpan bila guru tidak berhak pada mapel tersebut", async () => {
    mocks.verifyGuruAksesKelas.mockRejectedValue(
      new Error(
        "Forbidden: Anda tidak memiliki wewenang mengajar/mengelola kelas ini"
      )
    )

    const result = await inputAbsensiSingle({
      ...payloadDasar,
      mataPelajaranId: "mapel-fiqih",
    })

    expect(result.success).toBe(false)
    expect(mocks.absensiCreate).not.toHaveBeenCalled()
    expect(mocks.absensiUpdate).not.toHaveBeenCalled()
  })

  it("menolak mata pelajaran yang tidak ada di database", async () => {
    mocks.mapelFindUnique.mockResolvedValue(null)

    const result = await inputAbsensiSingle({
      ...payloadDasar,
      mataPelajaranId: "mapel-hantu",
    })

    expect(result.success).toBe(false)
    expect(result.message).toContain("tidak ditemukan")
    expect(mocks.verifyGuruAksesKelas).not.toHaveBeenCalled()
    expect(mocks.absensiCreate).not.toHaveBeenCalled()
  })

  it("tetap mengizinkan presensi umum (tanpa mapel) untuk guru di kelas itu", async () => {
    const result = await inputAbsensiSingle(payloadDasar)

    expect(result.success).toBe(true)
    expect(mocks.verifyGuruAksesKelas).toHaveBeenCalledWith("kelas-1", undefined)
    expect(mocks.absensiCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ mataPelajaranId: null }),
      })
    )
  })
})

describe("inputAbsensiBulk — otorisasi mapel", () => {
  it("meneruskan NAMA mapel ke pemeriksaan akses walau klien hanya mengirim id", async () => {
    await inputAbsensiBulk({
      kelasId: "kelas-1",
      periodeAjaranId: "periode-1",
      mataPelajaranId: "mapel-fiqih",
      tanggal: "2026-09-01",
      absensi: [{ siswaId: "siswa-1", status: "HADIR" }],
    })

    expect(mocks.verifyGuruAksesKelas).toHaveBeenCalledWith("kelas-1", "Fiqih")
  })

  it("menolak mapel yang tidak ada tanpa menulis absensi", async () => {
    mocks.mapelFindUnique.mockResolvedValue(null)

    const result = await inputAbsensiBulk({
      kelasId: "kelas-1",
      periodeAjaranId: "periode-1",
      mataPelajaranId: "mapel-hantu",
      tanggal: "2026-09-01",
      absensi: [{ siswaId: "siswa-1", status: "HADIR" }],
    })

    expect(result.success).toBe(false)
    expect(mocks.txAbsensiCreate).not.toHaveBeenCalled()
  })
})
