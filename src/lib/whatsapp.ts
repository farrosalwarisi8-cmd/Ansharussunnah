// src/lib/whatsapp.ts
//
// Template pesan WhatsApp + API pengiriman tingkat tinggi (Fonnte).
//
// WhatsApp adalah KANAL UTAMA notifikasi pendaftaran: orang tua/wali jauh lebih
// cepat membaca WA daripada email. Email tetap dipakai sebagai cadangan bila
// nomor HP tidak diisi atau pengiriman WA gagal (lihat
// src/lib/notifikasi-wali.ts).
//
// Kontrak keamanan:
//   - `sendWhatsapp` tidak pernah melempar exception; kegagalan dikembalikan
//     sebagai `{ success: false, error }` yang aman ditampilkan.
//   - `idempotencyKey` mencegah pesan ganda untuk event yang sama dalam satu
//     instance proses (pola sama dengan src/lib/email.ts).
//   - Token Fonnte tidak pernah ikut di pesan maupun log (lihat
//     whatsapp-provider.ts).

import {
  sendWhatsappViaProvider,
  sanitasiErrorWhatsapp,
} from "@/lib/whatsapp-provider"

export interface SendWhatsappParams {
  target: string
  message: string
  /** Kunci idempotency event (opsional). */
  idempotencyKey?: string
}

export type HasilSendWhatsapp =
  | { success: true; detail?: string }
  | { success: false; error: string }

/** TTL guard idempotency intra-instance (ms). */
const DEDUPE_TTL_MS = 15 * 60 * 1000
/** Batas jumlah kunci idempotency yang diingat di memori. */
const DEDUPE_MAX = 500
const riwayatKirim = new Map<string, number>()

function catatTerkirim(idempotencyKey: string): void {
  if (riwayatKirim.size >= DEDUPE_MAX) {
    const tertua = riwayatKirim.keys().next().value
    if (tertua !== undefined) riwayatKirim.delete(tertua)
  }
  riwayatKirim.set(idempotencyKey, Date.now())
}

/** Reset guard idempotency — untuk unit test. */
export function resetRiwayatIdempotencyWhatsapp(): void {
  riwayatKirim.clear()
}

/**
 * Kirim WhatsApp lewat Fonnte dan tunggu hasilnya. Tidak pernah melempar.
 * `success: true` berarti provider menerima pesan (bukan sekadar "dipanggil").
 */
export async function sendWhatsapp({
  target,
  message,
  idempotencyKey,
}: SendWhatsappParams): Promise<HasilSendWhatsapp> {
  if (idempotencyKey) {
    const terakhir = riwayatKirim.get(idempotencyKey)
    if (terakhir !== undefined && Date.now() - terakhir < DEDUPE_TTL_MS) {
      return { success: true }
    }
  }

  try {
    const hasil = await sendWhatsappViaProvider({ target, message })
    if (!hasil.success) {
      return { success: false, error: hasil.error }
    }
    if (idempotencyKey) catatTerkirim(idempotencyKey)
    return { success: true, detail: hasil.detail }
  } catch (error: unknown) {
    console.error("WhatsApp gagal dikirim:", sanitasiErrorWhatsapp(error))
    return {
      success: false,
      error:
        "Pengiriman WhatsApp gagal. Silakan coba lagi atau periksa konfigurasi FONNTE_TOKEN.",
    }
  }
}

function getBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://anshorussunnah.com").replace(
    /\/+$/,
    ""
  )
}

function rupiah(n: number): string {
  return "Rp " + n.toLocaleString("id-ID")
}

/** Daftar ulang 0 berarti GRATIS — jangan tampilkan "Rp 0" yang membingungkan. */
function rupiahAtauGratis(n: number): string {
  return n > 0 ? rupiah(n) : "Gratis"
}

// ============================================================
// Template: pendaftaran berhasil dibuat
// ============================================================

export function buildPendaftaranBerhasilWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  jenjangNama: string
  /** Tahap 1 — satu-satunya nominal yang diminta saat mendaftar. */
  biayaPendaftaran: number
  /** Tahap 2 (informasi saja, dibayar setelah LULUS). */
  biayaDaftarUlang?: number
  biayaUangGedung?: number
  biayaSarpras?: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
  sudahUploadKartuKeluarga: boolean
  sudahUploadAkteLahir: boolean
  sudahUploadPasFoto: boolean
}): string {
  // Aturan bisnis: pesan "pendaftaran dibuat" HANYA menagih biaya pendaftaran.
  // Uang gedung, sarpras, dan daftar ulang adalah tahap 2 dan baru ditagih
  // setelah calon santri dinyatakan LULUS.
  const total = params.biayaPendaftaran
  const totalTahap2 =
    (params.biayaDaftarUlang ?? 0) +
    (params.biayaUangGedung ?? 0) +
    (params.biayaSarpras ?? 0)
  const url = `${getBaseUrl()}/pendaftaran/sukses?nomor=${encodeURIComponent(
    params.nomorPendaftaran
  )}`
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  const ceklis = (label: string, selesai: boolean) =>
    `${selesai ? "✅" : "⬜"} ${label}`

  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",

    `Pendaftaran *${params.namaSiswa}* (${params.jenjangNama}) sudah tercatat dengan nomor:`,
    `*${params.nomorPendaftaran}*`,
    "Simpan nomor ini — dipakai sebagai keterangan transfer dan untuk cek status.",

    "━━━━━━━━━━━━━━",
    "*YANG WAJIB DILENGKAPI SEKARANG*",
    `1) Transfer *PEMBAYARAN TAHAP 1 — Biaya Pendaftaran*: *${rupiah(total)}*`,
    `   ${params.bankNama} ${params.bankNoRekening}`,
    `   a.n. ${params.bankAtasNama}`,
    `   Keterangan transfer: ${params.nomorPendaftaran}`,
    "2) Upload bukti transfer + dokumen pendukung",
    `   ${url}`,

    "Catatan: biaya daftar ulang, uang gedung, dan sarana prasarana (tahap 2)" +
      (totalTahap2 > 0 ? ` sekitar *${rupiah(totalTahap2)}*` : "") +
      " TIDAK dibayar sekarang. Biaya itu baru dibayar SETELAH calon santri dinyatakan LULUS seleksi.",

    "Status berkas:",
    ceklis("Kartu Keluarga (KK)", params.sudahUploadKartuKeluarga),
    ceklis("Akta Lahir", params.sudahUploadAkteLahir),
    ceklis("Pas Foto", params.sudahUploadPasFoto),

    "Pendaftaran baru bisa diverifikasi admin setelah pembayaran & dokumen lengkap.",
    `Butuh bantuan? Chat admin: https://wa.me/${waAdmin}`,

    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: pendaftaran ditolak
// ============================================================

export function buildPendaftaranDitolakWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  alasanPenolakan: string
  catatanAdmin: string | null
  kontakWa: string
  /** Bila diisi, pesan menyebut tahap pembayaran yang ditolak. */
  tahapPembayaran?: "TAHAP_1" | "TAHAP_2"
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  const labelTahap =
    params.tahapPembayaran === "TAHAP_2"
      ? "pembayaran *tahap 2* (daftar ulang, uang gedung, sarpras)"
      : params.tahapPembayaran === "TAHAP_1"
        ? "pembayaran *tahap 1* (biaya pendaftaran)"
        : null
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",

    labelTahap
      ? `Bukti ${labelTahap} untuk *${params.namaSiswa}* (${params.nomorPendaftaran}) *belum dapat kami terima*.`
      : `Pendaftaran *${params.namaSiswa}* (${params.nomorPendaftaran}) *belum dapat diterima* pada gelombang ini.`,

    "Alasan penolakan:",
    `"${params.alasanPenolakan}"`,
    ...(params.catatanAdmin ? ["", "Catatan admin:", params.catatanAdmin] : []),

    "Yang bisa dilakukan:",
    "1) Perbaiki berkas/data yang kurang sesuai.",
    `2) Daftar ulang atau hubungi admin: ${getBaseUrl()}/pendaftaran`,
    `3) Tanya langsung ke admin: https://wa.me/${waAdmin}`,

    "Tidak ada akun login baru yang dibuat untuk pendaftaran ini.",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: kredensial akun (dikirim setelah DITERIMA)
// ============================================================

export function buildKredensialWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  /** Identitas login wali: email bila ada, atau nomor HP/WA. */
  identitasLoginWali: string
  /** Password wali; undefined bila akun lama dipakai ulang (tidak ada password baru). */
  passwordOrangTua?: string
  emailSiswa: string
  passwordSiswa: string
}): string {
  const akunWali = params.passwordOrangTua
    ? [
        "Login wali:",
        `  • ${params.identitasLoginWali}`,
        `  • Password: ${params.passwordOrangTua}`,
      ]
    : [
        "Akun wali Anda sudah ada sebelumnya — tetap gunakan password yang lama:",
        `  • ${params.identitasLoginWali}`,
      ]

  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",

    `Pendaftaran *${params.namaSiswa}* (${params.nomorPendaftaran}) telah *DITERIMA*.`,
    "Berikut akun login yang bisa dipakai:",

    "━━━━━━━━━━━━━━",
    ...akunWali,
    "",
    "Login siswa:",
    `  • ${params.emailSiswa}`,
    `  • Password: ${params.passwordSiswa}`,

    "━━━━━━━━━━━━━━",
    `Buka dashboard: ${getBaseUrl()}/login`,
    "Kolom login menerima username, email, atau nomor HP/WA.",
    "Saat pertama kali login, password akan diminta diganti.",

    "⚠️ Jangan bagikan password ini ke siapa pun.",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: kredensial akun guru
// ============================================================
//
// Guru bisa didaftarkan admin hanya dengan nomor HP/WA (tanpa email). Supaya
// kredensial login tetap sampai, WA dipakai sebagai kanal utama; email (bila
// diisi) menjadi cadangan di sisi pemanggil (src/actions/guru.ts).

export function buildKredensialGuruWhatsapp(params: {
  nama: string
  /** Identitas login: email, atau nomor HP tampil (08…) bila guru tanpa email. */
  identitasLogin: string
  /** Email login (opsional — kosong untuk guru yang didaftarkan tanpa email). */
  email?: string
  password: string
}): string {
  return [
    "Assalamu'alaikum, Ustadz/Ustadzah *" + params.nama + "*.",

    "Akun guru LMS Anshorussunnah Anda sudah dibuat.",

    "━━━━━━━━━━━━━━",
    `Login: ${params.identitasLogin}`,
    ...(params.email && params.email !== params.identitasLogin
      ? [`Email: ${params.email}`]
      : []),
    `Password: ${params.password}`,
    "━━━━━━━━━━━━━━",

    `Buka dashboard: ${getBaseUrl()}/login`,
    "Kolom login menerima email, username, atau nomor HP/WA.",
    "Saat pertama kali login, password akan diminta diganti.",

    "⚠️ Jangan bagikan password ini ke siapa pun.",
    "Wassalamu'alaikum.",
    "— Panitia Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: kredensial akun hasil DAFTAR MANUAL (admin)
// ============================================================
//
// Pendaftaran manual tidak lewat alur publik, jadi tidak ada nomor
// pendaftaran. Kredensial tetap dikirim ke wali lewat WA agar admin tidak
// perlu menyalin password secara manual dari layar.

export function buildKredensialManualWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  kelasNama?: string | null
  /** Identitas login wali: email, atau nomor HP tampil (08…). */
  identitasLoginWali: string
  /** Password wali; undefined bila akun lama dipakai ulang. */
  passwordOrangTua?: string
  emailSiswa: string
  passwordSiswa: string
}): string {
  const akunWali = params.passwordOrangTua
    ? [
        "Login wali:",
        `  • ${params.identitasLoginWali}`,
        `  • Password: ${params.passwordOrangTua}`,
      ]
    : [
        "Akun wali Anda sudah ada sebelumnya — tetap gunakan password yang lama:",
        `  • ${params.identitasLoginWali}`,
      ]

  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",

    `Akun santri *${params.namaSiswa}*${params.kelasNama ? ` (${params.kelasNama})` : ""} sudah didaftarkan oleh admin sekolah.`,
    "Berikut akun login yang bisa dipakai:",

    "━━━━━━━━━━━━━━",
    ...akunWali,
    "",
    "Login siswa:",
    `  • ${params.emailSiswa}`,
    `  • Password: ${params.passwordSiswa}`,

    "━━━━━━━━━━━━━━",
    `Buka dashboard: ${getBaseUrl()}/login`,
    "Kolom login menerima email, username, atau nomor HP/WA.",
    "Saat pertama kali login, password akan diminta diganti.",

    "⚠️ Jangan bagikan password ini ke siapa pun.",
    "Wassalamu'alaikum.",
    "— Panitia Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: pengingat pendaftaran TERTAHAN (belum selesai)
// ============================================================
//
// Dipakai ketika pendaftaran sudah dibuat tetapi wali belum menyelesaikan
// pembayaran/unggah berkas sehingga berkas berhenti di antrean (terjeda).
// Pesan menyebutkan apa saja yang belum lengkap supaya wali tidak perlu
// menebak, plus rekening & tautan unggah.

export function buildPengingatPendaftaranWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  jenjangNama?: string | null
  /** Label berkas/step yang masih kurang, mis. "Bukti transfer", "Kartu Keluarga (KK)". */
  belumLengkap: string[]
  totalBiaya: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  const belum = params.belumLengkap.length > 0 ? params.belumLengkap : ["Kelengkapan berkas pendaftaran"]

  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",

    `Pendaftaran *${params.namaSiswa}*${params.jenjangNama ? ` (${params.jenjangNama})` : ""} dengan nomor *${params.nomorPendaftaran}* masih *TERTAHAN* karena belum lengkap.`,

    "Yang belum kami terima:",
    ...belum.map((item) => `⬜ ${item}`),

    params.totalBiaya > 0
      ? [
          "━━━━━━━━━━━━━━",
          `Total biaya: *${rupiah(params.totalBiaya)}*`,
          `${params.bankNama} ${params.bankNoRekening}`,
          `a.n. ${params.bankAtasNama}`,
          `Keterangan transfer: ${params.nomorPendaftaran}`,
        ].join("\n")
      : "",

    "Lengkapi di sini:",
    `${getBaseUrl()}/pendaftaran/${encodeURIComponent(params.nomorPendaftaran)}/upload-bukti`,
    `${getBaseUrl()}/pendaftaran/${encodeURIComponent(params.nomorPendaftaran)}/upload-dokumen`,

    "Pendaftaran hanya bisa diverifikasi panitia setelah pembayaran & berkas lengkap.",
    `Butuh bantuan? Chat admin: https://wa.me/${waAdmin}`,

    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ]
    .filter((baris) => baris !== "")
    .join("\n")
}

