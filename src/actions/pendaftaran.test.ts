// src/actions/pendaftaran.test.ts

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { createHash } from "crypto"

// ========================================================
// Mocks — di-hoist agar tersedia sebelum import modul
// ========================================================

const {
  mockPendaftaranCreate,
  mockPendaftaranFindFirst,
  mockJenjangFindUnique,
  mockKelasFindFirst,
  mockSiswaFindUnique,
  mockGenerateNomorPendaftaran,
  mockRateLimitAsync,
  mockGetClientIp,
  mockJenjangFindMany,
  mockPengaturanFindUnique,
  mockDraftFindUnique,
  mockDraftUpdateMany,
  mockTransaction,
  mockTxState,
} = vi.hoisted(() => ({
  mockPendaftaranCreate: vi.fn(),
  mockPendaftaranFindFirst: vi.fn(),
  mockJenjangFindUnique: vi.fn(),
  mockKelasFindFirst: vi.fn(),
  mockSiswaFindUnique: vi.fn(),
  mockGenerateNomorPendaftaran: vi.fn(),
  mockRateLimitAsync: vi.fn(),
  mockGetClientIp: vi.fn(),
  mockJenjangFindMany: vi.fn(),
  mockPengaturanFindUnique: vi.fn(),
  mockDraftFindUnique: vi.fn(),
  mockDraftUpdateMany: vi.fn(),
  mockTransaction: vi.fn(),
  // Row yang benar-benar tercipta saat transaksi callback. dipakai untuk
  // membuktikan ROLLBACK: kalau create lalu finalize draft gagal, row create
  // ikut hilang (tidak boleh ada pendaftaran yatim).
  mockTxState: { pendaftaranRows: [] as unknown[] },
}))

vi.mock("@/lib/prisma", () => ({
  default: {
    pendaftaran: {
      create: mockPendaftaranCreate,
      findFirst: mockPendaftaranFindFirst,
    },
    pendaftaranDraft: {
      findUnique: mockDraftFindUnique,
      updateMany: mockDraftUpdateMany,
    },
    jenjang: {
      findUnique: mockJenjangFindUnique,
      findMany: mockJenjangFindMany,
    },
    kelas: {
      findFirst: mockKelasFindFirst,
    },
    siswa: {
      findUnique: mockSiswaFindUnique,
    },
    pengaturanPPDB: {
      findUnique: mockPengaturanFindUnique,
    },
    // Bentuk callback: jalan sinkron lalu commit. Kalau callback melempar,
    // baris yang sempat dibuat dibuang (meniru rollback Prisma).
    $transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}))

vi.mock("@/lib/registration-number", () => ({
  generateNomorPendaftaran: (...args: unknown[]) =>
    mockGenerateNomorPendaftaran(...args),
}))

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsync: (...args: unknown[]) => mockRateLimitAsync(...args),
  getClientIpFromHeaders: (...args: unknown[]) =>
    mockGetClientIp(...args),
}))

const mockSendPendaftaranBerhasilEmail = vi.fn()
vi.mock("@/lib/email", () => ({
  sendPendaftaranBerhasilEmail: (...args: unknown[]) =>
    mockSendPendaftaranBerhasilEmail(...args),
}))

// Jalankan task after() secara sinkron agar email bisa di-assert.
const mockAfterTasks: Array<() => Promise<unknown>> = []
vi.mock("@/lib/after-response", () => ({
  runAfterResponse: (task: () => Promise<unknown>) => {
    mockAfterTasks.push(task)
  },
}))

async function flushAfterTasks() {
  for (const task of mockAfterTasks.splice(0)) {
    await task()
  }
}

// ========================================================
// Import setelah semua vi.mock() terdaftar
// ========================================================

import { createPendaftaran } from "@/actions/pendaftaran"
import { hashTokenAkses } from "@/lib/pendaftaran-token"
import { Prisma } from "@prisma/client"

// ========================================================
// Helper: buat FormData dari object plain
// ========================================================

function makeFormData(data: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(data)) {
    fd.set(key, value)
  }
  return fd
}

// ========================================================
// Data dummy
// ========================================================

const baseData = {
  namaLengkap: "Ahmad Fauzi",
  tempatLahir: "Jakarta",
  tanggalLahir: "2010-01-15",
  jenisKelamin: "LAKI_LAKI",
  alamatSiswa: "Jl. Mawar No. 10, RT 01/RW 02, Kel. Sukamaju",
  namaOrangTua: "Budi Santoso",
  noHpOrangTua: "081234567890",
  emailOrangTua: "budi@example.com",
  jenjangTujuanId: "jenjang-1",
  kelasTujuanId: "kelas-1",
}

const baseEmisFields = {
  agama: "Islam",
  noHpSiswa: "081298765432",
  namaAyahKandung: "Budi Santoso",
  statusAyahKandung: "MASIH_HIDUP",
  nikAyah: "3201011501900001",
  namaIbuKandung: "Siti Rahmawati",
  statusIbuKandung: "MASIH_HIDUP",
  nikIbu: "3201011501900002",
  statusWali: "SAMA_DENGAN_AYAH",
  namaWali: "",
  kewarganegaraan: "WNI",
  kitas: "",
  asalNegara: "",
}

const mockJenjang = { id: "jenjang-1", nama: "Madrasah Ibtidaiyyah" }

// Data biaya PPDB yang dikembalikan getter cache (jenjang aktif + pengaturan
// rekening). Nilai sesuai default yayasan: MI 75rb + gedung 600rb + sarpras 250rb.
const mockBiayaJenjangRows = [
  {
    id: "jenjang-1",
    nama: "Madrasah Ibtidaiyyah",
    biayaPendaftaranPPDB: "75000",
    biayaUangGedung: "600000",
    biayaSarpras: "250000",
  },
]
const mockPengaturan = {
  bankNama: "BRI",
  bankNoRekening: "321301015889536",
  bankAtasNama: "Sadiman",
  kontakWa: "6285702854133",
  namaKontakWa: "Ust. Abu Wafidah",
}
const mockPendaftaranCreated = {
  id: "pend-1",
  nomorPendaftaran: "REG-2026-00001",
}

