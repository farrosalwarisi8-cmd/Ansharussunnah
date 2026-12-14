// scripts/e2e/uji-alur-bersih.mjs
//
// Uji alur penuh pembayaran PPDB dua tahap di browser sungguhan (Chrome
// headless), memakai data uji dari scripts/e2e/data-uji-ppdb.ts (mode buat).
// Ditulis ulang bersih setelah uji-alur-ppdb.mjs rusak akibat beberapa kali
// patch otomatis (duplikasi fungsi).
//
// Skenario:
//   A. Login ADMIN_AKADEMIK -> menu Verifikasi Pendaftar ada; dialog detail
//      pendaftar uji terbuka; upload bukti TAHAP 1 sebagai pendaftar;
//      panel Pembayaran Dua Tahap tampil; VERIFIKASI TAHAP 1; TETAPKAN LULUS
//      ditolak (biaya tahap 2 belum disimpan); simpan biaya daftar ulang
//      75000 lewat UI -> Tersimpan; TETAPKAN LULUS berhasil.
//   B. Pendaftar upload bukti TAHAP 2 (375000) -> sukses.
//   C. Logout, login ADMIN_KEUANGAN -> menu ada; panel tanpa tombol
//      penetapan kelulusan; VERIFIKASI TAHAP 2 -> final DITERIMA.
//   D. Halaman sukses pendaftar: Sudah Diterima, tanpa ajakan transfer.
//
// Prasyarat: dev server di E2E_BASE dengan FONNTE_TOKEN="" RESEND_API_KEY="".
// Berkas bukti: .tmp-e2e/bukti-uji-e2e-kecil.jpg (< 600 KB, tanpa kompresi).

import { launch, connect, init, navigate, evalJs, click, clickText, typeInto, shot, sleep } from "./cdp.mjs"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_AKADEMIK = "e2e-ppdb-akademik@uji.invalid"
const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"
const TOKEN = "E2ePpdbTokenUjiAkses2026X1"
const FILE_BUKTI =
  "C:/Ansharussunnah/sistem-pendaftaran-siswa/.tmp-e2e/bukti-uji-e2e-kecil.jpg"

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
  // cariJs: teks JS yang mengembalikan elemen target (atau undefined).
  // Elemen digulir ke tengah, lalu diukur ULANG setelah halaman tenang —
  // rect yang diambil tepat setelah scrollIntoView masih posisi lama,
  // sehingga klik koordinat bisa jatuh di luar jendela browser.
  for (let percobaan = 0; percobaan < 6; percobaan++) {
    const ada = await evalJs(
      ws,
      "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()",
    )
    if (!ada) {
      await sleep(600)
      continue
    }
    await sleep(600)
    await evalJs(
      ws,
      "(function(){ const el = (" + cariJs + "); if (!el) return null; const r = el.getBoundingClientRect(); if (r.bottom > window.innerHeight) window.scrollBy(0, r.bottom - window.innerHeight + 80); if (r.top < 0) window.scrollBy(0, r.top - 80); return null; })()",
    )
    await sleep(400)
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
  console.log("  klik " + label + ": GAGAL setelah 6 percobaan")
  return false
}

async function login(ws, email) {
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", email)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => {
    await click(ws, "button[type='submit']")
  })
  await tungguUrl(ws, /dashboard/)
  await sleep(1500)
}

async function bukaDetailUji(ws) {
  // Tunggu daftar termuat, klik Periksa Berkas pada baris nomor uji.
  // Bila dialog belum terbuka, ulangi klik sekali lagi.
  await tungguTeks(ws, new RegExp(NOMOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), 90000)
  await sleep(1200)
  const cariBtn =
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" +
    NOMOR +
    "')) || (e.parentElement && e.parentElement.innerText.includes('" +
    NOMOR +
    "'))))"
  for (let attempt = 0; attempt < 2; attempt++) {
    const ok = await klikDiJendela(ws, cariBtn, "Periksa Berkas")
    if (!ok) return false
    await tungguTeks(ws, /Detail Berkas|Memuat detail berkas/i, 25000)
    const teks = await evalJs(ws, "document.body.innerText")
    if (/Detail Berkas|Memuat detail berkas/i.test(teks)) return true
    console.log("  dialog detail belum terbuka, ulangi klik...")
    await sleep(1000)
  }
  return false
}

async function tungguPanelDuaTahap(ws, batasMs = 90000) {
  // Panel hanya muncul di dalam dialog detail.
  const mulai = Date.now()
  let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (/Pembayaran Dua Tahap/.test(teks) && !/Memuat detail berkas/.test(teks)) return teks
    await sleep(1000)
  }
  return teks
}

