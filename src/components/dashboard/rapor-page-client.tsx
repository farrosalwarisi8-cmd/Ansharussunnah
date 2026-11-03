"use client"

import * as React from "react"
import { useDashboard } from "@/components/dashboard/dashboard-context"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { ChildSelector } from "@/components/dashboard/child-selector"
import { Role } from "@/lib/roles"
import { Button } from "@/components/ui/button"
import { Printer } from "lucide-react"
import dynamic from "next/dynamic"

// Dynamic import memecah bundle per role. SSR aktif agar tampilan langsung muncul.
const GuruRaporView = dynamic(
  () => import("@/components/dashboard/rapor-guru-view").then((m) => m.GuruRaporView)
)
const SiswaOrangTuaRaporView = dynamic(
  () => import("@/components/dashboard/rapor-siswa-view").then((m) => m.SiswaOrangTuaRaporView)
)

export default function RaporPage() {
  const { user, selectedChild } = useDashboard()

  const isTeacher = user.role === Role.GURU || user.role === Role.SUPER_ADMIN || user.role === Role.ADMIN_AKADEMIK
  const isParent = user.role === Role.ORANG_TUA

  const cetakTemplate = React.useCallback(() => {
    // Pemicu global agar view yang sedang tampil menjalankan cetakan
    // template rapornya (bukan cetak tampilan layar yang kosong).
    window.dispatchEvent(new CustomEvent("rapor:cetak"))
  }, [])

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <DashboardHeader
        title={isTeacher ? "Manajemen Rapor Santri" : "Rapor Hasil Belajar Digital"}
        subtitle={
          isTeacher
            ? "Input catatan wali kelas, tinjau rekapitulasi nilai komprehensif, dan finalisasi rapor santri."
            : "Laporan capaian akademik, hafalan Al-Qur'an, dan pembinaan akhlak santri."
        }
        action={
          <Button
            type="button"
            onClick={cetakTemplate}
            variant="outline"
            className="rounded-xl min-h-[44px] text-xs font-bold"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Cetak / Download PDF
          </Button>
        }
      />

      {isParent && <ChildSelector />}

      {isTeacher && <GuruRaporView />}
      {!isTeacher && <SiswaOrangTuaRaporView isParent={isParent} selectedChild={selectedChild} />}
    </div>
  )
}
