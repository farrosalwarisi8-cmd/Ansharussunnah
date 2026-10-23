// src/actions/password-reset.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/lib/prisma", () => ({
  default: {
    user: { findUnique: vi.fn(), findFirst: vi.fn() },
    passwordResetToken: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}))

const { mockUpdateUserById, mockSignOut, mockCreateSupabaseAdmin } = vi.hoisted(
  () => ({
    mockUpdateUserById: vi.fn(),
    mockSignOut: vi.fn(),
    mockCreateSupabaseAdmin: vi.fn(),
  })
)

vi.mock("@/lib/supabase/admin", () => {
  mockCreateSupabaseAdmin.mockReturnValue({
    auth: {
      admin: {
        updateUserById: mockUpdateUserById,
        signOut: mockSignOut,
      },
    },
  })
  return { createSupabaseAdmin: mockCreateSupabaseAdmin }
})

vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn().mockResolvedValue({ success: true }),
  buildOtpEmail: vi.fn().mockReturnValue("<html>OTP</html>"),
  buildPasswordDiubahEmail: vi.fn().mockReturnValue("<html>PW</html>"),
}))

vi.mock("@/lib/whatsapp", () => ({
  sendWhatsapp: vi.fn().mockResolvedValue({ success: true }),
  sendOtpWhatsapp: vi.fn().mockResolvedValue({ success: true }),
  sendPasswordDiubahWhatsapp: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock("@/lib/otp", () => ({
  createOtpWithHash: vi.fn().mockResolvedValue({
    plainOtp: "123456",
    hashedOtp: "$2a$10$hashedvalue",
  }),
  verifyOtp: vi.fn(),
}))

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsync: vi.fn().mockResolvedValue({ success: true }),
  rateLimitAsyncStrict: vi.fn().mockResolvedValue({ success: true }),
  getClientIpFromHeaders: vi.fn().mockResolvedValue("127.0.0.1"),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

import prisma from "@/lib/prisma"
import { sendEmail } from "@/lib/email"
import { sendOtpWhatsapp, sendPasswordDiubahWhatsapp } from "@/lib/whatsapp"
import { verifyOtp } from "@/lib/otp"
import { rateLimitAsync, rateLimitAsyncStrict } from "@/lib/rate-limit"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import {
  requestPasswordReset,
  verifyResetOtp,
  resetPassword,
} from "@/actions/password-reset"

const mockUser = {
  id: "user-1",
  email: "test@example.com",
  nama: "Test User",
  authId: "auth-1",
  aktif: true,
  role: "SISWA" as const,
}

describe("requestPasswordReset", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("harus mengembalikan response sukses generik jika email tidak terdaftar", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null)

    const result = await requestPasswordReset("unknown@example.com")
    expect(result.success).toBe(true)
    expect(result.message).toContain("terdaftar")
  })

  it("harus membatasi request OTP baru dalam masa cooldown", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(mockUser as never)
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue({
      id: "token-1",
      createdAt: new Date(),
    } as never)

    // Cooldown tidak boleh mengungkap bahwa identitas terdaftar —
    // respons harus identik dengan kasus identitas tidak dikenal.
    const result = await requestPasswordReset("test@example.com")
    expect(result.success).toBe(true)
    expect(result.message).toContain("terdaftar")
  })
})

