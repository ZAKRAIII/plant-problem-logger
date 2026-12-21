# Arsitektur & Perencanaan Fitur Auto-Generate Report Harian RDF Plant Rorotan

> [!IMPORTANT]
> **Status: SELESAI DIIMPLEMENTASIKAN (As-Built Architecture)**
> Seluruh 4 fase pengembangan fitur Auto-Generate Report Harian serta integrasi Google Sheet Lab QC (`Raw Data RDF` & `Komposisi RDF`) telah selesai dibangun dan siap digunakan.

---

## 1. Tujuan & Prinsip Desain: "1 Input Terpadu → 3 Output Sekaligus"

Agar pengawas dan tim plant tidak perlu mengisi data berulang kali untuk dua dokumen yang sebagian besar isinya sama, sistem dirancang dengan prinsip **1 Input Terpadu → 3 Output Sekaligus**:

1. **File Word 1:** `Kondisi Harian RDF Plant Rorotan - [YYYY-MM-DD].docx` (2 halaman — untuk Kepala Dinas LH).
2. **File Word 2:** `LAPORAN HARIAN KINERJA - [YYYY-MM-DD].docx` (5 halaman — detail kinerja Line 1, 2, 3).
3. **Teks Laporan Eksekutif WhatsApp:** Ringkasan terformat siap salin ke grup pimpinan / Kepala Dinas LH.

### Kompatibilitas Arsitektur
Aplikasi berjalan dengan **Static Frontend (GitHub Pages)** + **Supabase REST API** + **Node.js `scada-server.js` (lokal/ngrok)**. Proses *rendering* file `.docx` dilakukan **100% *client-side* di browser**, sehingga laporan tetap dapat di-*generate* dari HP maupun laptop mana saja melalui GitHub Pages meskipun di luar jaringan kantor.

---

## 2. Diagram Alur Arsitektur (Aktual)

```mermaid
flowchart TD
    subgraph AUTO ["Sumber Data Otomatis (scada-server.js & DB)"]
        SCADA["SCADA & Timbangan Scraper\n(Bale, Sesi, Peak TT1-TT3, Timbangan)"] --> SUPA_AUTO["Supabase:\n- bale_daily_counters\n- production_sessions\n- problem_logs (+ETA & Eskalasi)\n- timbangan_daily_summary\n- bunker_calibrations\n- scada_daily_telemetry"]
    end

    subgraph GSHEET ["Sumber Lab QC (Google Sheet)"]
        LAB_GS["Google Sheet Lab QC\n(Raw Data RDF & Komposisi RDF)"] --> LAB_JS["public/lab-sheets.js\n(CORS gviz + mirror /api/lab-sheets)"]
    end

    subgraph MANUAL ["Sumber Input Harian (Tab Laporan Harian)"]
        USER_IN["Pengawas / HSE / QC Lab\n(Override, HSE/Kebauan/K3, Proyeksi)"] --> SUPA_RPT["Supabase: daily_plant_reports\n(+ fallback /api/daily-reports & localStorage)"]
    end

    subgraph ENGINE ["Report Engine di Browser (public/report.js)"]
        AGG["Aggregator & Kalkulator Rumus\n(Tarik Otomatis + Override + Salin H-1)"]
        DOCX["Direct OOXML Engine\n(JSZip 3.10.1 + DOMParser + XMLSerializer)"]
    end

    SUPA_AUTO --> AGG
    LAB_JS --> AGG
    SUPA_RPT --> AGG
    AGG --> DOCX
    DOCX --> OUT1["Download: Kondisi Harian.docx"]
    DOCX --> OUT2["Download: Laporan Harian Kinerja.docx"]
    AGG --> OUT3["Copy Teks Laporan WhatsApp"]
```

---

## 3. Skema Database (`sql/13_daily_reports_schema.sql`)

Perubahan database bersifat *non-breaking* (tidak merusak tabel yang sudah berjalan di `main`):

1. **Tabel `public.scada_daily_telemetry`**:
   Menyimpan rekor suhu pengeringan tertinggi harian per Line (`tanggal`, `line`, `max_tt1`, `max_tt2`, `max_tt3`, `max_neg_pressure`, `updated_at`) dengan PK `(tanggal, line)`.
2. **Tabel `public.daily_plant_reports`**:
   Menyimpan *draft* maupun *final* laporan harian per `tanggal` (PK), berisi `cutoff_jam`, `status_dokumen`, `updated_by`, `updated_at`, serta 6 kolom `JSONB` terstruktur (`overrides_json`, `moisture_json`, `bunker_offtaker_json`, `hse_kebauan_k3_json`, `proyeksi_eksekutif_json`, `signatories_json`).
3. **Alter Tabel `public.problem_logs`**:
   Menambahkan `estimasi_normal text default ''` dan `perlu_eskalasi boolean not null default false` (dilengkapi *fallback* otomatis di `public/app.js` agar simpan log tetap berjalan aman sebelum SQL dijalankan).
