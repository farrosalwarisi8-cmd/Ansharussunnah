// src/actions/akuntansi.ts

"use server"

import prisma from "@/lib/prisma"
import { requireAuth, requireRole } from "@/lib/auth"
import { verifyGuruAksesKelas } from "@/lib/guru-auth"
import { getClientIpFromHeaders, rateLimitAsync } from "@/lib/rate-limit"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import { getSignedUrls } from "@/lib/storage"
import {
  generateBulkSppSchema,
  generateSppKhususSchema,
  submitBuktiSppSchema,
  konfirmasiPembayaranSppSchema,
  konfirmasiPembayaranAdminSchema,
  createTransaksiKeuanganSchema,
  cancelTransaksiSchema,
  cancelTagihanSchema,
  queryLaporanKeuanganSchema,
  rekapSppFilterSchema,
  type GenerateBulkSppValues,
  type GenerateSppKhususValues,
  type SubmitBuktiSppValues,
  type KonfirmasiPembayaranSppValues,
  type KonfirmasiPembayaranAdminValues,
  type CreateTransaksiKeuanganValues,
  type CancelTransaksiValues,
  type CancelTagihanValues,
  type QueryLaporanKeuanganValues,
  type RekapSppFilterValues,
} from "@/lib/validations/akuntansi"
import { sendEmail, buildTagihanSppEmail } from "@/lib/email"
import {
  sendPembayaranSppWhatsapp,
  sendTagihanSppWhatsapp,
} from "@/lib/whatsapp"
import { normalisasiNoHp } from "@/lib/kontak"
import { validasiUrlEksternal } from "@/lib/validations/external-url"
import { getPengaturanPPDB } from "@/lib/biaya-ppdb-server"
import type { ActionResponse } from "@/types"
import { Role, StatusTagihan, StatusPembayaran, StatusTransaksi, TipeTransaksi, JenisTagihan } from "@prisma/client"
import { Prisma } from "@prisma/client"
import { toUserFriendlyError, AppError } from "@/lib/prisma-error"
import { cachedJson } from "@/lib/cache"
import { isCronAuthorized } from "@/lib/cron-auth"
import { normalizePagination, paginatedResult, type Paginated } from "@/lib/pagination"
import { revalidatePath } from "next/cache"

const BULAN_NAMES = ["", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]

// Batas keras server untuk panel bulk-select "Generate SPP Khusus"
// (mode tanpa pagination). Mencegah query tak terbatas sekaligus
// tetap memuat seluruh daftar terfilter untuk keperluan pilih-massa.
// Dideklarasikan `number` (bukan literal) agar spread ternary
// pagination/bulk tidak mempersempit tipe `take` di Prisma.
const MAX_BULK_SISWA: number = 1000

export type LaporanGenerateSpp = Array<{
  jenjangId: string
  namaJenjang: string
  jumlahSiswa: number
  jumlahTagihan: number
  totalNominal: number
}>;

export type HasilGenerateSpp = {
  totalSiswaTerproses: number
  totalDilewati: number
  laporanPerJenjang: LaporanGenerateSpp
  /** Jumlah pesan WhatsApp tagihan yang berhasil dikirim ke wali. */
  totalWhatsappTerkirim?: number
  /** Jumlah nomor wali yang menjadi target notifikasi tagihan. */
  totalPenerimaWhatsapp?: number
}

/**
 * Nomor WhatsApp wali dari relasi siswa → orang tua, sudah dinormalisasi
 * (`62…`) dan dideduplikasi. Nomor kosong/tidak valid dilewati.
 */
function noHpWaliUnik(
  relasi?: Array<{ orangTua: { noHp: string | null } | null }> | null
): string[] {
  const unik = new Set<string>()
  for (const rel of relasi ?? []) {
    const noHp = normalisasiNoHp(rel.orangTua?.noHp)
    if (noHp) unik.add(noHp)
  }
  return [...unik]
}

/**
 * Kabarkan hasil verifikasi pembayaran SPP ke wali via WhatsApp.
 *
 * Best-effort: kegagalan WA TIDAK boleh membatalkan konfirmasi pembayaran yang
 * sudah tersimpan. Pemanggil tidak perlu menunggu/memeriksa hasilnya.
 */
async function kirimNotifikasiPembayaranSpp(params: {
  tagihanId: string
  nominalDibayar: number
  totalTerbayar: number
  sisaTunggakan: number
  statusBaru: StatusTagihan
  /** Kunci idempotency — satu pembayaran hanya dikabarkan sekali. */
  idempotencyKey: string
}): Promise<{ terkirim: number; target: number }> {
  try {
    const tagihan = await prisma.tagihanSiswa.findUnique({
      where: { id: params.tagihanId },
      select: {
        namaTagihan: true,
        bulan: true,
        tahun: true,
        siswa: {
          select: {
            user: { select: { nama: true } },
            orangTua: { select: { orangTua: { select: { noHp: true } } } },
          },
        },
      },
    })
    if (!tagihan) return { terkirim: 0, target: 0 }

    const daftarNoHp = noHpWaliUnik(tagihan.siswa.orangTua)
    if (daftarNoHp.length === 0) return { terkirim: 0, target: 0 }

    const bulanLabel = tagihan.bulan
      ? `${BULAN_NAMES[tagihan.bulan]} ${tagihan.tahun ?? ""}`.trim()
      : tagihan.namaTagihan
    const waktu = new Date().toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
    })
    const lunas = params.statusBaru === StatusTagihan.SUDAH_BAYAR

    let terkirim = 0
    for (const noHp of daftarNoHp) {
      const hasil = await sendPembayaranSppWhatsapp({
        noHp,
        namaSiswa: tagihan.siswa.user.nama,
        bulanLabel,
        nominalDibayar: params.nominalDibayar,
        totalTerbayar: params.totalTerbayar,
        sisaTunggakan: params.sisaTunggakan,
        lunas,
        waktu,
        idempotencyKey: `${params.idempotencyKey}:${noHp}`,
      }).catch((err) => {
        console.error("Gagal kirim WA konfirmasi pembayaran SPP:", err)
        return { success: false as const }
      })
      if (hasil?.success) terkirim += 1
    }
    return { terkirim, target: daftarNoHp.length }
  } catch (error) {
    console.error("Gagal menyiapkan WA konfirmasi pembayaran SPP:", error)
    return { terkirim: 0, target: 0 }
  }
}

// ========================================================
// HELPER OTORISASI
// ========================================================

async function requireAdminKeuangan() {
  // SUPER_ADMIN punya akses penuh ke seluruh modul, termasuk keuangan.
  return requireRole([Role.ADMIN_KEUANGAN, Role.SUPER_ADMIN])
}

async function verifyOrangTuaAksesSiswa(orangTuaId: string, siswaId: string): Promise<boolean> {
  const relasi = await prisma.parentStudent.findFirst({
    where: { orangTuaId, siswaId },
  })
  return !!relasi
}

// ========================================================
// HELPER: Sinkronkan status & total terbayar tagihan SPP
//    Menggantikan trigger DB yang tidak pernah dibuat — hitung
//    eksplisit dari pembayaran DIKONFIRMASI di dalam transaction.
// ========================================================

type PrismaTx = Prisma.TransactionClient

async function sinkronkanStatusTagihan(
  tx: PrismaTx,
  tagihanId: string,
  nominalTagihan: number
): Promise<{ status: StatusTagihan; totalTerbayar: number }> {
  const tagihan = await tx.tagihanSiswa.findUnique({
    where: { id: tagihanId },
    select: { jatuhTempo: true },
  })
  if (!tagihan) throw new AppError("Tagihan tidak ditemukan")

  const pembayaran = await tx.pembayaranSiswa.findMany({
    where: { tagihanId },
    select: { nominalDibayar: true, statusPembayaran: true },
  })

  let totalTerbayar = 0
  let adaPending = false
  for (const p of pembayaran) {
    if (p.statusPembayaran === StatusPembayaran.DIKONFIRMASI) {
      totalTerbayar += Number(p.nominalDibayar)
    } else if (p.statusPembayaran === StatusPembayaran.PENDING) {
      adaPending = true
    }
  }

  // Overpayment tidak dihitung melebihi nominal — sisa tunggakan tidak negatif
  const totalTerbayarAman = Math.min(totalTerbayar, nominalTagihan)

  let status: StatusTagihan
  if (totalTerbayarAman >= nominalTagihan) {
    status = StatusTagihan.SUDAH_BAYAR
  } else if (adaPending) {
    status = StatusTagihan.MENUNGGU_VERIFIKASI
  } else if (totalTerbayarAman > 0) {
    status = StatusTagihan.DIBAYAR_SEBAGIAN
  } else if (tagihan.jatuhTempo.getTime() < Date.now()) {
    status = StatusTagihan.TERLAMBAT
  } else {
    status = StatusTagihan.BELUM_BAYAR
  }

  await tx.tagihanSiswa.update({
    where: { id: tagihanId },
    data: {
      status,
      totalTerbayar:
        totalTerbayarAman > 0 ? new Prisma.Decimal(totalTerbayarAman) : null,
    },
  })

  return { status, totalTerbayar: totalTerbayarAman }
}

// ========================================================
// 1. GENERATE TAGIHAN SPP BULANAN (IDEMPOTENT BULK)
// ========================================================

export async function generateBulkSpp(
  payload: GenerateBulkSppValues
): Promise<ActionResponse<HasilGenerateSpp>> {
  try {
    await requireAdminKeuangan()
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Unauthorized"),
    }
  }
  return generateTagihanSppInternal(payload)
}

/**
 * Inti logika generate tagihan SPP bulanan — tanpa guard otentikasi sesi
 * LANGSUNG, karena fungsi ini dipakai oleh server action (dengan
 * requireAdminKeuangan) DAN oleh cron job SPP bulanan (dengan guard
 * CRON_SECRET di route API).
 *
 * KEAMANAN (K3): Meski bersifat "internal", fungsi ini diekspor dari modul
 * "use server" sehingga tetap bisa di-RPC dari klien. Karena itu dilakukan
 * otentikasi di sini: bila bukan panggilan cron yang sah (header
 * Authorization = CRON_SECRET), pemanggil WAJIB melewati requireAdminKeuangan.
 */
