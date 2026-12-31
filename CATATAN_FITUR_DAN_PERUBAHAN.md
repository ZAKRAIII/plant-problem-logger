# Dokumentasi Fitur & Perubahan — Commit `9bfd23d`

Dokumen ini menjelaskan tiga fitur/perubahan yang diterapkan dan di-push ke branch `main` pada commit **`9bfd23d`**.

---

## 1. Permit / Izin Fitur User Granular (21 Checkbox)

**File terkait:** [public/index.html](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/index.html), [public/app.js](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/app.js)

### Latar Belakang
Sebelumnya, form tambah user (`#newUserPermGroup`) dan edit user (`#editUserPermGroup`) di [public/index.html](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/index.html) sempat kembali ke versi lama (7 checkbox) akibat tertimpa pada commit `8cb2fc8`, meskipun logika `USER_PERMITS` dan `hasGuestPermit` di [public/app.js](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/app.js) sudah mendukung 19 izin granular.

### Perubahan
- Mengembalikan **19 checkbox izin fitur** pada modal **Tambah User** dan **Edit User**, sehingga model pengaturannya seragam dengan pengaturan akses **Mode Guest**.
- Menambahkan kembali tombol cepat:
  - **`Centang Semua`** (`#newUserPermSelectAllBtn` / `#editUserPermSelectAllBtn`)
  - **`Matikan Semua`** (`#newUserPermClearAllBtn` / `#editUserPermClearAllBtn`)

### Daftar 21 Izin Fitur (`USER_PERMITS`)

| Key | Label di UI | Kategori | Penjelasan Fitur |
| --- | --- | --- | --- |
| `view_dashboard` | Tab Dashboard | Tampilan & Dashboard | Halaman utama pemantauan operasional plant secara langsung berdasarkan hari produksi dan shift berjalan. |
| `view_dash_laporan` | Tab Dashboard Laporan | Tampilan & Dashboard | Halaman ringkasan data dengan rentang waktu kalender penuh (`00:00 – 23:59`) agar selaras dengan aturan pelaporan harian. |
| `view_kpi_cards` | Kartu KPI Utama | Tampilan & Dashboard | Ringkasan angka performa utama plant, seperti total jumlah kendala, total waktu henti (downtime), dan status operasional. |
| `view_bale_counter` | Kartu Produksi Bale RDF | Tampilan & Dashboard | Penghitung jumlah bale RDF yang diproduksi pada hari berjalan beserta rincian per Line (1–3) dan per Shift (1–2). |
| `view_prod_time` | Kartu Waktu Produksi | Tampilan & Dashboard | Ringkasan durasi waktu operasi bersih/efektif setiap line setelah dikurangi waktu henti (downtime). |
| `view_category_bars` | Ringkasan per Kategori | Tampilan & Dashboard | Visualisasi grafik batang yang mengelompokkan kendala berdasarkan jenis/kategori masalah untuk melihat masalah yang paling dominan. |
| `view_logs_table` | Daftar Log Problem | Tampilan & Dashboard | Tabel riwayat seluruh catatan kendala/problem lapangan beserta detail waktu, line, equipment, dampak, dan status penyelesaian. |
| `view_bale_timeline` | Timeline Keluar Bale (Gantt) | Tampilan & Dashboard | Grafik lini masa (Gantt chart per line) yang menampilkan kapan setiap bale keluar, disandingkan dengan sesi produksi dan waktu downtime. |
| `view_dash_report` | Detail Report & Rekap (Dashboard) | Tampilan & Dashboard | Tabel rekapitulasi terstruktur dari data operasional pada periode/filter yang sedang dipilih di dashboard. |
| `view_dash_charts` | Tombol Tampilkan Chart | Tampilan & Dashboard | Fitur untuk menampilkan atau menyembunyikan grafik-grafik analisis visual tambahan di halaman dashboard. |
| `view_wa_report` | Report WA & Copy Report WA | Tampilan & Dashboard | Fitur pembuat ringkasan laporan operasional otomatis dalam format teks siap kirim ke WhatsApp beserta tombol salin. |
| `export_data` | Tombol Export CSV | Tampilan & Dashboard | Fitur untuk mengunduh data log problem ke format file `.csv` agar dapat diolah lebih lanjut di Excel/Google Sheets. |
| `view_add_kendala_btn` | Tombol + Tambah Kendala | Aksi User | Akses bagi pengguna (khususnya akun **Guest**) untuk membuka form dan melaporkan kendala baru di lapangan. |
| `create_problem` | Catat Problem Baru | Aksi User | Form input utama (**Catat Problem Baru**) pada tab Log Problem bagi pengguna login non-Guest (Teknisi/Pimpinan) untuk mencatat kendala operasional baru di lapangan. |
| `view_scada` | Lihat SCADA | Operasional & Admin | Panel pemantauan output ball/bale langsung dari web SCADA RDF Plant Jakarta, termasuk laju produksi (bale/jam) dan perbandingan dengan hari sebelumnya. |
| `view_lab_qc` | Kualitas LHU & Komposisi Bale | Tampilan & Dashboard | Panel pemantauan kualitas RDF hasil laboratorium (LHU) dan persentase komposisi fisik bale RDF yang disinkronkan dari Google Sheet Lab QC berdasarkan tanggal sampling. |
| `manage_timbangan` | Lihat Mass Balance & Timbangan | Operasional & Admin | Panel neraca massa (mass balance) yang menampilkan sampah masuk dari timbangan, estimasi stok bunker, output bale, pengiriman RDF, bale rusak, dan estimasi isi gudang. |
| `manage_reports` | Kelola & Generate Laporan Harian | Operasional & Admin | Fitur pengelolaan serta pembuatan otomatis dokumen **Laporan Harian** (`.docx` Kondisi Harian & Laporan Kinerja) serta ringkasan WA Kadis. |
| `manage_equip` | Kelola Master Equipment | Operasional & Admin | Fitur untuk menambah, mengubah, atau mengelola daftar master peralatan/mesin (equipment) pada masing-masing line di plant. |
| `edit_all_logs` | Edit Semua Log Problem | Operasional & Admin | Wewenang untuk memperbaiki/memperbarui catatan kendala milik **semua** pengguna (tanpa izin ini, pengguna hanya bisa mengedit log buatannya sendiri). |
| `delete_logs` | Hapus Log Problem | Operasional & Admin | Wewenang untuk menghapus catatan kendala dari sistem jika terjadi duplikasi atau kesalahan input. |

