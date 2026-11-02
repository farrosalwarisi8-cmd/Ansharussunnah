// src/actions/dashboard.ts

"use server"

import prisma from "@/lib/prisma"
import { requireRole, isAcademicAdminRole } from "@/lib/auth"
import {
  Role,
  StatusUjian,
  StatusPengerjaan,
  StatusPengumpulan,
  StatusTagihan,
  StatusPembayaran,
  StatusTransaksi,
  TipeTransaksi,
  JenisTagihan,
  type JenisKelamin,
} from "@prisma/client"
import type { ActionResponse } from "@/types"
import { toUserFriendlyError } from "@/lib/prisma-error"
import { cachedJson } from "@/lib/cache"

// TTL cache rangkuman dashboard (detik). Disengaja singkat:
// angka boleh basi <1 menit, tapi DB tidak dihantam setiap buka halaman.
// Tidak ada data akun yang berubah — hanya hasil baca agregat.

// ========================================================
// TIPE DATA RANGKUMAN (dipakai komponen role-home)
// ========================================================

export interface InfoUjianHome {
  id: string
  judul: string
  mapel: string
  kelas: string
  status: string
  durasiMenit: number
  totalSoal: number
  waktuMulai: string
}

export interface InfoTugasHome {
  id: string
  judul: string
  mapel: string
  kelas: string
  deadline: string
  pending: number
}

export interface InfoNilaiUjianHome {
  id: string
  judul: string
  mapel: string
  nilai: number
  tanggal: string
}

export interface RangkumanGuru {
  jumlahKelas: number
  jumlahSantri: number
  ujianAktif: number
  ujianPerluDinilai: number
  tugasPerluDinilai: number
  daftarUjian: InfoUjianHome[]
  daftarTugas: InfoTugasHome[]
}

export interface RangkumanSiswa {
  ujianTersedia: number
  daftarUjianTersedia: InfoUjianHome[]
  rataRataNilai: number | null
  daftarNilai: InfoNilaiUjianHome[]
  tugasBelumDikirim: number
  daftarTugas: InfoTugasHome[]
  kehadiranPersen: number
  hadir: number
  totalAbsensi: number
  spp: {
    namaTagihan: string
    nominal: number
    status: string
  } | null
}

export interface RangkumanAdmin {
  jumlahSantri: number
  jumlahGuru: number
  jumlahKelas: number
  jumlahMapel: number
  pendaftarMenunggu: number
  ujianPerluDinilai: number
  tugasPerluDinilai: number
  tagihanBelumBayar: number
  /** Email outbox LAMA berstatus FAILED — butuh intervensi admin (retry manual). */
  emailGagal: number
  /** Email outbox LAMA berstatus PENDING (data lama; email baru tidak masuk outbox). */
  emailTertunda: number
  daftarUjian: InfoUjianHome[]
}

export interface RangkumanKeuangan {
  penerimaanBulanIni: number
  santriSudahBayar: number
  santriDitagihBulanIni: number
  totalTunggakan: number
  santriMenunggak: number
  pembayaranPending: number
  saldoKas: number
}

// ========================================================
// HELPER INTERNAL
// ========================================================

function toIso(d: Date): string {
  return d.toISOString()
}

function infoUjianFrom(row: {
  id: string
  judul: string
  kelas: { nama: string }
  mataPelajaran: { nama: string }
  status: StatusUjian
  durasiMenit: number
  waktuMulai: Date
  _count: { soal: number }
}): InfoUjianHome {
  return {
    id: row.id,
    judul: row.judul,
    mapel: row.mataPelajaran.nama,
    kelas: row.kelas.nama,
    status: row.status,
    durasiMenit: row.durasiMenit,
    totalSoal: row._count.soal,
    waktuMulai: toIso(row.waktuMulai),
  }
}

