// scripts/e2e/uji-upload-tahap2.mjs — upload bukti TAHAP 2 sebagai pendaftar uji.
import { launch, connect, init, navigate, evalJs, click, clickText, typeInto, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const NOMOR = "REG-E2EPPDB-0001"
const TOKEN = "E2ePpdbTokenUjiAkses2026X1"
const FILE_BUKTI = "C:/Ansharussunnah/sistem-pendaftaran-siswa/.tmp-e2e/bukti-uji-e2e-kecil.jpg"

async function tungguTeks(ws, pola, batasMs = 60000) {
  const mulai = Date.now(); let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (pola.test(teks)) return teks
    await sleep(1000)
  }
  return teks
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
async function setFileInput(ws, filePath) {
  await ws.send("DOM.enable", {})
  const doc = await ws.send("DOM.getDocument", { depth: 1 })
  const { nodeIds } = await ws.send("DOM.querySelectorAll", { nodeId: doc.root.nodeId, selector: "input[type='file']" })
  if (!nodeIds?.length) throw new Error("input file tidak ditemukan")
  await ws.send("DOM.setFileInputFiles", { files: [filePath], nodeId: nodeIds[0] })
  await sleep(600)
}

const chrome = await launch()
try {
  const ws = await connect(); await init(ws)
  await navigate(ws, `${BASE}/pendaftaran/${NOMOR}/upload-bukti`)
  let teks = await tungguTeks(ws, /Upload Bukti Pembayaran Tahap 2/i)
  console.log("form tahap 2:", /Tahap 2/.test(teks))
  await shot(ws, ".tmp-e2e/t2final-01-form.png")
  await typeInto(ws, "#token-akses", TOKEN)
  await typeInto(ws, "#nominal-dibayar", "375000")
  await setFileInput(ws, FILE_BUKTI)
  await sleep(800)
  const cariBtn = "[...document.querySelectorAll('main button')].find(e => (e.innerText||'').trim() === 'Upload Bukti Transfer')"
  const ok = await klikDiJendela(ws, cariBtn, "Upload Bukti Transfer")
  console.log("klik upload:", ok)
  teks = await tungguTeks(ws, /berhasil|menunggu verifikasi/i, 90000)
  await shot(ws, ".tmp-e2e/t2final-02-sukses.png")
  console.log(/berhasil|menunggu verifikasi/i.test(teks) ? "LULUS upload tahap 2 diterima" : "GAGAL upload tahap 2")
  ws.close()
} catch (err) {
  console.error("ERROR:", err.message); process.exitCode = 1
} finally { chrome.kill() }
