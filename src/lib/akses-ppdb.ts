// src/lib/akses-ppdb.ts
//
// Satu sumber aturan akses PPDB yang dipakai BERSAMA oleh server (layout,
// action) dan client (tombol). Tanpa modul ini, aturan "siapa boleh apa"
// mudah berbeda antara menu, halaman, dan action.
//
// Aturan bisnis:
//   - ADMIN_KEUANGAN memproses PEMBAYARAN (tahap 1 & 2) dan melihat pendaftar.
//   - Keputusan LULUS / TIDAK_LULUS hanya milik akademik (guru admin, admin
//     akademik, super admin).
//
// Modul ini sengaja tidak meng-import @prisma/client supaya aman dipakai di
// komponen client.

export type PeranPPDB =
  | "SUPER_ADMIN"
  | "ADMIN_AKADEMIK"
  | "ADMIN_KEUANGAN"
  | "GURU"

/** Boleh membuka halaman Verifikasi Pendaftar & memproses bukti pembayaran. */
export function bolehVerifikasiPembayaranPPDB(
  role: string,
  isAdmin: boolean
): boolean {
  if (role === "SUPER_ADMIN" || role === "ADMIN_AKADEMIK") return true
  if (role === "ADMIN_KEUANGAN") return true
  if (role === "GURU") return isAdmin
  return false
}

/** Boleh menetapkan LULUS / TIDAK_LULUS. ADMIN_KEUANGAN TIDAK termasuk. */
export function bolehMenetapkanKelulusan(
  role: string,
  isAdmin: boolean
): boolean {
  if (role === "SUPER_ADMIN" || role === "ADMIN_AKADEMIK") return true
  if (role === "GURU") return isAdmin
  return false
}