describe("verifyResetOtp", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("harus menolak OTP jika format salah", async () => {
    const result = await verifyResetOtp("test@example.com", "wrong")
    expect(result.success).toBe(false)
  })

  it("harus mengunci token jika limit percobaan salah (lockout) terpenuhi", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(mockUser as never)
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue({
      id: "token-1",
      jumlahGagal: 3,
      expiredAt: new Date(Date.now() + 600000),
    } as never)

    // Anti-enumeration: lockout memakai pesan generik yang sama dengan
    // OTP salah/kedaluwarsa agar tidak mengungkap status token.
    const result = await verifyResetOtp("test@example.com", "123456")
    expect(result.success).toBe(false)
    expect(result.message).toContain("Kode verifikasi tidak valid")
  })

  it("harus menambah counter gagal jika OTP salah", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(mockUser as never)
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue({
      id: "token-1",
      kodeOtpHash: "$2a$10$hashed",
      jumlahGagal: 0,
      expiredAt: new Date(Date.now() + 600000),
    } as never)
    vi.mocked(verifyOtp).mockResolvedValue(false)

    const result = await verifyResetOtp("test@example.com", "000000")
    expect(result.success).toBe(false)
    expect(prisma.passwordResetToken.update).toHaveBeenCalled()
  })
})
// ========================================================
// Rate limit per-IP
//
// Aksi OTP juga dipanggil dari Server Component (app/lupa-password/*) yang
// TIDAK melewati route API, jadi rate limit harus ditegakkan di dalam action.
// Test berikut memastikan tidak ada jalur yang lolos limiter.
// ========================================================

