// src/lib/email-ppdb-tahap.ts
//
// Template email untuk alur pembayaran PPDB DUA TAHAP.
//
// Dipisah dari src/lib/email.ts agar aturan bisnis dua tahap terlihat utuh di
// satu tempat, dan supaya perubahan template tahap tidak menyentuh template
// pendaftaran/SPP yang sudah stabil.
//
// Aturan isi:
//   - email "tahap 1 diterima" HANYA menyebut biaya pendaftaran;
//   - email kelulusan menyebut daftar ulang + uang gedung + sarpras + total;
//   - email "tahap 2 diterima" menyebut ketiga komponen itu sudah diverifikasi.
//
// Idempotency key per event (lihat pemanggil di src/actions/verifikasi.ts):
//   pembayaran-tahap-1-diterima:{nomor}:{buktiId}
//   lulus:{nomor}
//   pembayaran-tahap-2-diterima:{nomor}:{buktiId}

import { sendEmail, getBaseUrl } from "./email"
import { escapeHtml } from "./html"

function rupiahHtml(n: number): string {
  return "Rp " + n.toLocaleString("id-ID")
}

/** Daftar ulang 0 berarti GRATIS. */
function rupiahHtmlAtauGratis(n: number): string {
  return n > 0 ? rupiahHtml(n) : "Gratis"
}

function kerangkaEmail(judul: string, isiHtml: string): string {
  return `
    <!DOCTYPE html>
    <html lang="id">
    <head><meta charset="UTF-8"></head>
    <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
      <div style="background: white; border-radius: 12px; padding: 30px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
        <h2 style="color: #1e40af; margin-top: 0;">${judul}</h2>
        ${isiHtml}
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #666; font-size: 13px; margin-top: 0;">
          Wassalamu&rsquo;alaikum,<br/>
          <strong>Panitia PPDB — Pesantren Anshorussunnah</strong>
        </p>
      </div>
    </body>
    </html>
  `
}

export function buildPembayaranTahap1DiterimaEmail(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  namaKontakWa: string | null
}): string {
  const namaOrangTua = escapeHtml(params.namaOrangTua)
  const namaSiswa = escapeHtml(params.namaSiswa)
  const nomorPendaftaran = escapeHtml(params.nomorPendaftaran)
  const waNomor = params.kontakWa.replace(/\D/g, "")
  const namaKontakWa = escapeHtml(params.namaKontakWa ?? "Admin PPDB")
  return kerangkaEmail(
    "Pembayaran Tahap 1 Diterima",
    `
      <p>Assalamu&rsquo;alaikum, <strong>${namaOrangTua}</strong>,</p>
      <p>Pembayaran <strong>tahap 1 (biaya pendaftaran)</strong> untuk <strong>${namaSiswa}</strong> sudah kami terima dan verifikasi.</p>
      <p>Nomor pendaftaran: <strong>${nomorPendaftaran}</strong></p>
      <p>Pendaftaran sekarang masuk <strong>antrean seleksi panitia</strong>. Belum ada pembayaran lain yang perlu dilakukan saat ini.</p>
      <p>Bila calon santri dinyatakan <strong>LULUS</strong>, kami akan mengirim rincian biaya daftar ulang, uang gedung, dan sarana prasarana (tahap 2).</p>
      <p style="font-size: 14px; color: #475569;">Pertanyaan? WhatsApp <a href="https://wa.me/${waNomor}" style="color: #16a34a; font-weight: bold;">${namaKontakWa}</a>.</p>
    `
  )
}

export async function sendPembayaranTahap1DiterimaEmail(params: {
  namaOrangTua: string
  emailOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  namaKontakWa: string | null
  buktiId: string
}) {
  const { emailOrangTua, buktiId, ...rest } = params
  return sendEmail({
    to: emailOrangTua,
    jenisEmail: "pembayaran_tahap_1_diterima",
    idempotencyKey: `pembayaran-tahap-1-diterima:${params.nomorPendaftaran}:${buktiId}`,
    subject: `Pembayaran Tahap 1 Diterima — ${params.nomorPendaftaran}`,
    html: buildPembayaranTahap1DiterimaEmail(rest),
  })
}

