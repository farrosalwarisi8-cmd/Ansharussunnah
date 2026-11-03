"use client"

import * as React from "react"
import { getRaporSiswa, getRaporAnak } from "@/actions/rapor"
import { getDaftarPeriodeAjaran } from "@/actions/periode-ajaran"
import { Card, CardContent } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { Button } from "@/components/ui/button"
import Image from "next/image"
import { Printer, Award, CalendarCheck2, Trophy } from "lucide-react"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { angkaKeTerbilang, angkaKeHuruf } from "@/lib/terbilang"
import { RaporCetakIndividu, type RaporCetakData } from "@/components/dashboard/rapor-cetak-individu"

function formatTanggal(dateStr: string | null | undefined): string {
  if (!dateStr) return "-"
  try {
    return new Date(dateStr).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  } catch {
    return dateStr
  }
}

function cleanupPrintMode(judulAsli?: string) {
  document.body.classList.remove("print-mode")
  if (typeof judulAsli === "string") document.title = judulAsli
}

async function tungguLogoCetak() {
  const root = document.querySelector(".print-only")
  const logo = root?.querySelector<HTMLImageElement>("img")
  if (!logo) return
  if (logo.complete && logo.naturalWidth > 0) return
  await Promise.race([
    new Promise<void>((resolve) => {
      logo.addEventListener("load", () => resolve(), { once: true })
      logo.addEventListener("error", () => resolve(), { once: true })
    }),
    new Promise<void>((resolve) => setTimeout(() => resolve(), 4000)),
  ])
}

async function cetakRapor(namaDokumen?: string) {
  const judulAsli = document.title
  // Judul dokumen yang bersih agar header cetak browser tidak menampilkan
  // judul tab LMS. Header/footer bawaan browser (tanggal + nama file) hanya
  // bisa dimatikan dari pengaturan browser (Headers and footers off).
  if (namaDokumen) document.title = namaDokumen
  document.body.classList.add("print-mode")
  // Tunggu logo selesai dimuat agar pratinjau cetak tidak polos.
  await tungguLogoCetak()
  // Beri jeda satu frame agar browser menerapkan display print-only
  // sebelum dialog cetak dibuka (mencegah pratinjau kosong).
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  window.addEventListener("afterprint", () => cleanupPrintMode(judulAsli), { once: true })
  window.print()
  window.setTimeout(() => cleanupPrintMode(judulAsli), 5000)
}

function labelSemester(periode: { nama: string; semester: string; tahunAjaran: string }): string {
  const sem = periode.semester?.toLowerCase().includes("genap") ? "Genap" : "Ganjil"
  return `Semester ${sem} • ${periode.tahunAjaran}`
}

function nilaiAkhirAtauKosong(
  sub: RaporData["nilaiPerMapel"][number]
): number | null {
  const mentah =
    sub.nilaiAkhir === null || sub.nilaiAkhir === undefined
      ? null
      : Number(sub.nilaiAkhir)
  if (mentah === null || Number.isNaN(mentah)) return null
  return Math.round(mentah)
}

function keRaporCetak(raporData: RaporData): RaporCetakData {
  const nama = raporData.identitas.nama || raporData.identitas.namaSiswa || "Santri"
  return {
    nama,
    kelas: raporData.identitas.kelas,
    nisn: raporData.identitas.nisn,
    semester: labelSemester(raporData.periode),
    tahunAjaran: raporData.periode.tahunAjaran,
    periodeNama: raporData.periode.nama,
    tanggalRapor: raporData.periode.tanggalRapor,
    nilai: raporData.nilaiPerMapel.map((m) => ({
      mataPelajaran: m.mataPelajaran,
      angka: nilaiAkhirAtauKosong(m),
    })),
    kehadiran: raporData.kehadiran,
    catatanWali: raporData.catatan,
    peringkat: raporData.ranking,
    daftarMapel: raporData.daftarMapel,
  }
}

type PeriodeItem = { id: string; nama: string; tahunAjaran: string; semester: string; aktif?: boolean }
type RaporData = {
  identitas: { nama?: string; namaSiswa?: string; nisn: string; kelas: string; jenjang: string }
  periode: { nama: string; tahunAjaran: string; semester: string; tanggalRapor?: string | null }
  bulan?: number
  jenisRapor?: string
  daftarMapel?: string[]
  nilaiPerMapel: Array<{
    mataPelajaran: string
    rataRataUjian: number
    rataRataTugas: number
    nilaiGabungan: number
    nilaiAkhir?: number | null
    jumlahUjian: number
    jumlahTugas: number
  }>
  rataRataKeseluruhan: number
  rataRataKeseluruhanAkhir?: number
  kehadiran: { total: number; hadir: number; sakit: number; izin: number; alpha: number; persentase: string }
  catatan?: string | null
  ranking?: number | null
  peringkatOtomatis?: number | null
  sikap?: {
    kedisiplinan: number | null
    kemandirian: number | null
    tingkahLaku: string | null
    prestasi: string | null
  }
}

