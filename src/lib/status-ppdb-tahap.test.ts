// src/lib/status-ppdb-tahap.test.ts

import { describe, it, expect } from "vitest"
import { kodeTahap, whereTahap } from "@/lib/status-ppdb-tahap"

describe("kodeTahap", () => {
  it("pendaftar yang sudah final selalu DITERIMA", () => {
    expect(
      kodeTahap({
        status: "DITERIMA",
        statusKelulusan: "LULUS",
        statusPembayaranTahap2: "DITERIMA",
      })
    ).toBe("DITERIMA")
  })

  it("TIDAK_LULUS didahulukan sebelum tahap pembayaran", () => {
    expect(
      kodeTahap({ statusKelulusan: "TIDAK_LULUS", statusPembayaranTahap1: "DITERIMA" })
    ).toBe("TIDAK_LULUS")
  })

  it("LULUS tanpa bukti tahap 2 = menunggu daftar ulang", () => {
    expect(
      kodeTahap({ statusKelulusan: "LULUS", statusPembayaranTahap2: "BELUM_BAYAR" })
    ).toBe("LULUS_MENUNGGU_DAFTAR_ULANG")
    expect(
      kodeTahap({ statusKelulusan: "LULUS", statusPembayaranTahap2: "DITOLAK" })
    ).toBe("LULUS_MENUNGGU_DAFTAR_ULANG")
  })

  it("LULUS dengan bukti tahap 2 menunggu verifikasi", () => {
    expect(
      kodeTahap({
        statusKelulusan: "LULUS",
        statusPembayaranTahap2: "MENUNGGU_VERIFIKASI",
      })
    ).toBe("TAHAP_2")
  })

  it("tahap 1 menunggu verifikasi vs belum bayar", () => {
    expect(kodeTahap({ statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" })).toBe("TAHAP_1")
    expect(kodeTahap({ statusPembayaranTahap1: "BELUM_BAYAR" })).toBe("BELUM_TAHAP_1")
  })

  it("tahap 1 diterima = menunggu seleksi", () => {
    expect(
      kodeTahap({ statusPembayaranTahap1: "DITERIMA", statusKelulusan: "MENUNGGU_SELEKSI" })
    ).toBe("MENUNGGU_SELEKSI")
  })
})

describe("whereTahap", () => {
  it("tanpa filter menghasilkan undefined", () => {
    expect(whereTahap()).toBeUndefined()
    expect(whereTahap("SEMUA")).toBeUndefined()
    expect(whereTahap("APA_SAJA")).toBeUndefined()
  })

  it("mengecualikan pendaftar final dan tidak lulus dari tahap 1", () => {
    const w = whereTahap("TAHAP_1")
    expect(w).toMatchObject({ statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" })
  })

  it("LULUS menunggu daftar ulang mencakup BELUM_BAYAR dan DITOLAK", () => {
    expect(whereTahap("LULUS_MENUNGGU_DAFTAR_ULANG")).toMatchObject({
      statusKelulusan: "LULUS",
      status: { not: "DITERIMA" },
      statusPembayaranTahap2: { in: ["BELUM_BAYAR", "DITOLAK"] },
    })
  })

  it("DITERIMA dan TIDAK_LULUS memakai kolom yang tepat", () => {
    expect(whereTahap("DITERIMA")).toEqual({ status: "DITERIMA" })
    expect(whereTahap("TIDAK_LULUS")).toEqual({ statusKelulusan: "TIDAK_LULUS" })
  })
})
