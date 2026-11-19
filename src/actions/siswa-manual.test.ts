// src/actions/siswa-manual.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

const {
  mockPrismaTransaction,
  mockUserFindFirst,
  mockUserCreate,
  mockUserCount,
  mockOrangTuaFindUnique,
  mockSiswaFindUnique,
  mockParentStudentFindUnique,
  mockParentStudentCreate,
  mockKelasFindUnique,
  mockKelasFindMany,
  mockCreateUser,
  mockDeleteUser,
  mockListUsers,
  mockPendaftaranFindFirst,
  mockPendaftaranCount,
  mockSiswaFindMany,
  mockSiswaCount,
  mockUserFindMany,
  mockOrangTuaCreate,
  mockSiswaUpdate,
  mockOrangTuaFindFirst,
  mockSendWaKredensial,
} = vi.hoisted(() => ({
  mockPrismaTransaction: vi.fn(),
  mockUserFindFirst: vi.fn(),
  mockUserCreate: vi.fn(),
  mockUserCount: vi.fn().mockResolvedValue(0),
  mockOrangTuaFindUnique: vi.fn(),
  mockSiswaFindUnique: vi.fn(),
  mockParentStudentFindUnique: vi.fn(),
  mockParentStudentCreate: vi.fn(),
  mockKelasFindUnique: vi.fn(),
  mockKelasFindMany: vi.fn().mockResolvedValue([]),
  mockCreateUser: vi.fn(),
  mockDeleteUser: vi.fn().mockResolvedValue({ error: null }),
  mockListUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
  mockPendaftaranFindFirst: vi.fn(),
  mockPendaftaranCount: vi.fn().mockResolvedValue(0),
  mockSiswaFindMany: vi.fn(),
  mockSiswaCount: vi.fn(),
  mockUserFindMany: vi.fn(),
  mockOrangTuaCreate: vi.fn(),
  mockSiswaUpdate: vi.fn(),
  mockOrangTuaFindFirst: vi.fn(),
  mockSendWaKredensial: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock("@/lib/auth", () => ({
  requireGuruAdmin: vi.fn().mockResolvedValue({
    id: "guru-admin-1",
    email: "admin@sekolah.sch.id",
    role: "GURU",
    isAdmin: true,
  }),
}))

vi.mock("@/lib/prisma", () => ({
  default: {
    user: {
      findFirst: mockUserFindFirst,
      findMany: mockUserFindMany,
      create: mockUserCreate,
      count: mockUserCount,
    },
    orangTua: {
      findUnique: mockOrangTuaFindUnique,
      findFirst: mockOrangTuaFindFirst,
      create: mockOrangTuaCreate,
    },
    siswa: {
      findUnique: mockSiswaFindUnique,
      findMany: mockSiswaFindMany,
      count: mockSiswaCount,
      update: mockSiswaUpdate,
    },
    parentStudent: {
      findUnique: mockParentStudentFindUnique,
      create: mockParentStudentCreate,
    },
    kelas: {
      findUnique: mockKelasFindUnique,
      findMany: mockKelasFindMany,
    },
    pendaftaran: {
      findFirst: mockPendaftaranFindFirst,
      count: mockPendaftaranCount,
    },
    $transaction: mockPrismaTransaction,
  },
}))

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: () => ({
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser,
        listUsers: mockListUsers,
      },
    },
  }),
}))

vi.mock("@/lib/password", () => ({
  generateSecurePassword: vi.fn().mockReturnValue("RandomSecurePass123!"),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

vi.mock("@/lib/whatsapp", () => ({
  sendKredensialManualWhatsapp: mockSendWaKredensial,
}))

import {
  createSiswaManual,
  getDaftarSiswaManual,
  getDaftarOrangTuaUntukTautan,
  tautkanOrangTuaSiswa,
  createOrangTuaBaruDanTautkan,
  updateDataSiswaManual,
} from "@/actions/siswa-manual"
import { revalidatePath } from "next/cache"
import type {
  SiswaManualFormValues,
  UpdateDataSiswaValues,
} from "@/lib/validations/siswa-manual"

// ========================================================
// Helper: payload valid untuk siswa manual
// ========================================================

function validPayload(overrides: Partial<SiswaManualFormValues> = {}): SiswaManualFormValues {
  return {
    namaLengkap: "Ahmad Fauzi",
    emailSiswa: "",
    nisn: "0081234567",
    nis: "001",
    tempatLahir: "Jakarta",
    tanggalLahir: "2015-01-15",
    jenisKelamin: "LAKI_LAKI",
    agama: "Islam",
    alamatSiswa: "Jl. Mawar No. 10, RT 01/RW 02, Kel. Sukamaju",
    noHpSiswa: "081298765432",
    namaOrangTua: "Bapak Ahmad",
    emailOrangTua: "ortu@example.com",
    noHpOrangTua: "081234567890",
    alamatOrangTua: "Jl. Melati No. 5",
    namaAyahKandung: "Budi Santoso",
    statusAyahKandung: "MASIH_HIDUP",
    nikAyah: "3201011501900001",
    namaIbuKandung: "Siti Rahmawati",
    statusIbuKandung: "MASIH_HIDUP",
    nikIbu: "3201011501900002",
    statusWali: "SAMA_DENGAN_AYAH",
    namaWali: undefined,
    kewarganegaraan: "WNI",
    kitas: undefined,
    asalNegara: undefined,
    kelasId: "kelas-1",
    passwordManual: undefined,
    ...overrides,
  }
}

function setupTransactionMock() {
  mockPrismaTransaction.mockImplementation(
    async (fn: (tx: Record<string, unknown>) => Promise<unknown>) => {
      const tx = {
        user: {
          findFirst: mockUserFindFirst,
          create: mockUserCreate,
        },
        orangTua: {
          findUnique: mockOrangTuaFindUnique,
          create: mockOrangTuaCreate,
        },
        siswa: {
          findUnique: mockSiswaFindUnique,
        },
        parentStudent: {
          findUnique: mockParentStudentFindUnique,
          create: mockParentStudentCreate,
        },
      }
      return fn(tx)
    }
  )
}

// ========================================================
// 1. Siswa Baru — Orang Tua Baru (First Child)
// ========================================================

describe("createSiswaManual — First Child (New Parent)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("harus membuat akun siswa, orang tua, dan ParentStudent baru", async () => {
    // prisma.user.findFirst calls in order:
    // 1. check existing siswa email → null (no duplicate)
    // 2. check existing orangTua email → null (new parent)
    mockUserFindFirst
      .mockResolvedValueOnce(null) // siswa email check
      .mockResolvedValueOnce(null) // orangTua check

    // Auth ortu baru + auth siswa baru
    mockCreateUser
      .mockResolvedValueOnce({ data: { user: { id: "auth-ortu-new" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: "auth-siswa-new" } }, error: null })

    setupTransactionMock()

    // Inside tx:
    // 1. tx.user.findFirst(ortu) → null → create ortu
    // 2. tx.user.create(siswa)
    mockUserFindFirst.mockResolvedValueOnce(null) // tx: ortu not found
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-1", role: "ORANG_TUA" }) // tx: create ortu
      .mockResolvedValueOnce({ id: "user-siswa-1", role: "SISWA" }) // tx: create siswa
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-1" })
    // Call #1: cek NISN duplikat → null (tidak dipakai)
    // Call #2: cek NIS duplikat → null (tidak dipakai)
    // Call #3+: ambil siswaRecord di dalam transaction
    mockSiswaFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "siswa-1" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(validPayload())

    expect(result.success).toBe(true)
    expect(result.data?.orangTuaBaruDibuat).toBe(true)
    expect(result.data?.passwordOrangTua).toBeDefined()

    // Auth ortu dan siswa harus dibuat
    expect(mockCreateUser).toHaveBeenCalledTimes(2)

    // ParentStudent harus dibuat
    expect(mockParentStudentCreate).toHaveBeenCalledWith({
      data: {
        orangTuaId: "ortu-1",
        siswaId: "siswa-1",
        hubungan: "Orang Tua",
      },
    })
  })
})

