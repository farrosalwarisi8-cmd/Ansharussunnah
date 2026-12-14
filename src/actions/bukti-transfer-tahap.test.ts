// src/actions/bukti-transfer-tahap.test.ts
//
// Fokus: parameter TAHAP pada upload bukti pembayaran PPDB.
// Dipisah dari bukti-transfer.test.ts supaya test lama (satu tahap, token,
// magic bytes) tidak perlu diubah dan aturan baru punya berkas sendiri.

import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPendaftaranFindUnique,
  mockBuktiCreate,
  mockPendaftaranUpdate,
  mockPrismaTransaction,
  mockStorageUpload,
  mockStorageRemove,
  mockValidateFile,
  mockRateLimitAsync,
  mockGetClientIp,
} = vi.hoisted(() => ({
  mockPendaftaranFindUnique: vi.fn(),
  mockBuktiCreate: vi.fn(),
  mockPendaftaranUpdate: vi.fn(),
  mockPrismaTransaction: vi.fn(),
  mockStorageUpload: vi.fn(),
  mockStorageRemove: vi.fn(),
  mockValidateFile: vi.fn(),
  mockRateLimitAsync: vi.fn(),
  mockGetClientIp: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    pendaftaran: { findUnique: mockPendaftaranFindUnique },
    buktiTransferPendaftaran: { create: mockBuktiCreate },
    $transaction: (...args: unknown[]) => mockPrismaTransaction(...args),
  },
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: () => ({
    storage: {
      from: () => ({ upload: mockStorageUpload, remove: mockStorageRemove }),
    },
  }),
}));

