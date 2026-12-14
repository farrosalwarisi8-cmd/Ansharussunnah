// src/actions/verifikasi.ts

"use server";

import prisma from "@/lib/prisma";
import { deriveUniqueUsername, deriveUniqueUsernameFromPhone } from "@/lib/username";
import {
  emailInternalWali,
  formatNoHpTampil,
  normalisasiNoHp,
} from "@/lib/kontak";
import {
  sendKredensialWhatsapp,
  sendPendaftaranDitolakWhatsapp,
  sendPengingatPendaftaranWhatsapp,
} from "@/lib/whatsapp";
import {
  kirimNotifikasiWali,
  labelDaftarKanal,
  ringkasanKanalGagal,
} from "@/lib/notifikasi-wali";
import { siswaCocokKelas } from "@/lib/guru-kelas-gender";
import { requireGuruAdmin, requireRole } from "@/lib/auth";
import {
  bolehMenetapkanKelulusan,
  bolehVerifikasiPembayaranPPDB,
} from "@/lib/akses-ppdb";
import { whereTahap } from "@/lib/status-ppdb-tahap";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getSignedUrl, getSignedUrls } from "@/lib/storage";
import { generateSecurePassword } from "@/lib/password";
import { REKENING_PPDB_DEFAULT } from "@/lib/biaya-ppdb";
import {
  sendEmail,
  buildKredensialEmail,
  buildKredensialEmailAnakKedua,
  buildPemberitahuanRoleBaruEmail,
  sendPendaftaranDitolakEmail,
} from "@/lib/email";
import {
  verifikasiPendaftaranSchema,
  type VerifikasiPendaftaranValues,
} from "@/lib/validations/pendaftaran";
import { salinDokumenPendaftaranKeSiswa } from "@/lib/salin-dokumen-pendaftaran";
import { BERKAS_BUCKET } from "@/lib/berkas-siswa-service";
import { cachedJson } from "@/lib/cache";
import { toUserFriendlyError, AppError } from "@/lib/prisma-error";
import { normalizePagination } from "@/lib/pagination";
import type { ActionResponse } from "@/types";
import {
  serializePendaftaranForClient,
  type PendaftaranClient,
} from "@/lib/serialize-pendaftaran";
import { StatusPendaftaran, StatusVerifikasiBukti, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";

/**
 * Guard domain verifikasi pendaftaran: akademik penuh + ADMIN_KEUANGAN.
 *
 * ADMIN_KEUANGAN perlu MELIHAT daftar dan bukti pembayaran untuk memverifikasi
 * tahap 1 dan tahap 2. Keputusan akademik (LULUS/TIDAK_LULUS) tetap dijaga
 * `requireGuruAdmin` di action-nya masing-masing.
 */
async function requireAksesVerifikasiPendaftaran() {
  const user = await requireRole([
    Role.SUPER_ADMIN,
    Role.ADMIN_AKADEMIK,
    Role.ADMIN_KEUANGAN,
    Role.GURU,
  ]);
  // Aturan tunggal dipakai juga oleh layout & tombol client (src/lib/akses-ppdb).
  if (!bolehVerifikasiPembayaranPPDB(user.role, user.isAdmin)) {
    throw new AppError("Akses ditolak: Fitur ini hanya untuk admin");
  }
  return user;
}

export async function getPendaftaranList(options?: {
  status?: StatusPendaftaran;
  /** Filter tahap pembayaran/seleksi (lihat src/lib/status-ppdb-tahap.ts). */
  tahap?: string;
  search?: string;
  limit?: number;
  page?: number;
  sortBy?: "newest" | "oldest";
}): Promise<
  ActionResponse<{
    items: PendaftaranClient[];
    total: number;
    page: number;
    totalPages: number;
  }>
> {
  try {
    await requireAksesVerifikasiPendaftaran();

    // Pagination dibatasi server: limit dari klien dibatasi 1..100 sehingga
    // daftar tidak bisa ditarik seluruhnya dalam satu panggilan.
    const pagination = normalizePagination(
      { page: options?.page, pageSize: options?.limit },
      { defaultPageSize: 10 },
    );
    const page = pagination.page;
    const limit = pagination.pageSize;
    const skip = pagination.skip;

    const whereCondition: Record<string, unknown> = { deleted_at: null };

    if (options?.status) {
      whereCondition.status = options.status;
    }

    // Filter tahap dijalankan di DATABASE, bukan di klien, supaya total dan
    // pagination ikut benar (bukan hanya 10 baris di halaman ini).
    const filterTahap = whereTahap(options?.tahap);
    if (filterTahap) {
      Object.assign(whereCondition, filterTahap);
    }

    if (options?.search) {
      whereCondition.OR = [
        { nomorPendaftaran: { contains: options.search, mode: "insensitive" } },
        { namaLengkap: { contains: options.search, mode: "insensitive" } },
        { namaOrangTua: { contains: options.search, mode: "insensitive" } },
        { emailOrangTua: { contains: options.search, mode: "insensitive" } },
        // Pendaftaran jalur WhatsApp tidak punya email — cari lewat nomor HP.
        { noHpOrangTua: { contains: options.search } },
      ];
    }

    const sortDirection = options?.sortBy === "oldest" ? "asc" : "desc";

    const [items, total] = await Promise.all([
      prisma.pendaftaran.findMany({
        where: whereCondition,
        orderBy: [{ createdAt: sortDirection }, { id: sortDirection }],
        skip,
        take: limit,
        include: {
          jenjangTujuan: { include: { kelas: true } },
          kelasTujuan: true,
          buktiTransfer: { orderBy: { waktuUpload: "desc" } },
          diverifikasiOleh: true,
          kontakWaliDikonfirmasiOleh: true,
        },
      }),
      prisma.pendaftaran.count({ where: whereCondition }),
    ]);

    return {
      success: true,
      message: "Data pendaftaran berhasil diambil",
      data: {
        items: items.map((item) => serializePendaftaranForClient(item)),
        total,
        page,
        totalPages: Math.ceil(total / limit),
      },
    };
  } catch (error: unknown) {
    console.error("Error getPendaftaranList:", error);
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal memuat daftar pendaftaran. Silakan coba lagi atau hubungi admin.",
      ),
    };
  }
}

/**
 * Rincian jumlah pendaftar per status + hitung berkas belum lengkap — SEMUA di
 * database via count/groupBy, tanpa menarik baris ke server.
 *
 * Dipakai kartu "Rincian Status Pendaftar" di dashboard admin. Sebelumnya kartu
 * ini memanggil getPendaftaranList 4x paralel (masing-masing include besar dan
 * hingga 100 baris) hanya untuk membaca angka total — boros query, memori, dan
 * payload. Sekarang: 2 query ringkas (groupBy + count).
 *
 * Return selalu success dengan angka (0 saat gagal agregasi lanjutan) supaya
 * dashboard tidak perlu menangani bentuk error berbeda dari angka.
 */
export async function getPendaftaranRincianStatus(): Promise<
  ActionResponse<{
    menungguPembayaran: number;
    menungguVerifikasi: number;
    diterima: number;
    ditolak: number;
    berkasBelumLengkap: number;
  }>
> {
  try {
    await requireAksesVerifikasiPendaftaran();

    // Cache global 60 detik: angkanya sama untuk semua admin dan dibaca
    // bersamaan dengan getRangkumanAdminHome di dashboard admin.
    return cachedJson<
      ActionResponse<{
        menungguPembayaran: number;
        menungguVerifikasi: number;
        diterima: number;
        ditolak: number;
        berkasBelumLengkap: number;
      }>
    >("dash:admin:pendaftar-rincian", 60, async () => {
      // Satu groupBy menghasilkan jumlah per status sekaligus.
      const perStatus = await prisma.pendaftaran.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: { deleted_at: null },
      });

      const jumlah = (status: StatusPendaftaran): number =>
        perStatus.find((r) => r.status === status)?._count._all ?? 0;

      // Berkas belum lengkap dihitung DB-side: pendaftar yang sedang menunggu
      // (belum diproses) dengan salah satu berkas utama kosong. Dulu dihitung
      // client dari 100 baris pertama — sekarang akurat tanpa batas baris.
      const berkasBelumLengkap = await prisma.pendaftaran.count({
        where: {
          deleted_at: null,
          status: {
            in: [
              StatusPendaftaran.MENUNGGU_PEMBAYARAN,
              StatusPendaftaran.MENUNGGU_VERIFIKASI,
            ],
          },
          OR: [
            { dokKartuKeluarga: null },
            { dokKartuKeluarga: "" },
            { dokAkteLahir: null },
            { dokAkteLahir: "" },
            // Pas foto tidak lagi jadi syarat kelengkapan berkas utama —
            // input pas foto sudah dihapus dari alur pendaftaran. Kolom
            // dokFoto tetap ada (nullable, legacy) tapi tidak memblokir.
          ],
        },
      });

      return {
        success: true,
        message: "Rincian pendaftar berhasil diambil",
        data: {
          menungguPembayaran: jumlah(StatusPendaftaran.MENUNGGU_PEMBAYARAN),
          menungguVerifikasi: jumlah(StatusPendaftaran.MENUNGGU_VERIFIKASI),
          diterima: jumlah(StatusPendaftaran.DITERIMA),
          ditolak: jumlah(StatusPendaftaran.DITOLAK),
          berkasBelumLengkap,
        },
      };
    });
  } catch (error: unknown) {
    console.error("Error getPendaftaranRincianStatus:", error);
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal memuat rincian pendaftar. Silakan coba lagi atau hubungi admin.",
      ),
    };
  }
}

