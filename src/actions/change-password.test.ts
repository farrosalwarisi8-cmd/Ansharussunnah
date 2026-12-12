// src/actions/change-password.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest"

const {
  mockRequireAuth,
  mockUserUpdate,
  mockSignInWithPassword,
  mockCreateClient,
  mockRateLimitAsyncStrict,
  mockGetClientIpFromHeaders,
  mockCreateSupabaseAdmin,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockSignInWithPassword: vi.fn(),
  mockCreateClient: vi.fn(),
  mockRateLimitAsyncStrict: vi.fn(),
  mockGetClientIpFromHeaders: vi.fn().mockResolvedValue("203.0.113.9"),
  mockCreateSupabaseAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  default: { user: { update: mockUserUpdate } },
}))

vi.mock("@/lib/auth", () => ({
  requireAuth: mockRequireAuth,
}))

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: mockCreateSupabaseAdmin,
}))

vi.mock("@/lib/supabase/key", () => ({
  getSupabaseUrl: vi.fn().mockReturnValue("https://example.supabase.co"),
  getSupabaseAnonKey: vi.fn().mockReturnValue("anon-key"),
}))

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsyncStrict: mockRateLimitAsyncStrict,
  getClientIpFromHeaders: mockGetClientIpFromHeaders,
}))

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}))

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ delete: vi.fn() })),
}))

vi.mock("@supabase/supabase-js", () => ({
  createClient: mockCreateClient,
}))

import { changePassword } from "@/actions/change-password"

const mockUser = { id: "user-1", email: "user@example.com", authId: "auth-1" }

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireAuth.mockResolvedValue(mockUser)
  mockRateLimitAsyncStrict.mockResolvedValue({ success: true, remaining: 4 })
  mockCreateClient.mockReturnValue({
    auth: { signInWithPassword: mockSignInWithPassword },
  })
  mockCreateSupabaseAdmin.mockReturnValue({
    auth: {
      admin: {
        updateUserById: vi.fn().mockResolvedValue({ error: null }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
    },
  })
  mockUserUpdate.mockResolvedValue({})
  mockSignInWithPassword.mockResolvedValue({ error: null })
})

describe("changePassword — rate limit", () => {
  it("menolak dan menulis warn saat rate limited", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    mockRateLimitAsyncStrict.mockResolvedValue({ success: false, remaining: 0 })

    const result = await changePassword("lamaPass1", "baruPass1", "baruPass1")

    expect(result.success).toBe(false)
    expect(warnSpy).toHaveBeenCalledWith("changePassword: rate limited", {
      userId: "user-1",
    })
    warnSpy.mockRestore()
  })
})

describe("changePassword — verifikasi password lama", () => {
  it("status 400/invalid_credentials -> password salah", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    mockSignInWithPassword.mockResolvedValue({
      error: { status: 400, code: "invalid_credentials" },
    })

    const result = await changePassword("lamaPass1", "baruPass1", "baruPass1")

    expect(result.success).toBe(false)
    expect(result.message).toBe("Password saat ini yang Anda masukkan salah")
    expect(warnSpy).toHaveBeenCalledWith("changePassword: verify failed", {
      status: 400,
      code: "invalid_credentials",
    })
    warnSpy.mockRestore()
  })

  it("status 429 -> terlalu banyak percobaan", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    mockSignInWithPassword.mockResolvedValue({
      error: { status: 429, code: "over_request_rate_limit" },
    })

    const result = await changePassword("lamaPass1", "baruPass1", "baruPass1")

    expect(result.success).toBe(false)
    expect(result.message).toBe(
      "Terlalu banyak percobaan. Coba lagi beberapa menit lagi."
    )
    expect(warnSpy).toHaveBeenCalledWith("changePassword: verify failed", {
      status: 429,
      code: "over_request_rate_limit",
    })
    warnSpy.mockRestore()
  })

  it("status 5xx/jaringan -> koneksi bermasalah", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    mockSignInWithPassword.mockResolvedValue({
      error: { status: 500, code: "unexpected_failure" },
    })

    const result = await changePassword("lamaPass1", "baruPass1", "baruPass1")

    expect(result.success).toBe(false)
    expect(result.message).toBe("Koneksi bermasalah. Silakan coba lagi.")
    expect(warnSpy).toHaveBeenCalledWith("changePassword: verify failed", {
      status: 500,
      code: "unexpected_failure",
    })
    warnSpy.mockRestore()
  })
})
