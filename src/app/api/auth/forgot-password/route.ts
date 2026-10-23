// src/app/api/auth/forgot-password/route.ts
export const dynamic = "force-dynamic"

import { NextRequest, NextResponse } from "next/server"
import { requestPasswordReset } from "@/actions/password-reset"
import { rateLimitAsyncStrict, getClientIp } from "@/lib/rate-limit"

export async function POST(request: NextRequest) {
  try {
    // Limiter kedua (bucket `api-forgot-password`) TIDAK boleh digabung dengan
    // limiter di dalam `requestPasswordReset` (`request-password-reset`):
    // keduanya batasnya sama, jadi satu bucket akan menghabiskan kuota 2x per
    // panggilan. Bucket ini hanya untuk memberi status HTTP 429 ke klien API;
    // proteksi untuk Server Component tetap datang dari dalam action.
    const ip = getClientIp(request)
    const limiter = await rateLimitAsyncStrict(`api-forgot-password:${ip}`, {
      maxRequests: 3,
      windowMs: 5 * 60 * 1000,
    })

    if (!limiter.success) {
      return NextResponse.json(
        { success: false, message: "Batas limit tercapai. Silakan coba kembali dalam 5 menit." },
        { status: 429 }
      )
    }

    // `identifier` = email, nomor HP/WA, atau username. Field `email` lama
    // tetap diterima agar integrasi yang sudah berjalan tidak rusak.
    const { email, identifier } = await request.json()
    const id = identifier ?? email

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: "Email, nomor HP/WhatsApp, atau username wajib diisi",
        },
        { status: 400 }
      )
    }

    const result = await requestPasswordReset(id)
    return NextResponse.json(result, { status: result.success ? 200 : 400 })
  } catch {
    return NextResponse.json(
      { success: false, message: "Format request tidak valid" },
      { status: 400 }
    )
  }
}