4. **Izin User (`USER_PERMITS`)**:
   Menambahkan `manage_reports` (*"Kelola & Generate Laporan Harian"*) pada `app_users.permissions`.

---

## 4. Integrasi SCADA & Google Sheet Lab QC

### 4.1 Upgrade `scada-server.js` (Perekaman Suhu Puncak `T1`, `T2`, `T3`)
- `readCurrentTabTelemetry()` mengekstrak sensor `TT1`, `TT2`, dan `TT3`.
- `updateDailyPeakTelemetry()` merekam suhu tertinggi harian ke `data/scada-daily-peaks.json` dan melakukan *upsert* ke `scada_daily_telemetry`, serta mengekspos endpoint `GET /api/scada/daily-peaks`.
- Menyediakan endpoint lokal `GET/POST /api/daily-reports` (`data/daily-reports.json`) dan `GET /api/lab-sheets` (`data/lab-sheets-cache.json`).

### 4.2 Integrasi Google Sheet Lab QC (`public/lab-sheets.js`)
- Menarik data live dari `Raw Data RDF` dan `Komposisi RDF` berdasarkan **`Tanggal Sampling`** (`YYYY-MM-DD`) agar sebanding dengan data produksi, sesi operasi, downtime, dan timbangan.
- **Aturan Mapping `Inlet Rotary Dryer` (Tabel F.1):** Mengutamakan `Secondary Shredder`; jika kosong, fallback ke `Ecostar`.
- **Aturan Moisture RDF Produk:** Memprioritaskan nilai `Baler` pada `Tanggal Sampling` yang sama (fallback ke rata-rata *Outlet Rotary Dryer 1 & 2*).
- Menyediakan panel **🧪 Kualitas LHU & Komposisi Bale RDF (Lab QC)** di **Dashboard** (6 KPI Strip, 3 Grafik Chart.js, Tabel Efektivitas Pengeringan, dan Tabel LHU + Komposisi Fisik) serta 2 dataset di **Tab Dev**.

---

## 5. Strategi Teknis Pembuatan File `.docx` (Direct OOXML Manipulation)

Untuk menjaga 100% tata letak asli Microsoft Word (tabel, border, margin, font, dan ruang tanda tangan basah), sistem menggunakan **`JSZip 3.10.1` + `DOMParser` (`application/xml`) + `XMLSerializer`**:

- Kedua file `.docx` di `public/templates/kondisi-harian.docx` dan `public/templates/laporan-kinerja.docx` dimuat langsung dari static hosting.
- Seluruh pembuatan elemen XML menggunakan `createElementNS(W_NS, ...)` dan `setAttributeNS(XML_NS, "xml:space", "preserve")` agar bebas dari atribut `xmlns=""` liar.
- **Format Strikethrough Proyeksi 24–72 Jam:** 2 opsi yang tidak dipilih pada `AMAN / PERLU PENGENDALIAN / BERISIKO` otomatis dibungkus `<w:strike/>` di dalam `<w:rPr>`.
- **Pembersihan `<w:numPr>`:** Pada Tabel 5 (`Gangguan dan Hambatan Utama`), `<w:numPr>` dihapus agar sel kosong tidak tercetak `"1. -"`.
- **Kolom Dinamis `Moisture Line 3`:** Pada Tabel 7 (`F.1 Kadar Air / Moisture %`) di `LAPORAN HARIAN KINERJA.docx`, kolom `Moisture Line 3` ditambahkan secara dinamis apabila `Line 3` memiliki data uji lab pada tanggal laporan.

---

## 6. Status Tahapan Implementasi

| Fase | Fokus Pekerjaan | Lingkup File | Status |
| :---: | :--- | :--- | :---: |
| **Fase 1** | **Database & Scraper:** Skema SQL (`scada_daily_telemetry`, `daily_plant_reports`, alter `problem_logs`), `manage_reports` permit, dan upgrade `scada-server.js` (`TT3` & peak sync). | `sql/13_daily_reports_schema.sql`, `scada-server.js`, `server.ps1` | ✅ Selesai |
| **Fase 2** | **Master Template & OOXML Engine:** Penyiapan template di `public/templates/*.docx` dan engine `JSZip` + `DOMParser` (termasuk *strikethrough* & kolom dinamis Line 3). | `public/templates/*.docx`, `public/report.js` | ✅ Selesai |
| **Fase 3** | **UI & Aggregator Laporan Harian + Lab QC:** Tab `📄 Laporan Harian`, matriks Line 1–3, *override*, *Salin H-1*, *Simpan Draft*, serta integrasi Google Sheet Lab QC (`public/lab-sheets.js`) & Panel Dashboard. | `public/index.html`, `public/styles.css`, `public/app.js`, `public/lab-sheets.js`, `public/config.js` | ✅ Selesai |
| **Fase 4** | **Export & Dokumentasi:** Download 2 `.docx` + Copy Format WA Kadis, Master Pejabat Penandatangan, serta pembaruan dokumen & SOP. | `public/report.js`, `laporan/*.md`, `SOP.md` | ✅ Selesai |