async function klikUpload(ws) {
  // Tombol submit sebenarnya adalah <button> di dalam <main>. Teks yang sama
  // juga muncul sebagai <span> header, jadi jangan klik header.
  const cariBtn =
    "[...document.querySelectorAll('main button')].find(e => (e.innerText||'').trim() === 'Upload Bukti Transfer')"
  const info = await evalJs(
    ws,
    "(function(){ const el = (" + cariBtn + "); return el ? {disabled: !!el.disabled} : null; })()",
  )
  cek(
    "Pendaftar: tombol submit upload ditemukan & aktif",
    Boolean(info && !info.disabled),
    JSON.stringify(info),
  )
  if (!info) return false
  return klikDiJendela(ws, cariBtn, "Upload Bukti Transfer")
}

async function setFileInput(ws, filePath) {
  await ws.send("DOM.enable", {})
  const doc = await ws.send("DOM.getDocument", { depth: 1 })
  const rootId = doc.root.nodeId
  const { nodeIds } = await ws.send("DOM.querySelectorAll", {
    nodeId: rootId,
    selector: "input[type='file']",
  })
  if (!nodeIds || nodeIds.length === 0) throw new Error("input file tidak ditemukan (DOM)")
  await ws.send("DOM.setFileInputFiles", { files: [filePath], nodeId: nodeIds[0] })
  await sleep(600)
}

async function logout(ws) {
  await evalJs(
    ws,
    `(() => {
      const b = [...document.querySelectorAll("button, a")].find(e => /keluar|logout/i.test(e.innerText || ""));
      if (b) { b.click(); return true; }
      return false;
    })()`,
  )
  await sleep(1500)
  const url = await evalJs(ws, "location.pathname")
  if (url.startsWith("/dashboard")) {
    await evalJs(
      ws,
      `(() => {
        Object.keys(localStorage).filter(k => k.includes("@supabase") || k.includes("sb-")).forEach(k => localStorage.removeItem(k));
        return true;
      })()`,
    )
    await navigate(ws, `${BASE}/login`)
    await sleep(1500)
  }
}

