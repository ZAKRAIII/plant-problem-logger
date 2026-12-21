# Daftar Kebutuhan Data Laporan Harian RDF Plant Rorotan

Dokumen ini berisi katalog lengkap seluruh data yang dibutuhkan untuk men-generate dua template laporan resmi yang ada di folder `laporan/template/`:
1. [Kondisi Harian RDF Plant Rorotan.docx](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/laporan/template/Kondisi%20Harian%20RDF%20Plant%20Rorotan.docx) — Laporan Eksekutif Harian kepada Kepala Dinas LH (2 halaman).
2. [LAPORAN HARIAN KINERJA.docx](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/laporan/template/LAPORAN%20HARIAN%20KINERJA.docx) — Laporan Harian Kinerja Per Jalur Line 1, Line 2, Line 3 (5 halaman).

> [!NOTE]
> Sekitar **85% data** pada `Kondisi Harian RDF Plant Rorotan.docx` merupakan ringkasan tingkat *plant* dari `LAPORAN HARIAN KINERJA.docx`. Keduanya dilayani dari **satu sumber data harian terpadu** di tab **📄 Laporan Harian** (`public/report.js`).
> Catatan struktur template: pada `LAPORAN HARIAN KINERJA.docx`, urutan abjad bagian melompat dari **Bagian F** langsung ke **Bagian H** (tidak ada Bagian G).

---

## Legenda Status Implementasi Aktual

| Status | Arti |
| :--- | :--- |
| `✅ OTOMATIS` | Data ditarik atau dihitung otomatis dari Supabase (`bale_daily_counters`, `production_sessions`, `problem_logs`, `timbangan_daily_summary`, `bunker_calibrations`, `scada_daily_telemetry`), scraper `scada-server.js` (`TT1–TT3`), Google Sheet Lab QC (`public/lab-sheets.js`), atau konstanta konfigurasi — seluruhnya mendukung *manual override*. |
| `🟡 OTOMATIS + CATATAN SUMBER` | Data sudah dihitung otomatis oleh sistem + bisa di-*override*, namun memiliki catatan dari sumber eksternal (mis. alokasi residu per line atau estimasi jumlah bale off-taker dari tonase). |
| `📝 FORM INPUT & SMART DEFAULT` | Data kualitatif / inspeksi lapangan yang sudah tersedia lengkap di UI Tab **📄 Laporan Harian**, memiliki nilai *Smart Default*, tombol **`📋 Salin Kondisi H-1`**, dan tersimpan di tabel `daily_plant_reports`. |
| `🔴 BELUM DIDEVELOP` | Belum ada sama sekali (**0 item** — seluruh 43 item yang sebelumnya belum ada kini sudah selesai diimplementasikan). |

---

## Ringkasan Statistik Kebutuhan Data (Kondisi Aktual)

| Kelompok Data | Total Item | ✅ Otomatis | 🟡 Otomatis + Catatan | 📝 Form & Smart Default | 🔴 Belum Didevelop |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 1. Metadata, Profil Plant & Penandatangan | 7 | 7 | 0 | 0 | 0 |
| 2. Status Eksekutif & Ringkasan Operasional Plant | 13 | 11 | 1 | 1 | 0 |
| 3. Kinerja Per Jalur (Matriks Line 1–3) | 14 | 13 | 1 | 0 | 0 |
| 4. Gangguan dan Hambatan Utama | 8 | 7 | 0 | 1 | 0 |
| 5. Kondisi Bunker, Gudang & Pengiriman Off-taker | 12 | 4 | 1 | 7 | 0 |
| 6. Uji Kualitas Kadar Air (Moisture Multi-Titik) | 5 | 5 | 0 | 0 | 0 |
| 7. Kebersihan, Lingkungan, Kebauan & K3 | 18 | 0 | 0 | 18 | 0 |
| 8. Pengendalian, Proyeksi, Arahan & Kesimpulan | 7 | 0 | 0 | 7 | 0 |
| **Total Keseluruhan** | **84** | **47** | **3** | **34** | **0** |

