"use client"



import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { createUjian, updateUjian, getUjianDetail, addOrUpdateSoalUjian, deleteSoalUjian, uploadGambarSoal, deleteGambarSoal } from "@/actions/ujian"
import { getPeriodeAjaranAktif } from "@/actions/periode-ajaran"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { KelasMapelSelector } from "@/components/dashboard/kelas-mapel-selector"
import { TargetGenderSelector } from "@/components/dashboard/target-gender-selector"
import { DibuatOlehInfo } from "@/components/ui/dibuat-oleh-info"
import { useDashboard } from "@/components/dashboard/dashboard-context"
import { Plus, Trash2, ArrowLeft, Loader2, Save, X, ImageIcon, PenLine } from "lucide-react"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import Link from "next/link"
import { toDatetimeLocalValue } from "@/lib/datetime-local"

interface OpsiItem {
  id?: string
  teks: string
  benar: boolean
}

interface SoalItem {
  id?: string // Database ID if saved
  nomor: number
  tipe: "PILIHAN_GANDA" | "ESAI"
  pertanyaan: string
  bobotNilai: number
  gambarSoal?: string // Path file gambar di Supabase Storage (soal-ujian/)
  gambarSoalPreview?: string // Signed URL atau Object URL untuk preview
  fileGambar?: File // Berkas lokal jika belum di-upload ke Supabase
  opsi: OpsiItem[]
}

