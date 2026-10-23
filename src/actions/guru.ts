// src/actions/guru.ts

"use server";

import prisma from "@/lib/prisma";
import {
  deriveUniqueUsername,
  deriveUniqueUsernameFromPhone,
} from "@/lib/username";
import { requireGuru, requireGuruAdmin } from "@/lib/auth";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { generateSecurePassword } from "@/lib/password";
import { sendEmail, buildKredensialGuruEmail } from "@/lib/email";
import { sendKredensialGuruWhatsapp } from "@/lib/whatsapp";
import {
  emailInternalAkun,
  formatNoHpTampil,
  normalisasiEmail,
  normalisasiNoHp,
} from "@/lib/kontak";
import { guruCocokKelas } from "@/lib/guru-kelas-gender";
import {
  createAkunGuruSchema,
  updateAkunGuruSchema,
  type CreateAkunGuruValues,
  type UpdateAkunGuruValues,
} from "@/lib/validations/guru";
import type { ActionResponse } from "@/types";
import { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";

// ========================================================
// 1. CRUD AKUN GURU
// ========================================================

/**
 * Membuat akun guru baru.
 * Hanya bisa dipanggil oleh guru admin (requireGuruAdmin).
 * - Generate password random aman
 * - Buat user di Supabase Auth (email_confirm: true)
 * - Set mustChangePassword: true
 * - Buat record Guru terkait
 * - Kirim kredensial via email
 */
export async function createAkunGuru(
  payload: CreateAkunGuruValues,
): Promise<ActionResponse<{ userId: string }>> {
  try {
    await requireGuruAdmin();

    const validated = createAkunGuruSchema.safeParse(payload);
    if (!validated.success) {
      return {
        success: false,
        message: "Data guru tidak valid",
        errors: validated.error.flatten().fieldErrors,
      };
    }

    const { nama, nip, jabatan, jenisKelamin, isAdmin } = validated.data;

    // Kontak guru: cukup salah satu (email atau No. HP/WA), boleh keduanya.
    // Nilainya disimpan kanonik supaya login lewat nomor HP selalu menemukan
    // akun yang sama, apa pun format yang diketik admin (0812… / +62 812…).
    const email = normalisasiEmail(validated.data.email) || null;
    const noHp = normalisasiNoHp(validated.data.noHp) || null;

    // Supabase Auth tetap butuh identitas berbentuk email. Guru tanpa email
    // memakai alamat internal yang tidak pernah dikirimi pesan; login-nya
    // lewat nomor HP sebagai username (lihat src/actions/auth.ts).
    let emailAkun = email;
    if (!emailAkun) {
      const dasar = emailInternalAkun("guru", nama);
      emailAkun = dasar;
      let suffix = 2;
      while (
        await prisma.user.findFirst({
          where: { email: emailAkun },
          select: { id: true },
        })
      ) {
        emailAkun = dasar.replace("@", `${suffix}@`);
        suffix += 1;
      }
    }

    const identitasLogin = email ?? formatNoHpTampil(noHp);

    // Cek duplikasi email untuk role yang sama
    if (email) {
      const existingEmail = await prisma.user.findFirst({
        where: { email, role: Role.GURU },
      });
      if (existingEmail) {
        return {
          success: false,
          message: "Email sudah terdaftar untuk role Guru",
        };
      }
    }

    // Satu nomor HP hanya boleh menunjuk satu akun guru: login memakai nomor,
    // jadi nomor ganda membuat pemiliknya tidak bisa dipastikan.
    if (noHp) {
      const existingNoHp = await prisma.guru.findFirst({
        where: { noHp, deleted_at: null },
        select: { user: { select: { nama: true } } },
      });
      if (existingNoHp) {
        return {
          success: false,
          message: `No. HP/WhatsApp sudah dipakai guru lain (${existingNoHp.user.nama})`,
        };
      }
    }

    // Cek duplikasi NIP jika diisi
    if (nip) {
      const existingNip = await prisma.guru.findUnique({ where: { nip } });
      if (existingNip) {
        return { success: false, message: "NIP sudah terdaftar dalam sistem" };
      }
    }

    // Auto-tugaskan guru baru (non-admin) ke semua mapel aktif di semua kelas aktif,
    // agar langsung bisa memakai semua fitur (tugas, materi, ujian).
    // Jika gender guru diisi, kelas yang ditugaskan difilter hanya yang sesuai gender
    // (Ikhwan → kelas Ikhwan/Campuran, Akhwat → kelas Akhwat/Campuran).
    // Untuk guru admin tidak perlu — hak isAdmin sudah membuka akses semua kelas & mapel.
    let penugasanDefault: Array<{ kelasId: string; mataPelajaranId: string }> =
      [];
    if (!isAdmin) {
      const [mapelAktif, kelasAktif] = await Promise.all([
        prisma.mataPelajaran.findMany({
          where: { aktif: true },
          select: { id: true },
        }),
        prisma.kelas.findMany({
          where: { aktif: true },
          select: { id: true, jenisKelamin: true },
        }),
      ]);
      const kelasTerfilter = kelasAktif.filter((k) =>
        guruCocokKelas(jenisKelamin ?? null, k.jenisKelamin),
      );
      penugasanDefault = mapelAktif.flatMap((m) =>
        kelasTerfilter.map((k) => ({ kelasId: k.id, mataPelajaranId: m.id })),
      );
    }

    // Generate password random aman
    const password = generateSecurePassword(14);

    // Buat user di Supabase Auth
    const supabaseAdmin = createSupabaseAdmin();
    let authId: string;
    let authUserBaruDibuat = false;

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email: emailAkun,
        password,
        email_confirm: true, // Langsung verified
        user_metadata: {
          nama,
          role: "GURU",
        },
      });

    if (authError) {
      if (authError.message.includes("already been registered")) {
        // Email ini sudah punya akun Supabase Auth (dari role lain).
        // REUSE authId supaya identitas login tetap sama.
        const { data: existingUsers } =
          await supabaseAdmin.auth.admin.listUsers({
            perPage: 1000,
          });
        const matched = existingUsers.users.find((u) => u.email === emailAkun);
        if (!matched)
          throw new Error("Gagal memetakan akun auth guru yang sudah ada");
        authId = matched.id;
      } else {
        console.error("Supabase auth error:", authError);
        return {
          success: false,
          message: `Gagal membuat akun auth: ${authError.message}`,
        };
      }
    } else {
      authId = authData.user!.id;
      authUserBaruDibuat = true;
    }

    // Buat record User + Guru dalam transaction
    let result: { userId: string; guruId: string };
    try {
      result = await prisma.$transaction(
        async (tx) => {
          const user = await tx.user.create({
            data: {
              email: emailAkun,
              // Tanpa email: username = nomor HP kanonik → login via HP.
              username: email
                ? await deriveUniqueUsername(tx, email)
                : await deriveUniqueUsernameFromPhone(tx, noHp!),
              nama,
              role: "GURU",
              authId,
              mustChangePassword: true,
              aktif: true,
              isAdmin: isAdmin ?? false,
            },
          });

          const guru = await tx.guru.create({
            data: {
              userId: user.id,
              nip: nip || null,
              jabatan: jabatan || null,
              noHp: noHp || null,
              jenisKelamin: jenisKelamin ?? null,
            },
          });

          // Tugaskan otomatis ke semua mapel aktif di semua kelas aktif
          if (penugasanDefault.length > 0) {
            await tx.guruKelas.createMany({
              data: penugasanDefault.map((p) => ({
                guruId: guru.id,
                kelasId: p.kelasId,
                mataPelajaranId: p.mataPelajaranId,
              })),
              skipDuplicates: true,
            });
          }

          return { userId: user.id, guruId: guru.id };
        },
        { timeout: 10000, maxWait: 3000 },
      );
    } catch (txError) {
      // Rollback: hapus auth user baru jika transaction gagal
      if (authUserBaruDibuat) {
        await supabaseAdmin.auth.admin
          .deleteUser(authId)
          .catch((cleanupErr) => {
            console.error(
              "Gagal cleanup auth user setelah transaction gagal:",
              cleanupErr,
            );
          });
      }
      throw txError;
    }

    // Kirim kredensial KE DUA KANAL SEKALIGUS (paralel) bila keduanya tersedia.
    // Akun SUDAH tercommit — kegagalan sebagian tidak membatalkan akun, hanya
    // dilaporkan apa adanya (tanpa password di log).
    const tugasKredensial: Array<Promise<void>> = [];
    const kanalTerkirimSet = new Set<"whatsapp" | "email">();
    const errorNotifikasi: string[] = [];

    if (noHp) {
      tugasKredensial.push(
        sendKredensialGuruWhatsapp({
          noHp,
          nama,
          identitasLogin,
          email: email ?? undefined,
          password,
          // Satu akun guru hanya dikirimi satu kali, walau action diulang.
          idempotencyKey: `wa-kredensial-guru:${result.userId}`,
        })
          .then((hasilWa) => {
            if (hasilWa.success) {
              kanalTerkirimSet.add("whatsapp");
            } else {
              errorNotifikasi.push(`WhatsApp: ${hasilWa.error}`);
              console.error("WhatsApp kredensial guru gagal dikirim:", hasilWa.error);
            }
          })
          .catch((err) => {
            errorNotifikasi.push(
              `WhatsApp: ${err instanceof Error ? err.message : "gagal dikirim"}`,
            );
            console.error("Gagal mengirim WhatsApp kredensial guru:", err);
          }),
      );
    }

    if (email) {
      tugasKredensial.push(
        sendEmail({
          to: email,
          subject: "Akun Guru Baru — Anshorussunnah",
          html: buildKredensialGuruEmail({
            nama,
            email,
            password,
          }),
        })
          .then((hasilEmail) => {
            if (hasilEmail.success) {
              kanalTerkirimSet.add("email");
            } else {
              errorNotifikasi.push(`Email: ${hasilEmail.error}`);
              console.error("Email kredensial guru gagal dikirim:", hasilEmail.error);
            }
          })
          .catch((err) => {
            errorNotifikasi.push(
              `Email: ${err instanceof Error ? err.message : "gagal dikirim"}`,
            );
            console.error("Gagal mengirim email kredensial guru:", err);
          }),
      );
    }

    if (tugasKredensial.length > 0) {
      await Promise.allSettled(tugasKredensial);
    }

    revalidatePath("/dashboard/guru");
    const infoPenugasan =
      !isAdmin && penugasanDefault.length > 0
        ? ` Guru otomatis ditugaskan ke mapel aktif di kelas aktif yang sesuai gender guru (${jenisKelamin ? (jenisKelamin === "LAKI_LAKI" ? "Ikhwan" : "Akhwat") : "semua gender"}).`
        : "";
    const kanalTerkirimList = Array.from(kanalTerkirimSet);
    const labelKanal = kanalTerkirimList.length === 0
      ? null
      : kanalTerkirimList.length === 1
        ? (kanalTerkirimList[0] === "whatsapp" ? "WhatsApp" : "email")
        : "WhatsApp dan email";
    return {
      success: true,
      message:
        `Akun guru "${nama}" berhasil dibuat. ` +
        (kanalTerkirimList.length > 0
          ? `Kredensial terkirim via ${labelKanal}${kanalTerkirimList.includes("whatsapp") && noHp ? ` ke WhatsApp ${formatNoHpTampil(noHp)}` : ""}${kanalTerkirimList.includes("email") && email ? (kanalTerkirimList.includes("whatsapp") ? ` dan ke ${email}` : ` ke ${email}`) : ""}.`
          : `Kredensial belum berhasil dikirim${errorNotifikasi.length > 0 ? ` (${errorNotifikasi.join("; ")})` : ""} — sampaikan kredensial untuk ${identitasLogin} secara manual.`) +
        infoPenugasan,
      data: { userId: result.userId },
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Gagal membuat akun guru",
    };
  }
}

