"use client"



import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  siswaManualSchema,
  type SiswaManualFormValues,
} from "@/lib/validations/siswa-manual"
import {
  createSiswaManual,
  resetPasswordSiswaManual,
  resetPasswordOrangTuaManual,
  updateAkunSiswa,
  getDaftarSiswaManual,
  getDaftarOrangTuaUntukTautan,
  tautkanOrangTuaSiswa,
  createOrangTuaBaruDanTautkan,
  updateDataSiswaManual,
  getKelasList,
  hapusSiswaPermanent,
} from "@/actions/siswa-manual"
import { useToast } from "@/hooks/use-toast"
import { formatLabelKelas } from "@/lib/format-kelas"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusBadge } from "@/components/ui/status-badge"
import { ListPagination } from "@/components/ui/list-pagination"
import { EmptyState } from "@/components/ui/empty-state"
import dynamic from "next/dynamic"
const Dialog = dynamic(() => import("@/components/ui/dialog").then(m => m.Dialog), { ssr: false })
const DialogContent = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogContent), { ssr: false })
const DialogHeader = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogHeader), { ssr: false })
const DialogTitle = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogTitle), { ssr: false })
const DialogFooter = dynamic(() => import("@/components/ui/dialog").then(m => m.DialogFooter), { ssr: false })
const ConfirmDialog = dynamic(() => import("@/components/ui/confirm-dialog").then(m => m.ConfirmDialog), { ssr: false })
const BerkasSiswaModal = dynamic(() => import("@/components/dashboard/berkas-siswa-modal").then(m => m.BerkasSiswaModal), { ssr: false })
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Plus,
  Loader2,
  User,
  Users,
  Globe,
  School,
  Key,
  Copy,
  Check,
  AlertTriangle,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Search,
  UserCheck,
  UserPlus,
  Trash2,
  FileText,
  MoreHorizontal,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

// ============================================
// STEP DEFINITIONS
// ============================================

const STEPS = [
  { id: 1, label: "Data Siswa", icon: User },
  { id: 2, label: "Orang Tua & Wali", icon: Users },
  { id: 3, label: "Data Tambahan", icon: Globe },
  { id: 4, label: "Kelas Tujuan", icon: School },
  { id: 5, label: "Password", icon: Key },
] as const

// ============================================
// TYPES
// ============================================

type SiswaListItem = {
  id: string
  userId: string
  nama: string
  email: string
  username: string | null
  nisn: string | null
  nis: string | null
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  kelasId: string | null
  kelasNama: string | null
  jenjangNama: string | null
  aktif: boolean
  createdAt: string
  dataLengkap: boolean
  orangTua: Array<{
    id: string
    userId: string
    nama: string
    email: string
    noHp: string | null
  }>
}

type KelasItem = {
  id: string
  nama: string
  jenjangNama: string
  jenisKelamin: "LAKI_LAKI" | "PEREMPUAN" | null
  kapasitas: number
  jumlahSiswa: number
}

type PasswordDisplay = {
  passwordSiswa?: string
  passwordOrangTua?: string
  namaSiswa: string
  namaOrangTua?: string
}

type OrangTuaTautanItem = {
  userId: string
  nama: string
  email: string
  noHp: string | null
  jumlahAnak: number
}

// ============================================
// CARD-BASED RADIO BUTTON (Mobile-friendly)
// ============================================

function CardRadioGroup({
  options,
  value,
  onChange,
  name,
}: {
  options: Array<{ value: string; label: string }>
  value?: string
  onChange: (val: string) => void
  name: string
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={
            "relative flex items-center justify-center rounded-xl border-2 p-3 text-center " +
            "transition-all duration-200 cursor-pointer min-h-[48px] " +
            (value === opt.value
              ? "border-primary bg-primary/5 text-primary shadow-sm"
              : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-accent")
          }
          aria-checked={value === opt.value}
          role="radio"
          name={name}
        >
          <span className="text-sm font-medium">{opt.label}</span>
          {value === opt.value && (
            <div className="absolute top-1.5 right-1.5">
              <div className="bg-primary text-primary-foreground rounded-full p-0.5">
                <Check className="h-3 w-3" />
              </div>
            </div>
          )}
        </button>
      ))}
    </div>
  )
}

// ============================================
// NIK INPUT WITH DIGIT COUNTER
// ============================================

function NikInput({
  id,
  label,
  value,
  onChange,
  error,
  required = false,
}: {
  id: string
  label: string
  value?: string
  onChange: (val: string) => void
  error?: string
  required?: boolean
}) {
  const currentValue = value || ""
  const digitCount = currentValue.replace(/\D/g, "").length

  return (
    <div>
      <Label htmlFor={id}>
        {label}{" "}
        {required && <span className="text-destructive">*</span>}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type="tel"
          inputMode="numeric"
          placeholder="16 digit angka"
          maxLength={16}
          value={currentValue}
          onChange={(e) => {
            const filtered = e.target.value.replace(/\D/g, "").slice(0, 16)
            onChange(filtered)
          }}
          className={error ? "border-destructive focus-visible:ring-destructive" : ""}
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
          <span className={digitCount === 16 ? "text-yellow-500 font-medium" : ""}>
            {digitCount}
          </span>
          /16
        </div>
      </div>
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  )
}

// ============================================
// ANIMATED FIELD WRAPPER
// ============================================

function AnimatedField({
  show,
  children,
}: {
  show: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={
        "overflow-hidden transition-all duration-300 ease-in-out " +
        (show ? "max-h-[500px] opacity-100 mt-4" : "max-h-0 opacity-0 mt-0")
      }
    >
      {children}
    </div>
  )
}

// ============================================
// COPY BUTTON
// ============================================

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
      const textarea = document.createElement("textarea")
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand("copy")
      document.body.removeChild(textarea)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-yellow-500" />
          Tersalin!
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          Salin
        </>
      )}
    </button>
  )
}

// ============================================
// MENU AKSI PER SISWA (dipakai tabel & kartu)
// ============================================