export default function BuatUjianPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editId = searchParams.get("edit")
  const isEditMode = Boolean(editId)

  const { toast } = useToast()
  const { user } = useDashboard()
  const [loading, setLoading] = React.useState(false)
  const [loadingEdit, setLoadingEdit] = React.useState(isEditMode)
  const [ujianStatus, setUjianStatus] = React.useState<string | null>(null)

  // Step state
  const [step, setStep] = React.useState<1 | 2>(1)

  // Form Metadata Ujian
  const [judul, setJudul] = React.useState("")
  const [deskripsi, setDeskripsi] = React.useState("")
  const [mapel, setMapel] = React.useState("")
  const [kelasId, setKelasId] = React.useState("")
  const [targetGender, setTargetGender] = React.useState<"LAKI_LAKI" | "PEREMPUAN" | null>(null)
  const [periodeAjaranId, setPeriodeAjaranId] = React.useState("")
  const [durasi, setDurasi] = React.useState("60")
  const [waktuMulai, setWaktuMulai] = React.useState("")
  const [waktuSelesai, setWaktuSelesai] = React.useState("")
  const [jenisUjian, setJenisUjian] = React.useState<
    "ULANGAN_HARIAN" | "UJIAN_TENGAH_SEMESTER" | "UJIAN_SEMESTER"
  >("ULANGAN_HARIAN")
  const [inputManual, setInputManual] = React.useState(false)

  // Question List State — dimulai kosong, guru menambah soal sendiri
  const [soalList, setSoalList] = React.useState<SoalItem[]>([])
  const [uploadingGambarIdx, setUploadingGambarIdx] = React.useState<number | null>(null)

  const addPilihanGanda = () => {
    setSoalList((prev) => [
      ...prev,
      {
        nomor: prev.length + 1,
        tipe: "PILIHAN_GANDA",
        pertanyaan: "",
        bobotNilai: 5,
        opsi: [
          { teks: "", benar: true },
          { teks: "", benar: false },
          { teks: "", benar: false },
          { teks: "", benar: false },
        ],
      },
    ])
  }

  const addEsai = () => {
    setSoalList((prev) => [
      ...prev,
      {
        nomor: prev.length + 1,
        tipe: "ESAI",
        pertanyaan: "",
        bobotNilai: 15,
        opsi: [],
      },
    ])
  }

  const deleteSoal = async (index: number) => {
    const soalToDelete = soalList[index]

    // If soal has a database ID (was previously saved), delete from DB
    if (soalToDelete.id && ujianIdRef.current) {
      try {
        await deleteSoalUjian(ujianIdRef.current, soalToDelete.nomor)
      } catch {
        // Continue with local deletion even if DB delete fails
      }
    }

    setSoalList((prev) => {
      const filtered = prev.filter((_, idx) => idx !== index)
      return filtered.map((s, idx) => ({ ...s, nomor: idx + 1 }))
    })
  }

  // Ref to store ujianId after creation (for edit mode)
  const ujianIdRef = React.useRef<string | null>(editId)

  const updatePertanyaan = (index: number, text: string) => {
    setSoalList((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, pertanyaan: text } : s))
    )
  }

  const updateBobot = (index: number, bobot: number) => {
    setSoalList((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, bobotNilai: bobot } : s))
    )
  }

  const updateOpsiTeks = (soalIdx: number, opsiIdx: number, text: string) => {
    setSoalList((prev) =>
      prev.map((s, sIdx) => {
        if (sIdx !== soalIdx) return s
        const newOpsi = [...s.opsi]
        newOpsi[opsiIdx] = { ...newOpsi[opsiIdx], teks: text }
        return { ...s, opsi: newOpsi }
      })
    )
  }

  const setKunciJawaban = (soalIdx: number, opsiIdx: number) => {
    setSoalList((prev) =>
      prev.map((s, sIdx) => {
        if (sIdx !== soalIdx) return s
        const newOpsi = s.opsi.map((o, oIdx) => ({
          ...o,
          benar: oIdx === opsiIdx,
        }))
        return { ...s, opsi: newOpsi }
      })
    )
  }

  const addOpsi = (soalIdx: number) => {
    setSoalList((prev) =>
      prev.map((s, idx) => {
        if (idx !== soalIdx) return s
        if (s.opsi.length >= 5) return s
        return {
          ...s,
          opsi: [...s.opsi, { teks: "", benar: false }],
        }
      })
    )
  }

  const removeOpsi = (soalIdx: number, opsiIdx: number) => {
    setSoalList((prev) =>
      prev.map((s, idx) => {
        if (idx !== soalIdx) return s
        if (s.opsi.length <= 2) {
          toast({ variant: "destructive", title: "Minimal 2 pilihan jawaban" })
          return s
        }
        const wasBenar = s.opsi[opsiIdx]?.benar
        const newOpsi = s.opsi.filter((_, oIdx) => oIdx !== opsiIdx)
        if (wasBenar && newOpsi.length > 0) {
          newOpsi[0].benar = true
        }
        return { ...s, opsi: newOpsi }
      })
    )
  }

  // --- Gambar Soal: Upload & Hapus ---
  const handleUploadGambarSoal = async (soalIdx: number, file: File) => {
    // Validasi dasar berkas di klien
    if (file.size > 5 * 1024 * 1024) {
      toast({ variant: "destructive", title: "Ukuran gambar maksimal 5 MB" })
      return
    }
    const allowed = ["image/jpeg", "image/png", "image/webp"]
    if (!allowed.includes(file.type)) {
      toast({ variant: "destructive", title: "Format gambar harus JPG, PNG, atau WEBP" })
      return
    }

    // Bila belum disimpan ke draft (belum ada ujianId di database):
    // Kita simpan File di state lokal dan tampilkan pratinjau instan via URL.createObjectURL.
    // Berkas akan diunggah otomatis saat guru menekan Simpan Draft atau Terbitkan.
    if (!ujianIdRef.current) {
      const prevPreview = soalList[soalIdx].gambarSoalPreview
      if (prevPreview?.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(prevPreview)
        } catch {}
      }
      const previewUrl = URL.createObjectURL(file)
      setSoalList((prev) =>
        prev.map((s, idx) =>
          idx === soalIdx
            ? {
                ...s,
                fileGambar: file,
                gambarSoalPreview: previewUrl,
                gambarSoal: undefined,
              }
            : s
        )
      )
      toast({
        title: "Gambar berhasil dipilih",
        description: "Pratinjau aktif. Gambar akan otomatis diunggah ke server saat ujian disimpan/diterbitkan.",
      })
      return
    }

    // Bila sudah ada ujianId (sudah draft tersimpan atau mode edit):
    // Langsung unggah ke Supabase Storage
    const prevGambar = soalList[soalIdx].gambarSoal
    setUploadingGambarIdx(soalIdx)
    try {
      const formData = new FormData()
      formData.append("ujianId", ujianIdRef.current)
      formData.append("file", file)
      const result = await uploadGambarSoal(formData)
      if (!result.success || !result.data) {
        toast({ variant: "destructive", title: result.message || "Gagal mengunggah gambar" })
        return
      }
      if (prevGambar) {
        await deleteGambarSoal(prevGambar).catch(() => {})
      }
      const uploaded = result.data!
      setSoalList((prev) =>
        prev.map((s, idx) =>
          idx === soalIdx
            ? {
                ...s,
                fileGambar: undefined,
                gambarSoal: uploaded.url,
                gambarSoalPreview: uploaded.previewUrl || undefined,
              }
            : s
        )
      )
      toast({ title: "Gambar berhasil diunggah" })
    } catch {
      toast({ variant: "destructive", title: "Gagal mengunggah gambar soal" })
    } finally {
      setUploadingGambarIdx(null)
    }
  }

  const handleHapusGambarSoal = async (soalIdx: number) => {
    const s = soalList[soalIdx]
    if (s.gambarSoalPreview?.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(s.gambarSoalPreview)
      } catch {}
    }
    if (s.gambarSoal) {
      try {
        await deleteGambarSoal(s.gambarSoal)
      } catch {
        // Best-effort
      }
    }
    setSoalList((prev) =>
      prev.map((item, idx) =>
        idx === soalIdx
          ? {
              ...item,
              fileGambar: undefined,
              gambarSoal: undefined,
              gambarSoalPreview: undefined,
            }
          : item
      )
    )
  }

  // Bersihkan Object URL lokal saat komponen unmount untuk cegah memory leak
  React.useEffect(() => {
    return () => {
      soalList.forEach((s) => {
        if (s.gambarSoalPreview?.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(s.gambarSoalPreview)
          } catch {}
        }
      })
    }
  }, [soalList])

  // Fetch existing ujian data when in edit mode
  React.useEffect(() => {
    if (!editId) return

    async function loadUjian() {
      setLoadingEdit(true)
      try {
        const result = await getUjianDetail(editId!)
        if (!result.success || !result.data) {
          toast({
            variant: "destructive",
            title: "Gagal Memuat Data Ujian",
            description: result.message || "Ujian tidak ditemukan.",
          })
          router.push("/dashboard/ujian")
          return
        }
        const data = result.data as {
          judul: string
          deskripsi?: string | null
          mataPelajaran: string
          targetGender?: "LAKI_LAKI" | "PEREMPUAN" | null
          kelasId: string
          durasiMenit: number
          waktuMulai: string
          waktuSelesai: string
          status?: string
          jenisUjian?: "ULANGAN_HARIAN" | "UJIAN_TENGAH_SEMESTER" | "UJIAN_SEMESTER"
          inputManual?: boolean
          soal: {
            id?: string
            nomor: number
            tipe: "PILIHAN_GANDA" | "ESAI"
            pertanyaan: string
            bobotNilai: number
            gambarUrl?: string | null
            gambarSignedUrl?: string | null
            opsi: { id?: string; teks: string; benar: boolean }[]
          }[]
        }
        setJudul(data.judul)
        setDeskripsi(data.deskripsi || "")
        setMapel(data.mataPelajaran)
        setKelasId(data.kelasId)
        setTargetGender(data.targetGender ?? null)
        setDurasi(String(data.durasiMenit))
        setWaktuMulai(toDatetimeLocalValue(data.waktuMulai))
        setWaktuSelesai(toDatetimeLocalValue(data.waktuSelesai))
        if (data.status) setUjianStatus(data.status)
        if (data.jenisUjian) setJenisUjian(data.jenisUjian)
        if (data.inputManual) setInputManual(true)
        if (data.soal.length > 0) {
          setSoalList(
            data.soal.map((s) => ({
              ...s,
              gambarSoal: s.gambarUrl || undefined,
              gambarSoalPreview: s.gambarSignedUrl || undefined,
            }))
          )
        }
      } catch {
        toast({
          variant: "destructive",
          title: "Gagal Memuat Data Ujian",
          description: "Terjadi kesalahan saat memuat data ujian.",
        })
        router.push("/dashboard/ujian")
      } finally {
        setLoadingEdit(false)
      }
    }
    loadUjian()
  }, [editId, router, toast])

  // Muat periode ajaran aktif sebagai nilai default periode
  React.useEffect(() => {
    let mounted = true
    async function loadPeriode() {
      const res = await getPeriodeAjaranAktif()
      if (mounted && res.success && res.data?.id) {
        setPeriodeAjaranId(res.data.id)
      }
    }
    loadPeriode()
    return () => {
      mounted = false
    }
  }, [])

  const handleSaveUjian = async (publish: boolean = false) => {
    // 1. Validasi Metadata Ujian (Langkah 1)
    if (!judul.trim() || judul.trim().length < 3) {
      toast({
        variant: "destructive",
        title: "Judul Ujian Belum Valid",
        description: "Judul ujian wajib diisi minimal 3 karakter.",
      })
      setStep(1)
      return
    }

    if (!kelasId) {
      toast({
        variant: "destructive",
        title: "Kelas Belum Dipilih",
        description: "Silakan pilih kelas terlebih dahulu di langkah 1.",
      })
      setStep(1)
      return
    }

    if (!mapel) {
      toast({
        variant: "destructive",
        title: "Mata Pelajaran Belum Dipilih",
        description: "Silakan pilih mata pelajaran terlebih dahulu di langkah 1.",
      })
      setStep(1)
      return
    }

    if (!periodeAjaranId) {
      toast({
        variant: "destructive",
        title: "Periode Ajaran Tidak Ditemukan",
        description: "Periode ajaran aktif belum termuat atau tidak tersedia.",
      })
      setStep(1)
      return
    }

    if (waktuMulai && waktuSelesai) {
      if (new Date(waktuSelesai) <= new Date(waktuMulai)) {
        toast({
          variant: "destructive",
          title: "Batas Waktu Tidak Valid",
          description: "Waktu selesai harus lebih akhir dari waktu mulai.",
        })
        setStep(1)
        return
      }
    }

    // 2. Validasi Soal (bila bukan input manual offline)
    if (!inputManual) {
      if (publish && soalList.length === 0) {
        toast({
          variant: "destructive",
          title: "Belum Ada Soal",
          description: "Tambahkan minimal 1 butir soal sebelum menerbitkan ujian.",
        })
        return
      }

      for (const s of soalList) {
        if (!s.pertanyaan.trim() || s.pertanyaan.trim().length < 3) {
          toast({
            variant: "destructive",
            title: `Soal #${s.nomor} Belum Lengkap`,
            description: "Pertanyaan soal wajib diisi minimal 3 karakter.",
          })
          return
        }

        if (s.tipe === "PILIHAN_GANDA") {
          const filledOpsi = s.opsi.filter((o) => o.teks.trim().length > 0)
          if (filledOpsi.length < 2) {
            toast({
              variant: "destructive",
              title: `Soal #${s.nomor} Belum Lengkap`,
              description: "Pilihan ganda harus memiliki minimal 2 pilihan jawaban yang terisi.",
            })
            return
          }
          const hasKunci = filledOpsi.some((o) => o.benar)
          if (!hasKunci) {
            toast({
              variant: "destructive",
              title: `Kunci Jawaban Soal #${s.nomor} Belum Dipilih`,
              description: "Klik tombol huruf pilihan jawaban yang benar untuk menentukan kunci jawaban.",
            })
            return
          }
        }
      }
    }

    setLoading(true)
    try {
      let ujianId: string

      if (isEditMode && ujianIdRef.current) {
        // Edit mode: update existing ujian
        const result = await updateUjian(ujianIdRef.current, {
          judul,
          deskripsi,
          kelasId,
          periodeAjaranId,
          mataPelajaran: mapel,
          targetGender,
          durasiMenit: parseInt(durasi) || 60,
          waktuMulai: waktuMulai ? new Date(waktuMulai).toISOString() : undefined,
          waktuSelesai: waktuSelesai ? new Date(waktuSelesai).toISOString() : undefined,
          jenisUjian,
          inputManual,
          status: publish ? "PUBLISHED" : undefined,
        })

        if (!result.success) {
          toast({
            variant: "destructive",
            title: "Gagal Memperbarui Ujian",
            description: result.message || "Terjadi kesalahan saat memperbarui ujian.",
          })
          setLoading(false)
          return
        }
        ujianId = ujianIdRef.current
      } else {
        // Create mode: create new ujian
        const result = await createUjian({
          judul,
          deskripsi,
          kelasId,
          periodeAjaranId,
          mataPelajaran: mapel,
          targetGender,
          durasiMenit: parseInt(durasi) || 60,
          waktuMulai: waktuMulai ? new Date(waktuMulai).toISOString() : new Date().toISOString(),
          waktuSelesai: waktuSelesai
            ? new Date(waktuSelesai).toISOString()
            : new Date(Date.now() + 86400000).toISOString(),
          jenisUjian,
          inputManual,
        })

        if (!result.success || !result.data?.ujianId) {
          toast({
            variant: "destructive",
            title: "Gagal Membuat Ujian",
            description: result.message || "Terjadi kesalahan saat membuat ujian.",
          })
          setStep(1)
          setLoading(false)
          return
        }
        ujianId = result.data.ujianId
        ujianIdRef.current = ujianId
      }

      // Step 2: Unggah gambar lokal yang belum terunggah ke Supabase Storage
      for (let i = 0; i < soalList.length; i++) {
        const s = soalList[i]
        if (s.fileGambar) {
          try {
            const formData = new FormData()
            formData.append("ujianId", ujianId)
            formData.append("file", s.fileGambar)
            const upResult = await uploadGambarSoal(formData)
            if (upResult.success && upResult.data?.url) {
              s.gambarSoal = upResult.data.url
              s.fileGambar = undefined
            } else {
              toast({
                variant: "destructive",
                title: `Gagal Mengunggah Gambar Soal #${s.nomor}`,
                description: upResult.message || "Gambar tidak dapat diunggah ke storage.",
              })
            }
          } catch {
            console.error(`Gagal upload gambar soal ${s.nomor}`)
          }
        }
      }

      // Step 3: Simpan butir-butir soal ke database
      const failedSoal: { nomor: number; reason: string }[] = []
      const savedSoal: number[] = []

      for (const soal of soalList) {
        try {
          // Bersihkan opsi: hanya ambil yang memiliki teks terisi
          const validOpsi = soal.tipe === "PILIHAN_GANDA"
            ? soal.opsi
                .filter((o) => o.teks.trim().length > 0)
                .map((o, idx) => ({
                  label: ["A", "B", "C", "D", "E"][idx] || String.fromCharCode(65 + idx),
                  teks: o.teks.trim(),
                  benar: o.benar,
                }))
            : undefined

          const soalPayload = {
            ujianId,
            nomorSoal: soal.nomor,
            pertanyaan: soal.pertanyaan.trim(),
            tipe: soal.tipe,
            bobot: soal.bobotNilai,
            kunciEsai: soal.tipe === "ESAI" ? soal.opsi[0]?.teks?.trim() || undefined : undefined,
            gambarUrl: soal.gambarSoal || undefined,
            opsi: validOpsi,
          }

          const soalResult = await addOrUpdateSoalUjian(soalPayload)

          if (soalResult.success) {
            savedSoal.push(soal.nomor)
          } else {
            failedSoal.push({
              nomor: soal.nomor,
              reason: soalResult.message || "Data soal tidak valid",
            })
          }
        } catch {
          failedSoal.push({ nomor: soal.nomor, reason: "Gagal memproses simpan soal" })
        }
      }

      // Step 4: Laporkan hasil simpan soal
      if (failedSoal.length > 0) {
        const errorDetails = failedSoal
          .map((f) => `Soal #${f.nomor}: ${f.reason}`)
          .join(", ")

        toast({
          variant: "destructive",
          title: `${failedSoal.length} Soal Gagal Disimpan!`,
          description: errorDetails,
        })

        if (savedSoal.length === 0 && !inputManual) {
          // Jika semua soal gagal, biarkan guru memperbaikinya di halaman ini
          setLoading(false)
          return
        }
      }

      // Step 5: Jika memilih "Publikasikan", ubah status ke PUBLISHED
      if (publish && !isEditMode && (savedSoal.length > 0 || inputManual)) {
        const pubResult = await updateUjian(ujianId, { status: "PUBLISHED" })
        if (!pubResult.success) {
          toast({
            variant: "destructive",
            title: "Ujian Disimpan tapi Gagal Dipublikasikan",
            description: pubResult.message || "Gagal mengubah status ujian ke Published.",
          })
          router.push("/dashboard/ujian")
          return
        }
      }

      toast({
        title: publish
          ? (isEditMode ? "Ujian Berhasil Diperbarui! 🎉" : "Ujian Berhasil Dipublikasikan! 🎉")
          : (isEditMode ? "Ujian Berhasil Diperbarui! 📝" : "Draft Ujian Tersimpan! 📝"),
        description: `${savedSoal.length} dari ${soalList.length} soal berhasil disimpan ke ujian "${judul}".`,
      })

      router.push("/dashboard/ujian")
    } catch {
      toast({
        variant: "destructive",
        title: "Gagal Menyimpan Ujian",
        description: "Terjadi kesalahan sistem saat menyimpan data ujian.",
      })
    } finally {
      setLoading(false)
    }
  }

  if (loadingEdit) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm" className="rounded-xl min-h-[40px]">
            <Link href="/dashboard/ujian">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Kembali
            </Link>
          </Button>
        </div>