/**
 * Update data profil guru (nama, NIP, jabatan, noHp).
 */
export async function updateAkunGuru(
  userId: string,
  payload: UpdateAkunGuruValues,
): Promise<ActionResponse> {
  try {
    const currentUser = await requireGuru();

    // Otorisasi: hanya boleh edit profil sendiri atau guru admin boleh edit siapa saja
    if (currentUser.id !== userId && !currentUser.isAdmin) {
      return {
        success: false,
        message: "Akses ditolak: Anda hanya bisa mengedit profil sendiri",
      };
    }

    const validated = updateAkunGuruSchema.safeParse(payload);
    if (!validated.success) {
      return {
        success: false,
        message: "Data update tidak valid",
        errors: validated.error.flatten().fieldErrors,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { guru: true },
    });

    if (!user || user.role !== "GURU") {
      return { success: false, message: "Akun guru tidak ditemukan" };
    }

    if (!user.guru) {
      return { success: false, message: "Profil guru tidak ditemukan" };
    }

    // Nomor HP harus unik antar-guru: login menerima nomor HP, jadi nomor
    // ganda membuat pemilik akun tidak bisa dipastikan.
    const noHpBaru =
      validated.data.noHp !== undefined
        ? normalisasiNoHp(validated.data.noHp) || null
        : undefined
    if (noHpBaru && noHpBaru !== user.guru.noHp) {
      const pemakaiNoHp = await prisma.guru.findFirst({
        where: { noHp: noHpBaru, deleted_at: null, id: { not: user.guru.id } },
        select: { user: { select: { nama: true } } },
      })
      if (pemakaiNoHp) {
        return {
          success: false,
          message: `No. HP/WhatsApp sudah dipakai guru lain (${pemakaiNoHp.user.nama})`,
        }
      }
    }

    // Cek duplikasi NIP jika diubah
    if (validated.data.nip && validated.data.nip !== user.guru.nip) {
      const existingNip = await prisma.guru.findUnique({
        where: { nip: validated.data.nip },
      });
      if (existingNip) {
        return {
          success: false,
          message: "NIP sudah digunakan oleh guru lain",
        };
      }
    }

    await prisma.$transaction(
      async (tx) => {
        // Update nama di User jika diubah
        if (validated.data.nama) {
          await tx.user.update({
            where: { id: userId },
            data: { nama: validated.data.nama },
          });
        }

        // Update data Guru
        await tx.guru.update({
          where: { id: user.guru!.id },
          data: {
            nip:
              validated.data.nip !== undefined ? validated.data.nip : undefined,
            jabatan:
              validated.data.jabatan !== undefined
                ? validated.data.jabatan
                : undefined,
            // Simpan kanonik (62…) agar login lewat nomor HP menemukan akun
            // yang sama, apa pun format yang diketik admin.
            noHp:
              validated.data.noHp !== undefined
                ? normalisasiNoHp(validated.data.noHp) || null
                : undefined,
            jenisKelamin:
              validated.data.jenisKelamin !== undefined
                ? validated.data.jenisKelamin
                : undefined,
          },
        });
      },
      { timeout: 10000, maxWait: 3000 },
    );

    revalidatePath("/dashboard/guru");
    return { success: true, message: "Data guru berhasil diperbarui" };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Gagal memperbarui data guru",
    };
  }
}