vi.mock("@/lib/storage", () => ({
  validateFile: (...args: unknown[]) => mockValidateFile(...args),
  kanonikEkstensiDariFile: async (
    _file: unknown,
    validasi?: { valid: boolean }
  ) => ((validasi?.valid ?? true) ? "pdf" : null),
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimitAsync: (...args: unknown[]) => mockRateLimitAsync(...args),
  getClientIpFromHeaders: (...args: unknown[]) => mockGetClientIp(...args),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { uploadBuktiTransferPendaftaran } from "@/actions/bukti-transfer";
import { hashTokenAkses } from "@/lib/pendaftaran-token";

const TOKEN_PLAIN = "71W2jdYzzAV0FR0DUUPXD2X1seYJfY4Z";

function pendaftaranDasar(overrides: Record<string, unknown> = {}) {
  return {
    id: "pend-1",
    nomorPendaftaran: "REG-2026-00001",
    tokenAksesHash: hashTokenAkses(TOKEN_PLAIN),
    tokenAksesExpiraAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    status: "MENUNGGU_PEMBAYARAN",
    statusKelulusan: "MENUNGGU_SELEKSI",
    statusPembayaranTahap1: "BELUM_BAYAR",
    statusPembayaranTahap2: "BELUM_BAYAR",
    biayaPendaftaran: 100_000,
    biayaDaftarUlang: 300_000,
    biayaUangGedung: 600_000,
    biayaSarpras: 250_000,
    // Snapshot tahap 2 sudah dibuat (konfigurasi daftar ulang tersimpan).
    biayaTahap2Siap: true,
    ...overrides,
  };
}

function makeFormData(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("nomorPendaftaran", "REG-2026-00001");
  fd.set("tokenAkses", TOKEN_PLAIN);
  fd.set("file", new File(["dummy"], "bukti.jpg", { type: "image/jpeg" }));
  for (const [key, value] of Object.entries(overrides)) {
    fd.set(key, value);
  }
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRateLimitAsync.mockResolvedValue({ success: true });
  mockGetClientIp.mockResolvedValue("127.0.0.1");
  mockPendaftaranFindUnique.mockResolvedValue(pendaftaranDasar());
  mockValidateFile.mockResolvedValue({ valid: true });
  mockStorageUpload.mockResolvedValue({ error: null });
  mockStorageRemove.mockResolvedValue({ error: null });
  mockBuktiCreate.mockResolvedValue({});
  mockPendaftaranUpdate.mockResolvedValue({});
  mockPrismaTransaction.mockImplementation(async (cb: unknown) => {
    if (typeof cb === "function") {
      return cb({
        buktiTransferPendaftaran: { create: mockBuktiCreate },
        pendaftaran: { update: mockPendaftaranUpdate },
      });
    }
    return undefined;
  });
});

describe("uploadBuktiTransferPendaftaran — parameter tahap", () => {
  it("tanpa parameter tahap dianggap TAHAP_1 dengan nominal diharapkan = biaya pendaftaran", async () => {
    const hasil = await uploadBuktiTransferPendaftaran(makeFormData());

    expect(hasil.success).toBe(true);
    const data = mockBuktiCreate.mock.calls[0][0].data;
    expect(data.tahapPembayaran).toBe("TAHAP_1");
    expect(data.nominalDiharapkan).toBe(100_000);
    // Hanya tahap 1 yang berubah status.
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap1: "MENUNGGU_VERIFIKASI",
    });
  });

  it("menolak nilai tahap yang tidak dikenal", async () => {
    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_3" })
    );

    expect(hasil.success).toBe(false);
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });

  it("menolak upload tahap 2 sebelum calon santri dinyatakan LULUS", async () => {
    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_2" })
    );

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("LULUS");
    expect(mockBuktiCreate).not.toHaveBeenCalled();
  });

  it("menolak upload tahap 2 bila konfigurasi biaya tahap 2 belum disimpan", async () => {
    mockPendaftaranFindUnique.mockResolvedValue(
      pendaftaranDasar({ statusKelulusan: "LULUS", biayaTahap2Siap: false })
    );

    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_2" })
    );

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("belum dibuka");
    expect(mockBuktiCreate).not.toHaveBeenCalled();
  });

  it("menerima upload tahap 2 dengan daftar ulang 0 (gratis) yang sudah dikonfigurasi", async () => {
    mockPendaftaranFindUnique.mockResolvedValue(
      pendaftaranDasar({
        statusKelulusan: "LULUS",
        biayaDaftarUlang: 0,
        biayaUangGedung: 600_000,
        biayaSarpras: 250_000,
      })
    );

    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_2" })
    );

    expect(hasil.success).toBe(true);
    const data = mockBuktiCreate.mock.calls[0][0].data;
    expect(data.tahapPembayaran).toBe("TAHAP_2");
    expect(data.nominalDiharapkan).toBe(850_000);
  });

  it("menolak upload tahap 2 untuk calon santri TIDAK_LULUS", async () => {
    mockPendaftaranFindUnique.mockResolvedValue(
      pendaftaranDasar({ statusKelulusan: "TIDAK_LULUS" })
    );

    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_2" })
    );

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("tidak lulus");
  });

  it("menerima upload tahap 2 setelah LULUS dan memakai nominal tahap 2", async () => {
    mockPendaftaranFindUnique.mockResolvedValue(
      pendaftaranDasar({
        statusKelulusan: "LULUS",
        statusPembayaranTahap1: "DITERIMA",
        statusPembayaranTahap2: "BELUM_BAYAR",
        status: "MENUNGGU_VERIFIKASI",
      })
    );

    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_2" })
    );

    expect(hasil.success).toBe(true);
    const data = mockBuktiCreate.mock.calls[0][0].data;
    expect(data.tahapPembayaran).toBe("TAHAP_2");
    expect(data.nominalDiharapkan).toBe(1_150_000);
    expect(mockPendaftaranUpdate.mock.calls[0][0].data).toMatchObject({
      statusPembayaranTahap2: "MENUNGGU_VERIFIKASI",
    });
  });

  it("menolak upload tahap 1 ketika tahap 1 sudah menunggu verifikasi", async () => {
    mockPendaftaranFindUnique.mockResolvedValue(
      pendaftaranDasar({
        status: "MENUNGGU_VERIFIKASI",
        statusPembayaranTahap1: "MENUNGGU_VERIFIKASI",
      })
    );

    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ tahapPembayaran: "TAHAP_1" })
    );

    expect(hasil.success).toBe(false);
    expect(hasil.message).toContain("menunggu verifikasi");
  });

  it("menyimpan nominal yang diklaim pendaftar sebagai data, bukan penentu lunas", async () => {
    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ nominalDibayar: "100000" })
    );

    expect(hasil.success).toBe(true);
    expect(mockBuktiCreate.mock.calls[0][0].data.nominalDibayar).toBe(100_000);
  });

  it("menolak nominal klaim yang tidak masuk akal", async () => {
    const hasil = await uploadBuktiTransferPendaftaran(
      makeFormData({ nominalDibayar: "999999999999" })
    );

    expect(hasil.success).toBe(false);
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });

  it("membersihkan file Storage bila transaksi database gagal", async () => {
    mockPrismaTransaction.mockRejectedValue(new Error("db down"));

    const hasil = await uploadBuktiTransferPendaftaran(makeFormData());

    expect(hasil.success).toBe(false);
    expect(mockStorageRemove).toHaveBeenCalledOnce();
    expect(mockBuktiCreate).not.toHaveBeenCalled();
  });
});
