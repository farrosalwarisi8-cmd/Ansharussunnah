// src/lib/whatsapp-provider.ts
//
// Provider pengiriman WhatsApp mentah via Fonnte (https://fonnte.com).
//
// SENGAJA dipisah dari src/lib/whatsapp.ts (template + API publik), pola yang
// sama dengan email-provider.ts ← email.ts, supaya:
//   - template/pesan tidak tercampur dengan detail HTTP provider,
//   - tidak ada impor melingkar bila nanti ada worker/outbox WhatsApp.
//
// Kontrak Fonnte Send API (dokumentasi resmi):
//   POST https://api.fonnte.com/send
//   Header: Authorization: <FONNTE_TOKEN>
//   Body (multipart/form-data): target, message, countryCode (opsional)
//   Respons JSON: { status: true, ... } saat berhasil, { status: false,
//   reason/detail } saat gagal.
//
// TIDAK ada retry internal di sini: percobaan ulang diputuskan pemanggil agar
// pesan ganda tidak terjadi tanpa kontrol.

import { normalisasiNoHp, nomorHpValid } from "@/lib/kontak"

const FONNTE_URL_DEFAULT = "https://api.fonnte.com/send"

function ambilToken(): string {
  return process.env.FONNTE_TOKEN?.trim() ?? ""
}

export interface KirimWhatsappParams {
  /** Nomor tujuan; boleh format 08… / +62… / 62… */
  target: string
  message: string
}

export type HasilKirimWhatsapp =
  | { success: true; detail?: string }
  | { success: false; error: string }

/**
 * Batas waktu panggilan provider (ms). Sama seperti email: jangan biarkan
 * server action menggantung menunggu gateway, karena WhatsApp adalah jalur
 * UTAMA notifikasi pendaftaran.
 */
export const WA_PROVIDER_TIMEOUT_MS = 30_000

/**
 * Bersihkan pesan error provider SEBELUM dikembalikan ke pemanggil/log.
 * Fonnte memakai token statis di header Authorization; token itu tidak boleh
 * muncul di UI admin maupun log. Selain itu, redaksi nilai di samping kata
 * kunci sensitif (token/password/secret/key).
 */
export function sanitasiErrorWhatsapp(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : String(error ?? "Kesalahan tidak diketahui")

  let aman = raw
    .replace(/(authorization\s*[:=]\s*)\S+/gi, "$1[REDACTED]")
    .replace(
      /((?:password|passwd|token|otp|secret|apikey|api[_-]?key)\s*[:=]\s*)(\S+)/gi,
      "$1[REDACTED]"
    )

  const token = ambilToken()
  if (token.length >= 4) aman = aman.split(token).join("[REDACTED]")

  return aman.slice(0, 500)
}

/**
 * Terjemahkan alasan penolakan Fonnte menjadi pesan yang BISA DITINDAKLANJUTI
 * admin. Fonnte menjawab HTTP 200 dengan `status: false` untuk banyak kondisi
 * (perangkat belum tersambung, token salah, kuota habis), jadi tanpa pemetaan
 * ini admin hanya melihat teks mentah berbahasa Inggris dan tidak tahu bahwa
 * masalahnya ada di perangkat Fonnte — bukan di kode aplikasi.
 *
 * Alasan asli tetap ditampilkan di akhir pesan (sudah disanitasi) supaya
 * diagnosis tetap mungkin tanpa membocorkan token.
 */
export function pesanRamahErrorWhatsapp(alasan: string): string {
  const mentah = sanitasiErrorWhatsapp(alasan).trim()
  const kecil = mentah.toLowerCase()

  if (kecil.includes("disconnect") || kecil.includes("not connected")) {
    return "Perangkat WhatsApp Fonnte sedang TERPUTUS. Buka dashboard Fonnte, sambungkan ulang perangkat (pindai QR WhatsApp), lalu coba kirim lagi."
  }
  if (
    kecil.includes("invalid token") ||
    kecil.includes("token invalid") ||
    kecil.includes("token expired") ||
    kecil.includes("unauthorized")
  ) {
    return "FONNTE_TOKEN tidak valid atau sudah kedaluwarsa. Periksa kembali token di dashboard Fonnte dan environment variable server."
  }
  if (kecil.includes("quota") || kecil.includes("limit")) {
    return "Kuota pengiriman WhatsApp Fonnte habis atau terkena batas paket. Periksa paket di dashboard Fonnte."
  }

  return `Provider WhatsApp menolak pengiriman: ${mentah}`
}

/**
 * Kirim satu pesan WhatsApp lewat Fonnte. TIDAK PERNAH melempar exception:
 * kegagalan konfigurasi/jaringan/provider dikembalikan sebagai
 * `{ success: false, error }` berisi pesan aman.
 */
export async function sendWhatsappViaProvider({
  target,
  message,
}: KirimWhatsappParams): Promise<HasilKirimWhatsapp> {
  const token = ambilToken()
  if (!token) {
    return {
      success: false,
      error:
        "Konfigurasi WhatsApp belum lengkap: FONNTE_TOKEN belum di-set pada environment variable.",
    }
  }

  const nomor = normalisasiNoHp(target)
  if (!nomorHpValid(nomor)) {
    return {
      success: false,
      error: "Nomor WhatsApp tujuan tidak valid (contoh: 081234567890).",
    }
  }

  try {
    const body = new FormData()
    body.append("target", nomor)
    body.append("message", message)
    body.append("countryCode", "62")

    const response = await fetch(
      process.env.FONNTE_API_URL?.trim() || FONNTE_URL_DEFAULT,
      {
        method: "POST",
        headers: { Authorization: token },
        body,
        signal: AbortSignal.timeout(WA_PROVIDER_TIMEOUT_MS),
      }
    )

    const teks = await response.text()
    let data: Record<string, unknown> = {}
    if (teks) {
      try {
        data = JSON.parse(teks) as Record<string, unknown>
      } catch {
        // Respons non-JSON (mis. halaman error gateway) — pesannya dipakai apa
        // adanya di bawah, setelah disanitasi.
      }
    }

    if (!response.ok) {
      const alasan =
        (typeof data.reason === "string" && data.reason) ||
        (typeof data.detail === "string" && data.detail) ||
        teks ||
        `HTTP ${response.status}`
      const aman = pesanRamahErrorWhatsapp(alasan)
      console.error("WhatsApp provider error:", aman)
      return { success: false, error: aman }
    }

    if (data.status !== true) {
      const alasan =
        (typeof data.reason === "string" && data.reason) ||
        (typeof data.detail === "string" && data.detail) ||
        "Provider menolak permintaan pengiriman."
      const aman = pesanRamahErrorWhatsapp(alasan)
      console.error("WhatsApp provider menolak pesan:", aman)
      return { success: false, error: aman }
    }

    const detail =
      typeof data.detail === "string"
        ? data.detail
        : typeof data.id === "string" || typeof data.id === "number"
          ? String(data.id)
          : undefined

    return { success: true, detail }
  } catch (error: unknown) {
    const aman = sanitasiErrorWhatsapp(error)
    console.error("WhatsApp provider exception:", aman)
    return { success: false, error: aman }
  }
}
