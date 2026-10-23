// src/lib/notifikasi-wali.test.ts

import { describe, expect, it, vi } from "vitest"
import { kirimNotifikasiWali } from "@/lib/notifikasi-wali"

describe("kirimNotifikasiWali — WhatsApp utama, email cadangan", () => {
  it("memakai WhatsApp dan TIDAK mengirim email bila WA berhasil", async () => {
    const kirimWhatsapp = vi.fn().mockResolvedValue({ success: true })
    const kirimEmail = vi.fn().mockResolvedValue({ success: true })

    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp,
      kirimEmail,
    })

    expect(hasil).toEqual({ terkirim: true, kanal: "whatsapp", error: null })
    expect(kirimWhatsapp).toHaveBeenCalledOnce()
    expect(kirimEmail).not.toHaveBeenCalled()
  })

  it("memakai email bila nomor HP kosong", async () => {
    const kirimWhatsapp = vi.fn()
    const kirimEmail = vi.fn().mockResolvedValue({ success: true })

    const hasil = await kirimNotifikasiWali({
      noHp: null,
      email: "ortu@example.com",
      kirimWhatsapp,
      kirimEmail,
    })

    expect(hasil).toEqual({ terkirim: true, kanal: "email", error: null })
    expect(kirimWhatsapp).not.toHaveBeenCalled()
    expect(kirimEmail).toHaveBeenCalledOnce()
  })

  it("jatuh ke email bila WhatsApp gagal", async () => {
    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp: async () => ({ success: false, error: "gateway offline" }),
      kirimEmail: async () => ({ success: true }),
    })

    expect(hasil).toEqual({ terkirim: true, kanal: "email", error: null })
  })

  it("melaporkan gabungan error bila semua kanal gagal", async () => {
    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp: async () => ({ success: false, error: "gateway offline" }),
      kirimEmail: async () => ({ success: false, error: "resend down" }),
    })

    expect(hasil.terkirim).toBe(false)
    expect(hasil.kanal).toBeNull()
    expect(hasil.error).toContain("WhatsApp: gateway offline")
    expect(hasil.error).toContain("Email: resend down")
  })

  it("tidak melempar exception bila pengirim melempar error", async () => {
    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp: async () => {
        throw new Error("network")
      },
      kirimEmail: async () => ({ success: true }),
    })

    expect(hasil).toEqual({ terkirim: true, kanal: "email", error: null })
  })

  it("menyatakan gagal bila tidak ada kontak sama sekali", async () => {
    const hasil = await kirimNotifikasiWali({})
    expect(hasil.terkirim).toBe(false)
    expect(hasil.error).toContain("tidak memiliki nomor HP/WhatsApp maupun email")
  })
})
