// src/lib/prisma-datasource.ts
//
// Menyusun URL datasource Prisma dengan parameter pool yang sesuai dengan
// lingkungan berjalan. Dipisah dari `prisma.ts` supaya logika murni ini bisa
// diuji tanpa membuat PrismaClient (tidak ada side-effect / koneksi).
//
// Latar belakang: konfigurasi lama memaksa `connection_limit=1` setiap kali
// `pgbouncer=true`, karena desain serverless (banyak lambda pendek). Di VPS,
// proses Node hidup lama dan melayani banyak request bersamaan — limit 1
// menyerialkan SEMUA query di dalam satu instance (antrean di Prisma), sehingga
// p95 naik walau CPU/DB masih longgar.
//
// Aturan (bisa ditimpa lewat env, dan parameter yang sudah ada di URL selalu
// menang):
// - Serverless (env VERCEL terisi): pertahankan perilaku lama
//   (pooler=1, direct=5) agar tidak mengubah deployment Vercel yang masih hidup.
// - VPS/long-lived (tanpa VERCEL): default 10 koneksi per instance.
//   Dengan PM2 2 instance → 20 koneksi total ke pooler/direct. Naikkan lewat
//   PRISMA_CONNECTION_LIMIT bila hasil ukur menunjukkan antrean, tapi jaga
//   total (instance × limit) di bawah batas pool Supabase.
// - pool_timeout default 15 detik (tidak berubah).

const DEFAULT_SERVERLESS_POOLER_LIMIT = 1
const DEFAULT_SERVERLESS_DIRECT_LIMIT = 5
const DEFAULT_VPS_LIMIT = 10
const DEFAULT_POOL_TIMEOUT_SECONDS = 15

function parsePositiveInt(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined
  return parsed
}

/**
 * Kembalikan URL datasource dengan `connection_limit` & `pool_timeout` yang
 * tepat. Mengembalikan `undefined` bila URL kosong/tidak valid supaya Prisma
 * memakai penanganannya sendiri (tidak menutupi kesalahan konfigurasi).
 */
export function buildPrismaDatasourceUrl(
  dbUrl: string | undefined,
  env: Record<string, string | undefined> = process.env
): string | undefined {
  if (!dbUrl) return undefined

  let url: URL
  try {
    url = new URL(dbUrl)
  } catch {
    return undefined
  }

  const params = url.searchParams
  const viaPooler = params.get("pgbouncer") === "true"
  const isServerless = Boolean(env.VERCEL)

  if (!params.has("connection_limit")) {
    const envLimit = parsePositiveInt(env.PRISMA_CONNECTION_LIMIT)
    const defaultLimit = isServerless
      ? viaPooler
        ? DEFAULT_SERVERLESS_POOLER_LIMIT
        : DEFAULT_SERVERLESS_DIRECT_LIMIT
      : DEFAULT_VPS_LIMIT
    params.set("connection_limit", String(envLimit ?? defaultLimit))
  }

  if (!params.has("pool_timeout")) {
    const envTimeout = parsePositiveInt(env.PRISMA_POOL_TIMEOUT)
    params.set("pool_timeout", String(envTimeout ?? DEFAULT_POOL_TIMEOUT_SECONDS))
  }

  return url.toString()
}
