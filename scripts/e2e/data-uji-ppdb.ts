// scripts/e2e/data-uji-ppdb.ts
//
// Data uji SEMENTARA untuk uji UI pembayaran PPDB dua tahap di browser.
// Semua data memakai penanda jelas dan skrip ini juga menghapusnya.
//
//   npx tsx scripts/e2e/data-uji-ppdb.ts buat    -> buat akun + pendaftar uji
//   npx tsx scripts/e2e/data-uji-ppdb.ts bersih  -> hapus semua data uji
//
// PENTING: DB yang dipakai adalah DB dari .env (Supabase = database aplikasi).
// Skrip ini hanya menyentuh baris yang dibuatnya sendiri (email/nomor uji)
// dan mengembalikan biayaDaftarUlang jenjang uji ke NULL setelah selesai.
// Biodata pendaftar uji adalah KLONINGAN baris nyata tanpa kontak nyata:
// nama, nomor/nama ortu diganti, email & HP memakai nilai uji yang tidak
// terdaftar, NISN dikosongkan. Bukti transfer lama di-abaikan (tidak disalin).
//
// Notifikasi: proses dev server harus dijalankan dengan FONNTE_TOKEN dan
// RESEND_API_KEY dikosongkan agar tidak ada pesan sungguhan yang terkirim ke
// nomor/email uji. Kegagalan kirim tidak menghalangi alur (kontraknya memang
// best-effort) — yang diuji di sini adalah alur UI + state di DB.

import "dotenv/config"
import { createHash, randomUUID } from "node:crypto"
import prisma from "../../src/lib/prisma"
import { createSupabaseAdmin } from "../../src/lib/supabase/admin"
import { hashTokenAkses, hitungTokenAksesExpiraAt } from "../../src/lib/pendaftaran-token"

const MODE = process.argv[2] ?? "buat"

const PASSWORD_ADMIN = "E2ePpdb!2026"
export const EMAIL_AKADEMIK = "e2e-ppdb-akademik@uji.invalid"
export const EMAIL_KEUANGAN = "e2e-ppdb-keuangan@uji.invalid"
export const NO_HP_UJI = "6281200000099" // nomor fiktif khusus uji (bukan nomor nyata mana pun)
export const EMAIL_WALI_UJI = "e2e-ppdb-wali@uji.invalid"
export const NOMOR_UJI = "REG-E2EPPDB-0001"
const NAMA_SANTRI_UJI = "E2EPPDB Santri Uji"
const NAMA_KELAS_UJI = "E2EPPDB Kelas Uji"

const tokenAksesUji = "E2ePpdbTokenUjiAkses2026X1"

async function hapusUserUji(email: string) {
  const user = await prisma.user.findFirst({
    where: { email },
    select: { id: true, authId: true },
  })
  if (!user) return
  // Relasi verifikasi (diverifikasiOlehId) menunjuk ke users.id tanpa cascade
  // ke Guru; untuk user uji, null-kan dulu penunjuknya.
  await prisma.buktiTransferPendaftaran.updateMany({
    where: { diverifikasiOlehId: user.id },
    data: { diverifikasiOlehId: null },
  })
  await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined)
  try {
    await createSupabaseAdmin().auth.admin.deleteUser(user.authId)
  } catch {
    /* auth user mungkin sudah tidak ada */
  }
  console.log(`user uji dihapus: ${email}`)
}

async function buatUserUji(email: string, nama: string, role: "ADMIN_AKADEMIK" | "ADMIN_KEUANGAN") {
  await hapusUserUji(email)
  const { data, error } = await createSupabaseAdmin().auth.admin.createUser({
    email,
    password: PASSWORD_ADMIN,
    email_confirm: true,
    user_metadata: { nama, role },
  })
  if (error || !data.user) {
    throw new Error(`Gagal membuat akun uji ${email}: ${error?.message ?? "tanpa data user"}`)
  }
  const user = await prisma.user.create({
    data: {
      email,
      nama,
      role,
      authId: data.user.id,
      isAdmin: role === "ADMIN_AKADEMIK",
      aktif: true,
    },
  })
  // Role ops diakses lewat record Guru (dashboard-nav & guard memakai role +
  // isAdmin; record Guru membuat akun konsisten dengan akun nyata).
  await prisma.guru.create({ data: { userId: user.id, jabatan: "E2E PPDB (sementara)" } })
  console.log(`user uji dibuat: ${email} (${role})`)
  return user
}