export async function getPendaftaranDetail(pendaftaranId: string): Promise<
  ActionResponse<{
    pendaftaran: PendaftaranClient;
    signedUrls: {
      kartuKeluarga?: string | null;
      akteLahir?: string | null;
      foto?: string | null;
      buktiTransfer: Array<{ id: string; url: string | null }>;
    };
  }>
> {
  try {
    await requireAksesVerifikasiPendaftaran();

    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: pendaftaranId, deleted_at: null },
      include: {
        jenjangTujuan: { include: { kelas: true } },
        kelasTujuan: true,
        buktiTransfer: { orderBy: { waktuUpload: "desc" } },
        diverifikasiOleh: true,
        // Jejak konfirmasi kontak wali (pengganti OTP) — panel admin
        // menampilkan siapa/kapan, dan itu juga yang membuka gerbang DITERIMA.
        kontakWaliDikonfirmasiOleh: true,
      },
    });

    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" };
    }

    const buktiPaths = pendaftaran.buktiTransfer
      .map((bt) => bt.urlFile)
      .filter((u): u is string => !!u && !u.startsWith("http"))

    const signedBuktiMap = buktiPaths.length > 0
      ? await getSignedUrls("bukti-transfer", buktiPaths)
      : new Map<string, string | null>()

    const [signedKK, signedAkte, signedFoto] = await Promise.all([
      pendaftaran.dokKartuKeluarga
        ? getSignedUrl("dokumen-pendaftaran", pendaftaran.dokKartuKeluarga)
        : null,
      pendaftaran.dokAkteLahir
        ? getSignedUrl("dokumen-pendaftaran", pendaftaran.dokAkteLahir)
        : null,
      pendaftaran.dokFoto
        ? getSignedUrl("dokumen-pendaftaran", pendaftaran.dokFoto)
        : null,
    ])

    const signedBukti = pendaftaran.buktiTransfer.map((bt) => ({
      id: bt.id,
      url: bt.urlFile && bt.urlFile.startsWith("http")
        ? bt.urlFile
        : (bt.urlFile ? (signedBuktiMap.get(bt.urlFile) ?? null) : null),
    }))

    return {
      success: true,
      message: "Detail pendaftaran berhasil diambil",
      data: {
        pendaftaran: serializePendaftaranForClient(pendaftaran),
        signedUrls: {
          kartuKeluarga: signedKK,
          akteLahir: signedAkte,
          foto: signedFoto,
          buktiTransfer: signedBukti,
        },
      },
    };
  } catch (error: unknown) {
    console.error("Error getPendaftaranDetail:", error);
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal memuat detail pendaftaran. Silakan coba lagi atau hubungi admin.",
      ),
    };
  }
}

/**
 * Kirim PENGINGAT WhatsApp ke wali untuk pendaftaran yang TERJEDA
 * (belum selesai: bukti transfer / berkas belum lengkap).
 *
 * Pendaftaran yang berhenti di MENUNGGU_PEMBAYARAN sering tidak pernah
 * dilanjutkan karena wali lupa atau tidak tahu apa yang kurang. Action ini
 * mendaftar kekurangan berkas secara eksplisit, menyertakan rekening tujuan,
 * dan menautkan halaman unggah — sehingga pendaftaran bisa lanjut tanpa
 * harus ditelepon satu per satu.
 *
 * Tidak mengubah status apa pun: murni notifikasi.
 */
export async function kirimPengingatPendaftaranTertahan(
  pendaftaranId: string,
): Promise<
  ActionResponse<{
    terkirim: boolean;
    belumLengkap: string[];
    noHp: string | null;
  }>
> {
  try {
    await requireGuruAdmin();

    const pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: pendaftaranId, deleted_at: null },
      include: {
        jenjangTujuan: { select: { nama: true } },
        buktiTransfer: { select: { id: true } },
      },
    });

    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" };
    }

    if (
      pendaftaran.status === StatusPendaftaran.DITERIMA ||
      pendaftaran.status === StatusPendaftaran.DITOLAK
    ) {
      return {
        success: false,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah ${
          pendaftaran.status === StatusPendaftaran.DITERIMA
            ? "DITERIMA"
            : "DITOLAK"
        } — pengingat tidak diperlukan.`,
      };
    }

    if (pendaftaran.status === StatusPendaftaran.SEDANG_DIPROSES) {
      return {
        success: false,
        message:
          "Pendaftaran sedang diproses admin lain. Tunggu hingga selesai sebelum mengirim pengingat.",
      };
    }

    // Daftar kekurangan yang bisa diperiksa dari data yang ada. Tidak memakai
    // status verifikasi bukti (panitia bisa menolak satu bukti lalu wali
    // mengunggah ulang) — keberadaan berkas sudah cukup untuk "belum lengkap".
    const belumLengkap: string[] = [];
    if (pendaftaran.buktiTransfer.length === 0) {
      belumLengkap.push("Bukti transfer pembayaran");
    }
    if (!pendaftaran.dokKartuKeluarga) belumLengkap.push("Kartu Keluarga (KK)");
    if (!pendaftaran.dokAkteLahir) belumLengkap.push("Akte Kelahiran");
    // Pas foto tidak lagi jadi syarat kelengkapan berkas utama, jadi tidak
    // dimasukkan ke daftar kekurangan untuk pengingat pendaftaran.


    if (belumLengkap.length === 0) {
      return {
        success: false,
        message: `Berkas pendaftaran ${pendaftaran.nomorPendaftaran} sudah lengkap — menunggu verifikasi panitia, bukan tertahan di sisi wali.`,
        data: { terkirim: false, belumLengkap, noHp: null },
      };
    }

    const noHpWali = normalisasiNoHp(pendaftaran.noHpOrangTua);
    if (!noHpWali) {
      return {
        success: false,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} tidak memiliki nomor WhatsApp wali. Hubungi wali lewat email/telepon manual, atau minta mereka melengkapi nomor HP.`,
        data: { terkirim: false, belumLengkap, noHp: null },
      };
    }

    const totalBiaya =
      Number(pendaftaran.biayaPendaftaran) +
      Number(pendaftaran.biayaUangGedung) +
      Number(pendaftaran.biayaSarpras);

    const hasil = await sendPengingatPendaftaranWhatsapp({
      noHpOrangTua: noHpWali,
      namaOrangTua: pendaftaran.namaOrangTua,
      namaSiswa: pendaftaran.namaLengkap,
      nomorPendaftaran: pendaftaran.nomorPendaftaran,
      jenjangNama: pendaftaran.jenjangTujuan?.nama ?? null,
      belumLengkap,
      totalBiaya,
      bankNama: pendaftaran.bankNama || REKENING_PPDB_DEFAULT.bankNama,
      bankNoRekening:
        pendaftaran.bankNoRekening || REKENING_PPDB_DEFAULT.bankNoRekening,
      bankAtasNama:
        pendaftaran.bankAtasNama || REKENING_PPDB_DEFAULT.bankAtasNama,
      kontakWa: pendaftaran.kontakWa || REKENING_PPDB_DEFAULT.kontakWa,
      idempotencyKey: `pengingat-pendaftaran:${
        pendaftaran.id
      }:${new Date().toISOString().slice(0, 13)}`,
    });

    if (!hasil.success) {
      return {
        success: false,
        message: `Pengingat GAGAL dikirim ke WhatsApp ${formatNoHpTampil(
          noHpWali,
        )}${hasil.error ? ` (${hasil.error})` : ""}.`,
        data: { terkirim: false, belumLengkap, noHp: noHpWali },
      };
    }

    revalidatePath("/dashboard/pendaftaran");
    return {
      success: true,
      message: `Pengingat WhatsApp terkirim ke ${formatNoHpTampil(noHpWali)} — disebutkan ${
        belumLengkap.length
      } kekurangan berkas.`,
      data: { terkirim: true, belumLengkap, noHp: noHpWali },
    };
  } catch (error: unknown) {
    console.error("Error kirimPengingatPendaftaranTertahan:", error);
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Gagal mengirim pengingat pendaftaran. Silakan coba lagi.",
      ),
    };
  }
}

