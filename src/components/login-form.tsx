// src/components/login-form.tsx

"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { login } from "@/actions/auth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Lock, Mail, Eye, EyeOff } from "lucide-react"

/**
 * Validasi path redirect aman (anti open-redirect).
 * Hanya menerima path absolut internal yang diawali "/" (tapi bukan "//"
 * yang bisa diinterpretasikan sebagai protokol-relative / host eksternal).
 */
function isSafeRedirectPath(value: string | null): string | null {
  if (!value) return null
  if (!value.startsWith("/")) return null
  if (value.startsWith("//") || value.startsWith("/\\")) return null
  if (value.includes("\\")) return null
  if (value.startsWith("/login") || value.startsWith("/lupa-password")) return null
  return value
}

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectedFrom = searchParams.get("redirectedFrom")
  // State "sesi berakhir" — ditandai oleh dashboard layout saat sesi tidak
  // aktif. Hanya memengaruhi tampilan pesan, proses login tetap sama.
  const sesiBerakhir = searchParams.get("sesi") === "berakhir"
  const [showPassword, setShowPassword] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const formData = new FormData(e.currentTarget)
    const result = await login(formData)

    if (result.success) {
      // Check if user has multiple roles
      if (result.data?.hasMultipleRoles) {
        router.push("/pilih-role")
      } else {
        router.push(isSafeRedirectPath(redirectedFrom) || "/dashboard")
      }
      router.refresh()
    } else {
      setError(
        result.message ||
          "Gagal masuk. Periksa username/email/no. HP dan password Anda.",
      )
      setLoading(false)
    }
  }

  return (
    <>
      {(sesiBerakhir || redirectedFrom) && !error && (
        <div
          role="status"
          className="mb-5 flex animate-in items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 fade-in sm:text-sm"
        >
          <span className="shrink-0" aria-hidden="true">🔒</span>
          <span className="leading-relaxed">
            {sesiBerakhir
              ? "Sesi Anda telah berakhir. Silakan masuk kembali untuk melanjutkan."
              : "Silakan masuk untuk membuka halaman yang Anda minta."}
          </span>
        </div>
      )}

      {error && (
        <div className="mb-5 p-3.5 rounded-xl bg-rose-950/80 border border-rose-800 text-rose-200 text-xs sm:text-sm flex items-start gap-2.5 animate-in fade-in">
          <span className="shrink-0 text-rose-400">⚠️</span>
          <span className="leading-relaxed">{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email" className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Username, Email, atau No. HP
          </Label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <Input
              id="email"
              name="email"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              spellCheck={false}
              placeholder="username, email, atau 08xxxxxxxxxx"
              required
              className="pl-10 h-12 bg-slate-800/80 border-slate-700 text-white placeholder:text-slate-500 rounded-xl focus-visible:ring-yellow-500 text-base sm:text-sm"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Password
            </Label>
            <Link
              href="/lupa-password"
              className="text-xs text-yellow-400 hover:text-yellow-300 font-medium transition-colors"
            >
              Lupa password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              required
              className="pl-10 pr-11 h-12 bg-slate-800/80 border-slate-700 text-white placeholder:text-slate-500 rounded-xl focus-visible:ring-yellow-500 text-base sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-yellow-400 transition-colors"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-xl bg-yellow-500 hover:bg-yellow-500 text-white font-bold text-base shadow-lg shadow-yellow-800/50 transition-all active:scale-[0.99] mt-2"
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Sedang Masuk...
            </>
          ) : (
            "Masuk ke Dashboard"
          )}
        </Button>
      </form>

      {/* Quick Links Section */}
      <div className="mt-8 pt-6 border-t border-slate-700 text-center space-y-3">
        <p className="text-xs text-slate-400">
          Calon santri baru belum punya akun?
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
          <Link
            href="/pendaftaran"
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-yellow-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 min-h-[40px]"
          >
            Daftar Santri Baru
          </Link>
          <Link
            href="/cek-pendaftaran"
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 min-h-[40px]"
          >
            Cek Status Pendaftaran
          </Link>
        </div>
      </div>
    </>
  )
}