// src/app/api/auth/verify-otp/route.ts
export const dynamic = "force-dynamic"

import { NextRequest, NextResponse } from "next/server"
import { verifyResetOtp } from "@/actions/password-reset"
import { rateLimitAsyncStrict, getClientIp } from "@/lib/rate-limit"

export async function POST(request: NextRequest) {
  try {
    // Bucket terpisah dari limiter di dalam `verifyResetOtp` (`verify-reset-otp`)
    // — lihat catatan di route forgot-password. Jangan disatukan.
    const ip = getClientIp(request)
    const limiter = await rateLimitAsyncStrict(`api-verify-otp:${ip}`, {
      maxRequests: 5,
      windowMs: 60 * 1000,
    })

    if (!limiter.success) {
      return NextResponse.json(
        { success: false, message: "Terlalu banyak percobaan. Coba lagi dalam 1 menit." },
        { status: 429 }
      )
    }

    // `identifier` = email, nomor HP/WA, atau username. Field `email` lama
    // tetap diterima agar integrasi yang sudah berjalan tidak rusak.
    const { email, identifier, otp } = await request.json()
    const id = identifier ?? email

    if (!id || !otp) {
      return NextResponse.json(
        {
          success: false,
          message: "Email/No. HP/Username dan OTP wajib diisi",
        },
        { status: 400 }
      )
    }

    const result = await verifyResetOtp(id, otp)
    return NextResponse.json(result, { status: result.success ? 200 : 400 })
  } catch {
    return NextResponse.json(
      { success: false, message: "Format request tidak valid" },
      { status: 400 }
    )
  }
}