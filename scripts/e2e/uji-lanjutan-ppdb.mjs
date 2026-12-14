// scripts/e2e/uji-lanjutan-ppdb.mjs
//
// Lanjutan uji alur PPDB dua tahap dari keadaan DB setelah upload tahap 1
// dan verifikasi tahap 1 DITERIMA (verifikasi-tahap di UI terbukti bekerja).
//
// Urutan yang diuji di sini:
//   A. Login akademik -> buka detail -> klik Tetapkan Lulus -> pesan
//      konfigurasi tahap 2 HARUS muncul (biayaTahap2Siap masih false di DB).
//      (Percobaan sebelumnya gagal membaca pesan ini karena toast hilang
//      sebelum teks dibaca; di sini teks toast dibaca segera setelah klik.)
//   B. Simpan biaya daftar ulang 75000 lewat UI -> Tersimpan.
//   C. Tetapkan LULUS -> DB harus LULUS + biayaTahap2Siap true.
//   D. Pendaftar upload bukti TAHAP 2 (375000) -> DB bukti TAHAP_2 PENDING.
//   E. Login keuangan -> panel tanpa tombol Tetapkan Lulus -> klik
//      Verifikasi Tahap 2 -> DB final DITERIMA + akun jadi.
//   F. Halaman sukses pendaftar: Sudah Diterima.
//
// Keadaan akhir diverifikasi dari DB (bukan dari teks halaman), karena teks
// daftar selalu mengandung kata "LULUS" dari tab filter.

import { launch, connect, init, navigate, evalJs, clickText, typeInto, shot, sleep } from "./cdp.mjs"
import { PrismaClient } from "@prisma/client"

const BASE = process.env.E2E_BASE || "http://localhost:3100"
const PASSWORD = "E2ePpdb!2026"
const EMAIL_AKADEMIK = "e2e-ppdb-akademik@uji.invalid"
const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
const NOMOR = "REG-E2EPPDB-0001"
const TOKEN = "E2ePpdbTokenUjiAkses2026X1"
const FILE_BUKTI =
  "C:/Ansharussunnah/sistem-pendaftaran-siswa/.tmp-e2e/bukti-uji-e2e-kecil.jpg"
const ID_UJI = "cmxn7jw0n000avpqw529zv6gp"

const prisma = new PrismaClient()
const hasil = []
function cek(label, kondisi, detail = "") {
  hasil.push({ label, lolos: Boolean(kondisi) })
  console.log(`${kondisi ? "LULUS" : "GAGAL"}  ${label}${detail ? ` — ${detail}` : ""}`)
}

