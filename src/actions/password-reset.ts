// src/actions/password-reset.ts
//
// Reset password mandiri untuk SEMUA akun, termasuk wali yang mendaftar tanpa
// email.
//
// Identitas yang diterima: email, username, atau No. HP/WhatsApp. Wali tanpa
// email memakai nomor HP sebagai username dan email internal
// (`*@sekolah.internal`, lihat src/lib/kontak.ts) yang tidak pernah bisa
// dikirimi pesan — karena itu OTP dikirim lewat WhatsApp lebih dulu, dan email
// hanya dipakai sebagai cadangan (lihat src/lib/notifikasi-wali.ts).

"use server"

import prisma from "@/lib/prisma"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import { createOtpWithHash, verifyOtp } from "@/lib/otp"
import {
  sendEmail,
  buildOtpEmail,
  buildPasswordDiubahEmail,
} from "@/lib/email"
import { sendOtpWhatsapp, sendPasswordDiubahWhatsapp } from "@/lib/whatsapp"
import { kirimNotifikasiWali } from "@/lib/notifikasi-wali"
import {
  emailValid,
  formatNoHpTampil,
  isEmailInternal,
  normalisasiEmail,
  normalisasiNoHp,
  nomorHpValid,
} from "@/lib/kontak"
import { rateLimitAsyncStrict, getClientIpFromHeaders } from "@/lib/rate-limit"
import type { ActionResponse } from "@/types"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"

const OTP_EXPIRY_MINUTES = parseInt(process.env.OTP_EXPIRY_MINUTES || "10")
const OTP_MAX_ATTEMPTS = parseInt(process.env.OTP_MAX_ATTEMPTS || "3")
const OTP_RESEND_COOLDOWN_SECONDS = parseInt(
  process.env.OTP_RESEND_COOLDOWN_SECONDS || "60"
)

// Batas per-IP. Diterapkan DI DALAM ACTION (bukan hanya di route API) karena
// aksi ini juga dipanggil langsung dari Server Component
// (`app/lupa-password/*`), yang tidak melewati route API. Route API tetap punya
// limiter sendiri dengan bucket berbeda — jangan disatukan menjadi satu bucket,
// jika tidak satu panggilan API akan memakai kuota dua kali.
const RATE_LIMIT_REQUEST_PER_IP = { maxRequests: 3, windowMs: 5 * 60 * 1000 }
const RATE_LIMIT_VERIFY_PER_IP = { maxRequests: 5, windowMs: 60 * 1000 }
// `resetPassword` tidak dipanggil lewat route API sama sekali, jadi tanpa
// limiter di sini endpoint ini bebas dihammer dari luar. Token hasil OTP sudah
// invalidated setelah dipakai sekali, tapi limiter tetap menahan percobaan
// berulang dari penyerang yang sempat memperoleh tokenId-nya.
const RATE_LIMIT_RESET_PER_IP = { maxRequests: 10, windowMs: 5 * 60 * 1000 }

const RE_USERNAME = /^[a-z0-9._-]{3,64}$/i

const PESAN_IDENTITAS_TIDAK_VALID =
  "Masukkan email, nomor HP/WhatsApp, atau username yang valid"

const PESAN_GENERIK =
  "Jika email, nomor HP/WhatsApp, atau username terdaftar, kode verifikasi akan dikirim dalam beberapa saat."

interface PemilikAkun {
  id: string
  email: string
  nama: string
  authId: string
  aktif: boolean
  /** Nomor HP/WA terdaftar (kanonik 62…), null bila tidak ada. */
  noHp: string | null
}

/**
 * Format waktu perubahan password untuk pesan notifikasi (selalu WIB, apa pun
 * zona waktu server-nya).
 */
function formatWaktuWib(waktu: Date): string {
  const tanggal = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(waktu)
  return `${tanggal} WIB`
}

/** Apakah input berbentuk email, nomor HP, atau username yang masuk akal. */
function identifierValid(identifier: string): boolean {
  const bersih = String(identifier ?? "").trim()
  if (!bersih) return false
  if (bersih.includes("@")) return emailValid(bersih)
  if (nomorHpValid(bersih)) return true
  return RE_USERNAME.test(bersih)
}

