// src/lib/kontak.ts
//
// Helper kontak wali yang dipakai BERSAMA oleh form pendaftaran, server action
// pendaftaran, approval, dan pengiriman WhatsApp.
//
// Latar belakang: pendaftaran boleh memakai No. HP/WhatsApp SAJA (email tidak
// wajib lagi). Supaya nomor yang sama tidak tercatat dalam dua format berbeda
// ("0812…" vs "62812…" vs "+62 812-…"), semua jalur menyimpan/membandingkan
// nomor dalam SATU bentuk kanonik: digit dengan kode negara tanpa tanda "+".
//
// File ini TANPA dependensi database/server-only agar aman diimpor client
// component (form) maupun server action.

/** Batas panjang nomor yang dianggap masuk akal (setelah normalisasi). */
const RE_NOMOR_HP = /^628\d{7,12}$/
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Normalisasi nomor HP/WhatsApp Indonesia ke bentuk kanonik `62…`.
 *
 * - `0812-3456-7890` → `6281234567890`
 * - `+62 812 3456 7890` → `6281234567890`
 * - `81234567890` → `6281234567890`
 * - Nomor yang tidak diawali 0/62/8 dibiarkan apa adanya (hanya digit) supaya
 *   nomor internasional non-Indonesia tidak dirusak.
 *
 * Mengembalikan string kosong bila tidak ada digit sama sekali.
 */
export function normalisasiNoHp(input: string | null | undefined): string {
  const digit = String(input ?? "").replace(/\D/g, "")
  if (!digit) return ""
  if (digit.startsWith("62")) return digit
  if (digit.startsWith("0")) return `62${digit.slice(1)}`
  if (digit.startsWith("8")) return `62${digit}`
  return digit
}

/** Apakah nomor HP/WhatsApp valid setelah dinormalisasi (format Indonesia). */
export function nomorHpValid(input: string | null | undefined): boolean {
  return RE_NOMOR_HP.test(normalisasiNoHp(input))
}

/** Normalisasi email: trim + lowercase. Kosong → string kosong. */
export function normalisasiEmail(input: string | null | undefined): string {
  return String(input ?? "").trim().toLowerCase()
}

/** Apakah email berbentuk valid. String kosong dianggap "tidak diisi". */
export function emailValid(input: string | null | undefined): boolean {
  const email = normalisasiEmail(input)
  return email === "" || RE_EMAIL.test(email)
}

/**
 * Email internal untuk akun wali yang mendaftar TANPA email.
 *
 * Supabase Auth (login password) tetap butuh identitas berbentuk email, jadi
 * akun dibuat dengan alamat internal yang tidak pernah dikirimi pesan. Wali
 * login memakai nomor HP-nya sebagai username (lihat usernameDariNoHp), bukan
 * alamat internal ini. Domain `.internal` sengaja dipakai agar tidak pernah
 * tertukar dengan alamat email sungguhan.
 */
const DOMAIN_EMAIL_INTERNAL = "sekolah.internal"

/**
 * Alamat email internal untuk akun yang didaftarkan TANPA email sungguhan
 * (mis. guru yang hanya memberi nomor HP, atau orang tua pada pendaftaran
 * manual). Bentuknya deterministic dari kunci (nama/nomor) sehingga mudah
 * ditelusuri admin, dan pemanggil WAJIB memastikan keunikannya (tambahkan
 * suffix angka bila sudah dipakai).
 */
export function emailInternalAkun(
  prefix: "guru" | "ortu",
  kunci: string
): string {
  const slug = String(kunci ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 40)
  return `${prefix}.${slug || "akun"}@${DOMAIN_EMAIL_INTERNAL}`
}

export function emailInternalWali(nomorPendaftaran: string): string {
  const bersih = nomorPendaftaran
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
  return `ortu.${bersih}@${DOMAIN_EMAIL_INTERNAL}`
}

/**
 * Apakah alamat ini email internal (bukan email sungguhan)?
 *
 * Akun wali tanpa email memakai alamat `*@sekolah.internal` sebagai identitas
 * Supabase Auth. Alamat itu TIDAK PERNAH boleh dikirimi email (tidak ada
 * mailbox-nya) — notifikasi untuk akun seperti ini harus lewat WhatsApp.
 *
 * Catatan lupa password: OTP reset HANYA dikirim lewat email (kebijakan
 * privasi), jadi akun dengan alamat internal ini tidak punya kanal OTP dan
 * tidak bisa reset mandiri — dilakukan lewat admin.
 */
export function isEmailInternal(input: string | null | undefined): boolean {
  const email = normalisasiEmail(input)
  if (!email) return false
  return email.endsWith(`@${DOMAIN_EMAIL_INTERNAL}`)
}

/**
 * Username untuk akun wali yang tidak punya email: nomor HP kanonik.
 *
 * Login menerima username, jadi wali cukup mengetik nomor HP/WA-nya di kolom
 * "Username atau Email".
 */
export function usernameDariNoHp(input: string | null | undefined): string | null {
  const noHp = normalisasiNoHp(input)
  return noHp || null
}

/**
 * Format nomor untuk DITAMPILKAN ke pengguna: `6281234567890` → `081234567890`.
 * Penyimpanan tetap memakai bentuk kanonik 62… .
 */
export function formatNoHpTampil(input: string | null | undefined): string {
  const noHp = normalisasiNoHp(input)
  if (!noHp) return ""
  return noHp.startsWith("62") ? `0${noHp.slice(2)}` : noHp
}

/** Label kontak untuk pesan/UI: utamakan nomor HP, lalu email. */
export function labelKontak(params: {
  noHp?: string | null
  email?: string | null
}): string {
  if (params.noHp) return `WhatsApp ${params.noHp}`
  if (params.email) return `email ${params.email}`
  return "kontak yang terdaftar"
}