// ========================================================
// 1b. Kontak wali: No. HP SAJA (tanpa email) — daftar manual
// ========================================================

describe("createSiswaManual — kontak wali No. HP saja", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("membuat akun wali ber-email internal, login via nomor HP, dan kirim kredensial WA", async () => {
    // Semua lookup user kosong: email internal belum dipakai, siswa & wali baru.
    mockUserFindFirst.mockResolvedValue(null)
    mockOrangTuaFindFirst.mockResolvedValue(null)

    mockCreateUser
      .mockResolvedValueOnce({ data: { user: { id: "auth-ortu-hp" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: "auth-siswa-hp" } }, error: null })

    setupTransactionMock()
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-hp", role: "ORANG_TUA" })
      .mockResolvedValueOnce({ id: "user-siswa-hp", role: "SISWA" })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-hp" })
    mockSiswaFindUnique.mockResolvedValue({ id: "siswa-hp" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(
      validPayload({
        emailOrangTua: "",
        noHpOrangTua: "0812-3456-7890",
        nisn: undefined,
        nis: undefined,
      })
    )

    expect(result.success).toBe(true)

    // Supabase Auth memakai email internal yang tidak pernah dikirimi pesan.
    const authEmailOrtu = mockCreateUser.mock.calls[0][0].email as string
    expect(authEmailOrtu).toMatch(/@sekolah\.internal$/)

    const ortuCreateData = mockUserCreate.mock.calls[0][0].data
    expect(ortuCreateData.email).toBe(authEmailOrtu)
    expect(ortuCreateData.username).toBe("6281234567890")

    // Profil wali dibuat nested saat user.create (bukan tx.orangTua.create).
    expect(ortuCreateData.orangTua.create.noHp).toBe("6281234567890")

    // Kredensial dikirim lewat WhatsApp ke nomor wali (bukan email internal).
    expect(mockSendWaKredensial).toHaveBeenCalledWith(
      expect.objectContaining({
        noHpOrangTua: "6281234567890",
        identitasLoginWali: "081234567890",
      })
    )
    expect(result.message).toContain("WhatsApp")
  })

  it("menolak pendaftaran manual bila email dan No. HP wali sama-sama kosong", async () => {
    const result = await createSiswaManual(
      validPayload({ emailOrangTua: "", noHpOrangTua: "" })
    )

    expect(result.success).toBe(false)
    expect(result.errors).toBeDefined()
    expect(mockCreateUser).not.toHaveBeenCalled()
  })

  it("menerima email DAN No. HP sekaligus (keduanya diisi)", async () => {
    mockUserFindFirst.mockResolvedValue(null)
    mockCreateUser
      .mockResolvedValueOnce({ data: { user: { id: "auth-ortu-dua" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: "auth-siswa-dua" } }, error: null })

    setupTransactionMock()
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-dua", role: "ORANG_TUA" })
      .mockResolvedValueOnce({ id: "user-siswa-dua", role: "SISWA" })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-dua" })
    mockSiswaFindUnique.mockResolvedValue({ id: "siswa-dua" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(
      validPayload({ nisn: undefined, nis: undefined })
    )

    expect(result.success).toBe(true)
    // Email asli tetap dipakai sebagai identitas akun (bukan email internal).
    expect(mockCreateUser.mock.calls[0][0].email).toBe("ortu@example.com")
    expect(
      mockUserCreate.mock.calls[0][0].data.orangTua.create.noHp
    ).toBe("6281234567890")
    expect(mockSendWaKredensial).toHaveBeenCalledWith(
      expect.objectContaining({ identitasLoginWali: "ortu@example.com" })
    )
  })
})

// ========================================================
// 2. Siswa Baru — Orang Tua Sudah Ada (Second Child)
// ========================================================

describe("createSiswaManual — Second Child (Existing Parent)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("harus reuse akun orang tua yang sudah ada dan membuat ParentStudent baru", async () => {
    // prisma.user.findFirst calls in order:
    // 1. check existing siswa email → null (no duplicate for new student)
    // 2. check existing orangTua email → found!
    mockUserFindFirst
      .mockResolvedValueOnce(null) // siswa email check → no duplicate
      .mockResolvedValueOnce({
        id: "user-ortu-existing",
        email: "ortu@example.com",
        role: "ORANG_TUA",
        authId: "existing-ortu-auth",
      }) // orangTua check → found

    // Auth siswa baru saja (ortu reuse existing)
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "auth-siswa-new" } },
      error: null,
    })

    setupTransactionMock()

    // Inside tx:
    // 1. tx.user.findFirst(ortu) → found → skip create
    // 2. tx.user.create(siswa)
    mockUserFindFirst.mockResolvedValueOnce({
      id: "user-ortu-existing",
      role: "ORANG_TUA",
    }) // tx: ortu found
    mockUserCreate.mockResolvedValueOnce({
      id: "user-siswa-new",
      role: "SISWA",
    }) // tx: create siswa
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-existing" })
    // Call #1: cek NISN duplikat → null (tidak dipakai)
    // Call #2: cek NIS duplikat → null (tidak dipakai)
    // Call #3+: ambil siswaRecord di dalam transaction
    mockSiswaFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "siswa-new" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(
      validPayload({
        namaLengkap: "Saudara Ahmad",
        nisn: "0081234568",
      })
    )

    expect(result.success).toBe(true)

    // Hanya auth siswa yang dibuat (ortu reuse)
    expect(mockCreateUser).toHaveBeenCalledTimes(1)

    // Password ortu tidak dikembalikan (sudah ada)
    expect(result.data?.passwordOrangTua).toBeUndefined()
    expect(result.data?.orangTuaBaruDibuat).toBe(false)

    // ParentStudent link dibuat
    expect(mockParentStudentCreate).toHaveBeenCalledWith({
      data: {
        orangTuaId: "ortu-existing",
        siswaId: "siswa-new",
        hubungan: "Orang Tua",
      },
    })
  })

  it("harus reuse auth ortu dari Supabase jika email sudah terdaftar di auth tapi belum di DB", async () => {
    // prisma.user.findFirst calls:
    // 1. siswa email check → null
    // 2. orangTua check → null (not in DB yet)
    mockUserFindFirst
      .mockResolvedValueOnce(null) // siswa email check
      .mockResolvedValueOnce(null) // orangTua check → not in DB

    // Tapi sudah ada di Supabase Auth
    mockCreateUser.mockResolvedValueOnce({
      data: null,
      error: { message: "User already been registered" },
    })
    mockListUsers.mockResolvedValueOnce({
      data: {
        users: [{ id: "existing-supabase-auth", email: "ortu@example.com" }],
      },
      error: null,
    })
    // Auth siswa baru
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "auth-siswa-new" } },
      error: null,
    })

    setupTransactionMock()

    // Inside tx: ortu not found in DB → create new
    mockUserFindFirst.mockResolvedValueOnce(null) // tx: ortu not found
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-new", role: "ORANG_TUA" })
      .mockResolvedValueOnce({ id: "user-siswa-new", role: "SISWA" })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-new" })
    // Call #1: cek NISN duplikat → null (tidak dipakai)
    // Call #2: cek NIS duplikat → null (tidak dipakai)
    // Call #3+: ambil siswaRecord di dalam transaction
    mockSiswaFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "siswa-new" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(validPayload())

    expect(result.success).toBe(true)

    // listUsers dipanggil untuk resolve existing auth
    expect(mockListUsers).toHaveBeenCalledTimes(1)

    // ParentStudent tetap dibuat
    expect(mockParentStudentCreate).toHaveBeenCalled()
  })
})

