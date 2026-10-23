// src/test/setup-env.ts
//
// Unit test HARUS hermetik: tidak boleh ada panggilan keluar sungguhan ke
// gateway WhatsApp. Sebelum file ini ada, developer yang mengisi FONTE_TOKEN
// di `.env` lokal membuat test yang menyentuh alur notifikasi menunggu timeout
// provider (10 detik per test) — hasilnya "test gagal" padahal kodenya benar.
//
// Variabel dihapus (bukan diisi dummy) supaya `sendWhatsappViaProvider` berhenti
// lebih awal dengan pesan "FONNTE_TOKEN belum di-set", tanpa menyentuh jaringan.
// Test yang memang menguji provider (src/lib/whatsapp.test.ts) mengisi token
// sendiri di dalam test dan membersihkannya lagi setelah selesai.

delete process.env.FONNTE_TOKEN
delete process.env.FONNTE_API_URL
