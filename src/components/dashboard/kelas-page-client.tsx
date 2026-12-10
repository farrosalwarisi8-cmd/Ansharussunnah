"use client"



import * as React from "react"
import { EmptyState } from "@/components/ui/empty-state"

import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import {
  getAdminJenjangList,
  createKelas,
  createJenjang,
  updateJenjang,
  updateKelas,
  deleteJenjang,
  deleteKelas,
} from "@/actions/jenjang-kelas"
import { getDaftarGuru } from "@/actions/guru"
import { guruCocokKelas } from "@/lib/guru-kelas-gender"

import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"

import dynamic from "next/dynamic"
const Dialog = dynamic(() => import("@/components/ui/dialog").then(m => m.Dialog), { ssr: false })
const DialogContent = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogContent), { ssr: false })
const DialogHeader = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogHeader), { ssr: false })
const DialogTitle = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogTitle), { ssr: false })
const DialogFooter = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogFooter), { ssr: false })
const ConfirmDialog = dynamic(() => import("@/components/ui/confirm-dialog").then(m => m.ConfirmDialog), { ssr: false })
import Link from "next/link"
import { Plus, UserCheck, Loader2, Users, AlertCircle, Pencil, Trash2, GraduationCap, Layers } from "lucide-react"

interface GuruOption {
  id: string
  userId: string
  nama: string
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  aktif: boolean
}

interface KelasItem {
  id: string
  nama: string
  jenjangId: string
  waliKelasId: string | null
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  kapasitas: number
  aktif: boolean
  waliKelasNama: string | null
  jumlahSiswa: number
}

interface JenjangItem {
  id: string
  nama: string
  urutan: number
  tarifSppBulanan: number | null
  kelasList: KelasItem[]
}

