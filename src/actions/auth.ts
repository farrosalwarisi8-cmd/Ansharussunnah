// src/actions/auth.ts

"use server"

import { headers } from "next/headers"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { rateLimitAsync, getClientIpFromHeaders } from "@/lib/rate-limit"
import prisma from "@/lib/prisma"
import {
  formatNoHpTampil,
  normalisasiNoHp,
  nomorHpValid,
} from "@/lib/kontak"
import type { ActionResponse } from "@/types"

/**
 * Helper: ambil User-Agent dari request headers.
 * Dipotong max 500 karakter untuk mencegah abuse.
 */
async function getUserAgent(): Promise<string | null> {
  try {
    const headersList = await headers()
    const ua = headersList.get("user-agent")
    return ua ? ua.slice(0, 500) : null
  } catch {
    return null
  }
}

/**
 * Audit trail: catat percobaan login ke database.
 * Fire-and-forget — tidak memblokir response utama.
 */
async function logLoginAttempt(params: {
  email: string
  ip: string | null
  userAgent: string | null
  status: "SUCCESS" | "FAILED" | "RATE_LIMITED"
  reason?: string
}): Promise<void> {
  try {
    await prisma.loginAudit.create({
      data: {
        email: params.email,
        ip: params.ip,
        userAgent: params.userAgent,
        status: params.status,
        reason: params.reason || null,
      },
    })
  } catch (err) {
    // Jangan biarkan audit logging memblokir login flow
    console.error("Gagal mencatat audit login:", err)
  }
}

