// scripts/e2e/uji-keuangan-ppdb.mjs
// Bagian terakhir: ADMIN_KEUANGAN (sesi browser BARU) memverifikasi tahap 2.
// Keadaan awal DB: LULUS, bukti TAHAP_2 PENDING 375000, T2 MENUNGGU_VERIFIKASI.

import { launch, connect, init, navigate, evalJs, clickText, typeInto, shot, sleep } from "./cdp.mjs"
import { PrismaClient } from "@prisma/client"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"
const ID_UJI = "cmxn7jw0n000avpqw529zv6gp"

const prisma = new PrismaClient()
const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

async function dbUji() {
  for (let i = 0; i < 4; i++) {
    try {
      return await prisma.pendaftaran.findUnique({
        where: { id: ID_UJI },
        include: { buktiTransfer: { select: { tahapPembayaran: true, status: true }, orderBy: { waktuUpload: "asc" } } },
      })
    } catch {
      if (i === 3) throw new Error("DB tidak terjangkau")
      await sleep(5000)
    }
  }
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

async function klikDiJendela(ws, cariJs, label) {
  for (let percobaan = 0; percobaan < 8; percobaan++) {
    const ada = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()")
    if (!ada) { await sleep(700); continue }
    await sleep(600)
    await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); if (r.bottom > window.innerHeight) window.scrollBy(0, r.bottom - window.innerHeight + 80); if (r.top < 0) window.scrollBy(0, r.top - 80); return null; })()")
    await sleep(400)
    const t = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height, disabled: !!el.disabled}; })()")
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

const chrome = await launch()
try {
  const ws = await connect()
  await init(ws)

  const dbAwal = await dbUji()
  cek("DB awal: T2 PENDING menunggu verifikasi", dbAwal.statusPembayaranTahap2 === "MENUNGGU_VERIFIKASI", `status=${dbAwal.status} T2=${dbAwal.statusPembayaranTahap2} kelulusan=${dbAwal.statusKelulusan}`)

  // Login keuangan di sesi baru.
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", EMAIL_KEUANGAN)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => { await evalJs(ws, "document.querySelector(\"button[type='submit']\")?.click()") })
  let url = ""
  const mulai = Date.now()
  while (Date.now() - mulai < 45000) {
    url = await evalJs(ws, "location.pathname")
    if (url.startsWith("/dashboard")) break
    await sleep(800)
  }
  cek("Keuangan: login sampai ke dashboard", url.startsWith("/dashboard"), url)
  await sleep(1500)

  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  let teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await shot(ws, ".tmp-e2e/keu-01-list.png")
  cek("Keuangan: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuKeu = await evalJs(ws, `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`)
  cek("Keuangan: menu Verifikasi Pendaftar tampil", menuKeu)

  // Buka detail pendaftar uji.
  await tungguTeks(ws, new RegExp(NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), 90000)
  await sleep(1200)
  const cariBtn = "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" + NOMOR + "')) || (e.parentElement && e.parentElement.innerText.includes('" + NOMOR + "'))))"
  let terbuka = false
  for (let attempt = 0; attempt < 3 && !terbuka; attempt++) {
    await klikDiJendela(ws, cariBtn, "Periksa Berkas")
    await tungguTeks(ws, /Detail Berkas|Memuat detail berkas/i, 25000)
    teks = await evalJs(ws, "document.body.innerText")
    terbuka = /Detail Berkas|Memuat detail/i.test(teks)
    if (!terbuka) { console.log("  dialog belum terbuka, ulangi..."); await sleep(1000) }
  }
  cek("Keuangan: dialog detail terbuka", terbuka)
  await sleep(2000)
  await evalJs(ws, "(() => { const d = document.querySelector('[role=\"dialog\"]'); if (d) d.scrollTop = d.scrollHeight; return null; })()")
  await sleep(800)
  teks = await evalJs(ws, "document.body.innerText")
  await shot(ws, ".tmp-e2e/keu-02-detail.png")
  cek("Keuangan: panel Pembayaran Dua Tahap tampil", /Pembayaran Dua Tahap/.test(teks))
  const adaBtnLulus = await evalJs(ws, "[...document.querySelectorAll('button')].some(e => (e.innerText||'').trim() === 'Tetapkan Lulus')")
  const adaBtnT2 = await evalJs(ws, "[...document.querySelectorAll('button')].some(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))")
  cek("Keuangan: panel tanpa tombol Tetapkan Lulus", !adaBtnLulus)
  cek("Keuangan: tombol Verifikasi Tahap 2 tampil", Boolean(adaBtnT2))

  const diklik = await klikDiJendela(ws, "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))", "Verifikasi Tahap 2")
  cek("Keuangan: tombol Verifikasi Tahap 2 diklik", diklik)
  await sleep(5000)
  await shot(ws, ".tmp-e2e/keu-03-final.png")
  const db = await dbUji()
  cek("DB: final DITERIMA + tahap 2 DITERIMA", db.status === "DITERIMA" && db.statusPembayaranTahap2 === "DITERIMA", `status=${db.status} T2=${db.statusPembayaranTahap2} kelulusan=${db.statusKelulusan}`)
  const bukti2 = db.buktiTransfer.find(b => b.tahapPembayaran === "TAHAP_2")
  cek("DB: bukti TAHAP_2 berstatus DITERIMA", Boolean(bukti2 && bukti2.status === "DITERIMA"), JSON.stringify(bukti2))

  // Halaman sukses pendaftar
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR}`)
  teks = await tungguTeks(ws, /Sudah Diterima|DITERIMA/i, 60000)
  await shot(ws, ".tmp-e2e/keu-04-sukses.png")
  cek("Pendaftar: halaman sukses final Sudah Diterima", /Sudah Diterima/.test(teks))
  cek("Pendaftar: subjudul final benar", /sudah diterima/i.test(teks))

  ws.close()
} catch (err) {
  console.error("ERROR:", err.message)
  hasil.push({ label: `pengecualian: ${err.message}`, lolos: false })
} finally {
  chrome.kill()
  await prisma.$disconnect()
}

const gagal = hasil.filter(h => !h.lolos)
console.log(`\n${hasil.length - gagal.length}/${hasil.length} pemeriksaan lulus`)
process.exitCode = gagal.length === 0 ? 0 : 1
