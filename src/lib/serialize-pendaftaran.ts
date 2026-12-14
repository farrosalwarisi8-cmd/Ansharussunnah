// src/lib/serialize-pendaftaran.ts
//
// Serializer Pendaftaran untuk Client Component.
//
// Row Prisma membawa field Decimal (Prisma.Decimal). Next.js menolak
// meneruskan Decimal dari Server Component / Server Action ke Client
// Component: "Only plain objects can be passed... Decimal objects are
// not supported." Karena itu setiap field Decimal WAJIB diubah ke
// number (atau null) sebelum dikembalikan ke klien.
//
// Modul ini murni (tanpa import server) supaya aman diimpor komponen
// client hanya untuk tipenya.

import type {
  BuktiTransferPendaftaran,
  Jenjang,
  Kelas,
  PendaftaranWithRelations,
} from "@/types";

/** Decimal Prisma → number|null. Null tetap null (belum dikonfigurasi). */
export function decimalKeNumber(
  value: { toNumber: () => number } | number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return value.toNumber();
}

export type JenjangClient = Omit<
  Jenjang,
  | "tarifSppBulanan"
  | "biayaPendaftaranPPDB"
  | "biayaUangGedung"
  | "biayaSarpras"
  | "biayaDaftarUlang"
> & {
  tarifSppBulanan: number | null;
  biayaPendaftaranPPDB: number | null;
  biayaUangGedung: number | null;
  biayaSarpras: number | null;
  biayaDaftarUlang: number | null;
  kelas: Kelas[];
};

export type BuktiTransferClient = Omit<
  BuktiTransferPendaftaran,
  "nominalDiharapkan" | "nominalDibayar"
> & {
  nominalDiharapkan: number;
  nominalDibayar: number | null;
};

export type PendaftaranClient = Omit<
  PendaftaranWithRelations,
  | "biayaPendaftaran"
  | "biayaUangGedung"
  | "biayaSarpras"
  | "biayaDaftarUlang"
  | "jenjangTujuan"
  | "buktiTransfer"
> & {
  biayaPendaftaran: number;
  biayaUangGedung: number;
  biayaSarpras: number;
  biayaDaftarUlang: number;
  jenjangTujuan: JenjangClient;
  buktiTransfer: BuktiTransferClient[];
};
export type PendaftaranForClient = PendaftaranClient;

// Alias untuk konsumen client (panel verifikasi).

type DecimalLike = { toNumber: () => number } | number | string | null | undefined;

type JenjangDecimalFields = {
  tarifSppBulanan?: DecimalLike;
  biayaPendaftaranPPDB?: DecimalLike;
  biayaUangGedung?: DecimalLike;
  biayaSarpras?: DecimalLike;
  biayaDaftarUlang?: DecimalLike;
};
type JenjangRow = JenjangDecimalFields & { kelas?: Kelas[] };

/**
 * Serialisasi jenjang (+ relasi kelas/wali bila ada) untuk Client Component.
 * Dipakai `getAdminJenjangList`/`getAdminKelasList` yang mengembalikan
 * `jenjang.tarifSppBulanan` Decimal.
 */
export function serializeJenjangForClient<T extends JenjangDecimalFields>(j: T) {
  return {
    ...j,
    tarifSppBulanan: decimalKeNumber(j.tarifSppBulanan),
    biayaPendaftaranPPDB: decimalKeNumber(j.biayaPendaftaranPPDB),
    biayaUangGedung: decimalKeNumber(j.biayaUangGedung),
    biayaSarpras: decimalKeNumber(j.biayaSarpras),
    biayaDaftarUlang: decimalKeNumber(j.biayaDaftarUlang),
  };
}

/** Serialisasi kelas (+ jenjang.Decimal bila ada) untuk Client Component. */
export function serializeKelasForClient<
  T extends { jenjang?: JenjangDecimalFields | null },
>(k: T): Omit<T, "jenjang"> & { jenjang: ReturnType<typeof serializeJenjangForClient> | null } {
  return {
    ...k,
    jenjang: k.jenjang ? serializeJenjangForClient(k.jenjang) : null,
  };
}

/**
 * Petakan row Pendaftaran Prisma (dengan Decimal) menjadi objek plain
 * yang aman dikirim ke Client Component. Field non-Decimal diteruskan
 * apa adanya; hanya field Decimal yang dikonversi.
 */
export function serializePendaftaranForClient(
  row: PendaftaranWithRelations,
): PendaftaranClient {
  const { jenjangTujuan, buktiTransfer, ...rest } = row;
  return {
    ...rest,
    biayaPendaftaran: decimalKeNumber(row.biayaPendaftaran) ?? 0,
    biayaUangGedung: decimalKeNumber(row.biayaUangGedung) ?? 0,
    biayaSarpras: decimalKeNumber(row.biayaSarpras) ?? 0,
    biayaDaftarUlang: decimalKeNumber(row.biayaDaftarUlang) ?? 0,
    jenjangTujuan: {
      ...jenjangTujuan,
      tarifSppBulanan: decimalKeNumber(jenjangTujuan.tarifSppBulanan),
      biayaPendaftaranPPDB: decimalKeNumber(
        jenjangTujuan.biayaPendaftaranPPDB,
      ),
      biayaUangGedung: decimalKeNumber(jenjangTujuan.biayaUangGedung),
      biayaSarpras: decimalKeNumber(jenjangTujuan.biayaSarpras),
      biayaDaftarUlang: decimalKeNumber(jenjangTujuan.biayaDaftarUlang),
      kelas: jenjangTujuan.kelas ?? [],
    },
    buktiTransfer: buktiTransfer.map((b) => ({
      ...b,
      nominalDiharapkan: decimalKeNumber(b.nominalDiharapkan) ?? 0,
      nominalDibayar: decimalKeNumber(b.nominalDibayar),
    })),
  };
}