export function buildKelulusanEmail(params: {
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
  namaKontakWa: string | null
}): string {
  const namaOrangTua = escapeHtml(params.namaOrangTua)
  const namaSiswa = escapeHtml(params.namaSiswa)
  const nomorPendaftaran = escapeHtml(params.nomorPendaftaran)
  const jenjangNama = escapeHtml(params.jenjangNama)
  const bankNama = escapeHtml(params.bankNama)
  const bankNoRekening = escapeHtml(params.bankNoRekening)
  const bankAtasNama = escapeHtml(params.bankAtasNama)
  const waNomor = params.kontakWa.replace(/\D/g, "")
  const namaKontakWa = escapeHtml(params.namaKontakWa ?? "Admin PPDB")
  const total =
    params.biayaDaftarUlang + params.biayaUangGedung + params.biayaSarpras
  const url = `${getBaseUrl()}/pendaftaran/sukses?nomor=${encodeURIComponent(
    params.nomorPendaftaran
  )}`
  return kerangkaEmail(
    "Selamat, Calon Santri LULUS Seleksi",
    `
      <p>Assalamu&rsquo;alaikum, <strong>${namaOrangTua}</strong>,</p>
      <p>Alhamdulillah. <strong>${namaSiswa}</strong> (${jenjangNama}) dinyatakan <strong>LULUS</strong> seleksi penerimaan santri baru.</p>
      <p>Nomor pendaftaran: <strong>${nomorPendaftaran}</strong></p>
      <h3 style="color: #333;">Pembayaran Tahap 2 — Daftar Ulang</h3>
      <div style="background: #f8fafc; border-radius: 8px; padding: 16px; margin: 12px 0;">
        <p style="margin: 2px 0;">Daftar ulang: <strong>${rupiahHtmlAtauGratis(params.biayaDaftarUlang)}</strong></p>
        <p style="margin: 2px 0;">Uang gedung: <strong>${rupiahHtml(params.biayaUangGedung)}</strong></p>
        <p style="margin: 2px 0;">Sarana prasarana: <strong>${rupiahHtml(params.biayaSarpras)}</strong></p>
        <p style="margin: 8px 0 0 0; border-top: 1px solid #e2e8f0; padding-top: 8px;">Total tahap 2: <strong>${rupiahHtml(total)}</strong></p>
        <p style="margin: 12px 0 2px 0; color: #475569;">Transfer satu kali ke:</p>
        <p style="margin: 2px 0; font-size: 18px; font-weight: bold; font-family: monospace;">${bankNoRekening}</p>
        <p style="margin: 2px 0; color: #475569;">${bankNama} — a.n. ${bankAtasNama}</p>
        <p style="margin: 10px 0 0 0; color: #475569; font-size: 14px;">Keterangan transfer: <strong>${nomorPendaftaran}-TAHAP2</strong></p>
      </div>
      <p>Unggah <strong>satu</strong> bukti pembayaran tahap 2 di halaman pendaftaran Anda:</p>
      <p style="text-align: center;">
        <a href="${escapeHtml(url)}" style="background: #1e40af; color: white; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; display: inline-block;">Upload Bukti Tahap 2</a>
      </p>
      <p style="font-size: 14px; color: #475569;">Akun wali dan santri baru dikirim <strong>setelah</strong> pembayaran tahap 2 diverifikasi panitia.</p>
      <p style="font-size: 14px; color: #475569;">Pertanyaan? WhatsApp <a href="https://wa.me/${waNomor}" style="color: #16a34a; font-weight: bold;">${namaKontakWa}</a>.</p>
    `
  )
}

export async function sendKelulusanEmail(params: {
  namaOrangTua: string
  emailOrangTua: string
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
  namaKontakWa: string | null
}) {
  const { emailOrangTua, ...rest } = params
  return sendEmail({
    to: emailOrangTua,
    jenisEmail: "kelulusan",
    idempotencyKey: `lulus:${params.nomorPendaftaran}`,
    subject: `Selamat, ${params.namaSiswa} LULUS — Instruksi Pembayaran Tahap 2`,
    html: buildKelulusanEmail(rest),
  })
}

export function buildPembayaranTahap2DiterimaEmail(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  namaKontakWa: string | null
  akunSudahDibuat: boolean
}): string {
  const namaOrangTua = escapeHtml(params.namaOrangTua)
  const namaSiswa = escapeHtml(params.namaSiswa)
  const nomorPendaftaran = escapeHtml(params.nomorPendaftaran)
  const waNomor = params.kontakWa.replace(/\D/g, "")
  const namaKontakWa = escapeHtml(params.namaKontakWa ?? "Admin PPDB")
  return kerangkaEmail(
    "Pembayaran Tahap 2 Diterima — Pendaftaran Diterima",
    `
      <p>Assalamu&rsquo;alaikum, <strong>${namaOrangTua}</strong>,</p>
      <p>Pembayaran <strong>tahap 2</strong> (daftar ulang, uang gedung, dan sarana prasarana) untuk <strong>${namaSiswa}</strong> sudah kami terima dan verifikasi.</p>
      <p>Nomor pendaftaran: <strong>${nomorPendaftaran}</strong></p>
      <p>Pendaftaran dinyatakan <strong>DITERIMA</strong>.</p>
      <p style="font-size: 14px; color: #475569;">${
        params.akunSudahDibuat
          ? "Kredensial akun wali dan santri dikirim terpisah setelah proses penerimaan selesai."
          : "Kredensial akun akan dikirim setelah panitia menyelesaikan penerimaan final."
      }</p>
      <p style="font-size: 14px; color: #475569;">Pertanyaan? WhatsApp <a href="https://wa.me/${waNomor}" style="color: #16a34a; font-weight: bold;">${namaKontakWa}</a>.</p>
    `
  )
}

