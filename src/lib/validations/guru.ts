// src/lib/validations/guru.ts

import { z } from "zod"
import { emailValid, nomorHpValid } from "@/lib/kontak"

// ============================================
// CRUD AKUN GURU
// ============================================

/**
 * Pendaftaran guru oleh admin: cukup isi EMAIL atau No. HP/WhatsApp (boleh
 * keduanya). Notifikasi kredensial diutamakan lewat WhatsApp, jadi nomor HP
 * sangat disarankan — tapi guru yang hanya punya email tetap bisa dibuat.
 *
 * Validasi bentuk dilakukan di sini supaya nomor yang tersimpan selalu bentuk
 * kanonik `62…` (lihat src/lib/kontak.ts) dan lookup login via nomor HP konsisten.
 */
export const createAkunGuruSchema = z
  .object({
    nama: z.string().min(2, "Nama guru minimal 2 karakter").max(100),
    email: z.string().trim().optional().or(z.literal("")),
    nip: z.string().max(30, "NIP maksimal 30 karakter").optional(),
    jabatan: z.string().max(100, "Jabatan maksimal 100 karakter").optional(),
    noHp: z.string().trim().max(20, "Nomor HP maksimal 20 karakter").optional().or(z.literal("")),
    jenisKelamin: z
      .enum(["LAKI_LAKI", "PEREMPUAN", ""])
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    isAdmin: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    const email = (data.email ?? "").trim()
    const noHp = (data.noHp ?? "").trim()

    if (!email && !noHp) {
      const pesan =
        "Isi minimal salah satu: email atau No. HP/WhatsApp guru"
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: pesan, path: ["email"] })
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: pesan, path: ["noHp"] })
    }

    if (email && !emailValid(email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Format email tidak valid",
        path: ["email"],
      })
    }

    if (noHp && !nomorHpValid(noHp)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "No. HP/WhatsApp tidak valid (contoh: 081234567890)",
        path: ["noHp"],
      })
    }
  })

export type CreateAkunGuruValues = z.infer<typeof createAkunGuruSchema>

export const updateAkunGuruSchema = z.object({
  nama: z.string().min(2, "Nama guru minimal 2 karakter").max(100).optional(),
  nip: z.string().max(30, "NIP maksimal 30 karakter").optional().nullable(),
  jabatan: z.string().max(100, "Jabatan maksimal 100 karakter").optional().nullable(),
  noHp: z
    .string()
    .trim()
    .max(20, "Nomor HP maksimal 20 karakter")
    .optional()
    .nullable()
    .refine(
      (val) => !val || nomorHpValid(val),
      "No. HP/WhatsApp tidak valid (contoh: 081234567890)"
    ),
  jenisKelamin: z
    .enum(["LAKI_LAKI", "PEREMPUAN", ""])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
})

export type UpdateAkunGuruValues = z.infer<typeof updateAkunGuruSchema>

// ============================================
// CRUD PENUGASAN GURU KE KELAS
// ============================================

export const assignGuruKeKelasSchema = z.object({
  guruId: z.string().min(1, "Guru wajib dipilih"),
  kelasId: z.string().min(1, "Kelas wajib dipilih"),
  mataPelajaran: z.string().trim().min(2, "Mata pelajaran wajib diisi").max(100),
})

export type AssignGuruKeKelasValues = z.infer<typeof assignGuruKeKelasSchema>
