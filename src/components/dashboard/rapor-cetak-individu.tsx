// src/components/dashboard/rapor-cetak-individu.tsx
//
// Cetakan rapor perorangan satu santri. Bagian baku hanya kop sekolah di
// atas dan blok tanda tangan di bawah. Isi tabel nilai fleksibel mengikuti
// daftar mapel dari web (dinamis, diurutkan abjad), tanpa template 17 mapel.
// Kalau belum ada nilai, tabel tetap tampil dengan kolom Angka/Huruf/Rata
// dikosongkan. Angka resmi = nilaiAkhirMapelAdj (rata-rata UAS + Harian/MID
// + pengkatrolan), huruf dan terbilang dihitung otomatis, rata-rata kelas
// dihitung otomatis dari rekap kelas periode itu.

"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { angkaKeTerbilang } from "@/lib/terbilang"

export interface NilaiCetakMapel {
  mataPelajaran: string
  angka: number | null
}

export interface RaporCetakData {
  nama: string
  kelas: string
  jenjang?: string
  nisn?: string | null
  semester?: string
  tahunAjaran?: string
  periodeNama?: string
  tanggalRapor?: string | null
  nilai: NilaiCetakMapel[]
  daftarMapel?: string[]
  rataKelasPerMapel?: Record<string, number>
  jumlahTotal?: number
  kehadiran?: {
    total: number
    hadir: number
    sakit: number
    izin: number
    alpha: number
  }
  kepribadian?: {
    kelakuan?: string | null
    kerajinan?: string | null
    kerapian?: string | null
  }
  ketidakhadiranKet?: {
    sakit?: string | null
    izin?: string | null
    tanpaKeterangan?: string | null
  }
  catatanWali?: string | null
  ekstra?: Array<{ nama: string; nilai?: string | null }>
  peringkat?: number | null
  totalSiswa?: number
  waliKelasNama?: string | null
  kepalaNama?: string | null
}

function formatTanggalID(tanggal?: string | null): string {
  if (!tanggal) return "-"
  try {
    return new Date(tanggal).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  } catch {
    return "-"
  }
}

const sel = {
  page: {
    width: "210mm",
    minHeight: "297mm",
    margin: "0 auto",
    background: "#fff",
    color: "#111",
    fontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: "12px",
    lineHeight: 1.45,
    padding: "14mm 15mm",
  } as React.CSSProperties,
  kopWrap: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    borderBottom: "3px double #111",
    paddingBottom: "10px",
    marginBottom: "12px",
  } as React.CSSProperties,
  kopJudul: {
    fontSize: "17px",
    fontWeight: 900,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    margin: 0,
  } as React.CSSProperties,
  kopSub: {
    fontSize: "11px",
    margin: "2px 0 0",
  } as React.CSSProperties,
  identitas: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "2px 24px",
    marginBottom: "10px",
    fontSize: "12px",
  } as React.CSSProperties,
  tabel: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "12px",
  } as React.CSSProperties,
  th: {
    border: "1px solid #111",
    padding: "5px 6px",
    fontWeight: 700,
    textAlign: "center",
    background: "#f3f3f3",
  } as React.CSSProperties,
  td: {
    border: "1px solid #111",
    padding: "4px 6px",
    verticalAlign: "top",
  } as React.CSSProperties,
  tdTengah: {
    border: "1px solid #111",
    padding: "4px 6px",
    verticalAlign: "top",
    textAlign: "center",
  } as React.CSSProperties,
  judulBlok: {
    fontSize: "12px",
    fontWeight: 800,
    margin: "12px 0 5px",
    textTransform: "uppercase",
    letterSpacing: "0.03em",
  } as React.CSSProperties,
  ttdWrap: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "24px",
    marginTop: "14px",
    fontSize: "12px",
  } as React.CSSProperties,
}

