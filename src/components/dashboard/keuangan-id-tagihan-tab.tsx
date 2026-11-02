"use client"

import * as React from "react"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table"
import { EmptyState } from "@/components/ui/empty-state"
import { StatusBadge, type StatusType } from "@/components/ui/status-badge"
import { ListPagination } from "@/components/ui/list-pagination"
import { Loader2, RefreshCw, Copy, CheckCircle2, ChevronDown, Search } from "lucide-react"
import { getDaftarTagihanSppPerSiswa, type TagihanSiswaKasirItem } from "@/actions/akuntansi"
import { getStrukturKelasUntukKeuangan } from "@/actions/siswa-keuangan"

const BULAN_OPTIONS = [
  { value: "1", label: "Januari" }, { value: "2", label: "Februari" }, { value: "3", label: "Maret" },
  { value: "4", label: "April" }, { value: "5", label: "Mei" }, { value: "6", label: "Juni" },
  { value: "7", label: "Juli" }, { value: "8", label: "Agustus" }, { value: "9", label: "September" },
  { value: "10", label: "Oktober" }, { value: "11", label: "November" }, { value: "12", label: "Desember" },
]

const PAGE_SIZE = 25

type StrukturJenjang = {
  id: string
  nama: string
  kelas: Array<{ id: string; nama: string }>
}

function formatRp(n: number) {
  return `Rp ${n.toLocaleString("id-ID")}`
}

