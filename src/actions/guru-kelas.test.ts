// src/actions/guru-kelas.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

const {
  mockGuruFindUnique,
  mockKelasFindUnique,
  mockMapelFindMany,
  mockGuruKelasFindFirst,
  mockGuruKelasCreate,
} = vi.hoisted(() => ({
  mockGuruFindUnique: vi.fn(),
  mockKelasFindUnique: vi.fn(),
  mockMapelFindMany: vi.fn(),
  mockGuruKelasFindFirst: vi.fn(),
  mockGuruKelasCreate: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({
  requireGuruAdmin: vi.fn().mockResolvedValue({
    id: "guru-admin-1",
    email: "admin@sekolah.sch.id",
    role: "GURU",
    isAdmin: true,
  }),
  requireGuru: vi.fn(),
  isAcademicAdminRole: vi.fn().mockReturnValue(true),
}))

vi.mock("@/lib/prisma", () => ({
  default: {
    guru: { findUnique: mockGuruFindUnique },
    kelas: { findUnique: mockKelasFindUnique },
    mataPelajaran: { findMany: mockMapelFindMany },
    guruKelas: {
      findFirst: mockGuruKelasFindFirst,
      create: mockGuruKelasCreate,
    },
  },
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { assignGuruKeKelas } from "@/actions/guru-kelas"

const guru = { id: "guru-1", jenisKelamin: "LAKI_LAKI", deleted_at: null }
const kelas = { id: "kelas-1", jenisKelamin: null, jenjangId: "jenjang-mi" }

function mapel(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "mapel-1",
    nama: "Fiqih",
    jenisKelamin: null,
    jenjangId: "jenjang-mi",
    mapelKelas: [],
    ...overrides,
  }
}

describe("assignGuruKeKelas — cek duplikat berbasis ID", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGuruFindUnique.mockResolvedValue(guru)
    mockKelasFindUnique.mockResolvedValue(kelas)
    mockGuruKelasCreate.mockResolvedValue({ id: "gk-1" })
  })

  it("mendeteksi duplikat walau nama mapel di DB beda spasi & kapitalisasi", async () => {
    mockMapelFindMany.mockResolvedValue([mapel({ nama: "  fiqih " })])
    mockGuruKelasFindFirst.mockResolvedValue({ id: "gk-lama" })

    const result = await assignGuruKeKelas({
      guruId: "guru-1",
      kelasId: "kelas-1",
      mataPelajaran: "Fiqih",
    })

    expect(result.success).toBe(false)
    expect(mockGuruKelasFindFirst).toHaveBeenCalledWith({
      where: { guruId: "guru-1", kelasId: "kelas-1", mataPelajaranId: "mapel-1" },
    })
    expect(mockGuruKelasCreate).not.toHaveBeenCalled()
  })

  it("membuat penugasan memakai mataPelajaranId saat tidak ada duplikat", async () => {
    mockMapelFindMany.mockResolvedValue([mapel()])
    mockGuruKelasFindFirst.mockResolvedValue(null)

    const result = await assignGuruKeKelas({
      guruId: "guru-1",
      kelasId: "kelas-1",
      mataPelajaran: "  FIQIH  ",
    })

    expect(result.success).toBe(true)
    expect(mockGuruKelasCreate).toHaveBeenCalledWith({
      data: { guruId: "guru-1", kelasId: "kelas-1", mataPelajaranId: "mapel-1" },
    })
  })

  it("mengutamakan mapel yang terdaftar untuk kelas tersebut", async () => {
    mockMapelFindMany.mockResolvedValue([
      mapel({ id: "mapel-global", nama: "Fiqih", jenjangId: null }),
      mapel({ id: "mapel-kelas", nama: "Fiqih", mapelKelas: [{ id: "mk-1" }] }),
    ])
    mockGuruKelasFindFirst.mockResolvedValue(null)

    await assignGuruKeKelas({
      guruId: "guru-1",
      kelasId: "kelas-1",
      mataPelajaran: "Fiqih",
    })

    expect(mockGuruKelasCreate).toHaveBeenCalledWith({
      data: { guruId: "guru-1", kelasId: "kelas-1", mataPelajaranId: "mapel-kelas" },
    })
  })

  it("menolak mapel yang tidak ada", async () => {
    mockMapelFindMany.mockResolvedValue([mapel({ nama: "Matematika" })])

    const result = await assignGuruKeKelas({
      guruId: "guru-1",
      kelasId: "kelas-1",
      mataPelajaran: "Fiqih",
    })

    expect(result.success).toBe(false)
    expect(result.message).toContain("tidak ditemukan")
    expect(mockGuruKelasCreate).not.toHaveBeenCalled()
  })
})