async function dbUji() {
  return prisma.pendaftaran.findUnique({
    where: { id: ID_UJI },
    include: {
      buktiTransfer: {
        select: { tahapPembayaran: true, status: true, nominalDiharapkan: true },
        orderBy: { waktuUpload: "asc" },
      },
      jenjangTujuan: { select: { biayaDaftarUlang: true } },
    },
  })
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
    const ada = await evalJs(
      ws,
      "(function(){ const el = (" + cariJs + "); if (!el) return null; el.scrollIntoView({block:'center'}); return 'ok'; })()",
    )
    if (!ada) {
      await sleep(700)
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
  console.log("  klik " + label + ": GAGAL setelah 8 percobaan")
  return false
}

async function login(ws, email) {
  await navigate(ws, `${BASE}/login`)
  await tungguTeks(ws, /masuk|login/i)
  await typeInto(ws, "#email", email)
  await typeInto(ws, "#password", PASSWORD)
  await sleep(400)
  await clickText(ws, "Masuk").catch(async () => {
    await evalJs(ws, "document.querySelector(\"button[type='submit']\")?.click()")
  })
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
  const cariBtn =
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Periksa Berkas' && ((e.closest('tr') && e.closest('tr').innerText.includes('" +
    NOMOR +
    "')) || (e.parentElement && e.parentElement.innerText.includes('" +
    NOMOR +
    "'))))"
  for (let attempt = 0; attempt < 3; attempt++) {
    const ok = await klikDiJendela(ws, cariBtn, "Periksa Berkas")
    if (!ok) return false
    await tungguTeks(ws, /Detail Berkas|Memuat detail berkas/i, 25000)
    const teks = await evalJs(ws, "document.body.innerText")
    if (/Pembayaran Dua Tahap/.test(teks) || /Detail Berkas:\s*E2EPPDB/.test(teks)) return true
    console.log("  dialog detail belum terbuka, ulangi klik...")
    await sleep(1000)
  }
  return false
}

async function tungguPanelDuaTahap(ws, batasMs = 90000) {
  const mulai = Date.now()
  let teks = ""
  while (Date.now() - mulai < batasMs) {
    teks = await evalJs(ws, "document.body.innerText")
    if (/Pembayaran Dua Tahap/.test(teks) && !/Memuat detail berkas/.test(teks)) return teks
    await sleep(1000)
  }
  return teks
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

async function klikUpload(ws) {
  const cariBtn =
    "[...document.querySelectorAll('main button')].find(e => (e.innerText||'').trim() === 'Upload Bukti Transfer')"
  const info = await evalJs(
    ws,
    "(function(){ const el = (" + cariBtn + "); return el ? {disabled: !!el.disabled} : null; })()",
  )
  cek("Pendaftar: tombol submit upload ditemukan & aktif", Boolean(info && !info.disabled), JSON.stringify(info))
  if (!info) return false
  return klikDiJendela(ws, cariBtn, "Upload Bukti Transfer")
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

  // Keadaan awal DB harus: tahap 1 DITERIMA, kelulusan MENUNGGU_SELEKSI.
  let db = await dbUji()
  cek(
    "DB awal: tahap 1 DITERIMA, kelulusan MENUNGGU_SELEKSI",
    db.statusPembayaranTahap1 === "DITERIMA" && db.statusKelulusan === "MENUNGGU_SELEKSI",
    `status=${db.status} T1=${db.statusPembayaranTahap1} kelulusan=${db.statusKelulusan} biayaTahap2Siap=${db.biayaTahap2Siap}`,
  )

  // ---------- A. Tetapkan LULUS sebelum biaya disimpan -> ditolak ----------
  await login(ws, EMAIL_AKADEMIK)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  let teks = await tungguPanelDuaTahap(ws)
  await shot(ws, ".tmp-e2e/lanjut-01-panel-akademik.png")
  cek("Akademik: panel Pembayaran Dua Tahap tampil", /Pembayaran Dua Tahap/.test(teks))

  const klikLulus1 = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus (percobaan 1)",
  )
  cek("Akademik: tombol Tetapkan Lulus diklik", klikLulus1)
  // Baca toast segera (toast hilang setelah beberapa detik).
  teks = await tungguTeks(ws, /Konfigurasi biaya tahap 2 belum disimpan/i, 30000)
  await shot(ws, ".tmp-e2e/lanjut-02-lulus-ditolak.png")
  cek(
    "Akademik: LULUS tanpa konfigurasi tahap 2 ditolak (pesan konfigurasi)",
    /Konfigurasi biaya tahap 2 belum disimpan/i.test(teks),
  )
  db = await dbUji()
  cek("DB: kelulusan tetap MENUNGGU_SELEKSI setelah penolakan", db.statusKelulusan === "MENUNGGU_SELEKSI", db.statusKelulusan)

  // ---------- B. Simpan biaya tahap 2 lewat UI ----------
  await navigate(ws, `${BASE}/dashboard/biaya-ppdb`)
  teks = await tungguTeks(ws, /Biaya PPDB|Belum disimpan|Tersimpan/i)
  await shot(ws, ".tmp-e2e/lanjut-03-biaya.png")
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
  await shot(ws, ".tmp-e2e/lanjut-04-biaya-tersimpan.png")
  cek("Akademik: indikator menjadi Tersimpan", /Tersimpan/.test(teks))
  db = await dbUji()
  cek(
    "DB: biayaDaftarUlang jenjang uji = 75000",
    Number(db.jenjangTujuan.biayaDaftarUlang) === 75000,
    String(db.jenjangTujuan.biayaDaftarUlang),
  )

  // ---------- C. Tetapkan LULUS sekarang ----------
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await bukaDetailUji(ws)
  teks = await tungguPanelDuaTahap(ws)
  const klikLulus2 = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Tetapkan Lulus')",
    "Tetapkan Lulus (percobaan 2)",
  )
  cek("Akademik: tombol Tetapkan Lulus diklik", klikLulus2)
  await sleep(3000)
  await shot(ws, ".tmp-e2e/lanjut-05-lulus.png")
  db = await dbUji()
  cek(
    "DB: kelulusan LULUS + biayaTahap2Siap true",
    db.statusKelulusan === "LULUS" && db.biayaTahap2Siap === true,
    `kelulusan=${db.statusKelulusan} siap=${db.biayaTahap2Siap} T1=${db.statusPembayaranTahap1} T2=${db.statusPembayaranTahap2}`,
  )
  cek(
    "DB: snapshot tahap 2 terisi (375000 = 75000+250000+50000)",
    Number(db.biayaDaftarUlang) + Number(db.biayaUangGedung) + Number(db.biayaSarpras) === 375000,
    `${db.biayaDaftarUlang}+${db.biayaUangGedung}+${db.biayaSarpras}`,
  )

  // ---------- D. Pendaftar: upload bukti tahap 2 ----------
  await navigate(ws, `${BASE}/pendaftaran/${NOMOR}/upload-bukti`)
  teks = await tungguTeks(ws, /Upload Bukti Pembayaran Tahap 2/i, 60000)
  cek("Pendaftar: form tahap 2 terbuka setelah LULUS", /Tahap 2/.test(teks))
  await typeInto(ws, "#token-akses", TOKEN)
  await typeInto(ws, "#nominal-dibayar", "375000")
  await setFileInput(ws, FILE_BUKTI)
  await sleep(800)
  await klikUpload(ws)
  teks = await tungguTeks(ws, /berhasil|menunggu verifikasi/i, 90000)
  await shot(ws, ".tmp-e2e/lanjut-06-upload-tahap2.png")
  cek("Pendaftar: upload bukti tahap 2 diterima sistem", /berhasil|menunggu verifikasi/i.test(teks))
  db = await dbUji()
  const bukti2 = db.buktiTransfer.find((b) => b.tahapPembayaran === "TAHAP_2")
  cek(
    "DB: bukti TAHAP_2 PENDING tersimpan",
    Boolean(bukti2 && bukti2.status === "PENDING"),
    JSON.stringify(db.buktiTransfer),
  )

  // ---------- E. Keuangan: verifikasi tahap 2 ----------
  await logout(ws)
  await login(ws, EMAIL_KEUANGAN)
  await navigate(ws, `${BASE}/dashboard/verifikasi-pendaftaran`)
  teks = await tungguTeks(ws, /verifikasi pendaftar|antrean/i)
  await shot(ws, ".tmp-e2e/lanjut-07-list-keuangan.png")
  cek("Keuangan: halaman Verifikasi Pendaftar terbuka", /verifikasi pendaftar|antrean/i.test(teks))
  const menuKeu = await evalJs(
    ws,
    `[...document.querySelectorAll("a")].some(a => (a.innerText||"").includes("Verifikasi Pendaftar"))`,
  )
  cek("Keuangan: menu Verifikasi Pendaftar tampil", menuKeu)

  await bukaDetailUji(ws)
  teks = await tungguPanelDuaTahap(ws)
  await shot(ws, ".tmp-e2e/lanjut-08-detail-keuangan.png")
  cek("Keuangan: panel tanpa tombol Tetapkan Lulus", !/Tetapkan Lulus/.test(teks))
  cek("Keuangan: tombol Verifikasi Tahap 2 tampil", /Verifikasi Tahap 2/.test(teks))

  const diklik2 = await klikDiJendela(
    ws,
    "[...document.querySelectorAll('button')].find(e => (e.innerText||'').trim().startsWith('Verifikasi Tahap 2'))",
    "Verifikasi Tahap 2",
  )
  cek("Keuangan: tombol Verifikasi Tahap 2 diklik", diklik2)
  await sleep(4000)
  await shot(ws, ".tmp-e2e/lanjut-09-tahap2-final.png")
  db = await dbUji()
  cek(
    "DB: final DITERIMA + tahap 2 DITERIMA",
    db.status === "DITERIMA" && db.statusPembayaranTahap2 === "DITERIMA",
    `status=${db.status} T2=${db.statusPembayaranTahap2} kelulusan=${db.statusKelulusan}`,
  )

  // ---------- F. Halaman sukses pendaftar ----------
  await navigate(ws, `${BASE}/pendaftaran/sukses?nomor=${NOMOR}`)
  teks = await tungguTeks(ws, /Sudah Diterima|DITERIMA/i, 60000)
  await shot(ws, ".tmp-e2e/lanjut-10-sukses-final.png")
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