// ========================================================
// Setup
// ========================================================

beforeEach(() => {
  vi.clearAllMocks()
  mockAfterTasks.length = 0
  mockSendPendaftaranBerhasilEmail.mockResolvedValue({ success: true })

  // Default: rate limit lolos
  mockRateLimitAsync.mockResolvedValue({ success: true })
  mockGetClientIp.mockResolvedValue("127.0.0.1")

  // Default: jenjang ditemukan
  mockJenjangFindUnique.mockResolvedValue(mockJenjang)

  // Default: kelas valid dengan kapasitas tersedia & no capacity check
  mockKelasFindFirst.mockResolvedValue({
    id: "kelas-1",
    nama: "Kelas 1",
    kapasitas: 30,
    _count: { siswa: 5 },
  })

  // Default: generate nomor pendaftaran
  mockGenerateNomorPendaftaran.mockResolvedValue("REG-2026-00001")

  // Default: tidak ada pendaftaran duplikat aktif
  mockPendaftaranFindFirst.mockResolvedValue(null)

  // Default: tidak ada siswa yang memakai NISN
  mockSiswaFindUnique.mockResolvedValue(null)

  // Default: cache biaya PPDB berisi jenjang mock + pengaturan rekening
  mockJenjangFindMany.mockResolvedValue(mockBiayaJenjangRows)
  mockPengaturanFindUnique.mockResolvedValue(mockPengaturan)

  // Default: create berhasil
  mockPendaftaranCreate.mockResolvedValue(mockPendaftaranCreated)

  // Default: tidak ada draft sama sekali (submit tanpa draftToken).
  mockDraftFindUnique.mockResolvedValue(null)
  mockDraftUpdateMany.mockResolvedValue({ count: 1 })
  mockTxState.pendaftaranRows = []

  // Bentuk callback: instantiate tx, jalankan callback, lalu commit. Kalau
  // callback melempar, baris yang dibuat transaksi itu dibuang — meniru
  // ROLLBACK Prisma (bukan sekadar "tidak jadi").
  //
  // Each transaksi punya buffer sendiri supaya dua request paralel tidak saling
  // menghapus row: di database, request kedua memang tidak pernah melihat
  // row yang belum di-commit request pertama.
  mockTransaction.mockImplementation(async (arg: unknown) => {
    if (Array.isArray(arg)) {
      await Promise.all(arg)
      return undefined
    }
    if (typeof arg !== "function") return undefined

    const buffer: unknown[] = []
    const txCreate = (args: unknown) => {
      const row = mockPendaftaranCreate(args) as Promise<unknown>
      row.then((created) => buffer.push(created)).catch(() => {})
      return row
    }

    const out = await (arg as (tx: unknown) => Promise<unknown>)({
      pendaftaran: { create: txCreate },
      pendaftaranDraft: {
        findUnique: mockDraftFindUnique,
        updateMany: mockDraftUpdateMany,
      },
    })

    // COMMIT: baris hasil create transaksi ini baru ikut "tersimpan" sekarang.
    mockTxState.pendaftaranRows.push(...buffer)
    return out
  })
})

// ========================================================
// 1. Kasus Sukses
// ========================================================

