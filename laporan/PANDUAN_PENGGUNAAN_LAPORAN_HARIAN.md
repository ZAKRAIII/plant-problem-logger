# Panduan Penggunaan Fitur Auto-Generate Laporan Harian

Dokumen ini adalah panduan operasional untuk menggunakan tab **📄 Laporan Harian** pada aplikasi **Plant Problem Logger**. Fitur ini dirancang dengan prinsip **1 Input Terpadu → 3 Output Sekaligus**, yaitu:
1. **`Kondisi Harian RDF Plant Rorotan - [YYYY-MM-DD].docx`** (2 halaman — Laporan Eksekutif kepada Kepala Dinas LH).
2. **`LAPORAN HARIAN KINERJA - [YYYY-MM-DD].docx`** (5 halaman — Laporan Kinerja Per Jalur Line 1, Line 2, dan Line 3).
3. **Teks Laporan Eksekutif WhatsApp** (siap salin / kirim langsung ke Kepala Dinas LH atau grup pimpinan).

---

## 1. Persiapan Awal (Setup Sekali Saja oleh Admin)

### A. Migrasi Database Supabase
1. Buka **Supabase Dashboard → SQL Editor**.
2. Salin seluruh isi file [sql/13_daily_reports_schema.sql](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/sql/13_daily_reports_schema.sql) lalu klik **Run**.
3. Migrasi ini menambahkan:
   - Kolom `estimasi_normal` dan `perlu_eskalasi` pada `problem_logs`.
   - Tabel `scada_daily_telemetry` (rekor suhu puncak harian `T1`, `T2`, `T3`).
   - Tabel `daily_plant_reports` (penyimpanan *Draft* & *Final* laporan harian di cloud).

> [!NOTE]
> Jika migrasi SQL belum dijalankan, fitur tetap dapat digunakan menggunakan penyimpanan lokal (`localStorage` / `scada-server.js`), namun **SQL wajib dijalankan** agar *Draft* laporan tersinkron antar HP dan PC.

### B. Pengaturan Hak Akses (Permit User)
1. Login sebagai **Admin**, lalu buka tab **Manajemen User**.
2. Pada form **Tambah User** atau **Edit User**, centang izin **`Kelola & Generate Laporan Harian`** (`manage_reports`).
3. Simpan perubahan. Akun yang diberi izin (mis. Pengawas, QC Lab, HSE) akan otomatis melihat tab **📄 Laporan Harian**.

### C. Pengecekan Master Pejabat & Konstanta Plant
1. Buka tab **📄 Laporan Harian**, lalu klik tombol **`⚙️ Pejabat & Konstanta`**.
2. Periksa nama, jabatan, dan NIP pejabat penandatangan:
   - **Disusun oleh (Plant Manager RDF Rorotan):** `Rufidi Chandra`
   - **Diperiksa oleh (Pengawas RDF Rorotan):** `Muhammad Andika Firmansyah` (`NIP 199208062019031019`)
   - **Mengetahui (Kepala Sudin LH Jakarta Timur):** `Julius Monangta` (`NIP 198309212001121001`)
3. Periksa konstanta rancangan (`2 shift × 8 jam = 16 jam/hari`, `833` ton/hari/Line, `±2.500` ton/hari, `56` ton/jam, `1.250` bale kapasitas gudang).

---

## 2. Alur Kerja Harian Multi-Tim

### 1. Teknisi (Sepanjang Shift — Tab *Log Problem*)
- Catat problem mesin seperti biasa.
- Jika problem masih **Open** atau berdampak ke jadwal operasi, isi 2 kolom opsional berikut:
  - **Perkiraan Kembali Normal / ETA:** mis. `Besok 08:00` atau `23 Nov 2026`.
  - **Perlu Eskalasi Pimpinan?:** pilih `Ya — Perlu Eskalasi` jika butuh perhatian khusus pimpinan.

### 2. Admin / Kalibrasi (Bila Perlu — Tab *Dashboard*)
- Pastikan data Timbangan & SCADA tersinkron serta patokan **Kalibrasi Bunker** dan **Gudang Produk RDF** sudah sesuai kondisi lapangan.

