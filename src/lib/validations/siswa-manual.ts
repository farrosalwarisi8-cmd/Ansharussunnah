// src/lib/validations/siswa-manual.ts

import { z } from "zod"
import { emailValid, nomorHpValid } from "@/lib/kontak"

/**
 * Schema untuk input siswa manual oleh admin.
 * Reuse base fields dari pendaftaranSchema + field tambahan:
 * - kelasId (wajib, karena siswa langsung masuk kelas)
 * - emailSiswa (opsional, jika kosong generate dari nama)
 * - namaSiswa (alias namaLengkap, wajib)
 * - passwordManual (opsional, jika kosong sistem generate random)
 * - namaOrangTua, emailOrangTua, noHpOrangTua (wajib untuk akun orang tua)
 */
export const siswaManualSchema = z
  .object({
    // Data Siswa
    namaLengkap: z
      .string()
      .min(3, "Nama lengkap minimal 3 karakter")
      .max(100, "Nama lengkap maksimal 100 karakter"),
    emailSiswa: z
      .string()
      .email("Format email tidak valid")
      .optional()
      .or(z.literal("")),
    nisn: z
      .string()
      .optional()
      .refine(
        (val) => !val || /^\d{10}$/.test(val),
        "NISN harus 10 digit angka"
      ),
    nis: z
      .string()
      .optional(),
    tempatLahir: z
      .string()
      .min(2, "Tempat lahir minimal 2 karakter"),
    tanggalLahir: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), "Tanggal lahir tidak valid"),
    jenisKelamin: z.enum(["LAKI_LAKI", "PEREMPUAN"], {
      errorMap: () => ({ message: "Pilih jenis kelamin" }),
    }),
    agama: z
      .string()
      .optional()
      .refine(
        (val) =>
          !val ||
          ["Islam", "Kristen Protestan", "Katolik", "Hindu", "Buddha", "Konghucu"].includes(val),
        "Pilih agama yang valid"
      ),
    alamatSiswa: z
      .string()
      .min(10, "Alamat minimal 10 karakter"),
    noHpSiswa: z
      .string()
      .optional()
      .refine(
        (val) => !val || (/^\d{10,15}$/.test(val) && /^[0-9+]+$/.test(val)),
        "No HP siswa harus 10-15 digit angka"
      ),

    // Data Orang Tua
    namaOrangTua: z
      .string()
      .min(3, "Nama orang tua minimal 3 karakter"),
    // Kontak wali pada pendaftaran manual: cukup salah satu — email ATAU
    // No. HP/WhatsApp — dan keduanya boleh diisi. WhatsApp adalah kanal
    // kredensial utama, jadi nomor HP disarankan.
    emailOrangTua: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine((val) => !val || emailValid(val), "Format email tidak valid"),
    noHpOrangTua: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .refine(
        (val) => !val || nomorHpValid(val),
        "No. HP/WhatsApp tidak valid (contoh: 081234567890)"
      ),
    alamatOrangTua: z
      .string()
      .optional(),

    // Data Ayah Kandung
    namaAyahKandung: z.string().optional(),
    statusAyahKandung: z
      .enum(["MASIH_HIDUP", "SUDAH_MENINGGAL", "TIDAK_DIKETAHUI"])
      .optional(),
    nikAyah: z.string().optional(),

    // Data Ibu Kandung
    namaIbuKandung: z.string().optional(),
    statusIbuKandung: z
      .enum(["MASIH_HIDUP", "SUDAH_MENINGGAL", "TIDAK_DIKETAHUI"])
      .optional(),
    nikIbu: z.string().optional(),

    // Data Wali
    statusWali: z
      .enum(["SAMA_DENGAN_AYAH", "SAMA_DENGAN_IBU", "LAINNYA"])
      .optional(),
    namaWali: z.string().optional(),

    // Kewarganegaraan
    kewarganegaraan: z.enum(["WNI", "WNA"]).optional(),
    kitas: z.string().optional(),
    asalNegara: z.string().optional(),

    // Kelas (wajib untuk siswa manual)
    kelasId: z
      .string()
      .min(1, "Pilih kelas tujuan"),

    // Password
    passwordManual: z
      .string()
      .optional()
      .refine(
        (val) => !val || val.length >= 8,
        "Password manual minimal 8 karakter"
      ),
  })
  .superRefine((data, ctx) => {
    const kewarganegaraan = data.kewarganegaraan || "WNI"

    // Wali harus punya minimal SATU kontak yang bisa dihubungi.
    const punyaEmail = (data.emailOrangTua ?? "").trim().length > 0
    const punyaNoHp = (data.noHpOrangTua ?? "").trim().length > 0
    if (!punyaEmail && !punyaNoHp) {
      const pesan =
        "Isi minimal salah satu: No. HP/WhatsApp (disarankan) atau email orang tua"
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: pesan,
        path: ["noHpOrangTua"],
      })
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: pesan,
        path: ["emailOrangTua"],
      })
    }

    // Validasi NIK Ayah: wajib diisi 16 digit jika status = MASIH_HIDUP dan WNI
    if (data.statusAyahKandung === "MASIH_HIDUP" && kewarganegaraan === "WNI") {
      if (!data.nikAyah) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "NIK Ayah wajib diisi jika ayah masih hidup dan WNI",
          path: ["nikAyah"],
        })
      } else if (!/^\d{16}$/.test(data.nikAyah)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "NIK Ayah harus 16 digit angka",
          path: ["nikAyah"],
        })
      }
    }

    // Validasi NIK Ibu: wajib diisi 16 digit jika status = MASIH_HIDUP dan WNI
    if (data.statusIbuKandung === "MASIH_HIDUP" && kewarganegaraan === "WNI") {
      if (!data.nikIbu) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "NIK Ibu wajib diisi jika ibu masih hidup dan WNI",
          path: ["nikIbu"],
        })
      } else if (!/^\d{16}$/.test(data.nikIbu)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "NIK Ibu harus 16 digit angka",
          path: ["nikIbu"],
        })
      }
    }

    // Validasi Wali: nama wali wajib diisi jika status = LAINNYA
    if (data.statusWali === "LAINNYA") {
      if (!data.namaWali || data.namaWali.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nama wali wajib diisi minimal 3 karakter jika status wali = Lainnya",
          path: ["namaWali"],
        })
      }
    }

    // Validasi WNA: kitas wajib diisi
    if (kewarganegaraan === "WNA") {
      if (!data.kitas || data.kitas.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "KITAS wajib diisi jika kewarganegaraan WNA",
          path: ["kitas"],
        })
      }

      // asalNegara wajib diisi, hanya huruf, spasi, dan tanda hubung
      if (!data.asalNegara || data.asalNegara.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Asal negara wajib diisi jika kewarganegaraan WNA",
          path: ["asalNegara"],
        })
      } else if (!/^[a-zA-Z\s-]+$/.test(data.asalNegara)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Asal negara hanya boleh berisi huruf, spasi, dan tanda hubung",
          path: ["asalNegara"],
        })
      }
    }
  })