export function SiswaOrangTuaRaporView({
  isParent,
  selectedChild,
}: {
  isParent: boolean
  selectedChild: { id: string; nama: string } | null
}) {
  const [periodes, setPeriodes] = React.useState<PeriodeItem[]>([])
  const [selectedPeriodeId, setSelectedPeriodeId] = React.useState<string>("")
  const [raporData, setRaporData] = React.useState<RaporData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [fetchingRapor, setFetchingRapor] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Tombol header "Cetak / Download PDF" memicu event global ini agar yang
  // tercetak template rapor, bukan tampilan layar.


  React.useEffect(() => {
    const handler = () => {
      const nama = raporData?.identitas.nama || raporData?.identitas.namaSiswa || "Santri"
      void cetakRapor(`Rapor-${nama.replace(/\s+/g, "-")}`)
    }
    window.addEventListener("rapor:cetak", handler)
    return () => window.removeEventListener("rapor:cetak", handler)
  }, [raporData])

  // Fetch available periods
  React.useEffect(() => {
    async function fetchPeriodes() {
      setLoading(true)
      try {
        const result = await getDaftarPeriodeAjaran()
        if (result.success && result.data) {
          const data = result.data as PeriodeItem[]
          setPeriodes(data)
          // Default ke periode aktif bila ada, jika tidak pakai yang terbaru.
          const aktif = data.find((p) => p.aktif) || data[0]
          if (aktif) {
            setSelectedPeriodeId(aktif.id)
          }
        }
      } catch {
        // Ignore — periodes might not be available
      } finally {
        setLoading(false)
      }
    }
    fetchPeriodes()
  }, [])

  // Fetch rapor when period or child changes
  React.useEffect(() => {
    async function fetchRapor() {
      if (!selectedPeriodeId) {
        setRaporData(null)
        return
      }

      setFetchingRapor(true)
      setError(null)
      try {
        let result
        if (isParent && selectedChild) {
          result = await getRaporAnak(selectedChild.id, selectedPeriodeId, 0)
        } else {
          result = await getRaporSiswa(selectedPeriodeId, 0)
        }

        if (result.success && result.data) {
          setRaporData(result.data as RaporData)
        } else {
          setError(result.message || "Gagal memuat data rapor")
          setRaporData(null)
        }
      } catch {
        setError("Gagal memuat data rapor")
        setRaporData(null)
      } finally {
        setFetchingRapor(false)
      }
    }
    fetchRapor()
  }, [selectedPeriodeId, isParent, selectedChild])

  if (isParent && !selectedChild) {
    return (
      <EmptyState
        title="Pilih Anak Terlebih Dahulu"
        description="Gunakan selector di atas untuk memilih anak yang ingin dipantau."
      />
    )
  }

  if (loading) {
    return (
<PageSkeleton label="Memuat data..." />
    )
  }

  if (periodes.length === 0) {
    return <EmptyState title="Belum Ada Periode Ajaran" description="Belum ada periode ajaran yang tersedia." />
  }

  const periodeAktif = periodes.find((p) => p.id === selectedPeriodeId) || null
  const riwayat = periodes.filter((p) => p.id !== selectedPeriodeId)

  return (
    <div className="space-y-6">
      {/* Langkah 1-2: pilih anak sudah di atas, pilih semester di sini */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-yellow-500 text-xs font-black text-white">2</span>
            Pilih Semester
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <select
              value={selectedPeriodeId}
              onChange={(e) => setSelectedPeriodeId(e.target.value)}
              className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-yellow-500"
            >
              {periodes.map((p) => (
                <option key={p.id} value={p.id}>
                  {labelSemester({ nama: p.nama, semester: p.semester, tahunAjaran: p.tahunAjaran })}
                  {p.aktif ? " • Aktif" : ""}
                </option>
              ))}
            </select>
            {periodeAktif && (
              <span className="text-xs text-slate-500">
                {periodeAktif.aktif
                  ? "Ini semester berjalan. Nilai baru masuk ke sini."
                  : "Ini riwayat semester lalu. Nilai tidak berubah."}
              </span>
            )}
          </div>
          {riwayat.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {riwayat.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPeriodeId(p.id)}
                  className="text-xs font-semibold text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-xl px-3 py-1.5 hover:bg-yellow-100"
                >
                  Lihat {labelSemester({ nama: p.nama, semester: p.semester, tahunAjaran: p.tahunAjaran })}
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {fetchingRapor && (
<PageSkeleton label="Memuat rapor..." />
      )}

      {!fetchingRapor && error && (
        <EmptyState title="Gagal Memuat Rapor" description={error} />
      )}

      {!fetchingRapor && !error && raporData && (
        <DigitalRaporCard raporData={raporData} />
      )}

      {/* Template cetak selalu di-render agar tombol Cetak tidak menghasilkan
          halaman kosong: bila rapor gagal dimuat, kirim identitas + daftar
          mapel kosong sehingga kop, tabel, dan tanda tangan tetap tampil. */}
      <RaporCetakIndividu
        data={
          raporData
            ? keRaporCetak(raporData)
            : {
                nama: selectedChild?.nama || "Santri",
                kelas: "-",
                semester: periodeAktif ? labelSemester(periodeAktif) : "-",
                tahunAjaran: periodeAktif?.tahunAjaran || "-",
                nilai: [],
              }
        }
      />
    </div>
  )
}

/* ========================================================================= */
/* DIGITAL RAPOR FORMAL COMPONENT (REAL DATA)                                */
/* ========================================================================= */
function useCetakRapor() {
  const [mencetak, setMencetak] = React.useState(false)
  const tanganiCetak = React.useCallback(async () => {
    setMencetak(true)
    try {
      await cetakRapor()
    } finally {
      setMencetak(false)
    }
  }, [])
  return { mencetak, tanganiCetak }
}

function DigitalRaporCard({ raporData }: { raporData: RaporData }) {
  const { mencetak, tanganiCetak } = useCetakRapor()
  const studentName = raporData.identitas.nama || raporData.identitas.namaSiswa || "Santri"

  const rerata =
    raporData.rataRataKeseluruhanAkhir ?? Number(raporData.rataRataKeseluruhan)
  const rerataTampil = Number(rerata).toFixed(1)
  const nilaiSederhana = raporData.nilaiPerMapel.map((sub) => {
    const angka = nilaiAkhirAtauKosong(sub)
    return {
      mataPelajaran: sub.mataPelajaran,
      angka,
      huruf: angka === null ? "" : angkaKeHuruf(angka),
      terbilang: angka === null ? "" : angkaKeTerbilang(angka),
    }
  })

  return (
    <Card className="shadow-xl overflow-hidden print:border-none print:shadow-none">
      {/* Formal Header */}
      <div className="batik-dark text-white p-6 sm:p-8 text-center border-b border-yellow-500/20">
        <div className="w-12 h-12 rounded-2xl overflow-hidden relative mx-auto mb-3 shadow-md">
          <Image src="/anshorussunnah-logo.webp" alt="Logo Anshorussunnah" fill sizes="48px" className="object-contain" />
        </div>
        <h2 className="text-xl sm:text-2xl font-black tracking-tight uppercase">
          Rapor Hasil Belajar
        </h2>
        <p className="text-xs sm:text-sm text-yellow-300/90 font-medium mt-1">
          {studentName} • {raporData.identitas.kelas} • {labelSemester(raporData.periode)}
        </p>
      </div>

      <CardContent className="p-6 sm:p-8 space-y-6">
        {/* Ringkasan 3 langkah mudah */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-yellow-50 border border-yellow-200 text-center">
            <Award className="h-5 w-5 mx-auto text-yellow-600" />
            <p className="text-xs text-yellow-700 font-semibold mt-1">Rata-rata Nilai</p>
            <p className="text-2xl font-black text-yellow-800">{rerataTampil}</p>
          </div>
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
            <Trophy className="h-5 w-5 mx-auto text-emerald-600" />
            <p className="text-xs text-emerald-700 font-semibold mt-1">Peringkat Kelas</p>
            <p className="text-2xl font-black text-emerald-800">
              {raporData.ranking ? `#${raporData.ranking}` : "-"}
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-center">
            <CalendarCheck2 className="h-5 w-5 mx-auto text-sky-600" />
            <p className="text-xs text-sky-700 font-semibold mt-1">Kehadiran</p>
            <p className="text-2xl font-black text-sky-800">{raporData.kehadiran.persentase}</p>
            <p className="text-[11px] text-sky-600">
              {raporData.kehadiran.hadir} hadir • {raporData.kehadiran.sakit} sakit • {raporData.kehadiran.izin} izin • {raporData.kehadiran.alpha} tanpa keterangan
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => void tanganiCetak()}
          disabled={mencetak}
          className="w-full sm:w-auto rounded-xl min-h-[48px] text-sm font-bold"
        >
          <Printer className="h-4 w-4 mr-2" />
          {mencetak ? "Menyiapkan Cetakan..." : "Cetak Rapor"}
        </Button>

        {/* Daftar nilai sederhana */}
        {nilaiSederhana.length > 0 ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="p-3 pl-4">Mata Pelajaran</th>
                  <th className="p-3 text-center">Angka</th>
                  <th className="p-3 text-center">Huruf</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {nilaiSederhana.map((sub) => (
                  <tr key={sub.mataPelajaran} className="hover:bg-slate-50/60">
                    <td className="p-3 pl-4 font-bold text-slate-800">
                      {sub.mataPelajaran}
                      <span className="block text-[11px] font-normal text-slate-500">{sub.terbilang}</span>
                    </td>
                    <td className="p-3 text-center font-black text-yellow-700 text-lg">
                      {sub.angka ?? ""}
                    </td>
                    <td className="p-3 text-center font-bold text-slate-700">
                      {sub.huruf}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Belum Ada Nilai Semester Ini"
            description="Nilai akan muncul di sini setelah guru memasukkan nilai tugas dan ujian semester berjalan. Semester lalu bisa dilihat lewat tombol Riwayat di atas."
          />
        )}

        {/* Penilaian Sikap & Perilaku */}
        <SikapSection sikap={raporData.sikap} />

        {/* Catatan wali dengan bahasa sederhana */}
        <div className="p-4 rounded-2xl bg-yellow-50/70 border border-yellow-200 space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-yellow-800 block">
            Pesan Wali Kelas
          </span>
          {raporData.catatan ? (
            <p className="text-xs sm:text-sm text-yellow-900 leading-relaxed">
              {raporData.catatan}
            </p>
          ) : (
            <p className="text-xs text-yellow-600 italic">Belum ada pesan wali kelas untuk semester ini.</p>
          )}
          {raporData.periode.tanggalRapor && (
            <p className="text-[11px] text-yellow-700">
              Diterbitkan: {formatTanggal(raporData.periode.tanggalRapor)}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/* ========================================================================= */
/* PENILAIAN SIKAP & PERILAKU (input manual wali kelas)                      */
/* ========================================================================= */
function SikapSection({ sikap }: { sikap?: RaporData["sikap"] }) {
  const hasSikap = !!(
    sikap &&
    (sikap.kedisiplinan != null ||
      sikap.kemandirian != null ||
      sikap.tingkahLaku ||
      sikap.prestasi)
  )

  if (!hasSikap) {
    return (
      <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200">
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 block">
          Penilaian Sikap &amp; Perilaku
        </span>
        <p className="text-xs text-emerald-600 italic mt-1">
          Belum ada penilaian sikap dari wali kelas.
        </p>
      </div>
    )
  }

  return (
    <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3">
      <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 block">
        Penilaian Sikap &amp; Perilaku
      </span>
      <div className="grid grid-cols-2 gap-3 max-w-xs">
        <div className="rounded-xl bg-white/70 border border-emerald-100 px-3 py-2">
          <span className="text-[11px] text-emerald-700/70 block">Kedisiplinan</span>
          <strong className="text-sm text-emerald-900">{sikap!.kedisiplinan ?? "-"}</strong>
        </div>
        <div className="rounded-xl bg-white/70 border border-emerald-100 px-3 py-2">
          <span className="text-[11px] text-emerald-700/70 block">Kemandirian</span>
          <strong className="text-sm text-emerald-900">{sikap!.kemandirian ?? "-"}</strong>
        </div>
      </div>
      {sikap!.tingkahLaku && (
        <div className="rounded-xl bg-white/70 border border-emerald-100 px-3 py-2">
          <span className="text-[11px] text-emerald-700/70 block">Tingkah Laku / Perilaku</span>
          <p className="text-sm text-emerald-900">{sikap!.tingkahLaku}</p>
        </div>
      )}
      {sikap!.prestasi && (
        <div className="rounded-xl bg-white/70 border border-emerald-100 px-3 py-2">
          <span className="text-[11px] text-emerald-700/70 block">Prestasi / Capaian</span>
          <p className="text-sm text-emerald-900">{sikap!.prestasi}</p>
        </div>
      )}
    </div>
  )
}
