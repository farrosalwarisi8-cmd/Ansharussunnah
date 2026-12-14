// scripts/cek-filter-tahap.ts
// Read-only: pastikan setiap filter tahap menghasilkan jumlah yang masuk akal
// pada data nyata. Jalankan: npx tsx scripts/cek-filter-tahap.ts
import prisma from "../src/lib/prisma"
import { whereTahap } from "../src/lib/status-ppdb-tahap"

const FILTER = [
  "SEMUA",
  "BELUM_TAHAP_1",
  "TAHAP_1",
  "MENUNGGU_SELEKSI",
  "LULUS_MENUNGGU_DAFTAR_ULANG",
  "TAHAP_2",
  "DITERIMA",
  "TIDAK_LULUS",
]

async function main() {
  const semua = await prisma.pendaftaran.count({ where: { deleted_at: null } })
  let jumlah = 0
  for (const f of FILTER) {
    const filter = whereTahap(f)
    const n = await prisma.pendaftaran.count({
      where: { deleted_at: null, ...(filter ?? {}) },
    })
    if (f !== "SEMUA") jumlah += n
    console.log(`${f}: ${n}`)
  }
  console.log(`\nTotal tanpa filter: ${semua}`)
  console.log(`Jumlah semua kategori (tanpa SEMUA): ${jumlah}`)
  console.log(
    jumlah === semua
      ? "OK   kategori saling menutup & mencakup semua data"
      : "CEK  ada baris yang tidak masuk kategori mana pun (atau dobel)"
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