export function IdTagihanTab() {
  const { toast } = useToast()
  const now = new Date()
  const [bulan, setBulan] = React.useState(String(now.getMonth() + 1))
  const [tahun, setTahun] = React.useState(String(now.getFullYear()))
  const [jenjangId, setJenjangId] = React.useState("")
  const [kelasId, setKelasId] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")
  const [items, setItems] = React.useState<TagihanSiswaKasirItem[]>([])
  const [periode, setPeriode] = React.useState("")
  const [terpotong, setTerpotong] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [page, setPage] = React.useState(1)
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [struktur, setStruktur] = React.useState<StrukturJenjang[]>([])
  const [collapsedJenjang, setCollapsedJenjang] = React.useState<Record<string, boolean>>({})
  const [collapsedKelas, setCollapsedKelas] = React.useState<Record<string, boolean>>({})

  // Struktur jenjang dan kelas untuk filter. Di-cache server 60 detik.
  React.useEffect(() => {
    let mounted = true
    async function load() {
      try {
        const res = await getStrukturKelasUntukKeuangan()
        if (mounted && res.success && res.data) {
          setStruktur(res.data.jenjangList as StrukturJenjang[])
        }
      } catch {
        // Filter tetap bisa dipakai manual tanpa struktur.
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [])

  // Debounce pencarian agar tidak fetch tiap ketikan.
  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const fetchData = React.useCallback(async () => {
    setLoading(true)
    try {
      const res = await getDaftarTagihanSppPerSiswa({
        bulan: parseInt(bulan),
        tahun: parseInt(tahun),
        jenjangId: jenjangId || undefined,
        kelasId: kelasId || undefined,
      })
      if (res.success && res.data) {
        setItems(res.data.items)
        setPeriode(res.data.periodeDipakai)
        setTerpotong(res.data.terpotong)
        setPage(1)
      } else {
        toast({ variant: "destructive", title: "Gagal memuat daftar", description: res.message })
      }
    } catch {
      toast({ variant: "destructive", title: "Gagal memuat daftar", description: "Terjadi kesalahan server." })
    } finally {
      setLoading(false)
    }
  }, [bulan, tahun, jenjangId, kelasId, toast])

  React.useEffect(() => {
    fetchData()
  }, [fetchData])

  const salinId = React.useCallback(async (tagihanId: string) => {
    try {
      await navigator.clipboard.writeText(tagihanId)
      setCopiedId(tagihanId)
      setTimeout(() => setCopiedId((prev) => (prev === tagihanId ? null : prev)), 1500)
    } catch {
      toast({ variant: "destructive", title: "Gagal menyalin", description: "Salin manual ID tagihan." })
    }
  }, [toast])

  const filtered = React.useMemo(() => {
    if (!debouncedSearch) return items
    return items.filter((t) =>
      t.namaSiswa.toLowerCase().includes(debouncedSearch) ||
      t.tagihanId.toLowerCase().includes(debouncedSearch)
    )
  }, [items, debouncedSearch])

  // Kelompokkan per jenjang lalu per kelas agar kasir mudah menelusur.
  const grouped = React.useMemo(() => {
    const perJenjang = new Map<string, { nama: string; kelas: Map<string, { nama: string; rows: TagihanSiswaKasirItem[] }> }>()
    for (const t of filtered) {
      const jId = t.jenjangId || "tanpa-jenjang"
      if (!perJenjang.has(jId)) perJenjang.set(jId, { nama: t.namaJenjang, kelas: new Map() })
      const j = perJenjang.get(jId)!
      const kId = t.kelasId || "tanpa-kelas"
      if (!j.kelas.has(kId)) j.kelas.set(kId, { nama: t.namaKelas, rows: [] })
      j.kelas.get(kId)!.rows.push(t)
    }
    return [...perJenjang.entries()].map(([jenjangIdKey, j]) => ({
      jenjangId: jenjangIdKey,
      namaJenjang: j.nama,
      kelasList: [...j.kelas.entries()].map(([kelasIdKey, k]) => ({
        kelasId: kelasIdKey,
        namaKelas: k.nama,
        rows: k.rows,
      })),
    }))
  }, [filtered])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageSafe = Math.min(page, totalPages)
  const pagedFlat = React.useMemo(() => {
    const start = (pageSafe - 1) * PAGE_SIZE
    return filtered.slice(start, start + PAGE_SIZE)
  }, [filtered, pageSafe])

  // Pagination dipakai pada tampilan tabel datar; tampilan kelompok selalu
  // menampilkan hasil saringan penuh agar tidak memenggal kelas.
  const tampilKelompok = debouncedSearch ? false : true

  const kelasOptions = React.useMemo(() => {
    if (!jenjangId) return []
    return struktur.find((j) => j.id === jenjangId)?.kelas ?? []
  }, [struktur, jenjangId])

  const tahunOptions = React.useMemo(() => {
    const thn = new Date().getFullYear()
    return Array.from({ length: 5 }, (_, i) => thn - 3 + i)
  }, [])

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-slate-700 uppercase">Periode:</span>
            <select value={bulan} onChange={(e) => setBulan(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold">
              {BULAN_OPTIONS.map((b) => (<option key={b.value} value={b.value}>{b.label}</option>))}
            </select>
            <select value={tahun} onChange={(e) => setTahun(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold">
              {tahunOptions.map((y) => (<option key={y} value={String(y)}>{y}</option>))}
            </select>
            <span className="text-xs font-bold text-slate-700 uppercase">Jenjang:</span>
            <select value={jenjangId} onChange={(e) => { setJenjangId(e.target.value); setKelasId("") }} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold min-w-[10rem]">
              <option value="">Semua Jenjang</option>
              {struktur.map((j) => (<option key={j.id} value={j.id}>{j.nama}</option>))}
            </select>
            <span className="text-xs font-bold text-slate-700 uppercase">Kelas:</span>
            <select value={kelasId} onChange={(e) => setKelasId(e.target.value)} disabled={!jenjangId} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold min-w-[9rem] disabled:opacity-50">
              <option value="">Semua Kelas</option>
              {kelasOptions.map((k) => (<option key={k.id} value={k.id}>{k.nama}</option>))}
            </select>
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading} className="rounded-xl min-h-[40px]">
              <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
            </Button>
            <span className="text-xs text-slate-500 ml-auto">Periode: <strong>{periode || "-"}</strong></span>
          </div>
          <div className="relative max-w-md">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama siswa atau tempel ID tagihan..." className="h-10 rounded-xl text-sm pl-9" />
          </div>
        </div>
      </Card>

      {loading ? (
        <Card className="p-8">
          <div className="text-center text-slate-500 text-sm flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat daftar tagihan siswa...
          </div>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Belum ada tagihan"
          description="Belum ada tagihan SPP pada periode dan filter ini. Generate SPP massal dulu bila diperlukan."
        />
      ) : tampilKelompok ? (
        <div className="space-y-4">
          {terpotong && (
            <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Daftar dibatasi 1000 baris terbaru. Persempit dengan filter jenjang atau kelas untuk melihat sisanya.
            </p>
          )}
          {grouped.map((g) => (
            <Card key={g.jenjangId} className="overflow-hidden">
              <button
                type="button"
                onClick={() => setCollapsedJenjang((p) => ({ ...p, [g.jenjangId]: !p[g.jenjangId] }))}
                className="w-full flex items-center justify-between gap-3 p-4 sm:p-5 text-left hover:bg-slate-50"
              >
                <span className="font-bold text-slate-800 text-sm sm:text-base">
                  {g.namaJenjang}
                  <span className="ml-2 text-xs font-semibold text-slate-500">
                    {g.kelasList.reduce((a, k) => a + k.rows.length, 0)} siswa
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${collapsedJenjang[g.jenjangId] ? "-rotate-90" : ""}`} />
              </button>
              {!collapsedJenjang[g.jenjangId] && (
                <CardContent className="p-4 sm:p-5 pt-0 space-y-4">
                  {g.kelasList.map((k) => (
                    <div key={k.kelasId} className="rounded-2xl border border-slate-200/80 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setCollapsedKelas((p) => ({ ...p, [k.kelasId]: !p[k.kelasId] }))}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 text-left hover:bg-slate-100"
                      >
                        <span className="text-sm font-bold text-slate-700">
                          {k.namaKelas}
                          <span className="ml-2 text-xs font-semibold text-slate-500">{k.rows.length} siswa</span>
                        </span>
                        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${collapsedKelas[k.kelasId] ? "-rotate-90" : ""}`} />
                      </button>
                      {!collapsedKelas[k.kelasId] && (
                        <div className="divide-y divide-slate-100">
                          {k.rows.map((t) => (
                            <div key={t.tagihanId} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-slate-800 truncate">{t.namaSiswa}</p>
                                <p className="text-xs text-slate-500">
                                  {t.namaTagihan} • {formatRp(t.nominal)}
                                  {t.sisaTunggakan > 0 ? ` • Sisa ${formatRp(t.sisaTunggakan)}` : " • Lunas"}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400 break-all">ID: {t.tagihanId}</p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <StatusBadge status={t.status as StatusType} size="sm" />
                                <Button size="sm" variant="outline" onClick={() => salinId(t.tagihanId)} className="rounded-xl text-xs min-h-[36px]">
                                  {copiedId === t.tagihanId ? <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                                  {copiedId === t.tagihanId ? "Tersalin" : "Salin ID"}
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-800">Hasil Pencarian Tagihan</CardTitle>
            <CardDescription className="text-xs text-slate-500">
              {filtered.length} baris cocok • salin ID lalu tempel ke form pembayaran manual di tab Kasir
            </CardDescription>
          </CardHeader>
          <Table>
            <TableHeader><TableRow>
              <TableHead>Siswa</TableHead><TableHead>Kelas</TableHead><TableHead>ID Tagihan SPP</TableHead><TableHead className="text-right">Nominal</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {pagedFlat.map((t) => (
                <TableRow key={t.tagihanId}>
                  <TableCell className="font-bold text-slate-800 text-sm">{t.namaSiswa}</TableCell>
                  <TableCell className="text-xs text-slate-600">{t.namaJenjang} • {t.namaKelas}</TableCell>
                  <TableCell className="font-mono text-[11px] text-slate-500 break-all max-w-[16rem]">{t.tagihanId}</TableCell>
                  <TableCell className="text-right text-sm font-semibold">{formatRp(t.nominal)}</TableCell>
                  <TableCell><StatusBadge status={t.status as StatusType} size="sm" /></TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => salinId(t.tagihanId)} className="rounded-xl text-xs min-h-[36px]">
                      {copiedId === t.tagihanId ? <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                      {copiedId === t.tagihanId ? "Tersalin" : "Salin ID"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="p-4 border-t border-slate-100">
            <ListPagination
              page={pageSafe}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              totalPages={totalPages}
              onPageChange={setPage}
              loading={loading}
              itemLabel="tagihan"
            />
          </div>
        </Card>
      )}
    </div>
  )
}
