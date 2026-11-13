"use client"

import * as React from "react"
import { useDashboard } from "@/components/dashboard/dashboard-context"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { ChildSelector } from "@/components/dashboard/child-selector"
import {
  getTagihanSppSiswa,
  submitBuktiPembayaranSpp,
  getRekeningPembayaran,
} from "@/actions/akuntansi"
import {
  getDaftarSiswaKeuangan,
  getStrukturKelasUntukKeuangan,
} from "@/actions/siswa-keuangan"
import { useToast } from "@/hooks/use-toast"
import { Role } from "@/lib/roles"
import { formatLabelKelas } from "@/lib/format-kelas"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { StatusBadge } from "@/components/ui/status-badge"
import { EmptyState } from "@/components/ui/empty-state"
import { AccessDenied } from "@/components/ui/access-denied"
import dynamic from "next/dynamic"
import { Upload, Clock, CheckCircle2, Building2, Copy, Loader2, UserSearch, X } from "lucide-react"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { ListPagination } from "@/components/ui/list-pagination"

// Single dynamic import for all Dialog parts — one chunk instead of five
const DialogRoot = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.Dialog),
  { ssr: false }
)
const DialogContent = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.DialogContent),
  { ssr: false }
)
const DialogHeader = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.DialogHeader),
  { ssr: false }
)
const DialogTitle = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.DialogTitle),
  { ssr: false }
)
const DialogFooter = dynamic(
  () => import("@/components/ui/dialog").then((m) => m.DialogFooter),
  { ssr: false }
)

type TagihanItem = {
  id: string
  bulan: number
  tahun: number
  nominal: number
  status: string
  labelStatus: string
  jatuhTempo: string | Date
  totalTerbayar: number
  sisaTunggakan: number
  pembayaranTerkini?: {
    id: string
    nominalDibayar: number
    tanggalBayar: string | Date
    metodeBayar: string
    statusPembayaran: string
    alasanPenolakan?: string | null
    catatan?: string | null
    konfirmator?: string | null
    buktiUrl?: string | null
  } | null
  riwayatPembayaran?: Array<{
    nominalDibayar: number
    tanggalBayar: string | Date
    metodeBayar: string
    konfirmator?: string | null
  }>
}

const BULAN_NAMES = ["", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]

type SiswaKeuanganOption = {
  id: string
  nama: string
  nisn: string | null
  kelasNama: string | null
  jenjangNama: string | null
}

type JenjangKeuanganOption = {
  id: string
  nama: string
  urutan: number
  kelas: Array<{
    id: string
    nama: string
    jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  }>
}

