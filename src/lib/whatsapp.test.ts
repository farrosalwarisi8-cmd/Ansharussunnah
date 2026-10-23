// src/lib/whatsapp.test.ts

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  buildKredensialGuruWhatsapp,
  buildKredensialManualWhatsapp,
  buildKredensialWhatsapp,
  buildOtpWhatsapp,
  buildPasswordDiubahWhatsapp,
  buildPembayaranSppWhatsapp,
  buildPendaftaranBerhasilWhatsapp,
  buildPendaftaranDitolakWhatsapp,
  buildPengingatPendaftaranWhatsapp,
  buildTagihanSppWhatsapp,
  resetRiwayatIdempotencyWhatsapp,
  sendOtpWhatsapp,
  sendWhatsapp,
} from "@/lib/whatsapp"

const TOKEN_LAMA = process.env.FONNTE_TOKEN

function responsFonnte(body: unknown, ok = true) {
  return {
    ok,
    status: ok ? 200 : 500,
    text: async () => JSON.stringify(body),
  } as Response
}

beforeEach(() => {
  resetRiwayatIdempotencyWhatsapp()
  delete process.env.FONNTE_TOKEN
  vi.restoreAllMocks()
})

afterEach(() => {
  if (TOKEN_LAMA === undefined) delete process.env.FONNTE_TOKEN
  else process.env.FONNTE_TOKEN = TOKEN_LAMA
  vi.unstubAllGlobals()
})

