// loadtest/k6/scenarios.js
//
// Skenario k6 untuk mengukur VPS (Next.js standalone + Prisma + Supabase).
// Satu skenario per eksekusi, dipilih lewat env SCENARIO:
//   login | dashboard | exam_start | exam_submit | tugas_submit
//
// Server Action Next.js dipanggil dengan protokol resmi:
//   POST <halaman>  Header: Next-Action: <action-id>
//   Content-Type: text/plain;charset=UTF-8
//   Body: JSON array argumen, mis. ["ujian-id"]
// Action ID berubah setiap build — salin dari DevTools (lihat README).
//
// Env wajib umum:
//   BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY,
//   TEST_EMAILS (dipisah koma) atau COOKIE, TEST_PASSWORD
// Env skenario:
//   dashboard    : VUS, DURATION, SLEEP
//   login        : VUS, DURATION
//   exam_start   : UJIAN_ID, ACTION_MULAI, EXAM_PAGE_PATH, VUS, ITERATIONS_PER_VU
//   exam_submit  : UJIAN_ID, ACTION_MULAI (opsional), ACTION_SUBMIT,
//                  EXAM_PAGE_PATH, JUMLAH_SOAL, VUS, ITERATIONS_PER_VU
//   tugas_submit : TUGAS_ID, ACTION_SUBMIT_TUGAS, TUGAS_PAGE_PATH,
//                  TUGAS_URL_FILE, VUS, ITERATIONS_PER_VU

import http from "k6/http"
import { check, sleep, fail } from "k6"
import { Trend, Rate } from "k6/metrics"
import { installCookieFromEnv, login as supabaseLogin, pickEmail } from "./lib/auth.js"

const SCENARIO = (__ENV.SCENARIO || "dashboard").toLowerCase()
const VUS = Number(__ENV.VUS || 10)
const DURATION = __ENV.DURATION || "2m"
const SLEEP = Number(__ENV.SLEEP || 0.5)

const actionDuration = new Trend("action_duration", true)
const actionFailed = new Rate("action_failed")

