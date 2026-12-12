// src/lib/storage.ts

import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import { kompresGambarJikaPerlu } from "@/lib/kompres-gambar"
import { nanoid } from "nanoid"

const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB

// Jeda sebelum percobaan ulang upload. Jaringan yang baru terputus (sinyal HP
// naik-turun, pindah dari Wi-Fi ke seluler) biasanya butuh waktu sejenak untuk
// pulih; langsung mengirim ulang request besar justru sering gagal lagi karena
// masih memakai jalur yang sama. 800 ms cukup singkat agar pengguna tidak
// menunggu lama, tetapi memberi waktu koneksi menyusun ulang.
const JEDA_SEBELUM_RETRY_MS = 800

/**
 * Terjemahkan error Supabase Storage menjadi pesan yang bisa ditindaklanjuti
 * pendaftar. Pesan generik "Gagal mengunggah file ke server" menyembunyikan dua
 * penyebab yang paling sering terjadi dan solusinya berbeda jauh:
 *
 *  - Berkas ditolak karena ukuran (bucket `file_size_limit` 5 MB) → pengguna
 *    harus mengecilkan/mengompres berkas, bukan mengulang upload yang sama.
 *  - Jaringan putus/timeout di tengah upload (sinyal lemah di HP) → pengguna
 *    hanya perlu mencoba lagi saat koneksi stabil.
 *
 * Bentuk error mengikuti storage-js: error API adalah `StorageApiError` dengan
 * `status`/`statusCode`/`code`, sedangkan kegagalan jaringan adalah
 * `StorageUnknownError` TANPA `status` dan membungkus error asli di
 * `originalError`.
 */
/**
 * Kegagalan jaringan pada upload: storage-js tidak menerima respons sama sekali,
 * sehingga error yang terbentuk adalah `StorageUnknownError`/`AbortError` TANPA
 * `status` HTTP. Error API biasa (mis. 400/403) selalu punya `status`, jadi bisa
 * dipakai untuk membedakan "server menolak" dari "tidak sampai ke server".
 *
 * Dipakai dua tempat: `pesanGagalUpload` (memilih kalimat untuk pengguna) dan
 * percobaan ulang otomatis di `uploadFileToStorage`.
 */
export function adalahGagalJaringan(error: unknown): boolean {
  const e = (error ?? {}) as {
    name?: string
    message?: string
    status?: number
    originalError?: unknown
  }
  if (e.status !== undefined) return false

  const asli = e.originalError as { message?: string; name?: string } | undefined
  const teks = `${e.message ?? ""} ${asli?.message ?? ""}`.toLowerCase()

  return (
    e.name === "StorageUnknownError" ||
    e.name === "AbortError" ||
    asli?.name === "AbortError" ||
    /failed to fetch|network ?error|network request failed|load failed|fetch failed|aborted|timeout|timed out/.test(
      teks
    )
  )
}

/**
 * Objek dengan key yang sama sudah ada (HTTP 409 / `KeyAlreadyExists`). Pada
 * alur retry, ini justru bukti bahwa percobaan pertama berhasil menulis berkas
 * dan hanya responsnya yang hilang di jaringan.
 */
function adalahBerkasSudahAda(error: unknown): boolean {
  const e = (error ?? {}) as { statusCode?: string; code?: string; message?: string }
  return (
    e.code === "KeyAlreadyExists" ||
    e.statusCode === "409" ||
    /resource already exists|already exists/i.test(e.message ?? "")
  )
}

export function pesanGagalUpload(error: unknown, namaFile: string): string {
  const e = (error ?? {}) as {
    name?: string
    message?: string
    status?: number
    statusCode?: string
    code?: string
    originalError?: unknown
  }
  const teks = `${e.message ?? ""} ${(e.originalError as { message?: string } | undefined)?.message ?? ""}`.toLowerCase()
  const nama = namaFile || "berkas"

  // Batas ukuran bucket / payload: 413 atau pesan khas storage.
  if (
    e.status === 413 ||
    e.statusCode === "413" ||
    /exceeded the maximum allowed size|payload too large|entity too large|file size.*(limit|large)/.test(
      teks
    )
  ) {
    return `Berkas "${nama}" melebihi batas ukuran ${MAX_FILE_SIZE / (1024 * 1024)} MB yang diizinkan server. Perkecil atau kompres berkas itu, lalu unggah ulang.`
  }

  if (adalahGagalJaringan(error)) {
    return `Koneksi ke server terputus saat mengunggah "${nama}". Periksa jaringan internet Anda, lalu unggah ulang berkas ini.`
  }

  return `Gagal mengunggah "${nama}" ke server${e.status ? ` (kode ${e.status})` : ""}. Silakan coba lagi; bila tetap gagal, hubungi admin sekolah.`
}
/**
 * Deteksi apakah sebuah nilai adalah URL eksternal (http/https) dan bukan
 * path relatif di dalam bucket Supabase Storage.
 *
 * Dipakai agar signed URL hanya dibuat untuk path internal.
 * Nilai URL eksternal (mis. Google Drive) harus dilempar ke klien apa adanya —
 * membuat signed URL untuk string "https://..." menghasilkan link rusak.
 */
