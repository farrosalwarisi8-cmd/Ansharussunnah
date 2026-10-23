// src/actions/akuntansi-notifikasi-wa.test.ts
//
// Notifikasi WhatsApp untuk keuangan:
//   - generate tagihan SPP bulanan → wali menerima tagihan baru (sekali saja)
//   - konfirmasi pembayaran (lunas / sebagian) → wali menerima kabar verifikasi
//   - pembayaran DITOLAK → tidak ada kabar "terbayar"
//
// Modul WhatsApp dimock agar tidak ada panggilan jaringan: yang diuji adalah
// keputusan mengirim, penerima, dan isi payload-nya.

import { describe, it, expect, vi, beforeEach } from "vitest"
import { Decimal } from "@prisma/client/runtime/library"

const {
  mockRequireRole,
  mockSiswaFindMany,
  mockTagihanFindMany,
  mockTagihanFindUnique,
  mockTagihanCreateMany,
  mockTagihanUpdate,
  mockPembayaranFindUnique,
  mockPembayaranUpdateMany,
  mockPembayaranCreate,
  mockTransaction,
  mockSendTagihanSppWhatsapp,
  mockSendPembayaranSppWhatsapp,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockSiswaFindMany: vi.fn(),
  mockTagihanFindMany: vi.fn(),
  mockTagihanFindUnique: vi.fn(),
  mockTagihanCreateMany: vi.fn(),
  mockTagihanUpdate: vi.fn(),
  mockPembayaranFindUnique: vi.fn(),
  mockPembayaranUpdateMany: vi.fn(),
  mockPembayaranCreate: vi.fn(),
  mockTransaction: vi.fn(),
  mockSendTagihanSppWhatsapp: vi.fn().mockResolvedValue({ success: true }),
  mockSendPembayaranSppWhatsapp: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: mockRequireRole,
}))
vi.mock("@/lib/guru-auth", () => ({ verifyGuruAksesKelas: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({
  getClientIpFromHeaders: vi.fn(),
  rateLimitAsync: vi.fn(),
}))
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }))
vi.mock("@/lib/storage", () => ({ getSignedUrl: vi.fn(), getSignedUrls: vi.fn() }))
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn().mockResolvedValue({ success: true }),
  buildTagihanSppEmail: vi.fn().mockReturnValue("<html/>"),
}))
vi.mock("@/lib/biaya-ppdb-server", () => ({
  getPengaturanPPDB: vi.fn().mockResolvedValue({
    bankNama: "BRI",
    bankNoRekening: "321301015889536",
    bankAtasNama: "Sadiman",
    kontakWa: "6285702854133",
    namaKontakWa: "Ust. Abu Wafidah",
  }),
}))
vi.mock("@/lib/whatsapp", () => ({
  sendTagihanSppWhatsapp: mockSendTagihanSppWhatsapp,
  sendPembayaranSppWhatsapp: mockSendPembayaranSppWhatsapp,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  default: {
    siswa: { findMany: mockSiswaFindMany },
    tagihanSiswa: {
      findMany: mockTagihanFindMany,
      findUnique: mockTagihanFindUnique,
      createMany: mockTagihanCreateMany,
      update: mockTagihanUpdate,
    },
    pembayaranSiswa: {
      findUnique: mockPembayaranFindUnique,
      updateMany: mockPembayaranUpdateMany,
      create: mockPembayaranCreate,
    },
    $transaction: mockTransaction,
  },
}))

import {
  generateBulkSpp,
  konfirmasiPembayaranSppManual,
  konfirmasiPembayaranSppOlehAdmin,
} from "@/actions/akuntansi"

const adminKeuangan = { id: "admin-1", role: "ADMIN_KEUANGAN" }

function setupAdmin() {
  mockRequireRole.mockResolvedValue(adminKeuangan)
}

beforeEach(() => {
  vi.clearAllMocks()
  setupAdmin()
  mockSendTagihanSppWhatsapp.mockResolvedValue({ success: true })
  mockSendPembayaranSppWhatsapp.mockResolvedValue({ success: true })
})

describe("generateBulkSpp — notifikasi WhatsApp tagihan", () => {
  const siswaDenganWali = {
    id: "siswa-1",
    user: { nama: "Ahmad Fauzi" },
    orangTua: [
      { orangTua: { noHp: "6281111111111" } },
      { orangTua: { noHp: "6281111111111" } }, // duplikat → hanya sekali kirim
      { orangTua: { noHp: null } },
    ],
  }

  const siswaAktif = {
    id: "siswa-1",
    sppKhusus: null,
    kelas: {
      jenjangId: "jenjang-1",
      jenjang: { nama: "MTs", tarifSppBulanan: new Decimal(300000) },
    },
  }

  it("mengirim tagihan baru ke nomor wali (unik) dengan nominal efektif", async () => {
    mockSiswaFindMany
      .mockResolvedValueOnce([siswaAktif])
      .mockResolvedValueOnce([siswaDenganWali])
    mockTagihanFindMany.mockResolvedValueOnce([])
    mockTagihanCreateMany.mockResolvedValue({ count: 1 })

    const hasil = await generateBulkSpp({ bulan: 9, tahun: 2026 })

    expect(hasil.success).toBe(true)
    expect(mockSendTagihanSppWhatsapp).toHaveBeenCalledTimes(1)
    expect(mockSendTagihanSppWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        noHp: "6281111111111",
        namaSiswa: "Ahmad Fauzi",
        bulanLabel: "September 2026",
        nominal: 300000,
        bankNoRekening: "321301015889536",
      })
    )
    expect(hasil.data?.totalWhatsappTerkirim).toBe(1)
  })

  it("tidak mengirim ulang untuk tagihan yang sudah ada pada periode itu", async () => {
    mockSiswaFindMany.mockResolvedValueOnce([siswaAktif])
    mockTagihanFindMany.mockResolvedValueOnce([{ siswaId: "siswa-1" }])
    mockTagihanCreateMany.mockResolvedValue({ count: 0 })

    const hasil = await generateBulkSpp({ bulan: 9, tahun: 2026 })

    expect(hasil.success).toBe(true)
    expect(mockSendTagihanSppWhatsapp).not.toHaveBeenCalled()
    expect(hasil.data?.totalWhatsappTerkirim).toBe(0)
  })
})

