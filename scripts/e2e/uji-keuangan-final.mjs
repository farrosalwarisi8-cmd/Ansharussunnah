// scripts/e2e/uji-keuangan-final.mjs
// Login ADMIN_KEUANGAN sesi baru -> Verifikasi Tahap 2 -> final DITERIMA.
// Memakai nomor pendaftaran (bukan ID hardcode) dan polling DB setelah klik.
import { PrismaClient } from "@prisma/client"
import { launch, connect, init, navigate, evalJs, click, clickText, typeInto, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"

const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

async function tungguTeks(ws, pola, batasMs = 60000) {
  const mulai = Date.now(); let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (pola.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}
async function tungguUrl(ws, pola, batasMs = 45000) {
  const mulai = Date.now(); let url = ""
  while (Date.now() - mulai < batasMs) {
    url = await evalJs(ws, "location.pathname")
    if (pola.test(url)) return url
    await sleep(800)
  }
  return url
}
async function klikDiJendela(ws, cariJs, label) {
  for (let i = 0; i < 8; i++) {
    const ada = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()")
    if (!ada) { await sleep(600); continue }
    await sleep(600)
    const t = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height, disabled: !!el.disabled}; })()")
    if (!t) continue
    const iw = await evalJs(ws, "window.innerWidth"), ih = await evalJs(ws, "window.innerHeight")
    const diDalam = t.x >= 0 && t.x <= iw && t.y >= 0 && t.y <= ih && t.w > 0
    console.log("  klik " + label + ": " + JSON.stringify(t) + " diDalam=" + diDalam)
    if (!diDalam) continue
    await ws.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: t.x, y: t.y }); await sleep(250)
    await ws.send("Input.dispatchMouseEvent", { type: "mousePressed", x: t.x, y: t.y, button: "left", clickCount: 1 }); await sleep(150)
    await ws.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: t.x, y: t.y, button: "left", clickCount: 1 }); await sleep(500)
    return true
  }
  console.log("  klik " + label + ": GAGAL"); return false
}
async function bukaDetailUji(ws) {
  const esc = NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  await tungguTeks(ws, new RegExp(esc), 90000)
  await sleep(1200)
  const cariBtn =
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" +
    NOMOR + "')) || (e.parentElement && e.parentElement.innerText.includes('" + NOMOR + "'))))"
  await klikDiJendela(ws, cariBtn, "Periksa Berkas")
}
async function tungguPanelSiap(ws, batasMs = 90000) {
  const mulai = Date.now(); let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (/Pembayaran Dua Tahap/.test(teks) && !/Memuat detail berkas/.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}

const prisma = new PrismaClient()
const chrome = await launch()
try {
  const awal = await prisma.pendaftaran.findUnique({ where: { nomorPendaftaran: NOMOR }, select: { status: true, statusPembayaranTahap2: true, statusKelulusan: true } })
  cek("DB awal: T2 PENDING menunggu verifikasi", awal?.statusPembayaranTahap2 === "MENUNGGU_VERIFIKASI" && awal?.statusKelulusan === "LULUS", JSON.stringify(awal))

  const ws = await connect(); await init(ws)
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", EMAIL_KEUANGAN)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => { await click(ws, "button[type='submit']") })
  const urlDasbor = await tungguUrl(ws, /dashboard/)
  await sleep(1500)
  cek("Keuangan: login sampai ke dashboard", /dashboard/.test(urlDasbor), urlDasbor)

  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  let teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  cek("Keuangan: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuAda = await evalJs(ws, `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`)
  cek("Keuangan: menu Verifikasi Pendaftar tampil", menuAda)

  await bukaDetailUji(ws)
  teks = await tungguPanelSiap(ws)
  await shot(ws, ".tmp-e2e/keu-final-01-detail.png")
  cek("Keuangan: dialog detail + panel terbuka", /Pembayaran Dua Tahap/.test(teks))
  cek("Keuangan: panel tanpa tombol Tetapkan Lulus", !/Tetapkan Lulus/.test(teks))
  cek("Keuangan: tombol Verifikasi Tahap 2 tampil", /Verifikasi Tahap 2/.test(teks))

  const diklik = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))",
    "Verifikasi Tahap 2",
  )
  cek("Keuangan: tombol Verifikasi Tahap 2 diklik", diklik)

  // Polling DB langsung (finalisasi Auth+transaksi bisa beberapa detik).
  let fin = null
  for (let i = 0; i < 30; i++) {
    await sleep(3000)
    fin = await prisma.pendaftaran.findUnique({
      where: { nomorPendaftaran: NOMOR },
      select: { status: true, statusPembayaranTahap2: true, statusKelulusan: true, buktiTransfer: { select: { tahapPembayaran: true, status: true } } },
    })
    if (fin?.status === "DITERIMA") break
    if (fin?.statusPembayaranTahap2 === "MENUNGGU_VERIFIKASI" && i > 4) break
  }
  teks = await evalJs(ws, "document.body.innerText").catch(() => "")
  await shot(ws, ".tmp-e2e/keu-final-02-setelah-klik.png")
  cek("DB: final DITERIMA + tahap 2 DITERIMA", fin?.status === "DITERIMA" && fin?.statusPembayaranTahap2 === "DITERIMA", JSON.stringify(fin))
  const bukti2 = fin?.buktiTransfer?.find((b) => b.tahapPembayaran === "TAHAP_2")
  cek("DB: bukti TAHAP_2 berstatus DITERIMA", bukti2?.status === "DITERIMA", JSON.stringify(bukti2))

  // Akun siswa terbuat (user SISWA + row siswa tertaut pendaftaran).
  const siswa = await prisma.siswa.findFirst({ where: { pendaftaranId: (await prisma.pendaftaran.findUnique({ where: { nomorPendaftaran: NOMOR }, select: { id: true } }))?.id, deleted_at: null }, select: { id: true, nisn: true } })
  cek("DB: record Siswa terbuat untuk pendaftar uji", Boolean(siswa), JSON.stringify(siswa))

  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR}`)
  teks = await tungguTeks(ws, /Sudah Diterima|DITERIMA/i)
  await shot(ws, ".tmp-e2e/keu-final-03-sukses.png")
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

const gagal = hasil.filter((h) => !h.lolos)
console.log(`\n${hasil.length - gagal.length}/${hasil.length} pemeriksaan lulus`)
process.exitCode = gagal.length === 0 ? 0 : 1