---

## 1. Metadata Laporan, Profil Plant & Pejabat Penandatangan

| No | Nama Data | Deskripsi & Format | Lokasi di Template | Status | Sumber Aktual di Aplikasi |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | **Hari & Tanggal Laporan** | Format Indonesia (`Minggu, 22 November 2026` / `Minggu/22 November 2026`). Mengikuti aturan *Production Day* (`07:00–06:59 WIB`). | Header `Kondisi Harian` & Tabel 1 `Laporan Kinerja` | `✅ OTOMATIS` | `getProdDateToday()` & `formatTanggalIndo()` di `public/report.js`. |
| 2 | **Rentang Jam Cut-off Data** | Jam batas pengambilan data laporan, mis. `08.00 – 24.00 22 November 2026 WIB`. | Header `Kondisi Harian` | `✅ OTOMATIS` | Default otomatis `08.00 – 24.00 [Tanggal]` pada `#rptCutoffJam` + bisa diedit. |
| 3 | **Waktu Operasional Rancangan** | Standar jam kerja rancangan plant: `2 shift × 8 jam = 16 jam/hari`. | Tabel 1 `Laporan Kinerja` | `✅ OTOMATIS` | Master konfigurasi `#rptConstWaktuOp` (tersimpan di `signatories_json`). |
| 4 | **Kapasitas Rancangan per Line** | Kapasitas desain per jalur pengolahan: `±833 ton/hari/Line`. | Tabel 1 & Bag. C No. 1 `Laporan Kinerja` | `✅ OTOMATIS` | Master konfigurasi `#rptConstKapDesain`. |
| 5 | **Total Kapasitas 3 Line** | Kapasitas desain total 3 jalur: `±2.500 ton/hari`. | Tabel 1 `Laporan Kinerja` | `✅ OTOMATIS` | Master konfigurasi `#rptConstTotalKap`. |
| 6 | **Target Kapasitas Olah per Jam** | Target laju olah per line: `±56 ton/jam` (pembagi perhitungan Performa). | Bag. C No. 2 `Laporan Kinerja` | `✅ OTOMATIS` | Master konfigurasi `#rptConstTargetOlah`. |
| 7 | **Data 3 Pejabat Penandatangan** | 1. **Disusun oleh** (Plant Manager: `Rufidi Chandra`)<br>2. **Diperiksa oleh** (Pengawas: `Muhammad Andika Firmansyah`, `NIP 199208062019031019`)<br>3. **Mengetahui** (Kepala Sudin LH Jaktim: `Julius Monangta`, `NIP 198309212001121001`) | Blok TTD `Kondisi Harian` & `Laporan Kinerja` | `✅ OTOMATIS` | Panel `⚙️ Pejabat & Konstanta` di Tab Laporan Harian (`signatories_json`). |

---

## 2. Status Eksekutif & Ringkasan Operasional Tingkat Plant

Digunakan pada **Header & Bagian 1 (`Kondisi Harian`)** serta **Bagian A & B (`Laporan Kinerja`)**.