export function RaporCetakIndividu({ data }: { data: RaporCetakData | null }) {
  const [diBody, setDiBody] = React.useState(false)
  React.useEffect(() => {
    setDiBody(true)
    return () => setDiBody(false)
  }, [])
  if (!data || !diBody) return null

  // Mode fleksibel: isi tabel mengikuti daftar mapel dari web apa adanya.
  // Kop di atas dan tanda tangan di bawah tetap baku seperti rapor kertas.
  // Bila nilai kosong, pakai daftarMapel dari server agar baris mapel tetap
  // tampil dan kolom nilai dikosongkan (tidak polosan).
  const nilaiGabung = data.daftarMapel?.length
    ? [
        ...data.nilai,
        ...data.daftarMapel
          .filter(
            (nama) =>
              !data.nilai.some(
                (m) => m.mataPelajaran.toLowerCase() === nama.toLowerCase()
              )
          )
          .map((mataPelajaran) => ({ mataPelajaran, angka: null })),
      ]
    : data.nilai
  const barisNilai = [...nilaiGabung].sort((a, b) =>
    a.mataPelajaran.localeCompare(b.mataPelajaran, "id-ID")
  )
  const adaAngka = barisNilai.some((m) => m.angka !== null)
  const jumlah = adaAngka
    ? (data.jumlahTotal ??
      barisNilai.reduce((a, m) => a + Number(m.angka || 0), 0))
    : null
  const formatAngka = (angka: number | null) =>
    angka === null ? "" : Number(angka).toFixed(0)
  const formatHuruf = (angka: number | null) =>
    angka === null ? "" : angkaKeTerbilang(angka)

  // Portal ke body agar tidak ikut disembunyikan oleh .screen-app
  // (display:none pada ancestor membuat seluruh isi tidak tercetak).
  return createPortal(
    <div className="print-only">
      <div style={sel.page}>
        <div style={sel.kopWrap}>
          {/* img biasa agar logo pasti ikut tercetak; next/image menunda render */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/anshorussunnah-logo.webp"
            alt="Logo Anshorussunnah"
            width={58}
            height={58}
            style={{ objectFit: "contain", display: "block" }}
          />
          <div style={{ textAlign: "center", flex: 1 }}>
            <p style={sel.kopJudul}>Laporan Penilaian Hasil Belajar</p>
            <p style={{ ...sel.kopJudul, fontSize: "15px" }}>
              Ma&apos;had Anshorussunnah Al Islamy Mantingan
            </p>
            <p style={sel.kopSub}>
              Ngrancang RT 3/6 Mantingan, Mantingan, Ngawi, Jawa Timur • NPSN 5120210103
            </p>
          </div>
          <div style={{ width: 58 }} />
        </div>

        <div style={sel.identitas}>
          <div>Nama&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: <strong>{data.nama}</strong></div>
          <div>Semester&nbsp;: <strong>{data.semester || "-"}</strong></div>
          <div>Kelas&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: <strong>{data.kelas}</strong></div>
          <div>Tahun Ajaran: <strong>{data.tahunAjaran || "-"}</strong></div>
        </div>

        <table style={sel.tabel}>
          <thead>
            <tr>
              <th style={{ ...sel.th, width: "32px" }}>No</th>
              <th style={sel.th}>Mata Pelajaran</th>
              <th style={{ ...sel.th, width: "64px" }}>Angka</th>
              <th style={sel.th}>Huruf</th>
              <th style={{ ...sel.th, width: "90px" }}>Nilai Rata-rata Kelas</th>
            </tr>
          </thead>
          <tbody>
            {barisNilai.map((m, i) => (
              <tr key={`${m.mataPelajaran}-${i}`}>
                <td style={sel.tdTengah}>{i + 1}</td>
                <td style={sel.td}>{m.mataPelajaran}</td>
                <td style={sel.tdTengah}>{formatAngka(m.angka)}</td>
                <td style={sel.td}>{formatHuruf(m.angka)}</td>
                <td style={sel.tdTengah}>
                  {m.angka !== null && data.rataKelasPerMapel?.[m.mataPelajaran] != null
                    ? Number(data.rataKelasPerMapel[m.mataPelajaran]).toFixed(1)
                    : ""}
                </td>
              </tr>
            ))}
            <tr>
              <td style={sel.tdTengah} colSpan={2}><strong>Jumlah</strong></td>
              <td style={sel.tdTengah}><strong>{jumlah ?? ""}</strong></td>
              <td style={sel.td}><strong>{jumlah === null ? "" : angkaKeTerbilang(Math.round(jumlah))}</strong></td>
              <td style={sel.tdTengah}>-</td>
            </tr>
          </tbody>
        </table>

        <h3 style={sel.judulBlok}>Kepribadian</h3>
        <table style={sel.tabel}>
          <tbody>
            <tr>
              <td style={{ ...sel.tdTengah, width: "32px" }}>1</td>
              <td style={sel.td}>Kelakuan</td>
              <td style={sel.td}>{data.kepribadian?.kelakuan || ""}</td>
            </tr>
            <tr>
              <td style={sel.tdTengah}>2</td>
              <td style={sel.td}>Kerajinan</td>
              <td style={sel.td}>{data.kepribadian?.kerajinan || ""}</td>
            </tr>
            <tr>
              <td style={sel.tdTengah}>3</td>
              <td style={sel.td}>Kerapian</td>
              <td style={sel.td}>{data.kepribadian?.kerapian || ""}</td>
            </tr>
          </tbody>
        </table>

        <h3 style={sel.judulBlok}>Ketidakhadiran</h3>
        <table style={sel.tabel}>
          <tbody>
            <tr>
              <td style={{ ...sel.tdTengah, width: "32px" }}>1</td>
              <td style={sel.td}>Sakit</td>
              <td style={sel.td}>
                {data.ketidakhadiranKet?.sakit ?? (data.kehadiran ? `${data.kehadiran.sakit} hari` : "")}
              </td>
            </tr>
            <tr>
              <td style={sel.tdTengah}>2</td>
              <td style={sel.td}>Izin</td>
              <td style={sel.td}>
                {data.ketidakhadiranKet?.izin ?? (data.kehadiran ? `${data.kehadiran.izin} hari` : "")}
              </td>
            </tr>
            <tr>
              <td style={sel.tdTengah}>3</td>
              <td style={sel.td}>Tanpa Keterangan</td>
              <td style={sel.td}>
                {data.ketidakhadiranKet?.tanpaKeterangan ??
                  (data.kehadiran ? `${data.kehadiran.alpha} hari` : "")}
              </td>
            </tr>
          </tbody>
        </table>

        <h3 style={sel.judulBlok}>Catatan Untuk Orang Tua / Wali</h3>
        <div style={{ border: "1px solid #111", minHeight: "64px", padding: "6px" }}>
          {data.catatanWali || ""}
        </div>

        <h3 style={sel.judulBlok}>Kegiatan Ekstra Kurikuler</h3>
        <table style={sel.tabel}>
          <tbody>
            {[0, 1, 2].map((i) => {
              const e = data.ekstra?.[i]
              return (
                <tr key={i}>
                  <td style={{ ...sel.tdTengah, width: "32px" }}>{i + 1}</td>
                  <td style={sel.td}>{e?.nama || ""}</td>
                  <td style={{ ...sel.tdTengah, width: "120px" }}>{e?.nilai || ""}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <p style={{ marginTop: "10px" }}>
          Peringkat Kelas Ke : <strong>{data.peringkat ?? ""}</strong>
          {data.totalSiswa ? ` Dari ${data.totalSiswa} Siswa` : " Dari .... Siswa"}
        </p>

        <div style={sel.ttdWrap}>
          <div style={{ textAlign: "center" }}>
            <p>Diberikan Di : Ngawi</p>
            <p>Tanggal : {formatTanggalID(data.tanggalRapor)}</p>
            <p style={{ marginTop: "8px" }}>Orang Tua / Wali</p>
            <p style={{ marginTop: "56px" }}>( ............................ )</p>
          </div>
          <div style={{ textAlign: "center" }}>
            <p>&nbsp;</p>
            <p>&nbsp;</p>
            <p style={{ marginTop: "8px" }}>Wali Kelas</p>
            <p style={{ marginTop: "56px" }}>( {data.waliKelasNama || "............................"} )</p>
          </div>
        </div>
        <div style={{ textAlign: "center", marginTop: "10px" }}>
          <p>Mengesahkan,</p>
          <p>Kepala Ma&apos;had Anshorussunnah Al Islamy</p>
          <p style={{ marginTop: "56px" }}>( {data.kepalaNama || "Ustadz Zainul Arifin"} )</p>
        </div>

        <p style={{ marginTop: "8px", fontSize: "10px", color: "#333" }}>
          Predikat otomatis: A 90-100, B 80-89, C 70-79, D 60-69, E di bawah 60.
        </p>
      </div>
    </div>,
    document.body
  )
}
