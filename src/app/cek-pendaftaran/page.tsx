// src/app/cek-pendaftaran/page.tsx

"use client";

import * as React from "react";
import { Search, ArrowLeft, Loader2, FileText } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { KEMAMPUAN_BY_STATUS, hitungStatusTampilan } from "./kemampuan-status";

// Baris checklist dokumen di kartu hasil cek status.
function DokumenStatusItem({
  label,
  sudah,
}: {
  label: string;
  sudah: boolean;
}) {
  return (
    <li
      className={
        "flex items-center justify-between gap-2 " +
        (sudah ? "text-emerald-700" : "text-amber-700")
      }
    >
      <span>{label}</span>
      <span className="font-semibold">
        {sudah ? "\u2714 sudah diunggah" : "\u25CF BELUM diunggah"}
      </span>
    </li>
  );
}

export default function CekPendaftaranPage() {
  const [nomor, setNomor] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [searched, setSearched] = React.useState(false);
  const [result, setResult] = React.useState<{
    found: boolean;
    data?: {
      nomorPendaftaran: string;
      namaLengkap: string;
      status: string;
      statusKelulusan?: string | null;
      statusPembayaranTahap1?: string | null;
      statusPembayaranTahap2?: string | null;
      jenjangTujuan: string;
      alasanPenolakan?: string | null;
      // Status kelengkapan dokumen dari API (boolean, tanpa path file), dihitung
      // oleh helper yang sama dengan halaman upload/panel admin/dashboard wali.
      dokumen?: {
        kartuKeluarga: boolean;
        akteLahir: boolean;
        foto: boolean;
        lainnya: number;
        jumlahLengkap: number;
      };
    };
  } | null>(null);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!nomor.trim()) return;
    setLoading(true);
    setSearched(true);
    setResult(null);

    try {
      const res = await fetch(
        `/api/cek-pendaftaran?nomor=${encodeURIComponent(nomor.trim())}`,
      );
      const data = await res.json();

      if (data.success && data.data) {
        setResult({ found: true, data: data.data });
      } else {
        setResult({ found: false });
      }
    } catch {
      setResult({ found: false });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      {/* Header */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md sticky top-0 z-50">
        <div className="container mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden relative">
              <Image
                src="/anshorussunnah-logo.webp"
                alt="Logo Anshorussunnah"
                fill
                sizes="36px"
                className="object-contain"
                priority
              />
            </div>
            <span className="font-extrabold text-base text-slate-800">
              Anshorussunnah
            </span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-500 hover:text-yellow-600 transition-colors min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali</span>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8 sm:py-16 max-w-xl flex-1 flex flex-col justify-center">
        <Card className="border-slate-200/80 bg-white shadow-xl rounded-3xl overflow-hidden">
          <CardHeader className="text-center pb-4 pt-8">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-yellow-50 text-yellow-500 flex items-center justify-center mb-3">
              <Search className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl sm:text-2xl font-extrabold text-slate-800">
              Cek Status Pendaftaran
            </CardTitle>
            <CardDescription className="text-slate-500 text-xs sm:text-sm max-w-md mx-auto">
              Masukkan Nomor Pendaftaran resmi yang Anda terima saat mendaftar
              (contoh: REG-2024-00001-A1B2).
            </CardDescription>
          </CardHeader>

          <CardContent className="p-6 sm:p-8 pt-2 space-y-6">
            <form
              onSubmit={handleSearch}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <Input
                placeholder="REG-2024-00001-A1B2"
                value={nomor}
                onChange={(e) => setNomor(e.target.value)}
                className="h-12 rounded-xl text-base sm:text-sm uppercase tracking-wider font-mono"
                required
              />
              <Button
                type="submit"
                disabled={loading || !nomor.trim()}
                className="h-12 px-6 rounded-xl bg-yellow-500 hover:bg-yellow-600 text-white font-bold shrink-0 min-h-[48px]"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <Search className="h-4 w-4 mr-1.5" />
                    Cek Status
                  </>
                )}
              </Button>
            </form>

            {/* Not Found State */}
            {searched && result && !result.found && (
              <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-2 animate-in fade-in">
                <p className="font-bold text-rose-900 text-sm">
                  Nomor Pendaftaran Tidak Ditemukan
                </p>
                <p className="text-xs text-rose-600 leading-relaxed">
                  Mohon pastikan nomor yang Anda ketik sesuai dengan bukti
                  pendaftaran Anda. Hubungi panitia jika mengalami kendala.
                </p>
              </div>
            )}

            {/* Result Found State */}
            {result?.found && result.data && (
              <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-4 animate-in fade-in">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    No. Registrasi
                  </span>
                  <span className="font-mono font-bold text-yellow-700 text-sm">
                    {result.data.nomorPendaftaran}
                  </span>
                </div>

                <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                  <span className="text-xs font-semibold text-slate-500">
                    Nama Calon Santri
                  </span>
                  <span className="font-bold text-slate-800 text-sm">
                    {result.data.namaLengkap}
                  </span>
                </div>

                <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                  <span className="text-xs font-semibold text-slate-500">
                    Jenjang Tujuan
                  </span>
                  <span className="font-semibold text-slate-700 text-sm">
                    {result.data.jenjangTujuan}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-semibold text-slate-500">
                    Status Pendaftaran
                  </span>
                  <StatusBadge
                    status={
                      result.data.status as
                        "MENUNGGU_VERIFIKASI" | "DITERIMA" | "DITOLAK"
                    }
                    size="lg"
                  />
                </div>

                {result.data.status === "DITOLAK" &&
                  result.data.alasanPenolakan && (
                    <div className="p-3.5 rounded-xl bg-rose-100 border border-rose-200 text-rose-900 text-xs">
                      <span className="font-bold block mb-1">
                        Catatan Panitia:
                      </span>
                      <p>{result.data.alasanPenolakan}</p>
                    </div>
                  )}

                {/* Status kelengkapan dokumen — email konfirmasi pendaftaran
                    menjanjikan status berkas di halaman ini. Sumbernya boolean
                    dari API, jadi tidak ada path file yang terekspos. */}
                {result.data.dokumen && (
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs space-y-2">
                    <span className="font-bold block text-slate-700">
                      Status Dokumen Pendukung
                      {typeof result.data.dokumen.jumlahLengkap === "number" && (
                        <span className="font-normal text-slate-500">
                          {" "}
                          — {result.data.dokumen.jumlahLengkap} dari 2 berkas utama
                          sudah tercatat
                        </span>
                      )}
                    </span>
                    <ul className="space-y-1">
                      <DokumenStatusItem
                        label="Kartu Keluarga (KK)"
                        sudah={result.data.dokumen.kartuKeluarga}
                      />
                      <DokumenStatusItem
                        label="Akta Kelahiran"
                        sudah={result.data.dokumen.akteLahir}
                      />
                    </ul>
                    {result.data.dokumen.lainnya > 0 && (
                      <p className="m-0 text-slate-500">
                        +{result.data.dokumen.lainnya} dokumen tambahan
                      </p>
                    )}
                    <p className="m-0 text-slate-400">
                      {result.data.status === "DITERIMA"
                        ? "Pendaftaran sudah diterima, jadi pelengkapan berkas dilanjutkan dari dashboard wali (butuh login), bukan dari halaman ini."
                        : "Berkas yang belum tercatat masih bisa diunggah melalui tombol di bawah (jika tersedia)."}
                    </p>
                  </div>
                )}

                {(() => {
                  const k = KEMAMPUAN_BY_STATUS[result.data.status];
                  // Status tampilan diturunkan dari tiga sumbu (alur, kelulusan,
                  // pembayaran per tahap) supaya wali melihat tahap yang aktif,
                  // bukan enum internal.
                  const tampilan = hitungStatusTampilan({
                    status: result.data.status,
                    statusKelulusan: result.data.statusKelulusan,
                    statusPembayaranTahap1: result.data.statusPembayaranTahap1,
                    statusPembayaranTahap2: result.data.statusPembayaranTahap2,
                  });
                  return (
                    <div className="space-y-3">
                      <div
                        className={`p-3.5 rounded-xl border text-xs ${tampilan.panelClass}`}
                      >
                        <span className="font-bold block mb-1">
                          {tampilan.judul}
                        </span>
                        <p className="m-0">{tampilan.penjelasan}</p>
                      </div>

                      {(tampilan.bolehBuktiTahap1 ||
                        tampilan.bolehBuktiTahap2) && (
                        // OTP dihapus dari alur: tombol bukti pembayaran tidak
                        // lagi bergantung pada verifikasi email. Halaman upload
                        // + server action tetap memvalidasi status & token.
                        <Button
                          asChild
                          className="w-full h-11 rounded-xl bg-yellow-600 hover:bg-yellow-700 text-white font-bold text-sm"
                        >
                          <Link
                            href={`/pendaftaran/${result.data.nomorPendaftaran}/upload-bukti`}
                          >
                            <FileText className="h-4 w-4 mr-2" />
                            {tampilan.bolehBuktiTahap2
                              ? "Unggah Bukti Pembayaran Tahap 2"
                              : "Unggah Bukti Pembayaran Tahap 1"}
                          </Link>
                        </Button>
                      )}

                      {k?.bolehBerkas && (
                        // Sama seperti bukti: tanpa gerbang email. Penjelasan
                        // kebutuhan token akses sudah ada di catatan di bawah.
                        <Button
                          asChild
                          variant="outline"
                          className="w-full h-11 rounded-xl text-slate-700 border-slate-300 font-semibold text-sm"
                        >
                          <Link
                            href={`/pendaftaran/${result.data.nomorPendaftaran}/upload-dokumen`}
                          >
                            <FileText className="h-4 w-4 mr-2" />
                            Unggah / Lengkapi Dokumen
                          </Link>
                        </Button>
                      )}
                    </div>
                  );
                })()}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Halaman ini hanya menampilkan status. Untuk mengunggah berkas
                  atau bukti transfer, buka halaman unggah dengan nomor dan
                  token akses pendaftaran Anda — nomor pendaftaran saja tidak
                  cukup.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <footer className="py-6 text-center text-xs text-slate-400">
        &copy; {new Date().getFullYear()} Anshorussunnah
      </footer>
    </div>
  );
}