/**
 * Nonaktifkan akun guru (soft-delete via field aktif di User).
 * Tidak hard delete agar data historis tetap tersimpan.
 * Juga melakukan ban di Supabase Auth agar login benar-benar diblokir.
 */
export async function nonaktifkanAkunGuru(
  userId: string,
): Promise<ActionResponse> {
  try {
    await requireGuruAdmin();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { guru: true },
    });

    if (!user || user.role !== "GURU") {
      return { success: false, message: "Akun guru tidak ditemukan" };
    }

    if (!user.aktif) {
      return { success: false, message: "Akun guru sudah nonaktif" };
    }

    // Nonaktifkan user di Supabase Auth juga
    // ban_duration "876000h" = 100 tahun = effectively permanent ban
    const supabaseAdmin = createSupabaseAdmin();
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      user.authId,
      { ban_duration: "876000h" },
    );

    if (authError) {
      console.error("Supabase auth ban error:", authError);
      // Lanjutkan meskipun gagal di Supabase — tetap nonaktifkan di DB
    }

    await prisma.user.update({
      where: { id: userId },
      data: { aktif: false },
    });

    revalidatePath("/dashboard/guru");
    return {
      success: true,
      message: `Akun guru "${user.nama}" berhasil dinonaktifkan`,
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Gagal menonaktifkan akun guru",
    };
  }
}