// ============================================================
// Template: tagihan SPP diterbitkan
// ============================================================

export function buildTagihanSppWhatsapp(params: {
  namaSiswa: string
  /** Mis. "September 2026". */
  bulanLabel: string
  nominal: number
  /** Jatuh tempo yang sudah diformat, mis. "10 September 2026". */
  jatuhTempo: string
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
}): string {
  return [
    "Assalamu'alaikum, Bapak/Ibu wali dari *" + params.namaSiswa + "*.",

    `Tagihan *SPP ${params.bulanLabel}* sudah diterbitkan.`,
    `Nominal: *${rupiah(params.nominal)}*`,
    `Jatuh tempo: ${params.jatuhTempo}`,

    "Pembayaran melalui:",
    `${params.bankNama} ${params.bankNoRekening}`,
    `a.n. ${params.bankAtasNama}`,

    "Setelah transfer, unggah bukti pembayaran di dashboard agar admin dapat memverifikasi:",
    `${getBaseUrl()}/dashboard/tagihan`,

    "Terima kasih.",
    "— Bagian Keuangan Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Template: pembayaran SPP dikonfirmasi (lunas / sebagian)
// ============================================================

export function buildPembayaranSppWhatsapp(params: {
  namaSiswa: string
  bulanLabel: string
  nominalDibayar: number
  totalTerbayar: number
  sisaTunggakan: number
  /** true = tagihan dinyatakan LUNAS oleh admin. */
  lunas: boolean
  /** Waktu verifikasi yang sudah diformat. */
  waktu: string
}): string {
  return [
    "Assalamu'alaikum, Bapak/Ibu wali dari *" + params.namaSiswa + "*.",

    `Pembayaran *SPP ${params.bulanLabel}* sudah *diverifikasi* oleh bagian keuangan.`,
    `Pembayaran diterima: *${rupiah(params.nominalDibayar)}*`,
    `Total terbayar: ${rupiah(params.totalTerbayar)}`,

    params.lunas
      ? "Status tagihan: *LUNAS* ✅"
      : `Status tagihan: *DIBAYAR SEBAGIAN* — sisa tunggakan *${rupiah(params.sisaTunggakan)}*.`,

    `Waktu verifikasi: ${params.waktu}`,

    "Rincian pembayaran bisa dilihat di dashboard:",
    `${getBaseUrl()}/dashboard/tagihan`,

    "Jazakumullahu khairan.",
    "— Bagian Keuangan Anshorussunnah",
  ]
    .filter((baris) => baris !== "")
    .join("\n")
}

// ============================================================
// Template: password berhasil diubah (notifikasi keamanan)
// ============================================================
//
// Dikirim SETELAH password benar-benar tersimpan. Fungsinya bukan konfirmasi
// permintaan, melainkan deteksi penyalahgunaan: kalau pemilik akun tidak
// merasa mengganti password, dia tahu saat itu juga dan bisa menghubungi admin.
// Karena itu pesan ini menyebut waktu perubahan dan menegaskan bahwa semua
// sesi lama sudah dikeluarkan.

export function buildPasswordDiubahWhatsapp(params: {
  nama: string
  /** Identitas yang dipakai login: nomor HP tampil (08…) atau email. */
  identitasLogin: string
  /** Waktu perubahan yang sudah diformat, mis. "21 Oktober 2026, 14.05 WIB". */
  waktu: string
}): string {
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.nama + "*.",

    "Password akun LMS Anshorussunnah Anda *berhasil diubah*.",
    `  • Akun: ${params.identitasLogin}`,
    `  • Waktu: ${params.waktu}`,

    "Semua sesi login lama sudah dikeluarkan, jadi Anda perlu login ulang memakai password baru.",

    "⚠️ Jika Anda *TIDAK* melakukan perubahan ini, segera hubungi admin sekolah — akun Anda mungkin diakses pihak lain.",
    "— Panitia Anshorussunnah",
  ].join("\n")
}

// ============================================================
// Pengiriman + template (dipanggil server action)
// ============================================================

export async function sendPendaftaranBerhasilWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  jenjangNama: string
  nomorPendaftaran: string
  biayaPendaftaran: number
  biayaUangGedung: number
  biayaSarpras: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
  sudahUploadKartuKeluarga: boolean
  sudahUploadAkteLahir: boolean
  sudahUploadPasFoto: boolean
}) {
  const { noHpOrangTua, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey: `wa-pendaftaran-berhasil:${params.nomorPendaftaran}`,
    message: buildPendaftaranBerhasilWhatsapp(rest),
  })
}

export async function sendPendaftaranDitolakWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  alasanPenolakan: string
  catatanAdmin: string | null
  kontakWa: string
  tahapPembayaran?: "TAHAP_1" | "TAHAP_2"
  /** Diisi untuk penolakan per bukti; memisahkan kunci idempotency per tahap. */
  buktiId?: string
}) {
  const { noHpOrangTua, buktiId, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey: buktiId
      ? `wa-pembayaran-ditolak:${params.nomorPendaftaran}:${buktiId}`
      : `wa-pendaftaran-ditolak:${params.nomorPendaftaran}`,
    message: buildPendaftaranDitolakWhatsapp(rest),
  })
}

export async function sendPasswordDiubahWhatsapp(params: {
  noHp: string
  nama: string
  identitasLogin: string
  waktu: string
  idempotencyKey: string
}) {
  const { noHp, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHp,
    idempotencyKey,
    message: buildPasswordDiubahWhatsapp(rest),
  })
}

export async function sendKredensialGuruWhatsapp(params: {
  noHp: string
  nama: string
  identitasLogin: string
  email?: string
  password: string
  /** Kunci idempotency — satu akun guru hanya dikirimi satu kali. */
  idempotencyKey: string
}) {
  const { noHp, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHp,
    idempotencyKey,
    message: buildKredensialGuruWhatsapp(rest),
  })
}

