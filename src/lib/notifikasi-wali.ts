// src/lib/notifikasi-wali.ts
//
// Pengirim notifikasi ke orang tua/wali dengan urutan kanal:
//
//   1) WhatsApp (Fonnte)  ← UTAMA. Orang tua/wali jauh lebih cepat membaca WA
//      daripada email, terutama untuk info pembayaran & kredensial.
//   2) Email (Resend)     ← CADANGAN. Dipakai bila nomor HP tidak diisi, atau
//      pengiriman WA gagal (token belum di-set, nomor tidak valid, gateway
//      menolak, timeout).
//
// Pemanggil cukup menyiapkan dua "fungsi kirim" (WA & email); helper ini yang
// memutuskan kanal mana yang dipakai dan menggabungkan pesan error supaya UI
// admin bisa melaporkan kondisi sebenarnya tanpa membocorkan rahasia.

export type KanalNotifikasi = "whatsapp" | "email"

export interface HasilNotifikasi {
  terkirim: boolean
  kanal: KanalNotifikasi | null
  /** Pesan error gabungan (aman ditampilkan) bila tidak ada kanal yang berhasil. */
  error: string | null
}

type HasilKirimSederhana = { success: boolean; error?: string }

export async function kirimNotifikasiWali(input: {
  /** Nomor HP/WA tujuan. Kosong/null → WhatsApp dilewati. */
  noHp?: string | null
  /** Email tujuan. Kosong/null → email dilewati. */
  email?: string | null
  kirimWhatsapp?: () => Promise<HasilKirimSederhana>
  kirimEmail?: () => Promise<HasilKirimSederhana>
}): Promise<HasilNotifikasi> {
  const error: string[] = []

  if (input.noHp && input.kirimWhatsapp) {
    try {
      const hasil = await input.kirimWhatsapp()
      if (hasil.success) {
        return { terkirim: true, kanal: "whatsapp", error: null }
      }
      error.push(`WhatsApp: ${hasil.error || "gagal dikirim"}`)
    } catch (err) {
      error.push(
        `WhatsApp: ${err instanceof Error ? err.message : "gagal dikirim"}`
      )
    }
  }

  if (input.email && input.kirimEmail) {
    try {
      const hasil = await input.kirimEmail()
      if (hasil.success) {
        return { terkirim: true, kanal: "email", error: null }
      }
      error.push(`Email: ${hasil.error || "gagal dikirim"}`)
    } catch (err) {
      error.push(`Email: ${err instanceof Error ? err.message : "gagal dikirim"}`)
    }
  }

  if (!input.noHp && !input.email) {
    return {
      terkirim: false,
      kanal: null,
      error: "Pendaftaran tidak memiliki nomor HP/WhatsApp maupun email.",
    }
  }

  if (error.length === 0) {
    return {
      terkirim: false,
      kanal: null,
      error: "Tidak ada kanal notifikasi yang tersedia.",
    }
  }

  return { terkirim: false, kanal: null, error: error.join("; ") }
}