| No | Nama Data | Deskripsi & Format | Status | Sumber Aktual di Aplikasi |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Status Operasi Plant Hari Ini** | `BEROPERASI` / `TIDAK BEROPERASI` (`Kondisi Harian`) dan `Stabil` / `Perlu perhatian` / `Terkendali` / `Berisiko` (Bag. A & H). | `✅ OTOMATIS` | Status operasi otomatis dari sesi/bale > 0 (`#rptStatusPlant`); penilaian eksekutif via `#rptStatusKeseluruhan`. |
| 2 | **Tren vs Hari Sebelumnya** | Perbandingan kinerja terhadap H-1 (naik/turun bale atau `-`). | `🟡 OTOMATIS + CATATAN SUMBER` | Otomatis menghitung selisih `bale_daily_counters` H vs H-1 (`#rptTrenH1`) + bisa ditambah narasi manual. |
| 3 | **Jalur Operasional** | Daftar Line yang beroperasi pada hari laporan (mis. `Line 1, Line 2` atau `-`). | `✅ OTOMATIS` | Otomatis dari `production_sessions` & `bale_daily_counters` (`#rptJalurOp`). |
| 4 | **Suplai Sampah Masuk (ton)** | Total tonase sampah masuk dari jembatan timbang (`ton`). | `✅ OTOMATIS` | `input_kg / 1000` baris `line = 'ALL'` di `timbangan_daily_summary` (`#rptSuplaiTon`). |
| 5 | **Jumlah Ritasi (rit)** | Total jumlah truk/ritasi sampah masuk (`rit`). | `✅ OTOMATIS` | `input_rit` baris `line = 'ALL'` di `timbangan_daily_summary` (`#rptRitasi`). |
| 6 | **Dwelling Time (menit)** | Rata-rata waktu tunggu/bongkar truk sampah (`menit`). | `✅ OTOMATIS` | `dwelling_min` di `timbangan_daily_summary` (`#rptDwelling`). |
| 7 | **Estimasi Sampah Diolah Total (ton)** | Estimasi total sampah yang terolah (`ton`). | `✅ OTOMATIS` | `(Total Bale × 0,8) ÷ 0,675` + opsi *manual override* (`#rptSampahDiolah`). |
| 8 | **Produksi Bale RDF Total (bale)** | Total akumulasi output bale RDF seluruh line (`bale`). | `✅ OTOMATIS` | `SUM(total_bale)` dari `bale_daily_counters` (`#rptTotalBale`). |
| 9 | **Estimasi Produksi RDF Total (ton)** | Konversi total bale ke tonase (`1 bale = 0,8 ton`). | `✅ OTOMATIS` | `Total Bale × 0,8 ton` (`#rptEstRdfTon`). |
| 10 | **Estimasi Tingkat Perolehan RDF / Yield (%)** | Rasio perolehan produk RDF terhadap sampah masuk/diolah (`%`). | `✅ OTOMATIS` | Kalkulasi otomatis di `computeAutoData()` (`#rptYieldPct`). |
| 11 | **Moisture RDF Ringkasan (%)** | Kadar air produk RDF ringkasan, mis. `30.39 % (Line 1)`. | `✅ OTOMATIS` | Auto-sync dari Google Sheet Lab QC (`Raw Data RDF`, posisi `Baler`) sesuai `Tanggal Sampling` (fallback rata-rata *Outlet Dryer 1 & 2*). |
| 12 | **Estimasi / Pengangkutan Residu Total (ton)** | Total residu yang diangkut/keluar (`ton`), mis. `150.08 ton`. | `✅ OTOMATIS` | `residu_out_kg / 1000` dari `timbangan_daily_summary` (`#rptResiduTon`). |
| 13 | **Catatan Lain Operasional** | Catatan bebas tambahan pada Bagian 1 `Kondisi Harian` (default `-`). | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptCatatanLain` + tombol **`+ Sisipkan ke Catatan Lain`** dari ringkasan LHU & Komposisi Bale. |

---

## 3. Kinerja Per Jalur: Matriks Line 1, Line 2, Line 3

Digunakan pada **Bagian C (`LAPORAN HARIAN KINERJA.docx`)** untuk kolom `Line 1`, `Line 2`, dan `Line 3` (item No. 1 & No. 2 adalah konstanta pada Kelompok 1).

| No | Parameter (Bagian C) | Deskripsi & Rumus | Status | Sumber Aktual di Aplikasi |
| :---: | :--- | :--- | :---: | :--- |
| 3 | **Waktu Operasi Tersedia** | Jam operasi tersedia per line, mis. `16 jam (2 Shift)`. | `✅ OTOMATIS` | Default `16 jam (2 Shift)` per line + bisa diubah di matriks Seksi 2. |
| 4 | **Waktu Operasi Aktual** | Total jam operasi bruto per line (`Jam`), atau `Tidak dioperasikan` jika 0. | `✅ OTOMATIS` | Total durasi `production_sessions` per line dalam jam. |
| 5 | **Waktu Henti (Downtime)** | Total jam henti akibat kendala yang menghambat produksi (`Jam`). | `✅ OTOMATIS` | `calcMergedDowntimeMinutes()` untuk `menghambat_produksi = true` per line. |
| 6 | **Waktu Efektif (`6 = 4 – 5`)** | Selisih waktu operasi aktual dikurangi waktu henti (`Jam`). | `✅ OTOMATIS` | Terhitung otomatis & live di `recalcDerivedUI()`. |
| 7 | **Estimasi Sampah yang Diolah** | Estimasi tonase sampah yang diolah per line (`ton`). | `✅ OTOMATIS` | `(Bale Line × 0,8) ÷ 0,675` per line + opsi *manual override*. |
| 8 | **Kapasitas Olah Aktual (`8 = 7 / 6`)** | Laju olah aktual per line (`ton/jam`). | `✅ OTOMATIS` | Rumus `Baris 7 ÷ Baris 6` terhitung otomatis di `recalcDerivedUI()`. |
| 9 | **Performa (`9 = 8 / 2`)** | Persentase performa kapasitas olah aktual terhadap target `56 ton/jam` (`%`). | `✅ OTOMATIS` | Rumus `(Baris 8 ÷ Target Olah) × 100%` terhitung otomatis di `recalcDerivedUI()`. |
| 10 | **Produksi Bale RDF** | Jumlah bale yang dihasilkan per line (`bale`). | `✅ OTOMATIS` | `bale_daily_counters` per line. |
| 11 | **Estimasi Produksi RDF** | Tonase RDF per line (`Bale Line × 0,8 ton`). | `✅ OTOMATIS` | `Bale Line × 0,8`. |
| 12 | **Estimasi Residu** | Tonase residu per line (`ton`). | `🟡 OTOMATIS + CATATAN SUMBER` | Timbangan mencatat residu total (`ALL`); dialokasikan proporsional terhadap sampah diolah per Line (atau ke Line 1 jika off) + bisa di-*override*. |
| 13 | **Moisture RDF** | Kadar air produk RDF per line (`%`). | `✅ OTOMATIS` | Auto-sync dari Google Sheet Lab QC (`Raw Data RDF`, posisi `Baler`) atau fallback rata-rata *Outlet Rotary Dryer 1 & 2*. |
| 14 | **Temperatur Pengeringan (Tertinggi)** | Suhu tertinggi harian untuk `T1`, `T2`, dan `T3` (`°C`) per line. | `✅ OTOMATIS` | `scada-server.js` mengekstrak `TT1`, `TT2`, dan `TT3`, menyimpan puncak harian ke `data/scada-daily-peaks.json` & Supabase `scada_daily_telemetry`. |
| 15 | **Gangguan Utama** | Ringkasan kendala utama per line. | `✅ OTOMATIS` | Diambil dari `problem_logs` per line. |
| 16 | **Kondisi** | Status akhir operasional/perbaikan per line (`Selesai` / `On Progress` / `-`). | `✅ OTOMATIS` | Otomatis dari status `problem_logs` & sesi produksi + bisa diedit di matriks. |

---

## 4. Gangguan dan Hambatan Utama

Digunakan pada **Bagian 3 (`Kondisi Harian`)** serta **Bagian A, Bagian D (Matriks Line 1–3), dan Bagian H (`Laporan Kinerja`)**.

| No | Nama Data | Deskripsi | Status | Sumber Aktual di Aplikasi |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Peralatan/Komponen yang Mengalami Gangguan** | Kode mesin dan nama equipment yang bermasalah. | `✅ OTOMATIS` | Kolom `kode` & `nama_equipment` di `problem_logs`. |
| 2 | **Jenis Gangguan / Uraian Kendala** | Kategori dan deskripsi kendala yang terjadi. | `✅ OTOMATIS` | Kolom `deskripsi_kendala` di `problem_logs`. |
| 3 | **Lama Gangguan (Jam)** | Durasi gangguan dalam satuan jam. | `✅ OTOMATIS` | `getEffectiveDurationMinutes()` di `problem_logs` dikonversi ke jam. |
| 4 | **Tindakan KSO/Asiana / Penanganan** | Langkah perbaikan yang dilakukan oleh tim teknisi/KSO. | `✅ OTOMATIS` | Kolom `deskripsi_kegiatan_perbaikan` di `problem_logs`. |
| 5 | **Status Penanganan** | Status penyelesaian kendala (`On Progress` / `Selesai`). | `✅ OTOMATIS` | Mapping dari status `Open` → `On Progress`, `Resolved` → `Selesai`. |
| 6 | **Dampak Gangguan** | Narasi dampak utama gangguan terhadap operasi plant. | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptDampakUtama` di Seksi 6 (default `-`, tersimpan di `proyeksi_eksekutif_json`). |
| 7 | **Perkiraan Kembali Normal (ETA)** | Estimasi waktu/tanggal peralatan kembali beroperasi normal. | `✅ OTOMATIS` | Kolom `estimasi_normal` di `problem_logs` (form tambah & edit log) + bisa diedit di matriks Seksi 2. |
| 8 | **Perlu Eskalasi (`Tidak` / `Ya`)** | Penanda apakah kendala memerlukan eskalasi ke pimpinan. | `✅ OTOMATIS` | Kolom `perlu_eskalasi` di `problem_logs` (form tambah & edit log) + bisa diedit di matriks Seksi 2. |

