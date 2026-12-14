// scripts/e2e/uji-ui-ppdb.mjs
//
// Uji UI pembayaran PPDB dua tahap di Chrome headless (tanpa login).
// Cakupan: halaman publik + guard redirect halaman dashboard.
//
// Pemakaian: node scripts/e2e/uji-ui-ppdb.mjs
// Butuh dev server di E2E_BASE (default http://localhost:3100).

import { launch, connect, init, navigate, evalJs, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const NOMOR_DITERIMA = process.env.E2E_NOMOR_DITERIMA || "REG-2026-00001-ALPT"
const NOMOR_BELUM_BAYAR = process.env.E2E_NOMOR_BELUM || "REG-2026-00032-YDGU"

const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

/** Tunggu sampai teks halaman memuat pola tertentu (kompilasi dev bisa lambat). */
async function tungguTeks(ws, pola, batasMs = 45000) {
  const mulai = Date.now()
  let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (pola.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}

const chrome = await launch()
try {
  const ws = await connect()
  await init(ws)

  // 1. Formulir pendaftaran: hanya biaya tahap 1 + keterangan tahap 2.
  await navigate(ws, `${BASE}/pendaftaran`)
  const teksForm = await tungguTeks(ws, /formulir|pendaftaran/i)
  await shot(ws, ".tmp-e2e/ppdb-01-form.png")
  cek(
    "Formulir pendaftaran terbuka tanpa error",
    /pendaftaran/i.test(teksForm) && !/application error|unhandled/i.test(teksForm),
    `${teksForm.length} karakter`
  )
  cek(
    "Formulir tidak menagih daftar ulang di awal",
    !/daftar ulang:\s*rp/i.test(teksForm)
  )

  // 2. Cek status: form pencarian ada.
  await navigate(ws, `${BASE}/cek-pendaftaran`)
  const teksCek = await tungguTeks(ws, /nomor pendaftaran|cek status/i)
  await shot(ws, ".tmp-e2e/ppdb-02-cek-status.png")
  cek(
    "Halaman cek status siap dipakai",
    /nomor pendaftaran|cek status/i.test(teksCek)
  )

  // 3. Halaman sukses pendaftar DITERIMA (data lama): tahap 2 tampil,
  //    daftar ulang 0 ditampilkan sebagai Gratis.
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR_DITERIMA}`)
  const teksDiterima = await tungguTeks(ws, /pendaftaran|pembayaran/i)
  await shot(ws, ".tmp-e2e/ppdb-03-sukses-diterima.png")
  cek(
    "Pendaftar DITERIMA: daftar ulang 0 tampil sebagai Gratis",
    /gratis/i.test(teksDiterima)
  )
  cek(
    "Pendaftar DITERIMA: halaman tidak error",
    !/application error|unhandled/i.test(teksDiterima)
  )

  // 4. Halaman sukses pendaftar yang belum bayar: hanya tahap 1.
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR_BELUM_BAYAR}`)
  const teksBelum = await tungguTeks(ws, /tahap 1|biaya pendaftaran/i)
  await shot(ws, ".tmp-e2e/ppdb-04-sukses-belum-bayar.png")
  cek(
    "Pendaftar baru: menagih tahap 1 (biaya pendaftaran)",
    /tahap 1|biaya pendaftaran/i.test(teksBelum)
  )
  cek(
    "Pendaftar baru: tidak menampilkan 'Gratis' tahap 2",
    !/gratis/i.test(teksBelum)
  )
  cek(
    "Pendaftar baru: menyebut tahap 2 dibayar setelah LULUS",
    /setelah.{0,60}lulus/i.test(teksBelum)
  )

  // 5. Guard halaman verifikasi pendaftar tanpa sesi → /login.
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await sleep(4000)
  const urlGuard = await evalJs(ws, "location.pathname")
  const teksGuard = await evalJs(ws, "document.body.innerText.slice(0, 300)")
  await shot(ws, ".tmp-e2e/ppdb-05-guard-verifikasi.png")
  cek(
    "Guard: halaman verifikasi tanpa sesi tidak terbuka",
    urlGuard !== "/dashboard/verifikasi-pendaftaran" &&
      !/pembayaran dua tahap|antrean calon santri/i.test(teksGuard),
    `URL akhir ${urlGuard}`
  )

  // 6. Guard halaman biaya PPDB tanpa sesi → /login.
  await navigate(ws, `${BASE}/dashboard/biaya-ppdb`)
  await sleep(2500)
  const urlBiaya = await evalJs(ws, "location.pathname")
  cek(
    "Guard: halaman biaya PPDB tanpa sesi tidak terbuka",
    urlBiaya !== "/dashboard/biaya-ppdb",
    `URL akhir ${urlBiaya}`
  )

  ws.close()
} finally {
  chrome.kill()
}

const gagal = hasil.filter((h) => !h.lolos)
console.log(`\n${hasil.length - gagal.length}/${hasil.length} pemeriksaan lulus`)
process.exitCode = gagal.length === 0 ? 0 : 1
