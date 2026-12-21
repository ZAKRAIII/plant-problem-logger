# SOP Penggunaan Plant Problem Logger

Dokumen ini menjadi panduan standar operasional penggunaan aplikasi **Plant Problem Logger** agar pencatatan waktu produksi, downtime, pergantian shift, dan produksi Bale RDF konsisten serta menghasilkan perhitungan Dashboard yang akurat.

---

## 1. Login & Hak Akses
1. Buka aplikasi melalui alamat lokal (`http://localhost:3001`) atau alamat web GitHub Pages.
2. Login menggunakan akun masing-masing (Teknisi/Operator atau Admin).
   - **Operator / Teknisi**: dapat mencatat Start/Stop Produksi, input & resolve Log Problem, dan input Bale manual. Admin dapat memberikan **Permit Fitur Tambahan** (seperti *Lihat SCADA*, *Lihat Mass Balance & Timbangan*, *Kelola & Generate Laporan Harian*, *Kelola Master Equipment*, *Edit Semua Log*, *Hapus Log*, *Export CSV*).
   - **Admin**: memiliki akses penuh ke **Dashboard**, **Master Equipment**, **Manajemen User**, **Tab Dev**, dan tombol **Auto Bale L1/L2/L3**.

---

## 2. SOP Start & Stop Produksi
Pencatatan waktu produksi menentukan nilai **Waktu Produksi Bruto**, **Waktu Produksi Efektif**, dan **Avail (%)** di Dashboard.

### A. Saat Mulai Produksi (Start)
1. Pilih **Line** yang akan beroperasi (`Line 1`, `Line 2`, atau `Line 3`) pada panel **Waktu Produksi Hari Ini**.
2. Klik tombol **▶ Start Produksi**.
3. Sistem otomatis mencatat tanggal, jam mulai (`waktu_mulai`), dan nama operator, serta menampilkan **block hijau (`▶ WAKTU MULAI PRODUKSI`)** pada tabel Log Problem.
4. Jika di awal operasi ada persiapan feeding, catat juga di Log Problem dengan kategori **`Start Feeding`**.

### B. Saat Pergantian Shift
- **Waktu Produksi tidak perlu di-Stop** saat pergantian shift jika mesin tetap berjalan terus dari Shift 1 ke Shift 2; biarkan sesi produksi tetap berjalan agar durasi bruto berlanjut.
- Pada tabel Log Problem, sistem otomatis menampilkan **block biru (`🔄 PERGANTIAN SHIFT`)** setiap kali nilai `Shift` antar log berubah.

### C. Saat Berhenti Produksi (Stop)
> **Penting:** Tombol **⏹ Stop Produksi** hanya ditekan ketika **operasi produksi benar-benar selesai** (tutup operasi/akhir jadwal). **Jangan** menekan tombol ini saat terjadi kendala/downtime yang menghentikan feeding di tengah jam operasi—cukup catat kendalanya sebagai **🔴 Hambat / Stop Produksi (Downtime)** agar tidak terhitung ganda.

1. Pilih **Line** yang berhenti beroperasi pada panel **Waktu Produksi Hari Ini**.
2. Klik tombol **⏹ Stop Produksi**.
3. Sistem otomatis mencatat jam selesai (`waktu_selesai`) dan durasi sesi, serta menampilkan **block merah (`⏹ STOP PRODUKSI`)** pada tabel Log Problem.
4. Jika lupa menekan Start/Stop secara real-time, gunakan tombol **+ Input Manual** untuk melengkapi sesi produksi.

---

## 3. SOP Pencatatan Downtime (Problem Mesin)

