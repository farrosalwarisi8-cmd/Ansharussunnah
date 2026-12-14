# Panduan Penggunaan Website LMS Anshorussunnah

**Untuk:** calon santri, wali santri, santri, guru, admin akademik, admin keuangan, dan super admin
**Cakupan:** cara membuat akun, masuk, dan seluruh fitur yang bisa dipakai di setiap peran
**Sifat dokumen:** panduan pengguna (bukan panduan teknis/instalasi)
**Terakhir diperbarui:** Oktober 2026

> Panduan ini disusun mengikuti alur yang benar-benar ada di aplikasi. Jika suatu
> saat tampilan berubah, ikuti petunjuk yang muncul di layar — layar aplikasi
> selalu menjadi acuan utama.

---

## Daftar Isi

1. [Mengenal website](#1-mengenal-website)
2. [Membuat akun](#2-membuat-akun)
3. [Masuk, keluar, dan keamanan akun](#3-masuk-keluar-dan-keamanan-akun)
4. [Mengenal dashboard](#4-mengenal-dashboard)
5. [Panduan Santri (Siswa)](#5-panduan-santri-siswa)
6. [Panduan Wali Santri (Orang Tua)](#6-panduan-wali-santri-orang-tua)
7. [Panduan Guru](#7-panduan-guru)
8. [Panduan Admin Akademik & Super Admin](#8-panduan-admin-akademik--super-admin)
9. [Panduan Admin Keuangan](#9-panduan-admin-keuangan)
10. [Lampiran: status, format berkas, FAQ, dan keamanan](#10-lampiran)

**Cari bagian sesuai kebutuhan Anda:**

| Saya... | Mulai dari |
| --- | --- |
| Calon santri / wali yang belum punya akun | [Bagian 2.2](#22-calon-santri-baru--dari-nol-sampai-punya-akun), lalu [2.5](#25-lupa-token-atau-nomor-pendaftaran) |
| Wali santri yang sudah punya akun | [Bagian 3](#3-masuk-keluar-dan-keamanan-akun), lalu [Bagian 6](#6-panduan-wali-santri-orang-tua) |
| Santri / siswa | [Bagian 3](#3-masuk-keluar-dan-keamanan-akun), lalu [Bagian 5](#5-panduan-santri-siswa) |
| Guru | [Bagian 3](#3-masuk-keluar-dan-keamanan-akun), lalu [Bagian 7](#7-panduan-guru) |
| Admin akademik / super admin / guru admin | [Bagian 8](#8-panduan-admin-akademik--super-admin) |
| Admin keuangan | [Bagian 9](#9-panduan-admin-keuangan) |
| Mencari arti status atau solusi masalah | [Bagian 10](#10-lampiran) |

---

## 1. Mengenal website

Website ini adalah **portal akademik dan pendaftaran** Pesantren Anshorussunnah.
Semua kegiatan utama sekolah bisa dilakukan di satu tempat: pendaftaran santri
baru, pembayaran SPP, absensi, tugas, ujian, materi, rapor, sampai pengelolaan
data sekolah.

### 1.1 Halaman yang bisa dibuka tanpa login

| Halaman | Alamat | Untuk apa |
| --- | --- | --- |
| Beranda | `/` | Informasi sekolah dan tombol menuju pendaftaran/portal |
| Pendaftaran Santri Baru | `/pendaftaran` | Mengisi formulir calon santri baru |
| Cek Status Pendaftaran | `/cek-pendaftaran` | Melihat status pendaftaran dengan nomor pendaftaran |
| Portal KBM Online (login) | `/login` | Masuk ke dashboard |
| Lupa Password | `/lupa-password` | Meminta kode reset password |

### 1.2 Jenis akun dan peran

| Peran | Sebutan di layar | Bisa apa saja (ringkas) |
| --- | --- | --- |
| **Calon santri / wali (belum punya akun)** | — | Mendaftar, transfer, unggah bukti & dokumen, cek status |
| **SISWA** | Santri / Siswa | Lihat absensi sendiri, kerjakan ujian, kumpulkan tugas, buka materi, lihat rapor |
| **ORANG_TUA** | Wali Santri | Pantau absensi, ujian, tugas, rapor, berkas, dan bayar SPP anak |
| **GURU** | Guru Pengajar | Absensi, tugas, ujian, materi, rekap nilai, rapor untuk kelas yang diampu |
| **GURU + Admin** | Guru Admin | Semua fitur guru + pengelolaan data sekolah (siswa, guru, kelas, pendaftaran, dll.) |
| **ADMIN_AKADEMIK** | Admin Akademik | Pengelolaan akademik & data sekolah (tanpa kasir/SPP) |
| **ADMIN_KEUANGAN** | Admin Keuangan | Verifikasi pembayaran, tagihan SPP, kasir, laporan keuangan |
| **SUPER_ADMIN** | Super Admin | Akses penuh ke seluruh sistem |

> **Catatan penting:** satu orang bisa punya **lebih dari satu akun/peran**
> dengan email yang sama. Contoh: seorang guru yang juga wali santri. Saat
> login, sistem akan menanyakan akun mana yang ingin dipakai.

### 1.3 Istilah yang sering muncul

| Istilah | Artinya |
| --- | --- |
| **PPDB** | Penerimaan Peserta Didik Baru (pendaftaran santri baru) |
| **Nomor pendaftaran** | Kode unik pendaftaran, contoh `REG-2026-00001`. Bukan rahasia. |
| **Token akses** | Kode rahasia 32 karakter untuk mengunggah berkas pendaftaran. Hanya ditampilkan sekali. |
| **Draft** | Isian formulir yang tersimpan otomatis sebelum dikirim |
| **Jenjang** | Tingkat pendidikan (mis. MI, MTs, MA) |
| **Kelas / rombel** | Kelompok belajar di dalam jenjang (mis. 7A, 8B) |
| **Wali kelas** | Guru penanggung jawab satu kelas |
| **Mapel** | Mata pelajaran |
| **Periode ajaran** | Tahun ajaran + semester yang sedang aktif |
| **SPP / syahriyah** | Biaya bulanan sekolah |
| **Tagihan** | Kewajiban pembayaran yang harus diselesaikan |
| **Bukti transfer** | Foto/PDF/tautan yang menunjukkan pembayaran sudah dilakukan |

### 1.4 Perangkat dan browser yang disarankan

- Gunakan **Chrome, Edge, Firefox, atau Safari versi terbaru**.
- Website bisa dipakai di **HP maupun komputer**. Di HP, menu utama ada di
  bagian bawah layar dan menu lengkap dibuka lewat **Lainnya**.
- Aktifkan **JavaScript** dan gunakan koneksi internet yang stabil, terutama saat
  mengerjakan ujian atau mengunggah berkas.
- Untuk pendaftaran, **hindari mode incognito/penjelajahan privat** karena draft
  di perangkat bisa hilang saat browser ditutup.
- Jika tampilan terasa aneh setelah pembaruan, muat ulang halaman (Ctrl+F5 atau
  tarik ke bawah di HP).

---

## 2. Membuat akun

### 2.1 Siapa yang membuat akun?

| Peran | Cara mendapatkan akun |
| --- | --- |
| Calon santri & wali | Mengisi pendaftaran online. Akun dibuat **otomatis setelah pendaftaran diterima** panitia. |
| Santri lama (belum punya akun) | Dibuatkan oleh **Admin** lewat menu **Kelola Siswa → Tambah Siswa Lama** |
| Wali santri | Otomatis dibuat saat pendaftaran diterima, atau ditautkan oleh Admin ke akun siswa |
| Guru | Dibuatkan oleh **Admin** lewat menu **Kelola Guru** |
| Admin Keuangan | Dibuatkan oleh **Super Admin / Admin Akademik / Guru Admin** lewat **Kelola Akun Keuangan** |
| Admin Akademik & Super Admin | Dibuat oleh pengelola sistem (pengembang/IT) saat pemasangan awal |

Artinya: **calon santri tidak membuat username/password sendiri saat mendaftar.**
Yang dibuat saat mendaftar adalah **data pendaftaran**, bukan akun login.

---

### 2.2 Calon Santri Baru — dari nol sampai punya akun

Alur lengkapnya (pembayaran **dua tahap**):

```
Isi formulir  →  Dapat nomor + token
      →  Bayar TAHAP 1 (biaya pendaftaran)  →  Unggah bukti tahap 1
      →  Panitia verifikasi tahap 1  →  Menunggu seleksi
      →  LULUS?  →  Bayar TAHAP 2 (daftar ulang + uang gedung + sarpras)
      →  Unggah bukti tahap 2  →  Panitia verifikasi
      →  DITERIMA  →  Akun dikirim via WhatsApp/email
```

**Yang dibayar saat mendaftar hanya biaya pendaftaran (tahap 1).**
Biaya daftar ulang, uang gedung, dan sarana prasarana adalah tahap 2 dan baru
ditagih setelah calon santri dinyatakan **LULUS**. Jadi jangan transfer total
semua komponen di awal.

**Bila tidak lulus:**
panitia mengirim alasan, dan pembayaran tahap 2 tidak dibuka. Tidak ada akun
yang dibuat.

**Bila bukti ditolak:**
status LULUS tetap berlaku (untuk tahap 2), dan bukti baru boleh diunggah ulang.
Alasan penolakan selalu disebutkan pada pesan WhatsApp/email.

**Bila daftar ulang gratis:**
nilai 0 ditampilkan sebagai **Gratis** pada halaman sukses dan pesan. Nominal
uang gedung dan sarpras tetap ditagihkan pada tahap 2.

#### Siapa mengerjakan apa

| Tugas | Admin Keuangan | Guru / Admin Akademik |
| --- | --- | --- |
| Membuka menu **Verifikasi Pendaftar** | Ya | Ya (guru harus admin) |
| Verifikasi / tolak bukti tahap 1 | Ya | Ya |
| Verifikasi / tolak bukti tahap 2 | Ya | Ya |
| Menetapkan LULUS / TIDAK_LULUS | Tidak | Ya |
| Mengirim ulang notifikasi tagihan | Ya | Ya |

Admin Keuangan **tidak melihat** tombol LULUS, TIDAK_LULUS, atau Tolak
Pendaftaran. Tombol itu hanya untuk akademik.

**Sebelum menetapkan LULUS**, buka menu **Biaya PPDB** dan simpan biaya daftar
ulang tiap jenjang. Panel menampilkan **Tersimpan** atau **Belum disimpan —
tahap 2 belum bisa ditagihkan**. Isi `0` bila daftar ulang gratis. Tanpa
konfigurasi tersimpan, sistem menolak LULUS dan tidak mengirim tagihan tahap 2.

#### Langkah 1 — Siapkan data dan berkas

Sebelum membuka formulir, siapkan:

**Data calon santri**
- Nama lengkap sesuai akta
- Tempat dan tanggal lahir
- Jenis kelamin
- Agama
- Alamat lengkap
- NISN (10 digit, opsional jika belum ada)
- Nomor HP santri (opsional)

**Data orang tua/wali**
- Nama orang tua/wali
- **Minimal salah satu**: nomor HP/WhatsApp (disarankan) atau email
- Alamat orang tua (jika berbeda dengan alamat santri)
- Data ayah kandung: nama, status (masih hidup / sudah meninggal / tidak diketahui), NIK
- Data ibu kandung: sama seperti ayah
- Data wali (jika ada): status wali dan nama wali

**Data tambahan**
- Kewarganegaraan (WNI/WNA). Jika WNA: nomor KITAS dan asal negara

**Berkas**
- Kartu Keluarga (KK)
- Akta Kelahiran
- Pas Foto 3×4
- Maksimal **3 dokumen tambahan** (opsional)

**Berkas yang diterima:** JPG, JPEG, PNG, WEBP, atau PDF.
**Ukuran maksimal:** 5 MB per berkas (untuk unggahan di alur pendaftaran).

> Tips: foto/scan harus terbaca jelas, tidak terpotong, dan tidak buram. Berkas
> yang tidak terbaca akan memperlambat verifikasi.

#### Langkah 2 — Buka formulir pendaftaran

1. Buka halaman utama website.
2. Klik **Daftar Sekarang** (atau **Daftar Santri Baru**).
3. Anda akan masuk ke halaman **Formulir Pendaftaran**.
4. Formulir terdiri dari **5 langkah**:

| Langkah | Nama | Isi |
| --- | --- | --- |
| 1 | Data Santri | Biodata calon santri |
| 2 | Orang Tua & Wali | Data orang tua, ayah/ibu kandung, dan wali |
| 3 | Data Tambahan | Kewarganegaraan, KITAS, asal negara |
| 4 | Jenjang & Kelas | Pilihan jenjang tujuan dan kelas (jika tersedia) |
| 5 | Dokumen | Unggah KK, akta lahir, pas foto, dan dokumen tambahan |

5. Isi kolom bertanda **`*`** (wajib). Kolom tanpa tanda bintang boleh dikosongkan.
6. Tekan **Lanjut** untuk pindah langkah, atau **Kembali** untuk memperbaiki.
7. Pada langkah terakhir, periksa kembali semua data, lalu kirim formulir.

**Hal yang perlu diketahui saat mengisi:**
- Pilihan kelas bisa kosong jika belum ada kelas yang cocok. Panitia dapat
  menentukan kelas saat pendaftaran diterima.
- Kelas khusus Ikhwan/Akhwat hanya bisa dipilih jika jenis kelamin calon santri
  cocok.
- Jika jenjang/kelas penuh, formulir tidak dapat dikirim — pilih jenjang lain atau hubungi panitia.
- Satu email/nomor wali hanya boleh punya **satu pendaftaran aktif** per jenjang.

#### Langkah 3 — Simpan nomor pendaftaran dan token akses

Setelah formulir terkirim, muncul halaman **Pendaftaran Berhasil**. Di sana ada
**dua hal yang wajib disimpan**:

| Yang disimpan | Bentuk | Untuk apa |
| --- | --- | --- |
| **Nomor pendaftaran** | `REG-2026-00001` | Cek status, membuka halaman unggah |
| **Token akses** | 32 karakter acak | Membuktikan bahwa Anda pemilik pendaftaran saat mengunggah |

**Penting:**
- Token akses **hanya ditampilkan sekali** di halaman ini dan **tidak dikirim
  lewat email**. Segera salin/simpan sebelum menutup halaman.
- Nomor pendaftaran saja **tidak cukup** untuk mengunggah berkas. Anda selalu
  perlu nomor + token.
- Token berlaku **90 hari** sejak pendaftaran dibuat.
- Jangan bagikan token kepada orang lain.

Jika Anda menutup halaman sebelum menyalin token, lihat bagian
[Lupa/kehilangan token](#25-lupa-token-atau-nomor-pendaftaran).

#### Langkah 4 — Transfer biaya pendaftaran

1. Di halaman sukses, lihat **Instruksi Pembayaran**.
2. Perhatikan rincian biaya:
   - Biaya Pendaftaran
   - Uang Gedung (jika ada)
   - Sarana Prasarana/Sarpras (jika ada)
   - **Total yang harus ditransfer**
3. Transfer **sesuai nominal total** ke rekening yang tertera (nama bank, nomor
   rekening, atas nama).
4. Tulis **nomor pendaftaran** pada keterangan/berita transfer.
5. Simpan bukti transfer (foto struk, screenshot m-banking, atau PDF).

> Nominal dan rekening yang tampil adalah salinan saat Anda mendaftar. Jika
> pengaturan sekolah berubah setelahnya, pendaftaran Anda tetap memakai nominal
> dan rekening saat mendaftar.

#### Langkah 5 — Unggah bukti transfer

1. Dari halaman sukses, klik **Upload Bukti Transfer**.
2. Jika diminta, masukkan **nomor pendaftaran** dan **token akses**.
3. Pilih berkas bukti transfer (JPG/PNG/WEBP/PDF, maks. 5 MB).
4. Kirim. Status pendaftaran berubah menjadi **MENUNGGU_VERIFIKASI**.
5. Konfirmasi juga ke WhatsApp panitia (tombol/link WhatsApp tersedia di halaman
   instruksi).

Setelah bukti terkirim, **tombol unggah bukti akan hilang** sampai panitia
memutuskan. Itu normal — pembayaran Anda sudah masuk antrean verifikasi. Jika
bukti **ditolak**, tombol unggah akan muncul lagi agar Anda bisa mengirim bukti
perbaikan.

#### Langkah 6 — Lengkapi dokumen (jika belum lengkap)

Dokumen bisa diunggah/diperbaiki selama status masih:
- `MENUNGGU_PEMBAYARAN`, atau
- `MENUNGGU_VERIFIKASI`

Caranya:
1. Buka `/cek-pendaftaran`, masukkan nomor pendaftaran.
2. Klik **Unggah / Lengkapi Dokumen** (jika tombol tersedia).
3. Masukkan token akses bila diminta.
4. Unggah berkas yang kurang.

> Jika pendaftaran sudah **DITERIMA**, unggahan publik ditutup. Pelengkapan
> berkas hanya bisa dilakukan dari **Dashboard Wali** setelah login.

#### Langkah 7 — Pantau status

Buka `/cek-pendaftaran`, masukkan nomor pendaftaran. Yang ditampilkan:
- Nomor pendaftaran
- Nama (disamarkan, mis. `Ahmad F***`) — demi privasi
- Jenjang/kelas tujuan
- Status pendaftaran
- Alasan penolakan (jika ditolak)
- Checklist dokumen: KK, akta, pas foto (sudah/belum), jumlah dokumen tambahan
- Tombol tindakan yang sesuai dengan status

Arti status ada di [Lampiran: arti status](#101-arti-status-pendaftaran).

#### Langkah 8 — Jika DITERIMA

Saat panitia menekan **Terima Santri & Terbitkan Akun**:
1. Sistem membuat **akun wali** dan **akun santri**.
2. Kredensial login dikirim ke **WhatsApp dan/atau email wali**, sesuai kontak
   yang dicantumkan (WhatsApp adalah kanal utama).
3. Dokumen pendaftaran disalin ke arsip berkas santri.
4. Wali bisa login dan melengkapi berkas dari **Dashboard Wali**.

**Isi kredensial yang dikirim:**

| Akun | Identitas login | Password |
| --- | --- | --- |
| Wali | Email wali **atau** nomor HP/WhatsApp wali | Password acak |
| Santri | Email internal `siswa.reg-...@sekolah.internal` | Password acak |

> Email santri `...@sekolah.internal` adalah **email khusus login**, bukan email
> aktif. Santri bisa menggantinya dengan email sendiri di menu **Profil
> Pengguna** setelah login.

> **Wali yang sudah punya akun** (misalnya karena anak sebelumnya sudah sekolah
> di sini) tidak menerima password wali baru. Akun lama dipakai ulang; yang
> dikirim hanya kredensial akun santri baru. Wali tinggal login dan memilih anak
> yang ingin dipantau.

**Jika kredensial tidak sampai** (WhatsApp/email gagal): hubungi panitia. Jangan
meminta panitia menekan "Terima" lagi — status sudah final dan akun sudah
dibuat.

#### Langkah 9 — Jika DITOLAK

1. Buka `/cek-pendaftaran` dan baca **Catatan Panitia**.
2. Perbaiki sesuai alasan penolakan.
3. Jika masalahnya pembayaran/bukti transfer, unggah ulang bukti melalui tombol
   yang tersedia. Status akan kembali ke **MENUNGGU_VERIFIKASI**.
4. Jika masalahnya dokumen: unggahan dokumen lewat halaman publik hanya dibuka
   selama status **MENUNGGU_PEMBAYARAN** atau **MENUNGGU_VERIFIKASI**. Setelah
   **DITOLAK**, hubungi panitia untuk melengkapi dokumen (atau lengkapi dari
   Dashboard Wali bila akun sudah ada).
5. Jika bingung, hubungi panitia dengan menyebutkan nomor pendaftaran.

### 2.3 Draft otomatis dan pindah perangkat

Formulir menyimpan isian Anda otomatis:
- **Di perangkat yang sama** — tersimpan di browser dan diperbarui saat Anda
  mengetik
- **Di server** — draft bertoken yang berlaku 30 hari

Jika Anda menutup browser lalu membuka lagi di perangkat yang sama, isian akan
dipulihkan otomatis.

Jika ingin **pindah perangkat**:
1. Saat mengisi formulir, salin **token lanjutkan draft** yang ditampilkan.
2. Di perangkat baru, buka `/pendaftaran`.
3. Cari kolom **Lanjutkan draft dengan token**.
4. Tempel token, lalu lanjutkan pengisian.

Catatan:
- Nama dan ukuran berkas yang pernah dipilih akan diingat, tetapi **isi berkas
  tidak ikut tersimpan**. Setelah draft dipulihkan, pilih ulang berkasnya.
- Draft yang tidak pernah dikirim dibersihkan setelah **30 hari**.
- Draft yang sudah dikirim (final) disimpan 90 hari untuk keperluan audit,
  tetapi tidak bisa dilanjutkan lagi.

### 2.4 Batas dan aturan penting pendaftaran

| Aturan | Nilai |
| --- | --- |
| Jumlah langkah formulir | 5 langkah |
| Ukuran berkas (alur pendaftaran) | Maks. 5 MB per berkas |
| Format berkas | JPG, JPEG, PNG, WEBP, PDF |
| Dokumen tambahan | Maks. 3 |
| Masa berlaku token akses | 90 hari |
| Masa berlaku draft | 30 hari |
| Pendaftaran aktif per email/nomor + jenjang | 1 |
| Batas percobaan unggah | Dibatasi per alamat IP dan per nomor pendaftaran |
| NISN | Harus 10 digit dan belum dipakai santri lain |

### 2.5 Lupa token atau nomor pendaftaran

- **Nomor pendaftaran** bisa dilihat lagi di email konfirmasi pendaftaran (jika
  email diisi).
- **Token akses tidak bisa dilihat ulang** karena sistem tidak menyimpan token
  aslinya, hanya kode pengamannya. Jika token hilang:
  1. Coba pulihkan lewat **token lanjutkan draft** jika draft masih ada.
  2. Jika tidak ada, hubungi panitia untuk verifikasi identitas dan bantuan
     lanjutan.
- Jika pendaftaran sudah **DITERIMA**, Anda tidak perlu token lagi — gunakan
  akun wali yang dikirim panitia.

---

### 2.6 Santri lama — akun dibuat oleh Admin

Untuk santri yang sudah bersekolah tetapi belum punya akun:

1. Login sebagai Admin.
2. Buka **Kelola Siswa**.
3. Klik **Tambah Siswa Lama**.
4. Ikuti 5 langkah:
   - **Data Santri**
   - **Orang Tua & Wali**
   - **Data Tambahan**
   - **Kelas Tujuan**
   - **Password**
5. Simpan.

Hasilnya:
- Akun santri dan akun wali dibuat (atau akun wali yang sudah ada ditautkan).
- Password acak ditampilkan **sekali** di layar admin.
- Kredensial juga dikirim ke WhatsApp/email wali.
- Untuk akun yang **baru dibuat**, wali dan santri wajib mengganti password saat
  login pertama.

Jika akun wali sudah ada (mis. kakaknya sudah sekolah di sini), akun tersebut
dipakai ulang dan **tidak ada password wali baru**. Wali tinggal login seperti
biasa dan memilih anak yang ingin dipantau.

> Admin juga bisa **menautkan orang tua** ke siswa yang sudah ada, atau
> **membuat akun orang tua baru** dari halaman detail siswa. Password baru hanya
> ditampilkan sekali — catat dan sampaikan dengan aman.

---

### 2.7 Akun Guru — dibuat oleh Admin

1. Login sebagai Admin (Super Admin, Admin Akademik, atau Guru Admin).
2. Buka **Kelola Guru**.
3. Klik **Tambah Guru**.
4. Isi data:
   - Nama lengkap
   - Jenis kelamin
   - **Email dan/atau nomor HP/WhatsApp** (minimal salah satu)
   - NIP (opsional)
   - Jabatan (opsional)
   - Centang **Jadikan Admin** jika guru tersebut perlu mengelola data sekolah
5. Simpan.

Setelah disimpan:
- Password acak dibuat sistem.
- Kredensial dikirim ke **WhatsApp** (jika nomor diisi) dan **email** (jika
  email diisi).
- Guru wajib mengganti password saat login pertama.
- Guru otomatis ditugaskan ke mata pelajaran aktif di kelas yang sesuai jenis
  kelaminnya. Admin dapat mengubah penugasan lewat **Kelola Kelas → Kelola
  Pengajar**.

Jika guru lupa password dan tidak bisa memakai fitur lupa password (mis. tidak
punya email aktif), Admin dapat mengelola akun guru dari halaman **Kelola Guru**
(edit akun/nonaktifkan). Untuk reset password guru, hubungi pengelola sistem.

---

### 2.8 Akun Admin Keuangan — dibuat oleh Admin

1. Login sebagai **Super Admin**, **Admin Akademik**, atau **Guru Admin**.
2. Buka **Kelola Akun Keuangan**.
3. Klik **Tambah Admin Keuangan**.
4. Isi nama dan email.
5. Simpan.

Hasilnya:
- Password acak dibuat dan dikirim ke email admin keuangan.
- Admin keuangan wajib mengganti password saat login pertama.
- Admin dapat mengedit data, menonaktifkan, atau mengaktifkan kembali akun.

> Akun yang dinonaktifkan tidak bisa login, tetapi datanya tetap tersimpan.

---

### 2.9 Akun Admin Akademik & Super Admin

Akun ini **tidak dibuat dari dalam aplikasi**. Akun dibuat langsung oleh
pengelola sistem (pengembang/IT) saat penyiapan sistem, bukan lewat menu di
website.

Jika sekolah membutuhkan akun Super Admin/Admin Akademik baru, hubungi pengelola
sistem. Jangan memberikan akses Super Admin kepada pengguna yang tidak
memerlukannya.

---

## 3. Masuk, keluar, dan keamanan akun

### 3.1 Cara login

1. Buka `/login` (tombol **Portal KBM Online** di beranda).
2. Isi **Username, Email, atau No. HP**.
3. Isi **Password**.
4. Klik **Masuk ke Dashboard**.

Yang bisa dipakai sebagai identitas login:
- **Username** (mis. `ahmad.fauzi`)
- **Email** terdaftar
- **Nomor HP/WhatsApp** terdaftar (format bebas, mis. `0812...` atau `62812...`)

Tips:
- Gunakan ikon mata untuk menampilkan/menyembunyikan password.
- Jika muncul pesan **"Terlalu banyak percobaan login"**, tunggu ±15 menit.
- Jika muncul **"Sesi Anda telah berakhir"**, login kembali — tidak ada data
  yang hilang.

### 3.2 Login pertama: ganti password wajib

Akun yang baru dibuat (santri, wali, guru, admin keuangan, hasil pendaftaran)
biasanya ditandai **wajib ganti password**.

Saat login pertama:
1. Anda akan otomatis diarahkan ke halaman **Ganti Password Wajib**.
2. Masukkan password saat ini (dari kredensial yang dikirim).
3. Masukkan password baru (minimal 8 karakter, kombinasi huruf dan angka).
4. Ulangi password baru.
5. Klik **Ganti Password**.

Setelah berhasil, Anda diarahkan ke halaman login untuk masuk dengan password
baru.

> Jangan lewati langkah ini. Password awal dikirim lewat WhatsApp/email dan
> bersifat sementara.

### 3.3 Lupa password

1. Di halaman login, klik **Lupa password?**
2. Masukkan **email, nomor HP/WhatsApp, atau username** terdaftar.
3. Klik **Kirim Kode Verifikasi**.
4. Buka **email terdaftar** Anda. Kode 6 digit dikirim ke email (bukan WhatsApp)
   demi keamanan.
5. Masukkan kode 6 digit di halaman verifikasi.
6. Jika belum menerima, tunggu hitungan 60 detik lalu klik **Kirim ulang kode**.
7. Setelah kode benar, buat password baru.

Jika akun tidak punya email aktif:
- **Santri/wali:** minta Admin mereset password dari menu **Kelola Siswa**
  (password baru ditampilkan sekali).
- **Guru/admin:** hubungi pengelola sistem/sekolah.

### 3.4 Punya beberapa akun/peran

Jika email Anda terdaftar di lebih dari satu peran:
1. Setelah login, muncul halaman **Pilih Akun**.
2. Pilih akun yang ingin dipakai (mis. Guru atau Wali Santri).
3. Anda masuk ke dashboard sesuai peran yang dipilih.

Untuk berpindah peran tanpa login ulang:
1. Klik foto/nama Anda di kanan atas.
2. Pilih **Ganti Akun / Role**.
3. Pilih akun lain.
4. Halaman dimuat ulang dengan peran baru.

### 3.5 Mengubah profil dan password

Buka **Profil Pengguna** dari menu profil (kanan atas) atau sidebar bagian
**Pengaturan**.

Di halaman ini Anda bisa:
- Melihat data akun (nama, peran, kelas/anak)
- Mengubah **username** dan **email** (dipakai untuk login)
- Mengganti **password** (masukkan password saat ini, password baru, dan
  konfirmasi)
- Keluar dari akun

Aturan username: hanya huruf kecil, angka, titik, strip, dan underscore.
Setelah mengubah username/email, gunakan data baru saat login berikutnya.

### 3.6 Keluar dari akun

- **Desktop:** klik **Keluar** di bagian bawah sidebar, atau menu profil →
  **Keluar**.
- **HP:** buka menu **Lainnya** → **Keluar dari Akun**.

Selalu keluar setelah memakai komputer bersama (lab, kantor, perpustakaan).

### 3.7 Keamanan akun — wajib dibaca

- Jangan bagikan password, termasuk kepada petugas yang mengaku dari sekolah.
  Petugas tidak pernah meminta password Anda.
- Jangan menyimpan password di catatan yang mudah dibaca orang lain.
- Ganti password secara berkala, terutama setelah memakai perangkat bersama.
- Token akses pendaftaran bersifat rahasia. Jangan diunggah ke media sosial.
- Jika merasa akun dipakai orang lain, segera ganti password dan laporkan ke
  admin sekolah.

---

## 4. Mengenal dashboard

Setelah login, Anda masuk ke **dashboard**. Tampilannya menyesuaikan peran.

### 4.1 Bagian-bagian layar

| Bagian | Fungsi |
| --- | --- |
| **Sidebar (kiri, desktop)** | Menu lengkap sesuai peran. Bisa diperkecil dengan tombol panah. |
| **Header (atas)** | Judul halaman, notifikasi, dan menu profil |
| **Menu profil** | Profil Pengguna, Ganti Password, Ganti Akun/Role, Keluar |
| **Bottom nav (HP)** | 4 menu utama + tombol **Lainnya** untuk menu lengkap |
| **Isi halaman** | Ringkasan dan tombol aksi sesuai peran |

### 4.2 Menu per peran

**Santri**
Beranda · Absensi Saya · Ujian · Tugas · Materi · Rapor Saya · Profil

**Wali Santri**
Beranda · Absensi Anak · Ujian Anak · Tagihan SPP · Berkas Santri · Rapor Anak ·
Tugas Anak · Materi Belajar · Profil

**Guru**
Beranda · Absensi · Ujian · Tugas · Materi · Rekap Nilai · Rapor · Profil

**Guru Admin** (guru dengan badge **Admin**)
Semua menu guru + Kelola Siswa · Kelola Guru · Kelola Kelas · Mata Pelajaran ·
Periode Ajaran · Kenaikan Kelas · Verifikasi Pendaftar · Biaya PPDB · Kelola
Akun Keuangan

**Admin Akademik**
Semua menu guru + Kelola Siswa · Kelola Guru · Kelola Kelas · Mata Pelajaran ·
Periode Ajaran · Kenaikan Kelas · Verifikasi Pendaftar · Biaya PPDB · Kelola Akun
Keuangan · Email Outbox · Keuangan (menunya terlihat, tetapi tindakan di dalamnya
hanya untuk Admin Keuangan/Super Admin)

**Super Admin**
Semua menu di atas + **Keuangan** (seluruh tab keuangan).

**Admin Keuangan**
Beranda · Kelola Keuangan · Tagihan Siswa · Daftar Siswa · Biaya PPDB ·
Email Outbox · Profil

### 4.3 Beranda tiap peran

- **Santri:** sapaan, kelas, jumlah tugas belum dikirim, ujian tersedia,
  persentase kehadiran bulan ini, status SPP bulan berjalan (hanya lihat), tugas
  mendatang, ujian siap dikerjakan, nilai ujian terbaru.
- **Wali:** ringkasan anak terpilih (tugas, ujian, kehadiran, SPP), daftar tugas
  dan ujian, serta pemilih anak.
- **Guru:** jumlah kelas diampu, tugas yang perlu dinilai, ujian aktif, esai
  menunggu koreksi, daftar tugas/ujian terbaru.
- **Admin Akademik/Super Admin:** ringkasan sekolah, status pendaftar, antrean
  yang perlu perhatian, dan aksi cepat.
- **Admin Keuangan:** ringkasan pemasukan, tunggakan, grafik arus kas 6 bulan,
  dan pintasan ke keuangan.

### 4.4 Notifikasi

Ikon lonceng di header membuka panel notifikasi. Saat ini panel tersebut
menampilkan keadaan kosong jika belum ada pengumuman. Pemberitahuan penting
(kredensial akun, pengingat pendaftaran, tagihan SPP) dikirim melalui
**WhatsApp/email**, jadi pastikan kontak Anda selalu diperbarui di **Profil
Pengguna**.

### 4.5 Pemilih anak (khusus wali)

Jika wali punya lebih dari satu anak:
1. Panel **Memantau Data Santri/Anak** muncul di atas halaman.
2. Klik panel tersebut.
3. Pilih anak yang ingin dipantau.

Semua halaman (absensi, ujian, tugas, rapor, tagihan, berkas, materi) otomatis
mengikuti anak yang dipilih. Jika hanya punya satu anak, panel menampilkan data
anak tersebut tanpa pilihan.

---

## 5. Panduan Santri (Siswa)

### 5.1 Yang bisa dilakukan santri

| Fitur | Penjelasan |
| --- | --- |
| Melihat absensi sendiri | Persentase kehadiran dan riwayat per mata pelajaran |
| Mengerjakan ujian | Ujian pilihan ganda dan esai dengan timer |
| Mengumpulkan tugas | Kirim tautan berkas dan catatan |
| Membuka materi | Modul/tautan bahan ajar dari guru |
| Melihat rapor | Nilai per mapel, sikap, catatan wali kelas, cetak/PDF |
| Mengubah profil | Username, email, dan password |

**Yang tidak bisa dilakukan santri:**
- Membuka menu tagihan atau membayar SPP (itu ranah wali dan admin keuangan).
  Santri hanya melihat **status SPP bulan berjalan** di beranda.
- Mengubah nilai, absensi, atau data akademik.
- Melihat data santri lain.
- Membuat ujian atau tugas.

### 5.2 Melihat absensi

1. Buka **Absensi Saya**.
2. Lihat persentase kehadiran dan ringkasan **Hadir / Sakit / Izin / Alpha**.
3. Gunakan filter mata pelajaran untuk melihat riwayat tertentu.
4. Riwayat ditampilkan per tanggal beserta status.

Jika ada ketidakhadiran yang menurut Anda keliru, sampaikan ke guru/wali kelas.
Santri tidak dapat mengubah absensi sendiri.

### 5.3 Mengerjakan ujian

**Sebelum mulai:**
- Pastikan koneksi internet stabil.
- Siapkan waktu karena timer berjalan terus.
- Baca durasi dan jumlah soal pada kartu ujian.

**Langkah:**
1. Buka **Ujian**.
2. Pada bagian **Ujian Tersedia (Wajib Dikerjakan)**, pilih ujian.
3. Klik **Mulai Kerjakan Ujian Sekarang** (atau **Lanjutkan Ujian** jika sudah
   dimulai).
4. Baca soal. Untuk pilihan ganda, klik jawaban yang benar. Untuk esai, tulis
   jawaban di kotak yang tersedia.
5. Gunakan **Sebelumnya / Selanjutnya** atau panel **Navigasi Soal** untuk
   berpindah.
6. Perhatikan penghitung waktu. Jika waktu habis **selama halaman ujian masih
   terbuka**, jawaban otomatis dikumpulkan.
7. Klik **Selesai** jika sudah yakin, lalu konfirmasi pengumpulan.

**Setelah selesai:**
- Anda kembali ke halaman ujian.
- Ujian masuk ke **Riwayat Nilai Ujian Sebelumnya**.
- Nilai bisa belum muncul jika esai belum dikoreksi guru ("Nilai Belum Keluar").
- Ujian yang sudah dikumpulkan tidak bisa diulang.

> **Penting:** jawaban baru tersimpan di server saat Anda menekan **Selesai**.
> Jangan menutup tab, me-refresh halaman, atau berpindah perangkat di tengah
> ujian — pilihan yang belum dikirim bisa hilang. Jika koneksi terputus, segera
> buka kembali ujian selama waktu masih tersisa dan periksa jawaban Anda.

### 5.4 Mengumpulkan tugas

1. Buka **Tugas**.
2. Tab **Belum Dikumpul** menampilkan tugas yang harus dikerjakan.
3. Klik **Kumpulkan Tugas** pada tugas yang dipilih.
4. Isi:
   - **Tautan file pengerjaan** (Google Drive/cloud link) — wajib
   - **Catatan untuk ustadz/guru** — opsional
5. Klik **Kumpulkan Tugas Sekarang**.

Setelah terkirim:
- Tugas pindah ke tab **Riwayat Tugas**.
- Status berubah menjadi **TEPAT_WAKTU** atau **TERLAMBAT**.
- Anda masih bisa **Kirim Ulang / Perbaikan** selama tugas **belum dinilai**.
- Setelah dinilai, nilai dan catatan guru tampil di riwayat.

Tips:
- Pastikan tautan Google Drive dapat dibuka oleh guru (setel "siapa saja yang
  memiliki link").
- Jangan mengumpulkan tautan kosong atau tautan yang salah.
- Kumpulkan sebelum deadline agar tidak tercatat terlambat.

### 5.5 Membuka materi

1. Buka **Materi**.
2. Filter berdasarkan mata pelajaran (tombol di atas daftar).
3. Pada kartu materi, klik **Buka & Unduh Materi**.
4. Materi akan terbuka di tab baru (file atau tautan).

Jika tautan rusak/kedaluwarsa, hubungi guru pengampu.

### 5.6 Melihat dan mencetak rapor

1. Buka **Rapor Saya**.
2. Pilih **periode** pada dropdown.
3. Rapor menampilkan:
   - Identitas santri
   - Nilai per mata pelajaran: rata-rata ujian, rata-rata tugas, nilai gabungan,
     jumlah ujian, jumlah tugas
   - Rata-rata nilai kumulatif
   - Penilaian sikap: kedisiplinan, kemandirian, tingkah laku, prestasi,
     ranking (jika diisi)
   - Catatan/nasihat wali kelas
4. Klik **Cetak / Download PDF** untuk menyimpan atau mencetak.

### 5.7 Mengubah profil

1. Buka **Profil Pengguna**.
2. Ubah username/email bila perlu, lalu **Simpan Biodata Akun**.
3. Untuk password, isi password saat ini, password baru, dan konfirmasi, lalu
   **Perbarui Kata Sandi**.

---

## 6. Panduan Wali Santri (Orang Tua)

### 6.1 Yang bisa dilakukan wali

| Fitur | Penjelasan |
| --- | --- |
| Memilih anak | Jika punya lebih dari satu anak |
| Melihat absensi anak | Persentase dan riwayat per mapel |
| Melihat ujian anak | Daftar ujian dan perolehan skor (hanya lihat) |
| Melihat tugas anak | Status pengumpulan, nilai, dan catatan guru |
| Melihat rapor anak | Rapor digital lengkap, bisa dicetak/PDF |
| Membayar SPP | Lihat tagihan, transfer, unggah bukti |
| Melengkapi berkas anak | Unggah/ganti/hapus KK, akta, foto, dokumen lain |
| Membuka materi | Materi belajar yang dibagikan guru |
| Mengubah profil | Username, email, password |

**Yang tidak bisa dilakukan wali:**
- Mengubah nilai, absensi, atau data akademik anak.
- Mengerjakan ujian atas nama anak.
- Melihat data anak lain.
- Mengubah data pendaftaran setelah diterima (hubungi admin bila ada
  kekeliruan).

### 6.2 Memilih anak

Gunakan panel **Memantau Data Santri/Anak** di atas halaman. Jika punya lebih
dari satu anak, klik panel lalu pilih anak. Semua halaman akan mengikuti pilihan
tersebut.

### 6.3 Melihat absensi anak

1. Buka **Absensi Anak**.
2. Pilih anak (jika lebih dari satu).
3. Lihat persentase kehadiran dan ringkasan status.
4. Filter berdasarkan mata pelajaran bila perlu.
5. Riwayat harian tampil lengkap dengan status dan keterangan.

### 6.4 Melihat ujian anak

1. Buka **Ujian Anak**.
2. Pilih anak.
3. Lihat daftar ujian, tanggal, mata pelajaran, dan **skor**.
4. Halaman ini hanya untuk melihat; wali tidak dapat mengerjakan ujian.

### 6.5 Melihat tugas anak

1. Buka **Tugas Anak**.
2. Pilih anak.
3. Lihat judul tugas, mapel, deadline, status pengumpulan, nilai, dan catatan
   guru.

### 6.6 Melihat dan mencetak rapor anak

1. Buka **Rapor Anak**.
2. Pilih anak.
3. Pilih periode ajaran.
4. Lihat nilai per mapel, sikap, ranking, dan catatan wali kelas.
5. Klik **Cetak / Download PDF**.

### 6.7 Membayar SPP

**Melihat tagihan**
1. Buka **Tagihan SPP**.
2. Pilih anak.
3. Kartu **Rekening Resmi Pesantren** menampilkan bank, nomor rekening, dan atas
   nama. Klik **Salin No. Rekening** untuk menyalin.
4. Daftar tagihan menampilkan bulan, tahun, nominal, jatuh tempo, total
   terbayar, dan sisa tunggakan.

**Arti status tagihan:**

| Status | Arti |
| --- | --- |
| `BELUM_BAYAR` | Belum ada pembayaran |
| `TERLAMBAT` | Lewat jatuh tempo dan belum dibayar |
| `MENUNGGU_VERIFIKASI` | Bukti sudah dikirim, menunggu admin |
| `DIBAYAR_SEBAGIAN` | Sudah dibayar sebagian |
| `SUDAH_BAYAR` | Lunas |
| `DIBATALKAN` | Tagihan dibatalkan admin |

**Cara membayar & mengunggah bukti**
1. Pada tagihan berstatus **BELUM_BAYAR** atau **TERLAMBAT**, klik
   **Bayar & Upload Bukti**.
2. Transfer sesuai nominal ke rekening resmi. Gunakan nama anak/nomor tagihan
   sebagai keterangan.
3. Di dialog yang muncul, lihat **Total yang Harus Ditransfer**, lalu isi:
   - **Nama Pemilik Rekening Pengirim** (wajib)
   - **Bank Asal Pengirim** (wajib)
   - **Tautan Foto Bukti Transfer** (Google Drive/cloud URL) — wajib
4. Klik **Kirim Bukti Pembayaran**.

Setelah terkirim:
- Status tagihan menjadi **MENUNGGU_VERIFIKASI**.
- Admin keuangan memverifikasi. Jika disetujui, status menjadi **SUDAH_BAYAR**.
  Jika nominal yang tercatat kurang dari total tagihan, status menjadi
  **DIBAYAR_SEBAGIAN**.
- Jika ditolak, bukti perlu diunggah ulang.

**Penting:**
- Bukti pembayaran diunggah sebagai **tautan**, bukan file langsung. Pastikan
  tautan bisa dibuka admin.
- Jangan mentransfer ke rekening selain yang tertera di halaman tagihan.
- Simpan bukti transfer sampai pembayaran dinyatakan lunas.

### 6.8 Melengkapi berkas santri

Halaman **Berkas Santri** adalah tempat utama melengkapi berkas **setelah**
pendaftaran diterima.

1. Buka **Berkas Santri**.
2. Pilih anak.
3. Lihat tiga berkas utama:
   - Kartu Keluarga (KK)
   - Akta Kelahiran
   - Pas Foto 3×4
4. Klik **Unggah Berkas** (atau **Ganti Berkas** jika sudah ada).
5. Pilih file (JPG/PNG/WEBP/PDF), lalu tunggu proses selesai.
6. Untuk dokumen lain, klik **Tambah Dokumen Lain**.
7. Untuk menghapus berkas, klik **Hapus** pada berkas terkait.

Indikator di atas menampilkan berapa berkas utama yang sudah tersimpan dan berapa
dokumen tambahan. Pastikan berkas terbaca jelas dan tidak terpotong.

> Berkas di halaman ini yang dipakai panitia dan guru. Lengkapi secepat mungkin
> agar proses administrasi anak tidak tertunda.

### 6.9 Membuka materi belajar

1. Buka **Materi Belajar**.
2. Pilih anak.
3. Filter berdasarkan mata pelajaran.
4. Klik **Buka & Unduh Materi**.

### 6.10 Mengubah profil

Sama seperti peran lain: buka **Profil Pengguna**, ubah username/email, atau ganti
password. Pastikan nomor HP/WhatsApp dan email selalu aktif karena dipakai untuk
notifikasi dan login.

---

## 7. Panduan Guru

### 7.1 Yang bisa dilakukan guru

| Fitur | Penjelasan |
| --- | --- |
| Absensi | Input kehadiran per kelas/mapel, lihat rekap |
| Tugas | Buat tugas, periksa pengumpulan, beri nilai & feedback |
| Ujian | Buat ujian online/offline, kelola soal, koreksi esai, lihat rekap |
| Materi | Unggah materi, input presensi materi, edit/hapus |
| Rekap Nilai | Matriks nilai seluruh tugas & ujian per siswa |
| Rapor | Lihat rapor & rekap kelas; isi catatan sikap bila Anda wali kelas |
| Profil | Ubah username, email, password |

**Yang perlu dipahami tentang akses guru:**
- Guru biasa hanya melihat **kelas yang diampu**, yaitu:
  - kelas tempat ia menjadi **wali kelas**, atau
  - kelas tempat ia **ditugaskan mengajar** suatu mapel.
- **Guru Admin** (badge **Admin**) memiliki akses ke seluruh kelas dan menu
  pengelolaan data sekolah.
- **Admin Akademik/Super Admin** juga bisa memakai seluruh fitur guru untuk
  semua kelas.

Jika kelas yang seharusnya Anda ampu tidak muncul, hubungi admin untuk
menambahkan penugasan di **Kelola Kelas → Kelola Pengajar**.

### 7.2 Input absensi

1. Buka **Absensi**.
2. Pilih **Kelas**.
3. Pilih **Mata Pelajaran**:
   - Pilih mapel tertentu untuk absensi per mata pelajaran, atau
   - Pilih **SEMUA** untuk absensi harian kelas.
4. Pilih **Tanggal**.
5. Semua santri otomatis diberi status **HADIR**.
6. Ubah status santri yang tidak hadir:
   - **Hadir**
   - **Sakit**
   - **Izin**
   - **Alpha**
7. Gunakan **Set Semua Hadir** jika seluruh kelas hadir.
8. Klik **Simpan Presensi**.

**Melihat rekap kehadiran:**
1. Pada halaman absensi, klik **Lihat Rekap**.
2. Pilih kelas dan mapel (opsional).
3. Rekap menampilkan total hari, jumlah hadir/sakit/izin/alpha, dan persentase
   kehadiran tiap santri.

Tips:
- Isi absensi di hari yang sama agar laporan wali tidak terlambat.
- Periksa kembali sebelum menyimpan; koreksi dapat dilakukan dengan menginput
  ulang tanggal yang sama.

### 7.3 Membuat dan menilai tugas

#### Membuat tugas

1. Buka **Tugas** → **Buat Tugas Baru**.
2. Isi:
   - **Judul tugas** (wajib)
   - **Kelas** dan **Mata Pelajaran** (wajib)
   - **Target gender** (opsional: semua/Ikhwan/Akhwat)
   - **Batas pengumpulan (deadline)** (wajib, kecuali mode manual)
   - **Instruksi/deskripsi lengkap** (wajib)
   - **Lampiran file/link referensi** (opsional)
3. Jika tugas dikerjakan **di luar aplikasi** (lisan, papan tulis, kertas),
   centang **Tugas offline / input nilai manual**. Deadline tidak wajib.
4. Klik **Terbitkan Tugas**.

#### Memeriksa dan menilai pengumpulan

1. Buka **Tugas**.
2. Pilih kelas.
3. Klik tugas yang ingin diperiksa.
4. Halaman detail menampilkan daftar santri, waktu kumpul, jumlah revisi, nilai,
   dan status.
5. Klik **Jawaban** untuk membuka berkas/tautan yang dikumpulkan.
6. Klik **Beri Nilai** (atau **Edit Nilai**).
7. Isi **nilai 0–100** dan **feedback** (opsional).
8. Simpan.

**Mode input manual (offline):**
- Pada tugas mode manual, klik **Input Nilai Manual**.
- Isi nilai tiap santri pada dialog yang muncul.
- Kosongkan nilai bila santri tidak mengerjakan.
- Klik **Simpan Nilai Manual**.

**Yang perlu diketahui:**
- Santri masih bisa mengirim ulang selama belum dinilai.
- Status pengumpulan: `BELUM_DIKUMPULKAN`, `TEPAT_WAKTU`, `TERLAMBAT`,
  `DINILAI`.
- Feedback akan terlihat oleh santri dan wali.

### 7.4 Membuat dan mengelola ujian

#### Membuat ujian

1. Buka **Ujian** → **Buat Ujian Baru**.
2. **Langkah 1 — Informasi Umum:**
   - Judul ujian (wajib)
   - Kelas dan mata pelajaran (wajib)
   - Periode ajaran (otomatis periode aktif)
   - Target gender (opsional)
   - Jenis ujian: **Ulangan Harian**, **UTS**, atau **Ujian Semester**
   - Durasi dalam menit
   - Waktu mulai dan batas akhir
   - Petunjuk/deskripsi untuk santri
3. Jika ujian dikerjakan offline, centang **Ujian offline / input nilai manual**.
   Soal tidak wajib; nilai diisi setelah ujian.
4. Lanjut ke **Langkah 2 — Soal**:
   - Tambahkan soal **Pilihan Ganda** atau **Esai**.
   - Isi pertanyaan, bobot nilai, dan gambar soal (opsional).
   - Untuk pilihan ganda, isi minimal 2 opsi dan tandai **kunci jawaban**.
5. Simpan sebagai **Draft** atau klik **Terbitkan**.

**Status ujian:**

| Status | Arti |
| --- | --- |
| `DRAFT` | Belum diterbitkan, belum terlihat santri |
| `PUBLISHED` | Sudah terbit dan bisa dikerjakan sesuai jadwal |
| `SELESAI` | Waktu ujian berakhir |

#### Melihat pratinjau, mengedit, dan menghapus

Pada kartu ujian:
- **Preview** — melihat tampilan soal seperti yang dilihat santri.
- **Edit** — mengubah informasi/soal.
- **Hapus** (ikon tempat sampah) — menghapus ujian (tidak dapat dibatalkan).
- **Rekap Hasil** — melihat hasil seluruh peserta.

#### Mengoreksi esai dan memberi nilai manual

1. Buka **Ujian** → **Rekap Hasil** pada ujian yang dipilih.
2. Lihat statistik: rata-rata kelas, nilai tertinggi, nilai terendah, dan progres
   penilaian.
3. Untuk peserta berstatus **SELESAI**, klik **Koreksi Esai**.
4. Beri skor tiap jawaban esai sesuai bobot, dan catatan bila perlu.
5. Simpan. Status peserta berubah menjadi **DINILAI**.

Untuk ujian mode manual:
- Klik **Input Nilai Manual**.
- Isi nilai 0–100 per santri.
- Klik **Simpan Nilai Manual**.

**Penting:**
- Nilai pilihan ganda dihitung otomatis.
- Nilai esai harus dikoreksi manual.
- Santri dan wali baru melihat nilai setelah ujian dikoreksi/dinilai.

### 7.5 Membagikan materi

1. Buka **Materi**.
2. Pilih kelas (jika mengampu lebih dari satu kelas).
3. Klik **Unggah Materi Baru**.
4. Isi:
   - **Judul materi** (wajib)
   - **Kelas** dan **Mata Pelajaran** (wajib)
   - **Target gender** (opsional)
   - **Tautan file/cloud** (wajib, mis. Google Drive)
   - **Deskripsi/ringkasan** (opsional)
5. Klik **Unggah Materi**.

Pada setiap kartu materi, guru bisa:
- **Buka & Unduh Materi**
- **Input Presensi** — mencatat kehadiran santri untuk materi tersebut
- **Edit**
- **Hapus**

Materi bisa difilter berdasarkan mata pelajaran. Santri dan wali dapat membuka
materi yang dibagikan.

### 7.6 Rekap nilai kelas

1. Buka **Rekap Nilai**.
2. Pilih **Kelas** dan **Periode Ajaran**.
3. Tabel menampilkan matriks:
   - Baris: nama santri
   - Kolom: tugas dan ujian
   - Sel: nilai
4. Tanda khusus menunjukkan nilai yang berasal dari **input manual** (tanpa
   berkas).

Gunakan halaman ini untuk melihat siswa yang belum memiliki nilai atau
membandingkan hasil antar kegiatan.

### 7.7 Mengisi rapor

> Catatan rapor hanya dapat **disimpan** oleh **wali kelas** atau **admin**.
> Guru yang hanya mengajar mapel tetap bisa membuka halaman rapor dan melihat
> rekap kelas, tetapi penyimpanan catatan akan ditolak sistem. Jika Anda bukan
> wali kelas, sampaikan catatan kepada wali kelas.

1. Buka **Rapor**.
2. Pilih **Kelas**.
3. Pilih **Santri**.
4. Isi:
   - **Ranking kelas** (opsional)
   - **Nilai kedisiplinan** (0–100)
   - **Nilai kemandirian** (0–100)
   - **Tingkah laku/perilaku**
   - **Prestasi/capaian**
   - **Catatan & nasihat wali kelas**
5. Klik **Simpan Catatan Rapor**.

Untuk melihat ringkasan seluruh kelas:
1. Klik **Lihat Rekap**.
2. Sistem menampilkan rekap rapor kelas untuk periode aktif.

**Yang perlu diketahui:**
- Nilai per mata pelajaran dihitung otomatis dari rata-rata ujian dan tugas.
- Catatan sikap diisi manual oleh **wali kelas** (atau admin).
- Rapor dapat dilihat dan dicetak oleh santri dan wali.

### 7.8 Profil dan keamanan

Guru dapat mengubah username, email, dan password dari **Profil Pengguna**.
Pastikan nomor HP/WhatsApp dan email aktif karena dipakai untuk login dan
notifikasi.

---

## 8. Panduan Admin Akademik & Super Admin

Bagian ini berlaku untuk **Super Admin**, **Admin Akademik**, dan **Guru Admin**
(guru dengan badge **Admin**). Beberapa menu khusus keuangan hanya bisa
dioperasikan oleh **Admin Keuangan** dan **Super Admin**.

### 8.1 Ringkasan tugas admin

| Area | Menu |
| --- | --- |
| Pendaftaran | Verifikasi Pendaftar, Biaya PPDB |
| Data sekolah | Kelola Siswa, Kelola Guru, Kelola Kelas, Mata Pelajaran, Periode Ajaran, Kenaikan Kelas |
| Akademik | Absensi, Ujian, Tugas, Materi, Rekap Nilai, Rapor |
| Keuangan | Biaya PPDB; operasional menu Keuangan hanya untuk Admin Keuangan & Super Admin |
| Akun | Kelola Akun Keuangan |
| Sistem | Email Outbox |

### 8.2 Verifikasi pendaftaran santri baru

1. Buka **Verifikasi Pendaftar**.
2. Gunakan pencarian atau filter status untuk menemukan pendaftar.
3. Klik **Periksa Berkas** pada baris pendaftar.
4. Periksa:
   - Data calon santri & orang tua/wali
   - Dokumen (KK, akta, pas foto, dokumen tambahan)
   - Bukti transfer dan nominal
   - Status konfirmasi kontak wali
5. Jika perlu, klik **Cetak / Download PDF** untuk mencetak formulir.
6. Jika berkas belum lengkap/pembayaran belum masuk:
   - Klik **Kirim Pengingat WhatsApp** untuk mengingatkan wali.
   - Status pendaftaran tidak berubah; pengingat hanya mengirim pesan.
7. Untuk menolak:
   - Klik **Tolak Pendaftaran**.
   - Isi **alasan penolakan** (wajib).
   - Konfirmasi. Alasan akan tampil di halaman cek status.
8. Untuk menerima:
   - Pastikan bukti pembayaran sudah ada.
   - Jika pendaftar belum memilih kelas, pilih **Kelas Tujuan** terlebih dahulu
     (opsional, tetapi disarankan).
   - Klik **Terima Santri & Terbitkan Akun**.
   - Konfirmasi.

**Yang terjadi setelah "Terima":**
- Akun wali dan santri dibuat otomatis.
- Kredensial dikirim ke WhatsApp/email wali.
- Bukti transfer ditandai diterima.
- Dokumen disalin ke arsip berkas santri.
- Status pendaftaran menjadi **DITERIMA** dan tidak bisa diverifikasi ulang.

**Jika pengiriman kredensial gagal:**
- Sistem menampilkan peringatan.
- Sampaikan kredensial secara manual kepada wali.
- Jangan mengulang aksi "Terima" karena status sudah final.

**Konfirmasi kontak wali:**
- Panel kuning pada detail berkas menampilkan nomor WhatsApp wali.
- Hubungi wali (WhatsApp/telepon/datang langsung), lalu klik **Konfirmasi
  Kontak Wali**.
- Pilih metode: **WhatsApp**, **Telepon**, atau **Langsung**.
- Isi catatan (mis. nomor yang dihubungi).
- Jejak konfirmasi tersimpan sebagai audit.
- Jika salah input, klik **Batalkan Konfirmasi** (selama status belum final).

> Konfirmasi kontak wali dicatat sebagai jejak audit dan sangat disarankan
> sebelum menerima pendaftaran. Penerimaan tetap membutuhkan bukti pembayaran
> yang valid.

### 8.3 Mengatur biaya PPDB

1. Buka **Biaya PPDB**.
2. **Biaya Pendaftaran per Jenjang**: isi
   - Biaya Pendaftaran
   - Uang Gedung
   - Sarpras
   - Total dihitung otomatis
3. Klik **Simpan** pada baris jenjang yang diubah.
4. **Rekening Tujuan & Kontak Konfirmasi**:
   - Nama Bank
   - No. Rekening
   - Atas Nama
   - Nomor WhatsApp (format `628xxxxxxxxxx`, tanpa tanda +)
   - Nama kontak WhatsApp
5. Simpan pengaturan.

**Penting:**
- Perubahan biaya hanya berlaku untuk **pendaftaran baru**.
- Pendaftaran yang sudah dibuat tetap memakai nominal saat mendaftar.
- Rekening dan kontak WA ditampilkan pada instruksi pembayaran pendaftar.

### 8.4 Mengelola data siswa

**Mencari siswa**
1. Buka **Kelola Siswa**.
2. Gunakan pencarian nama/email/NISN.
3. Filter berdasarkan kelas, gender, atau **Tanpa Orang Tua** (siswa yang belum
   punya relasi wali).

**Menambah siswa lama**
1. Klik **Tambah Siswa Lama**.
2. Isi 5 langkah: **Data Santri**, **Orang Tua & Wali**, **Data Tambahan**,
   **Kelas Tujuan**, dan **Password**.
3. Simpan.
4. Catat password yang ditampilkan **sekali** (jika ada).
5. Sampaikan kredensial ke wali/santri.

**Menautkan orang tua**
1. Cari siswa → klik **Tautkan Orang Tua** (pada tampilan HP: **Tautkan Ortu**).
2. Cari orang tua yang sudah terdaftar, atau buat akun orang tua baru.
3. Simpan.

**Reset password**
1. Pada siswa, klik **Reset PW** (untuk siswa) atau **Reset PW** pada baris orang
   tua.
2. Konfirmasi.
3. Password baru ditampilkan **sekali**. Catat dan sampaikan dengan aman.

**Mengubah akun**
- Admin dapat mengubah **username, email, dan password** siswa/orang tua.
- Perubahan username/email memengaruhi cara login berikutnya.

**Menghapus siswa**
- Hapus permanen hanya untuk data yang benar-benar tidak diperlukan.
- Tindakan ini tidak dapat dibatalkan dan menghapus data terkait.

### 8.5 Mengelola guru

1. Buka **Kelola Guru**.
2. Klik **Tambah Guru**.
3. Isi nama, jenis kelamin, email dan/atau nomor HP, NIP, jabatan.
4. Centang **Jadikan Admin** jika guru perlu mengelola data sekolah.
5. Simpan.

Pada daftar guru, admin dapat:
- **Edit** data guru
- **Jadikan Admin / Cabut Admin**
- **Nonaktifkan** akun (tidak bisa login)
- **Aktifkan kembali**
- **Hapus permanen** (hati-hati)

Kredensial guru dikirim melalui WhatsApp/email. Guru wajib mengganti password
saat login pertama.

### 8.6 Mengelola jenjang dan kelas

1. Buka **Kelola Kelas**.

**Menambah jenjang**
1. Klik **Tambah Jenjang**.
2. Isi nama jenjang, urutan/tingkat, dan tarif SPP bulanan (opsional).
3. Simpan.

**Menambah kelas/rombel**
1. Klik **Tambah Kelas Rombel**.
2. Isi:
   - Nama kelas (mis. `8B`)
   - Jenjang
   - Kapasitas maksimal
   - Wali kelas
   - Jenis kelamin kelas: campuran / khusus Ikhwan / khusus Akhwat
3. Simpan.

**Mengelola pengajar**
1. Pada kartu kelas, klik **Kelola Pengajar**.
2. Klik **Tambah Pengajar**.
3. Pilih guru dan mata pelajaran.
4. Simpan.

**Yang perlu diperhatikan:**
- Kapasitas kelas memengaruhi ketersediaan saat pendaftaran.
- Kelas khusus Ikhwan/Akhwat hanya bisa diisi siswa dengan gender yang cocok.
- Wali kelas dan penugasan pengajar menentukan kelas mana yang muncul di akun
  guru.

### 8.7 Mengelola mata pelajaran

1. Buka **Mata Pelajaran**.
2. Klik **Tambah Mapel**.
3. Isi:
   - Kode mapel (huruf kapital, mis. `MTK`)
   - Nama mata pelajaran
   - Kelompok (opsional, mis. wajib/peminatan)
   - Jenjang terkait (opsional)
   - Khusus gender (opsional)
4. Simpan.

Gunakan pencarian untuk menemukan mapel. Mapel bisa diedit atau dihapus, tetapi
hati-hati jika sudah dipakai di tugas/ujian.

### 8.8 Mengelola periode ajaran

1. Buka **Periode Ajaran**.
2. Klik **Tambah Periode Ajaran**.
3. Isi:
   - Nama periode (mis. `Ganjil 2026/2027`)
   - Tahun ajaran
   - Semester (Ganjil/Genap)
   - Tanggal mulai dan selesai
   - Tanggal rapor akhir semester (opsional)
4. Centang **Aktifkan periode ini** jika ini periode yang sedang berjalan.
5. Simpan.

**Penting:**
- Hanya **satu periode** yang aktif pada satu waktu.
- Periode aktif menjadi default untuk absensi, ujian, tugas, materi, dan rapor.
- Mengaktifkan periode baru otomatis menonaktifkan periode lain.
- Gunakan tombol **Aktifkan / Nonaktifkan** untuk berpindah periode.

### 8.9 Kenaikan kelas

Fitur ini memindahkan santri secara massal ke kelas berikutnya pada pergantian
tahun ajaran.

1. Buka **Kenaikan Kelas**.
2. Pilih **Kelas Asal**.
3. Pilih **Periode Ajaran Tujuan**.
4. Sistem menampilkan daftar santri dan kelas tujuan yang disarankan:
   - **Naik Kelas** — ke tingkat berikutnya dalam jenjang yang sama.
   - **Lulus** — dari kelas terakhir jenjang, lanjut ke jenjang berikutnya.
5. Periksa dan ubah **Kelas Tujuan** per santri bila perlu.
6. Klik **Proses Promosi (N Santri)**.
7. Konfirmasi.

**Sebelum memproses:**
- Pastikan kelas tujuan sudah dibuat.
- Pastikan periode tujuan sudah dibuat.
- Periksa santri yang tidak ingin dipromosikan (kosongkan kelas tujuannya).
- Proses ini mengubah data kelas santri. Lakukan setelah data tahun ajaran baru
  siap.

Kelas pada jenjang tertinggi tidak memiliki kelas tujuan promosi. Santri di
kelas tersebut tidak dapat diproses di fitur ini.

### 8.10 Mengelola akun admin keuangan

1. Buka **Kelola Akun Keuangan**.
2. Klik **Tambah Admin Keuangan**.
3. Isi nama dan email.
4. Simpan.
5. Admin keuangan menerima password acak lewat email dan wajib menggantinya.

Admin juga dapat mengedit, menonaktifkan, dan mengaktifkan kembali akun.

### 8.11 Email Outbox

Menu **Email Outbox** menampilkan **riwayat email lama** beserta statusnya:
- Menunggu
- Terkirim
- Gagal

Fitur yang tersedia:
- Filter status
- Muat ulang
- Kirim ulang email yang gagal

> Email baru tidak lagi masuk ke antrean ini; email baru dikirim langsung oleh
> sistem. Halaman ini berguna untuk memeriksa riwayat dan mengirim ulang email
> lama yang gagal.

### 8.12 Fitur akademik

Admin dapat menggunakan seluruh fitur akademik seperti guru (absensi, tugas,
ujian, materi, rekap nilai, rapor) untuk **semua kelas**. Ikuti langkah-langkah
pada [Panduan Guru](#7-panduan-guru).

### 8.13 Keuangan

Operasional keuangan sehari-hari dijalankan oleh **Admin Keuangan**. **Super
Admin** juga dapat membuka **Keuangan** dan seluruh tabnya. **Admin Akademik**
tetap dapat mengatur **Biaya PPDB**, tetapi tindakan di dalam menu Keuangan
(verifikasi pembayaran, generate SPP, kasir, laporan) dibatasi untuk Admin
Keuangan dan Super Admin. Menu **Keuangan** mungkin terlihat di sidebar Admin
Akademik, tetapi operasinya akan ditolak — gunakan akun Admin Keuangan/Super
Admin untuk urusan tersebut. Lihat
[Panduan Admin Keuangan](#9-panduan-admin-keuangan).

---

## 9. Panduan Admin Keuangan

Admin Keuangan bertanggung jawab atas tagihan SPP, verifikasi pembayaran,
pencatatan kas, dan laporan keuangan.

### 9.1 Menu Admin Keuangan

| Menu | Fungsi |
| --- | --- |
| **Kelola Keuangan** | Verifikasi pembayaran, generate SPP, potongan, rekap, kasir, laporan |
| **Tagihan Siswa** | Melihat tagihan dan riwayat pembayaran per siswa |
| **Daftar Siswa** | Daftar siswa dengan filter jenjang/kelas |
| **Biaya PPDB** | Mengatur biaya pendaftaran, rekening, dan kontak WA |
| **Email Outbox** | Riwayat email lama |
| **Profil** | Ubah username/email/password |

### 9.2 Verifikasi pembayaran SPP

1. Buka **Kelola Keuangan** → tab **Verifikasi Pembayaran**.
2. Daftar menampilkan pembayaran yang menunggu verifikasi:
   - Nama santri, kelas, jenjang
   - Tagihan (bulan/tahun)
   - Metode bayar dan nominal
   - Waktu unggah
   - Tautan bukti transfer
3. Klik **Buka Foto Bukti Transfer** untuk memeriksa.
4. Cocokkan:
   - Nama pengirim
   - Nominal dengan tagihan
   - Tanggal transfer
   - Rekening tujuan
5. Klik **Konfirmasi Lunas** jika valid — tagihan menjadi lunas, atau dibayar
   sebagian bila total pembayaran yang tercatat kurang dari nominal tagihan.  
6. Klik **Tolak** jika bukti tidak valid — tagihan kembali menunggu pembayaran
   ulang.

> Tombol tolak memakai alasan standar (bukti tidak valid/kurang). Pastikan Anda
> sudah memeriksa bukti sebelum menolak.

Gunakan **Refresh** untuk memuat antrean terbaru.

### 9.3 Generate SPP massal

1. Buka **Kelola Keuangan** → tab **Generate SPP Massal**.
2. Atur **Tarif SPP per Jenjang** jika belum:
   - Isi nominal, klik **Simpan**.
   - Nilai `0` menghapus tarif.
3. Pilih **Bulan dan Tahun** tagihan.
4. Isi **Nominal default** (dipakai bila jenjang tidak punya tarif).
5. Pilih **Jenjang** tertentu atau biarkan semua.
6. Klik **Terbitkan Tagihan SPP (bulan)**.
7. Periksa ringkasan hasil:
   - Jumlah siswa terproses
   - Jumlah dilewati (sudah punya tagihan)
   - Laporan per jenjang
8. Sistem juga mengirim notifikasi WhatsApp ke wali (jika dikonfigurasi).

**Penting:**
- Tagihan yang sudah ada untuk bulan yang sama akan dilewati.
- Pastikan tarif dan periode benar sebelum generate.
- Generate ulang aman: tidak membuat tagihan ganda.

### 9.4 Potongan SPP (tagihan khusus)

Gunakan untuk beasiswa, keringanan, atau tagihan dengan nominal berbeda.

1. Buka **Kelola Keuangan** → tab **Potongan SPP**.
2. Pilih bulan dan tahun.
3. Filter jenjang/kelas atau cari nama santri.
4. Pilih santri (bisa lebih dari satu).
5. Isi nominal khusus per santri, atau isi nominal untuk semua yang dipilih.
6. Pilih opsi:
   - **Simpan sebagai SPP khusus berkelanjutan** — nominal potongan disimpan ke
     data santri dan dipakai pada generate massal berikutnya.
   - **Kirim email pemberitahuan ke siswa & orang tua/wali**.
7. Klik **Terbitkan Tagihan Potongan**.
8. Periksa hasil.

### 9.5 Rekap kelas/jenjang

1. Buka **Kelola Keuangan** → tab **Rekap Kelas/Jenjang**.
2. Pilih tampilan **per kelas** atau **per jenjang**.
3. Pilih bulan (opsional).
4. Lihat:
   - Jumlah siswa
   - Total tagihan
   - Total lunas
   - Total nunggak
   - Persentase kepatuhan

Warna menunjukkan tingkat kepatuhan: tinggi, sedang, atau rendah.

### 9.6 Kasir dan transaksi

1. Buka **Kelola Keuangan** → tab **Kasir & Transaksi**.

**Pembayaran tunai/manual (tanpa upload bukti):**
1. Isi **Tagihan ID**, nominal, metode (Tunai/Transfer/QRIS), dan catatan.
2. Klik tombol centang untuk menyimpan.
3. Status tagihan diperbarui sesuai nominal.

**Pencatatan kas non-SPP:**
1. Pilih **Tipe**: Pemasukan atau Pengeluaran.
2. Pilih **Kategori**.
3. Isi nominal dan keterangan.
4. Klik tombol **+** untuk menyimpan.

**Membatalkan transaksi:**
1. Klik ikon batal pada transaksi.
2. Isi alasan pembatalan (minimal 5 karakter).
3. Konfirmasi.

> Transaksi yang dibatalkan tetap tercatat dengan status `DIBATALKAN` beserta
> alasannya, sehingga riwayat kas tetap dapat diaudit.

### 9.7 Laporan arus kas dan tunggakan

1. Buka **Kelola Keuangan** → tab **Laporan Arus Kas**.
2. Pilih bulan dan tahun.
3. Lihat ringkasan:
   - Total pemasukan (SPP + lain)
   - SPP menunggu verifikasi
   - Total pengeluaran
   - Saldo bersih
4. Daftar transaksi ditampilkan di bawah ringkasan.
5. Bagian tunggakan menampilkan:
   - Tunggakan murni (belum dibayar sama sekali)
   - Dibayar sebagian
   - Jumlah yang menunggu verifikasi

**Membatalkan tagihan:**
1. Pada daftar tunggakan, pilih tagihan.
2. Klik batal, isi alasan (minimal 5 karakter), lalu konfirmasi.
3. Tagihan berubah menjadi `DIBATALKAN`.

### 9.8 Melihat tagihan per siswa

1. Buka **Tagihan Siswa**.
2. Gunakan panel **Pilih Santri**:
   - Filter jenjang
   - Filter kelas
   - Cari nama
3. Pilih santri.
4. Lihat daftar tagihan, status, total terbayar, sisa tunggakan, dan riwayat
   pembayaran.

Admin keuangan **tidak mengunggah bukti** di halaman ini; unggahan bukti
dilakukan wali. Gunakan tab **Verifikasi Pembayaran** untuk menyetujui bukti yang
masuk.

### 9.9 Melihat daftar siswa

1. Buka **Daftar Siswa**.
2. Filter jenjang/kelas.
3. Lihat nama, NISN/NIS, kelas, jenjang, dan status aktif.

Halaman ini hanya untuk melihat data; perubahan data siswa dilakukan oleh Admin
Akademik/Super Admin.

### 9.10 Biaya PPDB

Admin keuangan dapat mengatur biaya pendaftaran, rekening, dan kontak WhatsApp
PPDB. Ikuti langkah pada [Mengatur biaya PPDB](#83-mengatur-biaya-ppdb).

> Perubahan biaya hanya berlaku untuk pendaftaran baru.

---

## 10. Lampiran

### 10.1 Arti status pendaftaran

| Status | Arti | Tindakan berikutnya |
| --- | --- | --- |
| `MENUNGGU_PEMBAYARAN` | Pendaftaran dibuat, belum ada bukti transfer | Transfer, unggah bukti, lengkapi dokumen |
| `MENUNGGU_VERIFIKASI` | Bukti transfer sudah diunggah | Tunggu panitia; dokumen masih bisa dilengkapi |
| `SEDANG_DIPROSES` | Panitia sedang memproses penerimaan | Tunggu, jangan submit ulang |
| `DITERIMA` | Disetujui, akun sudah dibuat | Login dengan kredensial yang dikirim |
| `DITOLAK` | Ditolak, ada alasan | Baca alasan, perbaiki, unggah ulang bukti bila perlu |

### 10.2 Arti status tagihan SPP

| Status | Arti |
| --- | --- |
| `BELUM_BAYAR` | Belum ada pembayaran |
| `MENUNGGU_VERIFIKASI` | Bukti sudah diunggah, menunggu admin |
| `DIBAYAR_SEBAGIAN` | Pembayaran sebagian |
| `SUDAH_BAYAR` | Lunas |
| `TERLAMBAT` | Lewat jatuh tempo |
| `DIBATALKAN` | Dibatalkan admin |

### 10.3 Arti status tugas

| Status | Arti |
| --- | --- |
| `BELUM_DIKUMPULKAN` | Santri belum mengirim |
| `TEPAT_WAKTU` | Dikirim sebelum deadline |
| `TERLAMBAT` | Dikirim setelah deadline |
| `DINILAI` | Sudah dinilai guru |

### 10.4 Arti status ujian & pengerjaan

| Status ujian | Arti |
| --- | --- |
| `DRAFT` | Ujian belum diterbitkan |
| `PUBLISHED` | Ujian terbit dan bisa dikerjakan |
| `SELESAI` | Waktu ujian sudah berakhir |

| Status pengerjaan | Arti |
| --- | --- |
| `SEDANG_MENGERJAKAN` | Santri sedang mengerjakan |
| `SELESAI` | Jawaban sudah dikumpulkan, menunggu penilaian |
| `DINILAI` | Jawaban sudah dinilai |

### 10.5 Format dan batas berkas

| Keperluan | Format | Batas |
| --- | --- | --- |
| Dokumen pendaftaran (publik) | JPG, JPEG, PNG, WEBP, PDF | Maks. 5 MB per berkas |
| Bukti transfer pendaftaran | JPG, JPEG, PNG, WEBP, PDF | Maks. 5 MB |
| Bukti transfer SPP | Tautan URL (Google Drive/cloud) | Pastikan dapat dibuka |
| Berkas santri (dashboard wali) | JPG, JPEG, PNG, WEBP, PDF | Maks. 5 MB per berkas |
| Dokumen tambahan pendaftaran | JPG, JPEG, PNG, WEBP, PDF | Maks. 3 dokumen, 5 MB per berkas |

### 10.6 Checklist per peran

**Calon santri/wali**
- [ ] Data calon santri lengkap
- [ ] Data orang tua/wali dan kontak aktif
- [ ] KK, akta, pas foto siap
- [ ] Nomor pendaftaran disimpan
- [ ] Token akses disimpan
- [ ] Transfer sesuai total biaya
- [ ] Bukti transfer diunggah
- [ ] Status dipantau lewat cek pendaftaran

**Santri**
- [ ] Cek tugas dan ujian setiap hari
- [ ] Kumpulkan tugas sebelum deadline
- [ ] Kerjakan ujian sesuai jadwal
- [ ] Buka materi pelajaran
- [ ] Periksa nilai dan feedback
- [ ] Ganti password awal

**Wali**
- [ ] Pilih anak yang dipantau
- [ ] Cek absensi, tugas, dan ujian secara berkala
- [ ] Bayar SPP sebelum jatuh tempo
- [ ] Simpan bukti transfer
- [ ] Lengkapi berkas anak
- [ ] Periksa rapor tiap periode

**Guru**
- [ ] Isi absensi kelas hari ini
- [ ] Periksa pengumpulan tugas
- [ ] Nilai tugas dan esai ujian
- [ ] Unggah materi
- [ ] Isi catatan rapor (jika wali kelas)
- [ ] Pastikan kelas yang diampu sudah benar

**Admin**
- [ ] Periksa antrean pendaftaran
- [ ] Konfirmasi kontak wali
- [ ] Proses penerimaan/penolakan
- [ ] Perbarui biaya PPDB bila berubah
- [ ] Kelola akun guru/siswa/admin keuangan
- [ ] Siapkan periode ajaran baru
- [ ] Proses kenaikan kelas di akhir tahun

**Admin keuangan**
- [ ] Verifikasi bukti pembayaran masuk
- [ ] Generate tagihan SPP bulanan
- [ ] Catat pembayaran tunai
- [ ] Periksa tunggakan
- [ ] Periksa laporan arus kas
- [ ] Catat pengeluaran dengan benar

### 10.7 Pertanyaan yang sering muncul (FAQ)

**Saya sudah mendaftar, tapi belum bisa login. Kenapa?**
Akun login baru dibuat setelah pendaftaran **DITERIMA**. Sebelum itu, pantau
status lewat **Cek Status Pendaftaran** memakai nomor pendaftaran.

**Saya kehilangan token akses. Apa yang harus dilakukan?**
Token tidak bisa dilihat ulang. Coba pulihkan lewat token lanjutkan draft. Jika
tidak ada, hubungi panitia untuk verifikasi identitas.

**Nomor pendaftaran saya tidak ditemukan.**
Periksa kembali penulisan nomor (contoh format `REG-2026-00001`). Jika tetap
tidak ditemukan, hubungi panitia.

**Bukti transfer saya ditolak. Apa artinya?**
Bukti tidak sesuai (nominal, nama pengirim, atau gambar tidak jelas). Perbaiki
lalu unggah ulang. Jika sudah lewat batas unggah, hubungi panitia.

**Saya sudah transfer tetapi status masih MENUNGGU_PEMBAYARAN.**
Kemungkinan bukti transfer belum diunggah. Transfer saja tidak mengubah status;
bukti harus diunggah.

**Kredensial akun tidak masuk ke WhatsApp/email.**
Hubungi panitia/admin. Mereka dapat menyampaikan kredensial secara manual.
Jangan meminta pendaftaran diterima ulang.

**Mengapa email santri berakhiran `@sekolah.internal`?**
Itu email khusus login yang dibuat sistem. Santri bisa menggantinya dengan email
sendiri lewat **Profil Pengguna**.

**Saya punya dua anak. Apakah perlu dua akun wali?**
Tidak. Satu akun wali bisa terhubung ke beberapa anak. Gunakan pemilih anak di
dashboard.

**Saya guru, tetapi kelas saya tidak muncul.**
Pastikan admin sudah menugaskan Anda sebagai wali kelas atau pengajar mapel di
kelas tersebut. Hubungi admin.

**Nilai ujian saya belum keluar.**
Nilai pilihan ganda otomatis, tetapi esai harus dikoreksi guru. Tunggu hingga
guru menyelesaikan penilaian.

**Bisakah saya mengerjakan ujian dua kali?**
Tidak. Ujian yang sudah dikumpulkan tidak dapat diulang.

**Tugas saya sudah dinilai, tetapi saya ingin memperbaiki.**
Perbaikan hanya bisa dilakukan sebelum tugas dinilai. Setelah dinilai, hubungi
guru bila ada keberatan.

**Mengapa tombol unggah bukti SPP hilang?**
Status tagihan sudah berubah (mis. **MENUNGGU_VERIFIKASI**, **DIBAYAR_SEBAGIAN**,
**SUDAH_BAYAR**, atau **DIBATALKAN**). Tidak perlu mengunggah lagi kecuali
pembayaran ditolak atau tagihan dibuka kembali oleh admin.

**Apakah data saya aman?**
Akses dibatasi per peran. Santri hanya melihat datanya sendiri, wali hanya
melihat anaknya, dan guru hanya kelas yang diampu. Jangan bagikan password/token
kepada siapa pun.

**Saya lupa password dan email saya tidak aktif.**
Santri/wali: minta admin mereset password. Guru/admin: hubungi pengelola sistem.

**Mengapa saya dialihkan ke halaman "Akses Ditolak"?**
Akun Anda tidak memiliki izin untuk halaman tersebut. Gunakan menu yang tersedia
sesuai peran, atau hubungi admin jika merasa seharusnya berhak.

### 10.8 Tips penggunaan sehari-hari

- **Simpan alamat website** di browser agar cepat dibuka.
- **Perbarui kontak** di Profil Pengguna jika nomor HP/email berubah.
- **Gunakan tombol salin** pada nomor rekening agar tidak salah transfer.
- **Kerjakan ujian dengan koneksi stabil** dan jangan menutup browser saat timer
  berjalan.
- **Cek status pendaftaran** secara berkala daripada menebak-nebak.
- **Untuk sekolah:** biasakan menutup antrean pendaftaran dan memverifikasi
  setiap hari agar wali tidak menunggu lama.

### 10.9 Keamanan dan privasi

- Password bersifat pribadi. Petugas sekolah tidak akan meminta password Anda.
- Token akses pendaftaran setara kunci: siapa pun yang memilikinya bisa
  mengunggah berkas untuk pendaftaran tersebut.
- Halaman cek status hanya menampilkan nama yang disamarkan dan tidak
  menampilkan alamat, nomor HP, email, atau tautan berkas.
- Bukti pembayaran dan dokumen disimpan di penyimpanan terbatas; tautan
  sementara dibuat saat dibutuhkan.
- Segera laporkan jika melihat data yang bukan milik Anda atau aktivitas mencurigakan.

### 10.10 Butuh bantuan?

Hubungi salah satu pihak berikut sesuai kebutuhan:

| Kebutuhan | Hubungi |
| --- | --- |
| Pendaftaran, token, verifikasi berkas | Panitia PPDB / Admin Akademik |
| Akun santri/wali, tautkan orang tua, reset password | Admin Akademik |
| Akun guru, penugasan kelas | Admin Akademik / Super Admin / Guru Admin |
| Tagihan SPP, bukti pembayaran, keringanan | Admin Keuangan |
| Akun admin keuangan | Super Admin / Admin Akademik |
| Akun Super Admin/Admin Akademik, masalah sistem | Pengelola sistem/IT sekolah |

Saat menghubungi bantuan, siapkan:
- Nama lengkap
- Peran akun (santri/wali/guru/admin)
- Nomor pendaftaran (jika terkait pendaftaran)
- Tangkapan layar pesan kesalahan (jika ada)

---

*Dokumen ini dibuat untuk membantu pengguna memahami alur aplikasi. Untuk
panduan teknis pemasangan, pengembangan, dan konfigurasi server, lihat
`README.md` dan dokumen di folder `docs/`.*
