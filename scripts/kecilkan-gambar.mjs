// scripts/kecilkan-gambar.mjs — perkecil screenshot untuk pemeriksaan.
import sharp from "sharp"
import fs from "node:fs"

for (const nama of process.argv.slice(2)) {
  const keluar = nama.replace(/\.png$/, "-kecil.png")
  await sharp(nama).resize({ width: 820 }).jpeg({ quality: 70 }).toFile(keluar)
  console.log(`${keluar} (${Math.round(fs.statSync(keluar).size / 1024)} KB)`)
}