// ========================================================
// 3. Duplicate ParentStudent Guard
// ========================================================

describe("createSiswaManual — Duplicate ParentStudent Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("harus skip ParentStudent create jika relasi sudah ada", async () => {
    // prisma.user.findFirst calls:
    // 1. siswa email check → null
    // 2. orangTua check → found
    mockUserFindFirst
      .mockResolvedValueOnce(null) // siswa email check
      .mockResolvedValueOnce({
        id: "user-ortu-existing",
        email: "ortu@example.com",
        role: "ORANG_TUA",
        authId: "existing-ortu-auth",
      })

    // Auth siswa baru
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "auth-siswa-new" } },
      error: null,
    })

    setupTransactionMock()

    // Inside tx
    mockUserFindFirst.mockResolvedValueOnce({
      id: "user-ortu-existing",
      role: "ORANG_TUA",
    })
    mockUserCreate.mockResolvedValueOnce({
      id: "user-siswa-new",
      role: "SISWA",
    })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-existing" })
    // Call #1: cek NISN duplikat → null (tidak dipakai)
    // Call #2: cek NIS duplikat → null (tidak dipakai)
    // Call #3+: ambil siswaRecord di dalam transaction
    mockSiswaFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "siswa-new" })

    // Relasi sudah ada
    mockParentStudentFindUnique.mockResolvedValue({
      id: "ps-existing",
      orangTuaId: "ortu-existing",
      siswaId: "siswa-new",
    })

    const result = await createSiswaManual(validPayload())

    expect(result.success).toBe(true)

    // ParentStudent create TIDAK dipanggil karena relasi sudah ada
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })
})

// ========================================================
// 4. Tiga Anak — Satu Email Orang Tua
// ========================================================

