/**
 * Apa yang masih boleh dilakukan pada tiap status pendaftaran.
 *
 * Ini cermin dari gate di `src/actions/bukti-transfer.ts` (`bolehBukti`) dan
 * `src/actions/upload-dokumen.ts` (`bolehBerkas`). Dua gerbang itu sengaja
 * TIDAK simetris, dan itu bukan ketidaktelitian:
 *
 *   MENUNGGU_PEMBAYARAN  bukti ya, berkas ya  — baru daftar, belum bayar
 *   MENUNGGU_VERIFIKASI  bukti no, berkas ya  — bayarannya sudah diterima
 *   DITOLAK              bukti ya, berkas no  — bisa bayar ulang untuk banding
 *   DITERIMA             keduanya no           — pindah ke dashboard wali
 *
 * Yang paling sering disalahpbaiki adalah MENUNGGU_VERIFIKASI: menunggu
 * verifikasi tidak mematikan semua aksi. Pembayarannya sudah masuk, jadi
 * tombol bukti pembayaran hilang — tapi berkas yang kurang masih boleh
 * dilengkapi. Menyingkirkan semua tombol di status ini akan membuat orang
 * tua mengira daftar file-nya sudah final.
 *
 * Kalau tabel ini diubah, gate di kedua action itu WAJIB diubah juga, kalau
 * tidak halaman cek pendaftaran akan menawarkan tombol yang pasti ditolak
 * server. Test di `kemampuan-status.test.ts` menjaga kedua sisinya tetap sama.
 */

export type KemampuanStatus = {
  bolehBukti: boolean;
  bolehBerkas: boolean;
  judul: string;
  penjelasan: string;
  panelClass: string;
};

export const KEMAMPUAN_BY_STATUS: Record<string, KemampuanStatus> = {
  MENUNGGU_PEMBAYARAN: {
    bolehBukti: true,
    bolehBerkas: true,
    judul: "Menunggu Pembayaran",
    penjelasan:
      "Lakukan pembayaran di rekening yang tertera, lalu unggah bukti transfer di bawah.",
    panelClass: "bg-amber-50 border-amber-200 text-amber-900",
  },
  MENUNGGU_VERIFIKASI: {
    bolehBukti: false,
    bolehBerkas: true,
    judul: "Menunggu Verifikasi Panitia",
    penjelasan:
      "Bukti transfer Anda sudah diterima dan sedang diperiksa panitia, jadi tidak perlu mengunggah pembayaran lagi. Berkas yang kurang masih bisa dilengkapi.",
    panelClass: "bg-sky-50 border-sky-200 text-sky-900",
  },
  DITOLAK: {
    bolehBukti: true,
    bolehBerkas: false,
    judul: "Pendaftaran Ditolak",
    penjelasan:
      "Perbaiki sesuai catatan panitia, lalu unggah ulang bukti transfer untuk pengajuan ulang. Berkas pendukung tidak diunggah ulang lewat halaman ini.",
    panelClass: "bg-rose-50 border-rose-200 text-rose-900",
  },
  DITERIMA: {
    bolehBukti: false,
    bolehBerkas: false,
    judul: "Pendaftaran Diterima",
    penjelasan:
      "Selamat, pendaftaran sudah disetujui. Akun orang tua dan anak sudah dibuat, dan kredensialnya dikirim ke email orang tua. Kelengkapan berkas dilanjutkan dari dashboard wali.",
    panelClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
  },
};

// ============================================================
// Status tampilan untuk pembayaran DUA TAHAP
// ============================================================
//
// `KEMAMPUAN_BY_STATUS` di atas menghitung dari satu enum `status`. Sejak
// pembayaran dibagi dua tahap, satu nilai `status` tidak lagi cukup: dua
// pendaftaran berstatus MENUNGGU_VERIFIKASI bisa berada di tahap yang berbeda.
//
// Helper ini menurunkan SATU status tampilan yang mudah dibaca wali santri
// dari tiga sumbu: status alur, status kelulusan, dan status pembayaran tiap
// tahap. Urutannya penting: keputusan final (DITERIMA / TIDAK_LULUS) diperiksa
// sebelum urusan pembayaran.

export type StatusTampilan = {
  kode:
    | "DITERIMA"
    | "TIDAK_LULUS"
    | "LULUS_MENUNGGU_DAFTAR_ULANG"
    | "LULUS_BUKTI_TAHAP_2_DITOLAK"
    | "MENUNGGU_VERIFIKASI_TAHAP_2"
    | "DITOLAK"
    | "BUKTI_TAHAP_1_DITOLAK"
    | "MENUNGGU_VERIFIKASI_TAHAP_1"
    | "MENUNGGU_SELEKSI"
    | "MENUNGGU_PEMBAYARAN_TAHAP_1"
  judul: string
  penjelasan: string
  bolehBuktiTahap1: boolean
  bolehBuktiTahap2: boolean
  panelClass: string
}