---

## 5. Kondisi Bunker, Gudang Produk, dan Pengiriman Off-taker

Digunakan pada **Bagian 2 (`Kondisi Harian`)** dan **Bagian E (`Laporan Kinerja`)**.

| No | Nama Data | Deskripsi & Format | Status | Sumber Aktual di Aplikasi |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Stok Sampah di Bunker (ton)** | Estimasi saldo sampah di bunker (`ton`). | `✅ OTOMATIS` | Dari `bunker_calibrations` + akumulasi input timbangan − estimasi sampah terolah (+ opsi *override*). |
| 2 | **Perkiraan Waktu Tinggal Sampah di Bunker (hari)** | Estimasi lama tinggal sampah di bunker (`hari`). | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptWaktuTinggalBunker` (default `-`). |
| 3 | **Status Bunker** | Status kondisi bunker (`Terkendali` / `Aman` / `Waspada` / `Penuh`). | `📝 FORM INPUT & SMART DEFAULT` | Select `#rptStatusBunker` (default `Terkendali`). |
| 4 | **Stok Produk RDF di Gudang (bale & ton)** | Jumlah stok RDF di gudang, mis. `81 bale / sekitar 75 ton`. | `✅ OTOMATIS` | Dari kalibrasi `GUDANG_RDF` + produksi bale − kirim timbangan RDF (+ opsi *override*). |
| 5 | **Kapasitas Gudang Produk (bale)** | Kapasitas maksimal gudang produk: `1.250 bale`. | `✅ OTOMATIS` | Master konfigurasi `#rptConstKapGudang` (default `1250`). |
| 6 | **Sisa Kapasitas Gudang Produk (bale & %)** | Rumus otomatis: `1.250 – stok_bale = sisa_bale (persen%)`. | `✅ OTOMATIS` | Terhitung otomatis & live di `recalcDerivedUI()` (`#rptSisaGudangPreview`). |
| 7 | **Status Gudang Produk** | Status kapasitas gudang (`Normal` / `Aman` / `Waspada` / `Penuh`). | `📝 FORM INPUT & SMART DEFAULT` | Select `#rptStatusGudang` (default `Normal`). |
| 8 | **RDF Diangkut Off-taker (bale & ton)** | Jumlah bale dan tonase RDF yang diangkut off-taker. | `🟡 OTOMATIS + CATATAN SUMBER` | Tonase otomatis dari `rdf_out_kg` Timbangan; jumlah `bale` diestimasi `ton ÷ 0,8` (+ bisa di-*override* sesuai surat jalan). |
| 9 | **Status Pengiriman ke Off-taker** | Status kelancaran pengiriman (`Stabil` / `Terhambat` / `Tidak Ada Pengiriman`). | `📝 FORM INPUT & SMART DEFAULT` | Select `#rptStatusOfftaker` (default `Stabil`). |
| 10 | **Kendala Pengiriman** | Uraian kendala pengiriman (default `Normal`). | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptKendalaOfftaker` (default `Normal`). |
| 11 | **Perkiraan Pengiriman Kembali Normal** | Estimasi normal kembali jika ada kendala (default `Normal`). | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptNormalOfftaker` (default `Normal`). |
| 12 | **Kondisi Aliran Material** | Status kelancaran aliran material plant (default `Normal`). | `📝 FORM INPUT & SMART DEFAULT` | Input `#rptAliranMaterial` (default `Normal`). |