function MenuAksiSiswa({
  nama,
  labelEdit,
  punyaOrtu,
  onEditAkun,
  onEditData,
  onResetSiswa,
  onResetOrtu,
  onTautkan,
  onHapus,
}: {
  nama: string
  labelEdit: string
  punyaOrtu: boolean
  onEditAkun: () => void
  onEditData: () => void
  onResetSiswa: () => void
  onResetOrtu: () => void
  onTautkan: () => void
  onHapus: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Aksi lain untuk ${nama}`}
          className="h-8 w-8 shrink-0 rounded-xl p-0"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onSelect={onEditAkun}>
          <Key className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
          Ubah Akun Login
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onEditData}>
          <School className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
          {labelEdit}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onResetSiswa}>
          <RotateCcw className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
          Reset Password Siswa
        </DropdownMenuItem>
        {punyaOrtu ? (
          <DropdownMenuItem onSelect={onResetOrtu}>
            <RotateCcw className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
            Reset Password Ortu
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={onTautkan}>
            <UserPlus className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
            Tautkan Ortu
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={onHapus}
          className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
        >
          <Trash2 className="mr-2 h-4 w-4 shrink-0" />
          Hapus Siswa
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// ============================================
// MAIN PAGE COMPONENT
// ============================================

export default function KelolaSiswaPage() {
  const { toast } = useToast()

  // Data state
  const [siswaList, setSiswaList] = React.useState<SiswaListItem[]>([])
  const [loadingData, setLoadingData] = React.useState(true)
  // Error server/database TIDAK boleh terlihat sebagai "Belum Ada Siswa":
  // state ini memisahkan error response dari data kosong yang sah.
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [filterKelas, setFilterKelas] = React.useState<string>("ALL")
  const [filterGender, setFilterGender] = React.useState<string>("ALL")
  // Filter cepat: siswa yang relasi orang tuanya belum ada (hasil pemulihan
  // insiden / memang belum tercatat) agar bisa segera ditautkan.
  const [filterTanpaOrtu, setFilterTanpaOrtu] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")
  // Pagination server-side daftar siswa.
  const [page, setPage] = React.useState(1)
  const [totalPages, setTotalPages] = React.useState(1)
  const [total, setTotal] = React.useState(0)
  const [pageSize, setPageSize] = React.useState(25)

  // Modal state
  const [isAddOpen, setIsAddOpen] = React.useState(false)
  const [currentStep, setCurrentStep] = React.useState(1)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  // Password display state
  const [passwordDisplay, setPasswordDisplay] = React.useState<PasswordDisplay | null>(null)

  // Reset password state
  const [resetConfirm, setResetConfirm] = React.useState<{
    open: boolean
    userId: string
    nama: string
    type: "SISWA" | "ORANG_TUA"
  }>({ open: false, userId: "", nama: "", type: "SISWA" })
  const [resetLoading, setResetLoading] = React.useState(false)

  // Update akun state (username, email, password)
  const [editAkun, setEditAkun] = React.useState<{
    open: boolean
    userId: string
    nama: string
    username: string
    email: string
  }>({ open: false, userId: "", nama: "", username: "", email: "" })
  const [editUsername, setEditUsername] = React.useState("")
  const [editEmail, setEditEmail] = React.useState("")
  const [editPassword, setEditPassword] = React.useState("")
  const [editingAkun, setEditingAkun] = React.useState(false)

  // Hapus siswa state
  const [hapusConfirm, setHapusConfirm] = React.useState<{
    open: boolean
    userId: string
    nama: string
  }>({ open: false, userId: "", nama: "" })
  const [hapusLoading, setHapusLoading] = React.useState(false)

  // Modal berkas siswa
  const [berkasModal, setBerkasModal] = React.useState<{
    open: boolean
    siswaId: string
    nama: string
  }>({ open: false, siswaId: "", nama: "" })

  // Tautkan orang tua — untuk siswa yang relasi ortunya hilang (insiden wipe
  // 2026-10-02) atau memang belum punya orang tua tercatat.
  const [tautan, setTautan] = React.useState<{
    open: boolean
    siswaUserId: string
    nama: string
  }>({ open: false, siswaUserId: "", nama: "" })
  const [ortuOptions, setOrtuOptions] = React.useState<OrangTuaTautanItem[]>([])
  const [ortuLoading, setOrtuLoading] = React.useState(false)
  const [ortuSearch, setOrtuSearch] = React.useState("")
  const [ortuTerpilih, setOrtuTerpilih] = React.useState<string | null>(null)
  const [tautanLoading, setTautanLoading] = React.useState(false)
  // Mode "buat akun orang tua baru" di dalam dialog yang sama.
  const [tambahOrtuMode, setTambahOrtuMode] = React.useState(false)
  const [ortuBaru, setOrtuBaru] = React.useState({ nama: "", email: "", noHp: "" })
  const [ortuBaruError, setOrtuBaruError] = React.useState<string | null>(null)
  const [ortuBaruLoading, setOrtuBaruLoading] = React.useState(false)

  // Lengkapi/edit data riwayat siswa (gender, kelas, NISN, NIS).
  const [editData, setEditData] = React.useState<{
    open: boolean
    siswaUserId: string
    nama: string
    jenisKelamin: string // "" | "LAKI_LAKI" | "PEREMPUAN"
    kelasId: string // "" = belum punya kelas
    nisn: string
    nis: string
  }>({ open: false, siswaUserId: "", nama: "", jenisKelamin: "", kelasId: "", nisn: "", nis: "" })
  const [editDataError, setEditDataError] = React.useState<string | null>(null)
  const [editDataLoading, setEditDataLoading] = React.useState(false)

  // Muat satu halaman siswa dengan filter server-side.
  const fetchSiswa = React.useCallback(
    async (targetPage: number) => {
      setLoadError(null)
      try {
        const res = await getDaftarSiswaManual({
          page: targetPage,
          search: debouncedSearch.trim() || undefined,
          kelasNama:
            filterKelas === "ALL" ? undefined : filterKelas.split("||")[1],
          jenjangNama:
            filterKelas === "ALL" ? undefined : filterKelas.split("||")[0],
          jenisKelamin:
            filterGender === "LAKI_LAKI" || filterGender === "PEREMPUAN"
              ? filterGender
              : undefined,
          tanpaOrangTua: filterTanpaOrtu || undefined,
        })
        if (res.success && res.data) {
          const data = res.data as unknown as {
            items: SiswaListItem[]
            total: number
            page: number
            pageSize: number
            totalPages: number
          }
          setSiswaList(data.items)
          setTotal(data.total)
          setPage(data.page)
          setTotalPages(data.totalPages)
          setPageSize(data.pageSize)
        } else {
          // Response gagal: tampilkan error state, BUKAN empty state.
          setLoadError(res.message || "Gagal memuat data siswa")
          setSiswaList([])
          setTotal(0)
        }
      } catch {
        setLoadError("Gagal terhubung ke server. Silakan coba lagi.")
        setSiswaList([])
        setTotal(0)
      }
    },
    [debouncedSearch, filterKelas, filterGender, filterTanpaOrtu]
  )

  // Refresh daftar siswa setelah berkas diubah (dipanggil dari modal).
  const refreshSiswaList = React.useCallback(async () => {
    await fetchSiswa(page)
  }, [fetchSiswa, page])

  // Available kelas based on selected jenjang (not used directly here, kelasId is direct)
  const [availableKelas, setAvailableKelas] = React.useState<KelasItem[]>([])

  // Form
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    trigger,
    reset,
    formState: { errors },
  } = useForm<SiswaManualFormValues>({
    resolver: zodResolver(siswaManualSchema),
    defaultValues: {
      jenisKelamin: undefined,
      kelasId: "",
      kewarganegaraan: "WNI",
      passwordManual: "",
      emailSiswa: "",
    },
  })

  const statusAyah = watch("statusAyahKandung")
  const statusIbu = watch("statusIbuKandung")
  const statusWali = watch("statusWali")
  const kewarganegaraan = watch("kewarganegaraan")
  const nikAyahValue = watch("nikAyah")
  const nikIbuValue = watch("nikIbu")
  const selectedKelasId = watch("kelasId")
  const jenisKelaminValue = watch("jenisKelamin")

  // Kelas yang bisa dipilih admin dibatasi jenis kelamin siswa yang didaftarkan:
  // kelas khusus Ikhwan/Akhwat hanya muncul untuk gender yang cocok,
  // kelas Campuran (jenisKelamin null) tersedia untuk semua gender.
  const kelasCocokGender = availableKelas.filter(
    (k) => !jenisKelaminValue || !k.jenisKelamin || k.jenisKelamin === jenisKelaminValue
  )

  // Reset pilihan kelas jika jenis kelamin berubah dan kelas terpilih tidak lagi cocok.
  React.useEffect(() => {
    if (!jenisKelaminValue) return
    if (!selectedKelasId) return
    const k = availableKelas.find((x) => x.id === selectedKelasId)
    if (k && k.jenisKelamin && k.jenisKelamin !== jenisKelaminValue) {
      setValue("kelasId", "")
    }
  }, [jenisKelaminValue, selectedKelasId, availableKelas, setValue])

  // Kelas untuk dropdown filter & form (cukup sekali muat).
  React.useEffect(() => {
    async function loadKelas() {
      try {
        const kelasRes = await getKelasList()
        if (kelasRes.success && kelasRes.data) {
          setAvailableKelas(kelasRes.data)
        }
      } catch {
        // Dropdown kelas opsional — kegagalan tidak menghalangi daftar siswa.
      }
    }
    loadKelas()
  }, [])

  // Debounce pencarian agar tiap ketikan tidak memicu query.
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 300)
    return () => clearTimeout(t)
  }, [searchQuery])

  // Reset ke halaman 1 saat filter berubah.
  React.useEffect(() => {
    setPage(1)
  }, [debouncedSearch, filterKelas, filterGender, filterTanpaOrtu])

  // Muat daftar siswa (server-side pagination + filter).
  React.useEffect(() => {
    let active = true
    async function run() {
      setLoadingData(true)
      await fetchSiswa(page)
      if (active) setLoadingData(false)
    }
    run()
    return () => {
      active = false
    }
  }, [fetchSiswa, page])

  // Step validation fields
  const stepFields: Record<number, (keyof SiswaManualFormValues)[]> = {
    1: ["namaLengkap", "tempatLahir", "tanggalLahir", "jenisKelamin", "alamatSiswa"],
    2: ["namaOrangTua", "emailOrangTua", "noHpOrangTua"],
    3: [],
    4: ["kelasId"],
    5: [],
  }

  const validateStep = async (step: number): Promise<boolean> => {
    const fields = stepFields[step]
    if (!fields || fields.length === 0) return true
    const valid = await trigger(fields)
    return valid
  }

  const goToNextStep = async () => {
    const valid = await validateStep(currentStep)
    if (valid && currentStep < STEPS.length) {
      setCurrentStep((prev) => prev + 1)
    }
  }

  const goToPrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1)
    }
  }

  const openAddModal = () => {
    reset()
    setCurrentStep(1)
    setServerError(null)
    setIsAddOpen(true)
  }

  const onSubmit = async (data: SiswaManualFormValues) => {
    setIsSubmitting(true)
    setServerError(null)

    try {
      const result = await createSiswaManual(data)

      if (result.success && result.data) {
        setIsAddOpen(false)
        reset()

        // Tampilkan password
        setPasswordDisplay({
          passwordSiswa: result.data.passwordSiswa,
          passwordOrangTua: result.data.passwordOrangTua,
          namaSiswa: data.namaLengkap,
          namaOrangTua: data.namaOrangTua,
        })

        // Refresh data
        await refreshSiswaList()

        toast({
          title: "Akun Siswa Berhasil Dibuat! 🎉",
          description: `Akun untuk ${data.namaLengkap} telah terdaftar.`,
        })
      } else {
        setServerError(result.message || "Terjadi kesalahan. Silakan coba lagi.")
      }
    } catch (error) {
      console.error("Submit error:", error)
      setServerError("Terjadi kesalahan. Silakan coba lagi.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetPassword = async () => {
    if (!resetConfirm.userId) return
    setResetLoading(true)

    try {
      let result
      if (resetConfirm.type === "SISWA") {
        result = await resetPasswordSiswaManual(resetConfirm.userId)
      } else {
        result = await resetPasswordOrangTuaManual(resetConfirm.userId)
      }

      if (result.success && result.data) {
        setResetConfirm({ open: false, userId: "", nama: "", type: "SISWA" })

        setPasswordDisplay({
          passwordSiswa: resetConfirm.type === "SISWA" ? result.data.newPassword : undefined,
          passwordOrangTua: resetConfirm.type === "ORANG_TUA" ? result.data.newPassword : undefined,
          namaSiswa: resetConfirm.type === "SISWA" ? resetConfirm.nama : "",
          namaOrangTua: resetConfirm.type === "ORANG_TUA" ? resetConfirm.nama : undefined,
        })

        toast({
          title: "Password Berhasil Direset! 🔑",
          description: `Password ${resetConfirm.type === "SISWA" ? "siswa" : "orang tua"} "${resetConfirm.nama}" telah direset.`,
        })
      } else {
        toast({
          title: "Gagal Reset Password",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch {
        toast({
          title: "Gagal Reset Password",
          description: "Terjadi kesalahan saat mereset password.",
          variant: "destructive",
        })
      } finally {
        setResetLoading(false)
      }
  }

  const openEditAkun = async (s: SiswaListItem) => {
    setEditAkun({
      open: true,
      userId: s.userId,
      nama: s.nama,
      username: s.username || "",
      email: s.email,
    })
    setEditUsername(s.username || "")
    setEditEmail(s.email || "")
    setEditPassword("")
  }

  const handleUpdateAkun = async () => {
    if (!editAkun.userId) return
    setEditingAkun(true)

    try {
      const result = await updateAkunSiswa(editAkun.userId, {
        username: editUsername.trim() || "",
        email: editEmail.trim() || "",
        password: editPassword || undefined,
      })

      if (result.success) {
        setEditAkun((prev) => ({ ...prev, open: false }))
        setEditPassword("")

        // Refresh data
        await refreshSiswaList()

        if (editPassword.trim()) {
          setPasswordDisplay({
            passwordSiswa: editPassword,
            namaSiswa: editAkun.nama,
          })
        }

        toast({
          title: "Akun Berhasil Diperbarui! ✅",
          description: result.message,
        })
      } else {
        toast({
          title: "Gagal Memperbarui Akun",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: "Gagal Memperbarui Akun",
        description: "Terjadi kesalahan saat memperbarui akun.",
        variant: "destructive",
      })
    } finally {
      setEditingAkun(false)
    }
  }

  const handleHapusSiswa = async () => {
    if (!hapusConfirm.userId) return
    setHapusLoading(true)

    try {
      const result = await hapusSiswaPermanent(hapusConfirm.userId)

      if (result.success) {
        setHapusConfirm({ open: false, userId: "", nama: "" })

        // Refresh data
        await refreshSiswaList()

        toast({
          title: "Siswa Dihapus 🗑️",
          description: result.data?.orangTuaDihapus
            ? `${result.data.namaSiswa} beserta akun orang tua sudah dihapus permanen.`
            : `${result.data?.namaSiswa} sudah dihapus permanen.`,
        })
      } else {
        toast({
          title: "Gagal Hapus Siswa",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: "Gagal Hapus Siswa",
        description: "Terjadi kesalahan saat menghapus siswa.",
        variant: "destructive",
      })
    } finally {
      setHapusLoading(false)
    }
  }

  // --- Tautkan orang tua ---
  const openTautan = async (s: SiswaListItem) => {
    setTautan({ open: true, siswaUserId: s.userId, nama: s.nama })
    setOrtuSearch("")
    setOrtuTerpilih(null)
    setOrtuOptions([])
    setTambahOrtuMode(false)
    setOrtuBaru({ nama: "", email: "", noHp: "" })
    setOrtuBaruError(null)
    setOrtuLoading(true)
    try {
      const res = await getDaftarOrangTuaUntukTautan()
      if (res.success && res.data) {
        setOrtuOptions(res.data)
      } else {
        toast({
          title: "Gagal memuat daftar orang tua",
          description: res.message,
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: "Gagal memuat daftar orang tua",
        description: "Terjadi kesalahan saat memuat data.",
        variant: "destructive",
      })
    } finally {
      setOrtuLoading(false)
    }
  }

  // Pencarian daftar ortu dilakukan di client — daftarnya sudah kecil dan
  // sudah di-load satu kali saat dialog dibuka.
  const ortuTerfilter = React.useMemo(() => {
    const q = ortuSearch.trim().toLowerCase()
    if (!q) return ortuOptions
    return ortuOptions.filter(
      (o) => o.nama.toLowerCase().includes(q) || o.email.toLowerCase().includes(q),
    )
  }, [ortuOptions, ortuSearch])

  const handleTautkan = async () => {
    if (!tautan.siswaUserId || !ortuTerpilih) return
    setTautanLoading(true)
    try {
      const result = await tautkanOrangTuaSiswa(tautan.siswaUserId, ortuTerpilih)
      if (result.success) {
        const namaSiswa = tautan.nama
        setTautan({ open: false, siswaUserId: "", nama: "" })
        await refreshSiswaList()
        toast({
          title: "Orang Tua Ditautkan 👨‍👩‍👦",
          description: result.message || `Relasi ortu untuk ${namaSiswa} berhasil dibuat.`,
        })
      } else {
        toast({
          title: "Gagal Menautkan Orang Tua",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: "Gagal Menautkan Orang Tua",
        description: "Terjadi kesalahan saat menautkan.",
        variant: "destructive",
      })
    } finally {
      setTautanLoading(false)
    }
  }

  const ortuBaruValid =
    ortuBaru.nama.trim().length >= 3 && /^\S+@\S+\.\S+$/.test(ortuBaru.email.trim())

  // Buat akun orang tua baru SEKALIGUS tautkan ke siswa terpilih.
  const handleBuatOrtuBaru = async () => {
    if (!tautan.siswaUserId || !ortuBaruValid) return
    setOrtuBaruLoading(true)
    setOrtuBaruError(null)

    try {
      const result = await createOrangTuaBaruDanTautkan(tautan.siswaUserId, {
        nama: ortuBaru.nama.trim(),
        email: ortuBaru.email.trim(),
        noHp: ortuBaru.noHp.trim() || undefined,
      })

      if (result.success && result.data) {
        const namaSiswa = tautan.nama
        const namaOrtu = ortuBaru.nama.trim()
        setTautan({ open: false, siswaUserId: "", nama: "" })
        setTambahOrtuMode(false)
        setOrtuBaru({ nama: "", email: "", noHp: "" })
        await refreshSiswaList()

        // Password baru ditampilkan SEKALI lewat modal yang sudah ada.
        if (result.data.passwordOrangTua) {
          setPasswordDisplay({
            passwordOrangTua: result.data.passwordOrangTua,
            namaSiswa,
            namaOrangTua: namaOrtu,
          })
        }

        toast({
          title: result.data.akunSudahAda
            ? "Akun Orang Tua Ditautkan 👨‍👩‍👦"
            : "Akun Orang Tua Baru Dibuat 🎉",
          description: result.message,
        })
      } else {
        setOrtuBaruError(result.message || "Gagal membuat akun orang tua.")
      }
    } catch {
      setOrtuBaruError("Terjadi kesalahan. Silakan coba lagi.")
    } finally {
      setOrtuBaruLoading(false)
    }
  }

  // --- Lengkapi data siswa ---
  const openEditData = (s: SiswaListItem) => {
    setEditData({
      open: true,
      siswaUserId: s.userId,
      nama: s.nama,
      jenisKelamin: s.jenisKelamin ?? "",
      kelasId: s.kelasId ?? "",
      nisn: s.nisn ?? "",
      nis: s.nis ?? "",
    })
    setEditDataError(null)
  }

  const handleSimpanEditData = async () => {
    if (!editData.siswaUserId) return
    if (!editData.jenisKelamin) {
      setEditDataError("Pilih jenis kelamin terlebih dahulu.")
      return
    }
    setEditDataLoading(true)
    setEditDataError(null)

    try {
      const result = await updateDataSiswaManual(editData.siswaUserId, {
        jenisKelamin: editData.jenisKelamin as "LAKI_LAKI" | "PEREMPUAN",
        kelasId: editData.kelasId,
        nisn: editData.nisn.trim(),
        nis: editData.nis.trim(),
      })

      if (result.success) {
        const nama = editData.nama
        setEditData({
          open: false,
          siswaUserId: "",
          nama: "",
          jenisKelamin: "",
          kelasId: "",
          nisn: "",
          nis: "",
        })
        await refreshSiswaList()
        toast({
          title: "Data Siswa Diperbarui ✅",
          description: result.message || `Data ${nama} berhasil disimpan.`,
        })
      } else {
        setEditDataError(result.message || "Gagal memperbarui data siswa.")
      }
    } catch {
      setEditDataError("Terjadi kesalahan. Silakan coba lagi.")
    } finally {
      setEditDataLoading(false)
    }
  }

  // Kelas yang boleh dipilih mengikuti gender di form (kelas Ikhwan/Akhwat
  // hanya untuk gender yang cocok; kelas campuran untuk semua).
  const kelasUntukEdit = React.useMemo(
    () =>
      availableKelas.filter(
        (k) =>
          !editData.jenisKelamin ||
          !k.jenisKelamin ||
          k.jenisKelamin === editData.jenisKelamin,
      ),
    [availableKelas, editData.jenisKelamin],
  )

  // Nama kelas untuk dropdown filter diambil dari daftar kelas (bukan halaman
  // siswa yang sedang tampil) agar pilihan tidak menyusut saat pagination.
  // Nilai filter memuat jenjang + nama kelas karena nama kelas yang sama bisa
  // dipakai beberapa jenjang (MI/MTs/MA sama-sama punya "Kelas 1").
  const kelasOptions = React.useMemo(() => {
    const opsi = new Map<string, { value: string; label: string }>()
    for (const k of availableKelas) {
      if (!k.nama) continue
      const value = `${k.jenjangNama}||${k.nama}`
      if (!opsi.has(value)) {
        opsi.set(value, { value, label: formatLabelKelas(k.jenjangNama, k.nama) })
      }
    }
    return Array.from(opsi.values())
  }, [availableKelas])

  // Empty state yang berbeda bila filter/search aktif — pesan "Belum ada
  // siswa" akan menyesatkan admin yang sedang memfilter dan hasilnya kosong.
  const filterAktif =
    debouncedSearch.trim() !== "" ||
    filterKelas !== "ALL" ||
    filterGender !== "ALL" ||
    filterTanpaOrtu

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <DashboardHeader
        title="Kelola Siswa"
        subtitle="Manajemen akun siswa — tambahkan siswa lama langsung dari dashboard."
        action={
          <Button
            onClick={openAddModal}
            className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl shadow-md min-h-[44px]"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Tambah Siswa Lama
          </Button>
        }
      />

      {/* Filter & Search Bar */}
      <Card className="overflow-hidden">
        <CardContent className="p-4 flex flex-col sm:flex-row sm:flex-wrap gap-3">
          <div className="relative flex-1 sm:min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Cari nama, email, NISN..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-10 rounded-xl text-sm"
            />
          </div>
          <Select value={filterKelas} onValueChange={setFilterKelas}>
            <SelectTrigger className="w-full sm:w-[280px] h-10 rounded-xl text-sm">
              <SelectValue placeholder="Semua Kelas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Kelas</SelectItem>
              {kelasOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterGender} onValueChange={setFilterGender}>
            <SelectTrigger className="w-full sm:w-[150px] lg:w-[170px] h-10 rounded-xl text-sm">
              <SelectValue placeholder="Semua Gender" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Gender</SelectItem>
              <SelectItem value="LAKI_LAKI">Ikhwan</SelectItem>
              <SelectItem value="PEREMPUAN">Akhwat</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={() => setFilterTanpaOrtu((v) => !v)}
            aria-pressed={filterTanpaOrtu}
            title="Tampilkan hanya siswa yang belum punya relasi orang tua"
            className={
              "w-full sm:w-auto h-10 rounded-xl text-sm font-semibold border-dashed " +
              (filterTanpaOrtu
                ? "bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500 shadow-md"
                : "text-slate-600 hover:text-yellow-600 hover:border-yellow-400")
            }
          >
            <UserPlus className="h-4 w-4 mr-1.5" />
            Tanpa Orang Tua
          </Button>
        </CardContent>
      </Card>

      {/* Students Table / Card List */}
      <Card className="overflow-hidden">
        <CardHeader className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold text-slate-800">
              Daftar Siswa ({total} Siswa)
            </CardTitle>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loadingData ? (
            <div className="flex items-center justify-center p-12">
              <Loader2 className="h-6 w-6 animate-spin text-yellow-500" />
              <span className="ml-2 text-sm text-slate-500">Memuat data...</span>
            </div>
          ) : loadError ? (
            // Error server/database TIDAK boleh terlihat sebagai "Belum Ada
            // Siswa" — dengan state ini, kegagalan request selalu terbaca
            // sebagai error dan bisa di-retry, bukan daftar kosong palsu.
            <EmptyState
              variant="error"
              title="Data siswa gagal dimuat"
              description={loadError}
              actionLabel="Coba Lagi"
              onAction={() => fetchSiswa(page)}
            />
          ) : siswaList.length === 0 ? (
            // Empty state HANYA untuk response sukses dengan total 0.
            // Pesan berbeda bila filter/search aktif — "tidak ada siswa"
            // akan menyesatkan admin yang sedang memfilter.
            <EmptyState
              icon={UserCheck}
              title={
                filterAktif
                  ? "Tidak ada siswa yang cocok dengan filter ini."
                  : "Belum ada data siswa aktif. Tambahkan siswa atau selesaikan approval pendaftaran."
              }
              description={
                filterTanpaOrtu
                  ? "Semua siswa sudah punya relasi orang tua — tidak ada yang perlu ditautkan."
                  : filterAktif
                    ? "Coba ubah kata kunci atau filter kelas/gender."
                    : "Belum ada data siswa aktif. Tambahkan siswa atau selesaikan approval pendaftaran."
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden xl:block overflow-x-auto">
                <table className="data-table">
                  <thead className="bg-slate-50 border-b border-slate-200/80 text-xs uppercase font-bold text-slate-600">
                    <tr>
                      <th className="p-4 pl-6">Nama &amp; NIS/NISN</th>
                      <th className="p-4">Kelas</th>
                      <th className="p-4 hidden min-[1440px]:table-cell">Email</th>
                      <th className="p-4">Orang Tua</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 pr-6 text-right sticky right-0 z-20 bg-slate-50 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.12)]">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {siswaList.map((s) => (
                      <tr key={s.id} className="group hover:bg-slate-50/80">
                        <td className="p-4 pl-6 max-w-[200px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-slate-800 truncate" title={s.nama}>
                              {s.nama}
                            </span>
                            {s.jenisKelamin === "LAKI_LAKI" && (
                              <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-100 text-blue-800">
                                Ikhwan
                              </span>
                            )}
                            {s.jenisKelamin === "PEREMPUAN" && (
                              <span className="shrink-0 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-pink-100 text-pink-800">
                                Akhwat
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">
                            {s.nisn && `NISN: ${s.nisn}`}
                            {s.nisn && s.nis && " | "}
                            {s.nis && `NIS: ${s.nis}`}
                            {!s.nisn && !s.nis && "—"}
                          </div>
                        </td>
                        <td className="p-4 text-xs font-semibold text-slate-700">
                          {s.kelasNama ? (
                            <span className="inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                              {formatLabelKelas(s.jenjangNama, s.kelasNama)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-4 text-xs max-w-[170px] hidden min-[1440px]:table-cell">
                          {s.username && (
                            <div className="flex items-center gap-1 mb-0.5 min-w-0">
                              <User className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="font-mono font-semibold text-slate-700 truncate">{s.username}</span>
                            </div>
                          )}
                          <div className={`${s.username ? "text-slate-400" : "text-slate-600"} truncate`} title={s.email || undefined}>{s.email}</div>
                        </td>
                        <td className="p-4 text-xs text-slate-600 max-w-[160px]">
                          {s.orangTua.length > 0 ? (
                            <div className="min-w-0">
                              <div className="font-medium truncate" title={s.orangTua[0].nama}>{s.orangTua[0].nama}</div>
                              <div className="text-slate-400 truncate" title={s.orangTua[0].email || undefined}>{s.orangTua[0].email}</div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-4">
                          <StatusBadge status={s.aktif ? "AKTIF" : "NONAKTIF"} />
                        </td>
                        <td className="p-4 pr-6 sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.08)]">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() =>
                                setBerkasModal({ open: true, siswaId: s.id, nama: s.nama })
                              }
                              className="rounded-xl text-xs font-semibold whitespace-nowrap"
                            >
                              <FileText className="h-3 w-3 mr-1" />
                              Berkas
                            </Button>
                            <MenuAksiSiswa
                              nama={s.nama}
                              labelEdit={
                                s.jenisKelamin && s.kelasNama
                                  ? "Edit Data Siswa"
                                  : "Lengkapi Data Siswa"
                              }
                              punyaOrtu={s.orangTua.length > 0}
                              onEditAkun={() => openEditAkun(s)}
                              onEditData={() => openEditData(s)}
                              onTautkan={() => openTautan(s)}
                              onResetSiswa={() =>
                                setResetConfirm({
                                  open: true,
                                  userId: s.userId,
                                  nama: s.nama,
                                  type: "SISWA",
                                })
                              }
                              onResetOrtu={() =>
                                setResetConfirm({
                                  open: true,
                                  userId: s.orangTua[0].userId,
                                  nama: s.orangTua[0].nama,
                                  type: "ORANG_TUA",
                                })
                              }
                              onHapus={() =>
                                setHapusConfirm({
                                  open: true,
                                  userId: s.userId,
                                  nama: s.nama,
                                })
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet / layar sempit: kartu, karena tabel 5-6 kolom belum muat */}
              <div className="xl:hidden p-4 space-y-3">
                {siswaList.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 lg:flex lg:items-center lg:gap-4 lg:space-y-0 lg:py-3"
                  >
                    <div className="flex items-start justify-between gap-2 lg:min-w-0 lg:flex-1 lg:items-center">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 text-sm truncate" title={s.nama}>
                          {s.nama}
                          {s.jenisKelamin === "LAKI_LAKI" && (
                            <span className="ml-2 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-100 text-blue-800 align-middle">
                              Ikhwan
                            </span>
                          )}
                          {s.jenisKelamin === "PEREMPUAN" && (
                            <span className="ml-2 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-pink-100 text-pink-800 align-middle">
                              Akhwat
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {s.kelasNama
                            ? formatLabelKelas(s.jenjangNama, s.kelasNama)
                            : "Belum ada kelas"}
                        </div>
                        {/* 1024–1279px: email / NIS / ortu dalam satu baris ringkas */}
                        <div
                          className="hidden lg:block text-[11px] leading-4 text-slate-500 truncate mt-0.5"
                          title={[
                            s.email,
                            s.nisn && `NISN: ${s.nisn}`,
                            s.nis && `NIS: ${s.nis}`,
                            s.orangTua.length > 0
                              ? `Ortu: ${s.orangTua[0].nama}`
                              : "Belum ada ortu",
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        >
                          {[
                            s.email,
                            s.nisn && `NISN: ${s.nisn}`,
                            s.nis && `NIS: ${s.nis}`,
                            s.orangTua.length > 0
                              ? `Ortu: ${s.orangTua[0].nama}`
                              : "Belum ada ortu",
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </div>
                      </div>
                      <span className="shrink-0 lg:hidden">
                        <StatusBadge status={s.aktif ? "AKTIF" : "NONAKTIF"} size="sm" />
                      </span>
                    </div>

                    <span className="hidden lg:inline-flex shrink-0">
                      <StatusBadge status={s.aktif ? "AKTIF" : "NONAKTIF"} />
                    </span>

                    <div className="text-xs text-slate-600 space-y-1 bg-white p-3 rounded-xl border border-slate-100 lg:hidden">
                      {s.username && (
                        <div className="flex items-center gap-1">
                          <User className="h-3 w-3 text-slate-400" />
                          <span>Username: <strong className="font-mono">{s.username}</strong></span>
                        </div>
                      )}
                      <div>Email: <strong>{s.email}</strong></div>
                      {s.nisn && <div>NISN: {s.nisn}</div>}
                      {s.nis && <div>NIS: {s.nis}</div>}
                      {s.orangTua.length > 0 && (
                        <div>Orang Tua: <strong>{s.orangTua[0].nama}</strong></div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 lg:hidden">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditAkun(s)}
                        className="rounded-xl text-xs min-h-[40px]"
                      >
                        <Key className="h-3 w-3 mr-1" />
                        Ubah Akun
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditData(s)}
                        className="rounded-xl text-xs min-h-[40px]"
                      >
                        <School className="h-3 w-3 mr-1" />
                        {s.jenisKelamin && s.kelasNama ? "Edit Data" : "Lengkapi Data"}
                      </Button>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() =>
                          setBerkasModal({ open: true, siswaId: s.id, nama: s.nama })
                        }
                        className="rounded-xl text-xs min-h-[40px]"
                      >
                        <FileText className="h-3 w-3 mr-1" />
                        Berkas
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setResetConfirm({
                            open: true,
                            userId: s.userId,
                            nama: s.nama,
                            type: "SISWA",
                          })
                        }
                        className="rounded-xl text-xs min-h-[40px]"
                      >
                        <RotateCcw className="h-3 w-3 mr-1" />
                        Reset PW
                      </Button>
                      {s.orangTua.length === 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openTautan(s)}
                          className="col-span-2 rounded-xl text-xs min-h-[40px] border-dashed"
                        >
                          <UserPlus className="h-3 w-3 mr-1" />
                          Tautkan Orang Tua
                        </Button>
                      )}
                      {s.orangTua.length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResetConfirm({
                              open: true,
                              userId: s.orangTua[0].userId,
                              nama: s.orangTua[0].nama,
                              type: "ORANG_TUA",
                            })
                          }
                          className="rounded-xl text-xs min-h-[40px]"
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          PW Ortu
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          setHapusConfirm({
                            open: true,
                            userId: s.userId,
                            nama: s.nama,
                          })
                        }
                        className="col-span-2 rounded-xl text-xs min-h-[40px]"
                      >
                        <Trash2 className="h-3 w-3 mr-1" />
                        Hapus Siswa
                      </Button>
                    </div>

                    {/* Aksi ringkas 1024–1279px: sama seperti tabel */}
                    <div className="hidden lg:flex items-center justify-end gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() =>
                          setBerkasModal({ open: true, siswaId: s.id, nama: s.nama })
                        }
                        className="rounded-xl text-xs font-semibold whitespace-nowrap"
                      >
                        <FileText className="h-3 w-3 mr-1" />
                        Berkas
                      </Button>
                      <MenuAksiSiswa
                        nama={s.nama}
                        labelEdit={
                          s.jenisKelamin && s.kelasNama
                            ? "Edit Data Siswa"
                            : "Lengkapi Data Siswa"
                        }
                        punyaOrtu={s.orangTua.length > 0}
                        onEditAkun={() => openEditAkun(s)}
                        onEditData={() => openEditData(s)}
                        onTautkan={() => openTautan(s)}
                        onResetSiswa={() =>
                          setResetConfirm({
                            open: true,
                            userId: s.userId,
                            nama: s.nama,
                            type: "SISWA",
                          })
                        }
                        onResetOrtu={() =>
                          setResetConfirm({
                            open: true,
                            userId: s.orangTua[0].userId,
                            nama: s.orangTua[0].nama,
                            type: "ORANG_TUA",
                          })
                        }
                        onHapus={() =>
                          setHapusConfirm({
                            open: true,
                            userId: s.userId,
                            nama: s.nama,
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {!loadingData && (
            <ListPagination
              page={page}
              pageSize={pageSize}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              loading={loadingData}
              itemLabel="siswa"
              className="px-4 pb-4"
            />
          )}
        </CardContent>
      </Card>

      {/* ============================================ */}
      {/* MODAL: TAMBAH SISWA LAMA (MULTI-STEP FORM) */}
      {/* ============================================ */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-800">
              Tambah Siswa Lama
            </DialogTitle>
            <p className="text-xs text-slate-500">
              Isi data siswa dan orang tua. Password akan ditampilkan sekali setelah pembuatan akun.
            </p>
          </DialogHeader>

          {/* Progress Indicator */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-600">
                Step {currentStep} dari {STEPS.length}
              </span>
              <span className="text-sm text-yellow-500 font-medium">
                {Math.round((currentStep / STEPS.length) * 100)}%
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-3">
              <div
                className="h-full bg-yellow-500 rounded-full transition-all duration-500 ease-in-out"
                style={{ width: `${(currentStep / STEPS.length) * 100}%` }}
              />
            </div>
            <div className="flex justify-between">
              {STEPS.map((step) => {
                const Icon = step.icon
                const isActive = step.id === currentStep
                const isCompleted = step.id < currentStep
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      if (step.id <= currentStep) {
                        setCurrentStep(step.id)
                      }
                    }}
                    className={
                      "flex flex-col items-center gap-1 transition-colors duration-200 " +
                      (isActive
                        ? "text-yellow-500"
                        : isCompleted
                          ? "text-yellow-500/70 cursor-pointer hover:text-yellow-500"
                          : "text-slate-400")
                    }
                    disabled={step.id > currentStep}
                  >
                    <div
                      className={
                        "rounded-full p-1.5 transition-all duration-200 " +
                        (isActive
                          ? "bg-yellow-500 text-white"
                          : isCompleted
                            ? "bg-yellow-200 text-yellow-600"
                            : "bg-slate-200 text-slate-400")
                      }
                    >
                      {isCompleted ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Icon className="h-4 w-4" />
                      )}
                    </div>
                    <span className="text-xs font-medium hidden sm:block">
                      {step.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {serverError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* STEP 1: DATA SISWA */}
            {currentStep === 1 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="lg:col-span-2">
                    <Label htmlFor="namaLengkap">
                      Nama Lengkap <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="namaLengkap"
                      placeholder="Nama lengkap sesuai akta lahir"
                      {...register("namaLengkap")}
                    />
                    {errors.namaLengkap && (
                      <p className="text-xs text-destructive mt-1">{errors.namaLengkap.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="tempatLahir">
                      Tempat Lahir <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="tempatLahir"
                      placeholder="Kota kelahiran"
                      {...register("tempatLahir")}
                    />
                    {errors.tempatLahir && (
                      <p className="text-xs text-destructive mt-1">{errors.tempatLahir.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="tanggalLahir">
                      Tanggal Lahir <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="tanggalLahir"
                      type="date"
                      {...register("tanggalLahir")}
                    />
                    {errors.tanggalLahir && (
                      <p className="text-xs text-destructive mt-1">{errors.tanggalLahir.message}</p>
                    )}
                  </div>
                  <div>
                    <Label>
                      Jenis Kelamin <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      onValueChange={(value) =>
                        setValue("jenisKelamin", value as "LAKI_LAKI" | "PEREMPUAN")
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pilih jenis kelamin" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="LAKI_LAKI">Laki-laki</SelectItem>
                        <SelectItem value="PEREMPUAN">Perempuan</SelectItem>
                      </SelectContent>
                    </Select>
                    {errors.jenisKelamin && (
                      <p className="text-xs text-destructive mt-1">{errors.jenisKelamin.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="emailSiswa">Email Siswa (opsional)</Label>
                    <Input
                      id="emailSiswa"
                      type="email"
                      placeholder="Jika kosong, sistem generate otomatis"
                      {...register("emailSiswa")}
                    />
                    {errors.emailSiswa && (
                      <p className="text-xs text-destructive mt-1">{errors.emailSiswa.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="nisn">NISN (jika ada)</Label>
                    <Input
                      id="nisn"
                      placeholder="10 digit angka"
                      maxLength={10}
                      {...register("nisn")}
                    />
                    {errors.nisn && (
                      <p className="text-xs text-destructive mt-1">{errors.nisn.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="nis">NIS (jika ada)</Label>
                    <Input
                      id="nis"
                      placeholder="Nomor Induk Siswa Lokal"
                      {...register("nis")}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <Label htmlFor="alamatSiswa">
                      Alamat Lengkap <span className="text-destructive">*</span>
                    </Label>
                    <Textarea
                      id="alamatSiswa"
                      placeholder="Alamat lengkap sesuai KK"
                      rows={3}
                      {...register("alamatSiswa")}
                    />
                    {errors.alamatSiswa && (
                      <p className="text-xs text-destructive mt-1">{errors.alamatSiswa.message}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: DATA ORANG TUA / WALI */}
            {currentStep === 2 && (
              <div className="space-y-6">
                {/* Data Kontak Orang Tua */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Informasi Kontak Orang Tua
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="lg:col-span-2">
                      <Label htmlFor="namaOrangTua">
                        Nama Orang Tua/Wali <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="namaOrangTua"
                        placeholder="Nama lengkap orang tua/wali"
                        {...register("namaOrangTua")}
                      />
                      {errors.namaOrangTua && (
                        <p className="text-xs text-destructive mt-1">{errors.namaOrangTua.message}</p>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="emailOrangTua">
                        Email Orang Tua{" "}
                        <span className="text-muted-foreground">(opsional)</span>
                      </Label>
                      <Input
                        id="emailOrangTua"
                        type="email"
                        placeholder="email@contoh.com"
                        {...register("emailOrangTua")}
                      />
                      {errors.emailOrangTua && (
                        <p className="text-xs text-destructive mt-1">{errors.emailOrangTua.message}</p>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="noHpOrangTua">
                        No. HP / WhatsApp Orang Tua{" "}
                        <span className="text-muted-foreground">(disarankan)</span>
                      </Label>
                      <Input
                        id="noHpOrangTua"
                        type="tel"
                        placeholder="08xxxxxxxxxx"
                        {...register("noHpOrangTua")}
                      />
                      <p className="text-xs text-muted-foreground mt-1">
                        Isi minimal salah satu: No. HP/WhatsApp (disarankan) atau
                        email. Keduanya boleh diisi — kredensial login dikirim
                        lewat WhatsApp.
                      </p>
                      {errors.noHpOrangTua && (
                        <p className="text-xs text-destructive mt-1">{errors.noHpOrangTua.message}</p>
                      )}
                    </div>
                    <div className="lg:col-span-2">
                      <Label htmlFor="alamatOrangTua">Alamat Orang Tua (jika berbeda)</Label>
                      <Textarea
                        id="alamatOrangTua"
                        placeholder="Kosongkan jika sama dengan alamat siswa"
                        rows={2}
                        {...register("alamatOrangTua")}
                      />
                    </div>
                  </div>
                </div>

                <hr className="border-slate-200" />

                {/* Data Ayah Kandung */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Data Ayah Kandung
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="namaAyahKandung">Nama Ayah Kandung</Label>
                      <Input
                        id="namaAyahKandung"
                        placeholder="Nama lengkap ayah kandung"
                        {...register("namaAyahKandung")}
                      />
                    </div>
                    <div>
                      <Label>Status Ayah Kandung</Label>
                      <CardRadioGroup
                        name="statusAyahKandung"
                        value={statusAyah}
                        onChange={(val) =>
                          setValue(
                            "statusAyahKandung",
                            val as "MASIH_HIDUP" | "SUDAH_MENINGGAL" | "TIDAK_DIKETAHUI"
                          )
                        }
                        options={[
                          { value: "MASIH_HIDUP", label: "Masih Hidup" },
                          { value: "SUDAH_MENINGGAL", label: "Sudah Meninggal" },
                          { value: "TIDAK_DIKETAHUI", label: "Tidak Diketahui" },
                        ]}
                      />
                    </div>
                    <AnimatedField show={statusAyah === "MASIH_HIDUP"}>
                      <NikInput
                        id="nikAyah"
                        label="NIK Ayah"
                        value={nikAyahValue}
                        onChange={(val) => setValue("nikAyah", val)}
                        error={errors.nikAyah?.message}
                        required={statusAyah === "MASIH_HIDUP" && kewarganegaraan !== "WNA"}
                      />
                    </AnimatedField>
                  </div>
                </div>

                <hr className="border-slate-200" />

                {/* Data Ibu Kandung */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Data Ibu Kandung
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="namaIbuKandung">Nama Ibu Kandung</Label>
                      <Input
                        id="namaIbuKandung"
                        placeholder="Nama lengkap ibu kandung"
                        {...register("namaIbuKandung")}
                      />
                    </div>
                    <div>
                      <Label>Status Ibu Kandung</Label>
                      <CardRadioGroup
                        name="statusIbuKandung"
                        value={statusIbu}
                        onChange={(val) =>
                          setValue(
                            "statusIbuKandung",
                            val as "MASIH_HIDUP" | "SUDAH_MENINGGAL" | "TIDAK_DIKETAHUI"
                          )
                        }
                        options={[
                          { value: "MASIH_HIDUP", label: "Masih Hidup" },
                          { value: "SUDAH_MENINGGAL", label: "Sudah Meninggal" },
                          { value: "TIDAK_DIKETAHUI", label: "Tidak Diketahui" },
                        ]}
                      />
                    </div>
                    <AnimatedField show={statusIbu === "MASIH_HIDUP"}>
                      <NikInput
                        id="nikIbu"
                        label="NIK Ibu"
                        value={nikIbuValue}
                        onChange={(val) => setValue("nikIbu", val)}
                        error={errors.nikIbu?.message}
                        required={statusIbu === "MASIH_HIDUP" && kewarganegaraan !== "WNA"}
                      />
                    </AnimatedField>
                  </div>
                </div>

                <hr className="border-slate-200" />

                {/* Data Wali */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Data Wali
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <Label>Status Wali</Label>
                      <CardRadioGroup
                        name="statusWali"
                        value={statusWali}
                        onChange={(val) =>
                          setValue(
                            "statusWali",
                            val as "SAMA_DENGAN_AYAH" | "SAMA_DENGAN_IBU" | "LAINNYA"
                          )
                        }
                        options={[
                          { value: "SAMA_DENGAN_AYAH", label: "Sama dengan Ayah" },
                          { value: "SAMA_DENGAN_IBU", label: "Sama dengan Ibu" },
                          { value: "LAINNYA", label: "Lainnya" },
                        ]}
                      />
                    </div>
                    <AnimatedField show={statusWali === "LAINNYA"}>
                      <div>
                        <Label htmlFor="namaWali">
                          Nama Wali <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="namaWali"
                          placeholder="Nama lengkap wali"
                          {...register("namaWali")}
                        />
                        {errors.namaWali && (
                          <p className="text-xs text-destructive mt-1">{errors.namaWali.message}</p>
                        )}
                      </div>
                    </AnimatedField>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: DATA TAMBAHAN */}
            {currentStep === 3 && (
              <div className="space-y-6">
                {/* Agama & No HP Siswa */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Informasi Personal
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <Label>Agama</Label>
                      <Select onValueChange={(value) => setValue("agama", value)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Pilih agama" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Islam">Islam</SelectItem>
                          <SelectItem value="Kristen Protestan">Kristen Protestan</SelectItem>
                          <SelectItem value="Katolik">Katolik</SelectItem>
                          <SelectItem value="Hindu">Hindu</SelectItem>
                          <SelectItem value="Buddha">Buddha</SelectItem>
                          <SelectItem value="Konghucu">Konghucu</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="noHpSiswa">No. HP Siswa</Label>
                      <Input
                        id="noHpSiswa"
                        type="tel"
                        placeholder="08xxxxxxxxxx (opsional)"
                        {...register("noHpSiswa")}
                      />
                      {errors.noHpSiswa && (
                        <p className="text-xs text-destructive mt-1">{errors.noHpSiswa.message}</p>
                      )}
                    </div>
                  </div>
                </div>

                <hr className="border-slate-200" />

                {/* Kewarganegaraan */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Kewarganegaraan
                  </h3>
                  <div className="grid grid-cols-2 gap-2 max-w-xs">
                    <button
                      type="button"
                      onClick={() => setValue("kewarganegaraan", "WNI")}
                      className={
                        "flex items-center justify-center rounded-xl border-2 py-3 px-4 text-sm font-medium " +
                        "transition-all duration-200 cursor-pointer " +
                        (kewarganegaraan !== "WNA"
                          ? "border-yellow-500 bg-yellow-500 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:border-yellow-400")
                      }
                    >
                      🇮🇩 WNI
                    </button>
                    <button
                      type="button"
                      onClick={() => setValue("kewarganegaraan", "WNA")}
                      className={
                        "flex items-center justify-center rounded-xl border-2 py-3 px-4 text-sm font-medium " +
                        "transition-all duration-200 cursor-pointer " +
                        (kewarganegaraan === "WNA"
                          ? "border-yellow-500 bg-yellow-500 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:border-yellow-400")
                      }
                    >
                      🌍 WNA
                    </button>
                  </div>
                  <AnimatedField show={kewarganegaraan === "WNA"}>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="kitas">
                          No. KITAS <span className="text-destructive">*</span>
                        </Label>
                        <Input id="kitas" placeholder="Nomor KITAS" {...register("kitas")} />
                        {errors.kitas && (
                          <p className="text-xs text-destructive mt-1">{errors.kitas.message}</p>
                        )}
                      </div>
                      <div>
                        <Label htmlFor="asalNegara">
                          Asal Negara <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="asalNegara"
                          placeholder="Contoh: Malaysia"
                          {...register("asalNegara")}
                        />
                        {errors.asalNegara && (
                          <p className="text-xs text-destructive mt-1">{errors.asalNegara.message}</p>
                        )}
                      </div>
                    </div>
                  </AnimatedField>
                </div>
              </div>
            )}

            {/* STEP 4: KELAS TUJUAN */}
            {currentStep === 4 && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Pilih Kelas Tujuan
                  </h3>
                  <p className="text-xs text-slate-500 mb-3">
                    Siswa akan langsung dimasukkan ke kelas yang dipilih.
                  </p>
                  <Label>
                    Kelas <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={selectedKelasId}
                    onValueChange={(value) => setValue("kelasId", value)}
                    disabled={kelasCocokGender.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          kelasCocokGender.length === 0
                            ? "Tidak ada kelas yang sesuai jenis kelamin"
                            : "Pilih kelas"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {kelasCocokGender.map((k) => (
                        <SelectItem key={k.id} value={k.id}>
                          {formatLabelKelas(k.jenjangNama, k.nama)}
                          {k.jenisKelamin === "LAKI_LAKI" ? " (Ikhwan)" : k.jenisKelamin === "PEREMPUAN" ? " (Akhwat)" : ""} ({k.jumlahSiswa}/{k.kapasitas} siswa)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {kelasCocokGender.length === 0 && availableKelas.length > 0 && (
                    <p className="text-xs text-amber-600 mt-1">
                      Belum ada kelas yang sesuai dengan jenis kelamin siswa ({jenisKelaminValue === "LAKI_LAKI" ? "Ikhwan" : "Akhwat"}).
                    </p>
                  )}
                  {kelasCocokGender.length === 0 && availableKelas.length === 0 && (
                    <p className="text-xs text-slate-400 mt-1">
                      Tidak ada kelas aktif untuk dipilih saat ini.
                    </p>
                  )}
                  {errors.kelasId && (
                    <p className="text-xs text-destructive mt-1">{errors.kelasId.message}</p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 5: PASSWORD */}
            {currentStep === 5 && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">
                    Pengaturan Password
                  </h3>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-800">
                        Password hanya ditampilkan <strong>sekali</strong> setelah akun dibuat.
                        Catat dan sampaikan ke siswa/orang tua secara langsung.
                        Tidak ada email yang dikirim.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="passwordManual">
                        Password Siswa (opsional)
                      </Label>
                      <Input
                        id="passwordManual"
                        type="text"
                        placeholder="Kosongkan untuk generate random"
                        {...register("passwordManual")}
                      />
                      <p className="text-xs text-slate-500 mt-1">
                        Jika dikosongkan, sistem akan generate password random yang kuat.
                        Jika diisi, minimal 8 karakter.
                      </p>
                      {errors.passwordManual && (
                        <p className="text-xs text-destructive mt-1">{errors.passwordManual.message}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* NAVIGATION BUTTONS */}
            <div className="flex justify-between gap-4 pt-4 border-t border-slate-200">
              <div>
                {currentStep > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={goToPrevStep}
                    className="rounded-xl"
                  >
                    <ChevronLeft className="mr-2 h-4 w-4" />
                    Sebelumnya
                  </Button>
                )}
              </div>
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddOpen(false)}
                  className="rounded-xl"
                >
                  Batal
                </Button>
                {currentStep < STEPS.length ? (
                  <Button
                    type="button"
                    onClick={goToNextStep}
                    className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl"
                  >
                    Selanjutnya
                    <ChevronRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Memproses...
                      </>
                    ) : (
                      <>
                        <UserCheck className="mr-2 h-4 w-4" />
                        Buat Akun Siswa
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ============================================ */}
      {/* MODAL: TAMPILKAN PASSWORD (COPY & CATAT)     */}
      {/* ============================================ */}
      <Dialog open={!!passwordDisplay} onOpenChange={() => setPasswordDisplay(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Key className="h-5 w-5 text-yellow-500" />
              Password Berhasil Dibuat!
            </DialogTitle>
          </DialogHeader>

          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
              <div className="text-xs text-red-800">
                <p className="font-bold mb-1">⚠️ PENTING — CATAT SEKARANG!</p>
                <p>Password ini <strong>TIDAK AKAN DITAMPILKAN LAGI</strong> setelah dialog ini ditutup. Catat dan sampaikan ke siswa/orang tua secara manual.</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {passwordDisplay?.passwordSiswa && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                  Password Siswa — {passwordDisplay.namaSiswa}
                </div>
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                  <code className="flex-1 text-sm font-mono font-bold text-slate-800 break-all">
                    {passwordDisplay.passwordSiswa}
                  </code>
                  <CopyButton text={passwordDisplay.passwordSiswa} />
                </div>
              </div>
            )}

            {passwordDisplay?.passwordOrangTua && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                  Password Orang Tua — {passwordDisplay.namaOrangTua}
                </div>
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                  <code className="flex-1 text-sm font-mono font-bold text-slate-800 break-all">
                    {passwordDisplay.passwordOrangTua}
                  </code>
                  <CopyButton text={passwordDisplay.passwordOrangTua} />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              onClick={() => setPasswordDisplay(null)}
              className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl w-full"
            >
              <Check className="mr-2 h-4 w-4" />
              Saya sudah mencatat, Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================ */}
      {/* MODAL: UBAH AKUN (username, email, password) */}
      {/* ============================================ */}
      <Dialog open={editAkun.open} onOpenChange={(open) => setEditAkun((prev) => ({ ...prev, open }))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Key className="h-5 w-5 text-yellow-500" />
              Ubah Akun: {editAkun.nama}
            </DialogTitle>
            <p className="text-xs text-slate-500">
              Ubah username, email, atau password siswa. Semua tersimpan permanen di database.
            </p>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 block mb-1.5">
                Username (Nama Pengguna)
              </label>
              <Input
                placeholder="contoh: ahmad.fauzi"
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="h-11 rounded-xl text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Hanya huruf kecil, angka, titik, strip, dan underscore. Dipakai untuk login.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 block mb-1.5">
                Email (Alamat Login)
              </label>
              <Input
                type="email"
                placeholder="nama@sekolah.internal"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="h-11 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 block mb-1.5">
                Password Baru (opsional — kosongkan jika tidak diganti)
              </label>
              <Input
                type="text"
                placeholder="Minimal 6 karakter"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                className="h-11 rounded-xl text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Jika diisi, siswa akan diminta mengganti password saat login berikutnya.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setEditAkun((prev) => ({ ...prev, open: false }))}
              disabled={editingAkun}
              className="rounded-xl min-h-[40px]"
            >
              Batal
            </Button>
            <Button
              onClick={handleUpdateAkun}
              disabled={editingAkun}
              className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
            >
              {editingAkun ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Perubahan"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================ */}
      {/* MODAL: KONFIRMASI RESET PASSWORD              */}
      {/* ============================================ */}
      <ConfirmDialog
        open={resetConfirm.open}
        onOpenChange={(open) => setResetConfirm((prev) => ({ ...prev, open }))}
        title={`Reset Password ${resetConfirm.type === "SISWA" ? "Siswa" : "Orang Tua"}?`}
        description={`Apakah Anda yakin ingin mereset password ${resetConfirm.type === "SISWA" ? "siswa" : "orang tua"} "${resetConfirm.nama}"? Password baru akan ditampilkan sekali setelah direset.`}
        confirmText={resetLoading ? "Memproses..." : "Reset Password"}
        variant="destructive"
        onConfirm={handleResetPassword}
      />

      {/* ============================================ */}
      {/* MODAL: KONFIRMASI HAPUS SISWA PERMANEN        */}
      {/* ============================================ */}
      <ConfirmDialog
        open={hapusConfirm.open}
        onOpenChange={(open) => setHapusConfirm((prev) => ({ ...prev, open }))}
        title="Hapus Siswa Secara Permanen?"
        description={`Siswa "${hapusConfirm.nama}" beserta akun loginnya akan dihapus permanen. Jika orang tua tidak terhubung ke siswa lain, akun orang tua juga akan ikut terhapus. Tindakan ini TIDAK BISA dibatalkan.`}
        confirmText={hapusLoading ? "Memproses..." : "Hapus Permanen"}
        variant="destructive"
        onConfirm={handleHapusSiswa}
      />

      {/* ============================================ */}
      {/* MODAL: TAUTKAN ORANG TUA KE SISWA            */}
      {/* ============================================ */}
      <Dialog
        open={tautan.open}
        onOpenChange={(open) => {
          if (!open) setTautan({ open: false, siswaUserId: "", nama: "" })
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-yellow-500" />
              Tautkan Orang Tua — {tautan.nama}
            </DialogTitle>
            <p className="text-xs text-slate-500">
              Pilih akun orang tua yang akan dihubungkan ke siswa ini. Hanya relasi
              BARU yang ditambahkan — data yang sudah ada tidak diubah.
            </p>
          </DialogHeader>

          {tambahOrtuMode ? (
            /* ===== Form: buat akun orang tua baru ===== */
            <div className="space-y-4 py-1">
              <p className="text-xs text-slate-500">
                Akun baru akan langsung ditautkan ke siswa{" "}
                <strong className="text-slate-700">{tautan.nama}</strong>. Password
                ditampilkan <strong>sekali</strong> setelah akun dibuat.
              </p>

              {ortuBaruError && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
                  {ortuBaruError}
                </div>
              )}

              <div>
                <Label htmlFor="ortuBaruNama">
                  Nama Orang Tua <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ortuBaruNama"
                  placeholder="Nama lengkap orang tua/wali"
                  value={ortuBaru.nama}
                  onChange={(e) => setOrtuBaru((p) => ({ ...p, nama: e.target.value }))}
                  className="h-10 rounded-xl text-sm"
                />
                {ortuBaru.nama.trim() !== "" && ortuBaru.nama.trim().length < 3 && (
                  <p className="text-xs text-destructive mt-1">Nama minimal 3 karakter</p>
                )}
              </div>

              <div>
                <Label htmlFor="ortuBaruEmail">
                  Email (untuk login) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ortuBaruEmail"
                  type="email"
                  placeholder="nama@email.com"
                  value={ortuBaru.email}
                  onChange={(e) => setOrtuBaru((p) => ({ ...p, email: e.target.value }))}
                  className="h-10 rounded-xl text-sm"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Jika email sudah punya akun, sistem memakai akun itu (tanpa password
                  baru) dan langsung menautkannya.
                </p>
              </div>

              <div>
                <Label htmlFor="ortuBaruHp">No. HP (opsional)</Label>
                <Input
                  id="ortuBaruHp"
                  type="tel"
                  inputMode="numeric"
                  placeholder="08xxxxxxxxxx"
                  value={ortuBaru.noHp}
                  onChange={(e) =>
                    setOrtuBaru((p) => ({
                      ...p,
                      noHp: e.target.value.replace(/\D/g, "").slice(0, 15),
                    }))
                  }
                  className="h-10 rounded-xl text-sm"
                />
              </div>
            </div>
          ) : (
          /* ===== Pilih akun orang tua yang sudah ada ===== */
          <div className="space-y-3 py-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTambahOrtuMode(true)
                setOrtuBaruError(null)
              }}
              className="w-full rounded-xl border-dashed text-sm font-semibold text-slate-600 hover:text-yellow-600 hover:border-yellow-400"
            >
              <UserPlus className="h-4 w-4 mr-1.5" />
              Belum punya akun? Buat Akun Orang Tua Baru
            </Button>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Cari nama atau email orang tua..."
                value={ortuSearch}
                onChange={(e) => setOrtuSearch(e.target.value)}
                className="pl-9 h-10 rounded-xl text-sm"
              />
            </div>

            <div className="max-h-[320px] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {ortuLoading ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="h-5 w-5 animate-spin text-yellow-500" />
                  <span className="ml-2 text-sm text-slate-500">
                    Memuat daftar orang tua...
                  </span>
                </div>
              ) : ortuTerfilter.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Tidak ada akun orang tua yang cocok.
                </div>
              ) : (
                ortuTerfilter.map((o) => (
                  <button
                    key={o.userId}
                    type="button"
                    onClick={() => setOrtuTerpilih(o.userId)}
                    className={
                      "w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors " +
                      "border-l-4 " +
                      (ortuTerpilih === o.userId
                        ? "bg-yellow-50 border-yellow-500"
                        : "border-transparent hover:bg-slate-50")
                    }
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">
                        {o.nama}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{o.email}</div>
                      {o.noHp && (
                        <div className="text-xs text-slate-400">{o.noHp}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 whitespace-nowrap">
                        {o.jumlahAnak} anak
                      </span>
                      {ortuTerpilih === o.userId && (
                        <Check className="h-4 w-4 text-yellow-500" />
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            {tambahOrtuMode ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => setTambahOrtuMode(false)}
                  disabled={ortuBaruLoading}
                  className="rounded-xl min-h-[40px]"
                >
                  Kembali
                </Button>
                <Button
                  onClick={handleBuatOrtuBaru}
                  disabled={!ortuBaruValid || ortuBaruLoading}
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
                >
                  {ortuBaruLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Membuat...
                    </>
                  ) : (
                    "Buat & Tautkan"
                  )}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => setTautan({ open: false, siswaUserId: "", nama: "" })}
                  disabled={tautanLoading}
                  className="rounded-xl min-h-[40px]"
                >
                  Batal
                </Button>
                <Button
                  onClick={handleTautkan}
                  disabled={!ortuTerpilih || tautanLoading || ortuLoading}
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
                >
                  {tautanLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Menautkan...
                    </>
                  ) : (
                    "Tautkan Orang Tua"
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================ */}
      {/* MODAL: LENGKAPI / EDIT DATA SISWA            */}
      {/* ============================================ */}
      <Dialog
        open={editData.open}
        onOpenChange={(open) => {
          if (!open) setEditData((prev) => ({ ...prev, open: false }))
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
              <School className="h-5 w-5 text-yellow-500" />
              Lengkapi Data — {editData.nama}
            </DialogTitle>
            <p className="text-xs text-slate-500">
              Isi data yang belum lengkap (jenis kelamin, kelas, NISN/NIS). Kolom
              yang dikosongkan akan disimpan kosong.
            </p>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {editDataError && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
                {editDataError}
              </div>
            )}

            <div>
              <Label>
                Jenis Kelamin <span className="text-destructive">*</span>
              </Label>
              <Select
                value={editData.jenisKelamin || undefined}
                onValueChange={(v) =>
                  setEditData((prev) => ({ ...prev, jenisKelamin: v }))
                }
              >
                <SelectTrigger className="h-10 rounded-xl text-sm">
                  <SelectValue placeholder="Pilih jenis kelamin" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LAKI_LAKI">Ikhwan (Laki-laki)</SelectItem>
                  <SelectItem value="PEREMPUAN">Akhwat (Perempuan)</SelectItem>
                </SelectContent>
              </Select>
              {!editData.jenisKelamin && (
                <p className="text-xs text-amber-600 mt-1">
                  Wajib diisi — data ini belum diketahui.
                </p>
              )}
            </div>

            <div>
              <Label>Kelas</Label>
              <Select
                value={editData.kelasId || "NONE"}
                onValueChange={(v) =>
                  setEditData((prev) => ({ ...prev, kelasId: v === "NONE" ? "" : v }))
                }
              >
                <SelectTrigger className="h-10 rounded-xl text-sm">
                  <SelectValue placeholder="Pilih kelas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Belum ada kelas</SelectItem>
                  {kelasUntukEdit.map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      {formatLabelKelas(k.jenjangNama, k.nama)}
                      {k.jenisKelamin === "LAKI_LAKI"
                        ? " (Ikhwan)"
                        : k.jenisKelamin === "PEREMPUAN"
                          ? " (Akhwat)"
                          : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {editData.jenisKelamin &&
                kelasUntukEdit.length === 0 &&
                availableKelas.length > 0 && (
                  <p className="text-xs text-amber-600 mt-1">
                    Belum ada kelas yang sesuai jenis kelamin ini.
                  </p>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="editDataNisn">NISN (10 digit)</Label>
                <Input
                  id="editDataNisn"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10 digit angka"
                  value={editData.nisn}
                  onChange={(e) =>
                    setEditData((prev) => ({
                      ...prev,
                      nisn: e.target.value.replace(/\D/g, "").slice(0, 10),
                    }))
                  }
                  className="h-10 rounded-xl text-sm"
                />
                {editData.nisn !== "" && editData.nisn.length !== 10 && (
                  <p className="text-xs text-amber-600 mt-1">
                    NISN umumnya 10 digit ({editData.nisn.length}/10).
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="editDataNis">NIS</Label>
                <Input
                  id="editDataNis"
                  placeholder="Nomor induk siswa lokal"
                  value={editData.nis}
                  onChange={(e) => setEditData((prev) => ({ ...prev, nis: e.target.value }))}
                  className="h-10 rounded-xl text-sm"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setEditData((prev) => ({ ...prev, open: false }))}
              disabled={editDataLoading}
              className="rounded-xl min-h-[40px]"
            >
              Batal
            </Button>
            <Button
              onClick={handleSimpanEditData}
              disabled={!editData.jenisKelamin || editDataLoading}
              className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold rounded-xl min-h-[40px]"
            >
              {editDataLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Data"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================ */}
      {/* MODAL: BERKAS SISWA (unggah/pratinjau/cetak) */}
      {/* ============================================ */}
      <BerkasSiswaModal
        open={berkasModal.open}
        siswaId={berkasModal.siswaId}
        nama={berkasModal.nama}
        onClose={() => setBerkasModal((prev) => ({ ...prev, open: false }))}
        onChanged={refreshSiswaList}
      />
    </div>
  )
}
