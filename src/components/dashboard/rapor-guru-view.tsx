"use client"

import * as React from "react"
import {
  createOrUpdateCatatanRapor,
  getCatatanRaporDetail,
  getRekapRaporKelas,
} from "@/actions/rapor"
import { getPeriodeAjaranAktif, getDaftarPeriodeAjaran } from "@/actions/periode-ajaran"
import { getDaftarKelasYangDiajarGuru } from "@/actions/guru-kelas"
import { getSiswaByKelas } from "@/actions/absensi"
import { labelJenisRapor } from "@/lib/bulan"
import { peranOptionSuffix, type PeranKelas } from "@/lib/kelas-peran"
import { PeranKelasBadge, PeranKelasLegend } from "@/components/ui/peran-kelas-badge"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { Loader2, BarChart2, Save, Printer } from "lucide-react"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { RaporCetakIndividu, type RaporCetakData } from "@/components/dashboard/rapor-cetak-individu"
import { angkaKeTerbilang } from "@/lib/terbilang"

type KelasItem = {
  kelasId: string
  namaKelas: string
  jenjang: string
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  jumlahSiswa: number
  peran?: PeranKelas
}

type SiswaOption = {
  siswaId: string
  nama: string
  nisn: string | null
}

type CatatanDetail = {
  catatan?: {
    catatan: string
    ranking: number | null
    kedisiplinan: number | null
    kemandirian: number | null
    tingkahLaku: string | null
    prestasi: string | null
  }
}