describe("createPendaftaran — Kasus Sukses", () => {
  it("harus berhasil membuat pendaftaran dengan data dasar saja (field EMIS kosong)", async () => {
    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(result.data?.nomorPendaftaran).toBe("REG-2026-00001")
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()

    // Token dihasilkan server (nanoid 32, kredensial rahasia) dan dikembalikan
    // apa adanya ke klien satu kali ini.
    expect(result.data?.tokenAkses).toMatch(/^[A-Za-z0-9_-]{32}$/)

    // Yang masuk ke database HANYA hash-nya — token plaintext tidak boleh
    // pernah menyentuh kolom mana pun.
    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data).not.toHaveProperty("tokenAkses")
    expect(createCall.data.tokenAksesHash).toBe(
      hashTokenAkses(result.data!.tokenAkses)
    )
  })

  it("menyimpan hash token dan tidak pernah menyimpan plaintext-nya", async () => {
    const result = await createPendaftaran(makeFormData(baseData))
    const createCall = mockPendaftaranCreate.mock.calls[0][0]

    expect(createCall.data.tokenAksesHash).toBe(
      hashTokenAkses(result.data!.tokenAkses)
    )
    expect(createCall.data.tokenAksesHash).not.toBe(result.data!.tokenAkses)
    // Nolnya nilai asli tidak boleh muncul di payload create mana pun
    expect(JSON.stringify(createCall.data)).not.toContain(
      result.data!.tokenAkses
    )
  })

  it("menjadwalkan email konfirmasi, dan tidak memblokir pendaftaran bila gagal", async () => {
    const result = await createPendaftaran(makeFormData(baseData))
    expect(result.success).toBe(true)

    // Email belum dikirim saat response — dijadwalkan lewat after().
    expect(mockSendPendaftaranBerhasilEmail).not.toHaveBeenCalled()
    expect(mockAfterTasks).toHaveLength(1)

    await flushAfterTasks()

    expect(mockSendPendaftaranBerhasilEmail).toHaveBeenCalledOnce()
    const payload = mockSendPendaftaranBerhasilEmail.mock.calls[0][0] as Record<string, unknown>
    expect(payload.emailOrangTua).toBe(baseData.emailOrangTua)
    expect(payload.namaSiswa).toBe(baseData.namaLengkap)
    expect(payload.nomorPendaftaran).toBe("REG-2026-00001")
    // Token akses adalah rahasia pemilik pendaftaran — TIDAK boleh ikut email.
    // Token di-generate acak tiap panggilan, jadi yang dicek adalah nilai yang
    // benar-benar dikembalikan ke klien pada pemanggilan ini.
    expect(JSON.stringify(payload)).not.toContain(result.data!.tokenAkses)
    expect(payload).not.toHaveProperty("tokenAkses")
  })

  it("tetap sukses meski email gagal terkirim", async () => {
    mockSendPendaftaranBerhasilEmail.mockResolvedValue({
      success: false,
      error: "Resend down",
    })

    const result = await createPendaftaran(makeFormData(baseData))
    await expect(flushAfterTasks()).resolves.not.toThrow()

    expect(result.success).toBe(true)
    expect(result.data?.nomorPendaftaran).toBe("REG-2026-00001")
  })

  it("harus berhasil menyimpan SEMUA field EMIS ke database", async () => {
    const formData = makeFormData({ ...baseData, ...baseEmisFields })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)

    // Verify prisma.create dipanggil dengan data lengkap
    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    const createdData = createCall.data

    // Field dasar
    expect(createdData.namaLengkap).toBe("Ahmad Fauzi")
    expect(createdData.tempatLahir).toBe("Jakarta")
    expect(createdData.jenisKelamin).toBe("LAKI_LAKI")
    expect(createdData.namaOrangTua).toBe("Budi Santoso")
    // Nomor disimpan dalam bentuk kanonik 62… agar pencocokan duplikat
    // konsisten antara "0812…" dan "62812…".
    expect(createdData.noHpOrangTua).toBe("6281234567890")
    expect(createdData.emailOrangTua).toBe("budi@example.com")
    expect(createdData.jenjangTujuanId).toBe("jenjang-1")

    // Field EMIS
    expect(createdData.agama).toBe("Islam")
    expect(createdData.noHpSiswa).toBe("081298765432")
    expect(createdData.namaAyahKandung).toBe("Budi Santoso")
    expect(createdData.statusAyahKandung).toBe("MASIH_HIDUP")
    expect(createdData.nikAyah).toBe("3201011501900001")
    expect(createdData.namaIbuKandung).toBe("Siti Rahmawati")
    expect(createdData.statusIbuKandung).toBe("MASIH_HIDUP")
    expect(createdData.nikIbu).toBe("3201011501900002")
    expect(createdData.statusWali).toBe("SAMA_DENGAN_AYAH")
    expect(createdData.kewarganegaraan).toBe("WNI")

    // Status default
    expect(createdData.status).toBe("MENUNGGU_PEMBAYARAN")
  })

  it("harus berhasil dengan WNA + KITAS + asal negara", async () => {
    const formData = makeFormData({
      ...baseData,
      agama: "Islam",
      kewarganegaraan: "WNA",
      kitas: "KITAS-2024-001",
      asalNegara: "Malaysia",
      // NIK ayah/ibu tidak wajib untuk WNA
      namaAyahKandung: "Mohammed Al-Farisi",
      statusAyahKandung: "MASIH_HIDUP",
      // nikAyah kosong — OK untuk WNA
      namaIbuKandung: "Fatimah Al-Farisi",
      statusIbuKandung: "MASIH_HIDUP",
      // nikIbu kosong — OK untuk WNA
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)

    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.kewarganegaraan).toBe("WNA")
    expect(createCall.data.kitas).toBe("KITAS-2024-001")
    expect(createCall.data.asalNegara).toBe("Malaysia")
    expect(createCall.data.nikAyah).toBeNull()
    expect(createCall.data.nikIbu).toBeNull()
  })

  it("harus berhasil dengan status wali = LAINNYA + nama wali", async () => {
    const formData = makeFormData({
      ...baseData,
      statusWali: "LAINNYA",
      namaWali: "Paman Ahmad",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)

    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.statusWali).toBe("LAINNYA")
    expect(createCall.data.namaWali).toBe("Paman Ahmad")
  })

  it("harus set kewarganegaraan default WNI jika tidak dikirim", async () => {
    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)

    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.kewarganegaraan).toBe("WNI")
  })

  it("harus set field EMIS opsional ke null jika tidak dikirim", async () => {
    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)

    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.agama).toBeNull()
    expect(createCall.data.noHpSiswa).toBeNull()
    expect(createCall.data.namaAyahKandung).toBeNull()
    expect(createCall.data.statusAyahKandung).toBeNull()
    expect(createCall.data.nikAyah).toBeNull()
    expect(createCall.data.namaIbuKandung).toBeNull()
    expect(createCall.data.statusIbuKandung).toBeNull()
    expect(createCall.data.nikIbu).toBeNull()
    expect(createCall.data.statusWali).toBeNull()
    expect(createCall.data.namaWali).toBeNull()
    expect(createCall.data.kitas).toBeNull()
    expect(createCall.data.asalNegara).toBeNull()
  })

  it("harus memanggil generateNomorPendaftaran dan menyimpannya", async () => {
    mockGenerateNomorPendaftaran.mockResolvedValue("REG-2026-00099")

    const formData = makeFormData(baseData)
    await createPendaftaran(formData)

    expect(mockGenerateNomorPendaftaran).toHaveBeenCalledOnce()

    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.nomorPendaftaran).toBe("REG-2026-00099")
  })

  it("harus menyimpan snapshot biaya sesuai jenjang + rekening aktif", async () => {
    const formData = makeFormData(baseData)
    await createPendaftaran(formData)

    const createdData = mockPendaftaranCreate.mock.calls[0][0].data

    // Biaya MI: pendaftaran 75rb + uang gedung 600rb + sarpras 250rb.
    expect(createdData.biayaPendaftaran).toBe(75000)
    expect(createdData.biayaUangGedung).toBe(600000)
    expect(createdData.biayaSarpras).toBe(250000)

    // Snapshot rekening & kontak WA yang berlaku saat pendaftaran dibuat.
    expect(createdData.bankNama).toBe("BRI")
    expect(createdData.bankNoRekening).toBe("321301015889536")
    expect(createdData.bankAtasNama).toBe("Sadiman")
    expect(createdData.kontakWa).toBe("6285702854133")
  })

  it("harus memakai biaya jenjang yang berbeda untuk jenjang non-MI", async () => {
    // Skenario: jenjang tujuan Madrasah Aliyah (100rb + gedung 1jt + sarpras 250rb)
    mockJenjangFindUnique.mockResolvedValue({ id: "jenjang-2", nama: "Madrasah Aliyah" })
    mockJenjangFindMany.mockResolvedValue([
      {
        id: "jenjang-2",
        nama: "Madrasah Aliyah",
        biayaPendaftaranPPDB: "100000",
        biayaUangGedung: "1000000",
        biayaSarpras: "250000",
      },
    ])

    const formData = makeFormData({ ...baseData, jenjangTujuanId: "jenjang-2" })
    await createPendaftaran(formData)

    const createdData = mockPendaftaranCreate.mock.calls[0][0].data
    expect(createdData.biayaPendaftaran).toBe(100000)
    expect(createdData.biayaUangGedung).toBe(1000000)
    expect(createdData.biayaSarpras).toBe(250000)
  })

  it("harus fallback ke default berdasar nama jenjang bila biaya belum diatur", async () => {
    // Cache kosong (jenjang belum dikonfigurasi) → fallback default MI.
    mockJenjangFindMany.mockResolvedValue([])

    const formData = makeFormData(baseData) // jenjang: Madrasah Ibtidaiyyah
    await createPendaftaran(formData)

    const createdData = mockPendaftaranCreate.mock.calls[0][0].data
    expect(createdData.biayaPendaftaran).toBe(75000)
    expect(createdData.biayaUangGedung).toBe(600000)
    expect(createdData.biayaSarpras).toBe(250000)
  })
})

