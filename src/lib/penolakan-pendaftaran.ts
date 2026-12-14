// src/lib/penolakan-pendaftaran.ts
//
// Log penolakan pendaftaran/draft dengan data yang AMAN. Yang dicatat hanya:
// kode alasan singkat, id jenjang/kelas, hash IP (8 karakter pertama SHA-256),
// dan kode referensi pendek buatan klien. Nama, No. HP, email, NISN, token,
// serta isian formulir TIDAK PERNAH ditulis ke log.

import crypto from "crypto"

/** 8 karakter pertama SHA-256 dari IP. IP mentah tidak pernah dicatat. */
export function hashIpSingkat(ip: string | null | undefined): string {
  return crypto
    .createHash("sha256")
    .update(ip && ip.length > 0 ? ip : "unknown")
    .digest("hex")
    .slice(0, 8)
}

/**
 * Kode referensi yang dibuat klien saat submit (6 karakter). Dibersihkan ke
 * huruf besar + angka; bentuk aneh diabaikan supaya log tidak bisa diisi
 * sembarang teks oleh pengirim.
 */
export function normalisasiKodeReferensi(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const kode = raw.trim().toUpperCase()
  // Hanya bentuk kode buatan form yang diterima. Teks lain (mis. tag HTML)
  // ditolak utuh, bukan dibersihkan, supaya log tidak bisa diisi sembarang isi.
  return /^[A-Z0-9]{4,12}$/.test(kode) ? kode : null
}

function tulis(
  aksi: string,
  detail: {
    alasan: string
    jenjangId?: string | null
    kelasId?: string | null
    ip?: string | null
    kodeReferensi?: string | null
  }
): void {
  console.warn(`${aksi} ditolak`, {
    alasan: detail.alasan,
    jenjangId: detail.jenjangId ?? null,
    kelasId: detail.kelasId ?? null,
    ipHash: hashIpSingkat(detail.ip),
    kodeReferensi: detail.kodeReferensi ?? null,
  })
}

/** Penolakan di createPendaftaran. */
export function logPenolakanPendaftaran(detail: {
  alasan: string
  jenjangId?: string | null
  kelasId?: string | null
  ip?: string | null
  kodeReferensi?: string | null
}): void {
  tulis("createPendaftaran", detail)
}

/** Penolakan di server action draft (create/resume/save/delete). */
export function logPenolakanDraft(detail: {
  aksi: "createPendaftaranDraft" | "resumePendaftaranDraft" | "savePendaftaranDraft" | "deletePendaftaranDraft"
  alasan: string
  ip?: string | null
}): void {
  tulis(detail.aksi, detail)
}
