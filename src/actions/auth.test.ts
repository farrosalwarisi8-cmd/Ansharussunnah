// src/actions/auth.test.ts
//
// Login menerima email, username, ATAU nomor HP/WhatsApp. Nomor HP harus
// menemukan akun wali, guru, dan siswa — bukan hanya wali — karena ketiga
// peran bisa didaftarkan tanpa email.

import { beforeEach, describe, expect, it, vi } from "vitest"

const {
  mockUserFindFirst,
  mockUserFindMany,
  mockLoginAuditCreate,
  mockSignInWithPassword,
  mockGetUser,
  mockCookieDelete,
  mockRateLimitAsync,
} = vi.hoisted(() => ({
  mockUserFindFirst: vi.fn(),
  mockUserFindMany: vi.fn().mockResolvedValue([]),
  mockLoginAuditCreate: vi.fn().mockResolvedValue({ id: "audit-1" }),
  mockSignInWithPassword: vi.fn().mockResolvedValue({ error: null }),
  mockGetUser: vi.fn().mockResolvedValue({ data: { user: { id: "auth-1" } } }),
  mockCookieDelete: vi.fn(),
  mockRateLimitAsync: vi.fn().mockResolvedValue({ success: true, remaining: 9 }),
}))

vi.mock("@/lib/prisma", () => ({
  default: {
    loginAudit: { create: mockLoginAuditCreate },
    user: {
      findFirst: mockUserFindFirst,
      findMany: mockUserFindMany,
    },
  },
}))

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      getUser: mockGetUser,
    },
  })),
}))

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsync: mockRateLimitAsync,
  getClientIpFromHeaders: vi.fn().mockResolvedValue("203.0.113.9"),
}))

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "vitest" })),
  cookies: vi.fn(async () => ({ delete: mockCookieDelete })),
}))

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}))

import { login } from "@/actions/auth"

function formLogin(identifier: string, password = "Rahasia123!") {
  const fd = new FormData()
  fd.set("email", identifier)
  fd.set("password", password)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUserFindFirst.mockResolvedValue(null)
  mockUserFindMany.mockResolvedValue([])
  mockSignInWithPassword.mockResolvedValue({ error: null })
  mockGetUser.mockResolvedValue({ data: { user: { id: "auth-1" } } })
  mockRateLimitAsync.mockResolvedValue({ success: true, remaining: 9 })
})

describe("login — email atau nomor HP", () => {
  it("login dengan email memakai email ternormalisasi", async () => {
    const hasil = await login(formLogin("Guru@Sekolah.SCH.ID"))

    expect(hasil.success).toBe(true)
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "guru@sekolah.sch.id",
      password: "Rahasia123!",
    })
  })

  it("login dengan nomor HP wali (0812…) menemukan akun lewat orangTua.noHp", async () => {
    // Username tidak cocok, lalu pencarian kontak wali menemukan akun.
    mockUserFindFirst
      .mockResolvedValueOnce(null) // username
      .mockResolvedValueOnce({ email: "wali@contoh.com" }) // orangTua.noHp

    const hasil = await login(formLogin("0812-3456-7890"))

    expect(hasil.success).toBe(true)
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "wali@contoh.com",
      password: "Rahasia123!",
    })

    // Nomor dicari dalam bentuk kanonik 62… agar cocok dengan data tersimpan.
    const pencarianWali = mockUserFindFirst.mock.calls[1][0]
    expect(pencarianWali.where.orangTua.is.noHp.in).toContain("6281234567890")
  })

  it("login dengan nomor HP guru menemukan akun lewat guru.noHp", async () => {
    mockUserFindFirst
      .mockResolvedValueOnce(null) // username
      .mockResolvedValueOnce(null) // orangTua.noHp
      .mockResolvedValueOnce({ email: "ustadz@sekolah.sch.id" }) // guru.noHp

    const hasil = await login(formLogin("081234567890"))

    expect(hasil.success).toBe(true)
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "ustadz@sekolah.sch.id",
      password: "Rahasia123!",
    })
  })

  it("login dengan nomor HP siswa menemukan akun lewat siswa.noHpSiswa", async () => {
    mockUserFindFirst
      .mockResolvedValueOnce(null) // username
      .mockResolvedValueOnce(null) // orangTua.noHp
      .mockResolvedValueOnce(null) // guru.noHp
      .mockResolvedValueOnce({ email: "siswa.reg202600001@sekolah.internal" }) // siswa.noHpSiswa

    const hasil = await login(formLogin("081298765432"))

    expect(hasil.success).toBe(true)
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "siswa.reg202600001@sekolah.internal",
      password: "Rahasia123!",
    })
  })

  it("login dengan username (termasuk username berupa nomor HP kanonik)", async () => {
    mockUserFindFirst.mockResolvedValueOnce({ email: "wali@contoh.com" })

    const hasil = await login(formLogin("6281234567890"))

    expect(hasil.success).toBe(true)
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "wali@contoh.com",
      password: "Rahasia123!",
    })
  })

  it("identifier tidak dikenal → pesan generik, tanpa memanggil Supabase", async () => {
    const hasil = await login(formLogin("bukan-akun"))

    expect(hasil.success).toBe(false)
    expect(hasil.message).toBe("Email/No. HP atau password salah")
    expect(mockSignInWithPassword).not.toHaveBeenCalled()
  })

  it("password salah → pesan generik yang sama (anti-enumeration)", async () => {
    mockSignInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    })

    const hasil = await login(formLogin("wali@contoh.com", "salah"))

    expect(hasil.success).toBe(false)
    expect(hasil.message).toBe("Email/No. HP atau password salah")
  })

  it("rate limit per-IP menolak sebelum menyentuh database/Supabase", async () => {
    mockRateLimitAsync.mockResolvedValueOnce({ success: false, remaining: 0 })

    const hasil = await login(formLogin("wali@contoh.com"))

    expect(hasil.success).toBe(false)
    expect(hasil.message).toContain("Terlalu banyak percobaan login")
    expect(mockSignInWithPassword).not.toHaveBeenCalled()
  })
})