/**
 * Mengaktifkan kembali akun guru yang sebelumnya dinonaktifkan.
 * Mencabut ban di Supabase Auth dan mengembalikan field aktif: true.
 */
export async function aktifkanKembaliAkunGuru(
  userId: string,
): Promise<ActionResponse> {
  try {
    await requireGuruAdmin();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { guru: true },
    });

    if (!user || user.role !== "GURU") {
      return { success: false, message: "Akun guru tidak ditemukan" };
    }

    if (user.aktif) {
      return { success: false, message: "Akun guru sudah aktif" };
    }

    // Cabut ban di Supabase Auth
    const supabaseAdmin = createSupabaseAdmin();
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      user.authId,
      { ban_duration: "none" },
    );

    if (authError) {
      console.error("Supabase auth unban error:", authError);
      // Lanjutkan meskipun gagal di Supabase — tetap aktifkan di DB
    }

    await prisma.user.update({
      where: { id: userId },
      data: { aktif: true },
    });

    revalidatePath("/dashboard/guru");
    return {
      success: true,
      message: `Akun guru "${user.nama}" berhasil diaktifkan kembali`,
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Gagal mengaktifkan kembali akun guru",
    };
  }
}

/**
 * Mengubah status admin guru (promote/demote).
 * Hanya bisa dipanggil oleh guru admin (requireGuruAdmin).
 */