### A. Saat Terjadi Problem
1. Isi form **+ Catat Problem Baru** segera setelah kendala terjadi:
   - **Tanggal & Jam Masuk**: waktu awal kendala terjadi.
   - **Line & Equipment**: pilih Line dan kode/nama alat yang bermasalah.
   - **Shift**: **wajib dipilih** (`Shift 1`, `Shift 2`, atau `Shift 3`) sesuai shift kerja saat itu.
     > **Catatan Overtime:** Jika Shift 2 mengalami overtime hingga lewat tengah malam (`00:00` ke atas), tetap pilih **`Shift 2`** secara manual agar tidak terbaca sebagai Shift 3.
   - **Kategori & Deskripsi Kendala**: jelaskan kendala secara singkat dan jelas.
   - **Status**: `critical` atau `moderate`.
2. **Centang `Hambat Produksi` dengan tepat**:
   - **Centang (`✓`)** jika problem tersebut benar-benar menghentikan atau menghambat jalannya produksi Line utama.
   - **Jangan centang** jika hanya masalah lokal alat yang tidak menghentikan produksi.
   - **Khusus `Line Residu`**: problem pada Line Residu otomatis dianggap **lokal** dan **tidak masuk** ke perhitungan downtime produksi keseluruhan maupun Avail (%).
3. Lampirkan foto/video pada **Lampiran Report** jika diperlukan, lalu simpan.

### B. Saat Problem Selesai (Resolve)
1. Klik tombol **Resolve** pada baris log yang berstatus **Open**.
2. Isi **Tanggal & Jam Selesai** sesuai waktu alat kembali normal (atau gunakan tombol cepat waktu sekarang).
3. Isi **Deskripsi Kegiatan Perbaikan** dan **PIC Teknisi** (tambahkan lampiran foto hasil perbaikan bila ada).
4. Jika perbaikan tersebut menyebabkan penghentian feeding, cantumkan keterangan `Stop Feeding` pada kegiatan perbaikan agar tercatat sebagai penanda stop di timeline log.

---

## 4. SOP Counter Bale RDF & SCADA
1. Nilai live dari web SCADA tampil pada kartu **SCADA OUTPUT BALL (RDF Plant Jakarta)** dan diperbarui otomatis setiap 1 menit (selama `scada-server.js` berjalan).
2. **Mode Auto (Khusus Admin)**:
   - Admin dapat mengatur tombol **Auto L1 / Auto L2 / Auto L3 (`ON`/`OFF`)** secara terpisah per Line.
   - Jika suatu Line di web SCADA sering mengalami error pembacaan (misalnya Line 2), matikan (`OFF`) auto pada Line tersebut dan gunakan input manual.
   - Sistem memiliki proteksi otomatis: data glitch (ketiga line bernilai sama `> 0`) dan lonjakan tidak wajar (`naik > 1` dalam satu siklus) otomatis ditolak.
3. **Mode Manual**:
   - Pilih Line dan gunakan tombol `+1`, `+5`, `+10`, atau isi angka `+ N` lalu klik **Tambah Bale**.

---

## 5. Penjelasan Rumus Perhitungan di Dashboard & Report WA

| Metrik | Rumus / Cara Hitung | Keterangan |
| :--- | :--- | :--- |
| **Total Downtime (Merged)** | Penggabungan interval waktu (`getMergedDowntimeMinutes`) | Jika 2 alat atau lebih mengalami problem pada jam yang bersamaan (overlap), durasi yang beririsan **digabung (tidak dihitung ganda)** agar total downtime tidak membengkak. |
| **Total Waktu Keseluruhan** | Penjumlahan durasi seluruh log | Akumulasi durasi tiap alat secara individual (ditampilkan pada **Report WA Dashboard** dan **Rekap per Mesin**). |
| **Waktu Produksi Bruto** | Total durasi seluruh `production_sessions` | Akumulasi jam operasi dari Start hingga Stop Produksi sesuai filter Tanggal & Line. |
| **Waktu Produksi Efektif** | $\max(0,\ \text{Bruto} - \text{Downtime Hambat Produksi})$ | Downtime yang mengurangi waktu efektif hanya log dengan `Hambat Produksi = Ya` (tidak termasuk `Line Residu`). |
| **Avail (%)** | $\text{round}\left(\frac{\text{Waktu Produksi Efektif}}{\text{Waktu Produksi Bruto}} \times 100\right)$ | Persentase kesiapan/efektivitas waktu produksi (bernilai `-` jika Bruto = 0). |
| **Rate (Bale/jam)** | $\frac{\text{Total Bale}}{\text{Waktu Produksi Efektif (jam)}}$ | Produktivitas rata-rata Bale per jam efektif. |

