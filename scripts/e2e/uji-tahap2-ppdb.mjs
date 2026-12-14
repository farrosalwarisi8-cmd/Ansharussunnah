// scripts/e2e/uji-tahap2-ppdb.mjs
// Lanjutan terakhir: dari keadaan LULUS + biayaTahap2Siap=true.
// 1) Pendaftar upload bukti TAHAP 2 (375000).
// 2) ADMIN_KEUANGAN verifikasi tahap 2 -> final DITERIMA.
// 3) Halaman sukses pendaftar: Sudah Diterima.
// Semua keadaan akhir dicek dari DB.

import { launch, connect, init, navigate, evalJs, clickText, typeInto, shot, sleep } from "./cdp.mjs"
import { PrismaClient } from "@prisma/client"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"
const TOKEN = "E2ePpdbTokenUjiAkses2026X1"
const FILE_BUKTI = "C:/Ansharussunnah/sistem-pendaftaran-siswa/.tmp-e2e/bukti-uji-e2e-kecil.jpg"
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
        include: { buktiTransfer: { select: { tahapPembayaran: true, status: true, nominalDiharapkan: true }, orderBy: { waktuUpload: "asc" } } },
      })
    } catch {
      if (i === 3) throw new Error("DB tidak terjangkau setelah 4 percobaan")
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

async function login(ws, email) {
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", email)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => { await evalJs(ws, "document.querySelector(\"button[type='submit']\")?.click()") })
  const mulai = Date.now()
  while (Date.now() - mulai < 45000) {
    const url = await evalJs(ws, "location.pathname")
    if (url.startsWith("/dashboard")) break
    await sleep(800)
  }
  await sleep(1500)
}

async function bukaDetailUji(ws) {
  await tungguTeks(ws, new RegExp(NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), 90000)
  await sleep(1200)
  const cariBtn = "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" + NOMOR + "')) || (e.parentElement && e.parentElement.innerText.includes('" + NOMOR + "'))))"
  for (let attempt = 0; attempt < 3; attempt++) {
    const ok = await klikDiJendela(ws, cariBtn, "Periksa Berkas")
    if (!ok) return false
    await tungguTeks(ws, /Detail Berkas|Memuat detail berkas/i, 25000)
    const teks = await evalJs(ws, "document.body.innerText")
    if (/Detail Berkas|Memuat detail/i.test(teks)) return true
    await sleep(1000)
  }
  return false
}

async function setFileInput(ws, filePath) {
  await ws.send("DOM.enable", {})
  const doc = await ws.send("DOM.getDocument", { depth: 1 })
  const { nodeIds } = await ws.send("DOM.querySelectorAll", { nodeId: doc.root.nodeId, selector: "input[type='file']" })
  if (!nodeIds || nodeIds.length === 0) throw new Error("input file tidak ditemukan")
  await ws.send("DOM.setFileInputFiles", { files: [filePath], nodeId: nodeIds[0] })
  await sleep(600)
}

async function klikUpload(ws) {
  const cariBtn = "[...document.querySelectorAll('main button')].find(e => (e.innerText||'').trim() === 'Upload Bukti Transfer')"
  const info = await evalJs(ws, "(function(){ const el = (" + cariBtn + "); return el ? {disabled: !!el.disabled} : null; })()")
  cek("Pendaftar: tombol submit upload ditemukan & aktif", Boolean(info && !info.disabled), JSON.stringify(info))
  if (!info) return false
  return klikDiJendela(ws, cariBtn, "Upload Bukti Transfer")
}

async function logout(ws) {
  await evalJs(ws, `(() => { const b = [...document.querySelectorAll("button, a")].find(e => /keluar|logout/i.test(e.innerText || "")); if (b) { b.click(); return true; } return false; })()`)
  await sleep(1500)
  const url = await evalJs(ws, "location.pathname")
  if (url.startsWith("/dashboard")) {
    await evalJs(ws, `(() => { Object.keys(localStorage).filter(k => k.includes("@supabase") || k.includes("sb-")).forEach(k => localStorage.removeItem(k)); return true; })()`)
    await navigate(ws, `${BASE}/login`)
    await sleep(1500)
  }
}

