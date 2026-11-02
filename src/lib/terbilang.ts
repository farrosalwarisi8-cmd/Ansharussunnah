// src/lib/terbilang.ts
//
// Angka rapor kertas memakai dua bentuk: angka desimal dan huruf terbilang
// Indonesia ("Sembilan Puluh Lima"). Fungsi ini murni, tanpa akses DB,
// dipakai komponen cetak rapor perorangan dan halaman rapor.

const SATUAN = [
  "",
  "Satu",
  "Dua",
  "Tiga",
  "Empat",
  "Lima",
  "Enam",
  "Tujuh",
  "Delapan",
  "Sembilan",
  "Sepuluh",
  "Sebelas",
]

function terbilangBulatan(n: number): string {
  if (n < 12) return SATUAN[n]
  if (n < 20) return `${terbilangBulatan(n - 10)} Belas`
  if (n < 100) {
    const puluh = Math.floor(n / 10)
    const sisa = n % 10
    return sisa === 0
      ? `${SATUAN[puluh]} Puluh`
      : `${SATUAN[puluh]} Puluh ${terbilangBulatan(sisa)}`
  }
  if (n < 200) {
    const sisa = n - 100
    return sisa === 0 ? "Seratus" : `Seratus ${terbilangBulatan(sisa)}`
  }
  if (n < 1000) {
    const ratus = Math.floor(n / 100)
    const sisa = n % 100
    return sisa === 0
      ? `${SATUAN[ratus]} Ratus`
      : `${SATUAN[ratus]} Ratus ${terbilangBulatan(sisa)}`
  }
  if (n < 2000) {
    const sisa = n - 1000
    return sisa === 0 ? "Seribu" : `Seribu ${terbilangBulatan(sisa)}`
  }
  if (n < 1000000) {
    const ribu = Math.floor(n / 1000)
    const sisa = n % 1000
    return sisa === 0
      ? `${terbilangBulatan(ribu)} Ribu`
      : `${terbilangBulatan(ribu)} Ribu ${terbilangBulatan(sisa)}`
  }
  return String(n)
}

/** Ubah angka 0-100 ke terbilang Indonesia, dibulatkan ke bilangan bulat. */
export function angkaKeTerbilang(nilai: number | null | undefined): string {
  if (nilai === null || nilai === undefined || Number.isNaN(Number(nilai))) return "-"
  const bulat = Math.round(Number(nilai))
  if (bulat < 0) return "-"
  if (bulat === 0) return "Nol"
  return `${terbilangBulatan(bulat).charAt(0).toUpperCase()}${terbilangBulatan(bulat).slice(1)}`
}

/** Huruf predikat rapor dari angka akhir: A 90-100, B 80-89, C 70-79, D 60-69, E <60. */
export function angkaKeHuruf(nilai: number | null | undefined): string {
  if (nilai === null || nilai === undefined || Number.isNaN(Number(nilai))) return "-"
  const bulat = Math.round(Number(nilai))
  if (bulat >= 90) return "A"
  if (bulat >= 80) return "B"
  if (bulat >= 70) return "C"
  if (bulat >= 60) return "D"
  return "E"
}
