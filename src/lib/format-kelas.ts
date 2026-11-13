import type { JenisKelamin } from "@prisma/client"

export function labelJenisKelasKelas(jenisKelamin: JenisKelamin | null | undefined): string | null {
  if (jenisKelamin === "PEREMPUAN") return "Akhwat"
  if (jenisKelamin === "LAKI_LAKI") return "Ikhwan"
  return null
}

/**
 * Label kelas seragam di seluruh aplikasi: nama jenjang apa adanya dari
 * database diikuti nama kelas, mis. "Madrasah Ibtidaiyyah - Kelas 1".
 * Nama jenjang wajib ikut karena "Kelas 1" ada di MI, MTs, dan MA sekaligus.
 */
export function formatLabelKelas(
  jenjangNama: string | null | undefined,
  kelasNama: string | null | undefined
): string {
  const kelas = kelasNama?.trim()
  if (!kelas) return ""
  const jenjang = jenjangNama?.trim()
  return jenjang ? `${jenjang} - ${kelas}` : kelas
}

export function formatNamaKelas(
  jenjangNama: string | null | undefined,
  nama: string,
  jenisKelamin?: JenisKelamin | null
): string {
  const base = formatLabelKelas(jenjangNama, nama)
  const suffix = labelJenisKelasKelas(jenisKelamin)
  return suffix ? `${base} (${suffix})` : base
}