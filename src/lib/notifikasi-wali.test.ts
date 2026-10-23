// src/lib/notifikasi-wali.test.ts

import { describe, expect, it, vi } from "vitest"
import { kirimNotifikasiWali } from "@/lib/notifikasi-wali"

describe("kirimNotifikasiWali — kirim paralel ke WhatsApp dan email", () => {
  it("mengirim ke WhatsApp dan email secara paralel bila keduanya tersedia", async () => {
    const kirimWhatsapp = vi.fn().mockResolvedValue({ success: true })
    const kirimEmail = vi.fn().mockResolvedValue({ success: true })

    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp,
      kirimEmail,
    })

    expect(hasil.terkirim).toBe(true)
    expect(hasil.kanal).toBe("whatsapp")
    expect(hasil.kanalTerkirim).toEqual(["whatsapp", "email"])
    expect(hasil.error).toBeNull()
    expect(kirimWhatsapp).toHaveBeenCalledOnce()
    expect(kirimEmail).toHaveBeenCalledOnce()
  })

  it("hanya mengirim email bila nomor HP kosong", async () => {
    const kirimWhatsapp = vi.fn()
    const kirimEmail = vi.fn().mockResolvedValue({ success: true })

    const hasil = await kirimNotifikasiWali({
      noHp: null,
      email: "ortu@example.com",
      kirimWhatsapp,
      kirimEmail,
    })

    expect(hasil.terkirim).toBe(true)
    expect(hasil.kanal).toBe("email")
    expect(hasil.kanalTerkirim).toEqual(["email"])
    expect(hasil.error).toBeNull()
    expect(kirimWhatsapp).not.toHaveBeenCalled()
    expect(kirimEmail).toHaveBeenCalledOnce()
  })

  it("tetap terkirim lewat email bila WhatsApp gagal (paralel)", async () => {
    const hasil = await kirimNotifikasiWali({
      noHp: "6281234567890",
      email: "ortu@example.com",
      kirimWhatsapp: async () => ({ success: false, error: "gateway offline" }),
      kirimEmail: async () => ({ success: true }),
    })

    expect(hasil.terkirim).toBe(true)
    expect(hasil.kanal).toBe("email")
    expect(hasil.kanalTerkirim).toEqual(["email"])
    expect(hasil.hasil.whatsapp?.berhasil).toBe(false)
    expect(hasil.hasil.email?.berhasil).toBe(true)
    expect(hasil.error).toBeNull()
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
    expect(hasil.error).toContain("email: resend down")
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

    expect(hasil.terkirim).toBe(true)
    expect(hasil.kanal).toBe("email")
    expect(hasil.kanalTerkirim).toEqual(["email"])
    expect(hasil.hasil.whatsapp?.berhasil).toBe(false)
    expect(hasil.error).toBeNull()
  })

  it("menyatakan gagal bila tidak ada kontak sama sekali", async () => {
    const hasil = await kirimNotifikasiWali({})
    expect(hasil.terkirim).toBe(false)
    expect(hasil.error).toContain("tidak memiliki nomor HP/WhatsApp maupun email")
  })
})
