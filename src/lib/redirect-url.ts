// src/lib/redirect-url.ts
//
// Di produksi aplikasi berjalan sebagai Next.js standalone di belakang Nginx:
// request yang masuk ke Node berasal dari proxy (`Host: 127.0.0.1:3000`),
// sehingga `request.nextUrl.origin` berisi alamat internal server. Redirect
// yang dibangun dari origin tersebut menghasilkan `https://localhost:3000/...`
// dan pengguna terlempar ke halaman yang tidak bisa dibuka.
//
// Helper ini menyusun URL redirect dari `NEXT_PUBLIC_APP_URL` (satu-satunya
// sumber nama domain, sehingga tidak ada domain yang di-hardcode), lalu hanya
// memakai header `Host` bila memang masih termasuk domain aplikasi. Header
// `X-Forwarded-Host` sengaja TIDAK dipakai karena bisa dipalsukan klien.
//
// Modul ini murni (tanpa Next.js) supaya mudah dites dengan vitest.

export type BuildPublicUrlOptions = {
  /** Path tujuan, boleh sudah membawa query string. */
  pathname: string
  /** Nilai header `host` dari request. */
  host: string | null
  /** Nilai header `x-forwarded-proto` dari request. */
  forwardedProto: string | null
  /** `process.env.NEXT_PUBLIC_APP_URL`, boleh belum diset. */
  appUrl: string | undefined
  /** Origin request sebagai cadangan terakhir. */
  fallbackOrigin: string
}

type AppUrlInfo = {
  /** Hostname app URL tanpa awalan "www.", huruf kecil. */
  root: string
  origin: string
  protocol: "http:" | "https:"
}

// Mengurai NEXT_PUBLIC_APP_URL. Nilai kosong/rusak dianggap tidak tersedia
// agar pemanggil jatuh ke fallbackOrigin, bukan melempar error saat request.
function parseAppUrl(appUrl: string | undefined): AppUrlInfo | null {
  if (!appUrl) return null

  let parsed: URL
  try {
    parsed = new URL(appUrl)
  } catch {
    return null
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null

  const hostname = parsed.hostname.toLowerCase()
  if (!hostname) return null

  return {
    root: hostname.startsWith("www.") ? hostname.slice(4) : hostname,
    origin: parsed.origin,
    protocol: parsed.protocol,
  }
}

// Label DNS sah: yang boleh mengandung huruf, digit, dan tanda hubung, dan
// TIDAK boleh mengandung "/", "\\", "?", "#", "@", spasi, titik ganda,
// atau karakter lain. Regex ini dipakai sebagai penapis tambahan: kalau
// nilai Host terlihat seperti payload HTTP/URI daripada nama host sungguhan
// (mis. "evil.com/.anshorussunnah.com"), inisial parsing HTTP lebih awal
// sudah bisa saja mentransmisikannya begitu, tapi lebih aman menutupnya di
// sini juga — nilainya akan tidak cocok dan pengguna kembali ke origin app
// URL tanpa pernah membaca header Host itu sebagai nama host.
const DNS_LABEL_HOST_RE =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/

// Bagian host sebelum ":" dalam huruf kecil. Hanya label DNS sah yang
// diterima; nilai yang titipkan payload (slash, backslash, tanya, pagar,
// aro, serta ruang) diterima tapi kemudian ditolak oleh regex dan
// dikembalikan sebagai string kosong.
// Port dari klien tidak pernah dibawa ke URL hasil karena base selalu
// dibangun ulang dari nama host saja; kalau proxynya memakai port publik
// non-standar, port itu tetap tidak ikut (lebih aman daripada meneruskan
// port internal 3000).
function hostnameFromHostHeader(host: string | null): string {
  if (!host) return ""
  const raw = host.split(":")[0].trim().toLowerCase()
  if (!DNS_LABEL_HOST_RE.test(raw)) return ""
  return raw
}

// Protokol hanya dipercaya dari entri pertama X-Forwarded-Proto bila nilainya
// persis "http"/"https". Nilai aneh (mis. "javascript") diabaikan.
function protocolFromForwardedProto(
  forwardedProto: string | null
): "http:" | "https:" | null {
  if (!forwardedProto) return null
  const first = forwardedProto.split(",")[0]?.trim().toLowerCase()
  if (first === "http") return "http:"
  if (first === "https") return "https:"
  return null
}

export function buildPublicUrl(opts: BuildPublicUrlOptions): URL {
  const { pathname, host, forwardedProto, appUrl, fallbackOrigin } = opts

  const app = parseAppUrl(appUrl)

  // Tanpa app URL yang valid, satu-satunya petunjuk yang tersisa adalah origin
  // request (di produksi bisa saja alamat internal, tapi ini lebih baik
  // daripada menebak domain).
  if (!app) return new URL(pathname, fallbackOrigin)

  const hostname = hostnameFromHostHeader(host)

  // Host dipakai hanya bila sama dengan root aplikasi atau subdomain darinya.
  // Contoh: host "anshorussunnah.com.evil.com" TIDAK lolos karena bukan
  // kesamaan maupun akhiran ".anshorussunnah.com".
  const hostCocok =
    hostname !== "" &&
    (hostname === app.root || hostname.endsWith("." + app.root))

  if (!hostCocok) return new URL(pathname, app.origin)

  const protocol = protocolFromForwardedProto(forwardedProto) ?? app.protocol
  return new URL(pathname, `${protocol}//${hostname}`)
}