export function hitungStatusTampilan(p: {
  status: string
  statusKelulusan?: string | null
  statusPembayaranTahap1?: string | null
  statusPembayaranTahap2?: string | null
}): StatusTampilan {
  const tahap1 = p.statusPembayaranTahap1 ?? "BELUM_BAYAR"
  const tahap2 = p.statusPembayaranTahap2 ?? "BELUM_BAYAR"

  if (p.status === "DITERIMA") {
    return {
      kode: "DITERIMA",
      judul: "Pendaftaran Diterima",
      penjelasan:
        "Selamat, pendaftaran sudah final. Akun wali dan santri sudah dibuat; kelengkapan berkas dilanjutkan dari dashboard wali.",
      bolehBuktiTahap1: false,
      bolehBuktiTahap2: false,
      panelClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
    }
  }

  if (p.statusKelulusan === "TIDAK_LULUS") {
    return {
      kode: "TIDAK_LULUS",
      judul: "Belum Lulus Seleksi",
      penjelasan:
        "Calon santri belum lulus seleksi pada gelombang ini. Pembayaran tahap 2 tidak dibuka. Silakan baca catatan panitia dan hubungi admin bila perlu penjelasan.",
      bolehBuktiTahap1: false,
      bolehBuktiTahap2: false,
      panelClass: "bg-rose-50 border-rose-200 text-rose-900",
    }
  }

  if (p.statusKelulusan === "LULUS") {
    if (tahap2 === "MENUNGGU_VERIFIKASI") {
      return {
        kode: "MENUNGGU_VERIFIKASI_TAHAP_2",
        judul: "Menunggu Verifikasi Pembayaran Tahap 2",
        penjelasan:
          "Bukti pembayaran tahap 2 (daftar ulang, uang gedung, sarpras) sudah diterima dan sedang diperiksa panitia.",
        bolehBuktiTahap1: false,
        bolehBuktiTahap2: false,
        panelClass: "bg-sky-50 border-sky-200 text-sky-900",
      }
    }
    if (tahap2 === "DITOLAK") {
      return {
        kode: "LULUS_BUKTI_TAHAP_2_DITOLAK",
        judul: "Bukti Tahap 2 Perlu Diunggah Ulang",
        penjelasan:
          "Bukti pembayaran tahap 2 belum dapat diterima. Status LULUS tetap berlaku; silakan baca catatan panitia lalu unggah bukti baru.",
        bolehBuktiTahap1: false,
        bolehBuktiTahap2: true,
        panelClass: "bg-amber-50 border-amber-200 text-amber-900",
      }
    }
    if (tahap2 === "DITERIMA") {
      return {
        kode: "DITERIMA",
        judul: "Pendaftaran Diterima",
        penjelasan:
          "Pembayaran tahap 2 sudah diverifikasi. Penerimaan final sedang diselesaikan panitia.",
        bolehBuktiTahap1: false,
        bolehBuktiTahap2: false,
        panelClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
      }
    }
    return {
      kode: "LULUS_MENUNGGU_DAFTAR_ULANG",
      judul: "LULUS — Menunggu Daftar Ulang",
      penjelasan:
        "Calon santri LULUS seleksi. Silakan bayar biaya daftar ulang, uang gedung, dan sarana prasarana (tahap 2) sesuai rincian, lalu unggah satu bukti pembayaran.",
      bolehBuktiTahap1: false,
      bolehBuktiTahap2: true,
      panelClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
    }
  }

  if (p.status === "DITOLAK") {
    return {
      kode: "DITOLAK",
      judul: "Pendaftaran Ditolak",
      penjelasan:
        "Perbaiki sesuai catatan panitia, lalu unggah ulang bukti pembayaran tahap 1 untuk pengajuan ulang.",
      bolehBuktiTahap1: true,
      bolehBuktiTahap2: false,
      panelClass: "bg-rose-50 border-rose-200 text-rose-900",
    }
  }

  if (tahap1 === "MENUNGGU_VERIFIKASI") {
    return {
      kode: "MENUNGGU_VERIFIKASI_TAHAP_1",
      judul: "Menunggu Verifikasi Pembayaran Tahap 1",
      penjelasan:
        "Bukti pembayaran tahap 1 (biaya pendaftaran) sudah diterima dan sedang diperiksa panitia. Belum ada pembayaran lain yang perlu dilakukan.",
      bolehBuktiTahap1: false,
      bolehBuktiTahap2: false,
      panelClass: "bg-sky-50 border-sky-200 text-sky-900",
    }
  }

  if (tahap1 === "DITERIMA") {
    return {
      kode: "MENUNGGU_SELEKSI",
      judul: "Menunggu Seleksi Panitia",
      penjelasan:
        "Pembayaran tahap 1 sudah lunas. Pendaftaran sedang menunggu hasil seleksi. Kami akan mengirim instruksi tahap 2 bila calon santri LULUS.",
      bolehBuktiTahap1: false,
      bolehBuktiTahap2: false,
      panelClass: "bg-indigo-50 border-indigo-200 text-indigo-900",
    }
  }

  if (tahap1 === "DITOLAK") {
    return {
      kode: "BUKTI_TAHAP_1_DITOLAK",
      judul: "Bukti Tahap 1 Perlu Diunggah Ulang",
      penjelasan:
        "Bukti pembayaran tahap 1 belum dapat diterima. Silakan baca catatan panitia lalu unggah bukti baru.",
      bolehBuktiTahap1: true,
      bolehBuktiTahap2: false,
      panelClass: "bg-amber-50 border-amber-200 text-amber-900",
    }
  }

  return {
    kode: "MENUNGGU_PEMBAYARAN_TAHAP_1",
    judul: "Menunggu Pembayaran Tahap 1",
    penjelasan:
      "Transfer biaya pendaftaran (tahap 1) sesuai rincian, lalu unggah bukti transfer. Biaya daftar ulang baru dibayar setelah calon santri LULUS.",
    bolehBuktiTahap1: true,
    bolehBuktiTahap2: false,
    panelClass: "bg-amber-50 border-amber-200 text-amber-900",
  }
}
