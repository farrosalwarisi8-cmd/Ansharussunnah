// src/lib/akses-ppdb.test.ts

import { describe, it, expect } from "vitest"
import {
  bolehMenetapkanKelulusan,
  bolehVerifikasiPembayaranPPDB,
} from "@/lib/akses-ppdb"

describe("bolehVerifikasiPembayaranPPDB", () => {
  it("ADMIN_KEUANGAN boleh melihat pendaftar dan memproses pembayaran", () => {
    expect(bolehVerifikasiPembayaranPPDB("ADMIN_KEUANGAN", false)).toBe(true)
  })

  it("guru hanya boleh bila admin", () => {
    expect(bolehVerifikasiPembayaranPPDB("GURU", true)).toBe(true)
    expect(bolehVerifikasiPembayaranPPDB("GURU", false)).toBe(false)
  })

  it("super admin & admin akademik selalu boleh", () => {
    expect(bolehVerifikasiPembayaranPPDB("SUPER_ADMIN", false)).toBe(true)
    expect(bolehVerifikasiPembayaranPPDB("ADMIN_AKADEMIK", false)).toBe(true)
  })

  it("siswa dan orang tua tidak boleh", () => {
    expect(bolehVerifikasiPembayaranPPDB("SISWA", false)).toBe(false)
    expect(bolehVerifikasiPembayaranPPDB("ORANG_TUA", false)).toBe(false)
  })
})

describe("bolehMenetapkanKelulusan", () => {
  it("ADMIN_KEUANGAN TIDAK boleh menetapkan kelulusan", () => {
    expect(bolehMenetapkanKelulusan("ADMIN_KEUANGAN", true)).toBe(false)
  })

  it("akademik yang berwenang boleh menetapkan kelulusan", () => {
    expect(bolehMenetapkanKelulusan("SUPER_ADMIN", false)).toBe(true)
    expect(bolehMenetapkanKelulusan("ADMIN_AKADEMIK", false)).toBe(true)
    expect(bolehMenetapkanKelulusan("GURU", true)).toBe(true)
    expect(bolehMenetapkanKelulusan("GURU", false)).toBe(false)
  })
})
