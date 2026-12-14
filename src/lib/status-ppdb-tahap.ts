// src/lib/status-ppdb-tahap.ts
//
// Satu tempat untuk menerjemahkan keadaan pembayaran dua tahap menjadi:
//   1. kode tahap (`kodeTahap`) — dipakai UI; dan
//   2. filter query (`whereTahap`) — dipakai server agar filter berlaku untuk
//      SELURUH data, bukan hanya baris yang kebetulan ada di halaman ini.
//
// Tanpa modul ini, filter tahap hanya menyaring 10 baris per halaman sehingga
// admin bisa menyimpulkan "tidak ada pendaftar di tahap ini" padahal ada di
// halaman berikutnya.

export type KodeTahap =
  | "SEMUA"
  | "BELUM_TAHAP_1"
  | "TAHAP_1"
  | "MENUNGGU_SELEKSI"
  | "LULUS_MENUNGGU_DAFTAR_ULANG"
  | "TAHAP_2"
  | "DITERIMA"
  | "TIDAK_LULUS"

export type DataStatusTahap = {
  status?: string | null
  statusKelulusan?: string | null
  statusPembayaranTahap1?: string | null
  statusPembayaranTahap2?: string | null
}

/** Kode tahap untuk satu baris pendaftaran (dipakai tampilan). */
export function kodeTahap(p: DataStatusTahap): Exclude<KodeTahap, "SEMUA"> {
  const t1 = p.statusPembayaranTahap1 ?? "BELUM_BAYAR"
  const t2 = p.statusPembayaranTahap2 ?? "BELUM_BAYAR"
  if (p.status === "DITERIMA") return "DITERIMA"
  if (p.statusKelulusan === "TIDAK_LULUS") return "TIDAK_LULUS"
  if (p.statusKelulusan === "LULUS") {
    if (t2 === "MENUNGGU_VERIFIKASI") return "TAHAP_2"
    if (t2 === "DITERIMA") return "DITERIMA"
    return "LULUS_MENUNGGU_DAFTAR_ULANG"
  }
  if (t1 === "MENUNGGU_VERIFIKASI") return "TAHAP_1"
  if (t1 === "DITERIMA") return "MENUNGGU_SELEKSI"
  return "BELUM_TAHAP_1"
}

/** Syarat Prisma untuk filter tahap. `undefined` = tanpa filter. */
export function whereTahap(tahap?: string): Record<string, unknown> | undefined {
  switch (tahap) {
    case "BELUM_TAHAP_1":
      return {
        status: { not: "DITERIMA" },
        statusKelulusan: { not: "TIDAK_LULUS" },
        statusPembayaranTahap1: "BELUM_BAYAR",
      }
    case "TAHAP_1":
      return { statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" }
    case "MENUNGGU_SELEKSI":
      return {
        statusPembayaranTahap1: "DITERIMA",
        statusKelulusan: "MENUNGGU_SELEKSI",
      }
    case "LULUS_MENUNGGU_DAFTAR_ULANG":
      return {
        statusKelulusan: "LULUS",
        status: { not: "DITERIMA" },
        statusPembayaranTahap2: { in: ["BELUM_BAYAR", "DITOLAK"] },
      }
    case "TAHAP_2":
      return {
        statusKelulusan: "LULUS",
        statusPembayaranTahap2: "MENUNGGU_VERIFIKASI",
      }
    case "DITERIMA":
      return { status: "DITERIMA" }
    case "TIDAK_LULUS":
      return { statusKelulusan: "TIDAK_LULUS" }
    default:
      return undefined
  }
}