export async function sendKredensialManualWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  kelasNama?: string | null
  identitasLoginWali: string
  passwordOrangTua?: string
  emailSiswa: string
  passwordSiswa: string
  /** Kunci idempotency — satu siswa manual hanya dikirimi satu kali. */
  idempotencyKey: string
}) {
  const { noHpOrangTua, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey,
    message: buildKredensialManualWhatsapp(rest),
  })
}

export async function sendPengingatPendaftaranWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  jenjangNama?: string | null
  belumLengkap: string[]
  totalBiaya: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
  /** Kunci idempotency — satu pengingat per pendaftaran per periode. */
  idempotencyKey: string
}) {
  const { noHpOrangTua, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey,
    message: buildPengingatPendaftaranWhatsapp(rest),
  })
}

export async function sendTagihanSppWhatsapp(params: {
  noHp: string
  namaSiswa: string
  bulanLabel: string
  nominal: number
  jatuhTempo: string
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  /** Kunci idempotency — satu tagihan per periode per penerima. */
  idempotencyKey: string
}) {
  const { noHp, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHp,
    idempotencyKey,
    message: buildTagihanSppWhatsapp(rest),
  })
}

export async function sendPembayaranSppWhatsapp(params: {
  noHp: string
  namaSiswa: string
  bulanLabel: string
  nominalDibayar: number
  totalTerbayar: number
  sisaTunggakan: number
  lunas: boolean
  waktu: string
  /** Kunci idempotency — satu pembayaran hanya dikabarkan sekali. */
  idempotencyKey: string
}) {
  const { noHp, idempotencyKey, ...rest } = params
  return sendWhatsapp({
    target: noHp,
    idempotencyKey,
    message: buildPembayaranSppWhatsapp(rest),
  })
}