export type SiswaManualFormValues = z.infer<typeof siswaManualSchema>

/**
 * Schema untuk update akun siswa oleh admin/guru:
 * - username: nama pengguna (login alias) yang tersimpan di DB
 * - email: email login (sinkron ke Supabase Auth)
 * - password: password baru (sinkron ke Supabase Auth + disimpan di DB)
 */
export const updateAkunSiswaSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter")
      .max(50, "Username maksimal 50 karakter")
      .regex(
        /^[a-z0-9._-]+$/,
        "Username hanya boleh berisi huruf kecil, angka, titik, strip, dan underscore"
      )
      .optional()
      .or(z.literal("")),
    email: z
      .string()
      .email("Format email tidak valid")
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .optional()
      .refine(
        (val) => !val || val.length >= 6,
        "Password minimal 6 karakter"
      ),
  })
  .refine(
    (data) => data.username || data.email || data.password,
    "Minimal satu kolom harus diisi"
  )

export type UpdateAkunSiswaValues = z.infer<typeof updateAkunSiswaSchema>

/**
 * Schema untuk membuat akun orang tua BARU dari dialog "Tautkan Orang Tua"
 * (Kelola Siswa). Hanya data kontak minimal — sisanya dilengkapi orang tua
 * sendiri saat login. No HP & alamat opsional agar tautan darurat (kasus
 * data hilang) tidak terhambat; keduanya bisa dilengkapi belakangan.
 */
export const tambahOrangTuaSchema = z.object({
  nama: z
    .string()
    .trim()
    .min(3, "Nama orang tua minimal 3 karakter")
    .max(100, "Nama orang tua maksimal 100 karakter"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid")
    .max(254, "Email terlalu panjang"),
  noHp: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || (/^\d{10,15}$/.test(val) && /^[0-9+]+$/.test(val)),
      "No HP harus 10-15 digit angka"
    ),
  alamat: z.string().trim().max(255, "Alamat terlalu panjang").optional(),
})

export type TambahOrangTuaValues = z.infer<typeof tambahOrangTuaSchema>

/**
 * Schema untuk melengkapi/mengedit data riwayat siswa dari halaman Kelola
 * Siswa (gender, kelas, NISN, NIS).
 *
 * Konteks: data hasil pemulihan insiden 2026-10-02 kehilangan gender, kelas,
 * dan NISN/NIS — sehingga ketiganya justru field utama yang harus dilengkapi
 * admin. `jenisKelamin` WAJIB karena kolomnya penentu kecocokan kelas & filter
 * konten (ujian/materi khusus gender).
 */
export const updateDataSiswaSchema = z
  .object({
    jenisKelamin: z.enum(["LAKI_LAKI", "PEREMPUAN"], {
      errorMap: () => ({ message: "Pilih jenis kelamin" }),
    }),
    // "" = siswa belum punya kelas; undefined = tidak diubah.
    kelasId: z.string().optional(),
    nisn: z
      .string()
      .optional()
      .refine((val) => !val || /^\d{10}$/.test(val), "NISN harus 10 digit angka"),
    nis: z.string().optional(),
  })

export type UpdateDataSiswaValues = z.infer<typeof updateDataSiswaSchema>
