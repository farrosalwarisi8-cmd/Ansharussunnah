// src/lib/supabase/key.ts

/**
 * Supabase menerbitkan kunci publik dengan dua nama env yang berbeda: nama baru
 * `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (sb_publishable_…) dan nama lama
 * `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Keduanya sama-sama kunci publik untuk browser,
 * jadi dibaca dari satu tempat agar tidak ada file yang ketinggalan nama env dan
 * berakhir dengan "Invalid API key".
 *
 * Kunci publishable dipakai lebih dulu karena itulah yang aktif saat ini; anon
 * key hanya cadangan untuk deployment lama yang belum mengganti nama env-nya.
 * Kedua nama harus ditulis utuh (bukan akses dinamis) supaya Next.js tetap bisa
 * meng-inline nilainya ke bundle browser.
 */
export function getSupabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  )
}

export function getSupabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || ""
}