---

## 6. Uji Kualitas Kadar Air / Moisture Multi-Titik (Bagian F.1)

Seluruh item pada kelompok ini berstatus **`✅ OTOMATIS`** (ditarik otomatis dari Google Sheet Lab QC tab `Raw Data RDF` berdasarkan **`Tanggal Sampling`**).

| No | Titik Sampling | Deskripsi & Mapping Google Sheet | Status |
| :---: | :--- | :--- | :---: |
| 1 | **Sampah masuk Compacting Dehydrator (%)** | `Sebelum Compacting` pada `Raw Data RDF` (per Line). | `✅ OTOMATIS` |
| 2 | **Keluaran Compacting Dehydrator (%)** | `Compacting` pada `Raw Data RDF` (per Line). | `✅ OTOMATIS` |
| 3 | **Inlet Rotary Dryer (%)** | Mengutamakan `Secondary Shredder`; jika kosong fallback ke `Ecostar`. | `✅ OTOMATIS` |
| 4 | **Outlet Rotary Dryer (produk RDF) - 1 (%)** | `Outlet Drum Dryer 1` pada `Raw Data RDF` (per Line). | `✅ OTOMATIS` |
| 5 | **Outlet Rotary Dryer (produk RDF) - 2 (%)** | `Outlet Drum Dryer 2` pada `Raw Data RDF` (per Line). | `✅ OTOMATIS` |