const chrome = await launch()
try {
  const ws = await connect()
  await init(ws)

  let db = await dbUji()
  const total2 = Number(db.biayaDaftarUlang) + Number(db.biayaUangGedung) + Number(db.biayaSarpras)
  cek("DB awal: LULUS, siap tahap 2, total snapshot 375000", db.statusKelulusan === "LULUS" && db.biayaTahap2Siap === true && total2 === 375000, `kelulusan=${db.statusKelulusan} siap=${db.biayaTahap2Siap} snapshot=${db.biayaDaftarUlang}+${db.biayaUangGedung}+${db.biayaSarpras} T2=${db.statusPembayaranTahap2}`)

  // 1) Upload tahap 2
  await navigate(ws, `${BASE}/pendaftaran/${NOMOR}/upload-bukti`)
  let teks = await tungguTeks(ws, /Upload Bukti Pembayaran Tahap 2/i, 60000)
  cek("Pendaftar: form tahap 2 terbuka setelah LULUS", /Tahap 2/.test(teks))
  await typeInto(ws, "#token-akses", TOKEN)
  await typeInto(ws, "#nominal-dibayar", "375000")
  await setFileInput(ws, FILE_BUKTI)
  await sleep(800)
  await klikUpload(ws)
  teks = await tungguTeks(ws, /berhasil|menunggu verifikasi/i, 90000)
  await shot(ws, ".tmp-e2e/t2-01-upload.png")
  cek("Pendaftar: upload bukti tahap 2 diterima sistem", /berhasil|menunggu verifikasi/i.test(teks))
  db = await dbUji()
  const bukti2 = db.buktiTransfer.find(b => b.tahapPembayaran === "TAHAP_2")
  cek("DB: bukti TAHAP_2 PENDING, nominal 375000", Boolean(bukti2 && bukti2.status === "PENDING" && Number(bukti2.nominalDiharapkan) === 375000), JSON.stringify(db.buktiTransfer))
  cek("DB: statusPembayaranTahap2 MENUNGGU_VERIFIKASI", db.statusPembayaranTahap2 === "MENUNGGU_VERIFIKASI", db.statusPembayaranTahap2)

  // 2) Keuangan verifikasi tahap 2
  await logout(ws)
  await login(ws, EMAIL_KEUANGAN)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  cek("Keuangan: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuKeu = await evalJs(ws, `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`)
  cek("Keuangan: menu Verifikasi Pendaftar tampil", menuKeu)

  await bukaDetailUji(ws)
  await sleep(1500)
  // Gulir dialog agar panel terbaca
  await evalJs(ws, "(() => { const d = document.querySelector('[role=\"dialog\"]'); if (d) d.scrollTop = d.scrollHeight; return null; })()")
  await sleep(800)
  teks = await evalJs(ws, "document.body.innerText")
  await shot(ws, ".tmp-e2e/t2-02-detail-keuangan.png")
  const adaBtnLulus = await evalJs(ws, "[...document.querySelectorAll('button')].some(e => (e.innerText||'').trim() === 'Tetapkan Lulus')")
  const adaBtnT2 = await evalJs(ws, "[...document.querySelectorAll('button')].some(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))")
  cek("Keuangan: panel tanpa tombol Tetapkan Lulus", !adaBtnLulus)
  cek("Keuangan: tombol Verifikasi Tahap 2 tampil", Boolean(adaBtnT2), `panelDiTeks=${/Pembayaran Dua Tahap/.test(teks)}`)

  const diklik = await klikDiJendela(ws, "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))", "Verifikasi Tahap 2")
  cek("Keuangan: tombol Verifikasi Tahap 2 diklik", diklik)
  await sleep(5000)
  await shot(ws, ".tmp-e2e/t2-03-final.png")
  db = await dbUji()
  cek("DB: final DITERIMA + tahap 2 DITERIMA", db.status === "DITERIMA" && db.statusPembayaranTahap2 === "DITERIMA", `status=${db.status} T2=${db.statusPembayaranTahap2} kelulusan=${db.statusKelulusan}`)
  const bukti2Final = db.buktiTransfer.find(b => b.tahapPembayaran === "TAHAP_2")
  cek("DB: bukti TAHAP_2 berstatus DITERIMA", Boolean(bukti2Final && bukti2Final.status === "DITERIMA"), JSON.stringify(bukti2Final))

  // 3) Halaman sukses
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR}`)
  teks = await tungguTeks(ws, /Sudah Diterima|DITERIMA/i, 60000)
  await shot(ws, ".tmp-e2e/t2-04-sukses.png")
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
