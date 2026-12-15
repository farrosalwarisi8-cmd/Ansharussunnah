// src/actions/verifikasi-tahap.test.ts
//
// Tes aturan inti pembayaran PPDB dua tahap:
//   1. verifikasi tahap 1 tidak membuat akun dan tidak mengubah status final;
//   2. kelulusan hanya bisa ditetapkan setelah tahap 1 diverifikasi;
//   3. tahap 2 hanya bisa diverifikasi setelah LULUS;
//   4. penerimaan final tetap lewat verifikasiPendaftaran (state machine lama).

import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockFindUnique,
  mockBuktiUpdateMany,
  mockPendaftaranUpdate,
  mockPendaftaranUpdateMany,
  mockTransaction,
  mockRequireRole,
  mockRequireGuruAdmin,
  mockVerifikasiPendaftaran,
  mockKirimWali,
  mockWaTahap1,
  mockWaTahap2,
  mockWaLulus,
  mockWaDitolak,
  mockEmailTahap1,
  mockEmailTahap2,
  mockEmailLulus,
  mockEmailDitolak,
    mockWaTagihanTahap1,
  mockEmailTagihanTahap1,
  mockWaTokenBaru,
  mockEmailTokenBaru,
} = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockBuktiUpdateMany: vi.fn(),
  mockPendaftaranUpdate: vi.fn(),
  mockPendaftaranUpdateMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockRequireRole: vi.fn(),
  mockRequireGuruAdmin: vi.fn(),
  mockVerifikasiPendaftaran: vi.fn(),
  mockKirimWali: vi.fn(),
  mockWaTahap1: vi.fn(),
  mockWaTahap2: vi.fn(),
  mockWaLulus: vi.fn(),
  mockWaDitolak: vi.fn(),
  mockEmailTahap1: vi.fn(),
  mockEmailTahap2: vi.fn(),
  mockEmailLulus: vi.fn(),
  mockEmailDitolak: vi.fn(),
  mockWaTagihanTahap1: vi.fn(),
  mockEmailTagihanTahap1: vi.fn(),
  mockWaTokenBaru: vi.fn(),
  mockEmailTokenBaru: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    pendaftaran: {
      findUnique: mockFindUnique,
      update: mockPendaftaranUpdate,
      updateMany: mockPendaftaranUpdateMany,
    },
    buktiTransferPendaftaran: { updateMany: mockBuktiUpdateMany },
    $transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

vi.mock("@/lib/auth", () => ({
  requireRole: mockRequireRole,
  requireGuruAdmin: mockRequireGuruAdmin,
}));

vi.mock("./verifikasi", () => ({
  verifikasiPendaftaran: mockVerifikasiPendaftaran,
}));

vi.mock("@/lib/notifikasi-wali", () => ({
  kirimNotifikasiWali: mockKirimWali,
  labelDaftarKanal: () => "WhatsApp",
  ringkasanKanalGagal: () => null,
}));

vi.mock("@/lib/whatsapp", () => ({
  sendPendaftaranBerhasilWhatsapp: mockWaTagihanTahap1,
  sendPembayaranTahap1DiterimaWhatsapp: mockWaTahap1,
  sendPembayaranTahap2DiterimaWhatsapp: mockWaTahap2,
  sendKelulusanWhatsapp: mockWaLulus,
  sendPendaftaranDitolakWhatsapp: mockWaDitolak,
  sendTokenBaruWhatsapp: mockWaTokenBaru,
}));

vi.mock("@/lib/email", () => ({
  sendPendaftaranBerhasilEmail: mockEmailTagihanTahap1,
  sendPendaftaranDitolakEmail: mockEmailDitolak,
}));