export async function generateTagihanSppInternal(
  payload: GenerateBulkSppValues
): Promise<ActionResponse<HasilGenerateSpp>> {
  try {
    if (!(await isCronAuthorized())) {
      await requireAdminKeuangan()
    }

    const validated = generateBulkSppSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data input pembuatan tagihan tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { bulan, tahun, kelasId, nominalDefault, jenjangId } = validated.data

    // 1. Ambil semua siswa aktif yang masuk filter kelasId (jika ada)
    const filterSiswa: Record<string, unknown> = {
      user: { aktif: true },
      deleted_at: null,
    }
    if (kelasId) {
      filterSiswa.kelasId = kelasId
    }

    const siswaList = await prisma.siswa.findMany({
      where: filterSiswa,
      include: {
        kelas: {
          include: {
            jenjang: true,
          },
        },
      },
    })

    // Scope ke jenjang tertentu bila dipilih (per-jenjang generate).
    const scopeSiswa = jenjangId
      ? siswaList.filter((s) => s.kelas?.jenjangId === jenjangId)
      : siswaList

    if (scopeSiswa.length === 0) {
      return {
        success: false,
        message: jenjangId
          ? "Tidak ada siswa aktif yang ditemukan untuk jenjang yang dipilih"
          : "Tidak ada siswa aktif yang ditemukan untuk kriteria yang dipilih",
      }
    }

    // Jatuh tempo diset otomatis tanggal 10 bulan tersebut
    const jatuhTempo = new Date(tahun, bulan - 1, 10, 23, 59, 59)

    // Tagihan yang SUDAH ada pada periode ini akan dilewati skipDuplicates.
    // Id-nya dibaca dulu supaya notifikasi WhatsApp hanya dikirim untuk
    // tagihan yang benar-benar BARU — menekan "Generate" dua kali tidak
    // mengirim pesan tagihan yang sama lagi.
    const sudahAdaSet = new Set(
      (
        await prisma.tagihanSiswa.findMany({
          where: {
            siswaId: { in: scopeSiswa.map((s) => s.id) },
            bulan,
            tahun,
            deleted_at: null,
          },
          select: { siswaId: true },
        })
      ).map((t) => t.siswaId)
    )

    // Nominal efektif per siswa — dipakai sebagai isi pesan WhatsApp.
    const nominalPerSiswa = new Map<string, number>()

    // Bangun data tagihan untuk SEMUA siswa sekaligus, lalu tulis dalam SATU
    // query createMany (skipDuplicates). Menggantikan ~2N query berurutan
    // (findFirst + create per siswa) yang memakan banyak slot koneksi
    // (connection_limit=1 pada Supabase pooler).
    const dataTagihan: Prisma.TagihanSiswaCreateManyInput[] = []

    // Laporan per jenjang (untuk ringkasan hasil generate di UI keuangan).
    const laporanMap = new Map<
      string,
      { jenjangId: string; namaJenjang: string; jumlahSiswa: number; jumlahTagihan: number; totalNominal: number }
    >()

    for (const siswa of scopeSiswa) {
      const jenjangKey = siswa.kelas?.jenjangId || "tanpa-jenjang"
      if (!laporanMap.has(jenjangKey)) {
        laporanMap.set(jenjangKey, {
          jenjangId: jenjangKey,
          namaJenjang: siswa.kelas?.jenjang?.nama || "Tanpa Jenjang",
          jumlahSiswa: 0,
          jumlahTagihan: 0,
          totalNominal: 0,
        })
      }
      laporanMap.get(jenjangKey)!.jumlahSiswa += 1

      // Tentukan nominal tagihan SPP:
      // Prioritas 1: sppKhusus di level Siswa (beasiswa/keringanan)
      // Prioritas 2: tarifSppBulanan di level Jenjang Kelas
      // Prioritas 3: nominalDefault dari input admin (fallback universal)
      let nominalSpp: Prisma.Decimal | null = null

      if (siswa.sppKhusus) {
        nominalSpp = siswa.sppKhusus
      } else if (siswa.kelas?.jenjang?.tarifSppBulanan) {
        nominalSpp = siswa.kelas.jenjang.tarifSppBulanan
      } else if (nominalDefault) {
        nominalSpp = new Prisma.Decimal(nominalDefault)
      }

      // Jika tidak ada tarif SPP terkonfigurasi, skip siswa ini
      if (!nominalSpp || Number(nominalSpp) <= 0) {
        continue
      }

      dataTagihan.push({
        siswaId: siswa.id,
        namaTagihan: `SPP ${BULAN_NAMES[bulan]} ${tahun}`,
        bulan,
        tahun,
        nominal: nominalSpp,
        jatuhTempo,
        status: StatusTagihan.BELUM_BAYAR,
      })
      nominalPerSiswa.set(siswa.id, Number(nominalSpp))

      const laporan = laporanMap.get(jenjangKey)
      if (laporan) {
        laporan.jumlahTagihan += 1
        laporan.totalNominal += Number(nominalSpp)
      }
    }

    // skipDuplicates memakai unique (siswa_id, bulan, tahun) — tagihan yang
    // sudah ada (idempotency) atau yang dibuat request lain secara bersamaan
    // dilewati otomatis oleh database (setara ON CONFLICT DO NOTHING).
    const hasil = dataTagihan.length
      ? await prisma.tagihanSiswa.createMany({
          data: dataTagihan,
          skipDuplicates: true,
        })
      : { count: 0 }

    const totalSiswaTerproses = hasil.count
    const totalDilewati = scopeSiswa.length - hasil.count

    // ---- Notifikasi WhatsApp tagihan baru ke wali ----
    // Best-effort: kegagalan WA tidak membatalkan tagihan yang sudah terbit.
    // Hanya tagihan BARU (bukan yang dilewati karena sudah ada) yang dikirim.
    let totalWhatsappTerkirim = 0
    let totalPenerimaWhatsapp = 0
    const siswaBaruIds = scopeSiswa
      .filter((s) => !sudahAdaSet.has(s.id) && nominalPerSiswa.has(s.id))
      .map((s) => s.id)

    if (siswaBaruIds.length > 0) {
      try {
        const rekening = await getPengaturanPPDB()
        const bulanLabel = `${BULAN_NAMES[bulan]} ${tahun}`
        const jatuhTempoLabel = jatuhTempo.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
        const siswaKontak = await prisma.siswa.findMany({
          where: { id: { in: siswaBaruIds }, deleted_at: null },
          select: {
            id: true,
            user: { select: { nama: true } },
            orangTua: {
              select: { orangTua: { select: { noHp: true } } },
            },
          },
        })

        const tugas: Array<{ noHp: string; namaSiswa: string; nominal: number }> = []
        for (const siswa of siswaKontak) {
          const nominal = nominalPerSiswa.get(siswa.id) ?? 0
          for (const noHp of noHpWaliUnik(siswa.orangTua)) {
            tugas.push({ noHp, namaSiswa: siswa.user.nama, nominal })
          }
        }
        totalPenerimaWhatsapp = tugas.length

        const KONKURENSI_WA = 5
        for (let i = 0; i < tugas.length; i += KONKURENSI_WA) {
          const batch = tugas.slice(i, i + KONKURENSI_WA)
          const hasilBatch = await Promise.all(
            batch.map((t) =>
              sendTagihanSppWhatsapp({
                noHp: t.noHp,
                namaSiswa: t.namaSiswa,
                bulanLabel,
                nominal: t.nominal,
                jatuhTempo: jatuhTempoLabel,
                bankNama: rekening.bankNama,
                bankNoRekening: rekening.bankNoRekening,
                bankAtasNama: rekening.bankAtasNama,
                idempotencyKey: `tagihan-spp:${tahun}-${bulan}:${t.noHp}`,
              }).catch((err) => {
                console.error("Gagal kirim WA tagihan SPP:", err)
                return { success: false as const }
              })
            )
          )
          for (const res of hasilBatch) {
            if (res?.success) totalWhatsappTerkirim += 1
          }
        }
      } catch (error) {
        // Notifikasi bukan bagian dari transaksi tagihan — catat saja.
        console.error("Gagal mengirim WA tagihan SPP:", error)
      }
    }

    revalidatePath("/dashboard/keuangan")
    return {
      success: true,
      message:
        `Pembuatan tagihan selesai. Terproses: ${totalSiswaTerproses} siswa, `
        + `Dilewati (sudah ada/tanpa tarif): ${totalDilewati}.`
        + (totalPenerimaWhatsapp > 0
            ? ` Notifikasi WhatsApp terkirim ke ${totalWhatsappTerkirim} dari ${totalPenerimaWhatsapp} nomor wali.`
            : " Tidak ada nomor WhatsApp wali untuk tagihan baru."),
      data: {
        totalSiswaTerproses,
        totalDilewati,
        laporanPerJenjang: Array.from(laporanMap.values()),
        totalWhatsappTerkirim,
        totalPenerimaWhatsapp,
      },
    }
  } catch (error: unknown) {
    console.error("Error generateTagihanSppInternal:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal meng-generate tagihan SPP bulanan. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 1b. GENERATE TAGIHAN SPP KHUSUS (POTONGAN / BEASISWA) PER SISWA
//     Membuat tagihan hanya untuk siswa yang dipilih admin, dengan nominal
//     yang bisa berbeda-beda (potongan) untuk satu bulan tertentu.
// ========================================================

export type SiswaUntukTagihanKhusus = {
  id: string
  nama: string
  email: string
  nis: string | null
  kelasId: string | null
  kelasNama: string | null
  jenjangNama: string | null
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  sppKhusus: number | null
  tarifJenjang: number | null
  sudahAdaTagihan: boolean
}

/**
 * Daftar siswa aktif (dengan tarif SPP dasar & status tagihan bulan tsb)
 * untuk panel "Generate SPP Khusus". Admin bisa memfilter jenjang/kelas.
 */
export async function getSiswaUntukTagihanKhusus(
  params: {
    bulan: number
    tahun: number
    jenjangId?: string
    kelasId?: string
  },
  options?: { page?: number; pageSize?: number }
): Promise<ActionResponse<SiswaUntukTagihanKhusus[]>> {
  try {
    await requireAdminKeuangan()

    // Query daftar UI: bila klien mengirim page/pageSize, pagination
    // server-side ditegakkan (maks 100/page). Tanpa pagination,
    // panel bulk-select memuat daftar terfilter dengan batas keras
    // server (MAX_BULK_SISWA) agar query tidak pernah tak terbatas.
    // Scope selalu dibatasi: siswa aktif + filter jenjang/kelas.
    const pagination = normalizePagination(options)
    const bulkMode = !options

    const siswaList = await prisma.siswa.findMany({
      where: {
        deleted_at: null,
        user: { aktif: true },
        ...(params.kelasId ? { kelasId: params.kelasId } : {}),
        ...(params.jenjangId && !params.kelasId
          ? { kelas: { jenjangId: params.jenjangId } }
          : {}),
      },
      ...(bulkMode
        ? { take: MAX_BULK_SISWA }
        : { skip: pagination.skip, take: pagination.take }),
      include: {
        user: { select: { nama: true, email: true } },
        kelas: {
          include: {
            jenjang: { select: { nama: true, tarifSppBulanan: true } },
          },
        },
        tagihanSiswa: {
          where: { bulan: params.bulan, tahun: params.tahun, deleted_at: null },
          select: { id: true },
        },
      },
      orderBy: [
        { kelas: { jenjang: { urutan: "asc" } } },
        { kelas: { nama: "asc" } },
        { user: { nama: "asc" } },
      ],
    })

    const data: SiswaUntukTagihanKhusus[] = siswaList.map((s) => ({
      id: s.id,
      nama: s.user.nama,
      email: s.user.email,
      nis: s.nis,
      kelasId: s.kelasId,
      kelasNama: s.kelas?.nama ?? null,
      jenjangNama: s.kelas?.jenjang?.nama ?? null,
      jenisKelamin: s.jenisKelamin,
      sppKhusus: s.sppKhusus ? Number(s.sppKhusus) : null,
      tarifJenjang: s.kelas?.jenjang?.tarifSppBulanan
        ? Number(s.kelas.jenjang.tarifSppBulanan)
        : null,
      sudahAdaTagihan: s.tagihanSiswa.length > 0,
    }))

    return {
      success: true,
      message: `Daftar siswa berhasil dimuat (${data.length} siswa)`,
      data,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar siswa untuk tagihan khusus"),
    }
  }
}

export type HasilGenerateSppKhusus = {
  totalDiproses: number
  totalDilewati: number
  totalEmailTerkirim: number
  /** Jumlah pesan WhatsApp tagihan yang berhasil dikirim ke wali. */
  totalWhatsappTerkirim?: number
  rincian: Array<{
    siswaId: string
    nama: string
    nominal: number
    status: "DIBUAT" | "SUDAH_ADA" | "TIDAK_DITEMUKAN"
  }>
}

/**
 * Menerbitkan tagihan SPP khusus (potongan/beasiswa) untuk siswa terpilih
 * pada satu bulan tertentu. Idempoten per (siswaId, bulan, tahun).
 * Opsional: simpan sebagai sppKhusus berkelanjutan & kirim email ke
 * siswa dan orang tua/wali.
 */
export async function generateTagihanSppKhusus(
  payload: GenerateSppKhususValues
): Promise<ActionResponse<HasilGenerateSppKhusus>> {
  try {
    await requireAdminKeuangan()

    const validated = generateSppKhususSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data input tagihan khusus tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { bulan, tahun, items, simpanSebagaiSppKhusus, kirimEmail } = validated.data
    const siswaIds = [...new Set(items.map((i) => i.siswaId))]
    const nominalMap = new Map(items.map((i) => [i.siswaId, i.nominal]))

    // Tagihan yang sudah ada pada periode ini dilewati (idempotency).
    const existingSet = new Set(
      (
        await prisma.tagihanSiswa.findMany({
          where: { siswaId: { in: siswaIds }, bulan, tahun, deleted_at: null },
          select: { siswaId: true },
        })
      ).map((t) => t.siswaId)
    )

    const siswaList = await prisma.siswa.findMany({
      where: { id: { in: siswaIds }, deleted_at: null },
      include: {
        user: { select: { nama: true, email: true } },
        kelas: { select: { nama: true, jenjang: { select: { nama: true } } } },
        orangTua: {
          include: {
            orangTua: {
              select: { noHp: true, user: { select: { nama: true, email: true } } },
            },
          },
        },
      },
    })
    const siswaMap = new Map(siswaList.map((s) => [s.id, s]))

    const jatuhTempo = new Date(tahun, bulan - 1, 10, 23, 59, 59)
    const bulanLabel = BULAN_NAMES[bulan]

    const rincian: HasilGenerateSppKhusus["rincian"] = []
    const dataTagihan: Prisma.TagihanSiswaCreateManyInput[] = []
    const targetEmail: Array<{ to: string; namaSiswa: string; nominal: number }> = []
    const targetWa: Array<{ noHp: string; namaSiswa: string; nominal: number }> = []

    for (const siswaId of siswaIds) {
      const nominal = nominalMap.get(siswaId)!
      const siswa = siswaMap.get(siswaId)

      if (!siswa) {
        rincian.push({ siswaId, nama: "(tidak ditemukan)", nominal, status: "TIDAK_DITEMUKAN" })
        continue
      }
      if (existingSet.has(siswaId)) {
        rincian.push({ siswaId, nama: siswa.user.nama, nominal, status: "SUDAH_ADA" })
        continue
      }

      dataTagihan.push({
        siswaId: siswa.id,
        namaTagihan: `SPP ${bulanLabel} ${tahun}`,
        bulan,
        tahun,
        nominal: new Prisma.Decimal(nominal),
        jatuhTempo,
        status: StatusTagihan.BELUM_BAYAR,
      })
      rincian.push({ siswaId: siswa.id, nama: siswa.user.nama, nominal, status: "DIBUAT" })

      // Penerima email: siswa + semua orang tua/wali terkait.
      const penerima = new Map<string, string>()
      if (siswa.user.email) penerima.set(siswa.user.email, siswa.user.nama)
      for (const rel of siswa.orangTua) {
        const ortuUser = rel.orangTua?.user
        if (ortuUser?.email && !penerima.has(ortuUser.email)) {
          penerima.set(ortuUser.email, ortuUser.nama)
        }
      }
      for (const email of penerima.keys()) {
        targetEmail.push({ to: email, namaSiswa: siswa.user.nama, nominal })
      }

      // Penerima WhatsApp: nomor HP wali (kanal utama untuk info pembayaran).
      for (const noHp of noHpWaliUnik(siswa.orangTua)) {
        targetWa.push({ noHp, namaSiswa: siswa.user.nama, nominal })
      }
    }

    const hasil = dataTagihan.length
      ? await prisma.tagihanSiswa.createMany({
          data: dataTagihan,
          skipDuplicates: true,
        })
      : { count: 0 }

    const totalDibuat = hasil.count
    const totalDilewati = rincian.filter((r) => r.status !== "DIBUAT").length

    // Simpan nominal potongan ke sppKhusus agar generate massal berikutnya
    // otomatis memakai nominal ini (berkelanjutan sampai diubah).
    if (simpanSebagaiSppKhusus) {
      await prisma.$transaction(
        siswaIds.map((siswaId) =>
          prisma.siswa.updateMany({
            where: { id: siswaId, deleted_at: null },
            data: { sppKhusus: new Prisma.Decimal(nominalMap.get(siswaId)!) },
          })
        )
      ).catch((err) => {
        console.error("Gagal menyimpan sppKhusus berkelanjutan:", err)
      })
    }

    let totalEmailTerkirim = 0
    let totalWhatsappTerkirim = 0
    if (kirimEmail) {
      // Rekening tujuan diambil dari konfigurasi DB (PengaturanPPDB) supaya
      // perubahan rekening di panel admin ikut terkirim di email tagihan.
      // Fail-open: getPengaturanPPDB mengembalikan default teraman bila DB
      // bermasalah, sehingga email tidak pernah menampilkan rekening kosong.
      const rekening = await getPengaturanPPDB()
      // Email dikirim LANGSUNG ke provider (bukan antrian outbox) dan hasil
      // tiap penerima dilaporkan jujur. Paralelitas terbatas agar total waktu
      // tunggu tetap jauh di bawah batas durasi serverless untuk ratusan
      // penerima — tanpa mengubah urutan pemanggilan per penerima.
      const KONKURENSI_KIRIM = 5
      for (let i = 0; i < targetEmail.length; i += KONKURENSI_KIRIM) {
        const batch = targetEmail.slice(i, i + KONKURENSI_KIRIM)
        const hasilBatch = await Promise.all(
          batch.map((t) =>
            sendEmail({
              to: t.to,
              jenisEmail: "tagihan_spp",
              // Satu email per penerima per periode tagihan.
              idempotencyKey: `tagihan-spp:${tahun}-${bulan}:${t.to}`,
              subject: `Tagihan SPP ${bulanLabel} ${tahun} — ${t.namaSiswa}`,
              html: buildTagihanSppEmail({
                namaSiswa: t.namaSiswa,
                bulanLabel: `${bulanLabel} ${tahun}`,
                nominal: t.nominal,
                jatuhTempo,
                bankNama: rekening.bankNama,
                bankNoRekening: rekening.bankNoRekening,
                bankAtasNama: rekening.bankAtasNama,
              }),
            }).catch((err) => {
              console.error("Gagal kirim email tagihan SPP:", err)
              return { success: false as const, error: "error" }
            }),
          ),
        )
        for (const res of hasilBatch) {
          if (res?.success) totalEmailTerkirim += 1
        }
      }

      // WhatsApp juga dikirim (kanal utama wali). Kegagalan WA tidak
      // menggagalkan penerbitan tagihan yang sudah tersimpan.
      const jatuhTempoLabel = jatuhTempo.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
      for (let i = 0; i < targetWa.length; i += KONKURENSI_KIRIM) {
        const batch = targetWa.slice(i, i + KONKURENSI_KIRIM)
        const hasilBatch = await Promise.all(
          batch.map((t) =>
            sendTagihanSppWhatsapp({
              noHp: t.noHp,
              namaSiswa: t.namaSiswa,
              bulanLabel: `${bulanLabel} ${tahun}`,
              nominal: t.nominal,
              jatuhTempo: jatuhTempoLabel,
              bankNama: rekening.bankNama,
              bankNoRekening: rekening.bankNoRekening,
              bankAtasNama: rekening.bankAtasNama,
              idempotencyKey: `tagihan-spp:${tahun}-${bulan}:${t.noHp}`,
            }).catch((err) => {
              console.error("Gagal kirim WA tagihan SPP khusus:", err)
              return { success: false as const }
            })
          )
        )
        for (const res of hasilBatch) {
          if (res?.success) totalWhatsappTerkirim += 1
        }
      }
    }

    revalidatePath("/dashboard/keuangan")

    return {
      success: true,
      message:
        `Tagihan SPP khusus berhasil diterbitkan. Dibuat: ${totalDibuat}, `
        + `Dilewati (sudah ada / tidak ditemukan): ${totalDilewati}.`
        + (kirimEmail
            ? ` Email terkirim langsung ke ${totalEmailTerkirim} dari ${targetEmail.length} penerima.`
              + ` WhatsApp terkirim ke ${totalWhatsappTerkirim} dari ${targetWa.length} nomor wali.`
            : ""),
      data: {
        totalDiproses: totalDibuat,
        totalDilewati,
        totalEmailTerkirim,
        totalWhatsappTerkirim,
        rincian,
      },
    }
  } catch (error: unknown) {
    console.error("Error generateTagihanSppKhusus:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menerbitkan tagihan SPP khusus. Silakan coba lagi."),
    }
  }
}

// ========================================================
// 2. ORANG TUA / SISWA: SUBMIT BUKTI PEMBAYARAN SPP
//    PENTEST FIX #1: Alur dua-tahap — status → MENUNGGU_VERIFIKASI
//    Status tidak langsung SUDAH_BAYAR; admin harus konfirmasi terlebih dahulu.
// ========================================================

export async function submitBuktiPembayaranSpp(
  payload: SubmitBuktiSppValues
): Promise<ActionResponse> {
  try {
    const ip = await getClientIpFromHeaders()
    const limiter = await rateLimitAsync(`submit-bukti-spp:${ip}`, {
      maxRequests: 5,
      windowMs: 5 * 60 * 1000,
    })
    if (!limiter.success) {
      return { success: false, message: "Terlalu banyak request upload. Silakan coba 5 menit lagi." }
    }

    const validated = submitBuktiSppSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data pembayaran tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { tagihanId, nominalDibayar, metodeBayar, urlBukti, namaBukti, catatan, idempotencyKey } = validated.data

    const sessionUser = await requireAuth()

    const tagihan = await prisma.tagihanSiswa.findUnique({
      where: { id: tagihanId, deleted_at: null },
    })
    if (!tagihan) {
      return { success: false, message: "Data tagihan SPP tidak ditemukan" }
    }

    // Tagihan yang sudah lunas, dibatalkan, atau sedang menunggu verifikasi tidak bisa disubmit lagi
    if (tagihan.status === StatusTagihan.SUDAH_BAYAR || tagihan.status === StatusTagihan.DIBATALKAN) {
      return { success: false, message: "Tagihan ini sudah lunas atau dibatalkan" }
    }

    // PENTEST FIX #1: Cegah double-submit saat ada pembayaran PENDING yang belum diproses admin
    if (tagihan.status === StatusTagihan.MENUNGGU_VERIFIKASI) {
      return {
        success: false,
        message:
          "Bukti pembayaran Anda sudah diterima dan sedang menunggu verifikasi admin keuangan. " +
          "Harap tunggu hingga diproses sebelum mengirim bukti baru.",
      }
    }

    // ✅ Otorisasi: Siswa hanya bisa bayar tagihannya sendiri, Orang tua hanya bisa bayar tagihan anaknya
    // KEPUTUSAN PRODUK: Siswa TIDAK BOLEH mengakses tagihan SPP sama sekali
    if (sessionUser.role === Role.SISWA) {
      return { success: false, message: "Akses ditolak: Siswa tidak memiliki akses ke data tagihan SPP" }
    } else if (sessionUser.role === Role.ORANG_TUA) {
      const ortu = await prisma.orangTua.findUnique({ where: { userId: sessionUser.id, deleted_at: null } })
      if (!ortu) return { success: false, message: "Profil orang tua tidak ditemukan" }
      const hasAkses = await verifyOrangTuaAksesSiswa(ortu.id, tagihan.siswaId)
      if (!hasAkses) {
        return { success: false, message: "Akses ditolak: Siswa ini bukan anak Anda" }
      }
    } else if (
      sessionUser.role !== Role.ADMIN_KEUANGAN &&
      sessionUser.role !== Role.SUPER_ADMIN
    ) {
      return { success: false, message: "Wewenang tidak mencukupi" }
    }

    // ✅ Validasi path file & pencegahan path traversal
    // Dua bentuk diterima:
    //  1) Path storage internal -> `spp/{tagihanId}/...` (diverifikasi di bucket)
    //  2) URL eksternal -> WAJIB https + domain allowlist (Google Drive).
    //     Domain arbitrary, protokol non-https, dan kredensial DITOLAK.
    const expectedPrefix = `spp/${tagihanId}/`
    const isInternalPath = urlBukti.startsWith("spp/")
    const isExternalUrl = /^https?:\/\//i.test(urlBukti)

    if (!isInternalPath && !isExternalUrl) {
      return { success: false, message: "Struktur lokasi berkas tidak valid" }
    }

    // URL yang tersimpan: internal dipakai apa adanya, eksternal
    // disimpan dalam bentuk ternormalisasi setelah lolos allowlist.
    let urlBuktiTersimpan = urlBukti

    if (isExternalUrl) {
      const eksternal = validasiUrlEksternal(urlBukti)
      if (!eksternal.ok) {
        return { success: false, message: eksternal.reason }
      }
      urlBuktiTersimpan = eksternal.normalized
    }

    if (isInternalPath) {
      if (!urlFileCheck(urlBukti, expectedPrefix)) {
        return { success: false, message: "Struktur lokasi berkas tidak valid" }
      }

      // Verifikasi file ada di Supabase Storage
      const supabaseAdmin = createSupabaseAdmin()
      const fileName = urlBukti.split("/").pop()
      const { data: fileList, error: listError } = await supabaseAdmin.storage
        .from("bukti-spp")
        .list(`spp/${tagihanId}`)

      if (listError) {
        console.error("Storage list error (bukti spp):", listError)
        return { success: false, message: "Gagal memverifikasi berkas di storage." }
      }

      const fileExists = fileList?.some((f) => f.name === fileName)
      if (!fileExists) {
        return { success: false, message: "Berkas bukti transfer tidak ditemukan di server" }
      }
    }

    // PENTEST FIX #1: Buat record PembayaranSpp berstatus PENDING
    //   - Status tagihan → MENUNGGU_VERIFIKASI (BUKAN SUDAH_BAYAR)
    //   - Admin keuangan harus memanggil konfirmasiPembayaranSppOlehAdmin untuk finalisasi
    //   - nominalDibayar dicatat apa adanya; admin yang memvalidasi kesesuaiannya
    //
    // IDEMPOTENSI & RACE CONDITION:
    //   (a) idempotencyKey dari klien → retry kunci sama mengembalikan pembayaran
    //       yang sudah ada, tidak membuat baris kedua.
    //   (b) Klaim status tagihan memakai updateMany BERSYARAT (bukan
    //       findUnique-lalu-update) sehingga dua request paralel hanya satu yang
    //       berhasil memindahkan status ke MENUNGGU_VERIFIKASI.
    //   (c) Index unik parsial DB (satu PENDING per tagihan, migration
    //       20261001010000) + unique (tagihan_id, idempotency_key) menjadi jaring
    //       pengaman terakhir; pelanggarannya diubah menjadi pesan ramah.
    try {
      await prisma.$transaction(
        async (tx) => {
          // (a) Replay idempotent: kunci sama pada tagihan sama → tidak membuat baru.
          if (idempotencyKey) {
            const existingPayment = await tx.pembayaranSiswa.findFirst({
              where: { tagihanId, idempotencyKey },
              select: { id: true },
            })
            if (existingPayment) return existingPayment.id
          }

          const tagihanSaatIni = await tx.tagihanSiswa.findUnique({
            where: { id: tagihanId },
            select: { status: true },
          })
          if (!tagihanSaatIni) throw new AppError("Tagihan tidak ditemukan")
          if (tagihanSaatIni.status === StatusTagihan.SUDAH_BAYAR) {
            throw new AppError("Tagihan sudah lunas")
          }
          if (tagihanSaatIni.status === StatusTagihan.DIBATALKAN) {
            throw new AppError("Tagihan sudah dibatalkan")
          }
          if (tagihanSaatIni.status === StatusTagihan.MENUNGGU_VERIFIKASI) {
            throw new AppError("Bukti pembayaran sudah diterima dan sedang menunggu verifikasi admin")
          }

          // (b) Klaim atomik: hanya boleh berpindah bila belum menunggu/lunas/batal.
          const klaim = await tx.tagihanSiswa.updateMany({
            where: {
              id: tagihanId,
              status: {
                notIn: [
                  StatusTagihan.MENUNGGU_VERIFIKASI,
                  StatusTagihan.SUDAH_BAYAR,
                  StatusTagihan.DIBATALKAN,
                ],
              },
            },
            data: { status: StatusTagihan.MENUNGGU_VERIFIKASI },
          })
          if (klaim.count === 0) {
            throw new AppError(
              "Bukti pembayaran sudah diterima dan sedang menunggu verifikasi admin"
            )
          }

          const pembayaran = await tx.pembayaranSiswa.create({
            data: {
              tagihanId,
              nominalDibayar: new Prisma.Decimal(nominalDibayar),
              tanggalBayar: new Date(),
              metodeBayar,
              urlBukti: urlBuktiTersimpan,
              namaBukti,
              catatan,
              idempotencyKey: idempotencyKey ?? null,
              statusPembayaran: StatusPembayaran.PENDING,
              // dikonfirmasiOlehId & waktuKonfirmasi dibiarkan null hingga admin konfirmasi
            },
            select: { id: true },
          })

          return pembayaran.id
        },
        { timeout: 10000, maxWait: 3000 }
      )
    } catch (txErr) {
      // Race dua request paralel → unique violation. Kembalikan pesan ramah,
      // bukan pesan generik P2002 "Data yang sama sudah terdaftar".
      if (
        txErr instanceof Prisma.PrismaClientKnownRequestError &&
        txErr.code === "P2002"
      ) {
        return {
          success: false,
          message:
            "Bukti pembayaran untuk tagihan ini baru saja dikirim dan sedang menunggu verifikasi admin keuangan. Harap tunggu sebelum mengirim ulang.",
        }
      }
      throw txErr
    }

    revalidatePath("/dashboard/keuangan")
    return {
      success: true,
      message:
        "Bukti pembayaran berhasil dikirim dan sedang menunggu verifikasi oleh admin keuangan. " +
        "Status tagihan Anda akan diperbarui setelah pembayaran dikonfirmasi.",
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal mencatatkan pembayaran SPP"),
    }
  }
}

// ========================================================
// 3. ADMIN KEUANGAN: KONFIRMASI PEMBAYARAN SPP DARI SISWA/ORTU
//    PENTEST FIX #1 (baru): Action dua-tahap — approve atau reject bukti upload
//    Hanya ADMIN_KEUANGAN yang bisa memanggil fungsi ini.
// ========================================================

export async function konfirmasiPembayaranSppOlehAdmin(
  payload: KonfirmasiPembayaranAdminValues
): Promise<
  ActionResponse<{
    statusTagihanBaru: string
    totalTerbayar: number
    sisaTunggakan: number
    nominalTidakSesuai: boolean
    selisihNominal: number
  }>
> {
  try {
    const adminUser = await requireAdminKeuangan()

    const validated = konfirmasiPembayaranAdminSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data konfirmasi tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { pembayaranId, disetujui, catatan, alasanPenolakan } = validated.data

    // Ambil pembayaran beserta tagihan (total kumulatif dihitung fresh di dalam txn)
    const pembayaran = await prisma.pembayaranSiswa.findUnique({
      where: { id: pembayaranId },
      include: {
        tagihan: true,
      },
    })

    if (!pembayaran) {
      return { success: false, message: "Data pembayaran tidak ditemukan" }
    }

    if (pembayaran.statusPembayaran !== StatusPembayaran.PENDING) {
      return {
        success: false,
        message: `Pembayaran ini sudah diproses sebelumnya (status: ${pembayaran.statusPembayaran})`,
      }
    }

    const tagihan = pembayaran.tagihan
    const nominalTagihan = Number(tagihan.nominal)
    const nominalPembayaranIni = Number(pembayaran.nominalDibayar)

    // PENTEST FIX #1: Flag untuk memperingatkan admin jika nominal tidak sesuai
    // Tidak memblokir, hanya memberi sinyal agar admin bisa verifikasi manual
    const nominalTidakSesuai = nominalPembayaranIni !== nominalTagihan
    const selisihNominal = Math.abs(nominalTagihan - nominalPembayaranIni)

    const hasil = await prisma.$transaction(
      async (tx) => {
      if (disetujui) {
        // FIX RACE: tandai pembayaran DIKONFIRMASI secara ATOMIK dengan
        // kondisi statusPembayaran PENDING. Dua konfirmasi bersamaan untuk
        // pembayaran yang sama hanya satu yang berhasil (count == 1); yang
        // lain melihat count == 0 dan dibatalkan (sudah diproses).
        const hasilTripper = await tx.pembayaranSiswa.updateMany({
          where: { id: pembayaranId, statusPembayaran: StatusPembayaran.PENDING },
          data: {
            statusPembayaran: StatusPembayaran.DIKONFIRMASI,
            dikonfirmasiOlehId: adminUser.id,
            waktuKonfirmasi: new Date(),
            catatan: catatan || pembayaran.catatan,
          },
        })
        if (hasilTripper.count === 0) {
          throw new AppError("Pembayaran ini sudah diproses sebelumnya")
        }

        // Hitung eksplisit total_terbayar & status tagihan dari pembayaran
        // DIKONFIRMASI (menggantikan trigger DB yang tidak pernah ada).
        const hasilSinkron = await sinkronkanStatusTagihan(
          tx,
          tagihan.id,
          nominalTagihan
        )
        return {
          statusTagihanBaru: hasilSinkron.status,
          totalTerbayar: hasilSinkron.totalTerbayar,
          sisaTunggakan: Math.max(0, nominalTagihan - hasilSinkron.totalTerbayar),
        }
      } else {
        // FIX RACE: tandai pembayaran DITOLAK secara ATOMIK dengan kondisi PENDING.
        const hasilTripper = await tx.pembayaranSiswa.updateMany({
          where: { id: pembayaranId, statusPembayaran: StatusPembayaran.PENDING },
          data: {
            statusPembayaran: StatusPembayaran.DITOLAK,
            dikonfirmasiOlehId: adminUser.id,
            waktuKonfirmasi: new Date(),
            alasanPenolakan: alasanPenolakan || null,
            catatan: catatan || pembayaran.catatan,
          },
        })
        if (hasilTripper.count === 0) {
          throw new AppError("Pembayaran ini sudah diproses sebelumnya")
        }

        // Hitung eksplisit status tagihan dari pembayaran DIKONFIRMASI yang
        // tersisa (menggantikan trigger DB yang tidak pernah ada).
        const hasilSinkron = await sinkronkanStatusTagihan(
          tx,
          tagihan.id,
          nominalTagihan
        )
        return {
          statusTagihanBaru: hasilSinkron.status,
          totalTerbayar: hasilSinkron.totalTerbayar,
          sisaTunggakan: Math.max(0, nominalTagihan - hasilSinkron.totalTerbayar),
        }
      }
      },
      { timeout: 10000, maxWait: 3000 }
    )

    // Kabarkan hasil verifikasi ke wali via WhatsApp (best-effort). Hanya
    // untuk pembayaran yang DISETUJUI — penolakan belum perlu dikabarkan.
    if (disetujui) {
      await kirimNotifikasiPembayaranSpp({
        tagihanId: tagihan.id,
        nominalDibayar: nominalPembayaranIni,
        totalTerbayar: hasil.totalTerbayar,
        sisaTunggakan: hasil.sisaTunggakan,
        statusBaru: hasil.statusTagihanBaru,
        idempotencyKey: `bayar-spp:${pembayaranId}`,
      })
    }

    revalidatePath("/dashboard/keuangan")
    return {
      success: true,
      message: disetujui
        ? hasil.sisaTunggakan > 0
          ? `Pembayaran dikonfirmasi. Tagihan dibayar sebagian — sisa tunggakan: Rp ${hasil.sisaTunggakan.toLocaleString("id-ID")}`
          : "Pembayaran dikonfirmasi. Tagihan dinyatakan lunas."
        : `Pembayaran ditolak. Tagihan dikembalikan ke status sebelumnya. Siswa/ortu dapat mengupload ulang bukti.`,
      data: {
        statusTagihanBaru: hasil.statusTagihanBaru,
        totalTerbayar: hasil.totalTerbayar,
        sisaTunggakan: hasil.sisaTunggakan,
        // Sinyal ke admin UI agar dapat menampilkan peringatan kesesuaian nominal
        nominalTidakSesuai,
        selisihNominal,
      },
    }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal memproses konfirmasi pembayaran") }
  }
}

// ========================================================
// 4. ADMIN KEUANGAN: MANAJEMEN PEMBAYARAN SPP (INPUT MANUAL)
//    PENTEST FIX #3: Tambah logika partial payment — tidak langsung SUDAH_BAYAR
//    jika total pembayaran < nominal tagihan.
// ========================================================

export async function konfirmasiPembayaranSppManual(
  payload: KonfirmasiPembayaranSppValues
): Promise<ActionResponse> {
  try {
    const adminUser = await requireAdminKeuangan()

    const validated = konfirmasiPembayaranSppSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data pembayaran tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { tagihanId, nominalDibayar, metodeBayar, urlBukti, namaBukti, catatan } = validated.data

    const tagihan = await prisma.tagihanSiswa.findUnique({
      where: { id: tagihanId, deleted_at: null },
    })
    if (!tagihan) return { success: false, message: "Tagihan tidak ditemukan" }

    if (tagihan.status === StatusTagihan.SUDAH_BAYAR) {
      return { success: false, message: "Tagihan sudah lunas" }
    }
    if (tagihan.status === StatusTagihan.DIBATALKAN) {
      return { success: false, message: "Tagihan sudah dibatalkan" }
    }

    const nominalTagihan = Number(tagihan.nominal)

    const hasil = await prisma.$transaction(
      async (tx) => {
      // Re-check status tagihan FRESH di dalam transaction — cegah konfirmasi
      // bersamaan pada tagihan yang baru saja dilunasi/dibatalkan (overpayment).
      const tagihanSaatIni = await tx.tagihanSiswa.findUnique({
        where: { id: tagihanId },
        select: { status: true },
      })
      if (!tagihanSaatIni) throw new AppError("Tagihan tidak ditemukan")
      if (tagihanSaatIni.status === StatusTagihan.SUDAH_BAYAR) {
        throw new AppError("Tagihan sudah lunas")
      }
      if (tagihanSaatIni.status === StatusTagihan.DIBATALKAN) {
        throw new AppError("Tagihan sudah dibatalkan")
      }

      await tx.pembayaranSiswa.create({
        data: {
          tagihanId,
          nominalDibayar: new Prisma.Decimal(nominalDibayar),
          tanggalBayar: new Date(),
          metodeBayar,
          urlBukti: urlBukti || null,
          namaBukti: namaBukti || null,
          catatan: catatan || "Konfirmasi manual oleh admin keuangan",
          // Input manual oleh admin langsung berstatus DIKONFIRMASI
          statusPembayaran: StatusPembayaran.DIKONFIRMASI,
          dikonfirmasiOlehId: adminUser.id,
          waktuKonfirmasi: new Date(),
        },
      })

      // Hitung eksplisit total_terbayar & status tagihan setelah pembayaran
      // manual masuk (menggantikan trigger DB yang tidak pernah ada).
      const hasilSinkron = await sinkronkanStatusTagihan(tx, tagihanId, nominalTagihan)

      return {
        statusTagihanBaru: hasilSinkron.status,
        totalDibayarSetelahIni: hasilSinkron.totalTerbayar,
      }
      },
      { timeout: 10000, maxWait: 3000 }
    )

    const sisaTunggakan = Math.max(0, nominalTagihan - hasil.totalDibayarSetelahIni)

    // Kabarkan pembayaran manual (termasuk pelunasan) ke wali via WhatsApp.
    await kirimNotifikasiPembayaranSpp({
      tagihanId,
      nominalDibayar: Number(nominalDibayar),
      totalTerbayar: hasil.totalDibayarSetelahIni,
      sisaTunggakan,
      statusBaru: hasil.statusTagihanBaru,
      idempotencyKey: `bayar-spp-manual:${tagihanId}:${Date.now()}`,
    })

    revalidatePath("/dashboard/keuangan")
    return {
      success: true,
      message:
        hasil.statusTagihanBaru === StatusTagihan.SUDAH_BAYAR
          ? "Konfirmasi pembayaran berhasil. Tagihan dinyatakan lunas."
          : `Konfirmasi pembayaran sebagian berhasil. Sisa tunggakan: Rp ${sisaTunggakan.toLocaleString("id-ID")}`,
    }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal memproses konfirmasi") }
  }
}

// ========================================================
// 5. ADMIN KEUANGAN: TRANSAKSI KEUANGAN NON-SPP
// ========================================================

export async function createTransaksiKeuangan(
  payload: CreateTransaksiKeuanganValues
): Promise<ActionResponse> {
  try {
    const adminUser = await requireAdminKeuangan()

    const validated = createTransaksiKeuanganSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Data transaksi tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { kategoriId, nominal, deskripsi, tanggal, urlBukti, namaBukti } = validated.data

    const kategori = await prisma.kategoriTransaksi.findUnique({
      where: { id: kategoriId, aktif: true },
    })
    if (!kategori) return { success: false, message: "Kategori transaksi tidak aktif atau tidak ditemukan" }

    if (urlBukti) {
      const expectedPrefix = `nota/`
      if (!urlFileCheck(urlBukti, expectedPrefix)) {
        return { success: false, message: "Struktur lokasi berkas nota tidak valid" }
      }
    }

    const transaksi = await prisma.transaksiKeuangan.create({
      data: {
        kategoriId,
        tipe: kategori.tipe,
        nominal: new Prisma.Decimal(nominal),
        deskripsi,
        tanggal: new Date(tanggal),
        urlBukti: urlBukti || null,
        namaBukti: namaBukti || null,
        status: StatusTransaksi.AKTIF,
        dibuatOlehId: adminUser.id,
      },
    })

    revalidatePath("/dashboard/keuangan/transaksi")
    return {
      success: true,
      message: `Transaksi keuangan ${kategori.tipe.toLowerCase()} berhasil disimpan`,
      data: transaksi,
    }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal menyimpan transaksi keuangan") }
  }
}

// ========================================================
// 6. AUDIT TRAIL: SOFT-DELETE TRANSAKSI & TAGIHAN
// ========================================================

export async function batalkanTransaksiKeuangan(
  payload: CancelTransaksiValues
): Promise<ActionResponse> {
  try {
    const adminUser = await requireAdminKeuangan()

    const validated = cancelTransaksiSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Input pembatalan tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { transaksiId, alasanPembatalan } = validated.data

    const transaksi = await prisma.transaksiKeuangan.findUnique({
      where: { id: transaksiId, deleted_at: null },
    })
    if (!transaksi) return { success: false, message: "Transaksi tidak ditemukan" }
    if (transaksi.status === StatusTransaksi.DIBATALKAN) {
      return { success: false, message: "Transaksi ini sudah dibatalkan sebelumnya" }
    }

    await prisma.transaksiKeuangan.update({
      where: { id: transaksiId },
      data: {
        status: StatusTransaksi.DIBATALKAN,
        alasanPembatalan,
        dibatalkanOlehId: adminUser.id,
        waktuPembatalan: new Date(),
      },
    })

    revalidatePath("/dashboard/keuangan/transaksi")
    revalidatePath("/dashboard/keuangan")
    return { success: true, message: "Transaksi berhasil dibatalkan (soft-delete)" }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal membatalkan transaksi") }
  }
}

export async function batalkanTagihanSpp(
  payload: CancelTagihanValues
): Promise<ActionResponse> {
  try {
    const adminUser = await requireAdminKeuangan()

    const validated = cancelTagihanSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Input pembatalan tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { tagihanId, alasanPembatalan } = validated.data

    const tagihan = await prisma.tagihanSiswa.findUnique({
      where: { id: tagihanId, deleted_at: null },
    })
    if (!tagihan) return { success: false, message: "Tagihan tidak ditemukan" }
    if (tagihan.status === StatusTagihan.DIBATALKAN) {
      return { success: false, message: "Tagihan ini sudah dibatalkan" }
    }
    // Guard pembatalan: tagihan yang sudah menerima pembayaran DIKONFIRMASI
    // tidak boleh dicancel begitu saja — uangnya sudah menjadi milik sekolah.
    // Batalkan/lunasi pembayaran tersebut terlebih dahulu. (totalTerbayar
    // adalah cache jumlah nominal pembayaran DIKONFIRMASI pada tagihan.)
    if (tagihan.totalTerbayar && Number(tagihan.totalTerbayar) > 0) {
      return {
        success: false,
        message: `Tagihan ini sudah menerima pembayaran DIKONFIRMASI (Rp ${Number(
          tagihan.totalTerbayar
        ).toLocaleString("id-ID")}). Batalkan atau lunasi pembayaran tersebut terlebih dahulu sebelum membatalkan tagihan.`,
      }
    }
    // Jangan tinggalkan bukti transfer PENDING menggantung pada tagihan yang
    // dibatalkan — bisa saja dikonfirmasi belakangan dan menghidupkan kembali
    // tagihan yang sudah DIBATALKAN.
    const pembayaranPending = await prisma.pembayaranSiswa.count({
      where: { tagihanId, statusPembayaran: StatusPembayaran.PENDING },
    })
    if (pembayaranPending > 0) {
      return {
        success: false,
        message: "Masih ada bukti transfer yang menunggu verifikasi. Tolak bukti tersebut terlebih dahulu sebelum membatalkan tagihan.",
      }
    }

    const cancelled = await prisma.tagihanSiswa.updateMany({
      where: {
        id: tagihanId,
        status: { not: StatusTagihan.DIBATALKAN },
      },
      data: {
        status: StatusTagihan.DIBATALKAN,
        alasanPembatalan,
        dibatalkanOlehId: adminUser.id,
        waktuPembatalan: new Date(),
      },
    })

    if (cancelled.count === 0) {
      return { success: false, message: "Tagihan sudah dibatalkan atau tidak dapat dibatalkan" }
    }

    revalidatePath("/dashboard/keuangan")
    return { success: true, message: "Tagihan SPP berhasil dibatalkan" }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal membatalkan tagihan SPP") }
  }
}

// ========================================================
// 7. REPORTS: LAPORAN ARUS KAS & TUNGGAKAN
//    PENTEST FIX #1: Filter pemasukan SPP hanya dari PembayaranSpp DIKONFIRMASI
//    PENTEST FIX #1: getRekapTunggakanSpp sertakan MENUNGGU_VERIFIKASI sebagai kategori terpisah
// ========================================================

export async function getLaporanKeuangan(
  payload: QueryLaporanKeuanganValues
): Promise<ActionResponse> {
  try {
    await requireAdminKeuangan()

    const validated = queryLaporanKeuanganSchema.safeParse(payload)
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter filter tanggal tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { tanggalMulai, tanggalSelesai } = validated.data
    const start = new Date(tanggalMulai)
    const end = new Date(tanggalSelesai)

    // Batas pengaman periode: laporan hanya untuk rentang wajar (maks 366 hari)
    // agar tidak bisa dipakai menarik seluruh riwayat transaksi sekaligus.
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return { success: false, message: "Rentang tanggal tidak valid" }
    }
    const rentangHari = Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1
    if (rentangHari > 366) {
      return { success: false, message: "Rentang laporan maksimal 12 bulan." }
    }

    // Cache per periode 60 detik: refresh tab laporan tidak mengulang agregasi.
    const kunciPeriode = `${start.toISOString().slice(0, 10)}:${end.toISOString().slice(0, 10)}`
    return cachedJson<ActionResponse>(
      `dash:keuangan:laporan:${kunciPeriode}`,
      60,
      async () => {
        // PENTEST FIX #1: Hanya hitung pembayaran yang sudah DIKONFIRMASI admin sebagai pemasukan sah
        // Pembayaran PENDING (menunggu verifikasi) TIDAK masuk ke laporan keuangan
        const totalSpp = await prisma.pembayaranSiswa.aggregate({
          where: {
            tanggalBayar: { gte: start, lte: end },
            statusPembayaran: StatusPembayaran.DIKONFIRMASI,
            tagihan: { status: { not: StatusTagihan.DIBATALKAN }, deleted_at: null },
          },
          _sum: { nominalDibayar: true },
        })

        // Hitung pembayaran pending di periode yang sama (untuk info, BUKAN pemasukan)
        const totalSppPending = await prisma.pembayaranSiswa.aggregate({
          where: {
            tanggalBayar: { gte: start, lte: end },
            statusPembayaran: StatusPembayaran.PENDING,
            tagihan: { deleted_at: null },
          },
          _sum: { nominalDibayar: true },
        })

        // Ringkasan transaksi dihitung DB-side per tipe; rincian dibatasi
        // 200 baris terbaru agar tab laporan tidak menarik seluruh riwayat.
        const [ringkasanTransaksi, transaksiTerbaru] = await Promise.all([
          prisma.transaksiKeuangan.groupBy({
            by: ["tipe"],
            where: {
              tanggal: { gte: start, lte: end },
              status: StatusTransaksi.AKTIF,
              deleted_at: null,
            },
            _sum: { nominal: true },
          }),
          prisma.transaksiKeuangan.findMany({
            where: {
              tanggal: { gte: start, lte: end },
              status: StatusTransaksi.AKTIF,
              deleted_at: null,
            },
            include: { kategori: { select: { nama: true } } },
            orderBy: { tanggal: "desc" },
            take: 200,
          }),
        ])

        let totalPemasukanLain = 0
        let totalPengeluaran = 0
        for (const r of ringkasanTransaksi) {
          const nominal = Number(r._sum.nominal || 0)
          if (r.tipe === TipeTransaksi.PEMASUKAN) totalPemasukanLain += nominal
          else totalPengeluaran += nominal
        }

        const rincianTransaksi = transaksiTerbaru.map((t) => {
          const nominal = Number(t.nominal)
          return {
            id: t.id,
            kategori: t.kategori.nama,
            tipe: t.tipe,
            nominal,
            deskripsi: t.deskripsi,
            tanggal: t.tanggal,
          }
        })

        const nominalSppDikonfirmasi = Number(totalSpp._sum.nominalDibayar || 0)
        const nominalSppPending = Number(totalSppPending._sum.nominalDibayar || 0)
        const totalPemasukan = nominalSppDikonfirmasi + totalPemasukanLain
        const saldoBersih = totalPemasukan - totalPengeluaran

        return {
          success: true,
          message: "Laporan arus kas berhasil dihitung",
          data: {
            periode: { mulai: start, selesai: end },
            ringkasan: {
              pemasukanSpp: nominalSppDikonfirmasi,
              // Info: nominal SPP yang belum diverifikasi (tidak masuk ke saldo)
              sppMenungguVerifikasi: nominalSppPending,
              pemasukanLain: totalPemasukanLain,
              totalPemasukan,
              totalPengeluaran,
              saldoBersih,
            },
            transaksi: rincianTransaksi,
          },
        }
      }
    )
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal menyusun laporan keuangan") }
  }
}

export async function getRingkasanGrafikKeuangan(
  bulanList: Array<{ bulan: number; tahun: number }>
): Promise<
  ActionResponse<
    Array<{
      bulan: number
      tahun: number
      pemasukan: number
      pengeluaran: number
      tunggakan: number
    }>
  >
> {
  try {
    await requireAdminKeuangan()

    // Validasi ringan: maksimal 12 bulan agar tidak bisa dipakai membombardir DB.
    if (!Array.isArray(bulanList) || bulanList.length === 0 || bulanList.length > 12) {
      return { success: false, message: "Daftar bulan tidak valid (1-12 bulan)." }
    }
    const rentang: Array<{ bulan: number; tahun: number }> = []
    for (const b of bulanList) {
      if (
        !b ||
        !Number.isInteger(b.bulan) ||
        !Number.isInteger(b.tahun) ||
        b.bulan < 1 ||
        b.bulan > 12 ||
        b.tahun < 2020 ||
        b.tahun > 2100
      ) {
        return { success: false, message: "Daftar bulan tidak valid." }
      }
      rentang.push({ bulan: b.bulan, tahun: b.tahun })
    }

    // Cache per kombinasi bulan agar buka ulang dashboard tidak mengulang agregasi.
    const keyBulan = rentang.map((b) => `${b.tahun}-${b.bulan}`).join(",")
    const hasil = await cachedJson(
      `dash:keuangan:grafik:${keyBulan}`,
      120,
      async () => {
        // Satu Promise.all untuk semua bulan: 3 agregat ringan per bulan
        // (1x aggregate pembayaran + 1x groupBy transaksi + 1x groupBy tagihan).
        // Tidak ada findMany detail, tidak ada include relasi, tidak ada orderBy nama.
        const perBulan = await Promise.all(
          rentang.map(async (b) => {
            const mulai = new Date(b.tahun, b.bulan - 1, 1)
            const selesai = new Date(b.tahun, b.bulan, 0, 23, 59, 59, 999)

            const [sppMasuk, transaksi, tunggakan] = await Promise.all([
              prisma.pembayaranSiswa.aggregate({
                where: {
                  tanggalBayar: { gte: mulai, lte: selesai },
                  statusPembayaran: StatusPembayaran.DIKONFIRMASI,
                  tagihan: { status: { not: StatusTagihan.DIBATALKAN }, deleted_at: null },
                },
                _sum: { nominalDibayar: true },
              }),
              prisma.transaksiKeuangan.groupBy({
                by: ["tipe"],
                where: {
                  tanggal: { gte: mulai, lte: selesai },
                  status: StatusTransaksi.AKTIF,
                  deleted_at: null,
                },
                _sum: { nominal: true },
              }),
              prisma.tagihanSiswa.groupBy({
                by: ["status"],
                where: {
                  jenisTagihan: JenisTagihan.SPP,
                  bulan: b.bulan,
                  tahun: b.tahun,
                  status: {
                    in: [
                      StatusTagihan.BELUM_BAYAR,
                      StatusTagihan.TERLAMBAT,
                      StatusTagihan.DIBAYAR_SEBAGIAN,
                    ],
                  },
                  deleted_at: null,
                },
                _sum: { nominal: true },
              }),
            ])

            let pemasukanLain = 0
            let pengeluaran = 0
            for (const r of transaksi) {
              const nominal = Number(r._sum.nominal || 0)
              if (r.tipe === TipeTransaksi.PEMASUKAN) pemasukanLain += nominal
              else pengeluaran += nominal
            }

            // totalTerbayar tidak diagregasi di groupBy agar tetap ringan;
            // untuk grafik tren, nominal tagihan menunggak sudah cukup akurat.
            // Detail sisa cicilan tetap akurat di halaman Keuangan (tab Rekap).
            let tunggakanNominal = 0
            for (const r of tunggakan) {
              tunggakanNominal += Number(r._sum.nominal || 0)
            }

            return {
              bulan: b.bulan,
              tahun: b.tahun,
              pemasukan: Number(sppMasuk._sum.nominalDibayar || 0) + pemasukanLain,
              pengeluaran,
              tunggakan: tunggakanNominal,
            }
          })
        )
        return perBulan
      }
    )

    return { success: true, message: "Ringkasan grafik keuangan berhasil dimuat", data: hasil }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal memuat grafik keuangan") }
  }
}

export async function getRekapTunggakanSpp(
  kelasId?: string,
  bulan?: number,
  tahun?: number
): Promise<ActionResponse> {
  try {
    await requireAdminKeuangan()

    // PENTEST FIX #1: Pisahkan tunggakan murni dan yang menunggu verifikasi.
    // Rekap ini khusus SPP — filter jenisTagihan di-apply agar tagihan jenis
    // lain (UANG_GEDUNG, SERAGAM, BUKU, KEGIATAN, LAINNYA) yang membawa
    // bulan/tahun tidak ikut terhitung sebagai tunggakan SPP.
    const baseFilter: Record<string, unknown> = {
      jenisTagihan: "SPP",
      deleted_at: null,
    }
    if (bulan) baseFilter.bulan = bulan
    if (tahun) baseFilter.tahun = tahun
    if (kelasId) {
      baseFilter.siswa = { kelasId }
    }

    const includeConfig = {
      siswa: {
        select: {
          id: true,
          nisn: true,
          jenisKelamin: true,
          user: { select: { nama: true } },
          kelas: { select: { nama: true } },
        },
      },
    }

    const orderByConfig = [
      { tahun: "asc" as const },
      { bulan: "asc" as const },
      { siswa: { user: { nama: "asc" as const } } },
    ]

    // Batas pengaman: daftar tunggakan per kategori dibatasi 500 baris terbaru
    // agar tab laporan tidak menarik seluruh riwayat bila filter longgar.
    // Ringkasan angka tetap akurat via count DB-side di bawah.
    const BATAS_TUNGGAKAN = 500

    const [tunggakanMurni, dibayarSebagian, menungguVerifikasi, jumlahMurni, jumlahSebagian, jumlahVerifikasi] =
      await Promise.all([
        prisma.tagihanSiswa.findMany({
          where: {
            ...baseFilter,
            status: { in: [StatusTagihan.BELUM_BAYAR, StatusTagihan.TERLAMBAT] },
          },
          include: includeConfig,
          orderBy: orderByConfig,
          take: BATAS_TUNGGAKAN,
        }),
        prisma.tagihanSiswa.findMany({
          where: {
            ...baseFilter,
            status: StatusTagihan.DIBAYAR_SEBAGIAN,
          },
          include: includeConfig,
          orderBy: orderByConfig,
          take: BATAS_TUNGGAKAN,
        }),
        prisma.tagihanSiswa.findMany({
          where: {
            ...baseFilter,
            status: StatusTagihan.MENUNGGU_VERIFIKASI,
          },
          include: includeConfig,
          orderBy: orderByConfig,
          take: BATAS_TUNGGAKAN,
        }),
        prisma.tagihanSiswa.count({
          where: {
            ...baseFilter,
            status: { in: [StatusTagihan.BELUM_BAYAR, StatusTagihan.TERLAMBAT] },
          },
        }),
        prisma.tagihanSiswa.count({
          where: { ...baseFilter, status: StatusTagihan.DIBAYAR_SEBAGIAN },
        }),
        prisma.tagihanSiswa.count({
          where: { ...baseFilter, status: StatusTagihan.MENUNGGU_VERIFIKASI },
        }),
      ])

    const formatTagihan = (list: typeof tunggakanMurni) =>
      list.map((t) => ({
        tagihanId: t.id,
        siswaId: t.siswa.id,
        namaSiswa: t.siswa.user.nama,
        jenisKelamin: t.siswa.jenisKelamin,
        kelas: t.siswa.kelas?.nama || "Tanpa Kelas",
        periode: `${t.bulan}/${t.tahun}`,
        nominal: Number(t.nominal),
        totalTerbayar: Number(t.totalTerbayar || 0),
        sisaTunggakan: Number(t.nominal) - Number(t.totalTerbayar || 0),
        jatuhTempo: t.jatuhTempo,
        status: t.status,
      }))

    const totalNominalTunggakanMurni = tunggakanMurni.reduce((acc, t) => acc + Number(t.nominal), 0)
    const totalNominalDibayarSebagian = dibayarSebagian.reduce(
      (acc, t) => acc + (Number(t.nominal) - Number(t.totalTerbayar || 0)),
      0
    )

    return {
      success: true,
      message: "Data tunggakan SPP berhasil dikompilasi",
      data: {
        ringkasan: {
          totalTunggakanMurni: jumlahMurni,
          totalNominalTunggakanMurni,
          totalDibayarSebagian: jumlahSebagian,
          totalSisaDibayarSebagian: totalNominalDibayarSebagian,
          totalMenungguVerifikasi: jumlahVerifikasi,
        },
        tunggakanMurni: formatTagihan(tunggakanMurni),
        dibayarSebagian: formatTagihan(dibayarSebagian),
        menungguVerifikasi: formatTagihan(menungguVerifikasi),
      },
    }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal menyusun rekap tunggakan") }
  }
}

// ========================================================
// 7B. ADMIN KEUANGAN: DAFTAR PEMBAYARAN PENDING VERIFIKASI
//     Mengembalikan list pembayaran SPP yang berstatus PENDING
//     untuk ditampilkan di tab Verifikasi Pembayaran Masuk.
// ========================================================

export async function getDaftarPembayaranPendingVerifikasi(options?: {
  page?: number
  pageSize?: number
}): Promise<
  ActionResponse<
    Paginated<{
      id: string
      tagihanId: string
      santriNama: string
      jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
      kelas: string
      jenjang: string
      bulanTagihan: string
      nominalTagihan: number
      nominalDibayar: number
      metodeBayar: string
      namaBukti: string | null
      urlBukti: string | null
      signedUrlBukti: string | null
      catatan: string | null
      waktuUpload: Date
    }>
  >
> {
  try {
    await requireAdminKeuangan()

    const pagination = normalizePagination(options)
    const where = { statusPembayaran: StatusPembayaran.PENDING }

    const [pendingPembayaran, total] = await Promise.all([
      prisma.pembayaranSiswa.findMany({
        where,
        include: {
          tagihan: {
            include: {
              siswa: {
                include: {
                  user: { select: { nama: true } },
                  kelas: {
                    include: { jenjang: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.pembayaranSiswa.count({ where }),
    ])

    const buktiPaths = pendingPembayaran
      .map((p) => p.urlBukti)
      .filter((u): u is string => !!u && u.startsWith("spp/"))

    const signedUrlMap = buktiPaths.length > 0
      ? await getSignedUrls("bukti-spp", buktiPaths)
      : new Map<string, string | null>()

    const items = pendingPembayaran.map((p) => ({
      id: p.id,
      tagihanId: p.tagihanId,
      santriNama: p.tagihan.siswa.user.nama,
      jenisKelamin: p.tagihan.siswa.jenisKelamin,
      kelas: p.tagihan.siswa.kelas?.nama || "Tanpa Kelas",
      jenjang: p.tagihan.siswa.kelas?.jenjang?.nama || "-",
      bulanTagihan: p.tagihan.bulan && p.tagihan.tahun
        ? `${BULAN_NAMES[p.tagihan.bulan]} ${p.tagihan.tahun}`
        : p.tagihan.namaTagihan,
      nominalTagihan: Number(p.tagihan.nominal),
      nominalDibayar: Number(p.nominalDibayar),
      metodeBayar: p.metodeBayar,
      namaBukti: p.namaBukti,
      urlBukti: p.urlBukti,
      signedUrlBukti: p.urlBukti && p.urlBukti.startsWith("spp/")
        ? (signedUrlMap.get(p.urlBukti) ?? null)
        : p.urlBukti,
      catatan: p.catatan,
      waktuUpload: p.createdAt,
    }))

    return {
      success: true,
      message: `Ditemukan ${total} pembayaran menunggu verifikasi`,
      data: paginatedResult(items, total, pagination),
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal mengambil daftar pembayaran pending"),
    }
  }
}

// ========================================================
// 7C. ADMIN KEUANGAN: REKAP SPP PER KELAS
//     Mengelompokkan data tagihan SPP berdasarkan kelas,
//     efisien dengan 2 query (siswa + tagihan) lalu diolah di JS.
// ========================================================

export async function getRekapSppPerKelas(
  filter?: RekapSppFilterValues
): Promise<ActionResponse<{
  periodeDipakai: string
  items: {
    kelasId: string
    namaKelas: string
    namaJenjang: string
    jumlahSiswa: number
    totalTagihan: number
    totalLunas: number
    totalNunggak: number
    persentaseKepatuhan: number
  }[]
}>> {
  try {
    await requireAdminKeuangan()

    const validated = filter ? rekapSppFilterSchema.safeParse(filter) : { success: true as const, data: {} }
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter filter tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { bulan, tahun } = validated.data

    // Ambil semua siswa aktif beserta kelas dan jenjang (1 query)
    const siswaList = await prisma.siswa.findMany({
      where: {
        user: { aktif: true },
        deleted_at: null,
      },
      include: {
        kelas: {
          include: { jenjang: true },
        },
      },
    })

    // Kelompokkan siswa per kelas
    const siswaPerKelas = new Map<string, typeof siswaList>()
    for (const siswa of siswaList) {
      const kelasId = siswa.kelasId || "no-class"
      if (!siswaPerKelas.has(kelasId)) {
        siswaPerKelas.set(kelasId, [])
      }
      siswaPerKelas.get(kelasId)!.push(siswa)
    }

    // Ambil semua tagihan SPP yang relevan (1 query)
    const tagihanFilter: Record<string, unknown> = {
      jenisTagihan: "SPP",
      deleted_at: null,
    }
    if (bulan) tagihanFilter.bulan = bulan
    if (tahun) tagihanFilter.tahun = tahun

    const allTagihan = await prisma.tagihanSiswa.findMany({
      where: tagihanFilter,
      select: {
        siswaId: true,
        nominal: true,
        status: true,
      },
    })

    // Hitung jumlah siswa per status per kelas
    const lunasPerKelas = new Map<string, number>()
    const belumLunasPerKelas = new Map<string, number>()
    for (const t of allTagihan) {
      if (t.status === StatusTagihan.SUDAH_BAYAR) {
        lunasPerKelas.set(t.siswaId, (lunasPerKelas.get(t.siswaId) || 0) + Number(t.nominal))
      } else if (
        t.status === StatusTagihan.BELUM_BAYAR ||
        t.status === StatusTagihan.TERLAMBAT ||
        t.status === StatusTagihan.DIBAYAR_SEBAGIAN
      ) {
        belumLunasPerKelas.set(t.siswaId, (belumLunasPerKelas.get(t.siswaId) || 0) + Number(t.nominal))
      }
    }

    // Bangun rekap per kelas
    const rekapList: {
      kelasId: string
      namaKelas: string
      namaJenjang: string
      jumlahSiswa: number
      totalTagihan: number
      totalLunas: number
      totalNunggak: number
      persentaseKepatuhan: number
    }[] = []

    for (const [kelasId, siswaDiKelas] of siswaPerKelas) {
      if (kelasId === "no-class") continue

      const namaKelas = siswaDiKelas[0]?.kelas?.nama || "-"
      const namaJenjang = siswaDiKelas[0]?.kelas?.jenjang?.nama || "-"
      const jumlahSiswa = siswaDiKelas.length

      let totalTagihan = 0
      let totalLunas = 0
      let totalNunggak = 0

      for (const siswa of siswaDiKelas) {
        totalLunas += lunasPerKelas.get(siswa.id) || 0
        totalNunggak += belumLunasPerKelas.get(siswa.id) || 0
      }

      totalTagihan = totalLunas + totalNunggak

      rekapList.push({
        kelasId,
        namaKelas,
        namaJenjang,
        jumlahSiswa,
        totalTagihan,
        totalLunas,
        totalNunggak,
        persentaseKepatuhan: totalTagihan > 0 ? Math.round((totalLunas / totalTagihan) * 100) : 0,
      })
    }

    // Sort by jenjang then kelas name
    rekapList.sort((a, b) => a.namaKelas.localeCompare(b.namaKelas, "id-ID"))

    const bulanLabel = bulan && tahun ? `${BULAN_NAMES[bulan]} ${tahun}` : "Semua Periode"

    return {
      success: true,
      message: "Rekap SPP per kelas berhasil dihitung",
      data: {
        periodeDipakai: bulanLabel,
        items: rekapList,
      },
    }
  } catch (error: unknown) {
    console.error("Error getRekapSppPerKelas:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menghitung rekap SPP per kelas. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 7D. ADMIN KEUANGAN: REKAP SPP PER JENJANG
//     Reuses query yang sama dengan getRekapSppPerKelas,
//     lalu di-agregasi lebih tinggi ke level Jenjang.
// ========================================================

export async function getRekapSppPerJenjang(
  filter?: RekapSppFilterValues
): Promise<ActionResponse<{
  periodeDipakai: string
  items: {
    jenjangId: string
    namaJenjang: string
    jumlahKelas: number
    jumlahSiswa: number
    totalTagihan: number
    totalLunas: number
    totalNunggak: number
    persentaseKepatuhan: number
  }[]
}>> {
  try {
    await requireAdminKeuangan()

    const validated = filter ? rekapSppFilterSchema.safeParse(filter) : { success: true as const, data: {} }
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter filter tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const { bulan, tahun } = validated.data

    // Ambil semua siswa aktif beserta kelas dan jenjang (1 query)
    const siswaList = await prisma.siswa.findMany({
      where: {
        user: { aktif: true },
        deleted_at: null,
      },
      include: {
        kelas: {
          include: { jenjang: true },
        },
      },
    })

    // Kelompokkan siswa per jenjang
    const siswaPerJenjang = new Map<string, typeof siswaList>()
    for (const siswa of siswaList) {
      const jenjangId = siswa.kelas?.jenjangId || "no-jenjang"
      if (!siswaPerJenjang.has(jenjangId)) {
        siswaPerJenjang.set(jenjangId, [])
      }
      siswaPerJenjang.get(jenjangId)!.push(siswa)
    }

    // Ambil semua tagihan SPP (1 query)
    const tagihanFilter: Record<string, unknown> = {
      jenisTagihan: "SPP",
      deleted_at: null,
    }
    if (bulan) tagihanFilter.bulan = bulan
    if (tahun) tagihanFilter.tahun = tahun

    const allTagihan = await prisma.tagihanSiswa.findMany({
      where: tagihanFilter,
      select: {
        siswaId: true,
        nominal: true,
        status: true,
      },
    })

    // Map siswaId -> { jenjangId } untuk lookup cepat
    const siswaToJenjang = new Map<string, string>()
    for (const siswa of siswaList) {
      siswaToJenjang.set(siswa.id, siswa.kelas?.jenjangId || "no-jenjang")
    }

    // Agregasi tagihan per jenjang
    const lunasPerJenjang = new Map<string, number>()
    const belumLunasPerJenjang = new Map<string, number>()
    for (const t of allTagihan) {
      const jenjangId = siswaToJenjang.get(t.siswaId) || "no-jenjang"
      if (t.status === StatusTagihan.SUDAH_BAYAR) {
        lunasPerJenjang.set(jenjangId, (lunasPerJenjang.get(jenjangId) || 0) + Number(t.nominal))
      } else if (
        t.status === StatusTagihan.BELUM_BAYAR ||
        t.status === StatusTagihan.TERLAMBAT ||
        t.status === StatusTagihan.DIBAYAR_SEBAGIAN
      ) {
        belumLunasPerJenjang.set(jenjangId, (belumLunasPerJenjang.get(jenjangId) || 0) + Number(t.nominal))
      }
    }

    // Bangun rekap per jenjang
    const rekapList: {
      jenjangId: string
      namaJenjang: string
      jumlahKelas: number
      jumlahSiswa: number
      totalTagihan: number
      totalLunas: number
      totalNunggak: number
      persentaseKepatuhan: number
    }[] = []

    for (const [jenjangId, siswaDiJenjang] of siswaPerJenjang) {
      if (jenjangId === "no-jenjang") continue

      const namaJenjang = siswaDiJenjang[0]?.kelas?.jenjang?.nama || "-"
      const jumlahKelas = new Set(siswaDiJenjang.map((s) => s.kelasId).filter(Boolean)).size
      const jumlahSiswa = siswaDiJenjang.length

      const totalLunas = lunasPerJenjang.get(jenjangId) || 0
      const totalNunggak = belumLunasPerJenjang.get(jenjangId) || 0
      const totalTagihan = totalLunas + totalNunggak

      rekapList.push({
        jenjangId,
        namaJenjang,
        jumlahKelas,
        jumlahSiswa,
        totalTagihan,
        totalLunas,
        totalNunggak,
        persentaseKepatuhan: totalTagihan > 0 ? Math.round((totalLunas / totalTagihan) * 100) : 0,
      })
    }

    rekapList.sort((a, b) => a.namaJenjang.localeCompare(b.namaJenjang, "id-ID"))

    const bulanLabel = bulan && tahun ? `${BULAN_NAMES[bulan]} ${tahun}` : "Semua Periode"

    return {
      success: true,
      message: "Rekap SPP per jenjang berhasil dihitung",
      data: {
        periodeDipakai: bulanLabel,
        items: rekapList,
      },
    }
  } catch (error: unknown) {
    console.error("Error getRekapSppPerJenjang:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal menghitung rekap SPP per jenjang. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 8. ORANG TUA / SISWA: READ-ONLY STATUS SPP & BUKTI SIGNED URL
//    PENTEST FIX #1: Expose status MENUNGGU_VERIFIKASI & DIBAYAR_SEBAGIAN dengan jelas
// ========================================================

/**
 * Rekening tujuan pembayaran yang sedang berlaku (dari konfigurasi DB).
 * Dipakai halaman Tagihan SPP agar nomor rekening dinamis — sebelumnya
 * di-hardcode di client sehingga perubahan rekening admin tidak terlihat.
 */
export async function getRekeningPembayaran(): Promise<
  ActionResponse<{
    bankNama: string
    bankNoRekening: string
    bankAtasNama: string
    kontakWa: string
    namaKontakWa: string
  }>
> {
  try {
    await requireAuth()
    const rekening = await getPengaturanPPDB()
    return {
      success: true,
      message: "Rekening pembayaran berhasil dimuat",
      data: rekening,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rekening pembayaran"),
    }
  }
}

// ========================================================
// 7E. ADMIN KEUANGAN: DAFTAR TAGIHAN SPP PER SISWA (UNTUK KASIR)
//     Menampilkan nama siswa + ID tagihan SPP per bulan agar kasir mudah
//     menyalin ID untuk form pembayaran manual. Dikelompokkan di client
//     per jenjang dan kelas. Hanya periode berjalan yang bisa dipilih
//     default; filter jenjang/kelas opsional untuk mempersempit daftar.
// ========================================================

export type TagihanSiswaKasirItem = {
  tagihanId: string
  siswaId: string
  namaSiswa: string
  nisn: string | null
  kelasId: string | null
  namaKelas: string
  jenjangId: string | null
  namaJenjang: string
  bulan: number | null
  tahun: number | null
  namaTagihan: string
  nominal: number
  totalTerbayar: number
  sisaTunggakan: number
  status: string
  jatuhTempo: Date
}

export async function getDaftarTagihanSppPerSiswa(filter?: {
  bulan?: number
  tahun?: number
  jenjangId?: string
  kelasId?: string
}): Promise<
  ActionResponse<{
    periodeDipakai: string
    items: TagihanSiswaKasirItem[]
    terpotong: boolean
  }>
> {
  try {
    await requireAdminKeuangan()

    const validated = filter
      ? rekapSppFilterSchema
          .extend({
            jenjangId: rekapSppFilterSchema.shape.periodeAjaranId.optional(),
            kelasId: rekapSppFilterSchema.shape.periodeAjaranId.optional(),
          })
          .safeParse(filter)
      : { success: true as const, data: {} }
    if (!validated.success) {
      return {
        success: false,
        message: "Parameter filter tidak valid",
        errors: validated.error.flatten().fieldErrors,
      }
    }

    const data = validated.data as {
      bulan?: number
      tahun?: number
      jenjangId?: string
      kelasId?: string
    }
    const now = new Date()
    const bulan = data.bulan ?? now.getMonth() + 1
    const tahun = data.tahun ?? now.getFullYear()
    const jenjangId = data.jenjangId
    const kelasId = data.kelasId

    // Cache per kombinasi filter 60 detik: daftar yang sama untuk semua kasir.
    const kunciFilter = `${tahun}-${bulan}:${jenjangId ?? "-"}:${kelasId ?? "-"}`
    return cachedJson<
      ActionResponse<{
        periodeDipakai: string
        items: TagihanSiswaKasirItem[]
        terpotong: boolean
      }>
    >(`dash:keuangan:tagihan-siswa:${kunciFilter}`, 60, async () => {
      // Batas pengaman 1000 baris terbaru agar UI kasir tetap ringan.
      const BATAS_BARIS = 1000
      const whereTagihan: Record<string, unknown> = {
        jenisTagihan: "SPP",
        bulan,
        tahun,
        deleted_at: null,
      }
      if (kelasId) {
        whereTagihan.siswa = { kelasId }
      } else if (jenjangId) {
        whereTagihan.siswa = { kelas: { jenjangId } }
      }

      const [tagihanList, total] = await Promise.all([
        prisma.tagihanSiswa.findMany({
          where: whereTagihan,
          select: {
            id: true,
            siswaId: true,
            bulan: true,
            tahun: true,
            namaTagihan: true,
            nominal: true,
            totalTerbayar: true,
            status: true,
            jatuhTempo: true,
            siswa: {
              select: {
                nisn: true,
                user: { select: { nama: true } },
                kelas: {
                  select: {
                    id: true,
                    nama: true,
                    jenjang: { select: { id: true, nama: true } },
                  },
                },
              },
            },
          },
          orderBy: [
            { siswa: { kelas: { jenjang: { nama: "asc" } } } },
            { siswa: { kelas: { nama: "asc" } } },
            { siswa: { user: { nama: "asc" } } },
          ],
          take: BATAS_BARIS,
        }),
        prisma.tagihanSiswa.count({ where: whereTagihan }),
      ])

      const items: TagihanSiswaKasirItem[] = tagihanList.map((t) => {
        const nominal = Number(t.nominal)
        const terbayar = Number(t.totalTerbayar || 0)
        return {
          tagihanId: t.id,
          siswaId: t.siswaId,
          namaSiswa: t.siswa.user.nama,
          nisn: t.siswa.nisn,
          kelasId: t.siswa.kelas?.id ?? null,
          namaKelas: t.siswa.kelas?.nama || "Tanpa Kelas",
          jenjangId: t.siswa.kelas?.jenjang?.id ?? null,
          namaJenjang: t.siswa.kelas?.jenjang?.nama || "-",
          bulan: t.bulan,
          tahun: t.tahun,
          namaTagihan: t.namaTagihan,
          nominal,
          totalTerbayar: terbayar,
          sisaTunggakan: Math.max(0, nominal - terbayar),
          status: t.status,
          jatuhTempo: t.jatuhTempo,
        }
      })

      return {
        success: true,
        message: "Daftar tagihan SPP per siswa berhasil dimuat",
        data: {
          periodeDipakai: `${BULAN_NAMES[bulan]} ${tahun}`,
          items,
          terpotong: total > items.length,
        },
      }
    })
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar tagihan SPP per siswa"),
    }
  }
}

export async function getTagihanSppSiswa(
  siswaId: string,
  options?: { page?: number; pageSize?: number }
): Promise<ActionResponse> {
  try {
    const sessionUser = await requireAuth()

    // Otorisasi read-only
    // KEPUTUSAN PRODUK: Siswa TIDAK BOLEH melihat data akuntansi/tagihan SPP
    if (sessionUser.role === Role.SISWA) {
      return { success: false, message: "Akses ditolak: Siswa tidak memiliki akses ke data tagihan SPP" }
    } else if (sessionUser.role === Role.ORANG_TUA) {
      const ortu = await prisma.orangTua.findUnique({ where: { userId: sessionUser.id, deleted_at: null } })
      if (!ortu) return { success: false, message: "Profil orang tua tidak ditemukan" }
      const hasAkses = await verifyOrangTuaAksesSiswa(ortu.id, siswaId)
      if (!hasAkses) {
        return { success: false, message: "Akses ditolak: Siswa ini bukan anak kandung Anda" }
      }
    } else if (sessionUser.role === Role.GURU) {
      // GURU hanya boleh melihat data SPP jika dia adalah wali kelas siswa tersebut
      const siswaCheck = await prisma.siswa.findUnique({ where: { id: siswaId, deleted_at: null } })
      if (!siswaCheck || !siswaCheck.kelasId) {
        return { success: false, message: "Data siswa tidak valid" }
      }
      try {
        const { roleInKelas } = await verifyGuruAksesKelas(siswaCheck.kelasId)
        if (roleInKelas !== "WALI_KELAS") {
          return { success: false, message: "Akses ditolak: Anda bukan wali kelas siswa ini" }
        }
      } catch {
        return { success: false, message: "Akses ditolak: Anda bukan wali kelas siswa ini" }
      }
    } else if (
      sessionUser.role !== Role.ADMIN_KEUANGAN &&
      sessionUser.role !== Role.SUPER_ADMIN
    ) {
      return { success: false, message: "Hak akses tidak valid" }
    }

    const pagination = normalizePagination(options, { defaultPageSize: 12 })
    const whereTagihan = { siswaId, deleted_at: null }

    const [tagihanList, totalTagihan] = await Promise.all([
      prisma.tagihanSiswa.findMany({
        where: whereTagihan,
        include: {
          pembayaran: {
            orderBy: { createdAt: "desc" },
            include: { dikonfirmasiOleh: { select: { nama: true } } },
          },
        },
        orderBy: [{ tahun: "desc" }, { bulan: "desc" }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.tagihanSiswa.count({ where: whereTagihan }),
    ])

    // Batch: kumpulkan semua urlBukti dari pembayaran terakhir di seluruh tagihan,
    // lalu generate signed URL sekaligus dalam SATU panggilan API
    const urlBuktiList: string[] = []
    const pembayaranTerakhirByTagihan = new Map<string, (typeof tagihanList)[number]["pembayaran"][number] | null>()
    for (const t of tagihanList) {
      const pembayaranTerakhir = t.pembayaran[0] || null
      pembayaranTerakhirByTagihan.set(t.id, pembayaranTerakhir)
      if (pembayaranTerakhir?.urlBukti) {
        urlBuktiList.push(pembayaranTerakhir.urlBukti)
      }
    }

    const signedBuktiUrlMap = await getSignedUrls("bukti-spp", urlBuktiList)

    const formatted = tagihanList.map((t) => {
      const pembayaranTerakhir = pembayaranTerakhirByTagihan.get(t.id) || null
      // Pembayaran yang sudah dikonfirmasi untuk riwayat lengkap
      const pembayaranDikonfirmasi = t.pembayaran.filter(
        (p) => p.statusPembayaran === StatusPembayaran.DIKONFIRMASI
      )

      let signedBuktiUrl: string | null = null
      if (pembayaranTerakhir?.urlBukti) {
        signedBuktiUrl = signedBuktiUrlMap.get(pembayaranTerakhir.urlBukti) ?? null
      }

      const nominalTagihan = Number(t.nominal)
      const totalTerbayar = Number(t.totalTerbayar || 0)
      const sisaTunggakan = Math.max(0, nominalTagihan - totalTerbayar)

      // PENTEST FIX #1: Label yang jelas untuk setiap status
      const labelStatus: Record<string, string> = {
        BELUM_BAYAR: "Belum Dibayar",
        TERLAMBAT: "Terlambat — Harap segera bayar",
        MENUNGGU_VERIFIKASI: "Bukti dikirim — Menunggu konfirmasi admin keuangan",
        DIBAYAR_SEBAGIAN: `Dibayar Sebagian — Sisa Rp ${sisaTunggakan.toLocaleString("id-ID")}`,
        SUDAH_BAYAR: "Lunas",
        DIBATALKAN: "Dibatalkan",
      }

      return {
        id: t.id,
        bulan: t.bulan,
        tahun: t.tahun,
        nominal: nominalTagihan,
        status: t.status,
        labelStatus: labelStatus[t.status] || t.status,
        jatuhTempo: t.jatuhTempo,
        totalTerbayar,
        sisaTunggakan,
        // Info pembayaran terkini (PENDING atau DIKONFIRMASI)
        pembayaranTerkini: pembayaranTerakhir
          ? {
              id: pembayaranTerakhir.id,
              nominalDibayar: Number(pembayaranTerakhir.nominalDibayar),
              tanggalBayar: pembayaranTerakhir.tanggalBayar,
              metodeBayar: pembayaranTerakhir.metodeBayar,
              statusPembayaran: pembayaranTerakhir.statusPembayaran,
              alasanPenolakan: pembayaranTerakhir.alasanPenolakan,
              catatan: pembayaranTerakhir.catatan,
              konfirmator: pembayaranTerakhir.dikonfirmasiOleh?.nama || null,
              buktiUrl: signedBuktiUrl,
            }
          : null,
        // Riwayat pembayaran yang sudah dikonfirmasi
        riwayatPembayaran: pembayaranDikonfirmasi.map((p) => ({
          nominalDibayar: Number(p.nominalDibayar),
          tanggalBayar: p.tanggalBayar,
          metodeBayar: p.metodeBayar,
          konfirmator: p.dikonfirmasiOleh?.nama || null,
        })),
      }
    })

    return {
      success: true,
      message: "Data tagihan & riwayat SPP sukses dimuat",
      data: paginatedResult(formatted, totalTagihan, pagination),
    }
  } catch (error: unknown) {
    return { success: false, message: toUserFriendlyError(error, "Gagal memuat rincian tagihan") }
  }
}

// ========================================================
// 9. ADMIN KEUANGAN: KATEGORI & RIWAYAT TRANSAKSI (KASIR)
// ========================================================

/**
 * Daftar kategori transaksi aktif untuk dropdown form kasir.
 * Hanya ADMIN_KEUANGAN / SUPER_ADMIN.
 */
export async function getKategoriTransaksiList(): Promise<
  ActionResponse<
    Array<{ id: string; nama: string; tipe: TipeTransaksi }>
  >
> {
  try {
    await requireAdminKeuangan()

    const kategori = await prisma.kategoriTransaksi.findMany({
      where: { aktif: true },
      select: { id: true, nama: true, tipe: true },
      orderBy: { nama: "asc" },
    })

    return {
      success: true,
      message: "Daftar kategori transaksi berhasil dimuat",
      data: kategori,
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat daftar kategori"),
    }
  }
}

/**
 * Riwayat transaksi keuangan terbaru (aktif + dibatalkan) untuk tab Kasir.
 * Hanya ADMIN_KEUANGAN / SUPER_ADMIN.
 */
export async function getDaftarTransaksiKeuangan(options?: {
  page?: number
  pageSize?: number
}): Promise<
  ActionResponse<
    Paginated<{
      id: string
      tipe: TipeTransaksi
      kategori: string
      deskripsi: string
      nominal: number
      tanggal: Date
      status: StatusTransaksi
      alasanPembatalan: string | null
      dibuatOleh: string
    }>
  >
> {
  try {
    await requireAdminKeuangan()

    const pagination = normalizePagination(options, { defaultPageSize: 20 })
    const where = { deleted_at: null }

    const [transaksi, total] = await Promise.all([
      prisma.transaksiKeuangan.findMany({
        where,
        include: {
          kategori: { select: { nama: true } },
          dibuatOleh: { select: { nama: true } },
        },
        orderBy: { tanggal: "desc" },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.transaksiKeuangan.count({ where }),
    ])

    return {
      success: true,
      message: "Riwayat transaksi berhasil dimuat",
      data: paginatedResult(
        transaksi.map((t) => ({
          id: t.id,
          tipe: t.tipe,
          kategori: t.kategori.nama,
          deskripsi: t.deskripsi,
          nominal: Number(t.nominal),
          tanggal: t.tanggal,
          status: t.status,
          alasanPembatalan: t.alasanPembatalan,
          dibuatOleh: t.dibuatOleh.nama,
        })),
        total,
        pagination,
      ),
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat riwayat transaksi"),
    }
  }
}

// ========================================================
// PRIVATE UTIL
// ========================================================

function urlFileCheck(url: string, prefix: string): boolean {
  return url.startsWith(prefix) && !url.includes("..") && !url.includes("//")
}