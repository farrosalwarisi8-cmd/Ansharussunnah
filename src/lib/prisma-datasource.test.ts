// src/lib/prisma-datasource.test.ts
import { describe, it, expect } from "vitest"
import { buildPrismaDatasourceUrl } from "@/lib/prisma-datasource"

const POOLER_URL =
  "postgresql://u:p@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
const DIRECT_URL =
  "postgresql://u:p@db.example.supabase.co:5432/postgres"

function paramsOf(url: string | undefined): URLSearchParams {
  expect(url).toBeTruthy()
  return new URL(url as string).searchParams
}

describe("buildPrismaDatasourceUrl — pool untuk VPS vs serverless", () => {
  it("VPS + pooler: default 10 koneksi (bukan lagi 1)", () => {
    const url = buildPrismaDatasourceUrl(POOLER_URL, {})
    expect(paramsOf(url).get("connection_limit")).toBe("10")
    expect(paramsOf(url).get("pool_timeout")).toBe("15")
  })

  it("VPS + direct: default 10 koneksi", () => {
    const url = buildPrismaDatasourceUrl(DIRECT_URL, {})
    expect(paramsOf(url).get("connection_limit")).toBe("10")
  })

  it("serverless + pooler: tetap 1 (perilaku Vercel lama dipertahankan)", () => {
    const url = buildPrismaDatasourceUrl(POOLER_URL, { VERCEL: "1" })
    expect(paramsOf(url).get("connection_limit")).toBe("1")
  })

  it("serverless + direct: tetap 5", () => {
    const url = buildPrismaDatasourceUrl(DIRECT_URL, { VERCEL: "1" })
    expect(paramsOf(url).get("connection_limit")).toBe("5")
  })

  it("PRISMA_CONNECTION_LIMIT menimpa default di VPS", () => {
    const url = buildPrismaDatasourceUrl(DIRECT_URL, {
      PRISMA_CONNECTION_LIMIT: "7",
    })
    expect(paramsOf(url).get("connection_limit")).toBe("7")
  })

  it("PRISMA_CONNECTION_LIMIT tidak valid diabaikan", () => {
    const url = buildPrismaDatasourceUrl(DIRECT_URL, {
      PRISMA_CONNECTION_LIMIT: "abc",
    })
    expect(paramsOf(url).get("connection_limit")).toBe("10")
  })

  it("PRISMA_POOL_TIMEOUT menimpa default", () => {
    const url = buildPrismaDatasourceUrl(DIRECT_URL, {
      PRISMA_POOL_TIMEOUT: "30",
    })
    expect(paramsOf(url).get("pool_timeout")).toBe("30")
  })

  it("parameter connection_limit yang sudah ada di URL selalu menang", () => {
    const url = buildPrismaDatasourceUrl(
      `${DIRECT_URL}?connection_limit=3&pool_timeout=9`,
      { PRISMA_CONNECTION_LIMIT: "7", PRISMA_POOL_TIMEOUT: "30" }
    )
    expect(paramsOf(url).get("connection_limit")).toBe("3")
    expect(paramsOf(url).get("pool_timeout")).toBe("9")
  })

  it("URL kosong/tidak valid → undefined (biarkan Prisma menangani)", () => {
    expect(buildPrismaDatasourceUrl(undefined, {})).toBeUndefined()
    expect(buildPrismaDatasourceUrl("", {})).toBeUndefined()
    expect(buildPrismaDatasourceUrl("bukan-url", {})).toBeUndefined()
  })
})