vi.mock("@/lib/email-ppdb-tahap", () => ({
  sendPembayaranTahap1DiterimaEmail: mockEmailTahap1,
  sendPembayaranTahap2DiterimaEmail: mockEmailTahap2,
  sendKelulusanEmail: mockEmailLulus,
  sendTokenBaruEmail: mockEmailTokenBaru,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  kirimUlangTagihanPembayaran,
  terbitkanTokenBaruPendaftaran,
  tetapkanKelulusan,
  verifikasiPembayaranTahap1,
  verifikasiPembayaranTahap2,
} from "@/actions/verifikasi-tahap";

type PendaftaranTiruan = ReturnType<typeof pendaftaranDasar>;

function pendaftaranDasar(overrides: Record<string, unknown> = {}) {
  return {
    id: "pend-1",
    nomorPendaftaran: "REG-2026-00001",
    namaLengkap: "Ahmad Fauzi",
    namaOrangTua: "Bapak Ahmad",
    noHpOrangTua: "081234567890",
    emailOrangTua: "ortu@example.com",
    kontakWa: "6285702854133",
    status: "MENUNGGU_VERIFIKASI",
    statusKelulusan: "MENUNGGU_SELEKSI",
    statusPembayaranTahap1: "MENUNGGU_VERIFIKASI",
    statusPembayaranTahap2: "BELUM_BAYAR",
    biayaPendaftaran: 100_000,
    biayaDaftarUlang: 300_000,
    biayaUangGedung: 600_000,
    biayaSarpras: 250_000,
    // Snapshot tahap 2 sudah dibuat & konfigurasinya tersimpan — nilai default
    // untuk skenario normal (LULUS diizinkan).
    biayaTahap2Siap: true,
    dokKartuKeluarga: "pendaftaran/kk.pdf",
    dokAkteLahir: "pendaftaran/akte.pdf",
    dokFoto: "pendaftaran/foto.jpg",
    bankNama: "BRI",
    bankNoRekening: "321301015889536",
    bankAtasNama: "Sadiman",
    // Konfigurasi jenjang dari admin (bukan angka karangan sistem).
    jenjangTujuan: {
      nama: "MTs",
      biayaDaftarUlang: 300_000,
      biayaUangGedung: 600_000,
      biayaSarpras: 250_000,
    },
    buktiTransfer: [
      {
        id: "bukti-1",
        tahapPembayaran: "TAHAP_1",
        status: "PENDING",
      },
    ],
    ...overrides,
  } satisfies Record<string, unknown>;
}

function pakaiPendaftaran(overrides: Record<string, unknown> = {}) {
  const p = pendaftaranDasar(overrides);
  mockFindUnique.mockResolvedValue(p);
  return p as unknown as PendaftaranTiruan;
}

beforeEach(() => {
  vi.clearAllMocks();

  mockRequireRole.mockResolvedValue({
    id: "admin-1",
    role: "ADMIN_KEUANGAN",
    isAdmin: true,
  });
  mockRequireGuruAdmin.mockResolvedValue({
    id: "admin-2",
    role: "SUPER_ADMIN",
    isAdmin: true,
  });
  mockBuktiUpdateMany.mockResolvedValue({ count: 1 });
  mockPendaftaranUpdate.mockResolvedValue({});
  mockPendaftaranUpdateMany.mockResolvedValue({ count: 1 });
  mockTransaction.mockImplementation(async (cb: unknown) => {
    if (typeof cb === "function") {
      return cb({
        buktiTransferPendaftaran: { updateMany: mockBuktiUpdateMany },
        pendaftaran: {
          update: mockPendaftaranUpdate,
          updateMany: mockPendaftaranUpdateMany,
        },
      });
    }
    return undefined;
  });

  mockKirimWali.mockImplementation(
    async (input: {
      noHp?: string | null;
      email?: string | null;
      kirimWhatsapp?: () => Promise<unknown>;
      kirimEmail?: () => Promise<unknown>;
    }) => {
      if (input.noHp && input.kirimWhatsapp) await input.kirimWhatsapp();
      if (input.email && input.kirimEmail) await input.kirimEmail();
      return {
        terkirim: true,
        kanal: "whatsapp",
        kanalTerkirim: ["whatsapp"],
        hasil: {},
        error: null,
      };
    }
  );

  mockWaTahap1.mockResolvedValue({ success: true });
  mockWaTahap2.mockResolvedValue({ success: true });
  mockWaLulus.mockResolvedValue({ success: true });
  mockWaDitolak.mockResolvedValue({ success: true });
  mockEmailTahap1.mockResolvedValue({ success: true });
  mockEmailTahap2.mockResolvedValue({ success: true });
  mockEmailLulus.mockResolvedValue({ success: true });
  mockEmailDitolak.mockResolvedValue({ success: true });
  mockWaTagihanTahap1.mockResolvedValue({ success: true });
  mockEmailTagihanTahap1.mockResolvedValue({ success: true });
  mockWaTokenBaru.mockResolvedValue({ success: true });
  mockEmailTokenBaru.mockResolvedValue({ success: true });
  mockVerifikasiPendaftaran.mockResolvedValue({
    success: true,
    message: "Pendaftaran diterima",
  });
});

describe("verifikasiPembayaranTahap1", () => {
  it("menerima bukti tahap 1 tanpa membuat akun dan tanpa status DITERIMA", async () => {
    pakaiPendaftaran();

    const hasil = await verifikasiPembayaranTahap1({
      pendaftaranId: "pend-1",
      buktiId: "bukti-1",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(true);
    expect(mockBuktiUpdateMany).toHaveBeenCalledOnce();
    expect(mockBuktiUpdateMany.mock.calls[0][0].data.status).toBe("DITERIMA");
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap1: "DITERIMA",
    });
    expect(mockVerifikasiPendaftaran).not.toHaveBeenCalled();
    // Notifikasi tahap 1 terkirim, bukan notifikasi kredensial.
    expect(mockWaTahap1).toHaveBeenCalledOnce();
    expect(mockEmailTahap1).toHaveBeenCalledOnce();
  });

  it("menolak bukti tahap 2 yang dikirim ke verifikasi tahap 1", async () => {
    pakaiPendaftaran({
      buktiTransfer: [
        { id: "bukti-2", tahapPembayaran: "TAHAP_2", status: "PENDING" },
      ],
    });

    const hasil = await verifikasiPembayaranTahap1({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("tahap 2");
    expect(mockBuktiUpdateMany).not.toHaveBeenCalled();
  });

  it("menolak penolakan tanpa alasan", async () => {
    pakaiPendaftaran();

    const hasil = await verifikasiPembayaranTahap1({
      pendaftaranId: "pend-1",
      buktiId: "bukti-1",
      aksi: "TOLAK",
      catatan: "  ",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("wajib");
  });

  it("menolak bukti dengan alasan: status tahap menjadi DITOLAK dan wali diberi tahu", async () => {
    pakaiPendaftaran();

    const hasil = await verifikasiPembayaranTahap1({
      pendaftaranId: "pend-1",
      buktiId: "bukti-1",
      aksi: "TOLAK",
      catatan: "Nominal tidak sesuai",
    });

    expect(hasil.success).toBe(true);
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap1: "DITOLAK",
    });
    expect(mockWaDitolak.mock.calls[0][0].tahapPembayaran).toBe("TAHAP_1");
  });

  it("menolak bila bukti sudah diproses admin lain (klaim atomik gagal)", async () => {
    pakaiPendaftaran();
    mockBuktiUpdateMany.mockResolvedValue({ count: 0 });

    const hasil = await verifikasiPembayaranTahap1({
      pendaftaranId: "pend-1",
      buktiId: "bukti-1",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("sudah diproses");
  });
});

describe("tetapkanKelulusan", () => {
  it("menolak LULUS bila pembayaran tahap 1 belum diverifikasi", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("tahap 1");
    expect(mockPendaftaranUpdateMany).not.toHaveBeenCalled();
  });

  it("LULUS membuka tahap 2 dan mengirim rincian daftar ulang, tanpa membuat akun", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "DITERIMA" });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
      catatan: "Nilai seleksi memenuhi",
    });

    expect(hasil.success).toBe(true);
    const data = mockPendaftaranUpdateMany.mock.calls[0][0].data;
    expect(data.statusKelulusan).toBe("LULUS");
    expect(data.lulusOlehId).toBe("admin-2");
    expect(mockWaLulus).toHaveBeenCalledOnce();
    expect(mockEmailLulus).toHaveBeenCalledOnce();
    expect(mockVerifikasiPendaftaran).not.toHaveBeenCalled();
  });

  it("TIDAK_LULUS mewajibkan alasan", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "DITERIMA" });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "TIDAK_LULUS",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("wajib");
  });

  it("TIDAK_LULUS menutup pendaftaran dan mengirim penolakan", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "DITERIMA" });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "TIDAK_LULUS",
      alasanPenolakan: "Tidak memenuhi nilai minimum",
    });

    expect(hasil.success).toBe(true);
    const data = mockPendaftaranUpdateMany.mock.calls[0][0].data;
    expect(data.statusKelulusan).toBe("TIDAK_LULUS");
    expect(data.status).toBe("DITOLAK");
    expect(mockWaDitolak).toHaveBeenCalledOnce();
  });

  it("menolak LULUS bila konfigurasi biaya daftar ulang belum disimpan", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      biayaTahap2Siap: false,
      jenjangTujuan: {
        nama: "MTs",
        biayaDaftarUlang: null,
        biayaUangGedung: 600_000,
        biayaSarpras: 250_000,
      },
    });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("Konfigurasi biaya tahap 2 belum disimpan");
    expect(mockPendaftaranUpdateMany).not.toHaveBeenCalled();
    // Tidak ada tagihan yang dikirim tanpa konfigurasi.
    expect(mockWaLulus).not.toHaveBeenCalled();
  });

  it("LULUS dengan daftar ulang 0 yang SUDAH disimpan tetap membuka tahap 2", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      biayaTahap2Siap: false,
      jenjangTujuan: {
        nama: "MTs",
        biayaDaftarUlang: 0,
        biayaUangGedung: 600_000,
        biayaSarpras: 250_000,
      },
    });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
    });

    expect(hasil.success).toBe(true);
    const data = mockPendaftaranUpdateMany.mock.calls[0][0].data;
    expect(data.biayaTahap2Siap).toBe(true);
    expect(Number(data.biayaDaftarUlang)).toBe(0);
    expect(mockWaLulus.mock.calls[0][0].biayaDaftarUlang).toBe(0);
  });

  it("ADMIN_KEUANGAN tidak boleh menetapkan kelulusan", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "DITERIMA" });
    mockRequireGuruAdmin.mockRejectedValueOnce(
      new Error("Akses ditolak: Butuh akses admin akademik")
    );

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
    });

    expect(hasil.success).toBe(false);
    expect(mockPendaftaranUpdateMany).not.toHaveBeenCalled();
  });

  it("idempoten bila keputusan yang sama diulang", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      statusKelulusan: "LULUS",
    });

    const hasil = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
    });

    expect(hasil.success).toBe(true);
    expect(mockPendaftaranUpdateMany).not.toHaveBeenCalled();
  });

  it("override tanpa pembayaran wajib disertai alasan tertulis", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "BELUM_BAYAR" });

    const tanpaAlasan = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
      paksaTanpaPembayaran: true,
    });
    expect(tanpaAlasan.success).toBe(false);

    const denganAlasan = await tetapkanKelulusan({
      pendaftaranId: "pend-1",
      hasil: "LULUS",
      paksaTanpaPembayaran: true,
      paksaAlasan: "Beasiswa penuh dari yayasan",
    });
    expect(denganAlasan.success).toBe(true);
    expect(mockPendaftaranUpdateMany.mock.calls[0][0].data.catatanKelulusan).toContain(
      "OVERRIDE"
    );
  });
});