### 3. Tim QC Lab (Seksi 4 — Tab *Laporan Harian* & Panel *Dashboard*)
1. **Otomatis dari Google Sheet:** Saat membuka tab **📄 Laporan Harian** atau klik **`↻ Tarik dari Google Sheet Lab`**, sistem otomatis menarik 5 titik **Moisture (%)** dari Google Sheet Lab QC berdasarkan **`Tanggal Sampling`** (dengan *Inlet Rotary Dryer* mengutamakan **`Secondary Shredder`**, lalu fallback ke `Ecostar` jika kosong) serta **Moisture Baler**.
2. Jika hasil lab hari H belum diinput ke Google Sheet atau perlu koreksi, Anda tetap bisa mengetik langsung di tabel Seksi 4.
3. Di bawah tabel Seksi 4 tersedia pratinjau **Ringkasan Kualitas LHU & Komposisi Bale** beserta tombol **`+ Sisipkan ke Catatan Lain`** jika ingin memasukkannya ke laporan.
4. Untuk memantau tren historis **Kalor, Ash, Sizing, Klorin, Merkuri, Efektivitas Pengeringan, & Komposisi Fisik Bale**, buka panel **🧪 Kualitas LHU & Komposisi Bale RDF (Lab QC)** di tab **Dashboard**.
5. Klik **`💾 Simpan Laporan`** (biarkan status **Draft**).

### 4. Tim HSE / Lingkungan (Seksi 5 — Tab *Laporan Harian*)
1. Klik tombol **`📋 Salin Kondisi H-1`** untuk menyalin data kebersihan, pengendalian kebauan, dan K3 dari laporan hari sebelumnya.
2. Buka **Seksi 5**, lalu perbarui hanya poin yang berubah hari ini (mis. *Material Tercecer*, *Negative Pressure*, *Kondisi K3*, atau *Keluhan Warga*).
3. Klik **`💾 Simpan Laporan`**.

### 5. Pengawas / Plant Manager (Finalisasi & Export)
1. Pilih **Tanggal Laporan** dan sesuaikan **Rentang Jam Cut-off** (mis. `08.00 – 24.00 21 Desember 2026`).
2. Klik **`🔄 Tarik & Hitung Otomatis`** untuk menarik data terbaru Bale, Sesi Operasi, Downtime, Timbangan, Bunker, Gudang, dan Suhu Puncak `T1–T3`.
3. Tinjau **Seksi 1–3**. Jika ada angka lapangan yang perlu disesuaikan, ketik langsung di kolomnya (kotak akan berubah warna kuning sebagai penanda *override*).
4. Lengkapi **Seksi 6 (Pengendalian, Proyeksi 24–72 Jam, Arahan Kadis & Kesimpulan)**:
   - Pilih status **Proyeksi 24 Jam** dan **Proyeksi 48–72 Jam** (`AMAN` / `PERLU PENGENDALIAN` / `BERISIKO`) beserta keterangannya.
   - Isi **Target Pengolahan Hari Berikutnya**, **Hal yang Memerlukan Arahan Kepala Dinas** (default `NIHIL`), dan 4 kata kunci **Kesimpulan**.
5. Ubah **Status Dokumen** menjadi **`Final (Siap Lapor)`**, lalu klik **`💾 Simpan Laporan`**.
6. Klik tombol output yang dibutuhkan:
   - **`📄 Download Kondisi Harian (.docx)`**
   - **`📑 Download Laporan Kinerja (.docx)`**
   - **`💬 Preview & Copy WA Kadis`**

---

## 3. Referensi Cepat Tombol & Fitur Khusus

