// src/lib/notifikasi-wali.ts
//
// Pengirim notifikasi ke orang tua/wali/guru di DUA kanal sekaligus:
//
//   - WhatsApp (Fonnte)  → dibaca paling cepat oleh wali.
//   - Email (Resend)     → arsip resmi + cadangan bila WA tidak sampai.
//
// PENTING — perilaku saat ini adalah PARALEL, bukan berjenjang:
//   Kedua kanal dicoba BERSAMAAN (Promise.all). Keberhasilan salah satu kanal
//   tidak membatalkan kanal lain, dan kegagalan salah satu kanal tidak membuat
//   pengiriman dianggap gagal selama kanal lainnya berhasil.
//
// Alasannya (best practice notifikasi transaksional):
//   1. Latensi tidak berlipat — WA dan email berjalan serentak, bukan
//      menunggu satu sama lain (penting karena Fonnte bisa timeout 30 detik).
//   2. Tidak ada single point of failure — gateway WA putus atau Resend down
//      tidak menghilangkan informasi penting (nomor pendaftaran, tagihan).
//   3. Status jujur per kanal — pemanggil tahu kanal mana yang berhasil dan
//      mana yang gagal, tanpa membocorkan token/API key.
//   4. Idempotency tetap per kanal (kunci WA dan email berbeda), jadi retry
//      event yang sama tidak menggandakan pesan di kanal mana pun.
//
// Kontrak keamanan:
//   - Helper ini TIDAK PERNAH melempar exception.
//   - `error` hanya diisi bila TIDAK ADA kanal yang berhasil; pesan error
//     mentahnya sudah disanitasi oleh provider masing-masing.
//   - Kegagalan sebagian tetap terlihat lewat `hasil`/`ringkasanKanalGagal`
//     agar admin bisa menindaklanjuti (mis. kirim manual).

export type KanalNotifikasi = "whatsapp" | "email"

export interface HasilKanalNotifikasi {
  /** true bila provider menerima pesan (bukan sekadar "dipanggil"). */
  berhasil: boolean
  /** Alasan gagal yang aman ditampilkan; null bila berhasil. */
  error: string | null
}

export interface HasilNotifikasi {
  /** true bila MINIMAL satu kanal berhasil. */
  terkirim: boolean
  /**
   * Kanal utama yang berhasil (prioritas WhatsApp, lalu email).
   * Dipertahankan untuk kompatibilitas pemanggil lama.
   */
  kanal: KanalNotifikasi | null
  /** Semua kanal yang berhasil, urut prioritas WhatsApp → email. */
  kanalTerkirim: KanalNotifikasi[]
  /** Status tiap kanal yang DICOBA (kanal tanpa kontak tidak muncul). */
  hasil: Partial<Record<KanalNotifikasi, HasilKanalNotifikasi>>
  /** Gabungan error HANYA bila tidak ada kanal yang berhasil. */
  error: string | null
}

type HasilKirimSederhana = { success: boolean; error?: string }

const URUTAN_KANAL: KanalNotifikasi[] = ["whatsapp", "email"]

export function labelKanalNotifikasi(kanal: KanalNotifikasi): string {
  return kanal === "whatsapp" ? "WhatsApp" : "email"
}

/** "WhatsApp", "email", atau "WhatsApp dan email". */
export function labelDaftarKanal(kanal: KanalNotifikasi[]): string {
  const unik = URUTAN_KANAL.filter((k) => kanal.includes(k))
  if (unik.length === 0) return "tidak ada kanal"
  if (unik.length === 1) return labelKanalNotifikasi(unik[0])
  return unik.map(labelKanalNotifikasi).join(" dan ")
}

/**
 * Ringkasan kanal yang GAGAL meski notifikasi keseluruhan berhasil.
 * Dipakai untuk peringatan parsial di UI admin; null bila semua kanal sukses.
 */
export function ringkasanKanalGagal(hasil: HasilNotifikasi): string | null {
  const gagal = URUTAN_KANAL.filter(
    (kanal) => hasil.hasil[kanal] !== undefined && !hasil.hasil[kanal]!.berhasil
  )
  if (gagal.length === 0) return null
  return gagal
    .map(
      (kanal) =>
        `${labelKanalNotifikasi(kanal)}: ${hasil.hasil[kanal]!.error ?? "gagal dikirim"}`
    )
    .join("; ")
}

/**
 * Kirim notifikasi ke SEMUA kanal yang tersedia secara paralel.
 *
 * Kanal dilewati bila kontaknya kosong atau fungsi pengirimnya tidak
 * disediakan. Tidak pernah melempar exception.
 */
export async function kirimNotifikasiWali(input: {
  /** Nomor HP/WA tujuan. Kosong/null → WhatsApp dilewati. */
  noHp?: string | null
  /** Email tujuan. Kosong/null → email dilewati. */
  email?: string | null
  kirimWhatsapp?: () => Promise<HasilKirimSederhana>
  kirimEmail?: () => Promise<HasilKirimSederhana>
}): Promise<HasilNotifikasi> {
  const tugas: Array<{
    kanal: KanalNotifikasi
    kirim: () => Promise<HasilKirimSederhana>
  }> = []

  if (input.noHp && input.kirimWhatsapp) {
    tugas.push({ kanal: "whatsapp", kirim: input.kirimWhatsapp })
  }
  if (input.email && input.kirimEmail) {
    tugas.push({ kanal: "email", kirim: input.kirimEmail })
  }

  if (tugas.length === 0) {
    const tidakAdaKontak = !input.noHp && !input.email
    return {
      terkirim: false,
      kanal: null,
      kanalTerkirim: [],
      hasil: {},
      error: tidakAdaKontak
        ? "Pendaftaran tidak memiliki nomor HP/WhatsApp maupun email."
        : "Tidak ada kanal notifikasi yang tersedia.",
    }
  }

  // PARALEL: kedua kanal berjalan serentak. Promise.all menjaga urutan hasil
  // sesuai `tugas` (WhatsApp lebih dulu) sehingga `kanal` tetap deterministik.
  const hasilPerTugas = await Promise.all(
    tugas.map(async ({ kanal, kirim }) => {
      try {
        const hasil = await kirim()
        return {
          kanal,
          hasil: {
            berhasil: hasil.success === true,
            error:
              hasil.success === true
                ? null
                : hasil.error || "gagal dikirim",
          } satisfies HasilKanalNotifikasi,
        }
      } catch (err) {
        return {
          kanal,
          hasil: {
            berhasil: false,
            error: err instanceof Error ? err.message : "gagal dikirim",
          } satisfies HasilKanalNotifikasi,
        }
      }
    })
  )

  const hasil: HasilNotifikasi["hasil"] = {}
  const kanalTerkirim: KanalNotifikasi[] = []
  const galat: string[] = []

  for (const item of hasilPerTugas) {
    hasil[item.kanal] = item.hasil
    if (item.hasil.berhasil) {
      kanalTerkirim.push(item.kanal)
    } else {
      galat.push(`${labelKanalNotifikasi(item.kanal)}: ${item.hasil.error}`)
    }
  }

  const terkirim = kanalTerkirim.length > 0

  return {
    terkirim,
    kanal: kanalTerkirim[0] ?? null,
    kanalTerkirim,
    hasil,
    error: terkirim ? null : galat.join("; "),
  }
}