/**
 * Susun filter Prisma untuk mencari pemilik akun dari identitas login.
 *
 * Semua bentuk dipakai sekaligus (OR) supaya pengguna tidak perlu tahu apakah
 * akunnya terdaftar dengan email, username, atau nomor HP — persis seperti
 * kolom login.
 */
function wherePemilikAkun(identifier: string): Prisma.UserWhereInput {
  const bersih = String(identifier ?? "").trim()
  const email = normalisasiEmail(bersih)
  const noHp = nomorHpValid(bersih) ? normalisasiNoHp(bersih) : ""

  // Username disimpan lowercase dan nomor HP tersimpan kanonik 62…, sedangkan
  // pengguna biasa mengetik 08… . Kedua bentuk dicoba.
  const username = Array.from(
    new Set([bersih.toLowerCase(), ...(noHp ? [noHp] : [])])
  )

  const kemungkinan: Prisma.UserWhereInput[] = []
  if (email.includes("@")) kemungkinan.push({ email })
  kemungkinan.push({ username: { in: username } })
  if (noHp) kemungkinan.push({ orangTua: { is: { noHp } } })

  return { deleted_at: null, OR: kemungkinan }
}

/**
 * Cari pemilik akun dari identitas login. `orderBy` dibuat deterministik agar
 * permintaan OTP, verifikasi OTP, dan penyimpanan password baru selalu menyentuh
 * baris user yang sama (satu orang bisa punya beberapa baris untuk role beda).
 */
async function cariPemilikAkun(
  identifier: string
): Promise<PemilikAkun | null> {
  if (!identifierValid(identifier)) return null

  const user = await prisma.user.findFirst({
    where: wherePemilikAkun(identifier),
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      nama: true,
      authId: true,
      aktif: true,
      orangTua: { select: { noHp: true } },
    },
  })

  if (!user) return null

  return {
    id: user.id,
    email: user.email,
    nama: user.nama,
    authId: user.authId,
    aktif: user.aktif,
    // Nomor dari data wali adalah sumber utama; bila akun tidak punya baris
    // OrangTua (mis. akun staf), tidak ada tujuan WhatsApp.
    noHp: normalisasiNoHp(user.orangTua?.noHp) || null,
  }
}

export async function requestPasswordReset(
  identifier: string
): Promise<ActionResponse> {
  try {
    const ip = await getClientIpFromHeaders()
    const limiter = await rateLimitAsyncStrict(
      `request-password-reset:${ip}`,
      RATE_LIMIT_REQUEST_PER_IP
    )
    if (!limiter.success) {
      return {
        success: false,
        message:
          "Terlalu banyak permintaan. Silakan coba lagi dalam 5 menit.",
      }
    }

    if (!identifierValid(identifier)) {
      return { success: false, message: PESAN_IDENTITAS_TIDAK_VALID }
    }

    const user = await cariPemilikAkun(identifier)

    // ✅ Respons generik: tidak mengungkap apakah identitas terdaftar.
    const genericSuccessResponse = { success: true, message: PESAN_GENERIK }

    if (!user || !user.aktif) {
      return genericSuccessResponse
    }

    // Rate Limit Check
    const recentToken = await prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        digunakan: false,
        createdAt: {
          gte: new Date(Date.now() - OTP_RESEND_COOLDOWN_SECONDS * 1000),
        },
      },
      orderBy: { createdAt: "desc" },
    })

    if (recentToken) {
      // Jangan ungkap bahwa identitas terdaftar — balas dengan respons generik
      // yang identik dengan kasus identitas tidak dikenal (anti-enumeration).
      return genericSuccessResponse
    }

    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, digunakan: false },
      data: { digunakan: true },
    })

    const { plainOtp, hashedOtp } = await createOtpWithHash()
    const expiredAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000)

    const tokenBaru = await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        kodeOtpHash: hashedOtp,
        expiredAt,
        digunakan: false,
        jumlahGagal: 0,
      },
    })

    // Kanal: dikirim ke WHATSAPP dan EMAIL SEKALIGUS (paralel) bila keduanya
    // tersedia. Alamat internal `*@sekolah.internal` TIDAK PERNAH dikirimi email
    // karena tidak ada mailbox-nya — percobaan kirim ke sana hanya membuang kuota
    // provider. Untuk akun tanpa email sungguhan (hanya HP terdaftar), OTP tetap
    // terkirim lewat WhatsApp.
    const emailTujuan = isEmailInternal(user.email)
      ? null
      : normalisasiEmail(user.email)
    const noHpTujuan = user.noHp

    const hasilKirim = await kirimNotifikasiWali({
      noHp: noHpTujuan,
      email: emailTujuan,
      kirimWhatsapp: noHpTujuan
        ? () =>
            sendOtpWhatsapp({
              noHp: noHpTujuan,
              nama: user.nama,
              kodeOtp: plainOtp,
              expiryMinutes: OTP_EXPIRY_MINUTES,
              // Satu token OTP hanya menghasilkan satu pesan WA.
              idempotencyKey: `reset-otp-wa:${tokenBaru.id}`,
            })
        : undefined,
      kirimEmail: emailTujuan
        ? () =>
            sendEmail({
              to: emailTujuan,
              jenisEmail: "reset_password",
              // Satu email OTP per token — retry event tidak menumpuk OTP baru.
              idempotencyKey: `reset-otp:${tokenBaru.id}`,
              subject: "Kode Verifikasi Reset Password",
              html: buildOtpEmail({
                nama: user.nama,
                kodeOtp: plainOtp,
                expiryMinutes: OTP_EXPIRY_MINUTES,
              }),
            })
        : undefined,
    })

    if (!hasilKirim.terkirim) {
      // Tidak ada kanal yang berhasil: token dibatalkan supaya tidak ada kode
      // "hidup" yang tidak pernah diterima pemilik akun.
      await prisma.passwordResetToken.update({
        where: { id: tokenBaru.id },
        data: { digunakan: true },
      })
      console.error("OTP reset password gagal dikirim:", hasilKirim.error)
    }

    return genericSuccessResponse
  } catch (error: unknown) {
    console.error("Error requestPasswordReset:", error)
    return {
      success: false,
      message: "Gagal mengirimkan kode verifikasi.",
    }
  }
}