const chrome = await launch()
try {
  const ws = await connect()
  await init(ws)

  // ---------- A. Admin akademik: cek awal ----------
  await login(ws, EMAIL_AKADEMIK)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  let teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await shot(ws, ".tmp-e2e/alur-01-list-akademik.png")
  cek("Akademik: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuAda = await evalJs(
    ws,
    `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`,
  )
  cek("Akademik: menu Verifikasi Pendaftar tampil", menuAda)

  // Dialog detail pada status awal MENUNGGU_PEMBAYARAN: panel dua tahap belum
  // dirender (hanya muncul setelah bukti masuk & status MENUNGGU_VERIFIKASI).
  const klikDetail = await bukaDetailUji(ws)
  teks = await tungguTeks(ws, /Detail Berkas/i, 30000)
  await shot(ws, ".tmp-e2e/alur-02-detail.png")
  cek("Akademik: tombol Periksa Berkas ditemukan", klikDetail)
  cek("Akademik: dialog detail terbuka", /Detail Berkas/.test(teks))
  cek(
    "Akademik: daftar menampilkan tahap 1 BELUM_BAYAR",
    /Tahap 1:\s*BELUM_BAYAR/.test(teks.replace(/\n/g, " ")),
  )

  // ---------- B. Pendaftar: upload bukti tahap 1 ----------
  await navigate(ws, `${BASE}/pendaftaran/${NOMOR}/upload-bukti`)
  teks = await tungguTeks(ws, /Upload Bukti Pembayaran Tahap 1/i)
  cek("Pendaftar: form tahap 1 terbuka", /Tahap 1/.test(teks))
  await typeInto(ws, "#token-akses", TOKEN)
  await typeInto(ws, "#nominal-dibayar", "100000")
  await setFileInput(ws, FILE_BUKTI)
  await sleep(800)
  await klikUpload(ws)
  teks = await tungguTeks(ws, /berhasil|terima kasih|menunggu verifikasi/i, 90000)
  await shot(ws, ".tmp-e2e/alur-03-upload-tahap1.png")
  cek("Pendaftar: upload bukti tahap 1 diterima sistem", /berhasil|menunggu verifikasi/i.test(teks))

  // ---------- C. Akademik: verifikasi tahap 1 + panel ----------
  await login(ws, EMAIL_AKADEMIK).catch(() => undefined)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  teks = await tungguPanelDuaTahap(ws)
  await shot(ws, ".tmp-e2e/alur-04-panel-tahap1.png")
  cek("Akademik: panel Pembayaran Dua Tahap tampil", /Pembayaran Dua Tahap/.test(teks))

  await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Verifikasi Tahap 1')",
    "Verifikasi Tahap 1",
  )
  teks = await tungguTeks(ws, /Tahap 1:\s*DITERIMA|masuk antrean seleksi|belum ada akun/i, 60000)
  await shot(ws, ".tmp-e2e/alur-05-tahap1-diterima.png")
  cek("Akademik: tahap 1 terverifikasi DITERIMA", /DITERIMA/.test(teks))

  // Tetapkan LULUS SEBELUM biaya disimpan -> harus ditolak pesan konfigurasi.
  await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus",
  )
  await sleep(2500)
  teks = await evalJs(ws, "document.body.innerText")
  await shot(ws, ".tmp-e2e/alur-06-lulus-ditolak.png")
  cek(
    "Akademik: LULUS tanpa konfigurasi tahap 2 ditolak",
    /Konfigurasi biaya tahap 2 belum disimpan/.test(teks),
  )

  // ---------- D. Simpan biaya tahap 2 lewat UI ----------
  await navigate(ws, `${BASE}/dashboard/biaya-ppdb`)
  teks = await tungguTeks(ws, /Biaya PPDB|Belum disimpan/i)
  await shot(ws, ".tmp-e2e/alur-07-biaya-sebelum.png")
  cek("Akademik: indikator Belum disimpan tampil", /Belum disimpan/.test(teks))

  const diisi = await evalJs(
    ws,
    `(function() {
      const rows = [...document.querySelectorAll("tr")];
      const row = rows.find(r => (r.innerText||"").includes("E2EPPDB"));
      if (!row) return "baris tidak ditemukan";
      const inputs = row.querySelectorAll("input");
      const target = inputs[1];
      if (!target) return "input daftar ulang tidak ada";
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(target, "75000");
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return "ok";
    })()`,
  )
  cek("Akademik: input daftar ulang jenjang uji terisi 75000", diisi === "ok", String(diisi))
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
  cek("Akademik: tombol Simpan jenjang uji diklik", klikSimpan === "ok", String(klikSimpan))
  teks = await tungguTeks(ws, /Tersimpan/, 30000)
  await shot(ws, ".tmp-e2e/alur-08-biaya-tersimpan.png")
  cek("Akademik: indikator menjadi Tersimpan", /Tersimpan/.test(teks))

  // ---------- E. Tetapkan LULUS sekarang ----------
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  teks = await tungguPanelDuaTahap(ws)
  await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus",
  )
  teks = await tungguTeks(ws, /LULUS|tahap 2/i, 60000)
  await shot(ws, ".tmp-e2e/alur-09-lulus.png")
  cek("Akademik: kelulusan LULUS ditetapkan", /LULUS/.test(teks))

  // ---------- F. Pendaftar: upload bukti tahap 2 ----------
  await navigate(ws, `${BASE}/pendaftaran/${NOMOR}/upload-bukti`)
  teks = await tungguTeks(ws, /Upload Bukti Pembayaran Tahap 2/i)
  cek("Pendaftar: form tahap 2 terbuka setelah LULUS", /Tahap 2/.test(teks))
  await typeInto(ws, "#token-akses", TOKEN)
  await typeInto(ws, "#nominal-dibayar", "375000")
  await setFileInput(ws, FILE_BUKTI)
  await sleep(800)
  await klikUpload(ws)
  teks = await tungguTeks(ws, /berhasil|menunggu verifikasi/i, 90000)
  await shot(ws, ".tmp-e2e/alur-10-upload-tahap2.png")
  cek("Pendaftar: upload bukti tahap 2 diterima sistem", /berhasil|menunggu verifikasi/i.test(teks))

  // ---------- G. Admin keuangan: verifikasi tahap 2 ----------
  await logout(ws)
  await login(ws, EMAIL_KEUANGAN)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await shot(ws, ".tmp-e2e/alur-11-list-keuangan.png")
  cek("Keuangan: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuKeu = await evalJs(
    ws,
    `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`,
  )
  cek("Keuangan: menu Verifikasi Pendaftar tampil", menuKeu)

  await bukaDetailUji(ws)
  teks = await tungguPanelDuaTahap(ws)
  await shot(ws, ".tmp-e2e/alur-12-detail-keuangan.png")
  cek("Keuangan: panel tanpa tombol Tetapkan Lulus", !/Tetapkan Lulus/.test(teks))
  cek("Keuangan: tombol Verifikasi Tahap 2 tampil", /Verifikasi Tahap 2/.test(teks))

  const diklik2 = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))",
    "Verifikasi Tahap 2",
  )
  cek("Keuangan: tombol Verifikasi Tahap 2 diklik", diklik2)
  teks = await tungguTeks(ws, /DITERIMA|akun|final/i, 120000)
  await shot(ws, ".tmp-e2e/alur-13-tahap2-final.png")
  cek(
    "Keuangan: tahap 2 terverifikasi / penerimaan final",
    /DITERIMA|akun/i.test(teks),
    teks.slice(0, 160).replace(/\n/g, " "),
  )

  // ---------- H. Halaman sukses pendaftar ----------
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR}`)
  teks = await tungguTeks(ws, /Sudah Diterima|DITERIMA/i)
  await shot(ws, ".tmp-e2e/alur-14-sukses-final.png")
  cek("Pendaftar: halaman sukses final Sudah Diterima", /Sudah Diterima/.test(teks))
  cek("Pendaftar: subjudul final benar", /sudah diterima/i.test(teks))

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
