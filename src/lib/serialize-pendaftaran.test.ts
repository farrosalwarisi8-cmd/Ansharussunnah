// src/lib/serialize-pendaftaran.test.ts
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  decimalKeNumber,
  serializeJenjangForClient,
  serializePendaftaranForClient,
} from "./serialize-pendaftaran";
import type { PendaftaranWithRelations } from "@/types";

function buatPendaftaran(): PendaftaranWithRelations {
  return {
    id: "pend-1",
    nomorPendaftaran: "REG-2026-1",
    namaLengkap: "Uji",
    biayaPendaftaran: new Prisma.Decimal(100000),
    biayaUangGedung: new Prisma.Decimal(250000),
    biayaSarpras: new Prisma.Decimal(50000),
    biayaDaftarUlang: new Prisma.Decimal(75000),
    jenjangTujuan: {
      id: "jenjang-1",
      tarifSppBulanan: new Prisma.Decimal(500000),
      biayaPendaftaranPPDB: new Prisma.Decimal(100000),
      biayaUangGedung: new Prisma.Decimal(250000),
      biayaSarpras: new Prisma.Decimal(50000),
      biayaDaftarUlang: null,
      kelas: [],
    },
    buktiTransfer: [
      {
        id: "bukti-1",
        nominalDiharapkan: new Prisma.Decimal(375000),
        nominalDibayar: null,
      },
    ],
  } as unknown as PendaftaranWithRelations;
}

describe("decimalKeNumber", () => {
  it("mengubah Decimal ke number", () => {
    expect(decimalKeNumber(new Prisma.Decimal(123))).toBe(123);
  });
  it("null/undefined tetap null", () => {
    expect(decimalKeNumber(null)).toBeNull();
    expect(decimalKeNumber(undefined)).toBeNull();
  });
  it("number finite diteruskan", () => {
    expect(decimalKeNumber(42)).toBe(42);
    expect(decimalKeNumber(Number.NaN)).toBeNull();
  });
  it("string numerik diubah, string lain null", () => {
    expect(decimalKeNumber("1500")).toBe(1500);
    expect(decimalKeNumber("abc")).toBeNull();
  });
});

describe("serializePendaftaranForClient", () => {
  it("semua field Decimal menjadi number/null (aman untuk Client Component)", () => {
    const hasil = serializePendaftaranForClient(buatPendaftaran());
    expect(hasil.biayaPendaftaran).toBe(100000);
    expect(hasil.jenjangTujuan.biayaDaftarUlang).toBeNull();
    expect(hasil.buktiTransfer[0].nominalDiharapkan).toBe(375000);
    expect(hasil.buktiTransfer[0].nominalDibayar).toBeNull();
    expect(JSON.stringify(hasil)).not.toContain("Decimal");
  });

  it("serializeJenjangForClient mengubah tarifSppBulanan Decimal", () => {
    const hasil = serializeJenjangForClient({
      tarifSppBulanan: new Prisma.Decimal(500000),
      biayaDaftarUlang: null,
    });
    expect(hasil.tarifSppBulanan).toBe(500000);
    expect(hasil.biayaDaftarUlang).toBeNull();
  });
});