describe("createSiswaManual — Three Children, Same Parent Email", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("harus bisa membuat 3 siswa berbeda dengan 1 email orang tua", async () => {
    const students = [
      { nama: "Anak Pertama", nisn: "0081000001" },
      { nama: "Anak Kedua", nisn: "0081000002" },
      { nama: "Anak Ketiga", nisn: "0081000003" },
    ]

    for (let i = 0; i < students.length; i++) {
      vi.clearAllMocks()
      mockKelasFindUnique.mockResolvedValue({ id: "kelas-1", nama: "Kelas 1", jenisKelamin: null })
      mockPendaftaranFindFirst.mockResolvedValue(null)

      // prisma.user.findFirst calls:
      // 1. siswa email check → null
      // 2. orangTua check → found (after first iteration)
      mockUserFindFirst
        .mockResolvedValueOnce(null) // siswa email check
        .mockResolvedValueOnce({
          id: "user-ortu-existing",
          email: "ortu@example.com",
          role: "ORANG_TUA",
          authId: "existing-ortu-auth",
        }) // orangTua check → found

      // Auth siswa baru
      mockCreateUser.mockResolvedValueOnce({
        data: { user: { id: `auth-siswa-${i}` } },
        error: null,
      })

      setupTransactionMock()

      // Inside tx
      mockUserFindFirst.mockResolvedValueOnce({
        id: "user-ortu-existing",
        role: "ORANG_TUA",
      })
      mockUserCreate.mockResolvedValueOnce({
        id: `user-siswa-${i}`,
        role: "SISWA",
      })
      mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-existing" })
      // Call #1: cek NISN duplikat → null (tidak dipakai)
      // Call #2: cek NIS duplikat → null (tidak dipakai)
      // Call #3+: ambil siswaRecord di dalam transaction
      mockSiswaFindUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: `siswa-${i}` })
      mockParentStudentFindUnique.mockResolvedValue(null)

      const result = await createSiswaManual(
        validPayload({
          namaLengkap: students[i].nama,
          nisn: students[i].nisn,
          emailSiswa: "",
        })
      )

      expect(result.success).toBe(true)

      // Hanya auth siswa yang dibuat (ortu reuse)
      expect(mockCreateUser).toHaveBeenCalledTimes(1)

      // ParentStudent link dibuat
      expect(mockParentStudentCreate).toHaveBeenCalledWith({
        data: {
          orangTuaId: "ortu-existing",
          siswaId: `siswa-${i}`,
          hubungan: "Orang Tua",
        },
      })
    }
  })
})

// ========================================================
// 5. Gender: Kelas Khusus Harus Cocok dengan Jenis Kelamin Siswa
// ========================================================

describe("createSiswaManual — Gender Match Kelas", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPendaftaranFindFirst.mockResolvedValue(null)
  })

  it("harus menolak siswa laki-laki yang dimasukkan ke kelas khusus Akhwat", async () => {
    mockKelasFindUnique.mockResolvedValue({
      id: "kelas-akhwat",
      nama: "Kelas 3",
      jenisKelamin: "PEREMPUAN",
    })

    const result = await createSiswaManual(validPayload({ kelasId: "kelas-akhwat" }))

    expect(result.success).toBe(false)
    expect(result.message).toContain("kelas khusus Akhwat")
    expect(mockCreateUser).not.toHaveBeenCalled()
  })

  it("harus menerima siswa laki-laki di kelas khusus Ikhwan", async () => {
    mockKelasFindUnique.mockResolvedValue({
      id: "kelas-ikhwan",
      nama: "Kelas 1",
      jenisKelamin: "LAKI_LAKI",
    })

    mockUserFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    mockCreateUser
      .mockResolvedValueOnce({ data: { user: { id: "auth-ortu-new" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: "auth-siswa-new" } }, error: null })
    setupTransactionMock()
    mockUserFindFirst.mockResolvedValueOnce(null)
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-1", role: "ORANG_TUA" })
      .mockResolvedValueOnce({ id: "user-siswa-1", role: "SISWA" })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-1" })
    // Call #1: cek NISN duplikat → null (tidak dipakai)
    // Call #2: cek NIS duplikat → null (tidak dipakai)
    // Call #3+: ambil siswaRecord di dalam transaction
    mockSiswaFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "siswa-1" })
    mockParentStudentFindUnique.mockResolvedValue(null)

    const result = await createSiswaManual(validPayload({ kelasId: "kelas-ikhwan" }))

    expect(result.success).toBe(true)
    expect(result.data?.siswaUserId).toBe("user-siswa-1")
  })
})

// ========================================================
// getDaftarSiswaManual — pagination server-side & filter
// ========================================================