export async function verifyResetOtp(
  identifier: string,
  otp: string
): Promise<ActionResponse<{ resetToken: string }>> {
  try {
    const ip = await getClientIpFromHeaders()
    const limiter = await rateLimitAsyncStrict(
      `verify-reset-otp:${ip}`,
      RATE_LIMIT_VERIFY_PER_IP
    )
    if (!limiter.success) {
      return {
        success: false,
        message: "Terlalu banyak percobaan. Silakan coba lagi dalam 1 menit.",
      }
    }

    if (!otp || !/^\d{6}$/.test(otp)) {
      return { success: false, message: "Kode OTP harus berupa 6 digit angka" }
    }

    const user = await cariPemilikAkun(identifier)

    if (!user) {
      return { success: false, message: "Kode verifikasi tidak valid" }
    }

    const token = await prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        digunakan: false,
        expiredAt: { gte: new Date() },
      },
      orderBy: { createdAt: "desc" },
    })

    if (!token) {
      return {
        success: false,
        message: "Kode verifikasi tidak valid atau sudah kedaluwarsa",
      }
    }

    // anti-brute force lockout
    if (token.jumlahGagal >= OTP_MAX_ATTEMPTS) {
      await prisma.passwordResetToken.update({
        where: { id: token.id },
        data: { digunakan: true },
      })
      return {
        success: false,
        message: "Kode verifikasi tidak valid atau sudah kedaluwarsa",
      }
    }

    const isValid = await verifyOtp(otp, token.kodeOtpHash)

    if (!isValid) {
      await prisma.passwordResetToken.update({
        where: { id: token.id },
        data: { jumlahGagal: { increment: 1 } },
      })

      return {
        success: false,
        message: "Kode verifikasi tidak valid atau sudah kedaluwarsa",
      }
    }

    return {
      success: true,
      message: "Verifikasi kode berhasil",
      data: { resetToken: token.id },
    }
  } catch (error: unknown) {
    console.error("Error verifyResetOtp:", error)
    return { success: false, message: "Gagal memproses verifikasi OTP" }
  }
}

