# Plant Problem Logger — RDF Plant Rorotan

Aplikasi web operasional untuk pencatatan kendala mesin (*downtime*), pemantauan produksi **Bale RDF** (SCADA), **Mass Balance & Jembatan Timbang**, **Kualitas LHU & Lab QC**, serta **Auto-Generate Laporan Harian** (`.docx` & WhatsApp).

## Arsitektur Sistem
- **Frontend (`public/`):** HTML/CSS/JS statis yang dapat dijalankan langsung dari server lokal maupun di-deploy ke **GitHub Pages**.
- **Database & Storage:** **Supabase** (PostgreSQL + Storage bucket untuk foto/video).
- **Server Lokal & Scraper (`scada-server.js`):** Server Node.js pada port **`3001`** (dijalankan via `start.bat` / dihentikan via `stop.bat`) yang menyediakan:
  - Akses lokal & LAN (`http://localhost:3001` atau `http://<IP-LAN>:3001`).
  - Integrasi Playwright untuk sinkronisasi otomatis **Output Bale SCADA** (berbasis *delta-sync*) dan **Dashboard Timbangan** (`rdf_out_kg`, `rdf_out_rit` RDF Indocement, `residu_out_kg`).
  - Proxy/cache Google Sheet **Lab QC** & penyimpanan lokal laporan harian.

## Fitur Utama
- **5 Role & 21 Izin Granular:** `Admin`, `Leader`, `Pimpinan`, `Teknisi`, dan `Guest` dengan pengaturan izin per tab (**Tab Log Problem**, **Tab Dashboard & Dashboard Laporan**, **Tab Laporan Harian**, **Tab Master Equipment**).
- **Catat Problem Baru (Searchable Combobox):** Dropdown `Line`, `Kode Mesin` (dikelompokkan per section), `Kategori`, dan `Deskripsi Kendala` dapat diketik langsung. **`Line Residu`** otomatis tercatat sebagai **Hambat Produksi**.
- **Kompresi Media Otomatis:** Foto di-resize maks. `1280px` (JPEG kualitas `0.72`) sebelum diunggah; video dibatasi maks. `20 MB`.
- **Dashboard Operasional & Kalender (`00:00 – 23:59`):**
  - **Rekap Sesi Waktu Produksi** di bawah KPI (maks. 5 hari/halaman) & **Timeline Gantt Bale RDF**.
  - **8 Grafik Visualisasi Data** (termasuk *Tonase In vs Out* & *Moisture In vs Out*), masing-masing dengan toggle **Per Line** + **klik kartu grafik untuk popup zoom**.
  - **Copy Report WA** & **📋 Catatan Tim RDF (WA)** (estimasi bucket `850 kg`, `Lindi %`, `Residu %` dengan preview yang dapat diedit).
- **Mass Balance Aktual & Bale Rusak:** Berat bale dihitung dinamis dari data aktual jembatan timbang **RDF Indocement (`1 rit = 24 bale`)**, atau estimasi **`~800 kg/bale`** saat hari berjalan belum ada rit keluar; dilengkapi pencatatan **Bale Rusak**.
- **Auto-Generate Laporan Harian:** Menghasilkan dokumen **`Kondisi Harian.docx`**, **`LAPORAN HARIAN KINERJA.docx`**, dan teks **WA Kadis**.

## Cara Menjalankan Server Lokal (Windows)
1. Pastikan **Node.js** terpasang dan file `.env` berisi `RDF_EMAIL` & `RDF_PASSWORD` untuk scraping SCADA/Timbangan.
2. Klik ganda `start.bat` (menjalankan `scada-server.js` di port `3001` dengan auto-restart).
3. Akses dari PC ini di `http://localhost:3001` atau dari HP/laptop di Wi-Fi/LAN yang sama melalui `http://<IP-LAN>:3001`.
4. Untuk menghentikan layanan, jalankan `stop.bat`.

## Dokumentasi Terkait
- [SOP.md](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/SOP.md) — Standar Operasional Prosedur penggunaan aplikasi.
- [DEPLOY.md](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/DEPLOY.md) — Panduan deploy GitHub Pages, Supabase SQL, dan operasional `scada-server.js`.
- [CATATAN_FITUR_DAN_PERUBAHAN.md](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/CATATAN_FITUR_DAN_PERUBAHAN.md) — Ringkasan lengkap fitur terbaru, izin granular, dan rumus perhitungan.
- [laporan/PANDUAN_PENGGUNAAN_LAPORAN_HARIAN.md](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/laporan/PANDUAN_PENGGUNAAN_LAPORAN_HARIAN.md) — Panduan khusus fitur Auto-Generate Laporan Harian.