async function bersihkanSemua() {
  // 1) Pendaftar uji (cascade menghapus bukti transfernya).
  const pendaftarUji = await prisma.pendaftaran.findMany({
    where: { nomorPendaftaran: NOMOR_UJI },
    select: { id: true },
  })
  for (const p of pendaftarUji) {
    // Siswa hasil penerimaan final terikat pendaftaranId (unik). Hapus dulu
    // beserta akunnya supaya cascade tidak menyangkut.
    const siswa = await prisma.siswa.findFirst({
      where: { pendaftaranId: p.id },
      select: { id: true, userId: true },
    })
    if (siswa) {
      await prisma.siswa.delete({ where: { id: siswa.id } })
      await prisma.user.delete({ where: { id: siswa.userId } }).catch(() => undefined)
    }
    await prisma.pendaftaran.delete({ where: { id: p.id } })
  }
  if (pendaftarUji.length) console.log(`pendaftar uji dihapus: ${pendaftarUji.length}`)

  // 2) Akun ortu hasil penerimaan final (email wali uji).
  await hapusUserUji(EMAIL_WALI_UJI)

  // 3) Kelas uji.
  const kelasUji = await prisma.kelas.findMany({
    where: { nama: NAMA_KELAS_UJI },
    select: { id: true },
  })
  for (const k of kelasUji) {
    await prisma.kelas.delete({ where: { id: k.id } }).catch(() => undefined)
    console.log(`kelas uji dihapus: ${k.id}`)
  }

  // 4) Jenjang uji: hapus total bila masih ada (dibuat ulang tiap `buat`).
  const jenjangUji = await prisma.jenjang.findFirst({
    where: { nama: "E2EPPDB Jenjang Uji" },
    select: { id: true },
  })
  if (jenjangUji) {
    // Matikan dulu pendaftaran uji yang mungkin menunjuk ke jenjang ini
    // (langkah 1 sudah menghapus pendaftar uji; ini pengaman tambahan).
    await prisma.jenjang.delete({ where: { id: jenjangUji.id } }).catch(async () => {
      await prisma.jenjang.update({
        where: { id: jenjangUji.id },
        data: { biayaDaftarUlang: null, aktif: false },
      })
      console.log("jenjang uji tidak bisa dihapus, biayaDaftarUlang dikembalikan ke NULL")
    })
    console.log(`jenjang uji dihapus: ${jenjangUji.id}`)
  }

  // 5) Akun admin uji.
  await hapusUserUji(EMAIL_AKADEMIK)
  await hapusUserUji(EMAIL_KEUANGAN)
  console.log("pembersihan selesai")
}

async function buatSemua() {
  await bersihkanSemua()

  await buatUserUji(EMAIL_AKADEMIK, "E2E PPDB Akademik Uji", "ADMIN_AKADEMIK")
  await buatUserUji(EMAIL_KEUANGAN, "E2E PPDB Keuangan Uji", "ADMIN_KEUANGAN")

  // Jenjang & kelas khusus uji (supaya tidak menyentuh jenjang nyata sama sekali).
  const jenjang = await prisma.jenjang.create({
    data: {
      nama: "E2EPPDB Jenjang Uji",
      urutan: 99,
      aktif: false,
      tarifSppBulanan: 0,
      biayaPendaftaranPPDB: 100000,
      biayaUangGedung: 250000,
      biayaSarpras: 50000,
      // biayaDaftarUlang SENGAJA NULL: tahap 2 belum dikonfigurasi.
      // Nanti diuji admin menyimpannya lewat halaman Biaya PPDB.
    },
  })
  const kelas = await prisma.kelas.create({
    data: {
      nama: NAMA_KELAS_UJI,
      jenjangId: jenjang.id,
      kapasitas: 5,
      aktif: true,
      // Samakan dengan jenisKelamin pendaftar kloningan (PEREMPUAN) supaya
      // gerbang gender kelas pada penerimaan final tidak menolak data uji.
      jenisKelamin: "PEREMPUAN",
    },
  })

  // Pendaftar uji: kloning struktur baris nyata terbaru, kontak diganti uji.
  const sumber = await prisma.pendaftaran.findFirst({
    where: { deleted_at: null },
    orderBy: { createdAt: "desc" },
  })
  if (!sumber) throw new Error("Tidak ada baris pendaftaran sumber untuk dikloning")

  const { id: _idSumber, ...kolomSumber } = sumber
  const pendaftar = await prisma.pendaftaran.create({
    data: {
      ...kolomSumber,
      id: undefined,
      nomorPendaftaran: NOMOR_UJI,
      tokenAksesHash: hashTokenAkses(tokenAksesUji),
      tokenAksesExpiraAt: hitungTokenAksesExpiraAt(),
      namaLengkap: NAMA_SANTRI_UJI,
      namaOrangTua: "E2EPPDB Wali Uji",
      noHpOrangTua: NO_HP_UJI,
      emailOrangTua: EMAIL_WALI_UJI,
      nisn: null,
      jenjangTujuanId: jenjang.id,
      kelasTujuanId: kelas.id,
      // Mulai dari awal alur tahap 1: belum bayar.
      status: "MENUNGGU_PEMBAYARAN",
      statusKelulusan: "MENUNGGU_SELEKSI",
      statusPembayaranTahap1: "BELUM_BAYAR",
      statusPembayaranTahap2: "BELUM_BAYAR",
      biayaPendaftaran: 100000,
      biayaDaftarUlang: 0,
      biayaUangGedung: 0,
      biayaSarpras: 0,
      biayaTahap2Siap: false,
      dokKartuKeluarga: null,
      dokAkteLahir: null,
      dokFoto: null,
      dokLainnya: [],
      diverifikasiOlehId: null,
      lulusOlehId: null,
      deleted_at: null,
    },
  })

  // Bukti tahap 1 dibuat lewat UI upload oleh skrip browser (file sungguhan).
  // Di sini cukup siapkan token yang akan diketik di form upload.
  console.log(
    JSON.stringify(
      {
        mode: "buat",
        nomor: pendaftar.nomorPendaftaran,
        pendaftaranId: pendaftar.id,
        jenjangId: jenjang.id,
        kelasId: kelas.id,
        tokenAkses: tokenAksesUji,
        hashToken: createHash("sha256").update(tokenAksesUji).digest("hex").slice(0, 8),
        passwordAdmin: PASSWORD_ADMIN,
      },
      null,
      2
    )
  )
}

async function main() {
  try {
    if (MODE === "buat") await buatSemua()
    else if (MODE === "bersih") await bersihkanSemua()
    else throw new Error(`Mode tidak dikenal: ${MODE}. Pakai "buat" atau "bersih".`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