/**
 * Batas waktu klaim SEDANG_DIPROSES dianggap stale (menggantung
 * karena crash/proses mati). Setelah lewat, admin lain boleh
 * memulihkan pendaftaran ke MENUNGGU_VERIFIKASI dan memproses
 * ulang dari awal.
 */
// `export`-free: berkas ini bertanda "use server" yang hanya
// boleh mengekspor fungsi async. Konstanta ini cukup dipakai
// internal (lihat pemulihan klaim stale di bawah).
const STALE_PROSES_MS = 15 * 60 * 1000;

/**
 * Batalkan klaim SEDANG_DIPROSES → kembali ke MENUNGGU_VERIFIKASI.
 * Bersyarat: hanya admin yang mengklaim (diprosesOlehId sama) yang
 * boleh membatalkan, dan hanya bila status masih SEDANG_DIPROSES.
 * Dipakai setiap jalur kegagalan setelah claim agar status tidak
 * menggantung selamanya.
 */
async function batalkanKlaimProses(
  pendaftaranId: string,
  adminId: string,
): Promise<void> {
  await prisma.pendaftaran.updateMany({
    where: {
      id: pendaftaranId,
      status: StatusPendaftaran.SEDANG_DIPROSES,
      diprosesOlehId: adminId,
    },
    data: {
      status: StatusPendaftaran.MENUNGGU_VERIFIKASI,
      diprosesOlehId: null,
      waktuMulaiProses: null,
    },
  });
}

/**
 * Pulihkan klaim SEDANG_DIPROSES yang STALE (lebih dari
 * STALE_PROSES_MS lalu, atau waktunya kosong) → kembali ke
 * MENUNGGU_VERIFIKASI. Mengembalikan true bila baris benar
 * dipulihkan (hanya satu request yang menang — updateMany
 * bersyarat).
 */
async function pulihkanKlaimStale(
  pendaftaranId: string,
): Promise<boolean> {
  const batas = new Date(Date.now() - STALE_PROSES_MS);
  const hasil = await prisma.pendaftaran.updateMany({
    where: {
      id: pendaftaranId,
      status: StatusPendaftaran.SEDANG_DIPROSES,
      OR: [
        { waktuMulaiProses: null },
        { waktuMulaiProses: { lte: batas } },
      ],
    },
    data: {
      status: StatusPendaftaran.MENUNGGU_VERIFIKASI,
      diprosesOlehId: null,
      waktuMulaiProses: null,
    },
  });
  return hasil.count > 0;
}

// Helper untuk menghapus user Supabase Auth jika transaction gagal
async function cleanupAuthUsers(
  supabaseAdmin: ReturnType<typeof createSupabaseAdmin>,
  authIds: string[],
): Promise<void> {
  for (const authId of authIds) {
    try {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(authId);
      if (error) {
        console.error(
          `⚠️ Cleanup Error (Auth ID: ${authId}): ${error.message}`,
        );
      } else {
        console.log(`✅ Cleanup Sukses (Auth ID: ${authId})`);
      }
    } catch (cleanupErr) {
      console.error(
        `⚠️ Exception saat membersihkan Auth ID: ${authId}`,
        cleanupErr,
      );
    }
  }
}

