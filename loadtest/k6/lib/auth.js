// loadtest/k6/lib/auth.js
//
// Login lewat Supabase Auth (GoTrue) lalu menanam cookie sesi yang kompatibel
// dengan @supabase/ssr di cookie jar k6.
//
// Format cookie (diverifikasi dari node_modules/@supabase/ssr):
//   nama  : sb-<project-ref>-auth-token
//   nilai : "base64-" + base64url(JSON.stringify(session))
//   >3180 karakter dipecah menjadi .0, .1, ...
//
// Alternatif paling andal: set __ENV.COOKIE dengan header Cookie hasil salin
// dari browser (DevTools > Network > Request Headers > Cookie). Mode ini
// melewati login Supabase.

import http from "k6/http"
import encoding from "k6/encoding"
import { check, fail } from "k6"

const MAX_CHUNK_SIZE = 3180

function projectRef() {
  // https://<ref>.supabase.co -> <ref>
  const host = new URL(__ENV.SUPABASE_URL).hostname
  return host.split(".")[0]
}

function setChunkedCookie(name, value) {
  const jar = http.cookieJar()
  const chunks = []
  let head = value
  let i = 0
  while (head.length > MAX_CHUNK_SIZE) {
    chunks.push({ name: `${name}.${i}`, value: head.slice(0, MAX_CHUNK_SIZE) })
    head = head.slice(MAX_CHUNK_SIZE)
    i += 1
  }
  chunks.push({ name: `${name}.${i}`, value: head })
  for (const c of chunks) jar.set(__ENV.BASE_URL, c.name, c.value)
}

export function installCookieFromEnv() {
  const raw = __ENV.COOKIE
  if (!raw) return false
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=")
    if (idx <= 0) continue
    const name = part.slice(0, idx).trim()
    const value = part.slice(idx + 1).trim()
    if (name) http.cookieJar().set(__ENV.BASE_URL, name, value)
  }
  return true
}

export function login(email, password) {
  const url = `${__ENV.SUPABASE_URL}/auth/v1/token?grant_type=password`
  const res = http.post(
    url,
    JSON.stringify({ email, password }),
    {
      headers: {
        apikey: __ENV.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      tags: { name: "supabase_login" },
    }
  )

  const ok = check(res, { "supabase login 200": (r) => r.status === 200 })
  if (!ok) {
    fail(`login gagal untuk ${email}: HTTP ${res.status} ${res.body}`)
  }

  const data = res.json()
  const session = {
    access_token: data.access_token,
    token_type: data.token_type,
    expires_in: data.expires_in,
    expires_at:
      data.expires_at || Math.floor(Date.now() / 1000) + data.expires_in,
    refresh_token: data.refresh_token,
    user: data.user,
  }

  const encoded =
    "base64-" + encoding.b64encode(JSON.stringify(session), "rawurl")
  setChunkedCookie(`sb-${projectRef()}-auth-token`, encoded)
  return session
}

export function pickEmail() {
  const list = (__ENV.TEST_EMAILS || __ENV.TEST_EMAIL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (list.length === 0) {
    fail("TEST_EMAIL atau TEST_EMAILS belum diset")
  }
  // Sebar VU ke akun berbeda agar tidak semua memakai satu sesi.
  return list[(__VU - 1) % list.length]
}
