// src/app/api/auth/reset-password/route.ts
export const dynamic = "force-dynamic"

import { NextRequest, NextResponse } from "next/server"
import { resetPassword } from "@/actions/password-reset"
import { rateLimitAsyncStrict, getClientIp } from "@/lib/rate-limit"

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request)
    const limiter = await rateLimitAsyncStrict(`api-reset-password:${ip}`, {
      maxRequests: 3,
      windowMs: 5 * 60 * 1000,
    })

    if (!limiter.success) {
      return NextResponse.json(
        { success: false, message: "Terlalu banyak permintaan reset. Silakan coba sesaat lagi." },
        { status: 429 }
      )
    }

    // `identifier` = email, nomor HP/WA, atau username. Field `email` lama
    // tetap diterima agar integrasi yang sudah berjalan tidak rusak.
    const { email, identifier, resetToken, newPassword, confirmPassword } =
      await request.json()
    const id = identifier ?? email

    if (!id || !resetToken || !newPassword || !confirmPassword) {
      return NextResponse.json(
        { success: false, message: "Semua data wajib dilengkapi" },
        { status: 400 }
      )
    }

    const result = await resetPassword(id, resetToken, newPassword, confirmPassword)
    return NextResponse.json(result, { status: result.success ? 200 : 400 })
  } catch {
    return NextResponse.json(
      { success: false, message: "Format request tidak valid" },
      { status: 400 }
    )
  }
}