export async function sendKredensialWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  identitasLoginWali: string
  passwordOrangTua?: string
  emailSiswa: string
  passwordSiswa: string
}) {
  const { noHpOrangTua, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey: `wa-kredensial:${params.nomorPendaftaran}`,
    message: buildKredensialWhatsapp(rest),
  })
}

// ============================================================
// Template: pembayaran PPDB dua tahap
// ============================================================
//
// Aturan isi pesan (jangan dilanggar tanpa mengubah alur):
//   - pesan pembayaran tahap 1 HANYA menyebut biaya pendaftaran;
//   - pesan kelulusan menyebut daftar ulang + uang gedung + sarpras;
//   - pesan penolakan menyebut tahap mana yang ditolak.

/** Pembayaran tahap 1 (biaya pendaftaran) diterima — pendaftar masuk antrean seleksi. */
export function buildPembayaranTahap1DiterimaWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",
    "",
    `Pembayaran *tahap 1 (biaya pendaftaran)* untuk *${params.namaSiswa}* sudah kami terima dan verifikasi.`,
    `Nomor pendaftaran: *${params.nomorPendaftaran}*`,
    "",
    "Pendaftaran sekarang masuk *antrean seleksi panitia*.",
    "Belum ada pembayaran lain yang perlu dilakukan. Bila calon santri dinyatakan LULUS, kami akan mengirim rincian biaya daftar ulang, uang gedung, dan sarana prasarana.",
    "",
    `Tanya status? Chat admin: https://wa.me/${waAdmin}`,
    "",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

/** Pengumuman LULUS seleksi: membuka tahap 2. */
export function buildKelulusanWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  jenjangNama: string
  biayaDaftarUlang: number
  biayaUangGedung: number
  biayaSarpras: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  const total =
    params.biayaDaftarUlang + params.biayaUangGedung + params.biayaSarpras
  const url = `${getBaseUrl()}/pendaftaran/sukses?nomor=${encodeURIComponent(
    params.nomorPendaftaran
  )}`
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",
    "",
    `Alhamdulillah. *${params.namaSiswa}* (${params.jenjangNama}) dinyatakan *LULUS* seleksi penerimaan santri baru.`,
    `Nomor pendaftaran: *${params.nomorPendaftaran}*`,
    "",
    "━━━━━━━━━━━━━━",
    "*PEMBAYARAN TAHAP 2 — DAFTAR ULANG*",
    `Daftar ulang: *${rupiahAtauGratis(params.biayaDaftarUlang)}*`,
    `Uang gedung: *${rupiah(params.biayaUangGedung)}*`,
    `Sarana prasarana: *${rupiah(params.biayaSarpras)}*`,
    `*Total tahap 2: ${rupiah(total)}*`,
    "",
    "Transfer ke:",
    `${params.bankNama} ${params.bankNoRekening}`,
    `a.n. ${params.bankAtasNama}`,
    `Keterangan: ${params.nomorPendaftaran}-TAHAP2`,
    "",
    "Setelah transfer, unggah SATU bukti pembayaran tahap 2 di:",
    url,
    "",
    "Akun wali dan santri baru kami kirim SETELAH pembayaran tahap 2 diverifikasi panitia.",
    `Butuh bantuan? Chat admin: https://wa.me/${waAdmin}`,
    "",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