describe("OTP — Rate Limit per IP", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rateLimitAsync).mockResolvedValue({
      success: true,
    } as never)
    mockUpdateUserById.mockResolvedValue({ error: null })
    mockSignOut.mockResolvedValue({ error: null })
  })

  it("requestPasswordReset: menolak saat limiter per-IP menolak", async () => {
    vi.mocked(rateLimitAsyncStrict).mockResolvedValue({ success: false } as never)

    const result = await requestPasswordReset("test@example.com")

    expect(result.success).toBe(false)
    expect(result.message).toContain("Terlalu banyak permintaan")
    // Tidak menyentuh database maupun mengirim email
    expect(prisma.user.findFirst).not.toHaveBeenCalled()
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled()
  })

  it("requestPasswordReset: memakai bucket per-IP dengan batas 3/5 menit", async () => {
    await requestPasswordReset("test@example.com")

    expect(rateLimitAsyncStrict).toHaveBeenCalledWith(
      "request-password-reset:127.0.0.1",
      { maxRequests: 3, windowMs: 5 * 60 * 1000 }
    )
  })

  it("verifyResetOtp: menolak saat limiter per-IP menolak", async () => {
    vi.mocked(rateLimitAsyncStrict).mockResolvedValue({ success: false } as never)

    const result = await verifyResetOtp("test@example.com", "123456")

    expect(result.success).toBe(false)
    expect(result.message).toContain("Terlalu banyak percobaan")
    expect(verifyOtp).not.toHaveBeenCalled()
    expect(prisma.passwordResetToken.update).not.toHaveBeenCalled()
  })

  it("verifyResetOtp: memakai bucket per-IP dengan batas 5/1 menit", async () => {
    await verifyResetOtp("test@example.com", "123456")

    expect(rateLimitAsyncStrict).toHaveBeenCalledWith("verify-reset-otp:127.0.0.1", {
      maxRequests: 5,
      windowMs: 60 * 1000,
    })
  })

  it("resetPassword: menolak saat limiter per-IP menolak", async () => {
    vi.mocked(rateLimitAsyncStrict).mockResolvedValue({ success: false } as never)

    const result = await resetPassword(
      "test@example.com",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain("Terlalu banyak percobaan")
    // Tidak boleh menyentuh Supabase Auth
    expect(createSupabaseAdmin).not.toHaveBeenCalled()
  })

  it("resetPassword: memakai bucket per-IP dengan batas 10/5 menit", async () => {
    await resetPassword(
      "test@example.com",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    expect(rateLimitAsyncStrict).toHaveBeenCalledWith("reset-password:127.0.0.1", {
      maxRequests: 10,
      windowMs: 5 * 60 * 1000,
    })
  })

  it("bucket ketiga fungsi saling terpisah (tidak saling menghabiskan kuota)", async () => {
    await requestPasswordReset("test@example.com")
    await verifyResetOtp("test@example.com", "123456")
    await resetPassword(
      "test@example.com",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    const keys = vi.mocked(rateLimitAsyncStrict).mock.calls.map((c) => c[0])
    expect(keys).toEqual([
      "request-password-reset:127.0.0.1",
      "verify-reset-otp:127.0.0.1",
      "reset-password:127.0.0.1",
    ])
    expect(new Set(keys).size).toBe(3)
  })
})

// ========================================================
// Kanal pengiriman OTP
//
// OTP dikirim ke WhatsApp dan email SEKALIGUS (paralel) bila keduanya tersedia.
// Wali yang mendaftar tanpa email hanya punya nomor HP/WhatsApp: akunnya
// memakai email internal `*@sekolah.internal` yang tidak punya mailbox, jadi
// email dilewati dan OTP hanya lewat WhatsApp.
// ========================================================

const mockUserDenganHp = {
  id: "user-1",
  email: "budi@example.com",
  nama: "Budi",
  authId: "auth-1",
  aktif: true,
  orangTua: { noHp: "6281234567890" },
}

const mockUserTanpaEmail = {
  id: "user-2",
  email: "ortu.reg202600001@sekolah.internal",
  nama: "Siti",
  authId: "auth-2",
  aktif: true,
  orangTua: { noHp: "6281298765432" },
}

describe("requestPasswordReset — kanal OTP", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rateLimitAsyncStrict).mockResolvedValue({ success: true } as never)
    vi.mocked(sendOtpWhatsapp).mockResolvedValue({ success: true })
    vi.mocked(sendEmail).mockResolvedValue({ success: true })
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.passwordResetToken.create).mockResolvedValue({
      id: "token-9",
    } as never)
    vi.mocked(prisma.passwordResetToken.updateMany).mockResolvedValue({
      count: 0,
    } as never)
  })

  it("mengirim OTP ke WhatsApp dan email secara paralel bila keduanya tersedia", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserDenganHp as never
    )

    const result = await requestPasswordReset("0812-3456-7890")

    expect(result.success).toBe(true)
    expect(sendOtpWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        noHp: "6281234567890",
        nama: "Budi",
        kodeOtp: "123456",
        idempotencyKey: "reset-otp-wa:token-9",
      })
    )
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendEmail).mock.calls[0][0]).toMatchObject({
      to: "budi@example.com",
      idempotencyKey: "reset-otp:token-9",
    })
  })

  it("wali tanpa email tetap bisa reset: OTP hanya lewat WhatsApp", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserTanpaEmail as never
    )

    const result = await requestPasswordReset("6281298765432")

    expect(result.success).toBe(true)
    expect(sendOtpWhatsapp).toHaveBeenCalledTimes(1)
    // Email internal tidak pernah dikirimi pesan.
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("mencari akun lewat username maupun nomor HP kanonik", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserDenganHp as never
    )

    await requestPasswordReset("081234567890")

    const arg = vi.mocked(prisma.user.findFirst).mock.calls[0][0]
    expect(arg?.where).toMatchObject({
      deleted_at: null,
      OR: [
        { username: { in: ["081234567890", "6281234567890"] } },
        { orangTua: { is: { noHp: "6281234567890" } } },
      ],
    })
  })

  it("tetap mengirim email bila WhatsApp gagal (paralel)", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserDenganHp as never
    )
    vi.mocked(sendOtpWhatsapp).mockResolvedValue({
      success: false,
      error: "gateway mati",
    })

    const result = await requestPasswordReset("budi@example.com")

    expect(result.success).toBe(true)
    expect(sendOtpWhatsapp).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendEmail).mock.calls[0][0]).toMatchObject({
      to: "budi@example.com",
      idempotencyKey: "reset-otp:token-9",
    })
  })

  it("membatalkan token bila semua kanal gagal", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserDenganHp as never
    )
    vi.mocked(sendOtpWhatsapp).mockResolvedValue({
      success: false,
      error: "gateway mati",
    })
    vi.mocked(sendEmail).mockResolvedValue({
      success: false,
      error: "provider email mati",
    })
    vi.spyOn(console, "error").mockImplementation(() => {})

    await requestPasswordReset("budi@example.com")

    expect(prisma.passwordResetToken.update).toHaveBeenCalledWith({
      where: { id: "token-9" },
      data: { digunakan: true },
    })
  })

  it("akun tanpa nomor HP memakai email", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      ...mockUserDenganHp,
      orangTua: null,
    } as never)

    await requestPasswordReset("budi@example.com")

    expect(sendOtpWhatsapp).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it("menolak identitas yang formatnya tidak valid tanpa menyentuh database", async () => {
    const result = await requestPasswordReset("bukan email@@")

    expect(result.success).toBe(false)
    expect(prisma.user.findFirst).not.toHaveBeenCalled()
    expect(sendOtpWhatsapp).not.toHaveBeenCalled()
  })
})