export async function resetPassword(
  identifier: string,
  resetTokenId: string,
  newPassword: string,
  confirmPassword: string
): Promise<ActionResponse> {
  try {
    const ip = await getClientIpFromHeaders()
    const limiter = await rateLimitAsyncStrict(
      `reset-password:${ip}`,
      RATE_LIMIT_RESET_PER_IP
    )
    if (!limiter.success) {
      return {
        success: false,
        message:
          "Terlalu banyak percobaan. Silakan coba lagi dalam 5 menit.",
      }
    }

    if (newPassword.length < 8) {
      return { success: false, message: "Password minimal harus 8 karakter" }
    }

    if (!/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return {
        success: false,
        message: "Password harus mengandung kombinasi huruf dan angka",
      }
    }

    if (newPassword !== confirmPassword) {
      return { success: false, message: "Konfirmasi password baru tidak cocok" }
    }

    const user = await cariPemilikAkun(identifier)

    if (!user) {
      return { success: false, message: "Token reset tidak valid" }
    }

    const supabaseAdmin = createSupabaseAdmin()

    const claimed = await prisma.passwordResetToken.updateMany({
      where: {
        id: resetTokenId,
        userId: user.id,
        digunakan: false,
        expiredAt: { gte: new Date() },
      },
      data: { digunakan: true },
    })

    if (claimed.count === 0) {
      return {
        success: false,
        message: "Token reset tidak valid atau sudah kedaluwarsa",
      }
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      user.authId,
      { password: newPassword }
    )

    if (updateError) {
      console.error("Password reset updateUserById gagal:", updateError.message)
      return {
        success: false,
        message: "Gagal memperbarui password. Silakan coba lagi nanti.",
      }
    }

    // Invalidate semua session aktif (global sign-out)
    await supabaseAdmin.auth.admin.signOut(user.authId)

    await prisma.$transaction(
      async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, digunakan: false },
          data: { digunakan: true },
        })

        await tx.user.updateMany({
          where: { authId: user.authId },
          data: {
            mustChangePassword: false,
            lastPasswordChange: new Date(),
          },
        })
      },
      { timeout: 8000, maxWait: 3000 }
    )

    // Revalidate layout agar mustChangePassword guard di sisi klien ikut ter-update
    revalidatePath("/", "layout")

    // Notifikasi keamanan (best-effort): password SUDAH tersimpan, jadi
    // kegagalan salah satu kanal tidak boleh mengubah hasil reset menjadi error.
    // Dikirim ke WHATSAPP dan EMAIL SEKALIGUS (paralel) bila tersedia.
    const emailNotifikasi = isEmailInternal(user.email)
      ? null
      : normalisasiEmail(user.email)
    const identitasNotifikasi = user.noHp
      ? formatNoHpTampil(user.noHp)
      : emailNotifikasi ?? user.email
    const waktuNotifikasi = formatWaktuWib(new Date())

    const hasilNotifikasi = await kirimNotifikasiWali({
      noHp: user.noHp,
      email: emailNotifikasi,
      kirimWhatsapp: user.noHp
        ? () =>
            sendPasswordDiubahWhatsapp({
              noHp: user.noHp!,
              nama: user.nama,
              identitasLogin: identitasNotifikasi,
              waktu: waktuNotifikasi,
              // Satu token reset hanya menghasilkan satu notifikasi, walaupun
              // fungsi ini dipanggil ulang dengan token yang sama.
              idempotencyKey: `wa-password-diubah:${resetTokenId}`,
            })
        : undefined,
      kirimEmail: emailNotifikasi
        ? () =>
            sendEmail({
              to: emailNotifikasi,
              jenisEmail: "password_diubah",
              idempotencyKey: `password-diubah:${resetTokenId}`,
              subject: "Password Akun Anda Berhasil Diubah",
              html: buildPasswordDiubahEmail({
                nama: user.nama,
                identitasLogin: identitasNotifikasi,
                waktu: waktuNotifikasi,
              }),
            })
        : undefined,
    })

    if (!hasilNotifikasi.terkirim) {
      console.error(
        "Notifikasi password diubah gagal dikirim:",
        hasilNotifikasi.error
      )
    }

    return {
      success: true,
      message: "Password berhasil diubah. Silakan login kembali.",
    }
  } catch (error: unknown) {
    console.error("Error resetPassword:", error)
    return {
      success: false,
      message: "Gagal menyetel password baru.",
    }
  }
}