export function isExternalUrl(value: string | null | undefined): boolean {
  if (!value) return false
  return /^https?:\/\//i.test(value)
}

// Magic bytes signatures untuk format valid


/**
 * Validasi magic bytes (file signature) langsung dari Buffer
 */
async function validateMagicBytes(
  file: File
): Promise<{ valid: boolean; detectedType?: string; error?: string }> {
  try {
    const buffer = await file.slice(0, 12).arrayBuffer()
    const bytes = new Uint8Array(buffer)

    if (bytes.length < 3) {
      return { valid: false, error: "Berkas terlalu kecil" }
    }

    // JPEG check: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { valid: true, detectedType: "image/jpeg" }
    }

    // PNG check: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return { valid: true, detectedType: "image/png" }
    }

    // WEBP check: RIFF....WEBP
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes.length >= 12 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return { valid: true, detectedType: "image/webp" }
    }

    // PDF check: %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return { valid: true, detectedType: "application/pdf" }
    }

    return {
      valid: false,
      error: "Format berkas tidak valid atau tidak didukung (Gunakan format JPG, PNG, WEBP, atau PDF)",
    }
  } catch {
    return { valid: false, error: "Gagal memproses validasi struktur berkas" }
  }
}

export async function validateFile(
  file: File
): Promise<{ valid: boolean; error?: string; detectedType?: string }> {
  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: `Ukuran file "${file.name}" melebihi batas maksimal 5 MB`,
    }
  }

  if (file.size === 0) {
    return { valid: false, error: `File "${file.name}" tidak memiliki data (kosong)` }
  }

  const magicCheck = await validateMagicBytes(file)
  if (!magicCheck.valid) {
    return { valid: false, error: magicCheck.error }
  }

  return { valid: true, detectedType: magicCheck.detectedType }
}

// Ekstensi kanonik per tipe yang terdeteksi dari magic bytes. Sumber kebenaran
// TUNGGAL untuk semua titik upload (server action & service): nama file klien
// tidak pernah dipakai untuk membentuk object key — namanya bisa memuat "/"
// (mis. "x.png/../../evil") yang merupakan path traversal, atau ekstensi yang
// tidak cocok dengan isi berkas sebenarnya.
export const EXTENSION_BY_DETECTED_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
}

/**
 * Ekstensi kanonik untuk sebuah File: diturunkan dari magic bytes (isi berkas),
 * bukan dari `file.name` klien. Memanggil `validateFile` bila validasi belum
 * dijalankan. Dipakai semua server action upload sebelum menyusun object path.
 */
export async function kanonikEkstensiDariFile(
  file: File,
  validasi?: Awaited<ReturnType<typeof validateFile>>
): Promise<string | null> {
  const validation = validasi ?? (await validateFile(file))
  if (!validation.valid || !validation.detectedType) return null
  return EXTENSION_BY_DETECTED_TYPE[validation.detectedType] ?? null
}

export type TahapUnggah = "kompres" | "unggah"