### Aturan Pembacaan Shift Otomatis (Cadangan)
Jika kolom `Shift` pada data lama kosong, sistem membaca shift dari jam masuk:
- `08:00 – 15:59` → **Shift 1**
- `16:00 – 23:59` → **Shift 2**
- `00:00 – 07:59` → **Shift 3**

> **Tips Filter Overtime di Dashboard:** Untuk melihat rekap Shift 2 yang overtime hingga dini hari, atur **Dari Tanggal** = hari mulai shift, **Sampai Tanggal** = hari berikutnya, lalu pilih filter **Shift 2**.

---

## 6. SOP Membuat Report WhatsApp
1. Buka tab **Dashboard**, atur filter periode (`Hari Ini`, `Kemarin`, `7 Hari Terakhir`, `Bulan Ini`, atau rentang tanggal custom) serta filter tambahan (`Line`, `Shift`, `Progress`, `Filter Durasi`, `Dampak Produksi`).
2. Klik **Copy Report WA** — sistem akan membuka jendela **Preview Report** (`#waReportModal`) yang sudah memuat ringkasan filter aktif, Total Downtime (Merged), Total Waktu Keseluruhan (Akumulasi), Total Bale, Waktu Produksi Efektif, Avail (%), dan daftar problem.
3. Periksa atau edit teks bila perlu, lalu klik **Salin Pesan** atau **Kirim via WhatsApp**.

---

## 7. SOP Auto-Generate Laporan Harian (`.docx` & WA Kadis)
1. Buka tab **📄 Laporan Harian** (khusus Admin atau user dengan permit `Kelola & Generate Laporan Harian`).
2. Pilih **Tanggal Laporan**, klik **`🔄 Tarik & Hitung Otomatis`** untuk menarik data Bale, Sesi Operasi, Downtime, Timbangan, Bunker/Gudang, Suhu Puncak `T1–T3`, serta **Moisture 5 titik dari Google Sheet Lab QC** (berdasarkan `Tanggal Sampling`).
3. Lengkapi data lapangan (HSE/Kebersihan/Kebauan/K3 bisa disalin cepat via **`📋 Salin Kondisi H-1`**) dan **Proyeksi 24–72 Jam**, lalu klik **`💾 Simpan Laporan`**.
4. Unduh **`Kondisi Harian RDF Plant Rorotan.docx`**, **`LAPORAN HARIAN KINERJA.docx`**, atau salin **WA Kadis**.
   > Panduan detail multi-tim tersedia di [laporan/PANDUAN_PENGGUNAAN_LAPORAN_HARIAN.md](file:///c:/Users/MyPC%20PRO/Gith/plant-problem-logger/laporan/PANDUAN_PENGGUNAAN_LAPORAN_HARIAN.md).

---

## 8. Monitoring Mass Balance Timbangan & Kualitas LHU / Komposisi Bale RDF
1. **Mass Balance & Timbangan (Dashboard):** Membandingkan input sampah dari jembatan timbang terhadap output Bale SCADA (`1 bale = 800 kg`), estimasi sampah terolah, dan saldo Bunker / Gudang Produk RDF (gunakan **Kalibrasi Bunker** untuk menyetel patokan awal).
2. **Kualitas LHU & Komposisi Bale RDF (Dashboard):** Menarik data live dari Google Sheet Lab QC (`Raw Data RDF` & `Komposisi RDF`) berdasarkan `Tanggal Sampling` untuk memantau Moisture, Kalor, Ash, Sizing, Klorin, Merkuri, efektivitas pengeringan hulu–hilir, dan komposisi fisik Bale.