async function hitungRangkumanSiswa(
  siswaId: string,
  kelasId: string,
  jenisKelamin: JenisKelamin | null
): Promise<RangkumanSiswa> {
  const now = new Date()
  const tanggal = new Date(now)
  const startBulan = new Date(tanggal.getFullYear(), tanggal.getMonth(), 1)
  const startBulanDepan = new Date(tanggal.getFullYear(), tanggal.getMonth() + 1, 1)

  // --- Ujian tersedia & riwayat nilai ---
  // Sertakan ujian offline (DRAFT + inputManual) yang sudah DINILAI untuk
  // siswa ini, paritas dengan getDaftarUjianSiswa — nilainya tampil di
  // riwayat walau ujian manual tidak di-publish.
  const ujianList = await prisma.ujian.findMany({
    where: {
      kelasId,
      OR: [
        { status: StatusUjian.PUBLISHED },
        {
          status: StatusUjian.DRAFT,
          inputManual: true,
          pengerjaan: {
            some: { siswaId, status: StatusPengerjaan.DINILAI },
          },
        },
      ],
      AND: [
        {
          OR: [
            { targetGender: null },
            { targetGender: jenisKelamin },
          ],
        },
        {
          OR: [
            { mataPelajaran: { jenisKelamin: null } },
            { mataPelajaran: { jenisKelamin } },
          ],
        },
      ],
    },
    include: {
      kelas: { select: { nama: true } },
      mataPelajaran: { select: { nama: true } },
      pengerjaan: {
        where: { siswaId },
        select: {
          id: true,
          status: true,
          waktuSubmit: true,
          nilaiTotal: true,
        },
      },
      _count: { select: { soal: true } },
    },
    orderBy: { waktuMulai: "desc" },
    take: 50,
  })

  const daftarUjianTersedia: InfoUjianHome[] = []
  const daftarNilai: InfoNilaiUjianHome[] = []
  const nilaiList: number[] = []

  for (const u of ujianList) {
    const pengerjaan = u.pengerjaan[0] || null
    const sudahDikerjakan =
      pengerjaan?.status === StatusPengerjaan.SELESAI ||
      pengerjaan?.status === StatusPengerjaan.DINILAI

    // Ujian offline tidak pernah "bisa dikerjakan" lewat aplikasi.
    if (!u.inputManual && now >= u.waktuMulai && now <= u.waktuSelesai && !sudahDikerjakan) {
      daftarUjianTersedia.push(infoUjianFrom(u))
    }

    if (
      pengerjaan?.status === StatusPengerjaan.DINILAI &&
      pengerjaan.nilaiTotal !== null
    ) {
      const nilai = Number(pengerjaan.nilaiTotal)
      nilaiList.push(nilai)
      daftarNilai.push({
        id: u.id,
        judul: u.judul,
        mapel: u.mataPelajaran.nama,
        nilai,
        tanggal: pengerjaan.waktuSubmit
          ? toIso(pengerjaan.waktuSubmit)
          : toIso(u.waktuMulai),
      })
    }
  }

  daftarNilai.sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1))
  const rataRataNilai =
    nilaiList.length > 0
      ? Math.round((nilaiList.reduce((a, b) => a + b, 0) / nilaiList.length) * 10) / 10
      : null

  // --- Tugas belum dikumpulkan ---
  const tugasList = await prisma.tugas.findMany({
    where: {
      kelasId,
      deadline: { gte: now },
      // Tugas offline (input manual) bukan "tugas yang harus dikumpulkan" —
      // tanpa filter ini, tugas manual yang belum dinilai akan muncul dengan
      // deadline fallback +365 hari sebagai "belum dikumpulkan".
      inputManual: false,
      // Belum ada record pengumpulan siswa sama sekali
      pengumpulan: { none: { siswaId } },
      AND: [
        {
          OR: [
            { targetGender: null },
            { targetGender: jenisKelamin },
          ],
        },
        {
          OR: [
            { mataPelajaran: { jenisKelamin: null } },
            { mataPelajaran: { jenisKelamin } },
          ],
        },
      ],
    },
    include: {
      kelas: { select: { nama: true } },
      mataPelajaran: { select: { nama: true } },
    },
    orderBy: { deadline: "asc" },
    take: 5,
  })

  const daftarTugas: InfoTugasHome[] = tugasList.map((t) => ({
    id: t.id,
    judul: t.judul,
    mapel: t.mataPelajaran.nama,
    kelas: t.kelas.nama,
    deadline: toIso(t.deadline),
    pending: 0,
  }))

  // --- Kehadiran bulan berjalan ---
  const absensi = await prisma.absensi.findMany({
    where: {
      siswaId,
      tanggal: { gte: startBulan, lt: startBulanDepan },
    },
    select: { status: true },
  })
  const totalAbsensi = absensi.length
  const hadir = absensi.filter((a) => a.status === "HADIR").length
  const kehadiranPersen =
    totalAbsensi > 0 ? Math.round((hadir / totalAbsensi) * 100) : 100

  // --- Status SPP bulan berjalan ---
  const tagihan = await prisma.tagihanSiswa.findFirst({
    where: {
      siswaId,
      jenisTagihan: JenisTagihan.SPP,
      bulan: now.getMonth() + 1,
      tahun: now.getFullYear(),
      status: { not: StatusTagihan.DIBATALKAN },
      deleted_at: null,
    },
    select: {
      namaTagihan: true,
      nominal: true,
      status: true,
    },
  })

  const labelSpp =
    tagihan?.status === StatusTagihan.SUDAH_BAYAR
      ? "Lunas"
      : tagihan?.status === StatusTagihan.MENUNGGU_VERIFIKASI
        ? "Menunggu Verifikasi"
        : tagihan?.status === StatusTagihan.DIBAYAR_SEBAGIAN
          ? "Sebagian"
          : "Belum Bayar"

  return {
    ujianTersedia: daftarUjianTersedia.length,
    daftarUjianTersedia,
    rataRataNilai,
    daftarNilai: daftarNilai.slice(0, 4),
    tugasBelumDikirim: tugasList.length,
    daftarTugas,
    kehadiranPersen,
    hadir,
    totalAbsensi,
    spp: tagihan
      ? {
          namaTagihan: tagihan.namaTagihan,
          nominal: Number(tagihan.nominal),
          status: labelSpp,
        }
      : null,
  }
}