export async function setGuruAdmin(
  userId: string,
  isAdmin: boolean,
): Promise<ActionResponse> {
  try {
    await requireGuruAdmin();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { guru: true },
    });

    if (!user || user.role !== "GURU") {
      return { success: false, message: "Akun guru tidak ditemukan" };
    }

    // Tidak boleh mengubah status admin diri sendiri
    const currentUser = await requireGuruAdmin();
    if (currentUser.id === userId) {
      return {
        success: false,
        message: "Tidak dapat mengubah status admin diri sendiri",
      };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { isAdmin },
    });

    const action = isAdmin ? "diangkat menjadi admin" : "diturunkan dari admin";
    revalidatePath("/dashboard/guru");
    return {
      success: true,
      message: `Guru "${user.nama}" berhasil ${action}`,
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Gagal mengubah status admin guru",
    };
  }
}

/**
 * Menghapus akun guru secara permanen (hard delete).
 * Benar-benar dihapus dari database (User + Guru + relasi yang ikut cascade)
 * sekaligus dari Supabase Auth agar tidak bisa login lagi.
 *
 * Hanya bisa dipanggil oleh guru admin (requireGuruAdmin).
 * Tidak memperbolehkan admin menghapus akun sendiri.
 *
 * Diblokir jika guru masih terhubung dengan data penting yang sebaiknya
 * dipertahankan (wali kelas, catatan rapor, pembina ekskul, atau data yang
 * ia buat). Untuk kasus seperti itu, gunakan fitur "Nonaktifkan" agar data
 * historis tetap tersimpan.
 */