export default function KelolaKelasPage() {
  const { toast } = useToast()

  const [jenjangList, setJenjangList] = React.useState<JenjangItem[]>([])
  const [guruList, setGuruList] = React.useState<GuruOption[]>([])
  const [pageLoading, setPageLoading] = React.useState(true)

  // Modal Tambah/Edit Kelas
  const [isAddKelasOpen, setIsAddKelasOpen] = React.useState(false)
  const [editKelas, setEditKelas] = React.useState<KelasItem | null>(null)
  const [namaKelas, setNamaKelas] = React.useState("")
  const [selectedJenjangId, setSelectedJenjangId] = React.useState("")
  const [kapasitas, setKapasitas] = React.useState("30")
  const [selectedWaliKelasId, setSelectedWaliKelasId] = React.useState("")
  const [jenisKelaminKelas, setJenisKelaminKelas] = React.useState<"" | "LAKI_LAKI" | "PEREMPUAN">("")
  const [loading, setLoading] = React.useState(false)

  // Modal Tambah/Edit Jenjang
  const [isJenjangOpen, setIsJenjangOpen] = React.useState(false)
  const [editJenjang, setEditJenjang] = React.useState<JenjangItem | null>(null)
  const [namaJenjang, setNamaJenjang] = React.useState("")
  const [urutanJenjang, setUrutanJenjang] = React.useState("1")
  const [tarifSppJenjang, setTarifSppJenjang] = React.useState("")
  const [loadingJenjang, setLoadingJenjang] = React.useState(false)

  // Delete confirmation
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)
  const [deleteType, setDeleteType] = React.useState<"jenjang" | "kelas">("jenjang")
  const [deleteTarget, setDeleteTarget] = React.useState<{ id: string; nama: string } | null>(null)
  const [deleting, setDeleting] = React.useState(false)

  // Fetch real data from database
  const fetchData = React.useCallback(async () => {
    try {
      const [jenjangRes, guruRes] = await Promise.all([
        getAdminJenjangList(),
        getDaftarGuru(),
      ])

      if (jenjangRes.success && Array.isArray(jenjangRes.data)) {
        const mapped: JenjangItem[] = (jenjangRes.data as Array<{
          id: string
          nama: string
          urutan: number
          tarifSppBulanan: number | null
          kelas: Array<{
            id: string
            nama: string
            jenjangId: string
            waliKelasId: string | null
            jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
            kapasitas: number
            aktif: boolean
            waliKelas: { user: { nama: string } } | null
            _count: { siswa: number }
          }>
        }>).map((j) => ({
          id: j.id,
          nama: j.nama,
          urutan: j.urutan,
          tarifSppBulanan: j.tarifSppBulanan,
          kelasList: j.kelas.map((k) => ({
            id: k.id,
            nama: k.nama,
            jenjangId: k.jenjangId,
            waliKelasId: k.waliKelasId,
            jenisKelamin: k.jenisKelamin,
            kapasitas: k.kapasitas,
            aktif: k.aktif,
            waliKelasNama: k.waliKelas?.user?.nama || null,
            jumlahSiswa: k._count.siswa,
          })),
        }))
        setJenjangList(mapped)

        if (mapped.length > 0 && !selectedJenjangId) {
          setSelectedJenjangId(mapped[0].id)
        }
      }

      if (guruRes.success && Array.isArray(guruRes.data)) {
        const gurus = (guruRes.data as Array<{
          id: string
          userId: string
          nama: string
          jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
          aktif: boolean
        }>).filter((g) => g.aktif)
        setGuruList(gurus)
      }
    } catch {
      // Silent fail
    }
  }, [selectedJenjangId])

  React.useEffect(() => {
    async function init() {
      await fetchData()
      setPageLoading(false)
    }
    init()
  }, [fetchData])

  // Handle Add / Edit Kelas
  const handleSaveKelas = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!namaKelas.trim() || !selectedJenjangId) return

    setLoading(true)
    try {
      const payload = {
        nama: namaKelas,
        jenjangId: selectedJenjangId,
        kapasitas: parseInt(kapasitas) || 30,
        waliKelasId: selectedWaliKelasId || undefined,
        jenisKelamin: (jenisKelaminKelas || null) as "LAKI_LAKI" | "PEREMPUAN" | null,
      }

      const result = editKelas
        ? await updateKelas(editKelas.id, payload)
        : await createKelas(payload)

      if (result.success) {
        toast({
          title: editKelas ? "Kelas Diperbarui! ✅" : "Kelas Baru Berhasil Dibuat! 🏫",
          description: result.message,
        })
        await fetchData()
        setIsAddKelasOpen(false)
        setEditKelas(null)
        setNamaKelas("")
        setKapasitas("30")
        setSelectedWaliKelasId("")
        setJenisKelaminKelas("")
      } else {
        toast({
          title: editKelas ? "Gagal Memperbarui Kelas ❌" : "Gagal Membuat Kelas ❌",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: editKelas ? "Gagal Memperbarui Kelas" : "Gagal Membuat Kelas",
        description: "Terjadi kesalahan server.",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  // Handle Add/Edit Jenjang
  const handleSaveJenjang = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!namaJenjang.trim()) return
    setLoadingJenjang(true)
    try {
      let result
      if (editJenjang) {
        result = await updateJenjang(editJenjang.id, {
          nama: namaJenjang,
          urutan: parseInt(urutanJenjang) || 1,
          tarifSppBulanan: tarifSppJenjang
            ? parseFloat(tarifSppJenjang.replace(/[^\d]/g, "")) || null
            : null,
        })
      } else {
        result = await createJenjang({
          nama: namaJenjang,
          urutan: parseInt(urutanJenjang) || 1,
          tarifSppBulanan: tarifSppJenjang
            ? parseFloat(tarifSppJenjang.replace(/[^\d]/g, "")) || null
            : null,
        })
      }

      if (result.success) {
        toast({
          title: editJenjang ? "Jenjang Diperbarui! ✅" : "Jenjang Baru Dibuat! 🎓",
          description: result.message,
        })
        await fetchData()
        setIsJenjangOpen(false)
        setEditJenjang(null)
        setNamaJenjang("")
        setUrutanJenjang("1")
        setTarifSppJenjang("")
      } else {
        toast({ title: "Gagal", description: result.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Gagal", description: "Terjadi kesalahan server.", variant: "destructive" })
    } finally {
      setLoadingJenjang(false)
    }
  }

  // Handle Delete
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      let result
      if (deleteType === "jenjang") {
        result = await deleteJenjang(deleteTarget.id)
      } else {
        result = await deleteKelas(deleteTarget.id)
      }

      if (result.success) {
        toast({
          title: deleteType === "jenjang" ? "Jenjang Dihapus" : "Kelas Dihapus",
          description: result.message,
        })
        await fetchData()
      } else {
        toast({
          variant: "destructive",
          title: "Gagal Menghapus",
          description: result.message,
        })
      }
    } catch {
      toast({ variant: "destructive", title: "Gagal", description: "Terjadi kesalahan server." })
    } finally {
      setDeleting(false)
      setDeleteDialogOpen(false)
      setDeleteTarget(null)
    }
  }

  const waliKelasCocok = guruList.filter((g) =>
    guruCocokKelas(g.jenisKelamin ?? null, jenisKelaminKelas || null)
  )

  if (pageLoading) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto">
        <DashboardHeader
          title="Struktur Jenjang &amp; Kelas Belajar"
          subtitle="Manajemen rombel santri, wali kelas pembina, dan penetapan guru mata pelajaran."
        />
        <div className="space-y-6">
          {[1, 2].map((i) => (
            <Card key={i} className="overflow-hidden">
              <CardHeader className="p-6 pb-4 bg-slate-50/80 border-b border-slate-100">
                <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
                <div className="h-8 w-64 bg-slate-200 rounded animate-pulse mt-2" />
              </CardHeader>
              <CardContent className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2].map((j) => (
                    <div key={j} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
                      <div className="h-4 w-32 bg-slate-200 rounded animate-pulse" />
                      <div className="h-1.5 w-full bg-slate-200 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <DashboardHeader
        title="Struktur Jenjang &amp; Kelas Belajar"
        subtitle="Manajemen rombel santri, wali kelas pembina, dan penetapan guru mata pelajaran."
        action={
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-row">
            <Button
              onClick={() => {
                setEditJenjang(null)
                setNamaJenjang("")
                setUrutanJenjang(String(jenjangList.length + 1))
                setTarifSppJenjang("")
                setIsJenjangOpen(true)
              }}
              variant="outline"
              className="w-full border-yellow-200 text-yellow-600 hover:bg-yellow-50 font-bold rounded-xl shadow-sm min-h-[44px] sm:w-auto"
            >
              <GraduationCap className="h-4 w-4 mr-1.5" />
              Tambah Jenjang
            </Button>
            <Button
              onClick={() => {
                setEditKelas(null)
                setNamaKelas("")
                setSelectedJenjangId(jenjangList[0]?.id ?? "")
                setKapasitas("30")
                setSelectedWaliKelasId("")
                setJenisKelaminKelas("")
                setIsAddKelasOpen(true)
              }}
              className="w-full bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl shadow-md min-h-[44px] sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Tambah Kelas Rombel
            </Button>
          </div>
        }
      />

      {/* Empty State */}
      {jenjangList.length === 0 ? (
        <Card className="overflow-hidden">
          <CardContent className="p-12 text-center">
            <AlertCircle className="h-12 w-12 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-500">
              Belum ada data jenjang yang terdaftar di database.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Klik &quot;Tambah Jenjang&quot; di atas untuk membuat jenjang baru.
            </p>
          </CardContent>
        </Card>
      ) : (
        /* Jenjang Accordion / Cards */
        <div className="space-y-6">
          {jenjangList.map((jenjang) => (
            <Card key={jenjang.id} className="overflow-hidden">
              <CardHeader className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 p-4 pb-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 sm:pb-4">
                <div className="min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-yellow-600 bg-yellow-100 px-2.5 py-0.5 rounded-full">
                    Tingkat {jenjang.urutan}
                  </span>
                  <CardTitle className="text-lg font-bold text-slate-800 mt-1 break-words">
                    {jenjang.nama}
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 font-medium mt-0.5">
                    Tarif SPP Bulanan:{" "}
                    <strong>
                      {jenjang.tarifSppBulanan
                        ? `Rp ${Number(jenjang.tarifSppBulanan).toLocaleString("id-ID")}`
                        : "Belum diatur"}
                    </strong>
                  </CardDescription>
                </div>

                <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                  <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-700 bg-white px-3 py-1.5 rounded-xl border shadow-sm">
                    {jenjang.kelasList.length} Rombel
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditJenjang(jenjang)
                      setNamaJenjang(jenjang.nama)
                      setUrutanJenjang(String(jenjang.urutan))
                      setTarifSppJenjang(
                        jenjang.tarifSppBulanan
                          ? String(jenjang.tarifSppBulanan)
                          : ""
                      )
                      setIsJenjangOpen(true)
                    }}
                    className="flex-1 rounded-xl min-h-[36px] text-xs sm:flex-none"
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDeleteType("jenjang")
                      setDeleteTarget({ id: jenjang.id, nama: jenjang.nama })
                      setDeleteDialogOpen(true)
                    }}
                    className="shrink-0 rounded-xl min-h-[36px] text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    aria-label="Hapus jenjang"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6">
                {jenjang.kelasList.length === 0 ? (
                  <EmptyState
                    className="border-slate-200 bg-slate-50/50 py-8"
                    icon={Layers}
                    title="Belum ada kelas"
                    description="Tambahkan kelas pertama pada jenjang ini untuk mulai mengelola kelas."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {jenjang.kelasList.map((k) => (
                      <div
                        key={k.id}
                        className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-yellow-300 hover:shadow transition-all space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h4 className="font-extrabold text-base text-slate-800 flex flex-wrap items-center gap-2">
                              {k.nama}
                              {k.jenisKelamin === "LAKI_LAKI" ? (
                                <span className="text-[11px] font-bold text-sky-600 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                                  Ikhwan
                                </span>
                              ) : k.jenisKelamin === "PEREMPUAN" ? (
                                <span className="text-[11px] font-bold text-pink-600 bg-pink-50 border border-pink-200 px-2 py-0.5 rounded-full">
                                  Akhwat
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                                  Campuran
                                </span>
                              )}
                            </h4>
                            <p className="text-xs text-yellow-700 font-semibold flex items-center gap-1 mt-0.5">
                              <UserCheck className="h-3.5 w-3.5" />
                              Wali Kelas: {k.waliKelasNama || "Belum Ditentukan"}
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                            {k.jumlahSiswa} / {k.kapasitas} Santri
                          </span>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-yellow-500"
                            style={{
                              width: `${k.kapasitas > 0 ? (k.jumlahSiswa / k.kapasitas) * 100 : 0}%`,
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link
                            href={`/dashboard/kelas/${k.id}/pengajar`}
                            className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-yellow-600 hover:text-yellow-800 bg-yellow-50 hover:bg-yellow-100 px-3 py-2 rounded-xl transition-colors sm:w-auto sm:justify-start sm:py-1.5"
                          >
                            <Users className="h-3.5 w-3.5" />
                            Kelola Pengajar
                          </Link>
                          <div className="ml-auto flex shrink-0 items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditKelas(k)
                                setNamaKelas(k.nama)
                                setSelectedJenjangId(k.jenjangId)
                                setKapasitas(String(k.kapasitas))
                                setSelectedWaliKelasId(k.waliKelasId || "")
                                setJenisKelaminKelas(k.jenisKelamin || "")
                                setIsAddKelasOpen(true)
                              }}
                              className="rounded-xl min-h-[36px] text-xs sm:min-h-[32px]"
                              aria-label="Edit kelas"
                            >
                              <Pencil className="h-3 w-3 mr-1" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setDeleteType("kelas")
                                setDeleteTarget({ id: k.id, nama: k.nama })
                                setDeleteDialogOpen(true)
                              }}
                              className="rounded-xl min-h-[36px] text-xs text-rose-600 border-rose-200 hover:bg-rose-50 sm:min-h-[32px]"
                              aria-label="Hapus kelas"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Tambah/Edit Kelas */}
      <Dialog
        open={isAddKelasOpen}
        onOpenChange={(open) => {
          setIsAddKelasOpen(open)
          if (!open) setEditKelas(null)
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-800">
              {editKelas
                ? "Edit Rombongan Belajar (Kelas)"
                : "Tambah Rombongan Belajar (Kelas) Baru"}
            </DialogTitle>
            <p className="text-xs text-slate-500">
              {editKelas
                ? "Perbarui nama, jenjang, kapasitas, atau wali kelas rombongan ini"
                : "Buat kelas baru dan tentukan jenjang serta kuota kapasitas santri"}
            </p>
          </DialogHeader>

          <form onSubmit={handleSaveKelas} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Jenjang Pendidikan *
              </label>
              <select
                value={selectedJenjangId}
                onChange={(e) => setSelectedJenjangId(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold focus:ring-2 focus:ring-yellow-500"
                required
              >
                <option value="">— Pilih Jenjang —</option>
                {jenjangList.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.nama}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Nama Kelas / Rombel *
              </label>
              <Input
                placeholder="Contoh: Kelas 8B"
                value={namaKelas}
                onChange={(e) => setNamaKelas(e.target.value)}
                className="h-11 rounded-xl text-sm"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Jenis Kelamin Kelas
              </label>
              <select
                value={jenisKelaminKelas}
                onChange={(e) => setJenisKelaminKelas(e.target.value as "" | "LAKI_LAKI" | "PEREMPUAN")}
                className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold focus:ring-2 focus:ring-yellow-500"
              >
                <option value="">Campuran</option>
                <option value="LAKI_LAKI">Ikhwan (Laki-laki)</option>
                <option value="PEREMPUAN">Akhwat (Perempuan)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Kapasitas Maksimal
                </label>
                <Input
                  type="number"
                  value={kapasitas}
                  onChange={(e) => setKapasitas(e.target.value)}
                  className="h-11 rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Wali Kelas
                </label>
                <select
                  value={selectedWaliKelasId}
                  onChange={(e) => setSelectedWaliKelasId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">— Pilih Wali Kelas —</option>
                  {waliKelasCocok.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nama}
                      {g.jenisKelamin === "LAKI_LAKI"
                        ? " (Ikhwan)"
                        : g.jenisKelamin === "PEREMPUAN"
                          ? " (Akhwat)"
                          : ""}
                    </option>
                  ))}
                </select>
                {waliKelasCocok.length === 0 && (
                  <p className="text-[11px] text-amber-600">
                    Tidak ada guru yang cocok dengan jenis kelamin kelas
                    {jenisKelaminKelas === "LAKI_LAKI"
                      ? " (Ikhwan)"
                      : jenisKelaminKelas === "PEREMPUAN"
                        ? " (Akhwat)"
                        : ""}. Atur jenis kelamin guru di menu Guru terlebih dahulu.
                  </p>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddKelasOpen(false)}
                className="rounded-xl min-h-[40px]"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={loading || !selectedJenjangId}
                className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                {editKelas ? "Simpan Perubahan" : "Simpan Kelas"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Tambah/Edit Jenjang */}
      <Dialog open={isJenjangOpen} onOpenChange={(open) => {
        setIsJenjangOpen(open)
        if (!open) setEditJenjang(null)
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-800">
              {editJenjang ? "Edit Jenjang" : "Tambah Jenjang Baru"}
            </DialogTitle>
            <p className="text-xs text-slate-500">
              {editJenjang ? "Perbarui data jenjang pendidikan" : "Buat jenjang pendidikan baru (misal: Tingkat 1, Tingkat 2, dll)"}
            </p>
          </DialogHeader>

          <form onSubmit={handleSaveJenjang} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Nama Jenjang *
              </label>
              <Input
                placeholder="Contoh: Tingkat 1 / Madrasah Tsanawiyah"
                value={namaJenjang}
                onChange={(e) => setNamaJenjang(e.target.value)}
                className="h-11 rounded-xl text-sm"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Urutan / Tingkat *
              </label>
              <Input
                type="number"
                min={1}
                value={urutanJenjang}
                onChange={(e) => setUrutanJenjang(e.target.value)}
                className="h-11 rounded-xl text-sm"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Tarif SPP Bulanan (Rp)
              </label>
              <Input
                type="number"
                min={0}
                placeholder="Contoh: 500000"
                value={tarifSppJenjang}
                onChange={(e) => setTarifSppJenjang(e.target.value)}
                className="h-11 rounded-xl text-sm"
              />
              <p className="text-[11px] text-slate-400">
                Dipakai untuk menghitung tagihan SPP otomatis siswa di jenjang ini.
              </p>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => { setIsJenjangOpen(false); setEditJenjang(null) }}
                className="rounded-xl min-h-[40px]"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={loadingJenjang}
                className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
              >
                {loadingJenjang ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Plus className="h-4 w-4 mr-1.5" />}
                {editJenjang ? "Simpan Perubahan" : "Buat Jenjang"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open)
          if (!open) setDeleteTarget(null)
        }}
        title={`Hapus ${deleteType === "jenjang" ? "Jenjang" : "Kelas"}?`}
        description={
          deleteType === "jenjang"
            ? `Apakah Anda yakin ingin menghapus jenjang "${deleteTarget?.nama}"? Jenjang hanya bisa dihapus jika belum memiliki kelas atau data pendaftaran.`
            : `Apakah Anda yakin ingin menghapus kelas "${deleteTarget?.nama}"? Kelas hanya bisa dihapus jika belum memiliki siswa atau pendaftar aktif.`
        }
        confirmText={deleting ? "Menghapus..." : "Ya, Hapus"}
        cancelText="Batal"
        variant="destructive"
        isLoading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  )
}