describe("sendWhatsapp — Fonnte provider", () => {
  it("mengembalikan error jelas tanpa memanggil jaringan bila token kosong", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const hasil = await sendWhatsapp({
      target: "081234567890",
      message: "halo",
    })

    expect(hasil.success).toBe(false)
    if (!hasil.success) {
      expect(hasil.error).toContain("FONNTE_TOKEN")
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("mengirim ke Fonnte dengan target kanonik dan header Authorization", async () => {
    process.env.FONNTE_TOKEN = "token-rahasia-123"
    const fetchMock = vi
      .fn()
      .mockResolvedValue(responsFonnte({ status: true, detail: "message-id" }))
    vi.stubGlobal("fetch", fetchMock)

    const hasil = await sendWhatsapp({
      target: "0812-3456-7890",
      message: "Assalamu'alaikum",
    })

    expect(hasil.success).toBe(true)
    expect(hasil).toMatchObject({ detail: "message-id" })

    const [url, opsi] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.fonnte.com/send")
    expect(opsi.method).toBe("POST")
    expect(opsi.headers.Authorization).toBe("token-rahasia-123")

    const body = opsi.body as FormData
    expect(body.get("target")).toBe("6281234567890")
    expect(body.get("message")).toBe("Assalamu'alaikum")
    expect(body.get("countryCode")).toBe("62")
  })

  it("menolak nomor tidak valid sebelum memanggil provider", async () => {
    process.env.FONNTE_TOKEN = "token-rahasia-123"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const hasil = await sendWhatsapp({ target: "123", message: "halo" })

    expect(hasil.success).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("mengembalikan kegagalan provider tanpa membocorkan token", async () => {
    const token = "token-super-rahasia-xyz"
    process.env.FONNTE_TOKEN = token
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        responsFonnte({
          status: false,
          reason: `invalid token ${token}`,
        })
      )
    )

    const hasil = await sendWhatsapp({ target: "081234567890", message: "halo" })

    expect(hasil.success).toBe(false)
    if (!hasil.success) {
      // Pesan provider diterjemahkan menjadi instruksi admin, dan token TIDAK
      // pernah ikut walaupun provider menggemakannya di alasan penolakan.
      expect(hasil.error).not.toContain(token)
      expect(hasil.error).toContain("FONNTE_TOKEN tidak valid")
    }
  })

  it("menerjemahkan perangkat Fonnte terputus menjadi instruksi yang bisa ditindaklanjuti", async () => {
    process.env.FONNTE_TOKEN = "token-rahasia-123"
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        responsFonnte({
          status: false,
          reason: "request invalid on disconnected device",
        })
      )
    )

    const hasil = await sendWhatsapp({ target: "081234567890", message: "halo" })

    expect(hasil.success).toBe(false)
    if (!hasil.success) {
      expect(hasil.error).toContain("TERPUTUS")
      expect(hasil.error).toContain("Fonnte")
    }
  })

  it("tidak mengirim pesan ganda untuk idempotencyKey yang sama", async () => {
    process.env.FONNTE_TOKEN = "token-rahasia-123"
    const fetchMock = vi.fn().mockResolvedValue(responsFonnte({ status: true }))
    vi.stubGlobal("fetch", fetchMock)

    const kirim = () =>
      sendWhatsapp({
        target: "081234567890",
        message: "halo",
        idempotencyKey: "event-1",
      })

    expect((await kirim()).success).toBe(true)
    expect((await kirim()).success).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("sendOtpWhatsapp", () => {
  beforeEach(() => {
    resetRiwayatIdempotencyWhatsapp()
    vi.restoreAllMocks()
  })

  it("mengirim OTP ke nomor kanonik dengan idempotencyKey", async () => {
    process.env.FONNTE_TOKEN = "token-rahasia-123"
    const fetchMock = vi
      .fn()
      .mockResolvedValue(responsFonnte({ status: true }))
    vi.stubGlobal("fetch", fetchMock)

    const hasil = await sendOtpWhatsapp({
      noHp: "081298765432",
      nama: "Siti",
      kodeOtp: "654321",
      expiryMinutes: 10,
      idempotencyKey: "reset-otp-wa:token-9",
    })

    expect(hasil.success).toBe(true)
    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get("target")).toBe("6281298765432")
    expect(body.get("message")).toContain("654321")

    // Kirim ulang dengan kunci yang sama tidak menghasilkan pesan kedua.
    expect((await sendOtpWhatsapp({
      noHp: "081298765432",
      nama: "Siti",
      kodeOtp: "654321",
      expiryMinutes: 10,
      idempotencyKey: "reset-otp-wa:token-9",
    })).success).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("template pesan WhatsApp", () => {
  it("konfirmasi pendaftaran memuat nomor, total biaya, rekening, dan tautan", () => {
    const pesan = buildPendaftaranBerhasilWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      nomorPendaftaran: "REG-2026-00001",
      jenjangNama: "Madrasah Ibtidaiyyah",
      biayaPendaftaran: 75000,
      biayaUangGedung: 600000,
      biayaSarpras: 250000,
      bankNama: "BRI",
      bankNoRekening: "321301015889536",
      bankAtasNama: "Sadiman",
      kontakWa: "6285702854133",
      sudahUploadKartuKeluarga: true,
      sudahUploadAkteLahir: false,
      sudahUploadPasFoto: false,
    })

    expect(pesan).toContain("REG-2026-00001")
    expect(pesan).toContain("Rp 925.000")
    expect(pesan).toContain("321301015889536")
    expect(pesan).toContain("/pendaftaran/sukses?nomor=REG-2026-00001")
    expect(pesan).toContain("Kartu Keluarga (KK)")
    expect(pesan).toContain("wa.me/6285702854133")
  })

  it("penolakan memuat alasan dan catatan admin", () => {
    const pesan = buildPendaftaranDitolakWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      nomorPendaftaran: "REG-2026-00001",
      alasanPenolakan: "Bukti transfer tidak terbaca",
      catatanAdmin: "Mohon unggah ulang",
      kontakWa: "6285702854133",
    })

    expect(pesan).toContain("belum dapat diterima")
    expect(pesan).toContain("Bukti transfer tidak terbaca")
    expect(pesan).toContain("Mohon unggah ulang")
  })

  it("OTP lupa password memuat kode dan masa berlaku", () => {
    const pesan = buildOtpWhatsapp({
      nama: "Budi",
      kodeOtp: "123456",
      expiryMinutes: 10,
    })

    expect(pesan).toContain("Budi")
    expect(pesan).toContain("123456")
    expect(pesan).toContain("10 menit")
    expect(pesan).toContain("Jangan bagikan")
  })

  it("notifikasi password berubah memuat waktu, akun, dan peringatan keamanan", () => {
    const pesan = buildPasswordDiubahWhatsapp({
      nama: "Budi",
      identitasLogin: "081234567890",
      waktu: "21 Oktober 2026, 14.05 WIB",
    })

    expect(pesan).toContain("Budi")
    expect(pesan).toContain("berhasil diubah")
    expect(pesan).toContain("081234567890")
    expect(pesan).toContain("21 Oktober 2026, 14.05 WIB")
    expect(pesan).toContain("hubungi admin")
  })

  it("kredensial guru memuat identitas login, password, dan tautan dashboard", () => {
    const pesan = buildKredensialGuruWhatsapp({
      nama: "Ustadz Yusuf",
      identitasLogin: "081234567890",
      password: "GuruPass123",
    })

    expect(pesan).toContain("081234567890")
    expect(pesan).toContain("GuruPass123")
    expect(pesan).toContain("/login")
    expect(pesan).toContain("nomor HP/WA")
  })

  it("kredensial pendaftaran manual memuat akun wali + siswa tanpa nomor pendaftaran", () => {
    const pesan = buildKredensialManualWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      kelasNama: "7A",
      identitasLoginWali: "081234567890",
      passwordOrangTua: "PassOrtu123",
      emailSiswa: "ahmad@sekolah.internal",
      passwordSiswa: "PassSiswa123",
    })

    expect(pesan).toContain("Ahmad")
    expect(pesan).toContain("7A")
    expect(pesan).toContain("081234567890")
    expect(pesan).toContain("PassOrtu123")
    expect(pesan).toContain("ahmad@sekolah.internal")
    expect(pesan).toContain("PassSiswa123")
  })

  it("pengingat pendaftaran tertahan menyebut kekurangan, rekening, dan tautan unggah", () => {
    const pesan = buildPengingatPendaftaranWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      nomorPendaftaran: "REG-2026-00001",
      jenjangNama: "Madrasah Ibtidaiyyah",
      belumLengkap: ["Bukti transfer pembayaran", "Kartu Keluarga (KK)"],
      totalBiaya: 925000,
      bankNama: "BRI",
      bankNoRekening: "321301015889536",
      bankAtasNama: "Sadiman",
      kontakWa: "6285702854133",
    })

    expect(pesan).toContain("TERTAHAN")
    expect(pesan).toContain("REG-2026-00001")
    expect(pesan).toContain("Ahmad")
    expect(pesan).toContain("Bukti transfer pembayaran")
    expect(pesan).toContain("Kartu Keluarga (KK)")
    expect(pesan).toContain("Rp 925.000")
    expect(pesan).toContain("321301015889536")
    expect(pesan).toContain("/pendaftaran/REG-2026-00001/upload-bukti")
    expect(pesan).toContain("/pendaftaran/REG-2026-00001/upload-dokumen")
  })

  it("tagihan SPP memuat periode, nominal, jatuh tempo, dan rekening", () => {
    const pesan = buildTagihanSppWhatsapp({
      namaSiswa: "Ahmad",
      bulanLabel: "September 2026",
      nominal: 350000,
      jatuhTempo: "10 September 2026",
      bankNama: "BRI",
      bankNoRekening: "321301015889536",
      bankAtasNama: "Sadiman",
    })

    expect(pesan).toContain("SPP September 2026")
    expect(pesan).toContain("Rp 350.000")
    expect(pesan).toContain("10 September 2026")
    expect(pesan).toContain("321301015889536")
    expect(pesan).toContain("/dashboard/tagihan")
  })

  it("konfirmasi pembayaran SPP membedakan LUNAS dan dibayar sebagian", () => {
    const lunas = buildPembayaranSppWhatsapp({
      namaSiswa: "Ahmad",
      bulanLabel: "September 2026",
      nominalDibayar: 350000,
      totalTerbayar: 350000,
      sisaTunggakan: 0,
      lunas: true,
      waktu: "22 Oktober 2026, 09.15",
    })
    expect(lunas).toContain("LUNAS")
    expect(lunas).toContain("Rp 350.000")
    expect(lunas).toContain("22 Oktober 2026, 09.15")

    const sebagian = buildPembayaranSppWhatsapp({
      namaSiswa: "Ahmad",
      bulanLabel: "September 2026",
      nominalDibayar: 150000,
      totalTerbayar: 150000,
      sisaTunggakan: 200000,
      lunas: false,
      waktu: "22 Oktober 2026, 09.15",
    })
    expect(sebagian).toContain("DIBAYAR SEBAGIAN")
    expect(sebagian).toContain("Rp 200.000")
    expect(sebagian).not.toContain("LUNAS")
  })

  it("kredensial wali akun lama tidak menampilkan password baru", () => {
    const pesan = buildKredensialManualWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      identitasLoginWali: "budi@contoh.com",
      emailSiswa: "ahmad@sekolah.internal",
      passwordSiswa: "PassSiswa123",
    })

    expect(pesan).toContain("sudah ada sebelumnya")
    expect(pesan).toContain("budi@contoh.com")
  })

  it("kredensial memuat identitas login wali & akun siswa", () => {
    const pesan = buildKredensialWhatsapp({
      namaOrangTua: "Budi",
      namaSiswa: "Ahmad",
      nomorPendaftaran: "REG-2026-00001",
      identitasLoginWali: "081234567890",
      passwordOrangTua: "PassOrtu123",
      emailSiswa: "siswa.reg202600001@sekolah.internal",
      passwordSiswa: "PassSiswa123",
    })

    expect(pesan).toContain("081234567890")
    expect(pesan).toContain("PassOrtu123")
    expect(pesan).toContain("siswa.reg202600001@sekolah.internal")
    expect(pesan).toContain("PassSiswa123")
  })
})