// ========================================================
// 2. Validasi Gagal (Zod)
// ========================================================

describe("createPendaftaran — Validasi Gagal", () => {
  it("menerima pendaftaran TANPA email (cukup No. HP/WhatsApp)", async () => {
    const formData = makeFormData({ ...baseData, emailOrangTua: "" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
    expect(mockPendaftaranCreate.mock.calls[0][0].data.emailOrangTua).toBeNull()
    expect(mockPendaftaranCreate.mock.calls[0][0].data.noHpOrangTua).toBe(
      "6281234567890"
    )
  })

  it("menerima pendaftaran TANPA No. HP (cukup email)", async () => {
    const formData = makeFormData({ ...baseData, noHpOrangTua: "" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
    expect(mockPendaftaranCreate.mock.calls[0][0].data.noHpOrangTua).toBeNull()
    expect(mockPendaftaranCreate.mock.calls[0][0].data.emailOrangTua).toBe(
      "budi@example.com"
    )
  })

  it("menolak jika No. HP dan email SAMA-SAMA kosong", async () => {
    const formData = makeFormData({
      ...baseData,
      noHpOrangTua: "",
      emailOrangTua: "",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.noHpOrangTua).toBeDefined()
    expect(result.errors?.emailOrangTua).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("menolak No. HP berformat tidak valid meski email terisi", async () => {
    const formData = makeFormData({ ...baseData, noHpOrangTua: "12345" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.noHpOrangTua).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus gagal jika field wajib tidak diisi", async () => {
    const formData = makeFormData({
      // Semua field wajib dikosongkan
      namaLengkap: "",
      tempatLahir: "",
      tanggalLahir: "",
      jenisKelamin: "",
      alamatSiswa: "",
      namaOrangTua: "",
      noHpOrangTua: "",
      emailOrangTua: "",
      jenjangTujuanId: "",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toBe("Data pendaftaran tidak valid")
    expect(result.errors).toBeDefined()
    // Pastikan TIDAK ada prisma.create (fail-fast)
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK NIK ayah jika statusAyahKandung = MASIH_HIDUP & WNI tapi NIK kosong", async () => {
    const formData = makeFormData({
      ...baseData,
      statusAyahKandung: "MASIH_HIDUP",
      kewarganegaraan: "WNI",
      // nikAyah tidak dikirim
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.nikAyah).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK NIK ayah jika bukan 16 digit", async () => {
    const formData = makeFormData({
      ...baseData,
      statusAyahKandung: "MASIH_HIDUP",
      kewarganegaraan: "WNI",
      nikAyah: "12345",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.nikAyah).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK nama wali jika statusWali = LAINNYA tapi nama kosong", async () => {
    const formData = makeFormData({
      ...baseData,
      statusWali: "LAINNYA",
      // namaWali tidak dikirim
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.namaWali).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK KITAS jika kewarganegaraan = WNA tapi KITAS kosong", async () => {
    const formData = makeFormData({
      ...baseData,
      kewarganegaraan: "WNA",
      // kitas tidak dikirim
      asalNegara: "Malaysia",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.kitas).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK asalNegara jika kewarganegaraan = WNA tapi kosong", async () => {
    const formData = makeFormData({
      ...baseData,
      kewarganegaraan: "WNA",
      kitas: "KITAS123",
      // asalNegara tidak dikirim
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.asalNegara).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus MENOLAK asalNegara jika mengandung angka", async () => {
    const formData = makeFormData({
      ...baseData,
      kewarganegaraan: "WNA",
      kitas: "KITAS123",
      asalNegara: "Singapura123",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.asalNegara).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus lolos tanpa kelasTujuanId (kelas opsional — ditentukan panitia saat verifikasi)", async () => {
    const withoutKelas: Record<string, string> = {}
    for (const [k, v] of Object.entries(baseData)) {
      if (k !== "kelasTujuanId") withoutKelas[k] = v
    }
    const formData = makeFormData(withoutKelas)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    const createCall = mockPendaftaranCreate.mock.calls[0][0]
    expect(createCall.data.kelasTujuanId).toBeUndefined()
  })

  it("harus MENOLAK agama jika opsi tidak valid", async () => {
    const formData = makeFormData({
      ...baseData,
      agama: "Yahudi",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.errors?.agama).toBeDefined()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus lolos jika NIK ayah tidak wajib untuk WNA meski status = MASIH_HIDUP", async () => {
    const formData = makeFormData({
      ...baseData,
      statusAyahKandung: "MASIH_HIDUP",
      kewarganegaraan: "WNA",
      // nikAyah kosong — OK untuk WNA
      kitas: "KITAS123",
      asalNegara: "Malaysia",
    })
    const result = await createPendaftaran(formData)

    // Harus lolos validasi (NIK tidak wajib untuk WNA)
    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
  })
})

// ========================================================
// 3. Validasi Data Referensi
// ========================================================

describe("createPendaftaran — Validasi Data Referensi", () => {
  it("harus gagal jika jenjang tujuan tidak ditemukan", async () => {
    mockJenjangFindUnique.mockResolvedValue(null)

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toBe("Jenjang tujuan tidak ditemukan")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus gagal jika kelas tujuan tidak valid untuk jenjang", async () => {
    mockKelasFindFirst.mockResolvedValue(null)

    const formData = makeFormData({
      ...baseData,
      kelasTujuanId: "kelas-invalid",
    })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toBe(
      "Kelas tujuan tidak valid untuk jenjang yang dipilih"
    )
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus gagal jika kelas tujuan sudah penuh", async () => {
    mockKelasFindFirst.mockResolvedValue({
      id: "kelas-1",
      nama: "Kelas 1",
      kapasitas: 30,
      _count: { siswa: 30 },
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("sudah penuh")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus lolos jika kelas tujuan tersedia kuota", async () => {
    mockKelasFindFirst.mockResolvedValue({
      id: "kelas-1",
      nama: "Kelas 1",
      kapasitas: 30,
      _count: { siswa: 28 },
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
  })
})

// ========================================================
// 3b. Duplikat Pendaftaran Aktif
// ========================================================

describe("createPendaftaran — Duplikat Aktif", () => {
  it("harus menolak jika sudah ada pendaftaran MENUNGGU_PEMBAYARAN untuk email+jenjang yang sama", async () => {
    mockPendaftaranFindFirst.mockResolvedValue({
      nomorPendaftaran: "REG-2026-00001",
      status: "MENUNGGU_PEMBAYARAN",
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("Sudah ada pendaftaran aktif")
    expect(result.message).toContain("menunggu pembayaran")
    // Oracle: nomor pendaftaran milik pendaftaran LAIN tidak boleh bocor.
    expect(result.message).not.toContain("REG-2026-00001")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus menolak jika sudah ada pendaftaran MENUNGGU_VERIFIKASI untuk email+jenjang yang sama", async () => {
    mockPendaftaranFindFirst.mockResolvedValue({
      nomorPendaftaran: "REG-2026-00002",
      status: "MENUNGGU_VERIFIKASI",
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("sedang diverifikasi")
    expect(result.message).not.toContain("REG-2026-00002")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus mengikuti pencocokan email case-insensitive", async () => {
    mockPendaftaranFindFirst.mockResolvedValue(null)

    const formData = makeFormData({ ...baseData, emailOrangTua: "BUDI@example.com" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    const findFirstCall = mockPendaftaranFindFirst.mock.calls[0][0]
    expect(findFirstCall.where.OR).toEqual([
      { emailOrangTua: { equals: "budi@example.com", mode: "insensitive" } },
      { noHpOrangTua: "6281234567890" },
    ])
  })

  it("mencocokkan duplikat lewat nomor HP saat pendaftaran tanpa email", async () => {
    mockPendaftaranFindFirst.mockResolvedValue(null)

    const formData = makeFormData({ ...baseData, emailOrangTua: "" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    const findFirstCall = mockPendaftaranFindFirst.mock.calls[0][0]
    expect(findFirstCall.where.OR).toEqual([
      { noHpOrangTua: "6281234567890" },
    ])
  })
})

// ========================================================
// 3cb. Duplikat NISN
// ========================================================

describe("createPendaftaran — Duplikat NISN", () => {
  it("harus menolak jika NISN sudah dipakai siswa yang sudah diterima", async () => {
    mockSiswaFindUnique.mockResolvedValue({
      id: "siswa-1",
      user: { nama: "Ahmad Fauzi" },
    })

    const formData = makeFormData({ ...baseData, nisn: "0081234567" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("NISN")
    // Nama santri pemilik NISN tidak boleh bocor ke pendaftar lain.
    expect(result.message).not.toContain("Ahmad Fauzi")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus menolak jika NISN sudah dipakai pendaftaran aktif lain (MENUNGGU_VERIFIKASI)", async () => {
    // Email-dup check → null; NISN pendaftaran check → ada pendaftaran aktif lain
    mockPendaftaranFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "pend-lain",
        nomorPendaftaran: "REG-2026-00009",
        status: "MENUNGGU_VERIFIKASI",
        namaLengkap: "Siswa Lain",
      })

    const formData = makeFormData({ ...baseData, nisn: "0081234567" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("NISN")
    expect(result.message).toContain("diverifikasi admin")
    // Oracle: nomor & nama pendaftaran LAIN tidak boleh bocor.
    expect(result.message).not.toContain("REG-2026-00009")
    expect(result.message).not.toContain("Siswa Lain")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus menolak jika NISN sudah dipakai pendaftaran aktif lain (MENUNGGU_PEMBAYARAN)", async () => {
    mockPendaftaranFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "pend-lain",
        nomorPendaftaran: "REG-2026-00010",
        status: "MENUNGGU_PEMBAYARAN",
        namaLengkap: "Siswa Lain",
      })

    const formData = makeFormData({ ...baseData, nisn: "0081234567" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("NISN")
    expect(result.message).toContain("menunggu pembayaran")
    expect(result.message).not.toContain("REG-2026-00010")
    expect(result.message).not.toContain("Siswa Lain")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus menerima jika NISN belum dipakai siapa pun", async () => {
    mockSiswaFindUnique.mockResolvedValue(null)
    mockPendaftaranFindFirst.mockResolvedValue(null)

    const formData = makeFormData({ ...baseData, nisn: "0081234567" })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
  })
})

// ========================================================
// 3c. Gender: Kelas Khusus Hanya Menerima Gender yang Cocok
// ========================================================

describe("createPendaftaran — Gender Match Kelas", () => {
  it("harus menolak calon laki-laki yang memilih kelas khusus Akhwat", async () => {
    mockKelasFindFirst.mockResolvedValue({
      id: "kelas-akhwat",
      nama: "Kelas 3",
      kapasitas: 30,
      jenisKelamin: "PEREMPUAN",
      _count: { siswa: 15 },
    })

    const formData = makeFormData(baseData) // baseData = LAKI_LAKI
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("kelas khusus Akhwat")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("harus menerima calon laki-laki di kelas khusus Ikhwan", async () => {
    mockKelasFindFirst.mockResolvedValue({
      id: "kelas-ikhwan",
      nama: "Kelas 1",
      kapasitas: 30,
      jenisKelamin: "LAKI_LAKI",
      _count: { siswa: 15 },
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
  })

  it("harus menerima calon laki-laki di kelas campuran", async () => {
    mockKelasFindFirst.mockResolvedValue({
      id: "kelas-campuran",
      nama: "Kelas 2",
      kapasitas: 30,
      jenisKelamin: null,
      _count: { siswa: 15 },
    })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(mockPendaftaranCreate).toHaveBeenCalledOnce()
  })
})

// ========================================================
// 4. Rate Limiting
// ========================================================

describe("createPendaftaran — Rate Limiting", () => {
  it("harus menolak jika rate limit terlampaui", async () => {
    mockRateLimitAsync.mockResolvedValue({ success: false })

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("Terlalu banyak")
    // Pastikan tidak ada query database sama sekali
    expect(mockJenjangFindUnique).not.toHaveBeenCalled()
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("menegakkan batas per email penerima, bukan hanya per IP", async () => {
    // Rate limit IP lolos, tapi bucket per-email yang menolak.
    mockRateLimitAsync.mockImplementation(async (identifier: string) => {
      const gagal = identifier.startsWith("create-pendaftaran-email:")
      return { success: !gagal, remaining: 0, resetAt: 0 }
    })

    const result = await createPendaftaran(makeFormData(baseData))

    expect(result.success).toBe(false)
    expect(result.message).toContain("maksimal 10")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
  })

  it("memakai email penerima lowercase sebagai kunci bucket per-email", async () => {
    await createPendaftaran(makeFormData({ ...baseData, emailOrangTua: "ORTU@Example.COM" }))

    const identifier = mockRateLimitAsync.mock.calls.find(
      (c) => (c[0] as string).startsWith("create-pendaftaran-email:")
    )?.[0]
    expect(identifier).toBe("create-pendaftaran-email:ortu@example.com")
  })

  it("memakai nomor HP kanonik sebagai kunci bucket saat email kosong", async () => {
    await createPendaftaran(makeFormData({ ...baseData, emailOrangTua: "" }))

    const identifier = mockRateLimitAsync.mock.calls.find(
      (c) => (c[0] as string).startsWith("create-pendaftaran-hp:")
    )?.[0]
    expect(identifier).toBe("create-pendaftaran-hp:6281234567890")
  })
})

// ========================================================
// 4b. Log Penolakan Terstruktur
// ========================================================

describe("createPendaftaran — Log Penolakan", () => {
  const KODE = "AB12CD"
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  function fd(extra: Record<string, string> = {}) {
    return makeFormData({ ...baseData, kodeReferensi: KODE, ...extra })
  }

  /** Log penolakan TERAKHIR — satu `it` bisa menjalankan beberapa skenario. */
  function logPenolakan(): Record<string, unknown> {
    const calls = warnSpy.mock.calls.filter(
      (c: unknown[]) => c[0] === "createPendaftaran ditolak"
    )
    expect(calls.length, "log penolakan tidak ditemukan").toBeGreaterThan(0)
    return calls[calls.length - 1][1] as Record<string, unknown>
  }

  it("mencatat alasan rate_limit_ip beserta hash IP 8 karakter dan kode referensi", async () => {
    mockRateLimitAsync.mockResolvedValue({ success: false, remaining: 0, resetAt: 0 })

    const result = await createPendaftaran(fd())
    expect(result.success).toBe(false)

    const detail = logPenolakan()
    expect(detail.alasan).toBe("rate_limit_ip")
    expect(detail.jenjangId).toBe("jenjang-1")
    expect(detail.kelasId).toBe("kelas-1")
    expect(detail.kodeReferensi).toBe(KODE)
    expect(detail.ipHash).toBe(
      createHash("sha256").update("127.0.0.1").digest("hex").slice(0, 8)
    )
    expect(String(detail.ipHash)).toHaveLength(8)
  })

  it("tidak pernah mencatat IP mentah, nama, HP, atau email", async () => {
    mockRateLimitAsync.mockResolvedValue({ success: false, remaining: 0, resetAt: 0 })

    await createPendaftaran(fd())

    const teks = JSON.stringify(logPenolakan())
    expect(teks).not.toContain("127.0.0.1")
    expect(teks).not.toContain(baseData.namaLengkap)
    expect(teks).not.toContain(baseData.namaOrangTua)
    expect(teks).not.toContain(baseData.noHpOrangTua)
    expect(teks).not.toContain(baseData.emailOrangTua)
  })

  it("mencatat setiap jalur penolakan dengan kode alasannya masing-masing", async () => {
    // jenjang tidak ditemukan
    mockJenjangFindUnique.mockResolvedValue(null)
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("jenjang_tidak_ditemukan")

    // kelas tidak valid
    mockJenjangFindUnique.mockResolvedValue(mockJenjang)
    mockKelasFindFirst.mockResolvedValueOnce(null)
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("kelas_tidak_valid")

    // gender tidak cocok
    mockKelasFindFirst.mockResolvedValueOnce({
      id: "kelas-akhwat",
      nama: "Kelas 3",
      kapasitas: 30,
      jenisKelamin: "PEREMPUAN",
      _count: { siswa: 1 },
    })
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("gender_tidak_cocok")

    // kelas penuh
    mockKelasFindFirst.mockResolvedValueOnce({
      id: "kelas-1",
      nama: "Kelas 1",
      kapasitas: 30,
      _count: { siswa: 30 },
    })
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("kelas_penuh")
  })

  it("mencatat rate_limit_kontak, duplikat_aktif, dan NISN duplikat", async () => {
    // rate limit per kontak
    mockRateLimitAsync.mockImplementation(async (identifier: string) => ({
      success: !identifier.startsWith("create-pendaftaran-email:"),
    }))
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("rate_limit_kontak")

    // duplikat aktif
    mockRateLimitAsync.mockResolvedValue({ success: true })
    mockPendaftaranFindFirst.mockResolvedValueOnce({
      nomorPendaftaran: "REG-2026-00001",
      status: "MENUNGGU_PEMBAYARAN",
    })
    expect((await createPendaftaran(fd())).success).toBe(false)
    expect(logPenolakan().alasan).toBe("duplikat_aktif")

    // NISN sudah dipakai siswa terdaftar
    mockSiswaFindUnique.mockResolvedValue({ id: "siswa-1", user: { nama: "X" } })
    expect((await createPendaftaran(fd({ nisn: "0081234567" }))).success).toBe(false)
    expect(logPenolakan().alasan).toBe("nisn_sudah_terdaftar")

    // NISN duplikat pendaftaran aktif lain
    mockSiswaFindUnique.mockResolvedValue(null)
    mockPendaftaranFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "pend-lain", status: "MENUNGGU_VERIFIKASI" })
    expect((await createPendaftaran(fd({ nisn: "0081234567" }))).success).toBe(false)
    expect(logPenolakan().alasan).toBe("nisn_duplikat_pendaftaran")
  })

  it("mencatat dokumen_tidak_valid untuk path dokumen di luar alur pendaftaran", async () => {
    const result = await createPendaftaran(
      fd({ dokKartuKeluarga: "https://contoh.test/kk.jpg" })
    )

    expect(result.success).toBe(false)
    expect(logPenolakan().alasan).toBe("dokumen_tidak_valid")
  })

  it("tidak mencatat log penolakan saat pendaftaran berhasil", async () => {
    const result = await createPendaftaran(fd())

    expect(result.success).toBe(true)
    const ada = warnSpy.mock.calls.some(
      (c: unknown[]) => c[0] === "createPendaftaran ditolak"
    )
    expect(ada).toBe(false)
  })

  it("mengabaikan kode referensi yang bentuknya tidak masuk akal", async () => {
    mockRateLimitAsync.mockResolvedValue({ success: false, remaining: 0, resetAt: 0 })

    await createPendaftaran(makeFormData({ ...baseData, kodeReferensi: "<script>" }))

    expect(logPenolakan().kodeReferensi).toBeNull()
  })
})

// ========================================================
// 5. Database Error
// ========================================================

describe("createPendaftaran — Database Error", () => {
  it("harus mengembalikan error jika prisma.create gagal", async () => {
    mockPendaftaranCreate.mockRejectedValue(
      new Error("Database connection error")
    )

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    expect(result.message).toContain("Gagal memproses")
  })
})

// ========================================================
// 6. Retry Logic (nomor pendaftaran duplicate)
// ========================================================

describe("createPendaftaran — Retry Logic", () => {
  it("harus retry jika nomor pendaftaran bentrok (P2002) dan berhasil di attempt berikutnya", async () => {
    // Attempt 1: P2002 (duplicate key) — harus instance PrismaClientKnownRequestError
    const duplicateError = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed",
      { code: "P2002", clientVersion: "0.0.0", meta: { target: ["nomor_pendaftaran"] } }
    )
    // Attempt 2: berhasil
    mockPendaftaranCreate
      .mockRejectedValueOnce(duplicateError)
      .mockResolvedValueOnce({ ...mockPendaftaranCreated, nomorPendaftaran: "REG-2026-00002" })

    mockGenerateNomorPendaftaran
      .mockResolvedValueOnce("REG-2026-00001")
      .mockResolvedValueOnce("REG-2026-00002")

    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(result.data?.nomorPendaftaran).toBe("REG-2026-00002")
    expect(mockPendaftaranCreate).toHaveBeenCalledTimes(2)
    expect(mockGenerateNomorPendaftaran).toHaveBeenCalledTimes(2)
  })
})

// ========================================================
// 6. Atomisitas & idempotensi submit (registrasi + finalisasi draft)
// ========================================================

describe("createPendaftaran — draft & transaksi atomik", () => {
  const DRAFT_TOKEN = "draft-token-panjang-sekali-1234567890"

  it("membaca dan memfinalisasi draft lewat klien transaksi yang sama", async () => {
    mockDraftFindUnique.mockResolvedValue({
      finalizedAt: null,
      nomorPendaftaran: null,
    })
    mockDraftUpdateMany.mockResolvedValue({ count: 1 })

    const formData = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const result = await createPendaftaran(formData)

    expect(result.success, result.message).toBe(true)

    // Pembacaan draft HARUS lewat tx: kalau lewat prisma di luar transaksi,
    // dua request paralel bisa sama-sama melihat "belum final".
    expect(mockDraftFindUnique).toHaveBeenCalledTimes(1)
    const whereHash = mockDraftFindUnique.mock.calls[0][0].where.resumeTokenHash
    expect(whereHash).toBe(hashTokenAkses(DRAFT_TOKEN))

    // Finalisasi bersyarat: hanya draft yang belum finalized.
    expect(mockDraftUpdateMany).toHaveBeenCalledTimes(1)
    expect(mockDraftUpdateMany.mock.calls[0][0].where).toEqual({
      resumeTokenHash: whereHash,
      finalizedAt: null,
    })
    expect(mockDraftUpdateMany.mock.calls[0][0].data.nomorPendaftaran).toBe(
      "REG-2026-00001"
    )
  })

  it("submit ulang setelah draft ter-finalisasi mengembalikan nomor lama tanpa token baru", async () => {
    mockDraftFindUnique.mockResolvedValue({
      finalizedAt: new Date(),
      nomorPendaftaran: "REG-2026-00001",
    })

    const formData = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(true)
    expect(result.message).toContain("sudah dibuat sebelumnya")
    expect(result.data?.nomorPendaftaran).toBe("REG-2026-00001")
    // Token hanya ada di percobaan pertama; retry tidak boleh memunculkan
    // token baru (yang berarti akses pemilik lama tidak akan pernah cocok).
    expect(result.data?.tokenAkses).toBe("")
    expect(mockPendaftaranCreate).not.toHaveBeenCalled()
    expect(mockDraftUpdateMany).not.toHaveBeenCalled()
  })

  it("ROLLBACK: draft yang sudah difinalisasi request lain membatalkan pembuatan pendaftaran", async () => {
    // drafts.findUnique (di dalam transaksi) belum final...
    mockDraftFindUnique.mockResolvedValueOnce({
      finalizedAt: null,
      nomorPendaftaran: null,
    })
    // ...tapi updateMany dapat 0 row karena request paralel finalize duluan.
    mockDraftUpdateMany.mockResolvedValue({ count: 0 })

    // Pembacaan di luar transaksi (untukDx-after-rollback) sekarang sudah
    // melihat hasil finalisasi request lain.
    mockDraftFindUnique.mockResolvedValue({
      finalizedAt: new Date(),
      nomorPendaftaran: "REG-2026-00001",
    })

    const formData = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const result = await createPendaftaran(formData)

    // Hasilnya: nomor yang sama, bukan nomor baru.
    expect(result.success).toBe(true)
    expect(result.data?.nomorPendaftaran).toBe("REG-2026-00001")
    expect(result.data?.tokenAkses).toBe("")

    // Yang penting: tidak ada pendaftaran kedua yang tersisa di database.
    expect(mockTxState.pendaftaranRows).toHaveLength(0)
  })

  it("submit paralel dengan draftToken sama menghasilkan satu nomor dan satu pendaftaran", async () => {
    // Simulasikan dua request yang saling berebut finalisasi draft. Yang
    // pertama finalize (count=1), yang kedua kena 0 row.
    // Dua request sama-sama membaca draft sebelum ada yang finalize: itu
    // race yang harus tertangani di dalam transaksi.
    mockDraftFindUnique
      .mockResolvedValueOnce({ finalizedAt: null, nomorPendaftaran: null })
      .mockResolvedValueOnce({ finalizedAt: null, nomorPendaftaran: null })
    // Setelah request pertama commit, pembacaan di luar transaksi (untuk
    // mencari nomor hasil finalisasi) sudah melihat draft final.
    mockDraftFindUnique.mockResolvedValue({
      finalizedAt: new Date(),
      nomorPendaftaran: "REG-2026-00001",
    })
    mockDraftUpdateMany.mockImplementation(async () => {
      if (mockDraftUpdateMany.mock.calls.length === 1) {
        return { count: 1 }
      }
      return { count: 0 }
    })

    const formData1 = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const formData2 = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const [a, b] = await Promise.all([
      createPendaftaran(formData1),
      createPendaftaran(formData2),
    ])

    expect(a.success, a.message).toBe(true)
    expect(b.success, b.message).toBe(true)
    expect(a.data?.nomorPendaftaran).toBe("REG-2026-00001")
    expect(b.data?.nomorPendaftaran).toBe("REG-2026-00001")
    // Tepat satu response yang membawa token akses: hanya request yang
    // benar-benar membuat record. Kalau keduanya membawa token, salah satu
    // token jadi tidak pernah berlaku.
    const tokenTerkirim = [a.data?.tokenAkses, b.data?.tokenAkses].filter(
      (t) => typeof t === "string" && t.length > 0
    )
    expect(tokenTerkirim).toHaveLength(1)
    expect(mockTxState.pendaftaranRows).toHaveLength(1)
  })

  it("gagal memfinalisasi draft TIDAK menyisakan pendaftaran tanpa draft", async () => {
    mockDraftFindUnique.mockResolvedValue({
      finalizedAt: null,
      nomorPendaftaran: null,
    })
    mockDraftUpdateMany.mockRejectedValue(new Error("koneksi putus di tengah"))

    const formData = makeFormData({ ...baseData, draftToken: DRAFT_TOKEN })
    const result = await createPendaftaran(formData)

    expect(result.success).toBe(false)
    // Tidak boleh ada pendaftaran yatim: user bisa submit ulang dengan draft
    // yang sama tanpa fearing-& creating nomor ganda.
    expect(mockTxState.pendaftaranRows).toHaveLength(0)
  })

  it("tanpa draftToken tetap boleh submit dan tidak menyentuh draft sama sekali", async () => {
    const formData = makeFormData(baseData)
    const result = await createPendaftaran(formData)

    expect(result.success, result.message).toBe(true)
    expect(result.data?.tokenAkses).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(mockDraftFindUnique).not.toHaveBeenCalled()
    expect(mockDraftUpdateMany).not.toHaveBeenCalled()
    expect(mockTxState.pendaftaranRows).toHaveLength(1)
  })
})