// ========================================================
// Notifikasi keamanan setelah password berhasil diubah
//
// Notifikasi ini bukan konfirmasi permintaan, melainkan deteksi penyalahgunaan:
// pemilik akun harus tahu perubahan password terjadi. Karena password SUDAH
// tersimpan saat notifikasi dikirim, kegagalan WhatsApp tidak boleh mengubah
// hasil reset menjadi gagal.
// ========================================================

describe("resetPassword — notifikasi password diubah", () => {
  const tx = {
    passwordResetToken: { updateMany: vi.fn() },
    user: { updateMany: vi.fn() },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rateLimitAsyncStrict).mockResolvedValue({ success: true } as never)
    vi.mocked(prisma.user.findFirst).mockResolvedValue(
      mockUserDenganHp as never
    )
    vi.mocked(prisma.passwordResetToken.updateMany).mockResolvedValue({
      count: 1,
    } as never)
    mockUpdateUserById.mockResolvedValue({ error: null })
    mockSignOut.mockResolvedValue({ error: null })
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (klien: typeof tx) => Promise<void>
    ) => cb(tx)) as never)
    vi.mocked(sendPasswordDiubahWhatsapp).mockResolvedValue({ success: true })
    vi.mocked(sendEmail).mockResolvedValue({ success: true })
  })

  it("mengirim WhatsApp dan email setelah password berhasil diubah", async () => {
    const result = await resetPassword(
      "0812-3456-7890",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    expect(result.success).toBe(true)
    expect(sendPasswordDiubahWhatsapp).toHaveBeenCalledWith(
      expect.objectContaining({
        noHp: "6281234567890",
        nama: "Budi",
        identitasLogin: "081234567890",
        idempotencyKey: "wa-password-diubah:token-1",
      })
    )

    const waktu = vi.mocked(sendPasswordDiubahWhatsapp).mock.calls[0][0].waktu
    expect(waktu).toMatch(/WIB$/)

    // Email juga dikirim paralel sebagai notifikasi keamanan.
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendEmail).mock.calls[0][0]).toMatchObject({
      to: "budi@example.com",
      idempotencyKey: "password-diubah:token-1",
    })
  })

  it("tetap sukses bila notifikasi WhatsApp gagal", async () => {
    vi.mocked(sendPasswordDiubahWhatsapp).mockResolvedValue({
      success: false,
      error: "gateway mati",
    })
    vi.spyOn(console, "error").mockImplementation(() => {})

    const result = await resetPassword(
      "0812-3456-7890",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    expect(result.success).toBe(true)
    expect(mockUpdateUserById).toHaveBeenCalled()
  })

  it("tanpa nomor HP: notifikasi tetap dikirim lewat email", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      ...mockUserDenganHp,
      orangTua: null,
    } as never)

    const result = await resetPassword(
      "budi@example.com",
      "token-1",
      "PasswordBaru123",
      "PasswordBaru123"
    )

    expect(result.success).toBe(true)
    expect(sendPasswordDiubahWhatsapp).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })
})