> [!TIP]
> Selain 5 titik Moisture di atas, Google Sheet Lab QC juga menyediakan data **Kualitas LHU** (`Kalor`, `Ash`, `Sizing`, `Klorin`, `Merkuri`) dan **Komposisi Fisik Bale** (`% Plastik`, `% Tekstil`, `% Organik`, `% Karet`, `% Lainnya` dari tab `Komposisi RDF`) yang tampil di **Dashboard** dan pratinjau **Seksi 4 Laporan Harian**.

---

## 7. Kebersihan, Lingkungan, Pengendalian Kebauan, dan K3

Digunakan pada **Bagian 4 (`Kondisi Harian`)** serta **Bagian F.2, F.3, F.4, dan F.5 (`Laporan Kinerja`)**. Seluruh 18 item tersedia di **Seksi 5 Tab 📄 Laporan Harian** (`📝 FORM INPUT & SMART DEFAULT`, mendukung **`📋 Salin Kondisi H-1`**).

1. **Kebersihan & Kondisi Area (F.2 & Bag. 4):** `Kondisi kebersihan plant` (`#rptKebersihanStatus`), `Narasi kebersihan area plant` (`#rptKebersihanNarasi`), `Material tercecer` (`#rptMaterialTercecer`), `Kondisi bunker` (`#rptKondisiBunkerArea`), `Kondisi gudang produk RDF` (`#rptKondisiGudangArea`), `Kondisi area residu` (`#rptKondisiResiduArea`) + `Keterangan pengangkutan residu` (`#rptKetResidu`), `Kondisi penyaluran lindi` (`#rptKondisiLindiArea`) + `Keterangan pengolahan lindi` (`#rptKetLindi`), `Kondisi akses/jalur kerja` (`#rptKondisiAkses`).
2. **Pengendalian Kebauan (F.3 & Bag. 4):** `Kondisi kebauan` (`#rptKondisiKebauan`), `Negative pressure area plant/bunker` (`#rptNegPressure`), `Ambang batas/design negative pressure` (`#rptConstAmbangNeg`), `Status Deodorizer` (`#rptStatusDeodorizer`), `Sistem pengendalian kebauan dan emisi` (`#rptSistemKebauan`), `Sumber kebauan dominan` (`#rptSumberKebauan`), `Tindakan pengendalian yang dilakukan` (`#rptTindakanKebauan`), `Hasil tindakan` (`#rptHasilKebauan`).
3. **K3, Kejadian & Tindak Lanjut (F.4, F.5 & Bag. 4):** `Kondisi K3 area kerja` (`#rptKondisiK3`), `Kejadian kecelakaan / insiden K3` (`#rptInsidenK3`), `Keluhan warga sekitar` (`#rptKeluhanWarga`), `Tindak lanjut kebersihan, lingkungan, dan K3` (`#rptTindakLanjutK3`).

