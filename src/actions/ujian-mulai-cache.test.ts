import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { StatusPengerjaan, StatusUjian } from "@prisma/client"

const {
  mockRequireRole,
  mockCachedJson,
  mockInvalidateCache,
  mockUjianFindUnique,
  mockPengerjaanFindUnique,
  mockPengerjaanUpsert,
  mockPengerjaanFindUniqueOrThrow,
  mockSoalFindMany,
  mockGetSignedUrl,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockCachedJson: vi.fn(),
  mockInvalidateCache: vi.fn(),
  mockUjianFindUnique: vi.fn(),
  mockPengerjaanFindUnique: vi.fn(),
  mockPengerjaanUpsert: vi.fn(),
  mockPengerjaanFindUniqueOrThrow: vi.fn(),
  mockSoalFindMany: vi.fn(),
  mockGetSignedUrl: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({
  requireRole: mockRequireRole,
  requireGuru: vi.fn(),
}))

vi.mock("@/lib/cache", () => ({
  cachedJson: mockCachedJson,
  invalidateCache: mockInvalidateCache,
}))

vi.mock("@/lib/prisma", () => ({
  default: {
    ujian: { findUnique: mockUjianFindUnique },
    pengerjaanUjian: {
      findUnique: mockPengerjaanFindUnique,
      findUniqueOrThrow: mockPengerjaanFindUniqueOrThrow,
      upsert: mockPengerjaanUpsert,
    },
    soalUjian: { findMany: mockSoalFindMany },
  },
}))

vi.mock("@/lib/guru-auth", () => ({
  verifyGuruAksesKelas: vi.fn(),
  getMapelIdYangDiajarDiKelas: vi.fn(),
}))

vi.mock("@/lib/storage", () => ({
  validateFile: vi.fn(),
  getSignedUrl: mockGetSignedUrl,
}))

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}))

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsync: vi.fn(),
  getClientIpFromHeaders: vi.fn(),
}))

vi.mock("@/lib/cron-auth", () => ({
  isCronAuthorized: vi.fn(),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

import { mulaiPengerjaanUjian } from "@/actions/ujian"

const soalAman = {
  id: "s1",
  nomorSoal: 1,
  pertanyaan: "Ibu kota Indonesia?",
  tipe: "PILIHAN_GANDA" as const,
  bobot: 10,
  gambarUrl: null,
  opsi: [
    { id: "o1", label: "A", teks: "Jakarta" },
    { id: "o2", label: "B", teks: "Bandung" },
  ],
}

describe("mulaiPengerjaanUjian — cache soal per ujian", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2024-06-01T08:30:00Z"))

    mockRequireRole.mockResolvedValue({
      siswa: { id: "siswa-1", kelasId: "kelas-1", jenisKelamin: "LAKI_LAKI" },
    })
    mockUjianFindUnique.mockResolvedValue({
      id: "uj-1",
      judul: "UTS Fiqih",
      kelasId: "kelas-1",
      targetGender: null,
      status: StatusUjian.PUBLISHED,
      inputManual: false,
      waktuMulai: new Date("2024-06-01T07:00:00Z"),
      waktuSelesai: new Date("2024-06-01T10:00:00Z"),
      durasiMenit: 60,
      mataPelajaran: { nama: "Fiqih", jenisKelamin: null },
    })
    mockPengerjaanFindUnique.mockResolvedValue({
      id: "p1",
      status: StatusPengerjaan.SEDANG_MENGERJAKAN,
      waktuMulai: new Date("2024-06-01T08:00:00Z"),
      jawaban: [],
    })
    mockSoalFindMany.mockResolvedValue([soalAman])
    mockGetSignedUrl.mockResolvedValue("https://signed.example/gambar")
  })

  it("mengambil soal via cachedJson dan hanya memilih field aman (tanpa `benar`/`kunciEsai`)", async () => {
    mockCachedJson.mockImplementation(
      async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()
    )

    const result = await mulaiPengerjaanUjian("uj-1")

    expect(result.success).toBe(true)
    expect(mockCachedJson).toHaveBeenCalledWith(
      "ujian:soal:siswa:uj-1",
      60,
      expect.any(Function)
    )

    const args = mockSoalFindMany.mock.calls[0][0] as {
      select: Record<string, unknown> & {
        opsi: { select: Record<string, unknown> }
      }
    }
    expect(args.select).not.toHaveProperty("kunciEsai")
    expect(args.select.opsi.select).not.toHaveProperty("benar")
    expect(Object.keys(args.select.opsi.select).sort()).toEqual(["id", "label", "teks"])

    const data = result.data as {
      ujian: { soal: Array<{ opsi: Array<Record<string, unknown>> }> }
    }
    expect(data.ujian.soal[0].opsi[0]).not.toHaveProperty("benar")
  })

  it("memakai cache: dua kali mulai ujian hanya menembak DB soal sekali", async () => {
    const store = new Map<string, unknown>()
    mockCachedJson.mockImplementation(
      async (key: string, _ttl: number, fetcher: () => Promise<unknown>) => {
        if (store.has(key)) return store.get(key)
        const value = await fetcher()
        store.set(key, value)
        return value
      }
    )

    const first = await mulaiPengerjaanUjian("uj-1")
    const second = await mulaiPengerjaanUjian("uj-1")

    expect(first.success).toBe(true)
    expect(second.success).toBe(true)
    expect(mockCachedJson).toHaveBeenCalledTimes(2)
    expect(mockSoalFindMany).toHaveBeenCalledTimes(1)
  })

  it("mengambil ujian dengan select skalar, bukan include soal", async () => {
    mockCachedJson.mockImplementation(
      async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()
    )

    await mulaiPengerjaanUjian("uj-1")

    const args = mockUjianFindUnique.mock.calls[0][0] as {
      select?: Record<string, unknown>
      include?: Record<string, unknown>
    }
    expect(args.select).toBeDefined()
    expect(args.include).toBeUndefined()
    expect(args.select).not.toHaveProperty("soal")
  })

  afterEach(() => {
    vi.useRealTimers()
  })
})
