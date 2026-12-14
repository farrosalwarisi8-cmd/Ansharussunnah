// scripts/e2e/uji-konfigurasi-tahap2.mjs
// Bukti UI: Tetapkan Lulus DITOLAK saat biaya tahap 2 belum disimpan
// (pesan konfigurasi), lalu berhasil setelah biaya disimpan lewat UI.
// Prasyarat: data uji dibuat (buat) DAN reset ke MENUNGGU_SELEKSI +
// jenjang biayaDaftarUlang NULL (lihat scripts/proxy-test.mjs).

import { launch, connect, init, navigate, evalJs, click, clickText, typeInto, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_AKADEMIK = "e2e-ppdb-akademik@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"

const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

async function tungguTeks(ws, pola, batasMs = 60000) {
  const mulai = Date.now()
  let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (pola.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}

async function tungguUrl(ws, pola, batasMs = 45000) {
  const mulai = Date.now()
  let url = ""
  while (Date.now() - mulai < batasMs) {
    url = await evalJs(ws, "location.pathname")
    if (pola.test(url)) return url
    await sleep(800)
  }
  return url
}

async function klikDiJendela(ws, cariJs, label) {
  for (let percobaan = 0; percobaan < 8; percobaan++) {
    const ada = await evalJs(
      ws,
      "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()",
    )
    if (!ada) { await sleep(600); continue }
    await sleep(600)
    const t = await evalJs(
      ws,
      "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height, disabled: !!el.disabled}; })()",
    )
    if (!t) continue
    const iw = await evalJs(ws, "window.innerWidth")
    const ih = await evalJs(ws, "window.innerHeight")
    const diDalam = t.x >= 0 && t.x <= iw && t.y >= 0 && t.y <= ih && t.w > 0 && t.h > 0
    console.log("  klik " + label + ": " + JSON.stringify(t) + " diDalam=" + diDalam)
    if (!diDalam) continue
    await ws.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: t.x, y: t.y })
    await sleep(250)
    await ws.send("Input.dispatchMouseEvent", { type: "mousePressed", x: t.x, y: t.y, button: "left", clickCount: 1 })
    await sleep(150)
    await ws.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: t.x, y: t.y, button: "left", clickCount: 1 })
    await sleep(500)
    return true
  }
  console.log("  klik " + label + ": GAGAL")
  return false
}

async function login(ws, email) {
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", email)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => { await click(ws, "button[type='submit']") })
  await tungguUrl(ws, /dashboard/)
  await sleep(1500)
}

async function bukaDetailUji(ws) {
  const esc = NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  await tungguTeks(ws, new RegExp(esc), 90000)
  await sleep(1200)
  const cariBtn =
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" +
    NOMOR + "')) || (e.parentElement && e.parentElement.innerText.includes('" + NOMOR + "'))))"
  const ok = await klikDiJendela(ws, cariBtn, "Periksa Berkas")
  return ok
}

async function tungguPanelSiap(ws, batasMs = 90000) {
  const mulai = Date.now()
  let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (/Pembayaran Dua Tahap/.test(teks) && !/Memuat detail berkas/.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}

const chrome = await launch()
try {
  const ws = await connect()
  await init(ws)
  await login(ws, EMAIL_AKADEMIK)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  let teks = await tungguPanelSiap(ws)
  await shot(ws, ".tmp-e2e/konfig-01-panel.png")
  cek("Panel dua tahap tampil (detail selesai dimuat)", /Pembayaran Dua Tahap/.test(teks))

  // Klik Tetapkan Lulus BELUM ada konfigurasi -> pesan penolakan.
  const diklik = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus",
  )
  cek("Tombol Tetapkan Lulus diklik", diklik)
  teks = await tungguTeks(ws, /Konfigurasi biaya tahap 2 belum disimpan/i, 30000)
  await sleep(800)
  teks = await evalJs(ws, "document.body.innerText")
  await shot(ws, ".tmp-e2e/konfig-02-ditolak.png")
  cek(
    "LULUS tanpa konfigurasi tahap 2 ditolak (pesan konfigurasi)",
    /Konfigurasi biaya tahap 2 belum disimpan/i.test(teks),
    teks.slice(0, 200).replace(/\n/g, " "),
  )

  // Simpan biaya daftar ulang lewat UI.
  await navigate(ws, `${BASE}/dashboard/biaya-ppdb`)
  teks = await tungguTeks(ws, /Biaya PPDB|Belum disimpan/i)
  cek("Indikator Belum disimpan tampil", /Belum disimpan/.test(teks))
  const diisi = await evalJs(
    ws,
    `(function() {
      const rows = [...document.querySelectorAll("tr")];
      const row = rows.find(r => (r.innerText||"").includes("E2EPPDB"));
      if (!row) return "baris tidak ditemukan";
      const target = row.querySelectorAll("input")[1];
      if (!target) return "input daftar ulang tidak ada";
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(target, "75000");
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return "ok";
    })()`,
  )
  cek("Input daftar ulang terisi 75000", diisi === "ok", String(diisi))
  await sleep(500)
  const klikSimpan = await evalJs(
    ws,
    `(function() {
      const rows = [...document.querySelectorAll("tr")];
      const row = rows.find(r => (r.innerText||"").includes("E2EPPDB"));
      if (!row) return "baris tidak ditemukan";
      const b = [...row.querySelectorAll("button")].find(e => (e.innerText||"").trim().startsWith("Simpan"));
      if (!b) return "tombol simpan tidak ada";
      b.click(); return "ok";
    })()`,
  )
  cek("Tombol Simpan diklik", klikSimpan === "ok", String(klikSimpan))
  teks = await tungguTeks(ws, /Tersimpan/, 30000)
  cek("Indikator menjadi Tersimpan", /Tersimpan/.test(teks))

  // Tetapkan Lulus SEKARANG harus berhasil.
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  teks = await tungguPanelSiap(ws)
  await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus",
  )
  teks = await tungguTeks(ws, /LULUS/i, 60000)
  await shot(ws, ".tmp-e2e/konfig-03-lulus.png")
  cek("Setelah konfigurasi: LULUS ditetapkan", /LULUS/i.test(teks))

  ws.close()
} catch (err) {
  console.error("ERROR:", err.message)
  hasil.push({ label: `pengecualian: ${err.message}`, lolos: false })
} finally {
  chrome.kill()
}

const gagal = hasil.filter((h) => !h.lolos)
console.log(`\n${hasil.length - gagal.length}/${hasil.length} pemeriksaan lulus`)
process.exitCode = gagal.length === 0 ? 0 : 1