describe("verifikasiPembayaranTahap2", () => {
  const buktiTahap2 = [
    { id: "bukti-2", tahapPembayaran: "TAHAP_2", status: "PENDING" },
  ];

  it("menolak verifikasi sebelum calon santri LULUS", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("LULUS");
    expect(mockVerifikasiPendaftaran).not.toHaveBeenCalled();
  });

  it("menolak bukti tahap 2 untuk status TIDAK_LULUS", async () => {
    pakaiPendaftaran({
      statusKelulusan: "TIDAK_LULUS",
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
  });

  it("ADMIN_KEUANGAN boleh memverifikasi tahap 2 (penerimaan final otomatis)", async () => {
    pakaiPendaftaran({
      statusKelulusan: "LULUS",
      statusPembayaranTahap1: "DITERIMA",
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    // Guard yang dipakai adalah guard domain pembayaran, bukan guard akademik.
    expect(mockRequireRole).toHaveBeenCalled();
    expect(mockRequireGuruAdmin).not.toHaveBeenCalled();
    expect(hasil.success).toBe(true);
  });

  it("menolak verifikasi tahap 2 bila konfigurasi tahap 2 belum siap", async () => {
    pakaiPendaftaran({
      statusKelulusan: "LULUS",
      statusPembayaranTahap1: "DITERIMA",
      biayaTahap2Siap: false,
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("belum disiapkan");
    expect(mockVerifikasiPendaftaran).not.toHaveBeenCalled();
  });

  it("TERIMA menandai tahap 2 lunas lalu menjalankan penerimaan final", async () => {
    pakaiPendaftaran({
      statusKelulusan: "LULUS",
      statusPembayaranTahap1: "DITERIMA",
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(true);
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap2: "DITERIMA",
    });
    expect(mockVerifikasiPendaftaran).toHaveBeenCalledWith(
      expect.objectContaining({ pendaftaranId: "pend-1", status: "DITERIMA" })
    );
    expect(mockWaTahap2).toHaveBeenCalledOnce();
  });

  it("mengembalikan status tahap 2 bila penerimaan final gagal", async () => {
    pakaiPendaftaran({
      statusKelulusan: "LULUS",
      statusPembayaranTahap1: "DITERIMA",
      buktiTransfer: buktiTahap2,
    });
    mockVerifikasiPendaftaran.mockResolvedValue({
      success: false,
      message: "kelas penuh",
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TERIMA",
    });

    expect(hasil.success).toBe(false);
    // Kompensasi: tahap 2 kembali menunggu verifikasi, bukan lunas tanpa akun.
    expect(mockPendaftaranUpdateMany).toHaveBeenCalled();
    expect(mockPendaftaranUpdateMany.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap2: "MENUNGGU_VERIFIKASI",
    });
  });

  it("TOLAK mempertahankan status LULUS agar bukti bisa diunggah ulang", async () => {
    pakaiPendaftaran({
      statusKelulusan: "LULUS",
      statusPembayaranTahap1: "DITERIMA",
      statusPembayaranTahap2: "MENUNGGU_VERIFIKASI",
      buktiTransfer: buktiTahap2,
    });

    const hasil = await verifikasiPembayaranTahap2({
      pendaftaranId: "pend-1",
      buktiId: "bukti-2",
      aksi: "TOLAK",
      catatan: "Bukti buram, mohon unggah ulang",
    });

    expect(hasil.success).toBe(true);
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap2: "DITOLAK",
    });
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).not.toHaveProperty(
      "statusKelulusan"
    );
    expect(mockWaDitolak.mock.calls[0][0].tahapPembayaran).toBe("TAHAP_2");
    expect(mockVerifikasiPendaftaran).not.toHaveBeenCalled();
  });
});

describe("kirimUlangTagihanPembayaran", () => {
  it("mengirim tagihan tahap 1 selama biaya pendaftaran belum diterima", async () => {
    pakaiPendaftaran({ statusPembayaranTahap1: "MENUNGGU_VERIFIKASI" });

    const hasil = await kirimUlangTagihanPembayaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(true);
    expect(mockWaTagihanTahap1).toHaveBeenCalledOnce();
    expect(mockEmailTagihanTahap1).toHaveBeenCalledOnce();
    expect(mockWaLulus).not.toHaveBeenCalled();
  });

  it("mengirim tagihan tahap 2 setelah LULUS dan konfigurasi siap", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      statusKelulusan: "LULUS",
      statusPembayaranTahap2: "DITOLAK",
    });

    const hasil = await kirimUlangTagihanPembayaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(true);
    expect(mockWaLulus).toHaveBeenCalledOnce();
    expect(mockWaTagihanTahap1).not.toHaveBeenCalled();
  });

  it("tidak mengirim apa pun bila pendaftaran sudah final", async () => {
    pakaiPendaftaran({ status: "DITERIMA", statusKelulusan: "LULUS" });

    const hasil = await kirimUlangTagihanPembayaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(false);
    expect(mockWaTagihanTahap1).not.toHaveBeenCalled();
    expect(mockWaLulus).not.toHaveBeenCalled();
  });

  it("tidak menagih tahap 2 bila konfigurasi biaya belum siap", async () => {
    pakaiPendaftaran({
      statusPembayaranTahap1: "DITERIMA",
      statusKelulusan: "LULUS",
      biayaTahap2Siap: false,
    });

    const hasil = await kirimUlangTagihanPembayaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(false);
    expect(mockWaLulus).not.toHaveBeenCalled();
  });
});