function SiswaKeuanganSelector({
  onSelect,
  selectedSiswaId,
}: {
  onSelect: (siswaId: string | null) => void
  selectedSiswaId: string | null
}) {
  const { toast } = useToast()
  const [jenjangList, setJenjangList] = React.useState<JenjangKeuanganOption[]>([])
  const [students, setStudents] = React.useState<SiswaKeuanganOption[]>([])
  const [jenjangId, setJenjangId] = React.useState("")
  const [kelasId, setKelasId] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [loading, setLoading] = React.useState(false)

  React.useEffect(() => {
    let mounted = true
    async function load() {
      const res = await getStrukturKelasUntukKeuangan()
      if (mounted && res.success && res.data) {
        setJenjangList(res.data.jenjangList)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [])

  const fetchStudents = React.useCallback(async (params: { jenjangId?: string; kelasId?: string }) => {
    setLoading(true)
    try {
      const res = await getDaftarSiswaKeuangan(params)
      if (res.success && res.data) {
        setStudents(res.data.map((s) => ({
          id: s.id,
          nama: s.nama,
          nisn: s.nisn,
          kelasNama: s.kelasNama,
          jenjangNama: s.jenjangNama,
        })))
      } else {
        setStudents([])
        toast({ variant: "destructive", title: "Gagal memuat siswa", description: res.message })
      }
    } catch {
      setStudents([])
    } finally {
      setLoading(false)
    }
  }, [toast])

  React.useEffect(() => {
    // Jangan tarik seluruh siswa saat pertama mount: daftar hanya dimuat
    // setelah pengguna memilih jenjang atau kelas agar query tetap kecil.
    if (!jenjangId && !kelasId) return
    fetchStudents({ jenjangId: jenjangId || undefined, kelasId: kelasId || undefined })
  }, [fetchStudents, jenjangId, kelasId])

  const handleJenjangChange = (val: string) => {
    setJenjangId(val)
    setKelasId("")
    setSearch("")
    onSelect(null)
    fetchStudents({ jenjangId: val || undefined })
  }

  const handleKelasChange = (val: string) => {
    setKelasId(val)
    setSearch("")
    onSelect(null)
    fetchStudents({ jenjangId: jenjangId || undefined, kelasId: val || undefined })
  }

  const selectedJenjang = jenjangList.find((j) => j.id === jenjangId) || null

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return s.nama.toLowerCase().includes(q)
  })

  return (
    <Card>
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <UserSearch className="h-4 w-4 text-yellow-600" />
          <span>Pilih Santri</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">Jenjang</label>
            <select
              value={jenjangId}
              onChange={(e) => handleJenjangChange(e.target.value)}
              className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium focus:ring-2 focus:ring-yellow-500"
            >
              <option value="">— Semua Jenjang —</option>
              {jenjangList.map((j) => (
                <option key={j.id} value={j.id}>{j.nama}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">Kelas</label>
            <select
              value={kelasId}
              onChange={(e) => handleKelasChange(e.target.value)}
              disabled={!jenjangId}
              className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium focus:ring-2 focus:ring-yellow-500 disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="">— Semua Kelas —</option>
              {selectedJenjang?.kelas.map((k) => (
                <option key={k.id} value={k.id}>
                  {selectedJenjang.nama} - {k.nama}
                  {k.jenisKelamin === "LAKI_LAKI" ? " (Ikhwan)" : k.jenisKelamin === "PEREMPUAN" ? " (Akhwat)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">Cari Nama</label>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ketik nama santri..."
              className="h-11 rounded-xl text-sm"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-4 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memuat daftar santri...
          </div>
        ) : !jenjangId && !kelasId ? (
          <div className="text-sm text-slate-500 text-center p-4">Pilih jenjang atau kelas dulu untuk memuat daftar santri.</div>
        ) : filtered.length === 0 ? (
          <div className="text-sm text-slate-500 text-center p-4">Tidak ada santri ditemukan.</div>
        ) : (
          <div className="max-h-56 overflow-y-auto border border-slate-100 rounded-2xl divide-y divide-slate-50">
            {filtered.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelect(s.id)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-yellow-50/60 transition-colors ${
                  selectedSiswaId === s.id ? "bg-yellow-50" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 truncate">{s.nama}</div>
                  <div className="text-xs text-slate-500">
                    {formatLabelKelas(s.jenjangNama, s.kelasNama) || "—"} {s.nisn ? `• NISN ${s.nisn}` : ""}
                  </div>
                </div>
                {selectedSiswaId === s.id && (
                  <span className="text-xs font-bold text-yellow-600 shrink-0 bg-yellow-100 px-2 py-1 rounded-lg">
                    Dipilih
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {selectedSiswaId && (
          <div className="flex items-center justify-between p-3 rounded-xl bg-yellow-50 border border-yellow-200 text-sm">
            <span className="font-semibold text-slate-800">
              {students.find((s) => s.id === selectedSiswaId)?.nama || "Santri terpilih"}
            </span>
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
            >
              <X className="h-3.5 w-3.5" /> Hapus Pilihan
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function TagihanPage() {
  const { user } = useDashboard()

  // KEPUTUSAN PRODUK: Siswa TIDAK BOLEH melihat data akuntansi/tagihan SPP.
  // Aturannya tidak berubah — hanya tampilan "Akses Ditolak" yang diseragamkan.
  if (user.role === Role.SISWA) {
    return (
      <AccessDenied description="Halaman ini hanya dapat diakses oleh orang tua/wali santri dan admin keuangan. Data tagihan SPP bukan ranah akses siswa." />
    )
  }

  return <TagihanContent />
}

function TagihanContent() {
  const { user, selectedChild } = useDashboard()
  const { toast } = useToast()

  const isParent = user.role === Role.ORANG_TUA
  const isAdminKeuangan = user.role === Role.ADMIN_KEUANGAN || user.role === Role.SUPER_ADMIN
  const isGuru = user.role === Role.GURU
  const [tagihanList, setTagihanList] = React.useState<TagihanItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  // Pagination server-side daftar tagihan.
  const [tagihanPage, setTagihanPage] = React.useState(1)
  const [tagihanTotalPages, setTagihanTotalPages] = React.useState(1)
  const [tagihanTotal, setTagihanTotal] = React.useState(0)
  const [tagihanPageSize, setTagihanPageSize] = React.useState(12)

  const [selectedTagihan, setSelectedTagihan] = React.useState<TagihanItem | null>(null)

  // Kunci idempotency untuk submit bukti: dibuat sekali per percobaan kirim dan
  // dipakai ulang bila user menekan kirim lagi (retry/timeout), sehingga server
  // tidak membuat pembayaran kedua. Direset setelah berhasil.
  const submitKeyRef = React.useRef<string>("")

  // Upload Form State (hanya untuk orang tua)
  const [bankPengirim, setBankPengirim] = React.useState("BSI (Bank Syariah Indonesia)")
  const [namaPengirim, setNamaPengirim] = React.useState("")
  const [jumlahTransfer, setJumlahTransfer] = React.useState("")
  const [buktiUrl, setBuktiUrl] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  // Admin keuangan: siswa yang dipilih
  const [siswaTerpilihId, setSiswaTerpilihId] = React.useState<string | null>(null)

  // Rekening tujuan dari konfigurasi DB — jangan hardcode di client.
  const [rekening, setRekening] = React.useState({
    bankNama: "",
    bankNoRekening: "",
    bankAtasNama: "",
    kontakWa: "",
    namaKontakWa: "",
  })

  React.useEffect(() => {
    let mounted = true
    getRekeningPembayaran()
      .then((res) => {
        if (mounted && res.success && res.data) setRekening(res.data)
      })
      .catch(() => {
        // Biarkan kosong — kartu rekening menyembunyikan nilai yang belum tersedia.
      })
    return () => {
      mounted = false
    }
  }, [])

  // Fetch tagihan data berdasarkan konteks pengguna
  const fetchTagihan = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      let siswaId: string | null = null
      if (isParent && selectedChild) {
        siswaId = selectedChild.id
      } else if (isAdminKeuangan && siswaTerpilihId) {
        siswaId = siswaTerpilihId
      } else if (isGuru && selectedChild) {
        siswaId = selectedChild.id
      }

      if (!siswaId) {
        setTagihanList([])
        setLoading(false)
        return
      }

      const result = await getTagihanSppSiswa(siswaId, { page: tagihanPage })
      if (result.success && result.data) {
        const data = result.data as {
          items: TagihanItem[]
          total: number
          page: number
          pageSize: number
          totalPages: number
        }
        setTagihanList(data.items)
        setTagihanTotal(data.total)
        setTagihanPage(data.page)
        setTagihanTotalPages(data.totalPages)
        setTagihanPageSize(data.pageSize)
      } else {
        setTagihanList([])
        setError(result.message || "Gagal memuat data tagihan")
      }
    } catch {
      setError("Gagal memuat data tagihan")
    } finally {
      setLoading(false)
    }
  }, [isParent, isAdminKeuangan, isGuru, selectedChild, siswaTerpilihId, tagihanPage])

  React.useEffect(() => {
    fetchTagihan()
  }, [fetchTagihan])

  // Kembali ke halaman 1 saat berganti siswa.
  React.useEffect(() => {
    setTagihanPage(1)
  }, [selectedChild?.id, siswaTerpilihId])

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    toast({
      title: "Nomor Rekening Disalin!",
      description: text,
    })
  }

  const handleUploadBukti = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!buktiUrl.trim() || !namaPengirim.trim()) {
      toast({ variant: "destructive", title: "Nama pengirim dan tautan bukti transfer wajib diisi!" })
      return
    }

    if (!selectedTagihan) {
      toast({ variant: "destructive", title: "Tagihan tidak dipilih!" })
      return
    }
    const selectedTagihanId = selectedTagihan.id

    if (!submitKeyRef.current) {
      submitKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    }

    setSubmitting(true)
    try {
      const result = await submitBuktiPembayaranSpp({
        tagihanId: selectedTagihanId,
        nominalDibayar: parseFloat(jumlahTransfer) || selectedTagihan.nominal,
        metodeBayar: bankPengirim || "Transfer Bank",
        urlBukti: buktiUrl,
        namaBukti: buktiUrl.split('/').pop() || 'bukti-transfer',
        catatan: `Transfer via ${bankPengirim} a.n ${namaPengirim}`,
        idempotencyKey: submitKeyRef.current,
      })

      if (!result.success) {
        toast({
          variant: "destructive",
          title: "Gagal Mengirim",
          description: result.message || "Terjadi kesalahan saat mengirim bukti pembayaran.",
        })
        return
      }

      toast({
        title: "Bukti Transfer Terkirim! 💳",
        description: "Admin keuangan akan memverifikasi pembayaran Anda dalam 1x24 jam.",
      })
      submitKeyRef.current = ""
      setSelectedTagihan(null)
      fetchTagihan()
    } catch {
      toast({
        variant: "destructive",
        title: "Gagal Mengirim",
        description: "Terjadi kesalahan saat mengirim bukti pembayaran.",
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <DashboardHeader
        title="Tagihan SPP &amp; Administrasi"
        subtitle="Rincian tagihan syahriyah bulanan pesantren dan konfirmasi pembayaran."
      />

      {isParent && <ChildSelector />}

      {isAdminKeuangan && (
        <SiswaKeuanganSelector
          onSelect={setSiswaTerpilihId}
          selectedSiswaId={siswaTerpilihId}
        />
      )}

      {isAdminKeuangan && !siswaTerpilihId && (
        <EmptyState
          title="Pilih Santri Terlebih Dahulu"
          description="Gunakan panel di atas untuk memilih santri yang ingin dilihat riwayat tagihan SPP-nya."
        />
      )}

      {/* Info Rekening Resmi Sekolah */}
      <Card className="rounded-3xl border-yellow-500/20 batik-dark text-white p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-yellow-300">
              <Building2 className="h-4 w-4" />
              <span>Rekening Resmi Pesantren Anshorussunnah</span>
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono tracking-wider text-white">
              {rekening.bankNoRekening || "—"}
            </div>
            <p className="text-xs text-yellow-200/80">
              {rekening.bankNama ? `${rekening.bankNama} • a.n ${rekening.bankAtasNama}` : "Memuat rekening…"}
            </p>
          </div>

          <Button
            type="button"
            disabled={!rekening.bankNoRekening}
            onClick={() => copyToClipboard(rekening.bankNoRekening.replace(/\D/g, ""))}
            className="bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold rounded-xl h-11 px-5 text-xs shrink-0 min-h-[44px]"
          >
            <Copy className="h-4 w-4 mr-1.5" />
            Salin No. Rekening
          </Button>
        </div>
      </Card>

      {/* Loading State */}
      {loading && (
<PageSkeleton label="Memuat data tagihan..." />
      )}

      {/* Error State */}
      {!loading && error && (
        <EmptyState title="Gagal Memuat Data" description={error} />
      )}

      {/* Empty State — tampil setelah siswa dipilih (admin) / untuk orang tua */}
      {!loading && !error && tagihanList.length === 0 && !(isAdminKeuangan && !siswaTerpilihId) && (
        <EmptyState
          title="Belum Ada Tagihan"
          description={
            isAdminKeuangan && siswaTerpilihId
              ? "Belum ada tagihan SPP yang tercatat untuk santri ini."
              : "Belum ada tagihan SPP yang tercatat untuk saat ini."
          }
        />
      )}

      {/* Tagihan Cards / Table */}
      {!loading && !error && tagihanList.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-800">
              Daftar Tagihan SPP Bulanan
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Pastikan transfer sebelum tanggal 10 setiap bulannya
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 space-y-3">
            {tagihanList.map((tag) => (
              <div
                key={tag.id}
                className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-extrabold text-slate-800 text-base">
                      SPP {BULAN_NAMES[tag.bulan] || tag.bulan} {tag.tahun}
                    </span>
                    <StatusBadge status={tag.status as "BELUM_BAYAR" | "TERLAMBAT" | "MENUNGGU_VERIFIKASI" | "DIBAYAR_SEBAGIAN" | "SUDAH_BAYAR" | "DIBATALKAN"} />
                  </div>
                  <div className="text-xs text-slate-500">{tag.labelStatus}</div>
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Jatuh Tempo: {new Date(tag.jatuhTempo).toLocaleDateString("id-ID")}</span>
                  </div>
                  {tag.totalTerbayar > 0 && (
                    <div className="text-xs text-yellow-500">
                      Total terbayar: Rp {tag.totalTerbayar.toLocaleString("id-ID")} | Sisa: Rp {tag.sisaTunggakan.toLocaleString("id-ID")}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                  <div className="text-left sm:text-right">
                    <span className="text-[11px] text-slate-400 block">Nominal Tagihan</span>
                    <span className="font-black text-lg text-yellow-700">
                      Rp {tag.nominal.toLocaleString("id-ID")}
                    </span>
                  </div>

                  {(tag.status === "BELUM_BAYAR" || tag.status === "TERLAMBAT") && isParent && (
                    <Button
                      onClick={() => {
                        setSelectedTagihan(tag)
                        setJumlahTransfer(String(tag.nominal))
                      }}
                      className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[44px] text-xs px-5 shadow-sm"
                    >
                      <Upload className="h-4 w-4 mr-1.5" />
                      Bayar &amp; Upload Bukti
                    </Button>
                  )}

                  {(tag.status === "BELUM_BAYAR" || tag.status === "TERLAMBAT") && !isParent && (
                    <span className="text-xs text-slate-500 bg-white border border-slate-200 px-3 py-2 rounded-xl font-bold">
                      Belum Lunas
                    </span>
                  )}

                  {tag.status === "MENUNGGU_VERIFIKASI" && (
                    <span className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-xl font-bold border border-amber-200">
                      Menunggu Verifikasi Kasir
                    </span>
                  )}

                  {(tag.status === "SUDAH_BAYAR" || tag.status === "LUNAS") && (
                    <span className="text-xs text-yellow-600 bg-yellow-50 px-3 py-2 rounded-xl font-bold border border-yellow-200 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Lunas
                    </span>
                  )}
                </div>
              </div>
            ))}

            <ListPagination
              page={tagihanPage}
              pageSize={tagihanPageSize}
              total={tagihanTotal}
              totalPages={tagihanTotalPages}
              onPageChange={setTagihanPage}
              loading={loading}
              itemLabel="tagihan"
              className="border-t border-slate-100"
            />
          </CardContent>
        </Card>
      )}

      {/* Modal Upload Bukti Transfer */}
      {selectedTagihan && (
        <DialogRoot open={!!selectedTagihan} onOpenChange={() => setSelectedTagihan(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-slate-800">
                Konfirmasi Pembayaran: SPP {BULAN_NAMES[selectedTagihan.bulan] || selectedTagihan.bulan} {selectedTagihan.tahun}
              </DialogTitle>
              <p className="text-xs text-slate-500">
                Kirimkan rincian transfer dan foto/dokumen struk bukti transfer Anda
              </p>
            </DialogHeader>

            <form onSubmit={handleUploadBukti} className="space-y-4 py-2">
              <div className="p-3.5 rounded-xl bg-yellow-50 border border-yellow-200 flex justify-between items-center text-xs font-bold text-yellow-900">
                <span>Total yang Harus Ditransfer:</span>
                <span className="text-base text-yellow-700">
                  Rp {selectedTagihan.nominal.toLocaleString("id-ID")}
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Nama Pemilik Rekening Pengirim *
                </label>
                <Input
                  placeholder="Contoh: Fulan bin Fulan"
                  value={namaPengirim}
                  onChange={(e) => setNamaPengirim(e.target.value)}
                  className="h-11 rounded-xl text-sm"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Bank Asal Pengirim
                </label>
                <Input
                  placeholder="Contoh: BSI / BCA / Mandiri / BRI"
                  value={bankPengirim}
                  onChange={(e) => setBankPengirim(e.target.value)}
                  className="h-11 rounded-xl text-sm"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Tautan Foto Bukti Transfer (Google Drive / Cloud URL) *
                </label>
                <Input
                  placeholder="https://drive.google.com/file/d/..."
                  value={buktiUrl}
                  onChange={(e) => setBuktiUrl(e.target.value)}
                  className="h-11 rounded-xl text-sm"
                  required
                />
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedTagihan(null)}
                  className="rounded-xl min-h-[40px]"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Upload className="h-4 w-4 mr-1.5" />}
                  Kirim Bukti Pembayaran
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </DialogRoot>
      )}
    </div>
  )
}