describe("getDaftarSiswaManual", () => {
  const siswaRow = {
    id: "siswa-1",
    nisn: "0081234567",
    nis: "001",
    jenisKelamin: "LAKI_LAKI" as const,
    kelas: { nama: "7A", jenjang: { nama: "Tsanawiyah" } },
    user: {
      id: "user-siswa-1",
      nama: "Ahmad Fauzi",
      email: "ahmad@example.com",
      username: "ahmad",
      aktif: true,
      createdAt: new Date("2026-01-01"),
    },
    orangTua: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("mengembalikan amplop pagination + item terformat", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(33)

    const result = await getDaftarSiswaManual({ page: 2, pageSize: 10 })

    expect(result.success).toBe(true)
    expect(result.data).toMatchObject({ total: 33, page: 2, pageSize: 10, totalPages: 4 })
    expect(result.data!.items[0]).toMatchObject({
      id: "siswa-1",
      nama: "Ahmad Fauzi",
      kelasNama: "7A",
      jenjangNama: "Tsanawiyah",
    })
    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 }),
    )
    expect(mockSiswaCount).toHaveBeenCalledTimes(1)
  })

  it("menerapkan filter kelas, gender, dan pencarian di server", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)
    mockKelasFindMany.mockResolvedValue([
      { id: "kelas-7a", nama: "7A", jenjang: { nama: "Tsanawiyah" } },
    ])

    await getDaftarSiswaManual({
      page: 1,
      pageSize: 25,
      search: "ahmad",
      kelasNama: "7A",
      jenisKelamin: "LAKI_LAKI",
    })

    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deleted_at: null,
          jenisKelamin: "LAKI_LAKI",
          kelasId: { in: ["kelas-7a"] },
          OR: expect.any(Array),
        }),
      }),
    )
  })

  it("filter kelas tetap cocok walau nama kelas di DB punya spasi ekstra", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)
    mockKelasFindMany.mockResolvedValue([
      { id: "kelas-2-mi", nama: "Kelas 2 ", jenjang: { nama: "Madrasah Ibtidaiyyah" } },
      { id: "kelas-2-mts", nama: "Kelas 2", jenjang: { nama: "Madrasah Mutawasithah" } },
    ])

    await getDaftarSiswaManual({
      page: 1,
      kelasNama: "Kelas 2",
      jenjangNama: "Madrasah Ibtidaiyyah",
    })

    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ kelasId: { in: ["kelas-2-mi"] } }),
      }),
    )
  })

  it("membatasi page size ke 100", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)

    await getDaftarSiswaManual({ page: 1, pageSize: 9999 })

    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 100 }),
    )
  })

  it("tidak mengembalikan siswa soft-deleted", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(1)

    await getDaftarSiswaManual({ page: 1 })

    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ deleted_at: null }),
      }),
    )
  })

  it("filter kelas tidak diterapkan bila nilai ALL atau kosong", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)

    await getDaftarSiswaManual({ page: 1, kelasNama: "ALL" })
    const whereAll = mockSiswaFindMany.mock.calls[0][0].where
    expect(whereAll).not.toHaveProperty("kelas")

    await getDaftarSiswaManual({ page: 1, kelasNama: "" })
    const whereKosong = mockSiswaFindMany.mock.calls[1][0].where
    expect(whereKosong).not.toHaveProperty("kelas")
  })

  it("search kosong tidak membuat OR", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)

    await getDaftarSiswaManual({ page: 1, search: "   " })

    const where = mockSiswaFindMany.mock.calls[0][0].where
    expect(where).not.toHaveProperty("OR")
  })

  it("search mencakup nama, email, username, NISN, NIS", async () => {
    mockSiswaFindMany.mockResolvedValue([])
    mockSiswaCount.mockResolvedValue(0)

    await getDaftarSiswaManual({ page: 1, search: "ahmad" })

    const where = mockSiswaFindMany.mock.calls[0][0].where
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { user: { nama: { contains: "ahmad", mode: "insensitive" } } },
        { user: { email: { contains: "ahmad", mode: "insensitive" } } },
        { user: { username: { contains: "ahmad", mode: "insensitive" } } },
        { nisn: { contains: "ahmad", mode: "insensitive" } },
        { nis: { contains: "ahmad", mode: "insensitive" } },
      ]),
    )
  })

  it("filter tanpaOrangTua diterapkan di server (total & pagination ikut)", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(1)

    const result = await getDaftarSiswaManual({ page: 1, tanpaOrangTua: true })

    expect(result.success).toBe(true)
    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ orangTua: { none: {} } }),
      }),
    )
    expect(mockSiswaCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ orangTua: { none: {} } }),
      }),
    )
  })

  it("tanpa filter tanpaOrangTua, relasi orang tua tidak dibatasi", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(1)

    await getDaftarSiswaManual({ page: 1 })

    expect(mockSiswaCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ orangTua: expect.anything() }),
      }),
    )
  })

  it("total konsisten dengan items dan pagination", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow, siswaRow])
    mockSiswaCount.mockResolvedValue(2)

    const result = await getDaftarSiswaManual({ page: 1, pageSize: 25 })

    expect(result.data?.total).toBe(2)
    expect(result.data?.items).toHaveLength(2)
    expect(result.data?.totalPages).toBe(1)
  })

  it("page di luar total halaman dikoreksi ke halaman terakhir", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(1)

    const result = await getDaftarSiswaManual({ page: 99, pageSize: 25 })

    expect(result.data?.page).toBe(1)
    expect(mockSiswaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0 }),
    )
  })

  it("siswa tanpa user tidak membuat seluruh response gagal", async () => {
    mockSiswaFindMany.mockResolvedValue([
      { ...siswaRow, user: null },
    ])
    mockSiswaCount.mockResolvedValue(1)

    const result = await getDaftarSiswaManual({ page: 1 })

    expect(result.success).toBe(true)
    expect(result.data?.items[0]).toMatchObject({
      nama: "(Data siswa tidak lengkap)",
      dataLengkap: false,
    })
  })

  it("error Prisma dikembalikan sebagai error response, bukan empty success", async () => {
    mockSiswaFindMany.mockRejectedValue(new Error("connection failed"))
    mockSiswaCount.mockResolvedValue(0)

    const result = await getDaftarSiswaManual({ page: 1 })

    expect(result.success).toBe(false)
    expect(result.message).toBeTruthy()
  })

  it("mengembalikan diagnostics orphan untuk admin", async () => {
    mockSiswaFindMany.mockResolvedValue([siswaRow])
    mockSiswaCount.mockResolvedValue(1)
    mockUserCount.mockResolvedValue(2)
    mockPendaftaranCount.mockResolvedValue(1)

    const result = await getDaftarSiswaManual({ page: 1 })

    expect(result.data?.diagnostics).toEqual({
      orphanUserSiswaCount: 2,
      diterimaTanpaSiswaCount: 1,
    })
  })
})

// ========================================================
// createSiswaManual — konsistensi user/siswa
// ========================================================

describe("createSiswaManual — konsistensi data", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockKelasFindUnique.mockResolvedValue({
      id: "kelas-1",
      nama: "7A",
      jenisKelamin: null,
    })
    mockPendaftaranFindFirst.mockResolvedValue(null)
    mockUserFindFirst.mockResolvedValue(null)
    mockCreateUser
      .mockResolvedValueOnce({ data: { user: { id: "auth-ortu" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: "auth-siswa" } }, error: null })
    setupTransactionMock()
    mockUserCreate
      .mockResolvedValueOnce({ id: "user-ortu-1", role: "ORANG_TUA" })
      .mockResolvedValue({ id: "user-siswa-1", role: "SISWA" })
    mockOrangTuaFindUnique.mockResolvedValue({ id: "ortu-1" })
    mockParentStudentFindUnique.mockResolvedValue(null)
  })

  it("tidak menghasilkan user yatim tanpa row siswas", async () => {
    // Transaksi berhasil membuat user, tapi row siswa tidak terbentuk.
    mockSiswaFindUnique
      .mockResolvedValueOnce(null) // cek NISN duplikat
      .mockResolvedValueOnce(null) // cek NIS duplikat
      .mockResolvedValue(null) // siswaRecord di tx + verifikasi pasca-commit

    const result = await createSiswaManual(validPayload())

    expect(result.success).toBe(false)
    expect(result.message).not.toContain("berhasil")
    // Auth user yang baru dibuat dibersihkan — tidak ada akun yatim.
    expect(mockDeleteUser).toHaveBeenCalledWith("auth-siswa")
  })

  it("sukses hanya bila row siswa terverifikasi setelah commit", async () => {
    mockSiswaFindUnique
      .mockResolvedValueOnce(null) // cek NISN duplikat
      .mockResolvedValueOnce(null) // cek NIS duplikat
      .mockResolvedValue({ id: "siswa-1" }) // siswaRecord + verifikasi pasca-commit

    const result = await createSiswaManual(validPayload())

    expect(result.success).toBe(true)
    expect(mockDeleteUser).not.toHaveBeenCalled()
  })
})

