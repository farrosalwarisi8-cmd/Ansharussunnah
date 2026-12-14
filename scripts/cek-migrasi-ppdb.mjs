// scripts/cek-migrasi-ppdb.mjs
//
// Pemeriksaan READ-ONLY setelah migration pembayaran PPDB dua tahap.
// Tidak menulis apa pun. Jalankan: node scripts/cek-migrasi-ppdb.mjs
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { PrismaClient } = require("@prisma/client")
const prisma = new PrismaClient()

const q = (strings, ...values) => prisma.$queryRawUnsafe(strings.join("?").replace(/\?/g, () => ""), ...values)

async function hitung(label, sql, harapan = null) {
  const rows = await prisma.$queryRawUnsafe(sql)
  const nilai = rows[0] && Object.values(rows[0])[0]
  const ok = harapan === null ? null : Number(nilai) === harapan
  console.log(
    `${ok === null ? "•" : ok ? "OK  " : "CEK "} ${label}: ${nilai}` +
      (harapan !== null ? ` (harapan ${harapan})` : "")
  )
  return ok
}

try {
  await hitung(
    "Pendaftar DITERIMA tanpa tahap 1 & 2 lunas",
    `SELECT COUNT(*) FROM pendaftarans
     WHERE status = 'DITERIMA'
       AND (status_pembayaran_tahap_1 <> 'DITERIMA' OR status_pembayaran_tahap_2 <> 'DITERIMA')`,
    0
  )
  await hitung(
    "Bukti transfer tanpa tahap",
    `SELECT COUNT(*) FROM bukti_transfer_pendaftarans WHERE tahap_pembayaran IS NULL`,
    0
  )
  await hitung(
    "Bukti transfer dengan nominal_diharapkan 0 (lama/backfill)",
    `SELECT COUNT(*) FROM bukti_transfer_pendaftarans WHERE nominal_diharapkan = 0`
  )
  await hitung(
    "Pendaftar LULUS tanpa snapshot tahap 2 siap",
    `SELECT COUNT(*) FROM pendaftarans WHERE status_kelulusan = 'LULUS' AND biaya_tahap_2_siap = false`
  )
  await hitung(
    "Jenjang dengan biaya daftar ulang NULL (belum disimpan admin)",
    `SELECT COUNT(*) FROM jenjangs WHERE biaya_daftar_ulang IS NULL`
  )
  await hitung(
    "Pendaftar yang belum punya statusKelulusan valid",
    `SELECT COUNT(*) FROM pendaftarans WHERE status_kelulusan IS NULL`,
    0
  )

  console.log("\nSebaran pendaftar (status lama → kelulusan):")
  const sebaran = await prisma.$queryRawUnsafe(
    `SELECT status::text, status_kelulusan::text, status_pembayaran_tahap_1::text,
            status_pembayaran_tahap_2::text, COUNT(*)::int AS jumlah
     FROM pendaftarans
     GROUP BY 1, 2, 3, 4
     ORDER BY jumlah DESC`
  )
  for (const r of sebaran) {
    console.log(
      `  ${r.status} → ${r.status_kelulusan} | T1 ${r.status_pembayaran_tahap_1} | T2 ${r.status_pembayaran_tahap_2} : ${r.jumlah}`
    )
  }

  console.log("\nBiaya daftar ulang per jenjang:")
  const jenjang = await prisma.$queryRawUnsafe(
    `SELECT nama, biaya_daftar_ulang FROM jenjangs ORDER BY urutan`
  )
  for (const j of jenjang) {
    console.log(
      `  ${j.nama}: ${j.biaya_daftar_ulang === null ? "BELUM DISIMPAN (NULL)" : j.biaya_daftar_ulang}`
    )
  }

  console.log("\nBukti transfer per tahap/status:")
  const bukti = await prisma.$queryRawUnsafe(
    `SELECT tahap_pembayaran::text, status::text, COUNT(*)::int AS jumlah
     FROM bukti_transfer_pendaftarans GROUP BY 1, 2 ORDER BY 1, 2`
  )
  for (const b of bukti) console.log(`  ${b.tahap_pembayaran} ${b.status}: ${b.jumlah}`)
} finally {
  await prisma.$disconnect()
}