// ========================================================
// 1. RANGKUMAN HOME GURU
// ========================================================

export async function getRangkumanGuruHome(): Promise<
  ActionResponse<RangkumanGuru>
> {
  try {
    const user = await requireRole([Role.GURU, Role.SUPER_ADMIN, Role.ADMIN_AKADEMIK])
    const isAdmin = isAcademicAdminRole(user.role) || user.isAdmin

    // Guard profil dulu (tidak di-cache): guru non-admin tanpa profil
    // selalu error deterministik, tidak perlu menyentuh cache/DB.
    if (!isAdmin && !user.guru?.id) {
      return { success: false, message: "Forbidden: Profil guru tidak ditemukan" }
    }

    // Cache per guru/admin 60 detik. Tanpa Redis (env kosong/down),
    // cachedJson fail-open langsung ke fetcher — perilaku lama tetap jalan.
    // Error DB ikut ter-cache maksimal 60 detik; angka basi <1 menit
    // dapat diterima untuk rangkuman, bukan data transaksional.
    const cacheKey = isAdmin
      ? `dash:guru:admin:${user.id}`
      : `dash:guru:${user.guru?.id ?? user.id}`
    return cachedJson<ActionResponse<RangkumanGuru>>(cacheKey, 60, () =>
      hitungRangkumanGuru(user, isAdmin)
    )
  } catch (error: unknown) {
    console.error("Error getRangkumanGuruHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard guru. Silakan coba lagi atau hubungi admin."),
    }
  }
}

