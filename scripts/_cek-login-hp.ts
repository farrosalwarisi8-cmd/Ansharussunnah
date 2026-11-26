import * as dotenv from "dotenv"
dotenv.config({ path: ".env.local" })
dotenv.config({ path: ".env" })
import { PrismaClient } from "@prisma/client"

const p = new PrismaClient()

function mask(v: string | null | undefined): string {
  const d = String(v ?? "").replace(/\D/g, "")
  if (!d) return "(kosong)"
  if (d.length <= 4) return "****"
  return `${d.slice(0, 4)}****${d.slice(-2)}`
}

function likePhone(v: string | null | undefined): boolean {
  const s = String(v ?? "").trim()
  return /^(62|0)8\d{7,13}$/.test(s)
}

async function main() {
  const users = await p.user.findMany({
    where: { deleted_at: null },
    select: {
      role: true,
      username: true,
      email: true,
      orangTua: { select: { noHp: true } },
      guru: { select: { noHp: true } },
      siswa: { select: { noHpSiswa: true } },
    },
  })

  const perRole: Record<
    string,
    {
      total: number
      usernameBerupaHp: number
      profilHpTerisi: number
      profilHpKosong: number
      jalurHp: number
      contohUsername: string[]
    }
  > = {}

  for (const u of users) {
    const r = (perRole[u.role] ??= {
      total: 0,
      usernameBerupaHp: 0,
      profilHpTerisi: 0,
      profilHpKosong: 0,
      jalurHp: 0,
      contohUsername: [],
    })
    r.total++

    const hpProfil = u.orangTua?.noHp ?? u.guru?.noHp ?? u.siswa?.noHpSiswa
    if (hpProfil) r.profilHpTerisi++
    else r.profilHpKosong++

    const unameHp = likePhone(u.username)
    if (unameHp) {
      r.usernameBerupaHp++
      if (r.contohUsername.length < 3) r.contohUsername.push(mask(u.username))
    }

    if (hpProfil || unameHp) r.jalurHp++
  }

  const contohEmail = users
    .filter((u) => u.role === "ORANG_TUA")
    .slice(0, 3)
    .map((u) => u.email.replace(/(.).*(@.*)/, "$1***$2"))

  console.log(JSON.stringify({ perRole, contohEmailWali: contohEmail }, null, 2))
}

main()
  .catch((e) => {
    console.error("GAGAL:", e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => p.$disconnect())