describe("konfirmasiPembayaranSppManual — notifikasi WhatsApp", () => {
  const tagihan = {
    id: "tag-1",
    nominal: new Decimal(300000),
    status: "BELUM_BAYAR",
  }

  function setupManual(lunas: boolean) {
    mockTagihanFindUnique.mockImplementation(
      (args: { select?: unknown }) =>
        "select" in args && args.select
          ? Promise.resolve({
              namaTagihan: "SPP September 2026",
              bulan: 9,
              tahun: 2026,
              siswa: {
                user: { nama: "Ahmad Fauzi" },
                orangTua: [{ orangTua: { noHp: "6281111111111" } }],
              },
            })
          : Promise.resolve(tagihan)
    )
    mockTransaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          tagihanSiswa: {
            findUnique: vi.fn().mockResolvedValue({
              status: "BELUM_BAYAR",
              jatuhTempo: new Date(Date.now() + 86400000),
            }),
            update: mockTagihanUpdate,
          },
          pembayaranSiswa: {
            create: mockPembayaranCreate,
            findMany: vi.fn().mockResolvedValue([
              {
                nominalDibayar: new Decimal(lunas ? 300000 : 100000),
                statusPembayaran: "DIKONFIRMASI",
              },
            ]),
          },
        })
    )
  }

  it("mengabarkan LUNAS ke wali setelah pembayaran manual penuh", async () => {
    setupManual(true)

    const hasil = await konfirmasiPembayaranSppManual({
      tagihanId: "tag-1",
      nominalDibayar: 300000,
      metodeBayar: "Tunai",
    })

    expect(hasil.success).toBe(true)
    expect(mockSendPembayaranSppWhatsapp).toHaveBeenCalledTimes(1)
    expect(mockSendPembayaranSppWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        noHp: "6281111111111",
        namaSiswa: "Ahmad Fauzi",
        bulanLabel: "September 2026",
        nominalDibayar: 300000,
        sisaTunggakan: 0,
        lunas: true,
      })
    )
  })

  it("mengabarkan sisa tunggakan bila pembayaran baru sebagian", async () => {
    setupManual(false)

    const hasil = await konfirmasiPembayaranSppManual({
      tagihanId: "tag-1",
      nominalDibayar: 100000,
      metodeBayar: "Tunai",
    })

    expect(hasil.success).toBe(true)
    expect(mockSendPembayaranSppWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        nominalDibayar: 100000,
        sisaTunggakan: 200000,
        lunas: false,
      })
    )
  })
})

describe("konfirmasiPembayaranSppOlehAdmin — notifikasi WhatsApp", () => {
  function setup(pembayaran: {
    id: string
    nominalDibayar: number
    statusPembayaran: string
    tagihan: { id: string; nominal: Decimal }
  }) {
    mockPembayaranFindUnique.mockResolvedValue(pembayaran)
    mockPembayaranUpdateMany.mockResolvedValue({ count: 1 })
    mockTagihanFindUnique.mockResolvedValue({
      namaTagihan: "SPP September 2026",
      bulan: 9,
      tahun: 2026,
      siswa: {
        user: { nama: "Ahmad Fauzi" },
        orangTua: [{ orangTua: { noHp: "6281111111111" } }],
      },
    })
    mockTransaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          pembayaranSiswa: {
            updateMany: mockPembayaranUpdateMany,
            findMany: vi.fn().mockResolvedValue([
              { nominalDibayar: new Decimal(300000), statusPembayaran: "DIKONFIRMASI" },
            ]),
          },
          tagihanSiswa: {
            findUnique: vi.fn().mockResolvedValue({
              jatuhTempo: new Date(Date.now() + 86400000),
            }),
            update: mockTagihanUpdate,
          },
        })
    )
  }

  const pembayaranDasar = {
    id: "bayar-1",
    nominalDibayar: 300000,
    statusPembayaran: "PENDING",
    catatan: null,
    tagihan: { id: "tag-1", nominal: new Decimal(300000) },
  }

  it("mengirim kabar lunas saat admin menyetujui bukti pembayaran", async () => {
    setup(pembayaranDasar)

    const hasil = await konfirmasiPembayaranSppOlehAdmin({
      pembayaranId: "bayar-1",
      disetujui: true,
    })

    expect(hasil.success).toBe(true)
    expect(mockSendPembayaranSppWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        noHp: "6281111111111",
        lunas: true,
        sisaTunggakan: 0,
      })
    )
  })

  it("tidak mengirim kabar terbayar saat bukti pembayaran ditolak", async () => {
    setup(pembayaranDasar)

    const hasil = await konfirmasiPembayaranSppOlehAdmin({
      pembayaranId: "bayar-1",
      disetujui: false,
      alasanPenolakan: "Bukti tidak terbaca",
    })

    expect(hasil.success).toBe(true)
    expect(mockSendPembayaranSppWhatsapp).not.toHaveBeenCalled()
  })

  it("payload Prisma tetap valid (Decimal nominal)", () => {
    // Jaga agar fixture di atas tidak diam-diam memakai number di kolom Decimal.
    expect(pembayaranDasar.tagihan.nominal).toBeInstanceOf(Decimal)
  })
})
