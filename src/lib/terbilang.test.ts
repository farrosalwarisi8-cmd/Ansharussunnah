import { describe, it, expect } from "vitest"
import { angkaKeTerbilang, angkaKeHuruf } from "@/lib/terbilang"

describe("angkaKeTerbilang", () => {
  it("mengubah angka rapor umum ke huruf kapital", () => {
    expect(angkaKeTerbilang(1045)).toBe("Seribu Empat Puluh Lima")
    expect(angkaKeTerbilang(100)).toBe("Seratus")
    expect(angkaKeTerbilang(97)).toBe("Sembilan Puluh Tujuh")
    expect(angkaKeTerbilang(84)).toBe("Delapan Puluh Empat")
    expect(angkaKeTerbilang(0)).toBe("Nol")
    expect(angkaKeTerbilang(null)).toBe("-")
  })

  it("membulatkan desimal ke bilangan bulat", () => {
    expect(angkaKeTerbilang(94.5)).toBe("Sembilan Puluh Lima")
    expect(angkaKeTerbilang(92.9)).toBe("Sembilan Puluh Tiga")
  })
})

describe("angkaKeHuruf", () => {
  it("memetakan rentang 90/80/70/60 ke A/B/C/D/E", () => {
    expect(angkaKeHuruf(95)).toBe("A")
    expect(angkaKeHuruf(84)).toBe("B")
    expect(angkaKeHuruf(75)).toBe("C")
    expect(angkaKeHuruf(61)).toBe("D")
    expect(angkaKeHuruf(50)).toBe("E")
    expect(angkaKeHuruf(null)).toBe("-")
  })
})