// ========================================================
// getDaftarOrangTuaUntukTautan — pilihan ortu untuk tautan
// ========================================================

describe("getDaftarOrangTuaUntukTautan", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUserFindMany.mockResolvedValue([
      {
        id: "u-ortu-1",
        nama: "Budi Santoso",
        email: "budi@mail.com",
        orangTua: { noHp: "081234567890", _count: { siswa: 2 } },
      },
      {
        id: "u-ortu-2",
        nama: "Siti Aminah",
        email: "siti@mail.com",
        orangTua: null,
      },
    ])
  })

  it("memetakan daftar ortu beserta jumlah anak (profil null aman)", async () => {
    const result = await getDaftarOrangTuaUntukTautan()

    expect(result.success).toBe(true)
    expect(result.data).toEqual([
      {
        userId: "u-ortu-1",
        nama: "Budi Santoso",
        email: "budi@mail.com",
        noHp: "081234567890",
        jumlahAnak: 2,
      },
      {
        userId: "u-ortu-2",
        nama: "Siti Aminah",
        email: "siti@mail.com",
        noHp: null,
        jumlahAnak: 0,
      },
    ])
  })

  it("hanya mengambil role ORANG_TUA yang belum di-soft-delete", async () => {
    await getDaftarOrangTuaUntukTautan()

    expect(mockUserFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ role: "ORANG_TUA", deleted_at: null }),
      }),
    )
  })

  it("meneruskan pencarian nama/email ke server", async () => {
    await getDaftarOrangTuaUntukTautan({ search: "budi" })

    expect(mockUserFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { nama: { contains: "budi", mode: "insensitive" } },
            { email: { contains: "budi", mode: "insensitive" } },
          ],
        }),
      }),
    )
  })

  it("error database menjadi error response, bukan data kosong", async () => {
    mockUserFindMany.mockRejectedValue(new Error("connection failed"))

    const result = await getDaftarOrangTuaUntukTautan()

    expect(result.success).toBe(false)
    expect(result.data).toBeUndefined()
  })
})

// ========================================================
// tautkanOrangTuaSiswa — relasi parent_students (INSERT saja)
// ========================================================