type RekapData = {
  totalSiswa: number
  periode?: { id: string; nama: string; tahunAjaran?: string; tanggalRapor?: string | null; semester?: string | null }
  rekap: Array<{
    siswaId: string
    nama: string
    nisn: string
    rataRataKeseluruhan: number
    rataRataKeseluruhanAdj?: number | null
    jumlahMapel: number
    kehadiran: string
    totalAlpha: number
    totalHadir?: number | null
    totalSakit?: number | null
    totalIzin?: number | null
    ranking: number | null
    peringkatOtomatis: number | null
    hasCatatan: boolean
    nilaiMapel: Array<{
      mataPelajaran: string
      jumlahTugas: number
      jumlahUjian: number
      rataRataTugas: number
      rataRataUjian: number
      nilaiGabungan: number
      nilaiAkhirMapel?: number | null
      nilaiAkhirMapelAdj?: number | null
    }>
  }>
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

function keRaporCetakDariRekap(
  rekap: RekapData["rekap"][number] | undefined,
  periode: RekapData["periode"],
  kelasNama: string
): RaporCetakData | null {
  if (!rekap) return null
  return {
    nama: rekap.nama,
    kelas: kelasNama,
    nisn: rekap.nisn,
    semester: periode?.nama,
    tahunAjaran: periode?.tahunAjaran,
    periodeNama: periode?.nama,
    tanggalRapor: periode?.tanggalRapor,
    nilai: rekap.nilaiMapel.map((m) => {
      const angka = m.nilaiAkhirMapelAdj ?? m.nilaiAkhirMapel ?? null
      return {
        mataPelajaran: m.mataPelajaran,
        angka: angka === null || angka === undefined ? null : Math.round(Number(angka)),
      }
    }),
    daftarMapel: rekap.nilaiMapel.map((m) => m.mataPelajaran),
    kehadiran: {
      total: 0,
      hadir: rekap.totalHadir ?? 0,
      sakit: rekap.totalSakit ?? 0,
      izin: rekap.totalIzin ?? 0,
      alpha: rekap.totalAlpha ?? 0,
    },
    peringkat: rekap.ranking ?? rekap.peringkatOtomatis,
    catatanWali: null,
  }
}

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

function applyCatatanDetail(
  detail: CatatanDetail | null,
  setters: {
    setCatatan: (v: string) => void
    setRanking: (v: string) => void
    setKedisiplinan: (v: string) => void
    setKemandirian: (v: string) => void
    setTingkahLaku: (v: string) => void
    setPrestasi: (v: string) => void
  }
) {
  const c = detail?.catatan
  setters.setCatatan(c?.catatan ?? "")
  setters.setRanking(c?.ranking != null ? String(c.ranking) : "")
  setters.setKedisiplinan(c?.kedisiplinan != null ? String(c.kedisiplinan) : "")
  setters.setKemandirian(c?.kemandirian != null ? String(c.kemandirian) : "")
  setters.setTingkahLaku(c?.tingkahLaku ?? "")
  setters.setPrestasi(c?.prestasi ?? "")
}

export function GuruRaporView() {
  const { toast } = useToast()
  const [kelasList, setKelasList] = React.useState<KelasItem[]>([])
  const [kelasId, setKelasId] = React.useState("")
  const [loadingKelas, setLoadingKelas] = React.useState(true)
  const [periodeAjaranId, setPeriodeAjaranId] = React.useState("")
  const [periodeList, setPeriodeList] = React.useState<Array<{ id: string; nama: string; tahunAjaran: string; semester: string; aktif?: boolean }>>([])

  const [students, setStudents] = React.useState<SiswaOption[]>([])
  const [selectedStudentId, setSelectedStudentId] = React.useState("")
  const [catatan, setCatatan] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  // Rapor akhir semester (bulan = 0). Generate rapor hanya per-semester.
  const raporBulan = 0
  const [ranking, setRanking] = React.useState("")
  const [kedisiplinan, setKedisiplinan] = React.useState("")
  const [kemandirian, setKemandirian] = React.useState("")
  const [tingkahLaku, setTingkahLaku] = React.useState("")
  const [prestasi, setPrestasi] = React.useState("")
  const [loadingDetail, setLoadingDetail] = React.useState(false)

  const [showRekap, setShowRekap] = React.useState(false)
  const [rekapData, setRekapData] = React.useState<RekapData | null>(null)
  const [loadingRekap, setLoadingRekap] = React.useState(false)
  const [cetakData, setCetakData] = React.useState<RaporCetakData | null>(null)

  React.useEffect(() => {
    if (!cetakData) return
    void cetakRapor(`Rapor-${cetakData.nama.replace(/\s+/g, "-")}`)
  }, [cetakData])

  // Tombol header memakai event global. Untuk guru, cetak santri yang sedang
  // dipilih di form catatan; bila belum ada rekap, cetak tetap jalan dengan
  // data catatan yang ada (nilai kosong = template kosong siap diisi manual).
  React.useEffect(() => {
    const handler = () => {
      if (cetakData) {
        void cetakRapor(`Rapor-${cetakData.nama.replace(/\s+/g, "-")}`)
        return
      }
      const daftar = rekapData?.rekap ?? []
      const target =
        daftar.find((r) => r.siswaId === selectedStudentId) || daftar[0]
      if (target && rekapData) {
        setCetakData(
          keRaporCetakDariRekap(
            target,
            rekapData.periode,
            kelasList.find((k) => k.kelasId === kelasId)?.namaKelas || ""
          )
        )
      }
    }
    window.addEventListener("rapor:cetak", handler)
    return () => window.removeEventListener("rapor:cetak", handler)
  }, [cetakData, rekapData, selectedStudentId, kelasList, kelasId])

  const detailSetters = React.useMemo(
    () => ({ setCatatan, setRanking, setKedisiplinan, setKemandirian, setTingkahLaku, setPrestasi }),
    []
  )

  // Menandai santri yang detailnya sudah dimuat inline saat kelas dipilih,
  // supaya efek terpisah tidak melakukan fetch ganda (hemat 1 round-trip).
  const detailFetchedForRef = React.useRef<string>("")

  // Memuat catatan & penilaian sikap santri tertentu.
  const loadDetail = React.useCallback(
    async (siswaId: string) => {
      if (!siswaId || !periodeAjaranId) return
      setLoadingDetail(true)
      try {
        const res = await getCatatanRaporDetail(siswaId, periodeAjaranId, raporBulan)
        const detail =
          res.success && res.data ? (res.data as unknown as CatatanDetail) : null
        applyCatatanDetail(detail, detailSetters)
      } catch {
        applyCatatanDetail(null, detailSetters)
      } finally {
        setLoadingDetail(false)
      }
    },
    [periodeAjaranId, raporBulan, detailSetters]
  )

  // Muat daftar kelas yang diajar guru (konsisten dengan absensi/ujian/tugas) & periode aktif
  React.useEffect(() => {
    let mounted = true
    async function load() {
      setLoadingKelas(true)
      const [kelasRes, periodeRes, semuaPeriodeRes] = await Promise.all([
        getDaftarKelasYangDiajarGuru(),
        getPeriodeAjaranAktif(),
        getDaftarPeriodeAjaran(),
      ])
      if (!mounted) return
      if (kelasRes.success && kelasRes.data) {
        const data = kelasRes.data as KelasItem[]
        const unik = Array.from(new Map(data.map((k) => [k.kelasId, k])).values())
        setKelasList(unik)
        if (unik.length > 0) {
          setKelasId(unik[0].kelasId)
        }
      }
      if (semuaPeriodeRes.success && semuaPeriodeRes.data) {
        setPeriodeList(semuaPeriodeRes.data as Array<{ id: string; nama: string; tahunAjaran: string; semester: string; aktif?: boolean }>)
      }
      if (periodeRes.success && periodeRes.data?.id) {
        setPeriodeAjaranId(periodeRes.data.id)
      }
      setLoadingKelas(false)
    }
    load()
    return () => {
      mounted = false
    }
  }, [])

  const handleKelasChange = (newKelasId: string) => {
    setKelasId(newKelasId)
  }

  // Muat daftar siswa otomatis saat kelas berubah (termasuk pemilihan awal).
  // Detail santri pertama dimuat INLINE di alur ini → hemat 1 round-trip
  // jaringan (efek terpisah untuk detail akan di-skip via ref).
  React.useEffect(() => {
    if (!kelasId) {
      setStudents([])
      setSelectedStudentId("")
      setShowRekap(false)
      applyCatatanDetail(null, detailSetters)
      return
    }
    let mounted = true
    setStudents([])
    setSelectedStudentId("")
    applyCatatanDetail(null, detailSetters)
    setShowRekap(false)
    async function loadSiswa() {
      const res = await getSiswaByKelas(kelasId)
      if (!mounted) return
      if (res.success && res.data) {
        const list = res.data as SiswaOption[]
        setStudents(list)
        const first = list[0]?.siswaId ?? ""
        setSelectedStudentId(first)
        if (first && periodeAjaranId) {
          detailFetchedForRef.current = first
          void loadDetail(first)
        }
      }
    }
    loadSiswa()
    return () => {
      mounted = false
    }
  }, [kelasId, periodeAjaranId, loadDetail, detailSetters])

  // Muat catatan & nilai sikap yang sudah ada saat santri/jenis rapor diganti.
  React.useEffect(() => {
    if (!selectedStudentId || !periodeAjaranId) return
    // Skip bila sudah dimuat inline saat pemilihan kelas.
    if (detailFetchedForRef.current === selectedStudentId) {
      detailFetchedForRef.current = ""
      return
    }
    void loadDetail(selectedStudentId)
  }, [selectedStudentId, periodeAjaranId, loadDetail])

  const handleSaveCatatan = async () => {
    if (!selectedStudentId || !periodeAjaranId) {
      toast({ variant: "destructive", title: "Pilih santri & periode aktif terlebih dahulu." })
      return
    }
    setSaving(true)
    try {
      const result = await createOrUpdateCatatanRapor({
        siswaId: selectedStudentId,
        periodeAjaranId,
        bulan: raporBulan,
        catatan,
        ranking: ranking ? Number(ranking) : undefined,
        kedisiplinan: kedisiplinan !== "" ? Number(kedisiplinan) : undefined,
        kemandirian: kemandirian !== "" ? Number(kemandirian) : undefined,
        tingkahLaku: tingkahLaku || undefined,
        prestasi: prestasi || undefined,
      })
      if (result.success) {
        toast({ title: "Catatan Rapor Berhasil Disimpan! 📝", description: result.message })
      } else {
        toast({ variant: "destructive", title: "Gagal Menyimpan", description: result.message })
      }
    } catch {
      toast({ variant: "destructive", title: "Gagal Menyimpan", description: "Terjadi kesalahan saat menyimpan catatan rapor." })
    } finally {
      setSaving(false)
    }
  }

  const handleLoadRekap = async () => {
    if (!kelasId || !periodeAjaranId) {
      toast({ variant: "destructive", title: "Pilih kelas & periode aktif terlebih dahulu." })
      return
    }
    setLoadingRekap(true)
    try {
      const result = await getRekapRaporKelas({
        kelasId,
        periodeAjaranId,
        bulan: raporBulan,
      })
      if (result.success && result.data) {
        setRekapData(result.data as RekapData)
        setShowRekap(true)
      } else {
        toast({ variant: "destructive", title: "Gagal", description: result.message })
      }
    } catch {
      toast({ variant: "destructive", title: "Gagal", description: "Gagal memuat rekap rapor kelas." })
    } finally {
      setLoadingRekap(false)
    }
  }

  if (loadingKelas) {
    return (
<PageSkeleton label="Memuat daftar kelas..." />
    )
  }

  if (kelasList.length === 0) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <EmptyState
          title="Belum Ada Kelas"
          description="Anda belum ditugaskan mengajar di kelas manapun."
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Kelas & Periode Selector */}
      <Card>
        <CardContent className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="rap-guru-kelas"
              className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-2"
            >
              Kelas
              <PeranKelasBadge
                peran={kelasList.find((k) => k.kelasId === kelasId)?.peran}
              />
            </label>
            <select
              id="rap-guru-kelas"
              value={kelasId || ""}
              onChange={(e) => handleKelasChange(e.target.value)}
              className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium focus:ring-2 focus:ring-yellow-500"
            >
              <option value="">— Pilih Kelas —</option>
              {kelasList.map((k) => (
                <option key={k.kelasId} value={k.kelasId}>
                  {k.jenjang} - {k.namaKelas}
                  {k.jenisKelamin === "LAKI_LAKI" ? " (Ikhwan)" : k.jenisKelamin === "PEREMPUAN" ? " (Akhwat)" : ""} ({k.jumlahSiswa} siswa)
                  {peranOptionSuffix(k.peran)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rap-guru-periode" className="text-xs font-semibold uppercase tracking-wider text-slate-700">Periode (Aktif = nilai berjalan, lainnya = riwayat)</label>
            <select
              id="rap-guru-periode"
              value={periodeAjaranId}
              onChange={(e) => setPeriodeAjaranId(e.target.value)}
              className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium focus:ring-2 focus:ring-yellow-500"
            >
              <option value="">— Pilih Periode —</option>
              {periodeList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama} ({p.tahunAjaran}){p.aktif ? " • Aktif" : " • Riwayat"}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <PeranKelasLegend />

      {/* Student Selector Card */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              Catatan Santri (Wali Kelas)
            </h3>
            <p className="text-xs text-slate-500">Pilih santri untuk mengisi catatan rapor</p>
          </div>

          <label htmlFor="rap-guru-siswa" className="sr-only">
            Pilih santri
          </label>
          <select
            id="rap-guru-siswa"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            disabled={students.length === 0}
            className="h-11 min-w-full sm:min-w-[220px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-yellow-500 disabled:bg-slate-100 disabled:text-slate-400"
          >
            {students.length === 0 ? (
              <option value="">Pilih kelas untuk memuat santri</option>
            ) : (
              students.map((s) => (
                <option key={s.siswaId} value={s.siswaId}>
                  {s.nama}{s.nisn ? ` (${s.nisn})` : ""}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Input Catatan Wali Kelas */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Catatan &amp; Nasehat Wali Kelas - {labelJenisRapor(raporBulan)}:
            </label>
            {loadingDetail && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          </div>

          {/* Penilaian Sikap & Perilaku (manual wali kelas) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rap-ranking" className="text-xs font-medium text-slate-600">Ranking Kelas (opsional)</label>
              <input
                id="rap-ranking"
                type="number"
                min={1}
                max={100}
                value={ranking}
                onChange={(e) => setRanking(e.target.value)}
                placeholder="e.g. 1"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-yellow-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rap-kedisiplinan" className="text-xs font-medium text-slate-600">Nilai Kedisiplinan (0-100)</label>
              <input
                id="rap-kedisiplinan"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={kedisiplinan}
                onChange={(e) => setKedisiplinan(e.target.value)}
                placeholder="e.g. 85"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-yellow-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rap-kemandirian" className="text-xs font-medium text-slate-600">Nilai Kemandirian (0-100)</label>
              <input
                id="rap-kemandirian"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={kemandirian}
                onChange={(e) => setKemandirian(e.target.value)}
                placeholder="e.g. 90"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-yellow-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rap-tingkah-laku" className="text-xs font-medium text-slate-600">Tingkah Laku / Perilaku</label>
              <input
                id="rap-tingkah-laku"
                type="text"
                value={tingkahLaku}
                onChange={(e) => setTingkahLaku(e.target.value)}
                placeholder="e.g. Berperilaku baik dan santun"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-yellow-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rap-prestasi" className="text-xs font-medium text-slate-600">Prestasi / Capaian</label>
              <input
                id="rap-prestasi"
                type="text"
                value={prestasi}
                onChange={(e) => setPrestasi(e.target.value)}
                placeholder="e.g. Juara hafalan juz 30"
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:ring-2 focus:ring-yellow-500"
              />
            </div>
          </div>

          <Textarea
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            className="rounded-2xl min-h-[100px] text-sm p-4"
            placeholder="Tuliskan evaluasi perkembangan akhlak, ibadah, dan motivasi belajar santri..."
          />
          <div className="flex justify-end">
            <Button
              onClick={handleSaveCatatan}
              disabled={saving || loadingDetail}
              className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[44px] px-6"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Save className="h-4 w-4 mr-1.5" />}
              Simpan Catatan Rapor
            </Button>
          </div>
        </div>
      </Card>

      {/* Rekap Rapor Kelas */}
      <Card className="overflow-hidden">
        <CardHeader className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold text-slate-800">
              Rekap Rapor Kelas
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Gambaran umum performa seluruh siswa dalam satu kelas
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleLoadRekap}
            disabled={loadingRekap}
            className="rounded-xl min-h-[38px] text-xs font-bold"
          >
            {loadingRekap ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <BarChart2 className="h-4 w-4 mr-1.5" />}
            {showRekap ? "Refresh" : "Lihat Rekap"}
          </Button>
        </CardHeader>

        {loadingRekap && (
          <CardContent className="p-5 space-y-3" aria-busy="true" aria-label="Memuat rekap rapor kelas">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </CardContent>
        )}

        {!loadingRekap && showRekap && rekapData && (
          <CardContent className="p-0">
            <div className="p-4 mb-2 text-xs text-slate-500">
              Total {rekapData.totalSiswa} siswa
              {rekapData.periode?.nama ? ` • ${rekapData.periode.nama}` : ""}
              {rekapData.periode?.tahunAjaran
                ? ` • Tahun Pelajaran ${rekapData.periode.tahunAjaran}`
                : ""}
              {" • "}{labelJenisRapor(raporBulan)}
              {rekapData.periode?.tanggalRapor
                ? ` • Diterbitkan: ${formatTanggal(rekapData.periode.tanggalRapor)}`
                : ""}
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-xs uppercase font-bold text-slate-600">
                  <tr>
                    <th className="p-3 pl-5">Nama</th>
                    <th className="p-3 text-center">Nilai per Mapel</th>
                    <th className="p-3 text-center">Rata-rata</th>
                    <th className="p-3 text-center">Kehadiran</th>
                    <th className="p-3 text-center">Alpha</th>
                    <th className="p-3 text-center">Ranking</th>
                    <th className="p-3 pr-5 text-center">Cetak Individu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rekapData.rekap.map((r) => (
                    <React.Fragment key={r.siswaId}>
                    <tr className="hover:bg-slate-50/80">
                      <td className="p-3 pl-5 font-bold text-slate-800 text-sm">{r.nama}</td>
                      <td className="p-3 text-center">
                        <details className="group relative inline-block">
                          <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-lg select-none">
                            <span className="transition-transform group-open:rotate-90">▸</span>
                            {r.jumlahMapel} Mapel
                          </summary>
                          <div className="absolute z-10 mt-1 left-0 w-72 p-3 rounded-2xl bg-white border border-slate-200 shadow-xl text-left">
                            {r.nilaiMapel.length === 0 ? (
                              <div className="text-xs text-slate-400">Belum ada nilai</div>
                            ) : (
                              <div className="space-y-1.5">
                                {r.nilaiMapel.map((m) => (
                                  <div key={m.mataPelajaran} className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-slate-600 truncate">{m.mataPelajaran}</span>
                                    <span className="font-bold text-slate-800">
                                      {m.nilaiGabungan}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </details>
                      </td>
                      <td className="p-3 text-center">
                        <span className="font-extrabold text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded-lg border border-yellow-200 text-sm">
                          {r.rataRataKeseluruhan}
                        </span>
                      </td>
                      <td className="p-3 text-center text-xs text-slate-600">{r.kehadiran}</td>
                      <td className="p-3 text-center">
                        <span className={`text-xs font-bold ${r.totalAlpha > 3 ? "text-rose-600" : "text-slate-600"}`}>
                          {r.totalAlpha}
                        </span>
                      </td>
                      <td className="p-3 text-center text-xs font-bold text-slate-700">
                        {r.ranking ? <span className="bg-teal-50 text-teal-700 px-2 py-0.5 rounded-lg border border-teal-200">{r.ranking}</span> : "-"}
                      </td>
                      <td className="p-3 pr-5 text-center">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCetakData(
                              keRaporCetakDariRekap(
                                r,
                                rekapData.periode,
                                kelasList.find((k) => k.kelasId === kelasId)?.namaKelas || ""
                              )
                            )
                          }}
                          className="rounded-xl min-h-[36px] text-xs font-bold"
                        >
                          <Printer className="h-3.5 w-3.5 mr-1" />
                          Cetak
                        </Button>
                      </td>
                    </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        )}
      </Card>
      <RaporCetakIndividu data={cetakData} />
    </div>
  )
}