export async function sendPembayaranTahap2DiterimaEmail(params: {
  namaOrangTua: string
  emailOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  kontakWa: string
  namaKontakWa: string | null
  buktiId: string
  akunSudahDibuat: boolean
}) {
  const { emailOrangTua, buktiId, ...rest } = params
  return sendEmail({
    to: emailOrangTua,
    jenisEmail: "pembayaran_tahap_2_diterima",
    idempotencyKey: `pembayaran-tahap-2-diterima:${params.nomorPendaftaran}:${buktiId}`,
    subject: `Pembayaran Tahap 2 Diterima — ${params.nomorPendaftaran}`,
    html: buildPembayaranTahap2DiterimaEmail(rest),
  })
}

/** Token akses pendaftaran diterbitkan ulang oleh panitia. Token lama langsung tidak berlaku. */
export function buildTokenBaruEmail(params: {
  namaOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  tokenBaru: string
  kontakWa: string
  namaKontakWa: string | null
}): string {
  const namaOrangTua = escapeHtml(params.namaOrangTua)
  const namaSiswa = escapeHtml(params.namaSiswa)
  const nomorPendaftaran = escapeHtml(params.nomorPendaftaran)
  const tokenBaru = escapeHtml(params.tokenBaru)
  const waNomor = params.kontakWa.replace(/\D/g, "")
  const namaKontakWa = escapeHtml(params.namaKontakWa ?? "Admin PPDB")
  const url = `${getBaseUrl()}/pendaftaran/sukses?nomor=${encodeURIComponent(
    params.nomorPendaftaran
  )}`
  return kerangkaEmail(
    "Token Akses Baru Diterbitkan",
    `
      <p>Assalamu&rsquo;alaikum, <strong>${namaOrangTua}</strong>,</p>
      <p>Panitia menerbitkan <strong>token akses baru</strong> untuk pendaftaran <strong>${namaSiswa}</strong>.</p>
      <p>Nomor pendaftaran: <strong>${nomorPendaftaran}</strong></p>
      <p>Token akses baru Anda:</p>
      <p style="font-size: 18px; font-weight: bold; word-break: break-all; background: #f8fafc; padding: 12px; border-radius: 8px;">${tokenBaru}</p>
      <p><strong>PERINGATAN:</strong> token akses lama <strong>tidak berlaku lagi</strong>. Gunakan token baru ini untuk mengunggah bukti pembayaran dan dokumen pendaftaran.</p>
      <p>Token ini berlaku 90 hari sejak diterbitkan.</p>
      <p>Buka halaman berikut, masukkan nomor pendaftaran dan token baru, lalu unggah berkasnya:<br><a href="${url}">${url}</a></p>
      <p>Jaga kerahasiaan token ini. Jangan bagikan kepada siapa pun selain keluarga.</p>
      <p style="font-size: 14px; color: #475569;">Pertanyaan? WhatsApp <a href="https://wa.me/${waNomor}" style="color: #16a34a; font-weight: bold;">${namaKontakWa}</a>.</p>
    `
  )
}

export async function sendTokenBaruEmail(params: {
  namaOrangTua: string
  emailOrangTua: string
  namaSiswa: string
  nomorPendaftaran: string
  tokenBaru: string
  kontakWa: string
  namaKontakWa: string | null
  waktuTerbit: Date
}) {
  const { emailOrangTua, waktuTerbit, ...rest } = params
  return sendEmail({
    to: emailOrangTua,
    jenisEmail: "token_baru",
    // Satu key per penerbitan: token baru selalu unik, jadi tidak pernah ter-dedupe.
    idempotencyKey: `token-baru:${params.nomorPendaftaran}:${waktuTerbit.getTime()}`,
    subject: `Token Akses Baru Diterbitkan — ${params.nomorPendaftaran}`,
    html: buildTokenBaruEmail(rest),
  })
}