describe("tautkanOrangTuaSiswa — menautkan ortu ke siswa", () => {
  const siswaUser = {
    id: "user-siswa-1",
    nama: "Ahmad Fauzi",
    role: "SISWA",
    siswa: { id: "siswa-1", deleted_at: null },
  }
  const ortuUser = {
    id: "user-ortu-1",
    nama: "Bapak Ahmad",
    role: "ORANG_TUA",
    createdAt: new Date("2026-10-02T03:28:32.000Z"),
    orangTua: { id: "ortu-1", noHp: null },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockUserFindFirst.mockImplementation(
      async (args: { where: { role?: string } }) => {
        if (args?.where?.role === "SISWA") return siswaUser
        if (args?.where?.role === "ORANG_TUA") return ortuUser
        return null
      },
    )
    mockParentStudentFindUnique.mockResolvedValue(null)
    mockParentStudentCreate.mockResolvedValue({ id: "ps-1" })
    mockOrangTuaCreate.mockResolvedValue({ id: "ortu-baru" })
  })

  it("menolak id kosong tanpa query database", async () => {
    const result = await tautkanOrangTuaSiswa("", "user-ortu-1")

    expect(result.success).toBe(false)
    expect(mockUserFindFirst).not.toHaveBeenCalled()
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("menolak siswa yang ditautkan ke akunnya sendiri", async () => {
    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-siswa-1")

    expect(result.success).toBe(false)
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("gagal bila akun siswa tidak ditemukan", async () => {
    mockUserFindFirst.mockResolvedValue(null)

    const result = await tautkanOrangTuaSiswa("tidak-ada", "user-ortu-1")

    expect(result.success).toBe(false)
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("gagal bila user siswa tidak punya row siswas", async () => {
    mockUserFindFirst.mockImplementation(
      async (args: { where: { role?: string } }) =>
        args?.where?.role === "SISWA"
          ? { ...siswaUser, siswa: null }
          : args?.where?.role === "ORANG_TUA"
            ? ortuUser
            : null,
    )

    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-ortu-1")

    expect(result.success).toBe(false)
    expect(result.message).toContain("Data siswa")
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("gagal bila akun orang tua tidak ditemukan", async () => {
    mockUserFindFirst.mockImplementation(
      async (args: { where: { role?: string } }) =>
        args?.where?.role === "SISWA" ? siswaUser : null,
    )

    const result = await tautkanOrangTuaSiswa("user-siswa-1", "tidak-ada")

    expect(result.success).toBe(false)
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("berhasil membuat relasi parent_students + revalidate", async () => {
    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-ortu-1")

    expect(result.success).toBe(true)
    expect(result.data?.sudahTertaut).toBe(false)
    expect(mockParentStudentCreate).toHaveBeenCalledWith({
      data: {
        orangTuaId: "ortu-1",
        siswaId: "siswa-1",
        hubungan: "Orang Tua",
      },
    })
    expect(mockOrangTuaCreate).not.toHaveBeenCalled()
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/dashboard/siswa")
  })

  it("idempotent: relasi yang sudah ada tidak dibuat ulang", async () => {
    mockParentStudentFindUnique.mockResolvedValue({
      id: "ps-lama",
      orangTuaId: "ortu-1",
      siswaId: "siswa-1",
    })

    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-ortu-1")

    expect(result.success).toBe(true)
    expect(result.data?.sudahTertaut).toBe(true)
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
  })

  it("membuat row orang_tuas bila profil orang tua belum ada (INSERT saja)", async () => {
    mockUserFindFirst.mockImplementation(
      async (args: { where: { role?: string } }) =>
        args?.where?.role === "SISWA"
          ? siswaUser
          : args?.where?.role === "ORANG_TUA"
            ? { ...ortuUser, orangTua: null }
            : null,
    )

    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-ortu-1")

    expect(result.success).toBe(true)
    expect(mockOrangTuaCreate).toHaveBeenCalledWith({
      data: { userId: "user-ortu-1", createdAt: ortuUser.createdAt },
    })
    expect(mockParentStudentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ orangTuaId: "ortu-baru" }),
      }),
    )
  })

  it("tidak merevalidasi path saat operasi gagal", async () => {
    mockParentStudentCreate.mockRejectedValue(new Error("db down"))

    const result = await tautkanOrangTuaSiswa("user-siswa-1", "user-ortu-1")

    expect(result.success).toBe(false)
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalled()
  })
})

// ========================================================
// createOrangTuaBaruDanTautkan — akun ortu baru dari dialog tautan
// ========================================================

describe("createOrangTuaBaruDanTautkan — buat akun ortu baru + tautkan", () => {
  const siswaUser = {
    id: "user-siswa-1",
    nama: "Ahmad Fauzi",
    role: "SISWA",
    siswa: { id: "siswa-1", deleted_at: null },
  }
  const payloadValid = {
    nama: "Bapak Santoso",
    email: "santoso@mail.com",
    noHp: "081234567890",
  }

  /** urutan findFirst: siswa → ortu-by-email → (tx) authId → (tx) username */
  function queueFindFirst(ortuByEmail: unknown) {
    mockUserFindFirst
      .mockResolvedValueOnce(siswaUser)
      .mockResolvedValueOnce(ortuByEmail)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockParentStudentFindUnique.mockResolvedValue(null)
    mockParentStudentCreate.mockResolvedValue({ id: "ps-1" })
    mockOrangTuaCreate.mockResolvedValue({ id: "ortu-fallback" })
    mockUserCreate.mockResolvedValue({
      id: "user-ortu-baru",
      orangTua: { id: "ortu-baru" },
    })
  })

  it("menolak payload tidak valid tanpa query database", async () => {
    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", {
      nama: "Ab",
      email: "bukan-email",
    })

    expect(result.success).toBe(false)
    expect(result.errors).toBeTruthy()
    expect(mockUserFindFirst).not.toHaveBeenCalled()
    expect(mockCreateUser).not.toHaveBeenCalled()
  })

  it("gagal bila siswa tidak ditemukan", async () => {
    mockUserFindFirst.mockResolvedValue(null)

    const result = await createOrangTuaBaruDanTautkan("tidak-ada", payloadValid)

    expect(result.success).toBe(false)
    expect(mockCreateUser).not.toHaveBeenCalled()
  })

  it("email sudah punya akun ortu → ditautkan tanpa membuat auth/pengguna baru", async () => {
    mockUserFindFirst
      .mockResolvedValueOnce(siswaUser)
      .mockResolvedValueOnce({
        id: "user-ortu-lama",
        nama: "Santoso",
        orangTua: { id: "ortu-lama" },
      })
    setupTransactionMock()

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(true)
    expect(result.data?.akunSudahAda).toBe(true)
    expect(result.data?.passwordOrangTua).toBeUndefined()
    expect(mockCreateUser).not.toHaveBeenCalled()
    expect(mockUserCreate).not.toHaveBeenCalled()
    expect(mockParentStudentCreate).toHaveBeenCalledWith({
      data: { orangTuaId: "ortu-lama", siswaId: "siswa-1", hubungan: "Orang Tua" },
    })
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/dashboard/siswa")
  })

  it("email sudah tertaut → idempotent, tanpa relasi ganda", async () => {
    mockUserFindFirst
      .mockResolvedValueOnce(siswaUser)
      .mockResolvedValueOnce({
        id: "user-ortu-lama",
        nama: "Santoso",
        orangTua: { id: "ortu-lama" },
      })
    mockParentStudentFindUnique.mockResolvedValue({
      id: "ps-lama",
      orangTuaId: "ortu-lama",
      siswaId: "siswa-1",
    })

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(true)
    expect(result.data?.akunSudahAda).toBe(true)
    expect(mockParentStudentCreate).not.toHaveBeenCalled()
    expect(mockCreateUser).not.toHaveBeenCalled()
  })

  it("akun auth baru → user + profil ortu + relasi dibuat, password dikembalikan", async () => {
    queueFindFirst(null)
    setupTransactionMock()
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "auth-ortu-baru" } },
      error: null,
    })

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(true)
    expect(result.data?.akunSudahAda).toBe(false)
    expect(result.data?.passwordOrangTua).toBeTruthy()
    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "santoso@mail.com",
          nama: "Bapak Santoso",
          role: "ORANG_TUA",
          authId: "auth-ortu-baru",
          mustChangePassword: true,
          orangTua: { create: { noHp: "081234567890", alamat: null } },
        }),
      }),
    )
    expect(mockParentStudentCreate).toHaveBeenCalledWith({
      data: { orangTuaId: "ortu-baru", siswaId: "siswa-1", hubungan: "Orang Tua" },
    })
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/dashboard/siswa")
  })

  it("email sudah terdaftar di auth (role lain) → reuse authId tanpa password baru", async () => {
    queueFindFirst(null)
    setupTransactionMock()
    mockCreateUser.mockResolvedValue({ error: { message: "already been registered" } })
    mockListUsers.mockResolvedValue({
      data: { users: [{ id: "auth-lama", email: "santoso@mail.com" }] },
      error: null,
    })

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(true)
    expect(result.data?.akunSudahAda).toBe(true)
    expect(result.data?.passwordOrangTua).toBeUndefined()
    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ authId: "auth-lama", mustChangePassword: false }),
      }),
    )
    expect(mockDeleteUser).not.toHaveBeenCalled()
  })

  it("transaksi gagal → auth baru dibersihkan (tidak ada akun yatim)", async () => {
    queueFindFirst(null)
    setupTransactionMock()
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "auth-ortu-baru" } },
      error: null,
    })
    mockUserCreate.mockRejectedValue(new Error("db down"))

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(false)
    expect(mockDeleteUser).toHaveBeenCalledWith("auth-ortu-baru")
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalled()
  })

  it("error database menjadi error response, bukan crash", async () => {
    mockUserFindFirst.mockRejectedValue(new Error("connection failed"))

    const result = await createOrangTuaBaruDanTautkan("user-siswa-1", payloadValid)

    expect(result.success).toBe(false)
    expect(result.message).toBeTruthy()
  })
})