export async function hapusAkunGuruPermanent(
  userId: string,
): Promise<ActionResponse> {
  try {
    const currentUser = await requireGuruAdmin();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        guru: {
          include: {
            _count: {
              select: {
                waliKelas: true,
                catatanRapor: true,
                ekskulDibina: true,
              },
            },
          },
        },
        _count: {
          select: {
            ujianDibuat: true,
            tugasDibuat: true,
            materiDiunggah: true,
            absensiDiinput: true,
            nilaiRaporDiinput: true,
            catatanRaporDibuat: true,
            transaksiDibuat: true,
            transaksiDibatalkan: true,
            pembayaranDikonfirmasi: true,
            verifikasiPendaftaran: true,
            verifikasiEmailManual: true,
          },
        },
      },
    });

    if (!user || user.role !== Role.GURU) {
      return { success: false, message: "Akun guru tidak ditemukan" };
    }

    if (!user.guru) {
      return { success: false, message: "Data guru tidak ditemukan" };
    }

    if (currentUser.id === userId) {
      return {
        success: false,
        message: "Tidak dapat menghapus akun diri sendiri",
      };
    }

    const permintaanHapusDitolak: string[] = [];

    if (user.guru._count.waliKelas > 0) {
      permintaanHapusDitolak.push("menjadi wali kelas");
    }
    if (user.guru._count.catatanRapor > 0) {
      permintaanHapusDitolak.push("memiliki catatan rapor");
    }
    if (user.guru._count.ekskulDibina > 0) {
      permintaanHapusDitolak.push("membina ekstrakurikuler");
    }
    if (user._count.ujianDibuat > 0) {
      permintaanHapusDitolak.push("membuat ujian");
    }
    if (user._count.tugasDibuat > 0) {
      permintaanHapusDitolak.push("membuat tugas");
    }
    if (user._count.materiDiunggah > 0) {
      permintaanHapusDitolak.push("mengunggah materi");
    }
    if (user._count.absensiDiinput > 0) {
      permintaanHapusDitolak.push("mengisi absensi");
    }
    if (user._count.nilaiRaporDiinput > 0) {
      permintaanHapusDitolak.push("menginput nilai rapor");
    }
    if (user._count.catatanRaporDibuat > 0) {
      permintaanHapusDitolak.push("menginput catatan rapor");
    }
    if (
      user._count.transaksiDibuat > 0 ||
      user._count.transaksiDibatalkan > 0
    ) {
      permintaanHapusDitolak.push("memproses transaksi keuangan");
    }
    if (user._count.pembayaranDikonfirmasi > 0) {
      permintaanHapusDitolak.push("mengkonfirmasi pembayaran");
    }
    if (user._count.verifikasiPendaftaran > 0) {
      permintaanHapusDitolak.push("memverifikasi pendaftaran");
    }
    // Jejak verifikasi email manual menunjuk ke User lewat FK, jadi guru yang
    // pernah melakukan verifikasi manual tidak boleh dihapus permanen —
    // accountable-nya ikut hilang. "Nonaktifkan" tetap tersedia.
    if (user._count.verifikasiEmailManual > 0) {
      permintaanHapusDitolak.push("melakukan verifikasi email manual");
    }

    if (permintaanHapusDitolak.length > 0) {
      return {
        success: false,
        message: `Tidak dapat menghapus guru "${user.nama}" secara permanen karena masih memiliki riwayat: ${permintaanHapusDitolak.join(", ")}. Gunakan fitur "Nonaktifkan" untuk menonaktifkan akun tanpa menghapus data historis.`,
      };
    }

    // Hapus Supabase Auth hanya jika authId tidak dipakai role lain (multi-role)
    const otherUsersWithAuth = await prisma.user.count({
      where: { authId: user.authId, id: { not: user.id } },
    });

    if (otherUsersWithAuth === 0) {
      const supabaseAdmin = createSupabaseAdmin();
      const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(
        user.authId,
      );
      if (authError) {
        console.error("Supabase auth delete user error:", authError);
      }
    }

    // Hapus User -> cascade ke Guru, GuruKelas, dll
    await prisma.user.delete({ where: { id: user.id } });

    revalidatePath("/dashboard/guru");
    return {
      success: true,
      message: `Akun guru "${user.nama}" berhasil dihapus secara permanen.`,
    };
  } catch (error: unknown) {
    console.error("Error hapus guru:", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Gagal menghapus akun guru",
    };
  }
}