export async function login(formData: FormData): Promise<ActionResponse<{ hasMultipleRoles?: boolean }>> {
  try {
    const email = formData.get("email") as string
    const password = formData.get("password") as string

    if (!email || !password) {
      return {
        success: false,
        message: "Email/No. HP dan password wajib diisi",
      }
    }

    const input = email.toLowerCase().trim()
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)
    const ip = await getClientIpFromHeaders()
    const userAgent = await getUserAgent()

    // Rate Limit #1: Per-IP — maksimal 10 percobaan login per 15 menit per IP
    const ipLimiter = await rateLimitAsync(`login-ip:${ip}`, {
      maxRequests: 10,
      windowMs: 15 * 60 * 1000, // 15 menit
    })
    if (!ipLimiter.success) {
      logLoginAttempt({
        email: input,
        ip,
        userAgent,
        status: "RATE_LIMITED",
        reason: "IP rate limit exceeded",
      })
      return {
        success: false,
        message: "Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.",
      }
    }

    // Resolusi identifier: selain email, terima username DAN nomor HP/WhatsApp
    // untuk SEMUA peran (wali, guru, siswa). Nomor HP penting karena akun yang
    // didaftarkan tanpa email hanya punya nomor HP sebagai identitas login
    // (username = 62…). Input "0812…", "+62 812…", atau "62812…" semuanya
    // dicari dalam bentuk kanonik.
    let loginEmail: string | null = isEmail ? input : null
    if (!loginEmail) {
      const nomorHp = nomorHpValid(input) ? normalisasiNoHp(input) : ""
      // Semua bentuk nomor yang mungkin tersimpan: apa yang diketik, bentuk
      // kanonik 62…, dan bentuk tampilan 08… (data lama belum dinormalisasi).
      const bentukNomor = nomorHp
        ? Array.from(new Set([input, nomorHp, formatNoHpTampil(nomorHp)]))
        : [input]

      const userByUsername = await prisma.user.findFirst({
        where: {
          username: { in: bentukNomor },
          aktif: true,
          deleted_at: null,
        },
        orderBy: { createdAt: "asc" },
        select: { email: true },
      })

      // Fallback: akun lama yang belum memakai username nomor HP. Dicari lewat
      // kontak di profil peran masing-masing, berurutan sesuai jumlah akun:
      // wali paling umum, lalu guru, lalu siswa.
      const userByKontak = userByUsername
        ? null
        : nomorHp
          ? ((await prisma.user.findFirst({
              where: {
                aktif: true,
                deleted_at: null,
                orangTua: { is: { noHp: { in: bentukNomor } } },
              },
              orderBy: { createdAt: "asc" },
              select: { email: true },
            })) ??
            (await prisma.user.findFirst({
              where: {
                aktif: true,
                deleted_at: null,
                guru: { is: { noHp: { in: bentukNomor } } },
              },
              orderBy: { createdAt: "asc" },
              select: { email: true },
            })) ??
            (await prisma.user.findFirst({
              where: {
                aktif: true,
                deleted_at: null,
                siswa: { is: { noHpSiswa: { in: bentukNomor } } },
              },
              orderBy: { createdAt: "asc" },
              select: { email: true },
            })))
          : null

      const cocok = userByUsername ?? userByKontak
      if (cocok) {
        loginEmail = cocok.email.toLowerCase().trim()
      }
    }

    if (!loginEmail) {
      logLoginAttempt({
        email: input,
        ip,
        userAgent,
        status: "FAILED",
        reason: "identifier not found",
      })
      return {
        success: false,
        message: "Email/No. HP atau password salah",
      }
    }

    const supabase = await createSupabaseServerClient()

    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    })

    if (error) {
      // Rate Limit #2: Per-email — maksimal 5 percobaan GAGAL per 15 menit.
      // Hanya dikenakan saat autentikasi GAGAL, sehingga serangan dengan
      // password salah tidak bisa mengunci email korban (anti DoS login).
      const emailLimiter = await rateLimitAsync(`login-email:${loginEmail}`, {
        maxRequests: 5,
        windowMs: 15 * 60 * 1000, // 15 menit
      })

      logLoginAttempt({
        email: loginEmail,
        ip,
        userAgent,
        status: emailLimiter.success ? "FAILED" : "RATE_LIMITED",
        reason: emailLimiter.success ? error.message : "Email rate limit exceeded",
      })

      // Pesan error dibuat IDENTIK untuk email terdaftar vs tidak terdaftar
      // (anti email-enumeration). Rate limit per-email tetap ditegakkan di
      // sisi server walaupun tidak diumumkan di pesan ini.
      return {
        success: false,
        message: "Email/No. HP atau password salah",
      }
    }

    logLoginAttempt({
      email: loginEmail,
      ip,
      userAgent,
      status: "SUCCESS",
    })

    // Check if this auth user has multiple roles in the database
    const authUser = await supabase.auth.getUser()
    const authUserId = authUser.data.user?.id

    let hasMultipleRoles = false
    if (authUserId) {
      const userRecords = await prisma.user.findMany({
        where: { authId: authUserId, aktif: true, deleted_at: null },
        select: { id: true },
      })
      hasMultipleRoles = userRecords.length > 1
    }

    // Bersihkan cookie pemilihan role dari SESSION SEBELUMNYA. Tanpa ini,
    // role yang dipilih user lain (atau akun yang sama di sesi lama) masih
    // menempel setelah login baru, dan meski loadUserRecord memvalidasi authId,
    // state role yang tersisa bisa menimbulkan kebingungan mode akun.
    const { cookies } = await import("next/headers")
    const cookieStore = await cookies()
    cookieStore.delete("selected_role")
    cookieStore.delete("selected_user_id")

    return {
      success: true,
      message: "Login berhasil",
      data: { hasMultipleRoles },
    }
  } catch (error: unknown) {
    console.error("Error login:", error)
    return {
      success: false,
      message: "Terjadi kesalahan saat login. Silakan coba lagi.",
    }
  }
}

export async function logout() {
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signOut()

  // Clear role selection cookies
  const { cookies } = await import("next/headers")
  const cookieStore = await cookies()
  cookieStore.delete("selected_role")
  cookieStore.delete("selected_user_id")

  redirect("/login")
}