/** Pembayaran tahap 2 diterima — penerimaan final. */
export function buildPembayaranTahap2DiterimaWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  /** true = akun & kredensial sudah dibuat pada proses yang sama. */
  akunSudahDibuat: boolean
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",
    "",
    `Pembayaran *tahap 2* (daftar ulang, uang gedung, dan sarana prasarana) untuk *${params.namaSiswa}* sudah kami terima dan verifikasi.`,
    `Nomor pendaftaran: *${params.nomorPendaftaran}*`,
    "",
    "Pendaftaran dinyatakan *DITERIMA*.",
    params.akunSudahDibuat
      ? "Kredensial akun wali dan santri dikirim terpisah di pesan berikutnya."
      : "Kredensial akun akan dikirim setelah panitia menyelesaikan penerimaan final.",
    "",
    `Butuh bantuan? Chat admin: https://wa.me/${waAdmin}`,
    "",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

export async function sendPembayaranTahap1DiterimaWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  buktiId: string
}) {
  const { noHpOrangTua, buktiId, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    // Satu event per bukti: verifikasi ulang bukti lain tidak ter-dedupe.
    idempotencyKey: `wa-pembayaran-tahap-1-diterima:${params.nomorPendaftaran}:${buktiId}`,
    message: buildPembayaranTahap1DiterimaWhatsapp(rest),
  })
}

export async function sendKelulusanWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  jenjangNama: string
  biayaDaftarUlang: number
  biayaUangGedung: number
  biayaSarpras: number
  bankNama: string
  bankNoRekening: string
  bankAtasNama: string
  kontakWa: string
}) {
  const { noHpOrangTua, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey: `wa-lulus:${params.nomorPendaftaran}`,
    message: buildKelulusanWhatsapp(rest),
  })
}

export async function sendPembayaranTahap2DiterimaWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  buktiId: string
  akunSudahDibuat: boolean
}) {
  const { noHpOrangTua, buktiId, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    idempotencyKey: `wa-pembayaran-tahap-2-diterima:${params.nomorPendaftaran}:${buktiId}`,
    message: buildPembayaranTahap2DiterimaWhatsapp(rest),
  })
}

/** Token akses pendaftaran diterbitkan ulang oleh panitia. Token lama langsung tidak berlaku. */
export function buildTokenBaruWhatsapp(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  tokenBaru: string
  kontakWa: string
}): string {
  const waAdmin = params.kontakWa.replace(/\D/g, "")
  const url = `${getBaseUrl()}/pendaftaran/sukses?nomor=${encodeURIComponent(
    params.nomorPendaftaran
  )}`
  return [
    "Assalamu'alaikum, Bapak/Ibu *" + params.namaOrangTua + "*.",
    "",
    `Panitia menerbitkan *token akses baru* untuk pendaftaran *${params.namaSiswa}*.`,
    `Nomor pendaftaran: *${params.nomorPendaftaran}*`,
    "",
    "Token akses baru:",
    `*${params.tokenBaru}*`,
    "",
    "PERINGATAN: token akses lama *tidak berlaku lagi*. Gunakan token baru ini untuk mengunggah bukti pembayaran dan dokumen pendaftaran.",
    "Token ini berlaku 90 hari sejak diterbitkan.",
    "",
    "Buka halaman berikut, masukkan nomor pendaftaran dan token baru, lalu unggah berkasnya:",
    url,
    "",
    "Jaga kerahasiaan token ini. Jangan bagikan kepada siapa pun selain keluarga.",
    `Butuh bantuan? Chat admin: https://wa.me/${waAdmin}`,
    "",
    "Wassalamu'alaikum.",
    "— Panitia PPDB Anshorussunnah",
  ].join("\n")
}

export async function sendTokenBaruWhatsapp(params: {
  noHpOrangTua: string
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  tokenBaru: string
  kontakWa: string
  waktuTerbit: Date
}) {
  const { noHpOrangTua, waktuTerbit, ...rest } = params
  return sendWhatsapp({
    target: noHpOrangTua,
    // Satu key per penerbitan: token baru selalu unik, jadi tidak pernah ter-dedupe.
    idempotencyKey: `wa-token-baru:${params.nomorPendaftaran}:${waktuTerbit.getTime()}`,
    message: buildTokenBaruWhatsapp(rest),
  })
}
