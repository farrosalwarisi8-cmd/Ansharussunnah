// src/lib/prisma.ts

import { PrismaClient } from "@prisma/client"
import { buildPrismaDatasourceUrl } from "@/lib/prisma-datasource"

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createPrismaClient() {
  // Konfigurasi pool dipusatkan di buildPrismaDatasourceUrl (lihat komentar di
  // sana). Ringkasnya:
  // - Serverless (VERCEL terisi): perilaku lama — pooler 1, direct 5.
  // - VPS (proses long-lived): default 10 koneksi per instance, karena limit 1
  //   menyerialkan seluruh query di satu proses.
  // Semua nilai bisa ditimpa lewat PRISMA_CONNECTION_LIMIT / PRISMA_POOL_TIMEOUT,
  // dan parameter yang sudah tertulis di DATABASE_URL selalu menang.
  const datasourceUrl = buildPrismaDatasourceUrl(process.env.DATABASE_URL)

  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn"] : ["error"],
    ...(datasourceUrl ? { datasourceUrl } : {}),
  })
}

export const prisma =
  globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma

export default prisma
