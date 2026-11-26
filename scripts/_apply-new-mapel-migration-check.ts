// Check whether the new migration is applied on the target DB.
import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()
async function main() {
  const row = await prisma.$queryRaw<Array<{ name: string }>>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename = 'mapel_kode_jenjang_unique'
  `
  console.log("mapel_kode_jenjang_unique table exists:", row.length > 0)
  const indexRow = await prisma.$queryRaw<Array<{ indexname: string }>>`
    SELECT indexname
    FROM pg_indexes
    WHERE tablename = 'mata_pelajarans'
      AND indexdef ILIKE '%mapel_kode_jenjang_id_key%'
  `
  console.log("mapel_kode_jenjang_id_key index exists:", indexRow.length > 0)
  if (indexRow.length > 0) {
    console.log("indexdef:", indexRow[0].indexname)
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