// ========================================================
// updateDataSiswaManual — lengkapi gender/kelas/NISN/NIS
// ========================================================

describe("updateDataSiswaManual — lengkapi data siswa", () => {
  const siswaUser = {
    id: "user-siswa-1",
    nama: "Ahmad Fauzi",
    role: "SISWA",
    siswa: {
      id: "siswa-1",
      deleted_at: null,
      kelasId: null,
      nisn: null,
      nis: null,
    },
  }
  const payloadLengkap = {
    jenisKelamin: "LAKI_LAKI" as const,
    kelasId: "kelas-1",
    nisn: "0012345678",
    nis: "001",
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockUserFindFirst.mockResolvedValue(siswaUser)
    mockKelasFindUnique.mockResolvedValue({
      id: "kelas-1",
      nama: "7A",
      jenisKelamin: null,
    })
    mockSiswaFindUnique.mockResolvedValue(null)
    mockPendaftaranFindFirst.mockResolvedValue(null)
    mockSiswaUpdate.mockResolvedValue({ id: "siswa-1" })
  })

  it("menolak payload tanpa jenis kelamin tanpa query database", async () => {
    const result = await updateDataSiswaManual("user-siswa-1", {
      kelasId: "kelas-1",
    } as unknown as UpdateDataSiswaValues)

    expect(result.success).toBe(false)
    expect(result.errors?.jenisKelamin).toBeTruthy()
    expect(mockUserFindFirst).not.toHaveBeenCalled()
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("gagal bila siswa tidak ditemukan", async () => {
    mockUserFindFirst.mockResolvedValue(null)

    const result = await updateDataSiswaManual("tidak-ada", payloadLengkap)

    expect(result.success).toBe(false)
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("menolak kelas yang tidak ditemukan", async () => {
    mockKelasFindUnique.mockResolvedValue(null)

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toContain("Kelas")
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("menolak kelas khusus Akhwat untuk siswa Ikhwan", async () => {
    mockKelasFindUnique.mockResolvedValue({
      id: "kelas-1",
      nama: "7A",
      jenisKelamin: "PEREMPUAN",
    })

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toContain("khusus")
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("menolak NISN yang sudah dipakai siswa lain", async () => {
    mockSiswaFindUnique.mockResolvedValue({
      id: "siswa-lain",
      user: { nama: "Budi" },
    })

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toContain("NISN")
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("menolak NISN yang tertahan di pendaftaran pending", async () => {
    mockSiswaFindUnique.mockResolvedValue(null)
    mockPendaftaranFindFirst.mockResolvedValue({
      nomorPendaftaran: "PPDB-2026-001",
      namaLengkap: "Siti",
    })

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toContain("pendaftaran")
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("menolak NIS yang sudah dipakai siswa lain", async () => {
    mockSiswaFindUnique
      .mockResolvedValueOnce(null) // cek NISN
      .mockResolvedValueOnce({ id: "siswa-lain", user: { nama: "Budi" } }) // cek NIS

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toContain("NIS")
    expect(mockSiswaUpdate).not.toHaveBeenCalled()
  })

  it("berhasil update: gender + kelas + NISN + NIS tersimpan & revalidate", async () => {
    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(true)
    expect(mockSiswaUpdate).toHaveBeenCalledWith({
      where: { id: "siswa-1" },
      data: {
        jenisKelamin: "LAKI_LAKI",
        kelasId: "kelas-1",
        nisn: "0012345678",
        nis: "001",
      },
    })
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/dashboard/siswa")
  })

  it("field yang tidak dikirim TIDAK diubah (nilai lama dipertahankan)", async () => {
    mockUserFindFirst.mockResolvedValue({
      ...siswaUser,
      siswa: { ...siswaUser.siswa, nisn: "0099999999", nis: "007" },
    })

    const result = await updateDataSiswaManual("user-siswa-1", {
      jenisKelamin: "PEREMPUAN",
    })

    expect(result.success).toBe(true)
    // kelasId/nisn/nis tidak dikirim → dipertahankan, bukan di-nol-kan.
    expect(mockSiswaUpdate).toHaveBeenCalledWith({
      where: { id: "siswa-1" },
      data: {
        jenisKelamin: "PEREMPUAN",
        kelasId: null,
        nisn: "0099999999",
        nis: "007",
      },
    })
    // Tidak ada query kelas/duplikasi karena ketiganya tidak berubah jadi baru.
    expect(mockKelasFindUnique).not.toHaveBeenCalled()
    expect(mockSiswaFindUnique).not.toHaveBeenCalled()
  })

  it("error database menjadi error response, bukan crash", async () => {
    mockSiswaUpdate.mockRejectedValue(new Error("connection failed"))

    const result = await updateDataSiswaManual("user-siswa-1", payloadLengkap)

    expect(result.success).toBe(false)
    expect(result.message).toBeTruthy()
  })
})
