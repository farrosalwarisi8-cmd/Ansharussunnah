// src/lib/biaya-ppdb.ts
//
// Sumber kebenaran default biaya PPDB per komponen & identitas rekening tujuan.
// Dipakai bersama oleh server actions, halaman publik, dan panel admin, jadi
// TIDAK boleh meng-import modul server-only (prisma, next/headers, dsb).
//
// Prinsip data:
// - Kolom biaya di tabel `jenjangs` boleh NULL → berarti pakai DEFAULT di bawah.
// - Admin dapat mengubah nilai per jenjang lewat /dashboard/biaya-ppdb.
// - Saat pendaftaran dibuat, ketiga komponen biaya di-snapshot ke record
//   pendaftaran sehingga perubahan tarif tidak memengaruhi pendaftaran lama.

export const BIAYA_PPDB_DEFAULT = {
  // Biaya administrasi pendaftaran: MI (Ibtidaiyyah) 75rb, jenjang di atasnya 100rb.
  pendaftaran: 75_000,
  // Uang gedung: jenjang masuk MI & MTs 600rb, Aliyah 1jt, Mahad Aly tidak ada (0).
  uangGedung: 600_000,
  // Sarana prasarana: 250rb (Mahad Aly tidak ada → 0).
  sarpras: 250_000,
  // Daftar ulang: sengaja 0 (bukan angka karangan). Admin menetapkannya di
  // /dashboard/biaya-ppdb; 0 berarti komponen ini belum ditetapkan dan tidak
  // ditampilkan sebagai kewajiban pada tahap 2.
  daftarUlang: 0,
} as const

export const REKENING_PPDB_DEFAULT = {
  bankNama: "BRI",
  bankNoRekening: "321301015889536",
  bankAtasNama: "Sadiman",
  kontakWa: "6285702854133",
  namaKontakWa: "Ust. Abu Wafidah",
} as const

export type BiayaPPDB = {
  biayaPendaftaran: number
  biayaDaftarUlang: number
  biayaUangGedung: number
  biayaSarpras: number
}

/**
 * Biaya hasil resolve dari database + penanda konfigurasi.
 *
 * `daftarUlangDiatur` membedakan dua keadaan yang sama-sama bernilai 0:
 *   - `false` → admin BELUM menyimpan biaya daftar ulang (konfigurasi belum siap)
 *   - `true`  → admin sudah menyimpan, dan 0 berarti daftar ulang GRATIS
 * Tanpa penanda ini, angka 0 tidak bisa dibedakan antara gratis dan belum diatur.
 */
export type BiayaPPDBResolved = BiayaPPDB & {
  daftarUlangDiatur: boolean
}

/**
 * Nominal yang harus ditransfer pada TAHAP 1 (biaya pendaftaran saja).
 * Tahap 1 adalah gerbang masuk: tanpa ini pendaftaran tidak masuk antrean
 * seleksi.
 */
export function hitungBiayaTahap1(biaya: BiayaPPDB): number {
  return biaya.biayaPendaftaran
}

/**
 * Nominal TAHAP 2: daftar ulang + uang gedung + sarpras. Dibayar HANYA setelah
 * calon santri dinyatakan LULUS seleksi.
 */
export function hitungBiayaTahap2(biaya: BiayaPPDB): number {
  return biaya.biayaDaftarUlang + biaya.biayaUangGedung + biaya.biayaSarpras
}

/** Total keseluruhan — informasi saja, bukan kewajiban saat mendaftar. */
export function hitungTotalBiayaPPDB(biaya: BiayaPPDB): number {
  return hitungBiayaTahap1(biaya) + hitungBiayaTahap2(biaya)
}

/**
 * @deprecated Gunakan `hitungBiayaTahap1`/`hitungBiayaTahap2`. Total gabungan
 * tidak boleh lagi dipakai sebagai nominal yang harus ditransfer saat daftar.
 */
export function totalBiayaPPDB(biaya: BiayaPPDB): number {
  return hitungTotalBiayaPPDB(biaya)
}

/**
 * Resolve biaya sebuah jenjang: kolom NULL → fallback default berdasarkan
 * nama jenjang (idempotent terhadap urutan seed).
 */
export function resolveBiayaJenjang(
  namaJenjang: string,
  kolom: {
    biayaPendaftaranPPDB: number | string | null | undefined
    biayaDaftarUlang?: number | string | null
    biayaUangGedung: number | string | null | undefined
    biayaSarpras: number | string | null | undefined
  }
): BiayaPPDBResolved {
  const daftarUlang = parseDecimal(kolom.biayaDaftarUlang)
  return {
    biayaPendaftaran:
      parseDecimal(kolom.biayaPendaftaranPPDB) ??
      defaultPendaftaranByNama(namaJenjang),
    biayaDaftarUlang: daftarUlang ?? BIAYA_PPDB_DEFAULT.daftarUlang,
    biayaUangGedung:
      parseDecimal(kolom.biayaUangGedung) ?? defaultGedungSarprasByNama(namaJenjang).uangGedung,
    biayaSarpras:
      parseDecimal(kolom.biayaSarpras) ?? defaultGedungSarprasByNama(namaJenjang).sarpras,
    // null di database = admin belum menyimpan; 0 yang tersimpan = gratis.
    daftarUlangDiatur: daftarUlang !== null,
  }
}

/**
 * Apakah konfigurasi tahap 2 sudah disimpan admin?
 * Dipakai sebagai gerbang sebelum menagih/membuka pembayaran tahap 2.
 */
export function biayaTahap2Siap(
  kolom: { biayaDaftarUlang?: number | string | null }
): boolean {
  return parseDecimal(kolom.biayaDaftarUlang) !== null
}

/** Nilai default komponen pendaftaran untuk jenjang tertentu. */
export function defaultPendaftaranByNama(namaJenjang: string): number {
  // MI 75rb; MTs (Mutawasithah) ke atas — Aliyah, Mahad Aly, Kuliah — 100rb.
  return /aliyah|aly|kuliah|mahad|mutawasithah/i.test(namaJenjang)
    ? 100_000
    : BIAYA_PPDB_DEFAULT.pendaftaran // MI
}

/** Nilai default uang gedung & sarpras untuk jenjang tertentu. */
export function defaultGedungSarprasByNama(namaJenjang: string): {
  uangGedung: number
  sarpras: number
} {
  if (/kuliah|mahad|aly/i.test(namaJenjang)) {
    // Mahad Aly / Kuliah: tanpa uang gedung & sarpras.
    return { uangGedung: 0, sarpras: 0 }
  }
  if (/aliyah/i.test(namaJenjang)) {
    // Aliyah: uang gedung 1jt, sarpras 250rb.
    return { uangGedung: 1_000_000, sarpras: BIAYA_PPDB_DEFAULT.sarpras }
  }
  // MI & MTs (Mutawasithah): uang gedung 600rb, sarpras 250rb.
  return { uangGedung: BIAYA_PPDB_DEFAULT.uangGedung, sarpras: BIAYA_PPDB_DEFAULT.sarpras }
}

/** Parse Decimal/number/string → number, null bila tidak valid (agar fallback jalan). */
function parseDecimal(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** Format rupiah ringkas (id-ID). */
export function formatRupiah(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n)
}