---

## 8. Pengendalian, Risiko, Proyeksi 24–72 Jam, Arahan Kadis & Kesimpulan

Seluruh 7 item tersedia di **Seksi 6 Tab 📄 Laporan Harian** (`📝 FORM INPUT & SMART DEFAULT`, mendukung **`📋 Salin Kondisi H-1`**).

| No | Nama Data | Deskripsi & Aturan Format | Status |
| :---: | :--- | :--- | :---: |
| 1 | **Tindakan Pengendalian Hari Ini / Rencana Tindak Lanjut Pengendali** | Input `#rptTindakanDilakukan` & `#rptTindakanPengendalian`. | `📝 FORM INPUT & SMART DEFAULT` |
| 2 | **Risiko Utama yang Perlu Dikendalikan** | Input `#rptRisikoUtama`. | `📝 FORM INPUT & SMART DEFAULT` |
| 3 | **Proyeksi 24 Jam** | Select `#rptProyeksi24Status` (`AMAN` / `PERLU PENGENDALIAN` / `BERISIKO`) + `#rptProyeksi24Ket`. Generator `.docx` otomatis mencoret (`<w:strike/>`) 2 opsi yang tidak dipilih. | `📝 FORM INPUT & SMART DEFAULT` |
| 4 | **Proyeksi 48–72 Jam** | Select `#rptProyeksi48Status` + `#rptProyeksi48Ket` (juga otomatis menerapkan `<w:strike/>` pada 2 opsi yang tidak dipilih). | `📝 FORM INPUT & SMART DEFAULT` |
| 5 | **Target Pengolahan Hari Berikutnya** | Input `#rptTargetBesok`. | `📝 FORM INPUT & SMART DEFAULT` |
| 6 | **Hal yang Memerlukan Arahan Kepala Dinas** | Select `#rptPerluArahan` (`Tidak`/`Ya`) + input `#rptArahanKet` (default `NIHIL`). | `📝 FORM INPUT & SMART DEFAULT` |
| 7 | **Paragraf Kesimpulan Eksekutif** | 4 input status cetak tebal (`#rptKsmPlant`, `#rptKsmBunker`, `#rptKsmGudang`, `#rptKsmLingkungan`) + *live preview* `#rptKesimpulanPreview`. | `📝 FORM INPUT & SMART DEFAULT` |