> **Catatan:** Pada form **Tambah User**, 12 izin tampilan dasar (`view_dashboard` s.d. `export_data`) dicentang secara default. Jika di browser masih tampil 7 checkbox lama, lakukan **hard refresh (`Ctrl+F5`)**.

---

## 2. Line Residu Otomatis `Hambat Produksi`

**File terkait:** [public/app.js](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/app.js)

### Latar Belakang
Kendala pada **Line Residu** secara langsung mengganggu proses pembuangan residu dari equipment, sehingga berdampak ke proses produksi dan tidak lagi relevan jika dikecualikan sebagai *Masalah Lokal*.

### Perubahan
1. **Perilaku Form Input (`syncImpactToggle`)**
   - Saat user memilih **Line Residu**, checkbox `menghambat_produksi` otomatis aktif (`cb.checked = true`).
   - Tombol **`Hambat Produksi`** aktif dan dapat dilihat jelas.
   - Tombol **`Masalah Lokal`** dinonaktifkan (`disabled = true`) agar tidak bisa diubah ke non-downtime.
   - Teks petunjuk diubah menjadi:
     > *"Line Residu otomatis tercatat sebagai Hambat Produksi (mengganggu proses pembuangan residu dari equipment)."*
2. **Perhitungan Downtime & Laporan**
   - Pengecualian `line === "residu"` dihapus dari:
     - `calcMergedClippedDowntimeMinutes` (perhitungan downtime terpotong jendela waktu / kalender `00:00 – 23:59`).
     - `renderAdminDashboard` (daftar `allProdDtLogs` pada dashboard).
     - `dashCopyWaBtn` (rekap total menit downtime saat menyalin Report WA).

---

## 3. Delta-Based SCADA Bale Sync

**File terkait:** [scada-server.js](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/scada-server.js)

### Latar Belakang
Sebelumnya, `syncScadaBaleToSupabase` membaca **angka absolut** dari web SCADA lalu menyalinnya ke `bale_daily_counters` pada tanggal hari ini. Saat plant libur atau ada maintenance dan counter di web SCADA belum direset ke `0`, angka kemarin bisa ikut tersalin dan mencemari produksi bale hari baru.

### Cara Kerja Baru
Fungsi `syncScadaBaleToSupabase(scadaData, confirmedEvents = [])` sekarang menggunakan pendekatan **delta-based sync**:

1. `scrapeOutputBall()` meneruskan daftar `confirmedEvents` (kenaikan bale yang sudah terkonfirmasi).
2. Untuk setiap event:
   - Memastikan line tersebut mengaktifkan `autoBaleConfig[ln]`.
   - Memvalidasi `delta` harus berupa **bilangan bulat positif** (`Number.isInteger(delta) && delta > 0`).
   - Menentukan target tanggal produksi (`ev.prodDate`) dan shift (`ev.shift`).
   - Mengambil nilai saat ini (`curVal`) dari `bale_daily_counters` untuk kombinasi `(tanggal, line, shift)` tersebut.
   - Menjumlahkan **`nextVal = curVal + delta`**, lalu menyimpannya kembali dengan `upsert` (`on_conflict=tanggal,line,shift`) dan `updated_by: "SCADA Auto"`.
3. Tidak pernah lagi menyalin nilai absolut `scadaVal` ke hari baru secara langsung.
4. Log server mencatat setiap pembaruan dalam format:
   ```text
   [SCADA] Delta-synced Bale Line <ln> (<evDate> <evShift>): <curVal> + <delta> -> <nextVal>
   ```