export const options = {
  scenarios: {},
  thresholds: {
    // Ambang awal; sesuaikan setelah baseline terukur.
    http_req_failed: ["rate<0.02"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
}

if (SCENARIO === "dashboard" || SCENARIO === "login") {
  options.scenarios[SCENARIO] = {
    executor: "constant-vus",
    vus: VUS,
    duration: DURATION,
    exec: SCENARIO,
  }
} else if (
  SCENARIO === "exam_start" ||
  SCENARIO === "exam_submit" ||
  SCENARIO === "tugas_submit"
) {
  options.scenarios[SCENARIO] = {
    executor: "per-vu-iterations",
    vus: VUS,
    iterations: Number(__ENV.ITERATIONS_PER_VU || 1),
    maxDuration: __ENV.MAX_DURATION || "15m",
    exec: SCENARIO,
  }
} else {
  throw new Error(`SCENARIO tidak dikenal: ${SCENARIO}`)
}

// Threshold khusus skenario action (Server Action mengembalikan HTTP 200 walau
// hasilnya gagal, jadi http_req_failed saja tidak cukup).
if (SCENARIO.startsWith("exam_") || SCENARIO === "tugas_submit") {
  options.thresholds.action_failed = ["rate<0.02"]
}

let sessionReady = false

function ensureSession() {
  if (sessionReady) return
  if (installCookieFromEnv()) {
    sessionReady = true
    return
  }
  supabaseLogin(pickEmail(), __ENV.TEST_PASSWORD)
  sessionReady = true
}

function requireEnv(name) {
  const value = __ENV[name]
  if (!value) fail(`${name} belum diset (lihat loadtest/README.md)`)
  return value
}

function baseUrl() {
  return (__ENV.BASE_URL || "").replace(/\/$/, "")
}

// Rate limit aplikasi memakai IP paling KANAN dari X-Forwarded-For. Bila
// menembak app LANGSUNG (bukan lewat Nginx), header ini bisa dipalsukan per VU
// agar tiap VU dihitung sebagai IP berbeda. Lewat Nginx, spoofing TIDAK efektif
// karena Nginx menambahkan IP asli di kanan. Lihat README.
function ipHeaders() {
  if (__ENV.SPOOF_IP !== "1") return {}
  const n = __VU - 1
  const a = Math.floor(n / 250) % 250
  const b = n % 250
  return { "X-Forwarded-For": `10.${a}.${b}.1` }
}

function postAction(path, actionId, args, name) {
  const base = baseUrl()
  const res = http.post(`${base}${path}`, JSON.stringify(args), {
    headers: {
      "Content-Type": "text/plain;charset=UTF-8",
      "Next-Action": actionId,
      Accept: "text/x-component",
      Origin: base,
      Referer: `${base}${path}`,
      ...ipHeaders(),
    },
    tags: { name },
  })

  // Server Action mengembalikan HTTP 200 walau hasilnya { success: false }
  // (mis. kena rate limit). Deteksi best-effort bila diminta.
  const bodyFailed =
    __ENV.CHECK_ACTION_RESULT === "1" &&
    typeof res.body === "string" &&
    res.body.includes('"success":false')
  const ok = res.status >= 200 && res.status < 400 && !bodyFailed
  actionFailed.add(!ok)
  actionDuration.add(res.timings.duration)
  check(res, { [`${name} sukses`]: () => ok })
  return res
}

export function login() {
  const email = pickEmail()
  const started = Date.now()
  supabaseLogin(email, __ENV.TEST_PASSWORD)
  actionDuration.add(Date.now() - started)

  const res = http.get(`${baseUrl()}/dashboard`, {
    headers: { ...ipHeaders() },
    tags: { name: "GET /dashboard (setelah login)" },
  })
  const ok = check(res, { "dashboard 200": (r) => r.status === 200 })
  actionFailed.add(!ok)
  sleep(SLEEP)
}

export function dashboard() {
  ensureSession()
  const res = http.get(`${baseUrl()}/dashboard`, {
    headers: { ...ipHeaders() },
    tags: { name: "GET /dashboard" },
  })
  check(res, { "dashboard 200": (r) => r.status === 200 })
  sleep(SLEEP)
}

export function exam_start() {
  ensureSession()
  const ujianId = requireEnv("UJIAN_ID")
  const page = __ENV.EXAM_PAGE_PATH || `/dashboard/ujian/${ujianId}/kerjakan`
  postAction(
    page,
    requireEnv("ACTION_MULAI"),
    [ujianId],
    "POST mulaiPengerjaanUjian"
  )
  sleep(SLEEP)
}

export function exam_submit() {
  ensureSession()
  const ujianId = requireEnv("UJIAN_ID")
  const page = __ENV.EXAM_PAGE_PATH || `/dashboard/ujian/${ujianId}/kerjakan`

  // Idempoten: bila sesi sudah ada, action mengembalikan sesi yang sama.
  if (__ENV.ACTION_MULAI) {
    postAction(
      page,
      __ENV.ACTION_MULAI,
      [ujianId],
      "POST mulaiPengerjaanUjian (pra-submit)"
    )
  }

  const jumlah = Number(__ENV.JUMLAH_SOAL || 30)
  const jawaban = []
  for (let i = 1; i <= jumlah; i += 1) {
    jawaban.push({
      soalId: `loadtest-soal-${i}`,
      opsiDipilihId: `loadtest-opsi-${i}`,
    })
  }

  postAction(
    page,
    requireEnv("ACTION_SUBMIT"),
    [{ ujianId, jawaban }],
    "POST submitPengerjaanUjian"
  )
  sleep(SLEEP)
}

export function tugas_submit() {
  ensureSession()
  const tugasId = requireEnv("TUGAS_ID")
  const page = __ENV.TUGAS_PAGE_PATH || `/dashboard/tugas/${tugasId}`
  postAction(
    page,
    requireEnv("ACTION_SUBMIT_TUGAS"),
    [
      {
        tugasId,
        urlFile: __ENV.TUGAS_URL_FILE || "https://example.com/loadtest.pdf",
        namaFile: "loadtest.pdf",
        ukuranFile: 1024,
      },
    ],
    "POST submitTugas"
  )
  sleep(SLEEP)
}
