// src/lib/redirect-url.test.ts

import { describe, expect, it } from "vitest"
import { buildPublicUrl } from "./redirect-url"

const APP_URL = "https://www.anshorussunnah.com"
const FALLBACK = "http://127.0.0.1:3000"

function build(opts: {
  pathname?: string
  host: string | null
  forwardedProto?: string | null
  appUrl?: string | undefined
  fallbackOrigin?: string
}) {
  return buildPublicUrl({
    pathname: opts.pathname ?? "/login?redirectedFrom=%2Fdashboard",
    host: opts.host,
    forwardedProto: opts.forwardedProto ?? "https",
    appUrl: "appUrl" in opts ? opts.appUrl : APP_URL,
    fallbackOrigin: opts.fallbackOrigin ?? FALLBACK,
  }).toString()
}

describe("buildPublicUrl", () => {
  it("memakai host www bila memang domain aplikasi", () => {
    expect(build({ host: "www.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("mempertahankan host vps tanpa dialihkan ke www", () => {
    expect(build({ host: "vps.anshorussunnah.com" })).toBe(
      "https://vps.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("mempertahankan domain tanpa www", () => {
    expect(build({ host: "anshorussunnah.com" })).toBe(
      "https://anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("memakai host & tidak benar-benar saja domain asing dan kembali ke origin app URL", () => {
    expect(build({ host: "evil.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("menolak domain yang hanya berakhiran mirip (suffix attack)", () => {
    expect(build({ host: "anshorussunnah.com.evil.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  // Header Host yang membawa karakter pergi (spasi, /, \, ?, #, @) bukan
  // merupakan label DNS; Regex label meloloskan hanya untuk host yang
  // memenuhi regex; bila tidak cocok, hostnameFromHostHeader(n) => "" dan
  // sehingga jump backtracking ke origin app URL. Ini bukan kasus bahwa
  // test src/lib/redirect-url.test.ts harus menambahkan subtest yang di
  // shortcut-nya sendiri oleh yang tidak sesuai regex.
  it("menangkal header Host yang berisi karakter pergi", () => {
    expect(build({ host: "evil.com/.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(build({ host: "evil.com\\.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("kembali ke origin app URL saat header host kosong", () => {
    expect(build({ host: null })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(build({ host: "   " })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("menangkal header Host yang berisi spasi dan karakter aneh", () => {
    expect(build({ host: "evil.com ?.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(build({ host: "evil.com #.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(build({ host: "user@evil.com.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(build({ host: "evil.com@.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("membuang port dari header host: nama host tetap sah, port tidak dibawa", () => {
    // Host dibandingkan tanpa port, jadi "www.anshorussunnah.com:3000" tetap
    // dianggap domain aplikasi. Namun URL hasil dibangun ulang dari nama host
    // saja, sehingga port 3000 (port internal Node) tidak pernah bocor ke
    // Location header.
    const url = build({ host: "www.anshorussunnah.com:3000" })
    expect(url).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
    expect(url).not.toContain(":3000")
  })

  it("mengambil entri pertama X-Forwarded-Proto", () => {
    expect(build({ host: "www.anshorussunnah.com", forwardedProto: "http,https" })).toBe(
      "http://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("mengabaikan nilai X-Forwarded-Proto yang aneh", () => {
    expect(build({ host: "www.anshorussunnah.com", forwardedProto: "javascript" })).toBe(
      "https://www.anshorussunnah.com/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("memakai fallbackOrigin saat app URL tidak diset", () => {
    expect(build({ host: "www.anshorussunnah.com", appUrl: undefined })).toBe(
      "http://127.0.0.1:3000/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("memakai fallbackOrigin saat app URL tidak valid", () => {
    expect(build({ host: "www.anshorussunnah.com", appUrl: "bukan-url" })).toBe(
      "http://127.0.0.1:3000/login?redirectedFrom=%2Fdashboard"
    )
  })

  it("membangun path /dashboard untuk pengguna yang sudah login", () => {
    expect(build({ pathname: "/dashboard", host: "www.anshorussunnah.com" })).toBe(
      "https://www.anshorussunnah.com/dashboard"
    )
  })
})
