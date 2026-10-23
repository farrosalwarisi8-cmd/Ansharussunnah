// src/lib/kontak.test.ts

import { describe, it, expect } from "vitest"
import {
  emailInternalWali,
  emailValid,
  formatNoHpTampil,
  isEmailInternal,
  labelKontak,
  normalisasiEmail,
  normalisasiNoHp,
  nomorHpValid,
  usernameDariNoHp,
} from "@/lib/kontak"

describe("kontak — normalisasi No. HP/WhatsApp", () => {
  it("mengubah 08… menjadi 62…", () => {
    expect(normalisasiNoHp("081234567890")).toBe("6281234567890")
  })

  it("mempertahankan 62… dan membuang pemisah", () => {
    expect(normalisasiNoHp("+62 812-3456-7890")).toBe("6281234567890")
    expect(normalisasiNoHp("6281234567890")).toBe("6281234567890")
  })

  it("menambahkan 62 bila diawali 8", () => {
    expect(normalisasiNoHp("81234567890")).toBe("6281234567890")
  })

  it("mengembalikan string kosong bila tidak ada digit", () => {
    expect(normalisasiNoHp("")).toBe("")
    expect(normalisasiNoHp(null)).toBe("")
    expect(normalisasiNoHp("abc")).toBe("")
  })

  it("memvalidasi nomor Indonesia setelah normalisasi", () => {
    expect(nomorHpValid("081234567890")).toBe(true)
    expect(nomorHpValid("+62 812 3456 7890")).toBe(true)
    expect(nomorHpValid("12345")).toBe(false)
    expect(nomorHpValid("")).toBe(false)
  })

  it("menampilkan kembali dalam format 08…", () => {
    expect(formatNoHpTampil("6281234567890")).toBe("081234567890")
    expect(formatNoHpTampil("")).toBe("")
  })
})

describe("kontak — email", () => {
  it("normalisasi trim + lowercase", () => {
    expect(normalisasiEmail("  Budi@Example.COM ")).toBe("budi@example.com")
  })

  it("string kosong dianggap 'tidak diisi' (valid)", () => {
    expect(emailValid("")).toBe(true)
    expect(emailValid(undefined)).toBe(true)
    expect(emailValid("bukan-email")).toBe(false)
  })

  it("membuat email internal untuk akun wali tanpa email", () => {
    expect(emailInternalWali("REG-2026-00001")).toBe(
      "ortu.reg202600001@sekolah.internal"
    )
  })

  it("mengenali email internal (tidak boleh dikirimi email)", () => {
    expect(isEmailInternal(emailInternalWali("REG-2026-00001"))).toBe(true)
    expect(isEmailInternal("Ortu.REG202600001@Sekolah.Internal")).toBe(true)
    expect(isEmailInternal("budi@example.com")).toBe(false)
    expect(isEmailInternal("sekolah.internal@example.com")).toBe(false)
    expect(isEmailInternal("")).toBe(false)
  })

  it("username login dari nomor HP adalah bentuk kanonik", () => {
    expect(usernameDariNoHp("0812-3456-7890")).toBe("6281234567890")
    expect(usernameDariNoHp("")).toBeNull()
  })

  it("label kontak mengutamakan nomor HP", () => {
    expect(labelKontak({ noHp: "62812", email: "a@b.com" })).toBe(
      "WhatsApp 62812"
    )
    expect(labelKontak({ email: "a@b.com" })).toBe("email a@b.com")
    expect(labelKontak({})).toBe("kontak yang terdaftar")
  })
})
