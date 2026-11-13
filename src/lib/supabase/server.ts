// src/lib/supabase/server.ts

import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { cookies } from "next/headers"
import { cache } from "react"
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/key"

export const createSupabaseServerClient = cache(async () => {
  const cookieStore = await cookies()
  const isProduction = process.env.NODE_ENV === "production"

  return createServerClient(
    getSupabaseUrl(),
    getSupabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, {
                ...options,
                httpOnly: true,
                sameSite: "lax",
                secure: isProduction,
                path: "/",
              })
            })
          } catch {
            // Diabaikan jika dipanggil dari Server Component (Read-only)
          }
        },
      },
    }
  )
})