### Keuntungan
- Counter web SCADA yang belum direset saat pergantian hari/libur tidak mencemari data hari berikutnya.
- Event yang terjadi di batas pergantian hari/shift tetap masuk ke `prodDate` dan `shift` sesuai waktu event tersebut tercatat.
- Nilai desimal atau *glitch* pembacaan otomatis ditolak.

---

## Checklist Penerapan Setelah Update

- [ ] **Server SCADA:** Restart `scada-server.js` di komputer server (`stop.bat` → `start.bat`) agar logika *delta-based sync* aktif.
- [ ] **Browser Pengguna:** Lakukan hard refresh (`Ctrl+F5`) agar UI 19 checkbox granular permit tampil terbaru.
- [ ] **Verifikasi:**
  - Buka menu manajemen user → pastikan kedua form (Tambah & Edit User) menampilkan 19 checkbox beserta tombol `Centang Semua` & `Matikan Semua`.
  - Buat/uji form kendala dengan memilih `Line Residu` → pastikan otomatis `Hambat Produksi` dan tombol `Masalah Lokal` terkunci.
  - Pantau log `scada-server.js` saat ada kenaikan bale → pastikan muncul baris `[SCADA] Delta-synced Bale Line ...`.

---

## 4. Fitur Tambahan Terbaru (`2026-12-28` s.d. `2026-12-31`)

### A. Role `Leader` & Pengelompokan Permit per Parent Tab
- Menambahkan role **`leader`** (migrasi [sql/16_add_leader_role.sql](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/sql/16_add_leader_role.sql)) dengan pengecekan izin ketat eksplisit dan akses penuh ke fitur operasional (`create_problem`, edit/tambah sesi produksi) sesuai centang Admin.
- Seluruh **21 checkbox izin** pada modal Tambah User & Edit User kini rata kiri dan dikelompokkan dalam **4 section berdasarkan parent Tab**:
  1. **Tab Log Problem** (10 izin)
  2. **Tab Dashboard & Dashboard Laporan** (9 izin)
  3. **Tab Laporan Harian** (1 izin)
  4. **Tab Master Equipment** (1 izin)

### B. Searchable Combobox Form & Penonaktifan Severity
- Dropdown pada form **Catat Problem Baru** (`Line`, `Kode Mesin` per section dengan header *sticky*, `Kategori`, `Deskripsi Kendala`, `Shift`, `Eskalasi`) diubah menjadi **Searchable Combobox** yang dapat diketik langsung.
- Fitur **Severity** dinonaktifkan sementara (di-comment di UI dan disetel nilai default aman di DB).

### C. Kompresi Foto Otomatis & Batas Video 20 MB
- Foto di atas `150 KB` otomatis di-resize maks. `1280px` dan dikonversi ke JPEG kualitas `0.72` di browser sebelum diunggah ke Supabase Storage (dengan notifikasi toast jika fallback ke ukuran asli).
- Video dibatasi maksimal **`20 MB`** per file.

### D. Berat Bale Aktual dari Jembatan Timbang (`RDF Indocement`, 24 Bale/Rit)
- Berat per bale tidak lagi dipatok `800 kg`, melainkan dihitung dinamis dari **data aktual jembatan timbang RDF Indocement** (`rdf_out_kg ÷ (rdf_out_rit × 24)` — migrasi [sql/17_add_rdf_out_rit.sql](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/sql/17_add_rdf_out_rit.sql)).
- Saat hari berjalan **masih produksi** (belum ada rit Indocement keluar), sistem otomatis memakai estimasi **`~800 kg/bale`**.

### E. Rekap Sesi Produksi, Generator `Catatan Tim RDF (WA)`, & Visualisasi Dashboard
- **Rekap Sesi Waktu Produksi** dipindahkan ke bawah blok Filter & KPI pada tab Dashboard dengan pagination **maks. 5 hari/halaman**.
- **📋 Catatan Tim RDF (WA)**: generator laporan format operasional lengkap dengan preview yang bisa diedit serta parameter **`Berat / Bucket (kg)`** (`850`), **`Lindi (%)`**, dan **`Residu (%)`**.
- **Visualisasi Data Dashboard**: ditambah grafik **Tonase In vs Out** (termasuk `Out Produksi`) dan **Moisture In vs Out** (dari Lab QC), **toggle `Per Line`** pada seluruh 8 grafik + tombol global **`⇄ Semua Per Line`**, serta **klik kartu grafik untuk membuka popup zoom**.

### F. Same-Origin API Otomatis untuk Akses Lokal & LAN
- `getScadaApiBase()` di [public/app.js](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/public/app.js) otomatis memakai relative path (`/api/...`) saat diakses lewat `localhost:3001` atau IP LAN (`192.168.x.x` / `10.x.x.x`), sehingga bebas CORS dan tidak tergantung tunnel.