export async function uploadFileToStorage(
  bucket: string,
  folder: string,
  file: File,
  /**
   * Panggilan balik tahap untuk indikator progres di form. Kompresi gambar
   * bisa memakan satu-dua detik pada foto kamera besar tanpa menghasilkan
   * event apa pun; tanpa notifikasi ini tombol hanya terlihat "Memproses..."
   * dan pengguna mengira aplikasi berhenti merespons.
   */
  onTahap?: (tahap: TahapUnggah) => void
): Promise<{ path: string; error?: string }> {
  // Perkecil foto kamera sebelum apa pun dikirim. Foto 3-5 MB dari HP adalah
  // pemicu utama unggahan yang terputus di tengah (ERR_HTTP2_PROTOCOL_ERROR /
  // Failed to fetch), dan versi terkompresi biasanya hanya beberapa ratus KB.
  // PDF dan berkas kecil dikembalikan apa adanya oleh fungsi ini.
  onTahap?.("kompres")
  const berkasSiap = await kompresGambarJikaPerlu(file)
  onTahap?.("unggah")

  const validation = await validateFile(berkasSiap)
  if (!validation.valid) {
    return { path: "", error: validation.error }
  }

  // KEAMANAN (M5): ekstensi diambil dari magic bytes, bukan dari file.name —
  // nama file klien bisa memuat "/" (mis. "x.png/../../evil") yang merupakan
  // path traversal pada object key Supabase Storage.
  const fileExt = validation.detectedType
    ? EXTENSION_BY_DETECTED_TYPE[validation.detectedType]
    : undefined
  if (!fileExt || !validation.detectedType) {
    return { path: "", error: "Format berkas tidak didukung" }
  }
  const contentType = validation.detectedType

  // Pertahankan nama file yang sudah dikontrol sistem.
  const fileName = `${nanoid(12)}.${fileExt}`

  // Folder harus aman (tidak ada traversal): format alfanumerik, "-", "_", "/".
  const folderAman = folder.trim().replace(/[^a-zA-Z0-9_/-]/g, "").replace(/\/{2,}/g, "/").replace(/(^\/+|\/+$)/g, "")
  if (!folderAman || folderAman.includes("..")) {
    return { path: "", error: "Lokasi upload tidak valid" }
  }
  const filePath = `${folderAman}/${fileName}`

  // MIME WAJIB ditanam pada blob yang diunggah: storage-js memasukkan berkas
  // ke FormData, dan multipart mengambil Content-Type dari `blob.type` — bukan
  // dari opsi `contentType` (opsi itu hanya dipakai untuk body non-Blob).
  // Berkas yang dipilih lewat aplikasi Files/Drive/Download di Android sering
  // datang dengan `type` kosong, sehingga terkirim sebagai
  // `application/octet-stream` dan ditolak `allowed_mime_types` bucket
  // ("mime type application/octet-stream is not supported") — padahal isinya
  // JPG/PNG yang sah menurut magic bytes. `slice` hanya membuat view, bukan
  // salinan isi berkas, dan tipenya diambil dari hasil deteksi isi berkas
  // sehingga selalu cocok dengan ekstensi object key di atas.
  const berkasTerunggah =
    berkasSiap.type === contentType
      ? berkasSiap
      : berkasSiap.slice(0, berkasSiap.size, contentType)

  const supabase = createSupabaseBrowserClient()
  const unggah = () =>
    supabase.storage.from(bucket).upload(filePath, berkasTerunggah, {
      cacheControl: "3600",
      // upsert TIDAK dipakai: policy bucket hanya mengizinkan INSERT, sehingga
      // upsert ditolak RLS (403) walau berkas belum ada.
      upsert: false,
    })

  let { data, error } = await unggah()
  let pathHasil = data?.path ?? ""

  // Sinyal HP yang lemah sering memutus satu request tanpa server menolak apa pun.
  // Percobaan ulang SEKALI untuk kegagalan jaringan saja (bukan 4xx/5xx, yang
  // hasilnya tidak akan berubah) memperbaiki mayoritas kasus tanpa memaksa
  // pengguna memilih ulang berkas. Object key sudah unik per pemanggilan
  // (nanoid), jadi tidak ada berkas unggahan lain yang tertimpa.
  if (error && adalahGagalJaringan(error)) {
    console.warn("Upload terputus karena jaringan, mencoba ulang sekali:", error)
    // Beri jeda singkat dulu: retry instan pada jaringan yang sedang pulih
    // berisiko menabrak jalur yang belum siap dan gagal dengan cara yang sama.
    await new Promise((resolve) => setTimeout(resolve, JEDA_SEBELUM_RETRY_MS))
    ;({ data, error } = await unggah())
    pathHasil = data?.path ?? ""

    // Bila percobaan pertama ternyata SUDAH menulis objek dan hanya responsnya
    // yang hilang, retry gagal dengan "sudah ada". Karena path ini hanya dipakai
    // pemanggilan ini dan penulisan objek bersifat atomik, keberadaannya berarti
    // berkas sudah utuh — perlakukan sebagai berhasil, bukan error.
    if (error && adalahBerkasSudahAda(error)) {
      pathHasil = filePath
      error = null
    }
  }

  if (error) {
    console.error("Storage upload error:", error)
    return { path: "", error: pesanGagalUpload(error, file.name) }
  }

  return { path: pathHasil }
}

export async function uploadMultipleFiles(
  bucket: string,
  folder: string,
  files: File[]
): Promise<{ paths: string[]; errors: string[] }> {
  const paths: string[] = []
  const errors: string[] = []

  for (const file of files) {
    const result = await uploadFileToStorage(bucket, folder, file)
    if (result.error) {
      errors.push(result.error)
    } else {
      paths.push(result.path)
    }
  }

  return { paths, errors }
}

export async function getSignedUrl(
  bucket: string,
  path: string,
  expiresIn: number = 3600
): Promise<string | null> {
  // URL eksternal (Google Drive / cloud) bukan path bucket —
  // buat signed URL untuk nilai ini hanya menghasilkan link rusak.
  if (isExternalUrl(path)) return null

  const supabase = createSupabaseAdmin()
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn)

  if (error) return null
  return data.signedUrl
}

/**
 * Batch: generate signed URL untuk banyak file dalam SATU panggilan API.
 * Mengembalikan Map<path, signedUrl | null>.
 * Path yang tidak ditemukan atau gagal akan bernilai null.
 *
 * URL eksternal (http/https, mis. Google Drive) TIDAK diproses — dilewati
 * supaya tidak dibuatkan signed URL rusak. Akses via properti url asli.
 */
export async function getSignedUrls(
  bucket: string,
  paths: string[],
  expiresIn: number = 3600
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>()

  if (paths.length === 0) return result

  // defense-in-depth: lewati URL eksternal (tidak valid untuk signed URL)
  paths = paths.filter((p) => !isExternalUrl(p))
  if (paths.length === 0) return result

  const supabase = createSupabaseAdmin()
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(paths, expiresIn)

  if (error || !data) {
    for (const p of paths) result.set(p, null)
    return result
  }

  for (let i = 0; i < paths.length; i++) {
    result.set(paths[i], data[i]?.signedUrl ?? null)
  }

  return result
}