| Tombol / Fitur | Fungsi |
| :--- | :--- |
| **`🔄 Tarik & Hitung Otomatis`** | Mengisi ulang seluruh angka sistem (Timbangan, Bale, Jam Operasi, Downtime, Rumus Efektif/Performa, Bunker, Gudang, Suhu Puncak `T1–T3`, Moisture Lab, dan Gangguan). |
| **`↺ Reset Override`** | Menghapus seluruh koreksi manual (kotak kuning) dan mengembalikan semua angka ke hasil perhitungan otomatis sistem. |
| **`📋 Salin Kondisi H-1`** | Menyalin isian HSE, Kebersihan, Kebauan, K3, Status Bunker/Off-taker, Proyeksi, dan Pejabat dari laporan terdekat dalam 7 hari terakhir. |
| **`⚙️ Pejabat & Konstanta`** | Membuka/menutup panel pengaturan nama & NIP 3 pejabat penandatangan serta konstanta rancangan plant. |
| **`💾 Simpan Laporan`** | Menyimpan Draft/Final ke database Supabase (`• Cloud`) dan penyimpanan lokal (`• Lokal`). |
| **`↻ Tarik dari Google Sheet Lab`** | Menarik ulang data terbaru dari Google Sheet Lab QC (`Raw Data RDF` & `Komposisi RDF`) untuk `Tanggal Sampling` yang dipilih. |
| **`+ Sisipkan ke Catatan Lain`** | Menyisipkan ringkasan Kualitas LHU (`Kalor`, `Ash`, `Sizing`) dan Komposisi Fisik Bale ke kolom `Catatan Lain Operasional`. |
| **`📊 Toggle Grafik Lab` / `↻ Sync Sheet Lab`** | Tombol di panel **Dashboard → Kualitas LHU & Komposisi Bale RDF** untuk menampilkan/menyembunyikan 3 grafik lab dan menyinkronkan ulang Google Sheet. |

### Aturan Otomatis Format `.docx`
- **Kotak Kuning (*Override Manual*):** Setiap angka otomatis yang Anda ubah manual akan ditandai border/latar kuning agar tidak tertimpa saat klik *Tarik Otomatis*.
- **Format Nilai Nol (`0`):** Saat plant atau suatu Line tidak beroperasi, nilai `0` otomatis diformat menjadi `-`, `- ton`, `- Jam`, atau `Tidak dioperasikan` sesuai standar template resmi.
- **Format Coret (*Strikethrough*) Proyeksi:** Pada `LAPORAN HARIAN KINERJA.docx`, dua opsi yang tidak dipilih pada `AMAN / PERLU PENGENDALIAN / BERISIKO` otomatis dicoret sesuai format asli template.
- **Kolom Dinamis `Moisture Line 3`:** Pada Tabel `F.1 Kadar Air (Moisture) %` di `LAPORAN HARIAN KINERJA.docx`, kolom `Moisture Line 3` otomatis ditambahkan bila `Line 3` memiliki data uji lab pada tanggal laporan.

---

## 4. Troubleshooting / Tanya Jawab Umum (FAQ)

- **Tab `📄 Laporan Harian` tidak muncul di akun saya:**
  Pastikan Anda sudah login sebagai **Admin** atau akun Anda sudah diberi izin **`Kelola & Generate Laporan Harian`** oleh Admin di tab **Manajemen User**.
- **Suhu `T1 / T2 / T3` atau data Timbangan bernilai `0` / `-`:**
  Pastikan `scada-server.js` sedang berjalan di PC server agar scraper SCADA & Timbangan aktif. Jika sedang offline, Anda tetap dapat mengetikkan angka suhu puncak dan timbangan secara manual di form.
- **Draft yang disimpan di PC tidak muncul saat dibuka di HP:**
  Periksa teks status di sebelah tombol simpan. Jika tertulis `• Lokal` (bukan `• Cloud`), artinya migrasi [sql/13_daily_reports_schema.sql](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/sql/13_daily_reports_schema.sql) belum dijalankan di Supabase.
- **Tombol Download `.docx` gagal saat baru membuka halaman:**
  Pastikan koneksi internet aktif saat memuat halaman agar library `JSZip` dari CDN termuat dengan sempurna, lalu refresh halaman.
- **Data Moisture / LHU hari ini belum muncul di Laporan Harian atau Dashboard:**
  Uji oven lab di Google Sheet umumnya memiliki jeda H+1 (`Tanggal Analisa` = besok). Sistem mencocokkan berdasarkan **`Tanggal Sampling`** agar sebanding dengan data produksi. Anda dapat mengecek data mentah yang ditarik sistem melalui **Tab Dev → Dataset `Lab Kualitas & Moisture RDF (GSheet)`** atau **`Komposisi Fisik Bale RDF (GSheet)`**.
