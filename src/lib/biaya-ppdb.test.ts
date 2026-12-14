// src/lib/biaya-ppdb.test.ts
//
// Tes helper biaya PPDB dua tahap. Semua rumus nominal WAJIB lewat helper ini
// supaya komponen tidak punya salinan rumus sendiri-sendiri.

import { describe, it, expect } from "vitest"
import {
  BIAYA_PPDB_DEFAULT,
  biayaTahap2Siap,
  hitungBiayaTahap1,
  hitungBiayaTahap2,
  hitungTotalBiayaPPDB,
  resolveBiayaJenjang,
  totalBiayaPPDB,
} from "@/lib/biaya-ppdb"

describe("resolveBiayaJenjang — komponen daftar ulang", () => {
  it("memakai default 0 bila kolom jenjang NULL (admin belum menetapkan)", () => {
    const biaya = resolveBiayaJenjang("Madrasah Ibtidaiyyah", {
      biayaPendaftaranPPDB: null,
      biayaDaftarUlang: null,
      biayaUangGedung: null,
      biayaSarpras: null,
    })

    expect(biaya.biayaDaftarUlang).toBe(BIAYA_PPDB_DEFAULT.daftarUlang)
    expect(biaya.biayaDaftarUlang).toBe(0)
  })

  it("memakai nilai admin bila kolom jenjang terisi (string Decimal Prisma)", () => {
    const biaya = resolveBiayaJenjang("Aliyah", {
      biayaPendaftaranPPDB: "100000",
      biayaDaftarUlang: "350000",
      biayaUangGedung: "1000000",
      biayaSarpras: "250000",
    })

    expect(biaya.biayaDaftarUlang).toBe(350_000)
  })

  it("menolak nilai negatif dan kembali ke default", () => {
    const biaya = resolveBiayaJenjang("MTs", {
      biayaPendaftaranPPDB: null,
      biayaDaftarUlang: "-5",
      biayaUangGedung: null,
      biayaSarpras: null,
    })

    expect(biaya.biayaDaftarUlang).toBe(0)
  })

  it("membedakan NULL (belum diatur) dan 0 (gratis) lewat daftarUlangDiatur", () => {
    const belumDiatur = resolveBiayaJenjang("MTs", {
      biayaPendaftaranPPDB: null,
      biayaDaftarUlang: null,
      biayaUangGedung: null,
      biayaSarpras: null,
    })
    const gratis = resolveBiayaJenjang("MTs", {
      biayaPendaftaranPPDB: null,
      biayaDaftarUlang: 0,
      biayaUangGedung: null,
      biayaSarpras: null,
    })

    // Nominal tampilan sama-sama 0, tetapi status konfigurasinya berbeda.
    expect(belumDiatur.biayaDaftarUlang).toBe(0)
    expect(gratis.biayaDaftarUlang).toBe(0)
    expect(belumDiatur.daftarUlangDiatur).toBe(false)
    expect(gratis.daftarUlangDiatur).toBe(true)
  })

  it("biayaTahap2Siap hanya true bila nilainya tersimpan", () => {
    expect(biayaTahap2Siap({ biayaDaftarUlang: null })).toBe(false)
    expect(biayaTahap2Siap({ biayaDaftarUlang: 0 })).toBe(true)
    expect(biayaTahap2Siap({ biayaDaftarUlang: "250000" })).toBe(true)
  })

  it("tidak mengarang nominal daftar ulang dari komponen lain", () => {
    const biaya = resolveBiayaJenjang("Aliyah", {
      biayaPendaftaranPPDB: "100000",
      biayaDaftarUlang: null,
      biayaUangGedung: "1000000",
      biayaSarpras: "250000",
    })

    expect(biaya.biayaDaftarUlang).toBe(0)
    expect(hitungBiayaTahap2(biaya)).toBe(1_250_000)
  })
})

describe("hitungBiayaTahap1 / Tahap2 / Total", () => {
  const biaya = {
    biayaPendaftaran: 100_000,
    biayaDaftarUlang: 300_000,
    biayaUangGedung: 600_000,
    biayaSarpras: 250_000,
  }

  it("tahap 1 hanya biaya pendaftaran", () => {
    expect(hitungBiayaTahap1(biaya)).toBe(100_000)
  })

  it("tahap 2 = daftar ulang + uang gedung + sarpras", () => {
    expect(hitungBiayaTahap2(biaya)).toBe(1_150_000)
  })

  it("total keseluruhan adalah jumlah kedua tahap", () => {
    expect(hitungTotalBiayaPPDB(biaya)).toBe(1_250_000)
    // Alias lama tetap konsisten agar pemanggil lama tidak salah hitung.
    expect(totalBiayaPPDB(biaya)).toBe(1_250_000)
  })

  it("perubahan tarif jenjang tidak mengubah nominal pendaftaran lama", () => {
    // Snapshot pada record pendaftaran: hitungan atas snapshot lama tidak
    // berubah meski BIAYA_PPDB_DEFAULT berubah.
    const snapshotLama = { ...biaya }
    const tarifBaru = {
      ...biaya,
      biayaDaftarUlang: biaya.biayaDaftarUlang * 2,
      biayaUangGedung: biaya.biayaUangGedung * 2,
    }

    expect(hitungBiayaTahap2(snapshotLama)).toBe(1_150_000)
    // 600.000 + 1.200.000 + 250.000 = 2.050.000
    expect(hitungBiayaTahap2(tarifBaru)).toBe(2_050_000)
  })
})