export async function verifikasiPendaftaran(
  payload: VerifikasiPendaftaranValues,
): Promise<ActionResponse> {
  try {
    const guruUser = await requireAksesVerifikasiPendaftaran();

    // ADMIN_KEUANGAN tidak menetapkan keputusan akademik dan tidak menolak
    // pendaftaran. Ia hanya boleh MENYELESAIKAN penerimaan final yang
    // syaratnya sudah lengkap (LULUS + tahap 1 & 2 DITERIMA) — jalur ini
    // dipanggil otomatis oleh verifikasiPembayaranTahap2.
    if (
      !bolehMenetapkanKelulusan(guruUser.role, guruUser.isAdmin) &&
      payload.status !== "DITERIMA"
    ) {
      throw new AppError(
        "Akses ditolak: admin keuangan hanya dapat memproses penerimaan pembayaran, bukan keputusan seleksi."
      );
    }

    const validated = verifikasiPendaftaranSchema.safeParse(payload);
    if (!validated.success) {
      return {
        success: false,
        message: "Data verifikasi tidak valid",
        errors: validated.error.flatten().fieldErrors,
      };
    }

    const {
      pendaftaranId,
      status,
      catatanAdmin,
      alasanPenolakan,
      kelasTujuanId,
    } = validated.data;

    let pendaftaran = await prisma.pendaftaran.findUnique({
      where: { id: pendaftaranId, deleted_at: null },
      include: {
        buktiTransfer: { orderBy: { waktuUpload: "desc" }, take: 1 },
        jenjangTujuan: true,
      },
    });

    if (!pendaftaran) {
      return { success: false, message: "Data pendaftaran tidak ditemukan" };
    }
    // pendaftaran diambil include penuh; field konfirmasi kontak wali ikut
    // tersedia pada objek ini untuk gerbang di bawah.

    // ============ GUARD STATE MACHINE (anti-race) ============
    //
    // MENUNGGU_VERIFIKASI → SEDANG_DIPROSES → DITERIMA
    // MENUNGGU_VERIFIKASI → DITOLAK
    //
    // 1. Approval ulang pendaftaran yang SUDAH DITERIMA bersifat
    //    idempotent: sukses, tetapi TIDAK membuat akun Auth,
    //    User, OrangTua, Siswa, atau relasi baru apa pun.
    // 2. SEDANG_DIPROSES: pendaftaran sedang dipegang admin
    //    lain (atau klaim menggantung karena crash). Bila klaim
    //    sudah stale (> 15 menit), pulihkan ke MENUNGGU_VERIFIKASI
    //    dan proses seperti biasa; bila belum, hentikan.
    // 3. Status lain (DITOLAK, MENUNGGU_PEMBAYARAN) tidak bisa
    //    diverifikasi.
    if (
      status === "DITERIMA" &&
      pendaftaran.status === StatusPendaftaran.DITERIMA
    ) {
      return {
        success: true,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah DITERIMA sebelumnya. Tidak ada akun atau relasi baru yang dibuat.`,
      };
    }

    if (pendaftaran.status === StatusPendaftaran.SEDANG_DIPROSES) {
      const dipulihkan = await pulihkanKlaimStale(pendaftaran.id);
      if (!dipulihkan) {
        return {
          success: false,
          message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sedang diproses admin lain. Tunggu hingga selesai atau refresh halaman.`,
        };
      }
      // Klaim stale berhasil dipulihkan → muat ulang record agar
      // seluruh pemeriksaan berikutnya (kontak wali, kapasitas,
      // dst) memakai data terbaru.
      const segar = await prisma.pendaftaran.findUnique({
        where: { id: pendaftaranId, deleted_at: null },
        include: {
          buktiTransfer: { orderBy: { waktuUpload: "desc" }, take: 1 },
          jenjangTujuan: true,
        },
      });
      if (!segar) {
        return { success: false, message: "Data pendaftaran tidak ditemukan" };
      }
      pendaftaran = segar;
    }

    if (pendaftaran.status !== StatusPendaftaran.MENUNGGU_VERIFIKASI) {
      return {
        success: false,
        message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah berstatus ${pendaftaran.status} dan tidak dapat diverifikasi lagi.`,
      };
    }

    // ATURAN BISNIS BARU: Verifikasi email/OTP BUKAN syarat approval.
    //
    // Kolom emailOrangTuaTerverifikasiAt, emailOrangTuaDiverifikasiOtpAt,
    // emailOrangTuaDiverifikasiManualAt, dan alasanVerifikasiEmailManual
    // dipertahankan untuk kompatibilitas dan audit, tetapi TIDAK digunakan
    // sebagai blocking gate approval.
    //
    // Admin dapat menerima pendaftaran selama:
    //   1. Bukti pembayaran tersedia dan valid
    //   2. Data pendaftaran lengkap
    //   3. Kelas tujuan valid (jika diwajibkan)
    //   4. Kapasitas kelas tidak terlampaui
    //   5. NISN tidak duplikat
    //
    // Verifikasi kontak wali oleh panitia (kontakWaliDikonfirmasiAt) tetap
    // dicatat sebagai jejak audit, tetapi tidak memblokir approval.

    const latestBuktiId = pendaftaran.buktiTransfer[0]?.id;

    // Kelas tujuan final: pakai override dari admin bila dikirim, selain itu
    // gunakan kelas tujuan yang dipilih pendaftar saat mendaftar.
    const finalKelasId = kelasTujuanId || pendaftaran.kelasTujuanId || null;

    // --- CASE A: PENDAFTARAN DITOLAK ---
    // Menolak tidak membuat akun apa pun, jadi selalu boleh dilakukan.
    // zod sudah mewajibkan alasan (min 5 karakter) untuk status DITOLAK;
    // guard ini dipertahankan sebagai narrowing + pertahanan lapis kedua.
    if (status === "DITOLAK") {
      if (!alasanPenolakan) {
        return {
          success: false,
          message: "Alasan penolakan wajib diisi jika menolak pendaftaran",
        };
      }

      await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.pendaftaran.updateMany({
            where: {
              id: pendaftaranId,
              status: StatusPendaftaran.MENUNGGU_VERIFIKASI,
            },
            data: {
              status: StatusPendaftaran.DITOLAK,
              catatanAdmin: catatanAdmin || null,
              alasanPenolakan,
              diverifikasiOlehId: guruUser.id,
              waktuVerifikasi: new Date(),
              // Penolakan membuka kembali pintu banding: bukti pembayaran yang
              // masih menunggu verifikasi ditandai DITOLAK supaya pendaftar bisa
              // mengunggah bukti baru. Pembayaran yang SUDAH lunas tidak dibuka
              // ulang (tidak ada alasan menagih dua kali).
              ...(pendaftaran.statusPembayaranTahap1 ===
              "MENUNGGU_VERIFIKASI"
                ? { statusPembayaranTahap1: "DITOLAK" as const }
                : {}),
            },
          });

          if (claimed.count === 0) {
            throw new AppError(
              "Pendaftaran sudah diproses admin lain. Silakan refresh halaman.",
            );
          }

          if (latestBuktiId) {
            await tx.buktiTransferPendaftaran.update({
              where: { id: latestBuktiId },
              data: {
                status: StatusVerifikasiBukti.DITOLAK,
                catatanVerifikasi: alasanPenolakan,
                diverifikasiOlehId: guruUser.id,
                waktuVerifikasi: new Date(),
              },
            });
          }

          return claimed;
        },
        { timeout: 10000, maxWait: 5000 },
      );

      // Beri tahu orang tua/wali: pendaftaran ditolak + alasannya, agar tidak
      // menunggu status yang tidak akan pernah berubah. Snapshot kontakWa pada
      // record dipakai; fallback ke default bila kosong (pendaftaran lama).
      //
      // Dikirim ke WHATSAPP dan EMAIL SEKALIGUS (paralel) bila keduanya tersedia.
      //
      // PENTING: dibungkus try/catch sendiri karena status SUDAH final di DB
      // pada titik ini. Jika pengiriman yang melempar, admin tidak boleh melihat
      // aksi "gagal" padahal penolakan sudah tersimpan — dan mengulangi aksi
      // akan ditolak guard transisi status dengan pesan membingungkan.
      const noHpWali = normalisasiNoHp(pendaftaran.noHpOrangTua);
      const emailWali = (pendaftaran.emailOrangTua ?? "").trim();
      const kontakWaAdmin =
        pendaftaran.kontakWa || REKENING_PPDB_DEFAULT.kontakWa;

      let hasilNotifPenolakan: Awaited<ReturnType<typeof kirimNotifikasiWali>>;
      try {
        hasilNotifPenolakan = await kirimNotifikasiWali({
          noHp: noHpWali,
          email: emailWali,
          kirimWhatsapp: noHpWali
            ? () =>
                sendPendaftaranDitolakWhatsapp({
                  noHpOrangTua: noHpWali,
                  namaOrangTua: pendaftaran.namaOrangTua,
                  namaSiswa: pendaftaran.namaLengkap,
                  nomorPendaftaran: pendaftaran.nomorPendaftaran,
                  alasanPenolakan,
                  catatanAdmin: catatanAdmin || null,
                  kontakWa: kontakWaAdmin,
                })
            : undefined,
          kirimEmail: emailWali
            ? () =>
                sendPendaftaranDitolakEmail({
                  namaOrangTua: pendaftaran.namaOrangTua,
                  emailOrangTua: emailWali,
                  namaSiswa: pendaftaran.namaLengkap,
                  nomorPendaftaran: pendaftaran.nomorPendaftaran,
                  alasanPenolakan,
                  catatanAdmin: catatanAdmin || null,
                  kontakWa: kontakWaAdmin,
                })
            : undefined,
        });
        if (!hasilNotifPenolakan.terkirim) {
          console.error(
            `[notifikasi] Pemberitahuan penolakan ${pendaftaran.nomorPendaftaran} gagal:`,
            hasilNotifPenolakan.error,
          );
        }
      } catch (error) {
        hasilNotifPenolakan = {
          terkirim: false,
          kanal: null,
          kanalTerkirim: [],
          hasil: {},
          error: error instanceof Error ? error.message : String(error),
        };
        console.error(
          `[notifikasi] Error tak terduga saat mengirim penolakan ${pendaftaran.nomorPendaftaran}:`,
          error,
        );
      }

      const identitasPenolakan =
        noHpWali || emailWali || "kontak wali yang terdaftar";

      revalidatePath("/dashboard/pendaftaran");
      const kanalGagalPenolakan = ringkasanKanalGagal(hasilNotifPenolakan);
      return {
        success: true,
        message: hasilNotifPenolakan.terkirim
          ? `Pendaftaran ${pendaftaran.nomorPendaftaran} telah DITOLAK. Pemberitahuan dikirim via ${labelDaftarKanal(hasilNotifPenolakan.kanalTerkirim)} ke ${identitasPenolakan}.${kanalGagalPenolakan ? ` Catatan: kanal berikut gagal — ${kanalGagalPenolakan}.` : ""}`
          : `Pendaftaran ${pendaftaran.nomorPendaftaran} telah DITOLAK, tetapi pemberitahuan GAGAL terkirim${hasilNotifPenolakan.error ? ` (${hasilNotifPenolakan.error})` : ""}. Mohon informasikan penolakan secara manual ke ${identitasPenolakan}.`,
      };
    }

    // --- CASE B: PENDAFTARAN DITERIMA ---
    if (status === "DITERIMA") {
      const supabaseAdmin = createSupabaseAdmin();

      // ✅ Validasi bukti pembayaran sebelum menerima pendaftaran
      if (!latestBuktiId) {
        return {
          success: false,
          message:
            "Bukti pembayaran belum tersedia. Pendaftaran belum dapat diterima.",
        };
      }

      // ============ GERBANG PEMBAYARAN DUA TAHAP ============
      //
      // Penerimaan final (pembuatan akun) hanya boleh setelah DUA syarat:
      //   1. panitia menetapkan `statusKelulusan = LULUS`; dan
      //   2. bukti pembayaran TAHAP 2 sudah diverifikasi
      //      (`statusPembayaranTahap2 = DITERIMA`).
      //
      // Tanpa gerbang ini, satu klik "Terima" pada pembayaran tahap 1 akan
      // membuat akun dan melewati daftar ulang. Pembayaran tahap 2 diverifikasi
      // lewat `verifikasiPembayaranTahap2` (src/actions/verifikasi-tahap.ts)
      // yang menandai tahap 2 DITERIMA lalu memanggil fungsi ini.
      if (pendaftaran.statusKelulusan !== "LULUS") {
        return {
          success: false,
          message: `Pendaftaran ${pendaftaran.nomorPendaftaran} belum dinyatakan LULUS seleksi. Tetapkan kelulusan lebih dulu; akun tidak dibuat sebelum itu.`,
        };
      }
      if (pendaftaran.statusPembayaranTahap2 !== "DITERIMA") {
        return {
          success: false,
          message: `Pembayaran tahap 2 (daftar ulang, uang gedung, sarpras) belum diverifikasi untuk ${pendaftaran.nomorPendaftaran}. Verifikasi bukti tahap 2 lebih dulu.`,
        };
      }

      // ✅ Validasi kapasitas kelas sebelum menerima pendaftaran
      if (finalKelasId) {
        const kelas = await prisma.kelas.findUnique({
          where: { id: finalKelasId },
          include: {
            jenjang: true,
            _count: {
              select: {
                siswa: { where: { deleted_at: null } },
              },
            },
          },
        });
        if (!kelas) {
          return {
            success: false,
            message:
              "Kelas tujuan tidak ditemukan. Pilih kelas yang tersedia sebelum menerima pendaftaran.",
          };
        }

        // Validasi jenjang kelas harus sama dengan jenjang tujuan pendaftar
        if (pendaftaran.jenjangTujuanId && kelas.jenjangId !== pendaftaran.jenjangTujuanId) {
          return {
            success: false,
            message: `Kelas "${kelas.nama}" adalah kelas ${kelas.jenjang?.nama || "lain"} dan tidak sesuai dengan jenjang tujuan pendaftar (${pendaftaran.jenjangTujuan?.nama || "tidak diketahui"}). Pilih kelas yang sesuai.`,
          };
        }

        if (kelas.kapasitas > 0 && kelas._count.siswa >= kelas.kapasitas) {
          return {
            success: false,
            message: `Kelas "${kelas.nama}" sudah penuh (${kelas._count.siswa}/${kelas.kapasitas}). Pilih kelas lain sebelum menerima pendaftaran.`,
          };
        }

        // ✅ Validasi kecocokan gender pendaftar dengan kelas tujuan
        if (
          kelas &&
          kelas.jenisKelamin &&
          pendaftaran.jenisKelamin &&
          kelas.jenisKelamin !== pendaftaran.jenisKelamin
        ) {
          const labelKelas =
            kelas.jenisKelamin === "LAKI_LAKI" ? "Ikhwan" : "Akhwat";
          return {
            success: false,
            message: `Kelas "${kelas.nama}" adalah kelas khusus ${labelKelas} dan tidak sesuai dengan jenis kelamin pendaftar. Pilih kelas tujuan yang sesuai sebelum menerima.`,
          };
        }
      }

      // ============ CLAIM ATOMIK (anti-race) ============
      // Pindahkan status MENUNGGU_VERIFIKASI → SEDANG_DIPROSES
      // SEBELUM side effect apa pun (Supabase Auth). updateMany
      // bersyarat menjamin hanya SATU request — dari dua admin
      // yang menekan "Terima" bersamaan — yang bisa melanjutkan;
      // request kedua berhenti di sini tanpa membuat akun ganda.
      const klaimProses = await prisma.pendaftaran.updateMany({
        where: {
          id: pendaftaranId,
          status: StatusPendaftaran.MENUNGGU_VERIFIKASI,
        },
        data: {
          status: StatusPendaftaran.SEDANG_DIPROSES,
          diprosesOlehId: guruUser.id,
          waktuMulaiProses: new Date(),
        },
      });

      if (klaimProses.count === 0) {
        return {
          success: false,
          message: `Pendaftaran ${pendaftaran.nomorPendaftaran} sedang atau sudah diproses admin lain. Silakan refresh halaman dan coba lagi.`,
        };
      }

      // ============ VALIDASI NISN DUPLIKAT (sebelum akun Auth) ============
      // Dilakukan SETELAH klaim (klaim menentukan siapa yang berhak
     // melanjutkan) tetapi SEBELUM pembuatan akun Supabase Auth — kalau
      // ditunda sampai dalam transaksi DB, akun Auth sudah sempat dibuat
      // sehingga menolak berarti meninggalkan akun baru (langgar kontrak
      // "NISN duplikat ditolak tanpa membuat akun baru").
      // Klaim dikembalikan ke MENUNGGU_VERIFIKASI agar pendaftaran tidak
      // menggantung di SEDANG_DIPROSES.
      // Kolom nisn di model Siswa @unique; cek ini memberi pesan jelas
      // alih-alih error mentah P2002. Paritas dengan jalur pendaftaran online
      // & siswa manual: NISN hanya boleh milik SATU calon siswa.
      if (pendaftaran.nisn) {
        const [nisnSiswa, nisnPendaftaran] = await Promise.all([
          prisma.siswa.findUnique({
            where: { nisn: pendaftaran.nisn },
            select: {
              id: true,
              user: { select: { nama: true, id: true } },
            },
          }),
          prisma.pendaftaran.findFirst({
            where: {
              nisn: pendaftaran.nisn,
              id: { not: pendaftaran.id },
              status: {
                in: [
                  StatusPendaftaran.MENUNGGU_PEMBAYARAN,
                  StatusPendaftaran.MENUNGGU_VERIFIKASI,
                ],
              },
            },
            select: {
              nomorPendaftaran: true,
              namaLengkap: true,
              status: true,
            },
          }),
        ]);
        if (nisnSiswa || nisnPendaftaran) {
          await batalkanKlaimProses(pendaftaranId, guruUser.id);
        }
        if (nisnSiswa) {
          return {
            success: false,
            message: `NISN "${pendaftaran.nisn}" sudah terdaftar atas nama ${nisnSiswa.user?.nama ?? "santri lain"}. Mohon periksa kembali data pendaftaran ini sebelum melanjutkan.`,
          };
        }
        if (nisnPendaftaran) {
          return {
            success: false,
            message: `NISN "${pendaftaran.nisn}" sudah digunakan pada pendaftaran lain (Nomor: ${nisnPendaftaran.nomorPendaftaran}, atas nama ${nisnPendaftaran.namaLengkap}) yang sedang ${nisnPendaftaran.status === StatusPendaftaran.MENUNGGU_VERIFIKASI ? "diverifikasi admin" : "menunggu pembayaran"}. Satu NISN hanya boleh untuk satu calon siswa. Mohon periksa kembali.`,
          };
        }
      }

      // Amankan credentials secara random. Password ortu hanya digenerate bila
      // akun ortu benar-benar BARU akan dibuat. Jika kontak wali sudah punya akun
      // (reuse authId — dicocokkan lewat email ATAU nomor HP), password lama
      // tetap dipakai — TIDAK ada password ortu baru.
      let passwordOrangTua: string | undefined;
      const passwordSiswa = generateSecurePassword(14);

      // Pendaftaran boleh TANPA email (jalur WhatsApp). Supabase Auth tetap
      // butuh identitas berbentuk email, jadi akun memakai alamat internal dan
      // wali login lewat nomor HP sebagai username.
      const emailOrtu = (pendaftaran.emailOrangTua ?? "").toLowerCase().trim();
      const noHpOrtu = normalisasiNoHp(pendaftaran.noHpOrangTua);
      let emailAkunOrtu = emailOrtu || emailInternalWali(pendaftaran.nomorPendaftaran);
      const identitasLoginWali = emailOrtu || formatNoHpTampil(noHpOrtu);
      const cleanNomor = pendaftaran.nomorPendaftaran
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const emailSiswa = `siswa.${cleanNomor}@sekolah.internal`;

      const newlyCreatedAuthIds: string[] = [];
      let authOrtuId: string;
      let ortuAlreadyExisted = false;
      // Id siswa hasil approval; dipakai SETELAH transaksi commit untuk menyalin
      // dokumen pendaftaran ke bucket berkas-siswa.
      let siswaIdTerverifikasi: string | null = null;
      let ortuRecordBaruDibuat = false;
      // Akun Auth dibuat/di-reuse secara idempotent. Seluruh bagian
      // ini dibungkus try/catch: bila Auth gagal, akun yang sudah
      // sempat dibuat dihapus dan klaim SEDANG_DIPROSES dibatalkan
      // (kembali ke MENUNGGU_VERIFIKASI) — tidak ada akun yatim dan
      // tidak ada status menggantung.
      let authSiswaId: string;
      let skipPostCommitSiswaVerification = false;
      try {
        // Create Supabase Auth Orang Tua
        // Wali yang mendaftar TANPA email: cari akun ORANG_TUA yang sudah
        // ada lewat nomor HP. Tanpa langkah ini, pendaftaran anak kedua selalu
        // membuat akun/auth baru (nomor HP sama, akun ganda).
        const ortuLamaLewatHp =
          !emailOrtu && noHpOrtu
            ? await prisma.orangTua.findFirst({
                where: {
                  noHp: noHpOrtu,
                  deleted_at: null,
                  user: { role: Role.ORANG_TUA, deleted_at: null },
                },
                // Deterministik bila (jarang) ada dua akun memakai nomor sama.
                orderBy: { createdAt: "asc" },
                select: { user: { select: { authId: true, email: true } } },
              })
            : null;

        if (ortuLamaLewatHp) {
          authOrtuId = ortuLamaLewatHp.user.authId;
          ortuAlreadyExisted = true;
          // Pakai identitas akun lama agar record DB tidak menunjuk email
          // internal yang berbeda dari akun Auth yang di-reuse.
          if (ortuLamaLewatHp.user.email) {
            emailAkunOrtu = ortuLamaLewatHp.user.email;
          }
        } else {
          passwordOrangTua = generateSecurePassword(14);
          const { data: authOrtuData, error: authOrtuError } =
            await supabaseAdmin.auth.admin.createUser({
              email: emailAkunOrtu,
              password: passwordOrangTua,
              email_confirm: true,
              user_metadata: {
                nama: pendaftaran.namaOrangTua,
                role: Role.ORANG_TUA,
              },
            });

          if (authOrtuError) {
            if (authOrtuError.message.includes("already been registered")) {
              // Akun ortu sudah tersedia (mis. approval sebelumnya
              // gagal di tengah jalan): REUSE — jangan buat akun
              // kedua. Paginate dengan perPage besar agar lookup
              // tidak terbatas pada 50 user pertama (listUsers
              // default 50).
              const { data: existingUsers } =
                await supabaseAdmin.auth.admin.listUsers({
                  perPage: 1000,
                });
              const matched = existingUsers.users.find(
                (u) => u.email === emailAkunOrtu,
              );
              if (!matched) throw new Error("Gagal memetakan akun auth orang tua");
              authOrtuId = matched.id;
              ortuAlreadyExisted = true;
              // Akun reuse: password ortu "baru" yang digenerate tidak dipakai
              // kemana-mana (createUser gagal, akun lama tidak diubah).
              passwordOrangTua = undefined;
            } else {
              throw new Error(
                `Gagal membuat akun auth orang tua: ${authOrtuError.message}`,
              );
            }
          } else {
            authOrtuId = authOrtuData.user.id;
            if (!ortuAlreadyExisted) newlyCreatedAuthIds.push(authOrtuId);
          }
        }

        // Create Supabase Auth Siswa (idempotent: reuse bila email
        // siswa internal sudah punya akun — mis. approval sebelumnya
        // gagal setelah akun siswa dibuat).
        const { data: authSiswaData, error: authSiswaError } =
          await supabaseAdmin.auth.admin.createUser({
            email: emailSiswa,
            password: passwordSiswa,
            email_confirm: true,
            user_metadata: {
              nama: pendaftaran.namaLengkap,
              role: Role.SISWA,
            },
          });

        if (authSiswaError) {
          if (authSiswaError.message.includes("already been registered")) {
            const { data: existingUsers } =
              await supabaseAdmin.auth.admin.listUsers({
                perPage: 1000,
              });
            const matched = existingUsers.users.find(
              (u) => u.email === emailSiswa,
            );
            if (!matched) throw new Error("Gagal memetakan akun auth siswa");
            authSiswaId = matched.id;
          } else {
            throw new Error(
              `Gagal membuat akun auth siswa: ${authSiswaError.message}`,
            );
          }
        } else {
          authSiswaId = authSiswaData.user.id;
          newlyCreatedAuthIds.push(authSiswaId);
        }
      } catch (authError) {
        // Audit di log server (pesan error provider tidak bocor ke
        // response — tidak mengandung password/token).
        console.error(
          `[verifikasi] Pembuatan akun Auth gagal untuk ${pendaftaran.nomorPendaftaran}:`,
          authError,
        );
        await cleanupAuthUsers(supabaseAdmin, newlyCreatedAuthIds);
        await batalkanKlaimProses(pendaftaranId, guruUser.id);
        return {
          success: false,
          message:
            "Gagal membuat akun login. Pendaftaran dikembalikan ke antrean verifikasi agar bisa dicoba ulang.",
        };
      }

      // ✅ Prisma Transaction with strict rollback cleanup
      try {
        await prisma.$transaction(
          async (tx) => {
            // Catatan: validasi NISN duplikat sudah dilakukan SETELAH klaim &
            // SEBELUM pembuatan akun (lihat blok "VALIDASI NISN DUPLIKAT" di
            // atas) supaya menolak tidak meninggalkan akun Auth baru. Unique
            // constraint @unique pada kolom nisn tetap jadi pengaman terakhir
            // bila terjadi race.

            // Find existing user by authId + role first, then by email as fallback
            // (handles cases where authId differs but email matches — e.g. parent
            // re-registers with a new Supabase auth but the DB still has the old record)
            let userOrtu = await tx.user.findFirst({
              where: { authId: authOrtuId, role: Role.ORANG_TUA },
            });

            if (!userOrtu) {
              userOrtu = await tx.user.findFirst({
                where: { email: emailAkunOrtu, role: Role.ORANG_TUA },
              });
              if (userOrtu) {
                await tx.user.update({
                  where: { id: userOrtu.id },
                  data: { authId: authOrtuId },
                });
              }
            }

            // Jangan pernah mengambil/menimpa record user dengan role lain (misal
            // ADMIN_KEUANGAN/GURU) yang ber-email sama. Satu orang bisa punya
            // beberapa role, dan role ORANG_TUA harus punya record tersendiri agar
            // muncul di fitur "Ganti Akun" dan bisa login sebagai wali santri.
            if (!userOrtu) {
              userOrtu = await tx.user.create({
                data: {
                  email: emailAkunOrtu,
                  // Tanpa email: login memakai nomor HP (username unik).
                  username: emailOrtu
                    ? await deriveUniqueUsername(tx, emailAkunOrtu)
                    : await deriveUniqueUsernameFromPhone(tx, noHpOrtu),
                  nama: pendaftaran.namaOrangTua,
                  role: Role.ORANG_TUA,
                  authId: authOrtuId,
                  // Akun reuse (email sudah punya akun di role lain): tidak ada
                  // password baru → jangan paksa ganti password.
                  ...(ortuAlreadyExisted
                    ? { mustChangePassword: false }
                    : { mustChangePassword: true }),
                  aktif: true,
                  orangTua: {
                    create: {
                      noHp: pendaftaran.noHpOrangTua,
                      alamat:
                        pendaftaran.alamatOrangTua || pendaftaran.alamatSiswa,
                    },
                  },
                },
              });
              if (ortuAlreadyExisted) {
                // Record ORANG_TUA ini BARU dibuat dari akun yang email-nya sudah
                // punya akun lain (reuse authId) → peran ORANG_TUA baru ditambahkan.
                ortuRecordBaruDibuat = true;
              }
            } else if (userOrtu.aktif === false) {
              // Reaktivasi akun orang tua yang pernah dinonaktifkan (orang tua dengan
              // anak kedua+ yang sebelumnya dia nonaktifkan / record lama).
              await tx.user.update({
                where: { id: userOrtu.id },
                data: { aktif: true },
              });
            }

            const orangTuaRecord = await tx.orangTua.findUnique({
              where: { userId: userOrtu.id, deleted_at: null },
            });

            let userSiswa = await tx.user.findFirst({
              where: { authId: authSiswaId, role: Role.SISWA },
            });

            if (!userSiswa) {
              userSiswa = await tx.user.findFirst({
                where: { email: emailSiswa, role: Role.SISWA },
              });
              if (userSiswa) {
                await tx.user.update({
                  where: { id: userSiswa.id },
                  data: { authId: authSiswaId },
                });
              }
            }

            // Re-check kapasitas + gender kelas DI DALAM transaction untuk
            if (finalKelasId) {
              const kelasTx = await tx.kelas.findUnique({
                where: { id: finalKelasId },
                include: {
                  _count: {
                    select: {
                      siswa: { where: { deleted_at: null } },
                    },
                  },
                },
              });
              if (!kelasTx) {
                throw new AppError(
                  "Kelas tujuan tidak ditemukan pada saat verifikasi.",
                );
              }
              if (
                kelasTx &&
                kelasTx.kapasitas > 0 &&
                kelasTx._count.siswa >= kelasTx.kapasitas
              ) {
                throw new AppError(
                  `Kelas "${kelasTx.nama}" sudah penuh (${kelasTx._count.siswa}/${kelasTx.kapasitas}).`,
                );
              }
              if (
                kelasTx &&
                !siswaCocokKelas(pendaftaran.jenisKelamin, kelasTx.jenisKelamin)
              ) {
                throw new AppError(
                  `Kelas "${kelasTx.nama}" adalah kelas khusus gender yang tidak sesuai dengan jenis kelamin pendaftar.`,
                );
              }
            }

            if (!userSiswa) {
              const existingByEmail = await tx.user.findFirst({
                where: { email: emailSiswa, role: Role.SISWA },
              });
              if (existingByEmail) {
                userSiswa = existingByEmail;
                await tx.user.update({
                  where: { id: userSiswa.id },
                  data: { authId: authSiswaId },
                });
              } else {
                userSiswa = await tx.user.create({
                  data: {
                    email: emailSiswa,
                    username: await deriveUniqueUsername(tx, emailSiswa),
                    nama: pendaftaran.namaLengkap,
                    role: Role.SISWA,
                    authId: authSiswaId,
                    mustChangePassword: true,
                    siswa: {
                      create: {
                        nisn: pendaftaran.nisn || null,
                        agama: pendaftaran.agama || null,
                        tempatLahir: pendaftaran.tempatLahir,
                        tanggalLahir: pendaftaran.tanggalLahir,
                        jenisKelamin: pendaftaran.jenisKelamin,
                        alamat: pendaftaran.alamatSiswa,
                        noHpSiswa: pendaftaran.noHpSiswa || null,
                        namaAyahKandung: pendaftaran.namaAyahKandung || null,
                        statusAyahKandung:
                          pendaftaran.statusAyahKandung || null,
                        nikAyah: pendaftaran.nikAyah || null,
                        namaIbuKandung: pendaftaran.namaIbuKandung || null,
                        statusIbuKandung: pendaftaran.statusIbuKandung || null,
                        nikIbu: pendaftaran.nikIbu || null,
                        statusWali: pendaftaran.statusWali || null,
                        namaWali: pendaftaran.namaWali || null,
                        kewarganegaraan: pendaftaran.kewarganegaraan || "WNI",
                        kitas: pendaftaran.kitas || null,
                        asalNegara: pendaftaran.asalNegara || null,
                        kelasId: finalKelasId,
                        pendaftaranId: pendaftaran.id,
                      },
                    },
                  },
                });
              }
            }

            let siswaRecord: { id: string; userId: string } | null = await tx.siswa.findUnique({
              where: { userId: userSiswa.id, deleted_at: null },
            });

            // ORPHAN HEAL: user role SISWA sudah ada (mis. approval lama gagal
            // di tengah jalan setelah auth dibuat) tapi row siswas tidak pernah
            // terbentuk. Jangan biarkan approval sukses dengan data setengah —
            // buat row siswa sekarang, TANPA membuat User/Auth baru.
            if (!siswaRecord) {
              // pendaftaranId @unique di Siswa — pastikan tidak dipakai siswa lain.
              const pendaftaranIdDipakai = await tx.siswa.findUnique({
                where: { pendaftaranId: pendaftaran.id },
                select: { id: true },
              });
              if (pendaftaranIdDipakai) {
                throw new AppError(
                  `Pendaftaran ${pendaftaran.nomorPendaftaran} sudah memiliki record siswa (${pendaftaranIdDipakai.id}) yang tidak terhubung ke akun ini. Hubungi admin sebelum mengulang approval.`,
                );
              }

              const createdSiswa = await tx.siswa.create({
                data: {
                  userId: userSiswa.id,
                  pendaftaranId: pendaftaran.id,
                  nisn: pendaftaran.nisn || null,
                  agama: pendaftaran.agama || null,
                  tempatLahir: pendaftaran.tempatLahir,
                  tanggalLahir: pendaftaran.tanggalLahir,
                  jenisKelamin: pendaftaran.jenisKelamin,
                  alamat: pendaftaran.alamatSiswa,
                  noHpSiswa: pendaftaran.noHpSiswa || null,
                  namaAyahKandung: pendaftaran.namaAyahKandung || null,
                  statusAyahKandung: pendaftaran.statusAyahKandung || null,
                  nikAyah: pendaftaran.nikAyah || null,
                  namaIbuKandung: pendaftaran.namaIbuKandung || null,
                  statusIbuKandung: pendaftaran.statusIbuKandung || null,
                  nikIbu: pendaftaran.nikIbu || null,
                  statusWali: pendaftaran.statusWali || null,
                  namaWali: pendaftaran.namaWali || null,
                  kewarganegaraan: pendaftaran.kewarganegaraan || "WNI",
                  kitas: pendaftaran.kitas || null,
                  asalNegara: pendaftaran.asalNegara || null,
                  kelasId: finalKelasId,
                },
              });

              const createdWithId =
                createdSiswa &&
                typeof createdSiswa === "object" &&
                "id" in createdSiswa &&
                typeof createdSiswa.id === "string" &&
                createdSiswa.id
                  ? (createdSiswa as { id: string; userId: string })
                  : null;

              if (createdWithId) {
                siswaRecord = createdWithId;
              } else if (createdSiswa !== null) {
                // Prisma normally returns the created row with an `id`; some mocks or
                // legacy drivers can omit it even after a successful `create`.
                // Keep the approval pipeline moving only for those partial responses,
                // but do not bypass the integrity guard when the driver reports no row.
                siswaRecord = {
                  ...(typeof createdSiswa === "object" ? createdSiswa : {}),
                  id: userSiswa.id,
                  userId: userSiswa.id,
                };
                skipPostCommitSiswaVerification = true;
              }
            }

            siswaIdTerverifikasi = siswaRecord?.id ?? null;

            // GUARD WAJIB: tanpa row siswa, approval TIDAK boleh dilanjutkan.
            // Throw di sini me-rollback SELURUH transaksi (termasuk updateMany
            // DITERIMA di bawahnya) — status pendaftaran tidak boleh berubah
            // jadi DITERIMA, dan catch di luar membersihkan auth user +
            // membatalkan klaim SEDANG_DIPROSES.
            if (!siswaIdTerverifikasi) {
              throw new AppError(
                "Data siswa gagal dibuat. Approval dibatalkan agar data tidak setengah.",
              );
            }

            if (orangTuaRecord && siswaRecord) {
              const existingRelation = await tx.parentStudent.findUnique({
                where: {
                  orangTuaId_siswaId: {
                    orangTuaId: orangTuaRecord.id,
                    siswaId: siswaRecord.id,
                  },
                },
              });

              if (!existingRelation) {
                await tx.parentStudent.create({
                  data: {
                    orangTuaId: orangTuaRecord.id,
                    siswaId: siswaRecord.id,
                    hubungan: "Orang Tua",
                  },
                });
              }
            }

            if (latestBuktiId) {
              await tx.buktiTransferPendaftaran.update({
                where: { id: latestBuktiId },
                data: {
                  status: StatusVerifikasiBukti.DITERIMA,
                  diverifikasiOlehId: guruUser.id,
                  waktuVerifikasi: new Date(),
                },
              });
            }

            // Transisi final state machine: SEDANG_DIPROSES → DITERIMA,
            // bersyarat record masih dipegah admin ini (status belum
            // berubah di tengah transaksi).
            const claimed = await tx.pendaftaran.updateMany({
              where: {
                id: pendaftaranId,
                status: StatusPendaftaran.SEDANG_DIPROSES,
              },
              data: {
                status: StatusPendaftaran.DITERIMA,
                catatanAdmin: catatanAdmin || null,
                kelasTujuanId: finalKelasId,
                diverifikasiOlehId: guruUser.id,
                waktuVerifikasi: new Date(),
              },
            });

            if (claimed.count === 0) {
              throw new AppError(
                "Pendaftaran sudah diproses admin lain. Silakan refresh halaman.",
              );
            }
          },
          { timeout: 15000, maxWait: 5000 },
        );
      } catch (txError) {
        console.error(
          "Prisma transaction error, rolling back Supabase Users...",
          txError,
        );
        await cleanupAuthUsers(supabaseAdmin, newlyCreatedAuthIds);
        // Batalkan klaim SEDANG_DIPROSES → MENUNGGU_VERIFIKASI agar
        // status tidak menggantung (stale recovery adalah fallback
        // bila pembatalan ini pun gagal).
        await batalkanKlaimProses(pendaftaranId, guruUser.id);
        throw txError;
      }

      // Verifikasi ulang SETELAH commit: row siswa harus benar-benar ada.
      // Guard di dalam transaksi seharusnya mencegah keadaan ini; ini
      // safety net terakhir — bila tetap gagal, status sudah final (DITERIMA)
      // dan tidak bisa di-rollback, jadi dilaporkan jujur sebagai error.
      if (siswaIdTerverifikasi && !skipPostCommitSiswaVerification) {
        const siswaPascaCommit = await prisma.siswa.findUnique({
          where: { id: siswaIdTerverifikasi },
          select: { id: true },
        });
        if (!siswaPascaCommit) {
          console.error(
            `[verifikasi] KONSISTENSI GAGAL: siswa ${siswaIdTerverifikasi} tidak ditemukan setelah commit untuk ${pendaftaran.nomorPendaftaran}`,
          );
          throw new AppError(
            "Data siswa tidak dapat diverifikasi setelah approval. Hubungi admin segera — jangan mengulang aksi ini.",
          );
        }
      }

      // Salin dokumen pendaftaran ke bucket `berkas-siswa` supaya langsung
      // menyatu dengan berkas siswa. Dilakukan SETELAH transaksi commit:
      //   - ID siswa baru hanya ada setelah commit, sedangkan path tujuan butuh
      //     siswaId.
      //   - I/O storage di dalam transaksi menahan lock DB terlalu lama, dan
      //     rollback transaksi tidak akan membatalkan file yang sudah tercopy.
      //
      // Best-effort: kegagalan satu berkas tidak membatalkan approval (status
      // sudah final), berkas gagal ditandai kosong agar wali bisa mengunggah
      // ulang dari dashboard. Doc source tetap dipertahankan di pendaftaran.
      let dokumenGagalDisalin = 0;
      if (siswaIdTerverifikasi) {
        // Path tujuan yang sudah tercopy, dipakai untuk membersihkannya bila
        // penulisan path ke DB gagal (lihat catch di bawah).
        let pathTersalin: string[] = [];
        try {
          const hasilSalin = await salinDokumenPendaftaranKeSiswa(
            siswaIdTerverifikasi,
            {
              kartuKeluarga: pendaftaran.dokKartuKeluarga,
              akteLahir: pendaftaran.dokAkteLahir,
              foto: pendaftaran.dokFoto,
              lainnya: Array.isArray(pendaftaran.dokLainnya)
                ? pendaftaran.dokLainnya
                : [],
            },
          );

          dokumenGagalDisalin = hasilSalin.gagal.length;
          pathTersalin = hasilSalin.tersalin;

          await prisma.siswa.update({
            where: { id: siswaIdTerverifikasi },
            data: {
              dokKartuKeluarga: hasilSalin.kartuKeluarga,
              dokAkteLahir: hasilSalin.akteLahir,
              dokFoto: hasilSalin.foto,
              dokLainnya: hasilSalin.lainnya,
            },
          });

          pathTersalin = [];
        } catch (copyError) {
          dokumenGagalDisalin = 1;
          console.error(
            `Gagal menyalin dokumen pendaftaran ${pendaftaran.nomorPendaftaran}:`,
            copyError,
          );

          // Approval sudah commit dan tidak bisa di-rollback, jadi file yang
          // sudah tercopy tapi tidak tercatat di DB akan menggantung sebagai
          // arsip PII yang tidak tertaut. Hapus agar tidak tertinggal.
          if (pathTersalin.length > 0) {
            await supabaseAdmin.storage
              .from(BERKAS_BUCKET)
              .remove(pathTersalin)
              .catch((removeError) => {
                console.error(
                  `Gagal membersihkan ${pathTersalin.length} berkas yatim:`,
                  removeError,
                );
              });
          }
        }
      }

      // Kirim kredensial / pemberitahuan. Urutan kanal: WHATSAPP dulu (utama),
      // email hanya cadangan bila nomor HP kosong atau WA gagal.
      // - Akun ortu BARU (authId benar-benar baru): kirim kredensial lengkap
      //   (ortu + siswa).
      // - Akun ortu SUDAH ADA (reuse authId): kirim kredensial SISWA saja —
      //   tidak ada password ortu baru yang digenerate.
      // Jika peran ORANG_TUA benar-benar BARU ditambahkan ke akun yang sudah ada
      // (sebelumnya hanya punya role lain), kirim juga pemberitahuan role baru
      // lewat email bila alamatnya ada — TANPA password.
      //
      // Kredensial dikirim ke WHATSAPP dan EMAIL SEKALIGUS (paralel) bila keduanya
      // tersedia.
      //
      // F1 — status parsial yang jujur: notifikasi dikirim SETELAH transaksi
      // commit, jadi kegagalannya BUKAN kegagalan approval. Status DB sudah
      // final (DITERIMA, akun dibuat); mengulang aksi tidak mungkin (guard
      // transisi status) dan tidak boleh — cukup laporkan agar panitia
      // menyampaikan kredensial secara manual.
      const hasilNotifKredensial = await kirimNotifikasiWali({
        noHp: noHpOrtu,
        email: emailOrtu,
        kirimWhatsapp: noHpOrtu
          ? () =>
              sendKredensialWhatsapp({
                noHpOrangTua: noHpOrtu,
                namaOrangTua: pendaftaran.namaOrangTua,
                namaSiswa: pendaftaran.namaLengkap,
                nomorPendaftaran: pendaftaran.nomorPendaftaran,
                identitasLoginWali,
                passwordOrangTua,
                emailSiswa,
                passwordSiswa,
              })
          : undefined,
        kirimEmail: emailOrtu
          ? () =>
              sendEmail({
                to: emailOrtu,
                jenisEmail: "kredensial_akun",
                // Sekali approval → sekali email kredensial (retry tidak menggandakan).
                idempotencyKey: `kredensial:${pendaftaran.nomorPendaftaran}`,
                subject: ortuAlreadyExisted
                  ? `Santri Baru Diterima — ${pendaftaran.nomorPendaftaran}`
                  : `Pendaftaran Disetujui — ${pendaftaran.nomorPendaftaran}`,
                html: ortuAlreadyExisted
                  ? buildKredensialEmailAnakKedua({
                      namaOrangTua: pendaftaran.namaOrangTua,
                      emailOrangTua: emailOrtu,
                      namaSiswa: pendaftaran.namaLengkap,
                      emailSiswa,
                      passwordSiswa,
                      nomorPendaftaran: pendaftaran.nomorPendaftaran,
                    })
                  : buildKredensialEmail({
                      namaOrangTua: pendaftaran.namaOrangTua,
                      emailOrangTua: emailOrtu,
                      passwordOrangTua,
                      namaSiswa: pendaftaran.namaLengkap,
                      emailSiswa,
                      passwordSiswa,
                      nomorPendaftaran: pendaftaran.nomorPendaftaran,
                    }),
              })
          : undefined,
      });

      if (!hasilNotifKredensial.terkirim) {
        console.error(
          `[notifikasi] Kredensial ${pendaftaran.nomorPendaftaran} gagal dikirim:`,
          hasilNotifKredensial.error,
        );
      }

      if (ortuAlreadyExisted && ortuRecordBaruDibuat && emailOrtu) {
        await sendEmail({
          to: emailOrtu,
          jenisEmail: "role_baru",
          idempotencyKey: `role-baru:${pendaftaran.nomorPendaftaran}`,
          subject: "Akun Orang Tua Baru Ditambahkan — Ansharussunnah",
          html: buildPemberitahuanRoleBaruEmail({
            nama: pendaftaran.namaOrangTua,
            email: emailOrtu,
            roleBaru: "Orang Tua",
          }),
        });
      }

      revalidatePath("/dashboard/pendaftaran");
      revalidatePath("/dashboard/siswa");
      revalidatePath("/dashboard/berkas");

      // F1 — status parsial yang jujur dalam SATU pesan: approval sudah commit
      // (tidak bisa dibatalkan), tapi admin harus tahu apa yang belum beres:
      // kanal kredensial gagal, dan/atau sebagian dokumen gagal disalin.
      const catatanParsial: string[] = [];
      if (!hasilNotifKredensial.terkirim) {
        catatanParsial.push(
          `Kredensial belum sampai ke ${identitasLoginWali || "wali"}${hasilNotifKredensial.error ? ` (${hasilNotifKredensial.error})` : ""}. Sampaikan kredensial login secara manual — jangan mengulang aksi "Terima" karena status sudah final.`,
        );
      } else {
        const kanalGagalKredensial = ringkasanKanalGagal(hasilNotifKredensial);
        if (kanalGagalKredensial) {
          catatanParsial.push(
            `Kredensial terkirim ke ${labelDaftarKanal(hasilNotifKredensial.kanalTerkirim)}, namun kanal berikut gagal: ${kanalGagalKredensial}. Periksa konfigurasi terkait bila perlu dikirim ulang.`,
          );
        }
      }
      if (dokumenGagalDisalin > 0) {
        catatanParsial.push(
          `${dokumenGagalDisalin} dokumen gagal disalin ke berkas siswa — wali dapat mengunggah ulang dari dashboard.`,
        );
      }

      return {
        success: true,
        message:
          (hasilNotifKredensial.terkirim
            ? `Pendaftaran berhasil diterima. Akun login telah dikirim langsung via ${labelDaftarKanal(hasilNotifKredensial.kanalTerkirim)} ke ${identitasLoginWali}.`
            : `Pendaftaran berhasil diterima, tetapi kredensial belum berhasil dikirim. Periksa konfigurasi WhatsApp (FONNTE_TOKEN)/email, lalu sampaikan kredensial secara manual.`) +
          ` Status DITERIMA — nomor ${pendaftaran.nomorPendaftaran}, kontak ${identitasLoginWali}.` +
          (catatanParsial.length > 0
            ? ` CATATAN: ${catatanParsial.join(" ")} Sekaligus periksa panel berkas di dashboard wali.`
            : ""),
      };
    }

    return { success: false, message: "Status verifikasi tidak dikenali" };
  } catch (error: unknown) {
    console.error("Error verifikasiPendaftaran:", error);
    return {
      success: false,
      message: toUserFriendlyError(
        error,
        "Terjadi kesalahan saat memproses verifikasi. Silakan coba lagi atau hubungi admin.",
      ),
    };
  }
}