describe("terbitkanTokenBaruPendaftaran", () => {
  it("menyimpan hash token baru (bukan plaintext), expiry 90 hari, dan mengirim token ke wali", async () => {
    pakaiPendaftaran();
    const sebelum = Date.now();

    const hasil = await terbitkanTokenBaruPendaftaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(true);
    expect(mockPendaftaranUpdate).toHaveBeenCalledOnce();
    const data = mockPendaftaranUpdate.mock.calls[0][0].data as {
      tokenAksesHash: string;
      tokenAksesExpiraAt: Date;
    };
    expect(data.tokenAksesHash).toMatch(/^[0-9a-f]{64}$/);
    expect(data.tokenAksesExpiraAt.getTime()).toBeGreaterThanOrEqual(
      sebelum + 89 * 24 * 60 * 60 * 1000
    );
    expect(data.tokenAksesExpiraAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 91 * 24 * 60 * 60 * 1000
    );
    expect(mockWaTokenBaru).toHaveBeenCalledOnce();
    expect(mockEmailTokenBaru).toHaveBeenCalledOnce();
    // Token plaintext hanya boleh ke wali lewat sender; tidak boleh bocor ke hasil untuk client.
    const tokenKeWali = (
      mockWaTokenBaru.mock.calls[0][0] as { tokenBaru: string }
    ).tokenBaru;
    expect(tokenKeWali).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(hasil.message).not.toContain(tokenKeWali);
    expect(hasil.message).not.toContain(data.tokenAksesHash);
    // Hash yang disimpan harus hash dari token yang dikirim ke wali.
    const { createHash } = await import("crypto");
    expect(data.tokenAksesHash).toBe(
      createHash("sha256").update(tokenKeWali, "utf8").digest("hex")
    );
  });

  it("menolak menerbitkan token untuk pendaftaran final DITERIMA/DITOLAK", async () => {
    pakaiPendaftaran({ status: "DITERIMA", statusKelulusan: "LULUS" });
    const hasilDiterima = await terbitkanTokenBaruPendaftaran({
      pendaftaranId: "pend-1",
    });
    expect(hasilDiterima.success).toBe(false);
    expect(mockPendaftaranUpdate).not.toHaveBeenCalled();
    expect(mockWaTokenBaru).not.toHaveBeenCalled();
    expect(mockEmailTokenBaru).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockRequireGuruAdmin.mockResolvedValue({
      id: "admin-2",
      role: "SUPER_ADMIN",
      isAdmin: true,
    });
    pakaiPendaftaran({ status: "DITOLAK" });
    const hasilDitolak = await terbitkanTokenBaruPendaftaran({
      pendaftaranId: "pend-1",
    });
    expect(hasilDitolak.success).toBe(false);
    expect(mockPendaftaranUpdate).not.toHaveBeenCalled();
    expect(mockWaTokenBaru).not.toHaveBeenCalled();
    expect(mockEmailTokenBaru).not.toHaveBeenCalled();
  });

  it("mengembalikan gagal bila pengiriman ke wali gagal, agar admin menekan tombol lagi", async () => {
    pakaiPendaftaran();
    mockKirimWali.mockResolvedValueOnce({
      terkirim: false,
      kanal: null,
      kanalTerkirim: [],
      hasil: {},
      error: "provider down",
    });

    const hasil = await terbitkanTokenBaruPendaftaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("Tekan tombol Terbitkan Token Baru lagi");
    expect(mockPendaftaranUpdate).toHaveBeenCalledOnce();
  });

  it("gagal aman bila bukan admin akademik (requireGuruAdmin menolak)", async () => {
    pakaiPendaftaran();
    mockRequireGuruAdmin.mockRejectedValueOnce(new Error("Akses ditolak"));

    const hasil = await terbitkanTokenBaruPendaftaran({ pendaftaranId: "pend-1" });

    expect(hasil.success).toBe(false);
    expect(mockPendaftaranUpdate).not.toHaveBeenCalled();
    expect(mockWaTokenBaru).not.toHaveBeenCalled();
    expect(mockEmailTokenBaru).not.toHaveBeenCalled();
  });
});
