// scripts/e2e/uji-token-baru.mjs
// Bukti browser tombol Terbitkan Token Baru:
// login ADMIN_AKADEMIK -> detail pendaftar uji -> klik Terbitkan Token Baru
// -> dialog konfirmasi -> cocokkan hash token di DB (Prisma).
// Server harus dijalankan dengan FONNTE_TOKEN= RESEND_API_KEY= kosong.
import { PrismaClient } from "@prisma/client"
import { createHash } from "node:crypto"
import { launch, connect, init, navigate, evalJs, click, clickText, typeInto, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_AKADEMIK = "e2e-ppdb-akademik@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"
const TOKEN_LAMA = "E2ePpdbTokenUjiAkses2026X1"

const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

async function tungguTeks(ws, pola, batasMs = 90000) {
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
  for (let i = 0; i < 10; i++) {
    const ada = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()")
    if (!ada) { await sleep(700); continue }
    await sleep(600)
    const t = await evalJs(ws, "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height, disabled: !!el.disabled}; })()")
    if (!t) continue
    const iw = await evalJs(ws, "window.innerWidth"), ih = await evalJs(ws, "window.innerHeight")
    const diDalam = t.x >= 0 && t.x <= iw && t.y >= 0 && t.y <= ih && t.w > 0 && !t.disabled
    console.log("  klik " + label + ": " + JSON.stringify(t) + " diDalam=" + diDalam)
    if (!diDalam) continue
    await ws.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: t.x, y: t.y }); await sleep(250)
    await ws.send("Input.dispatchMouseEvent", { type: "mousePressed", x: t.x, y: t.y, button: "left", clickCount: 1 }); await sleep(150)
    await ws.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: t.x, y: t.y, button: "left", clickCount: 1 }); await sleep(600)
    return true
  }
  console.log("  klik " + label + ": GAGAL"); return false
}

const prisma = new PrismaClient()
const chrome = await launch()
try {
  const awal = await prisma.pendaftaran.findUnique({
    where: { nomorPendaftaran: NOMOR },
    select: { status: true, tokenAksesHash: true, tokenAksesExpiraAt: true },
  })
  const hashLama = createHash("sha256").update(TOKEN_LAMA).digest("hex")
  cek("DB awal: hash token lama cocok", awal?.tokenAksesHash === hashLama, `status=${awal?.status}`)

  const ws = await connect(); await init(ws)
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", EMAIL_AKADEMIK)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => { await click(ws, "button[type='submit']") })
  const urlDasbor = await tungguUrl(ws, /dashboard/)
  await sleep(1500)
  cek("Akademik: login sampai dashboard", /dashboard/.test(urlDasbor), urlDasbor)

  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  const esc = NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  let teks = await tungguTeks(ws, new RegExp(esc))
  cek("Akademik: pendaftar uji tampil di daftar", new RegExp(esc).test(teks))

  const cariBtn =
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" +
    NOMOR + "')) || (e.parentElement && e.parentElement.innerText.includes('" + NOMOR + "'))))"
  await klikDiJendela(ws, cariBtn, "Periksa Berkas")
  // Pendaftar uji berstatus MENUNGGU_PEMBAYARAN: panel Pembayaran Dua Tahap
  // tidak tampil; tombol token baru tampil di cabang status itu.
  teks = await tungguTeks(ws, /Detail Berkas/)
  await shot(ws, ".tmp-e2e/token-01-detail.png")
  cek("Akademik: dialog detail pendaftar uji terbuka", /Detail Berkas/.test(teks))
  cek("Tombol Terbitkan Token Baru tampil untuk akademik", /Terbitkan Token Baru/.test(teks))

  const diklik = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Terbitkan Token Baru')",
    "Terbitkan Token Baru",
  )
  cek("Tombol Terbitkan Token Baru diklik", diklik)

  teks = await tungguTeks(ws, /Terbitkan Token Baru\?/)
  await shot(ws, ".tmp-e2e/token-02-dialog.png")
  cek("Dialog konfirmasi Terbitkan Token Baru tampil", /token lama langsung tidak berlaku/i.test(teks))

  const dikonfirmasi = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Ya, Terbitkan Token Baru')",
    "Ya, Terbitkan Token Baru",
  )
  cek("Tombol Ya, Terbitkan Token Baru diklik", dikonfirmasi)

  // Polling DB: hash harus berubah dan masa berlaku sekitar 90 hari.
  let fin = null
  for (let i = 0; i < 20; i++) {
    await sleep(2000)
    fin = await prisma.pendaftaran.findUnique({
      where: { nomorPendaftaran: NOMOR },
      select: { status: true, tokenAksesHash: true, tokenAksesExpiraAt: true },
    })
    if (fin?.tokenAksesHash && fin.tokenAksesHash !== hashLama) break
  }
  teks = await evalJs(ws, "document.body.innerText").catch(() => "")
  await shot(ws, ".tmp-e2e/token-03-setelah.png")
  cek("Toast/behasil: token baru diterbitkan", /Token Baru Diterbitkan|berlaku 90 hari/i.test(teks))
  const hashBaru = fin?.tokenAksesHash ?? ""
  console.log(`  hash lama prefix=${hashLama.slice(0, 8)} hash DB prefix=${hashBaru.slice(0, 8)} expiry=${fin?.tokenAksesExpiraAt}`)
  cek("DB: hash token berubah (bukan token lama)", hashBaru !== hashLama && /^[0-9a-f]{64}$/.test(hashBaru))
  const sisaHari = fin?.tokenAksesExpiraAt ? (new Date(fin.tokenAksesExpiraAt).getTime() - Date.now()) / 86400000 : 0
  cek("DB: masa berlaku token baru sekitar 90 hari", sisaHari > 89 && sisaHari <= 90.5, `sisa=${sisaHari.toFixed(1)} hari`)
  cek("DB: token lama tidak lagi sama dengan hash tersimpan", hashBaru !== hashLama)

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