async function hitungRangkumanGuru(
  user: { id: string; role: Role; isAdmin: boolean; guru?: { id: string } | null },
  isAdmin: boolean
): Promise<ActionResponse<RangkumanGuru>> {
  try {
    const whereKelas: {
      aktif: boolean
      OR?: Array<{ waliKelasId: string } | { guruMengajar: { some: { guruId: string } } }>
    } = { aktif: true }

    if (!isAdmin) {
      const guruId = user.guru?.id
      if (!guruId) {
        return { success: false, message: "Forbidden: Profil guru tidak ditemukan" }
      }
      whereKelas.OR = [
        { waliKelasId: guruId },
        { guruMengajar: { some: { guruId } } },
      ]
    }

    const kelasList = await prisma.kelas.findMany({
      where: whereKelas as never,
      select: { id: true },
    })
    const kelasIds = kelasList.map((k) => k.id)

    const kosong: RangkumanGuru = {
      jumlahKelas: 0,
      jumlahSantri: 0,
      ujianAktif: 0,
      ujianPerluDinilai: 0,
      tugasPerluDinilai: 0,
      daftarUjian: [],
      daftarTugas: [],
    }
    if (kelasIds.length === 0) return { success: true, message: "OK", data: kosong }

    const now = new Date()

    const [jumlahSantri, ujianAktif, ujianPerluDinilai, daftarUjian, daftarTugas] =
      await Promise.all([
        prisma.siswa.count({ where: { kelasId: { in: kelasIds }, deleted_at: null } }),
        prisma.ujian.count({
          where: {
            kelasId: { in: kelasIds },
            status: StatusUjian.PUBLISHED,
            waktuSelesai: { gte: now },
          },
        }),
        prisma.pengerjaanUjian.count({
          where: {
            status: StatusPengerjaan.SELESAI,
            ujian: { kelasId: { in: kelasIds } },
          },
        }),
        prisma.ujian.findMany({
          where: { kelasId: { in: kelasIds } },
          include: {
            kelas: { select: { nama: true } },
            mataPelajaran: { select: { nama: true } },
            _count: { select: { soal: true } },
          },
          orderBy: { waktuMulai: "desc" },
          take: 5,
        }),
        prisma.tugas.findMany({
          where: { kelasId: { in: kelasIds } },
          include: {
            kelas: { select: { nama: true } },
            mataPelajaran: { select: { nama: true } },
            _count: {
              select: {
                pengumpulan: {
                  where: {
                    status: {
                      in: [StatusPengumpulan.TEPAT_WAKTU, StatusPengumpulan.TERLAMBAT],
                    },
                  },
                },
              },
            },
          },
          orderBy: { deadline: "desc" },
          take: 5,
        }),
      ])

    const tugasPerluDinilai = daftarTugas.reduce(
      (acc, t) => acc + t._count.pengumpulan,
      0
    )

    return {
      success: true,
      message: "Rangkuman dashboard guru berhasil dimuat",
      data: {
        jumlahKelas: kelasIds.length,
        jumlahSantri,
        ujianAktif,
        ujianPerluDinilai,
        tugasPerluDinilai,
        daftarUjian: daftarUjian.map(infoUjianFrom),
        daftarTugas: daftarTugas.map((t) => ({
          id: t.id,
          judul: t.judul,
          mapel: t.mataPelajaran.nama,
          kelas: t.kelas.nama,
          deadline: toIso(t.deadline),
          pending: t._count.pengumpulan,
        })),
      },
    }
  } catch (error: unknown) {
    console.error("Error getRangkumanGuruHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard guru. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 2. RANGKUMAN HOME SISWA
// ========================================================

export async function getRangkumanSiswaHome(): Promise<
  ActionResponse<RangkumanSiswa>
> {
  try {
    const user = await requireRole([Role.SISWA])
    if (!user.siswa?.kelasId) {
      return {
        success: false,
        message: "Anda belum terdaftar di kelas aktif. Hubungi admin sekolah.",
      }
    }
    const siswaId = user.siswa.id
    const kelasId = user.siswa.kelasId
    const jenisKelamin = user.siswa.jenisKelamin
    // Cache per siswa 45 detik: angka yang sama untuk user yang sama.
    return cachedJson<ActionResponse<RangkumanSiswa>>(
      `dash:siswa:${siswaId}`,
      45,
      async () => {
        const data = await hitungRangkumanSiswa(siswaId, kelasId, jenisKelamin)
        return {
          success: true,
          message: "Rangkuman dashboard siswa berhasil dimuat",
          data,
        }
      }
    )
  } catch (error: unknown) {
    console.error("Error getRangkumanSiswaHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard siswa. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 3. RANGKUMAN HOME ORANG TUA (berdasarkan anak terpilih)
// ========================================================

export async function getRangkumanOrangTuaHome(
  siswaId: string
): Promise<ActionResponse<RangkumanSiswa>> {
  try {
    const user = await requireRole([Role.ORANG_TUA])
    if (!user.orangTua) {
      return { success: false, message: "Data orang tua tidak ditemukan" }
    }

    // Validasi relasi ortu → siswa (hanya anak kandung/terdaftar)
    const relasi = await prisma.parentStudent.findFirst({
      where: { orangTuaId: user.orangTua.id, siswaId },
    })
    if (!relasi) {
      return { success: false, message: "Akses ditolak: Siswa ini bukan anak Anda" }
    }

    const kelasSiswa = await prisma.siswa.findUnique({
      where: { id: siswaId, deleted_at: null },
      select: { kelasId: true, jenisKelamin: true },
    })
    if (!kelasSiswa?.kelasId) {
      return {
        success: false,
        message: "Data kelas anak tidak valid",
      }
    }

    // Guard relasi sudah lolos di atas; rangkuman per anak di-cache 45 detik.
    // Kunci memakai id ortu + id anak agar ortu dengan 2+ anak tidak tertukar.
    const ortuId = user.orangTua.id
    return cachedJson<ActionResponse<RangkumanSiswa>>(
      `dash:ortu:${ortuId}:${siswaId}`,
      45,
      async () => {
        const data = await hitungRangkumanSiswa(
          siswaId,
          (kelasSiswa.kelasId as string),
          kelasSiswa.jenisKelamin
        )
        return {
          success: true,
          message: "Rangkuman dashboard orang tua berhasil dimuat",
          data,
        }
      }
    )
  } catch (error: unknown) {
    console.error("Error getRangkumanOrangTuaHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard orang tua. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 4. RANGKUMAN HOME ADMIN (SUPER_ADMIN / ADMIN_AKADEMIK)
// ========================================================

export async function getRangkumanAdminHome(): Promise<
  ActionResponse<RangkumanAdmin>
> {
  try {
    await requireRole([Role.SUPER_ADMIN, Role.ADMIN_AKADEMIK])

    // Cache global 60 detik: angkanya sama untuk semua admin.
    return cachedJson<ActionResponse<RangkumanAdmin>>("dash:admin:global", 60, async () => {
      const [
        jumlahSantri,
        jumlahGuru,
        jumlahKelas,
        jumlahMapel,
        pendaftarMenunggu,
      ujianPerluDinilai,
      tugasPerluDinilai,
      tagihanBelumBayar,
      emailGagal,
      emailTertunda,
      daftarUjian,
    ] = await Promise.all([
      prisma.siswa.count({ where: { deleted_at: null } }),
      prisma.guru.count({ where: { deleted_at: null } }),
      prisma.kelas.count({ where: { aktif: true } }),
      prisma.mataPelajaran.count({ where: { aktif: true } }),
      prisma.pendaftaran.count({
        where: {
          status: { in: ["MENUNGGU_PEMBAYARAN", "MENUNGGU_VERIFIKASI"] },
          deleted_at: null,
        },
      }),
      prisma.pengerjaanUjian.count({
        where: { status: StatusPengerjaan.SELESAI },
      }),
      prisma.pengumpulanTugas.count({
        where: {
          status: {
            in: [StatusPengumpulan.TEPAT_WAKTU, StatusPengumpulan.TERLAMBAT],
          },
        },
      }),
      prisma.tagihanSiswa.count({
        where: {
          status: {
            in: [StatusTagihan.BELUM_BAYAR, StatusTagihan.TERLAMBAT],
          },
          deleted_at: null,
        },
      }),
      // Indikator kesehatan outbox email LAMA: FAILED butuh aksi admin
      // (retry manual). Email baru tidak lagi masuk outbox — dikirim
      // langsung melalui provider oleh sendEmail().
      prisma.emailOutbox.count({ where: { status: "FAILED" } }),
      prisma.emailOutbox.count({ where: { status: "PENDING" } }),
      prisma.ujian.findMany({
        include: {
          kelas: { select: { nama: true } },
          mataPelajaran: { select: { nama: true } },
          _count: { select: { soal: true } },
        },
        orderBy: { waktuMulai: "desc" },
        take: 5,
      }),
    ])

    return {
      success: true,
      message: "Rangkuman dashboard admin berhasil dimuat",
      data: {
        jumlahSantri,
        jumlahGuru,
        jumlahKelas,
        jumlahMapel,
        pendaftarMenunggu,
        ujianPerluDinilai,
        tugasPerluDinilai,
        tagihanBelumBayar,
        emailGagal,
        emailTertunda,
        daftarUjian: daftarUjian.map(infoUjianFrom),
      },
    }
    })
  } catch (error: unknown) {
    console.error("Error getRangkumanAdminHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard admin. Silakan coba lagi atau hubungi admin."),
    }
  }
}

// ========================================================
// 5. RANGKUMAN HOME KEUANGAN
// ========================================================

export async function getRangkumanKeuanganHome(): Promise<
  ActionResponse<RangkumanKeuangan>
> {
  try {
    await requireRole([Role.ADMIN_KEUANGAN, Role.SUPER_ADMIN])

    const now = new Date()
    const bulan = now.getMonth() + 1
    const tahun = now.getFullYear()

    // Cache per bulan berjalan: sama untuk semua admin keuangan.
    return cachedJson<ActionResponse<RangkumanKeuangan>>(
      `dash:keuangan:${tahun}-${bulan}`,
      60,
      async () => {
        const [
          pembayaranSppBulanIni,
          tagihanSppBulanIni,
          tagihanMenunggak,
          pembayaranPending,
          rekapTransaksi,
        ] = await Promise.all([
          // Hanya kolom yang dipakai dashboard (nominal + siswaId),
          // bukan seluruh baris pembayaran.
          prisma.pembayaranSiswa.findMany({
            where: {
              statusPembayaran: StatusPembayaran.DIKONFIRMASI,
              tagihan: {
                jenisTagihan: JenisTagihan.SPP,
                bulan,
                tahun,
                deleted_at: null,
              },
            },
            select: {
              nominalDibayar: true,
              tagihan: { select: { siswaId: true } },
            },
            // Batas pengaman: 1 bulan normalnya ratusan baris; take 5000
            // mencegah ledakan memori bila data anomali.
            take: 5000,
          }),
          prisma.tagihanSiswa.findMany({
            where: {
              jenisTagihan: JenisTagihan.SPP,
              bulan,
              tahun,
              status: { not: StatusTagihan.DIBATALKAN },
              deleted_at: null,
            },
            select: { siswaId: true },
            take: 5000,
          }),
          prisma.tagihanSiswa.findMany({
            where: {
              jenisTagihan: JenisTagihan.SPP,
              status: {
                in: [
                  StatusTagihan.BELUM_BAYAR,
                  StatusTagihan.TERLAMBAT,
                  StatusTagihan.DIBAYAR_SEBAGIAN,
                ],
              },
              deleted_at: null,
            },
            select: { nominal: true, totalTerbayar: true, siswaId: true },
            take: 5000,
          }),
          prisma.pembayaranSiswa.count({
            where: { statusPembayaran: StatusPembayaran.PENDING },
          }),
          prisma.transaksiKeuangan.groupBy({
            by: ["tipe"],
            where: { status: StatusTransaksi.AKTIF },
            _sum: { nominal: true },
          }),
        ])

        const santriSudahBayar = new Set(
          pembayaranSppBulanIni.map((p) => p.tagihan.siswaId)
        ).size
        const santriDitagihBulanIni = new Set(
          tagihanSppBulanIni.map((t) => t.siswaId)
        ).size

        const totalTunggakan = tagihanMenunggak.reduce(
          (acc, t) => acc + Math.max(0, Number(t.nominal) - Number(t.totalTerbayar || 0)),
          0
        )
        const santriMenunggak = new Set(
          tagihanMenunggak.map((t) => t.siswaId)
        ).size

        const saldoKas = rekapTransaksi.reduce((acc, r) => {
          const nominal = Number(r._sum.nominal || 0)
          return r.tipe === TipeTransaksi.PEMASUKAN ? acc + nominal : acc - nominal
        }, 0)

        return {
          success: true,
          message: "Rangkuman dashboard keuangan berhasil dimuat",
          data: {
            penerimaanBulanIni: pembayaranSppBulanIni.reduce(
              (acc, p) => acc + Number(p.nominalDibayar),
              0
            ),
            santriSudahBayar,
            santriDitagihBulanIni,
            totalTunggakan,
            santriMenunggak,
            pembayaranPending,
            saldoKas,
          },
        }
      }
    )
  } catch (error: unknown) {
    console.error("Error getRangkumanKeuanganHome:", error)
    return {
      success: false,
      message: toUserFriendlyError(error, "Gagal memuat rangkuman dashboard keuangan. Silakan coba lagi atau hubungi admin."),
    }
  }
}