<PageSkeleton label="Memuat data ujian..." />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3">
        <Button asChild variant="outline" size="sm" className="rounded-xl min-h-[40px]">
          <Link href="/dashboard/ujian">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Kembali
          </Link>
        </Button>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-800">
            {isEditMode
              ? "Edit Ujian"
              : (step === 1 ? "Langkah 1: Pengaturan Ujian" : "Langkah 2: Pembuat Bank Soal")}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {isEditMode
              ? "Perbarui data ujian, soal, dan kunci jawaban"
              : (step === 1
                ? "Tentukan detail mapel, kelas, dan batas waktu pengerjaan"
                : `Kelola ${soalList.length} butir soal dan kunci jawaban`)}
          </p>
        </div>
      </div>

      {isEditMode && ujianStatus === "PUBLISHED" && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-3 shadow-sm">
          <span className="text-xl shrink-0 mt-0.5">⚠️</span>
          <div>
            <span className="font-bold block text-amber-950">Ujian Ini Sudah Dipublikasikan</span>
            <span className="text-xs text-amber-800 leading-relaxed block mt-0.5">
              Ujian yang berstatus PUBLISHED tidak dapat diubah lagi butir soalnya demi menjaga integritas nilai dan pengerjaan santri. Anda hanya dapat mengubah informasi umum ujian (jadwal, durasi, petunjuk).
            </span>
          </div>
        </div>
      )}

      {/* Step 1: Form Detail Ujian */}
      {step === 1 && (
        <Card>
          <CardHeader className="p-6 pb-4 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-800">
              Informasi Umum Ujian
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            <DibuatOlehInfo nama={user.nama} />
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Judul Ujian *
              </label>
              <Input
                placeholder="Contoh: Penilaian Akhir Semester - Fiqih Ibadah"
                value={judul}
                onChange={(e) => setJudul(e.target.value)}
                className="h-12 rounded-xl text-base sm:text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <KelasMapelSelector
                kelasId={kelasId}
                mapel={mapel}
                onChangeKelas={setKelasId}
                onChangeMapel={setMapel}
              />
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Periode Ajaran
                </label>
                <input
                  type="text"
                  value={periodeAjaranId ? "Periode aktif terpilih" : "Memuat periode aktif..."}
                  readOnly
                  disabled
                  className="w-full h-12 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-500"
                />
              </div>
            </div>

            <TargetGenderSelector value={targetGender} onChange={setTargetGender} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Jenis Ujian
                </label>
                <select
                  value={jenisUjian}
                  onChange={(e) =>
                    setJenisUjian(
                      e.target.value as "ULANGAN_HARIAN" | "UJIAN_TENGAH_SEMESTER" | "UJIAN_SEMESTER"
                    )
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-yellow-500"
                >
                  <option value="ULANGAN_HARIAN">Ulangan Harian</option>
                  <option value="UJIAN_TENGAH_SEMESTER">Ujian Tengah Semester (UTS)</option>
                  <option value="UJIAN_SEMESTER">Ujian Semester</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Periode Ajaran
                </label>
                <input
                  type="text"
                  value={periodeAjaranId ? "Periode aktif terpilih" : "Memuat periode aktif..."}
                  readOnly
                  disabled
                  className="w-full h-12 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputManual}
                  onChange={(e) => setInputManual(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-yellow-500 focus:ring-yellow-500"
                />
                <span className="flex-1">
                  <span className="block text-sm font-bold text-slate-800">
                    Ujian offline / input nilai manual
                  </span>
                  <span className="block text-xs text-slate-500">
                    Ujian dikerjakan di luar aplikasi (kertas, lisan, papan tulis). Guru mengetik
                    nilai langsung; pembuatan soal tidak wajib.
                  </span>
                </span>
                <PenLine className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              </label>
            </div>

            {inputManual && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800">
                Mode input manual (offline): nilai akan diisi lewat menu penilaian manual setelah
                ujian disimpan. Soal &amp; batas waktu tidak wajib untuk ujian jenis ini.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Durasi (Menit)
                </label>
                <Input
                  type="number"
                  value={durasi}
                  onChange={(e) => setDurasi(e.target.value)}
                  className="h-12 rounded-xl text-base sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Waktu Mulai
                </label>
                <Input
                  type="datetime-local"
                  value={waktuMulai}
                  onChange={(e) => setWaktuMulai(e.target.value)}
                  className="h-12 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Batas Akhir
                </label>
                <Input
                  type="datetime-local"
                  value={waktuSelesai}
                  onChange={(e) => setWaktuSelesai(e.target.value)}
                  className="h-12 rounded-xl text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Petunjuk / Deskripsi Ujian
              </label>
              <Textarea
                placeholder="Tuliskan instruksi untuk santri sebelum mulai mengerjakan..."
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                className="rounded-xl min-h-[90px]"
              />
            </div>

            <div className="pt-4 flex flex-col sm:flex-row justify-end gap-3">
              {inputManual && (
                <>
                  <Button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      if (!judul.trim()) {
                        toast({ variant: "destructive", title: "Harap isi judul ujian terlebih dahulu." })
                        return
                      }
                      handleSaveUjian(false)
                    }}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-bold h-12 px-6 rounded-xl min-h-[48px]"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                    Simpan Draft
                  </Button>
                  <Button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      if (!judul.trim()) {
                        toast({ variant: "destructive", title: "Harap isi judul ujian terlebih dahulu." })
                        return
                      }
                      handleSaveUjian(true)
                    }}
                    className="bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold h-12 px-8 rounded-xl min-h-[48px] shadow-md"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                    Terbitkan (Tanpa Soal)
                  </Button>
                </>
              )}
              <Button
                type="button"
                onClick={() => {
                  if (!judul.trim() || judul.trim().length < 3) {
                    toast({
                      variant: "destructive",
                      title: "Judul Belum Valid",
                      description: "Harap isi judul ujian minimal 3 karakter terlebih dahulu.",
                    })
                    return
                  }
                  if (!kelasId) {
                    toast({
                      variant: "destructive",
                      title: "Kelas Wajib Dipilih",
                      description: "Silakan pilih kelas terlebih dahulu sebelum membuat soal.",
                    })
                    return
                  }
                  if (!mapel) {
                    toast({
                      variant: "destructive",
                      title: "Mata Pelajaran Wajib Dipilih",
                      description: "Silakan pilih mata pelajaran terlebih dahulu sebelum membuat soal.",
                    })
                    return
                  }
                  if (waktuMulai && waktuSelesai) {
                    if (new Date(waktuSelesai) <= new Date(waktuMulai)) {
                      toast({
                        variant: "destructive",
                        title: "Batas Waktu Tidak Valid",
                        description: "Waktu selesai harus lebih akhir dari waktu mulai.",
                      })
                      return
                    }
                  }
                  setStep(2)
                }}
                className={inputManual ? "bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold h-12 px-6 rounded-xl min-h-[48px]" : "bg-yellow-500 hover:bg-yellow-600 text-white font-bold h-12 px-8 rounded-xl min-h-[48px]"}
              >
                {isEditMode ? "Lanjut ke Edit Soal" : inputManual ? "Tambah Soal (Opsional)" : `Lanjut ke Pembuat Soal (${soalList.length} Soal)`} &rarr;
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Soal Builder */}
      {step === 2 && (
        <div className="space-y-6">
          {/* Question List Cards */}
          <div className="space-y-4">
            {soalList.map((soal, sIdx) => (
              <Card key={sIdx} className="overflow-hidden">
                <CardHeader className="p-4 sm:p-5 pb-3 bg-slate-50/80 border-b border-slate-100 flex flex-row items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-yellow-600 text-white font-black text-sm flex items-center justify-center">
                      {sIdx + 1}
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 bg-white px-2.5 py-1 rounded-lg border">
                      {soal.tipe === "PILIHAN_GANDA" ? "Pilihan Ganda" : "Soal Esai"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 text-xs text-slate-500">
                      <span>Bobot:</span>
                      <input
                        type="number"
                        value={soal.bobotNilai}
                        onChange={(e) => updateBobot(sIdx, parseInt(e.target.value) || 0)}
                        className="w-14 h-8 rounded-lg border border-slate-200 text-center font-bold"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSoal(sIdx)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 min-h-[36px] min-w-[36px] flex items-center justify-center"
                      title="Hapus Soal"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 space-y-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">
                      Pertanyaan / Soal:
                    </label>
                    <Textarea
                      placeholder="Ketik teks pertanyaan di sini..."
                      value={soal.pertanyaan}
                      onChange={(e) => updatePertanyaan(sIdx, e.target.value)}
                      className="rounded-xl min-h-[70px] text-sm"
                    />
                  </div>

                  {/* Gambar Soal */}
                  <div className="space-y-2">
                    {soal.gambarSoalPreview && (
                      <div className="relative group w-full max-w-md">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={soal.gambarSoalPreview}
                          alt={`Gambar soal ${soal.nomor}`}
                          className="w-full h-auto max-h-60 object-contain rounded-xl border border-slate-200 bg-slate-50"
                        />
                        <button
                          type="button"
                          onClick={() => handleHapusGambarSoal(sIdx)}
                          disabled={uploadingGambarIdx === sIdx}
                          className="absolute top-2 right-2 bg-white/95 hover:bg-red-50 text-red-500 rounded-full p-1.5 shadow-md transition-opacity"
                          title="Hapus gambar"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`gambar-soal-${sIdx}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                          uploadingGambarIdx === sIdx
                            ? "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        {uploadingGambarIdx === sIdx ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5" />
                        )}
                        {soal.gambarSoalPreview ? "Ganti Gambar" : "Tambah Gambar"}
                      </label>
                      <input
                        id={`gambar-soal-${sIdx}`}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploadingGambarIdx === sIdx}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            handleUploadGambarSoal(sIdx, file)
                            e.target.value = ""
                          }
                        }}
                      />
                      <span className="text-[11px] text-slate-400">JPG, PNG, WEBP (maks. 5 MB)</span>
                    </div>
                  </div>

                  {/* PG Choices */}
                  {soal.tipe === "PILIHAN_GANDA" && (
                    <div className="space-y-2.5 pt-2">
                      <label className="text-xs font-semibold text-slate-600 block">
                        Pilihan Jawaban (Klik huruf untuk menandai kunci jawaban yang benar):
                      </label>
                      {soal.opsi.map((opsi, oIdx) => {
                        const labelChar = ["A", "B", "C", "D", "E"][oIdx]
                        return (
                          <div
                            key={oIdx}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border transition-colors ${
                              opsi.benar
                                ? "bg-yellow-50/70 border-yellow-300"
                                : "bg-white border-slate-200"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setKunciJawaban(sIdx, oIdx)}
                              className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 transition-colors ${
                                opsi.benar
                                  ? "bg-yellow-500 text-white shadow-sm"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                              title={opsi.benar ? "Kunci Jawaban Benar" : "Tandai sebagai kunci benar"}
                            >
                              {labelChar}
                            </button>
                            <Input
                              placeholder={`Opsi Jawaban ${labelChar}...`}
                              value={opsi.teks}
                              onChange={(e) => updateOpsiTeks(sIdx, oIdx, e.target.value)}
                              className="h-10 border-0 shadow-none focus-visible:ring-0 text-sm bg-transparent"
                            />
                            {opsi.benar && (
                              <span className="text-[11px] font-bold text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded-full shrink-0">
                                Kunci Benar
                              </span>
                            )}
                            {soal.opsi.length > 2 && (
                              <button
                                type="button"
                                onClick={() => removeOpsi(sIdx, oIdx)}
                                className="p-1 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                                title="Hapus opsi ini"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )
                      })}
                      {soal.opsi.length < 5 && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => addOpsi(sIdx)}
                            className="text-xs text-yellow-700 hover:text-yellow-800 hover:bg-yellow-50 font-semibold h-8 px-2.5 rounded-lg"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Tambah Pilihan {["A", "B", "C", "D", "E"][soal.opsi.length]}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {soal.tipe === "ESAI" && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                      💡 Soal esai akan dijawab santri dalam bentuk teks bebas dan memerlukan penilaian manual oleh ustadz/ah pengampu.
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Add Question Controls */}
          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={addPilihanGanda}
              className="flex-1 h-12 rounded-xl border-dashed border-2 border-yellow-300 text-yellow-700 hover:bg-yellow-50 font-bold min-h-[48px]"
            >
              <Plus className="h-4 w-4 mr-2" />
              Tambah Soal Pilihan Ganda
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={addEsai}
              className="flex-1 h-12 rounded-xl border-dashed border-2 border-yellow-300 text-teal-800 hover:bg-teal-50 font-bold min-h-[48px]"
            >
              <Plus className="h-4 w-4 mr-2" />
              Tambah Soal Esai
            </Button>
          </div>

          {/* Action Bar */}
          <div className="p-4 rounded-3xl bg-slate-800 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep(1)}
              className="text-slate-300 hover:text-white hover:bg-slate-800"
            >
              &larr; Kembali ke Pengaturan
            </Button>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Button
                type="button"
                disabled={loading}
                onClick={() => handleSaveUjian(false)}
                className="bg-slate-800 hover:bg-slate-700 text-white font-bold h-11 px-5 rounded-xl flex-1 sm:flex-initial"
              >
                {isEditMode ? "Simpan Perubahan" : "Simpan Draft"}
              </Button>
              <Button
                type="button"
                disabled={loading}
                onClick={() => handleSaveUjian(true)}
                className="bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold h-11 px-6 rounded-xl flex-1 sm:flex-initial shadow-md"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                {isEditMode ? "Perbarui & Publikasikan" : "Publikasikan Ujian"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