/**
 * Selector guru dengan field MINIMAL tanpa PII sensitif.
 * Dipakai guru biasa untuk memilih pengajar/wali kelas — tidak boleh
 * mengekspos email, nomor telepon, isAdmin, atau status password guru lain.
 */
export async function getDaftarGuru(): Promise<ActionResponse> {
  try {
    await requireGuru();

    const guruList = await prisma.guru.findMany({
      where: { deleted_at: null },
      include: {
        user: {
          select: {
            id: true,
            nama: true,
            aktif: true,
          },
        },
        waliKelas: {
          select: { nama: true },
        },
        mengajar: {
          select: {
            kelas: { select: { nama: true } },
            mataPelajaran: { select: { id: true, kode: true, nama: true } },
          },
        },
      },
      orderBy: { user: { nama: "asc" } },
    });

    const formatted = guruList.map((g) => ({
      id: g.id,
      userId: g.user.id,
      nama: g.user.nama,
      nip: g.nip,
      jabatan: g.jabatan,
      jenisKelamin: g.jenisKelamin,
      aktif: g.user.aktif,
      waliKelas: g.waliKelas.map((k) => k.nama),
      mengajar: g.mengajar.map((m) => ({
        kelas: m.kelas?.nama ?? null,
        mapelId: m.mataPelajaran?.id ?? null,
        mapelKode: m.mataPelajaran?.kode ?? null,
        mapelNama: m.mataPelajaran?.nama ?? null,
      })),
      jumlahMengajar: g.mengajar.length,
    }));

    return {
      success: true,
      message: "Daftar guru berhasil dimuat",
      data: formatted,
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Gagal memuat daftar guru",
    };
  }
}

/**
 * Daftar lengkap guru DENGAN PII (email, noHp, isAdmin, mustChangePassword).
 * HANYA untuk admin berwenang (SUPER_ADMIN / ADMIN_AKADEMIK / GURU+isAdmin).
 */
export async function getDaftarGuruLengkap(): Promise<ActionResponse> {
  try {
    await requireGuruAdmin();

    const guruList = await prisma.guru.findMany({
      where: { deleted_at: null },
      include: {
        user: {
          select: {
            id: true,
            nama: true,
            email: true,
            aktif: true,
            isAdmin: true,
            mustChangePassword: true,
            createdAt: true,
          },
        },
        waliKelas: {
          select: { nama: true },
        },
        mengajar: {
          select: {
            kelas: { select: { nama: true } },
            mataPelajaran: true,
          },
        },
      },
      orderBy: { user: { nama: "asc" } },
    });

    const formatted = guruList.map((g) => ({
      id: g.id,
      userId: g.user.id,
      nama: g.user.nama,
      email: g.user.email,
      nip: g.nip,
      jabatan: g.jabatan,
      noHp: g.noHp,
      jenisKelamin: g.jenisKelamin,
      aktif: g.user.aktif,
      isAdmin: g.user.isAdmin,
      mustChangePassword: g.user.mustChangePassword,
      createdAt: g.user.createdAt,
      waliKelas: g.waliKelas.map((k) => k.nama),
      jumlahMengajar: g.mengajar.length,
    }));

    return {
      success: true,
      message: "Daftar guru berhasil dimuat",
      data: formatted,
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Gagal memuat daftar guru",
    };
  }
}
