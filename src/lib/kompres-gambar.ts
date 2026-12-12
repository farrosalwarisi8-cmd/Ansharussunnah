// src/lib/kompres-gambar.ts
//
// Kompresi gambar di browser SEBELUM diunggah ke Supabase Storage.
//
// Alasannya bukan sekadar hemat kuota: unggahan beberapa megabita lewat sinyal
// seluler yang naik-turun sering diputus di tengah jalan, dan browser
// melaporkannya sebagai `net::ERR_HTTP2_PROTOCOL_ERROR` / `StorageUnknownError:
// Failed to fetch`. Berkas yang jauh lebih kecil selesai dalam waktu jauh lebih
// singkat, sehingga peluang terputus mengecil drastis. Ini pelengkap dari
// percobaan ulang otomatis di `uploadFileToStorage`, bukan penggantinya.
//
// Yang dikompres hanya gambar (JPEG/PNG/WEBP) yang ukurannya melewati ambang;
// PDF (akta/KK hasil scan) dan berkas kecil dikembalikan apa adanya karena
// mengubahnya berisiko menurunkan keterbacaan dokumen resmi.

const AMBANG_KOMPRESI_BYTES = 600 * 1024

// Sisi terpanjang setelah kompresi. 1800 px masih cukup untuk membaca teks
// scan KK/akta (sekitar 150 DPI pada kertas A4) dan tetap tajam di layar HP,
// sementara ukuran berkas turun jauh dibanding foto kamera 4000 px.
const SISI_MAKS_PX = 1800

// Kualitas JPEG: 0.85 menyisakan teks dokumen tetap terbaca, tetapi ukuran
// umumnya hanya seperlima sampai sepersepuluh foto aslinya.
const KUALITAS_JPEG = 0.85

type JenisGambar = "image/jpeg" | "image/png" | "image/webp"

/**
 * Deteksi jenis gambar dari magic bytes, bukan dari `file.type`.
 * Berkas dari aplikasi Files/Drive di Android sering datang tanpa MIME, sedangkan
 * kompresi hanya boleh menyentuh gambar yang isinya benar-benar gambar.
 */
async function deteksiJenisGambar(blob: Blob): Promise<JenisGambar | null> {
  try {
    const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer())

    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "image/jpeg"
    }
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return "image/png"
    }
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return "image/webp"
    }
    return null
  } catch {
    return null
  }
}

type GambarSiapGambar = {
  sumber: CanvasImageSource
  lebar: number
  tinggi: number
  lepas: () => void
}

/**
 * Baca berkas menjadi sumber gambar untuk canvas.
 * `createImageBitmap` lebih cepat dan menghormati orientasi EXIF; elemen <img>
 * dipakai sebagai cadangan untuk browser yang belum mendukungnya.
 */
async function muatGambar(blob: Blob): Promise<GambarSiapGambar> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" })
      return {
        sumber: bitmap,
        lebar: bitmap.width,
        tinggi: bitmap.height,
        lepas: () => bitmap.close(),
      }
    } catch {
      // Lanjut ke jalur <img> di bawah.
    }
  }

  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Gambar tidak dapat dibaca"))
      el.src = url
    })

    return {
      sumber: img,
      lebar: img.naturalWidth,
      tinggi: img.naturalHeight,
      lepas: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

function kanvasKeJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", KUALITAS_JPEG)
  })
}

/**
 * Kembalikan berkas gambar yang lebih kecil, atau berkas asli bila kompresi
 * tidak memungkinkan/justru membesarkan ukuran.
 *
 * Fungsi ini sengaja tidak pernah melempar error: kegagalan kompresi (memori
 * penuh, format aneh, canvas tidak tersedia) tidak boleh menggagalkan
 * pendaftaran — berkas asli tetap dikirim seperti sebelumnya.
 */
export async function kompresGambarJikaPerlu(file: File): Promise<File> {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return file
  }
  if (file.size <= AMBANG_KOMPRESI_BYTES) return file

  const jenis = await deteksiJenisGambar(file)
  if (!jenis) return file

  let gambar: GambarSiapGambar
  try {
    gambar = await muatGambar(file)
  } catch {
    return file
  }

  try {
    const skala = Math.min(1, SISI_MAKS_PX / Math.max(gambar.lebar, gambar.tinggi))
    const lebar = Math.max(1, Math.round(gambar.lebar * skala))
    const tinggi = Math.max(1, Math.round(gambar.tinggi * skala))

    const canvas = document.createElement("canvas")
    canvas.width = lebar
    canvas.height = tinggi

    const ctx = canvas.getContext("2d")
    if (!ctx) return file

    // Latar putih: PNG transparan akan menjadi hitam bila langsung diubah ke
    // JPEG, dan dokumen dengan area transparan jadi sulit dibaca.
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, lebar, tinggi)
    ctx.drawImage(gambar.sumber, 0, 0, lebar, tinggi)

    const blob = await kanvasKeJpeg(canvas)
    if (!blob || blob.size >= file.size) return file

    // Nama tanpa ekstensi + ".jpg": isi hasilnya memang JPEG. Nama ini hanya
    // dipakai untuk pesan/atribut File; object key di storage tetap nanoid.
    const namaDasar = file.name.replace(/\.[^.]+$/, "") || "dokumen"
    return new File([blob], `${namaDasar}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    })
  } catch {
    return file
  } finally {
    gambar.lepas()
  }
}
