// ============================================================
// REPORT.JS — Auto-Generate Laporan Harian RDF Plant Rorotan
// 1 Input Terpadu -> 3 Output: Kondisi Harian (.docx), Laporan Kinerja (.docx), WA Kadis
// ============================================================
(function () {
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const XML_NS = "http://www.w3.org/XML/1998/namespace";

  const HARI_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const BULAN_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  const MOISTURE_POINTS = [
    { key: "in_compacting", label: "Sampah masuk Compacting Dehydrator" },
    { key: "out_compacting", label: "Keluaran Compacting Dehydrator" },
    { key: "in_dryer", label: "Inlet Rotary Dryer" },
    { key: "out_dryer_1", label: "Outlet Rotary Dryer (produk RDF) - 1" },
    { key: "out_dryer_2", label: "Outlet Rotary Dryer (produk RDF) - 2" },
  ];

  const reportState = {
    initialized: false,
    tanggal: "",
    overrides: {}, // key -> value
    autoValues: {}, // key -> value
    lineAuto: { "1": {}, "2": {}, "3": {} },
    lineOverrides: { "1": {}, "2": {}, "3": {} },
    moisture: { "1": {}, "2": {}, "3": {} },
    labBalerMoisture: { "1": null, "2": null, "3": null },
    peaks: { "1": { maxTt1: 0, maxTt2: 0, maxTt3: 0 }, "2": { maxTt1: 0, maxTt2: 0, maxTt3: 0 }, "3": { maxTt1: 0, maxTt2: 0, maxTt3: 0 } },
  };

  function el(id) {
    return document.getElementById(id);
  }

  function formatTanggalIndo(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return `${HARI_ID[d.getDay()]}, ${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatTanggalSlash(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return `${HARI_ID[d.getDay()]}/${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatTanggalPendek(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return `${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
  }

  function fmtRibuanId(num) {
    const n = Math.round(Number(num) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function fmtNum(num, decimals = 1) {
    const n = Number(num);
    if (!Number.isFinite(n) || n === 0) return null;
    return Number(n.toFixed(decimals)).toString();
  }

  function getProdDateToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function toDayWindowMs(tgl) {
    const startMs = new Date(`${tgl}T00:00:00`).getTime();
    const endMs = new Date(`${tgl}T23:59:59.999`).getTime();
    return { startMs, endMs };
  }

  function calcClippedMinutes(sDate, sTime, eDate, eTime, winStartMs, winEndMs) {
    if (!sDate || !sTime) return 0;
    const tStart = sTime.length === 5 ? `${sTime}:00` : sTime;
    const sMs = new Date(`${sDate}T${tStart}`).getTime();
    if (Number.isNaN(sMs)) return 0;
    let eMs;
    if (eDate && eTime) {
      const tEnd = eTime.length === 5 ? `${eTime}:00` : eTime;
      eMs = new Date(`${eDate}T${tEnd}`).getTime();
      if (Number.isNaN(eMs)) eMs = Date.now();
      if (eMs < sMs) eMs += 24 * 3600 * 1000;
    } else {
      eMs = Math.min(Date.now(), winEndMs);
    }
    const overlapStart = Math.max(sMs, winStartMs);
    const overlapEnd = Math.min(eMs, winEndMs);
    return overlapEnd > overlapStart ? Math.round((overlapEnd - overlapStart) / 60000) : 0;
  }

  function shiftDateStr(dateStr, deltaDays) {
    const d = new Date(`${dateStr}T00:00:00`);
    d.setDate(d.getDate() + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // ============================================================
  // RENDER TABEL MATRIKS (SEKSI 2 & SEKSI 4)
  // ============================================================
  function buildMatrixTables() {
    const kBody = el("rptMatrixKinerjaBody");
    const gBody = el("rptMatrixGangguanBody");
    const mBody = el("rptMoistureBody");

    if (kBody && kBody.children.length === 0) {
      const kRows = [
        { key: "waktu_tersedia", label: "3. Waktu operasi tersedia", type: "text", placeholder: "16 jam (2 Shift)" },
        { key: "waktu_aktual_jam", label: "4. Waktu operasi aktual (Jam)", type: "number", step: "0.01", placeholder: "0 = Tidak dioperasikan" },
        { key: "waktu_henti_jam", label: "5. Waktu henti / Downtime (Jam)", type: "number", step: "0.01" },
        { key: "waktu_efektif_jam", label: "6. Waktu efektif (4 – 5) (Jam)", type: "number", step: "0.01", readonly: true },
        { key: "sampah_diolah_ton", label: "7. Estimasi Sampah diolah (ton)", type: "number", step: "0.01" },
        { key: "kapasitas_aktual", label: "8. Kapasitas olah aktual (7 / 6) (ton/jam)", type: "number", step: "0.1", readonly: true },
        { key: "performa_pct", label: "9. Performa (8 / 2) (%)", type: "number", step: "0.1", readonly: true },
        { key: "produksi_bale", label: "10. Produksi Bale RDF (bale)", type: "number", step: "1" },
        { key: "est_rdf_ton", label: "11. Estimasi produksi RDF (ton)", type: "number", step: "0.01" },
        { key: "est_residu_ton", label: "12. Estimasi residu (ton)", type: "number", step: "0.01" },
        { key: "moisture_pct", label: "13. Moisture RDF (%)", type: "text", placeholder: "- %" },
        { key: "temp_f1_t1", label: "14a. Furnace 1 — T1 (°C)", type: "number", step: "0.1" },
        { key: "temp_f1_t2", label: "14b. Furnace 1 — T2 (°C)", type: "number", step: "0.1" },
        { key: "temp_f1_t3", label: "14c. Furnace 1 — T3 (°C)", type: "number", step: "0.1" },
        { key: "temp_f2_t1", label: "14d. Furnace 2 — T1 (°C)", type: "number", step: "0.1" },
        { key: "temp_f2_t2", label: "14e. Furnace 2 — T2 (°C)", type: "number", step: "0.1" },
        { key: "temp_f2_t3", label: "14f. Furnace 2 — T3 (°C)", type: "number", step: "0.1" },
        { key: "gangguan_utama", label: "15. Gangguan utama", type: "text", placeholder: "-" },
        { key: "kondisi_akhir", label: "16. Kondisi akhir", type: "text", placeholder: "Selesai / -" },
      ];
      kBody.innerHTML = kRows.map((r) => `
        <tr>
          <td><strong>${r.label}</strong></td>
          ${["1", "2", "3"].map((ln) => `
            <td>
              <input type="${r.type}" ${r.step ? `step="${r.step}"` : ""} ${r.readonly ? "readonly" : ""}
                id="rptL${ln}_${r.key}" data-line="${ln}" data-lkey="${r.key}"
                placeholder="${r.placeholder || ""}" />
            </td>
          `).join("")}
        </tr>
      `).join("");
    }

    if (gBody && gBody.children.length === 0) {
      const gRows = [
        { key: "g_peralatan", label: "1. Peralatan/komponen gangguan", type: "text" },
        { key: "g_jenis", label: "2. Jenis gangguan", type: "text" },
        { key: "g_lama_jam", label: "3. Lama gangguan (Jam)", type: "text" },
        { key: "g_tindakan", label: "4. Tindakan KSO/Asiana", type: "text" },
        { key: "g_status", label: "5. Status penanganan", type: "text" },
        { key: "g_eta", label: "6. Perkiraan kembali normal", type: "text" },
        { key: "g_eskalasi", label: "7. Perlu eskalasi (Tidak / Ya)", type: "select", options: ["-", "Tidak", "Ya"] },
      ];
      gBody.innerHTML = gRows.map((r) => `
        <tr>
          <td><strong>${r.label}</strong></td>
          ${["1", "2", "3"].map((ln) => `
            <td>
              ${r.type === "select"
                ? `<select id="rptL${ln}_${r.key}" data-line="${ln}" data-lkey="${r.key}">
                    ${r.options.map((o) => `<option value="${o}">${o}</option>`).join("")}
                   </select>`
                : `<input type="text" id="rptL${ln}_${r.key}" data-line="${ln}" data-lkey="${r.key}" placeholder="-" />`
              }
            </td>
          `).join("")}
        </tr>
      `).join("");
    }

    if (mBody && mBody.children.length === 0) {
      mBody.innerHTML = MOISTURE_POINTS.map((pt) => `
        <tr>
          <td><strong>${pt.label}</strong></td>
          ${["1", "2", "3"].map((ln) => `
            <td>
              <input type="number" step="0.1" min="0" max="100"
                id="rptM${ln}_${pt.key}" data-mline="${ln}" data-mkey="${pt.key}" placeholder="-" />
            </td>
          `).join("")}
        </tr>
      `).join("");
    }
  }

  // ============================================================
  // AUTO-PULL & KALKULASI DATA DARI STATE APLIKASI
  // ============================================================
  async function fetchDailyPeaksForDate(tgl) {
    const empty = { "1": { maxTt1: 0, maxTt2: 0, maxTt3: 0 }, "2": { maxTt1: 0, maxTt2: 0, maxTt3: 0 }, "3": { maxTt1: 0, maxTt2: 0, maxTt3: 0 } };
    try {
      if (typeof fetchScadaEndpoint === "function") {
        const scadaRes = await fetchScadaEndpoint(`/api/scada/daily-peaks?date=${encodeURIComponent(tgl)}`, 4000);
        if (scadaRes && scadaRes.ok && scadaRes.peaks) {
          for (const ln of ["1", "2", "3"]) {
            if (scadaRes.peaks[ln]) empty[ln] = { ...empty[ln], ...scadaRes.peaks[ln] };
          }
          return empty;
        }
      }
    } catch { }
    try {
      if (typeof isSupabaseMode === "function" && isSupabaseMode()) {
        const rows = await supabaseRest(`scada_daily_telemetry?tanggal=eq.${tgl}&select=*`);
        for (const r of (rows || [])) {
          const ln = String(r.line || "");
          if (empty[ln]) {
            empty[ln] = {
              maxTt1: Number(r.max_tt1) || 0,
              maxTt2: Number(r.max_tt2) || 0,
              maxTt3: Number(r.max_tt3) || 0,
            };
          }
        }
      }
    } catch { }
    return empty;
  }

  function computeAutoData(tgl) {
    const todayStr = getProdDateToday();
    const shiftFilter = el("rptShiftFilter")?.value || "all";
    const targetOlah = Number(el("rptConstTargetOlah")?.value) || 56;
    const kapGudang = Number(el("rptConstKapGudang")?.value) || 1250;

    // 1. Timbangan
    const timbRows = (state.timbanganHistory || []).filter((r) => r.tanggal === tgl);
    let allRow = timbRows.find((r) => String(r.line) === "ALL") || null;
    if (!allRow && tgl === todayStr && state.timbanganLive) {
      allRow = {
        input_kg: state.timbanganLive.totalKg || 0,
        input_rit: state.timbanganLive.totalRit || 0,
        residu_out_kg: state.timbanganLive.outputs?.residuKg || 0,
        rdf_out_kg: state.timbanganLive.outputs?.rdfKg || 0,
        rdf_out_rit: state.timbanganLive.outputs?.rdfRit || 0,
        dwelling_min: state.timbanganLive.dwellingMin || 0,
      };
    }

    const rptBaleInfo = typeof getActualBaleWeightInfo === "function"
      ? getActualBaleWeightInfo(allRow ? [allRow] : [])
      : { kgPerBale: 0, tonPerBale: 0 };
    const rptKgPerBale = rptBaleInfo.kgPerBale || 0;
    const rptTonPerBale = rptBaleInfo.tonPerBale || 0;

    const suplaiTon = allRow ? Number(((Number(allRow.input_kg) || 0) / 1000).toFixed(2)) : 0;
    const ritasi = allRow ? (Number(allRow.input_rit) || 0) : 0;
    const dwelling = allRow && allRow.dwelling_min ? Number(Number(allRow.dwelling_min).toFixed(1)) : 0;
    const residuTotalTon = allRow ? Number(((Number(allRow.residu_out_kg) || 0) / 1000).toFixed(2)) : 0;
    const offtakerTon = allRow ? Number(((Number(allRow.rdf_out_kg) || 0) / 1000).toFixed(2)) : 0;
    const offtakerBale = offtakerTon > 0 && rptTonPerBale > 0 ? Math.round(offtakerTon / rptTonPerBale) : 0;

    // 2. Per Line (Kalender penuh 00:00:00 - 23:59:59 pada tanggal tgl)
    const { startMs: winStartMs, endMs: winEndMs } = toDayWindowMs(tgl);
    const activeLines = [];
    let totalBale = 0;
    let totalSampahDiolah = 0;
    const lineData = { "1": {}, "2": {}, "3": {} };

    for (const ln of ["1", "2", "3"]) {
      // Bale: prioritaskan timeline events (berdasarkan timestamp kalender 00:00-23:59), fallback ke baleHistory
      const evOnDay = (state.baleTimelineEvents || []).filter((ev) => {
        if (!ev || !ev.ts || String(ev.line || "1") !== ln) return false;
        const evDate = typeof getLocalDateStr === "function" ? getLocalDateStr(new Date(ev.ts)) : "";
        if (evDate !== tgl) return false;
        if (shiftFilter !== "all" && String(ev.shift || "Shift 1") !== shiftFilter) return false;
        return true;
      });
      const baleLine = evOnDay.length > 0
        ? evOnDay.reduce((s, ev) => s + (Number(ev.delta) || 0), 0)
        : (state.baleHistory || [])
            .filter((b) => {
              if (b.tanggal !== tgl || String(b.line || "1") !== ln) return false;
              if (shiftFilter !== "all" && String(b.shift || "Shift 1") !== shiftFilter) return false;
              return true;
            })
            .reduce((s, b) => s + (Number(b.total_bale) || 0), 0);
      const rdfTonLine = Number((baleLine * rptTonPerBale).toFixed(2));
      const sampahDiolahLine = baleLine > 0 ? Number((rdfTonLine / 0.675).toFixed(2)) : 0;

      // Sesi Produksi: hitung irisan waktu di dalam [00:00:00, 23:59:59] tanggal tgl
      const grossMin = (state.prodSessions || [])
        .filter((s) => {
          if (String(s.line) !== ln) return false;
          if (shiftFilter !== "all" && s.shift && String(s.shift) !== shiftFilter) return false;
          return true;
        })
        .reduce((acc, s) => acc + calcClippedMinutes(s.tanggal, s.waktu_mulai, s.waktu_selesai ? s.tanggal : "", s.waktu_selesai, winStartMs, winEndMs), 0);
      const jamAktual = Number((grossMin / 60).toFixed(2));

      // Problem Logs: hitung irisan downtime di dalam [00:00:00, 23:59:59] tanggal tgl
      const lineLogsAll = (state.logs || []).filter((l) => {
        if (String(l.line) !== ln) return false;
        if (shiftFilter !== "all" && l.shift && String(l.shift) !== shiftFilter) return false;
        return calcClippedMinutes(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs) > 0;
      });
      const dtMin = lineLogsAll
        .filter((l) => l.menghambat_produksi === true)
        .reduce((acc, l) => acc + calcClippedMinutes(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs), 0);
      const jamHenti = Number((dtMin / 60).toFixed(2));
      const jamEfektif = Number(Math.max(0, jamAktual - jamHenti).toFixed(2));
      const kapAktual = jamEfektif > 0 ? Number((sampahDiolahLine / jamEfektif).toFixed(1)) : 0;
      const perfPct = kapAktual > 0 ? Number(((kapAktual / targetOlah) * 100).toFixed(1)) : 0;

      if (baleLine > 0 || jamAktual > 0) activeLines.push(`Line ${ln}`);
      totalBale += baleLine;
      totalSampahDiolah += sampahDiolahLine;

      // Gangguan utama per line
      const lineLogs = lineLogsAll.sort((a, b) => {
        if (Boolean(b.menghambat_produksi) !== Boolean(a.menghambat_produksi)) {
          return b.menghambat_produksi ? 1 : -1;
        }
        return (Number(b.durasi_menit) || 0) - (Number(a.durasi_menit) || 0);
      });

      const hasOpen = lineLogs.some((l) => !l.jam_problem_selesai);
      const peralatan = lineLogs.length > 0
        ? lineLogs.slice(0, 3).map((l) => `${l.kode} (${l.nama_equipment})`).join("; ")
        : "-";
      const jenis = lineLogs.length > 0
        ? lineLogs.slice(0, 3).map((l) => l.deskripsi_kendala).join("; ")
        : "-";
      const totalLogMin = lineLogs.reduce((s, l) => s + (typeof getEffectiveDurationMinutes === "function" ? getEffectiveDurationMinutes(l).minutes : (Number(l.durasi_menit) || 0)), 0);
      const lamaJam = lineLogs.length > 0 ? Number((totalLogMin / 60).toFixed(2)).toString() : "-";
      const tindakan = lineLogs.length > 0
        ? (lineLogs.map((l) => l.deskripsi_kegiatan_perbaikan).filter(Boolean).join("; ") || (hasOpen ? "Sedang Perbaikan" : "-"))
        : "-";
      const statusPenanganan = lineLogs.length === 0 ? "-" : hasOpen ? "On Progress" : "Selesai";
      const eta = lineLogs.map((l) => l.estimasi_normal).filter(Boolean).join("; ") || "-";
      const eskalasi = lineLogs.length === 0 ? "-" : lineLogs.some((l) => l.perlu_eskalasi) ? "Ya" : "Tidak";
      const gangguanRingkas = lineLogs.length > 0 ? lineLogs[0].deskripsi_kendala : "-";
      const kondisiAkhir = lineLogs.length === 0 ? (baleLine > 0 || jamAktual > 0 ? "Selesai" : "-") : (hasOpen ? "On Progress" : "Selesai");

      const peak = reportState.peaks[ln] || { maxTt1: 0, maxTt2: 0, maxTt3: 0 };
      const pf1 = peak.f1 || { maxTt1: peak.maxTt1 || 0, maxTt2: peak.maxTt2 || 0, maxTt3: peak.maxTt3 || 0 };
      const pf2 = peak.f2 || { maxTt1: 0, maxTt2: 0, maxTt3: 0 };

      lineData[ln] = {
        waktu_tersedia: shiftFilter === "all" ? "16 jam (2 Shift)" : "8 jam (1 Shift)",
        waktu_aktual_jam: jamAktual,
        waktu_henti_jam: jamHenti,
        waktu_efektif_jam: jamEfektif,
        sampah_diolah_ton: sampahDiolahLine,
        kapasitas_aktual: kapAktual,
        performa_pct: perfPct,
        produksi_bale: baleLine,
        est_rdf_ton: rdfTonLine,
        est_residu_ton: 0,
        moisture_pct: "",
        temp_f1_t1: pf1.maxTt1 || 0,
        temp_f1_t2: pf1.maxTt2 || 0,
        temp_f1_t3: pf1.maxTt3 || 0,
        temp_f2_t1: pf2.maxTt1 || 0,
        temp_f2_t2: pf2.maxTt2 || 0,
        temp_f2_t3: pf2.maxTt3 || 0,
        gangguan_utama: gangguanRingkas,
        kondisi_akhir: kondisiAkhir,
        g_peralatan: peralatan,
        g_jenis: jenis,
        g_lama_jam: lamaJam,
        g_tindakan: tindakan,
        g_status: statusPenanganan,
        g_eta: eta,
        g_eskalasi: eskalasi,
      };
    }

    // Alokasi residu per line
    if (residuTotalTon > 0) {
      if (totalSampahDiolah > 0) {
        for (const ln of ["1", "2", "3"]) {
          lineData[ln].est_residu_ton = Number(((lineData[ln].sampah_diolah_ton / totalSampahDiolah) * residuTotalTon).toFixed(2));
        }
      } else {
        lineData["1"].est_residu_ton = residuTotalTon;
      }
    }

    const estRdfTotal = Number((totalBale * rptTonPerBale).toFixed(2));
    const yieldPct = suplaiTon > 0 && estRdfTotal > 0
      ? Number(((estRdfTotal / suplaiTon) * 100).toFixed(1))
      : totalSampahDiolah > 0 && estRdfTotal > 0
        ? Number(((estRdfTotal / totalSampahDiolah) * 100).toFixed(1))
        : 0;

    // 3. Bunker & Gudang
    let stokBunkerKg = 0;
    for (const ln of ["1", "2", "3"]) {
      const cal = (state.bunkerCalibrations || []).find((c) => String(c.line) === ln && c.tanggal <= tgl);
      if (cal) {
        const inSince = (state.timbanganHistory || [])
          .filter((r) => String(r.line) === ln && r.tanggal >= cal.tanggal && r.tanggal <= tgl)
          .reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
        const baleSince = (state.baleHistory || [])
          .filter((r) => String(r.line || "1") === ln && r.tanggal >= cal.tanggal && r.tanggal <= tgl)
          .reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
        const procSince = Math.round((baleSince * rptKgPerBale) / 0.675);
        stokBunkerKg += Math.max(0, (Number(cal.stok_awal_kg) || 0) + inSince - procSince);
      }
    }
    const stokBunkerTon = Number((stokBunkerKg / 1000).toFixed(1));

    let stokGudangBale = 0;
    let stokGudangTon = 0;
    const gCal = (state.bunkerCalibrations || []).find((c) => String(c.line) === "GUDANG_RDF" && c.tanggal <= tgl);
    if (gCal) {
      const calTs = gCal.created_at ? new Date(gCal.created_at).getTime() : 0;
      const prodAfterDayKg = (state.baleHistory || [])
        .filter((r) => r.tanggal > gCal.tanggal && r.tanggal <= tgl)
        .reduce((s, r) => s + (Number(r.total_bale) || 0), 0) * rptKgPerBale;
      const prodSameDayAfterCalKg = calTs > 0
        ? (state.baleTimelineEvents || [])
            .filter((ev) => ev && ev.ts > calTs && typeof getLocalDateStr === "function" && getLocalDateStr(new Date(ev.ts)) === gCal.tanggal && gCal.tanggal <= tgl)
            .reduce((s, ev) => s + (Number(ev.delta) || 0), 0) * rptKgPerBale
        : 0;
      const prodSinceKg = prodAfterDayKg + prodSameDayAfterCalKg;
      const outSinceKg = (state.timbanganHistory || [])
        .filter((r) => String(r.line) === "ALL" && r.tanggal > gCal.tanggal && r.tanggal <= tgl)
        .reduce((s, r) => s + (Number(r.rdf_out_kg) || 0), 0);
      const saldoKg = Math.max(0, (Number(gCal.stok_awal_kg) || 0) + prodSinceKg - outSinceKg);
      stokGudangTon = Number((saldoKg / 1000).toFixed(1));
      stokGudangBale = rptKgPerBale > 0 ? Math.round(saldoKg / rptKgPerBale) : 0;
    }

    // 4. Tren H-1
    const prevDate = shiftDateStr(tgl, -1);
    const prevBale = (state.baleHistory || [])
      .filter((b) => b.tanggal === prevDate)
      .reduce((s, b) => s + (Number(b.total_bale) || 0), 0);
    let trenH1 = "-";
    if (totalBale > 0 || prevBale > 0) {
      const diff = totalBale - prevBale;
      trenH1 = diff > 0 ? `Naik +${diff} bale vs H-1` : diff < 0 ? `Turun ${diff} bale vs H-1` : "Stabil dibanding H-1";
    }

    reportState.autoValues = {
      status_plant: activeLines.length > 0 ? "BEROPERASI" : "TIDAK BEROPERASI",
      tren_h1: trenH1,
      jalur_operasional: activeLines.length > 0 ? activeLines.join(", ") : "-",
      suplai_ton: suplaiTon,
      ritasi,
      dwelling,
      sampah_diolah: Number(totalSampahDiolah.toFixed(2)),
      total_bale: totalBale,
      est_rdf_ton: estRdfTotal,
      yield_pct: yieldPct,
      residu_ton: residuTotalTon,
      stok_bunker_ton: stokBunkerTon,
      stok_gudang_bale: stokGudangBale,
      stok_gudang_ton: stokGudangTon,
      offtaker_bale: offtakerBale,
      offtaker_ton: offtakerTon,
    };
    reportState.lineAuto = lineData;
  }

  function applyComputedToInputs() {
    document.querySelectorAll("[data-ovr]").forEach((inp) => {
      const key = inp.dataset.ovr;
      const hasOvr = key in reportState.overrides;
      const val = hasOvr ? reportState.overrides[key] : reportState.autoValues[key];
      inp.value = val !== undefined && val !== null ? String(val) : "";
      inp.classList.toggle("rpt-is-override", hasOvr);
    });

    for (const ln of ["1", "2", "3"]) {
      const autoL = reportState.lineAuto[ln] || {};
      const ovrL = reportState.lineOverrides[ln] || {};
      Object.keys(autoL).forEach((k) => {
        const inp = el(`rptL${ln}_${k}`);
        if (!inp) return;
        const hasOvr = k in ovrL;
        const val = hasOvr ? ovrL[k] : autoL[k];
        inp.value = val !== undefined && val !== null ? String(val) : "";
        inp.classList.toggle("rpt-is-override", hasOvr);
      });
    }
    recalcDerivedUI();
  }

  function recalcDerivedUI() {
    // 1. Auto-link Moisture: prioritaskan Baler dari GSheet, fallback rata-rata Outlet Rotary Dryer 1 & 2
    const summaryParts = [];
    for (const ln of ["1", "2", "3"]) {
      const m1 = parseFloat(el(`rptM${ln}_out_dryer_1`)?.value);
      const m2 = parseFloat(el(`rptM${ln}_out_dryer_2`)?.value);
      const vals = [m1, m2].filter((v) => Number.isFinite(v));
      if (!(reportState.lineOverrides[ln]?.moisture_pct)) {
        if (reportState.labBalerMoisture[ln] !== null && reportState.labBalerMoisture[ln] !== undefined) {
          if (el(`rptL${ln}_moisture_pct`)) el(`rptL${ln}_moisture_pct`).value = String(reportState.labBalerMoisture[ln]);
        } else if (vals.length > 0) {
          const avg = (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
          if (el(`rptL${ln}_moisture_pct`)) el(`rptL${ln}_moisture_pct`).value = avg;
        }
      }
      const curM = el(`rptL${ln}_moisture_pct`)?.value;
      if (curM !== "" && curM !== undefined && curM !== null) {
        summaryParts.push({ ln, val: curM });
      }
    }
    if (el("rptMoistureSummary") && !el("rptMoistureSummary").dataset.manualEdited) {
      if (summaryParts.length === 0) {
        el("rptMoistureSummary").value = "- %";
      } else if (summaryParts.length === 1) {
        el("rptMoistureSummary").value = `${summaryParts[0].val} % (Line ${summaryParts[0].ln})`;
      } else {
        el("rptMoistureSummary").value = summaryParts.map((x) => `${x.val}% (Line ${x.ln})`).join(" • ");
      }
    }

    // 2. Hitung ulang baris rumus per Line (Baris 6 = 4 - 5, Baris 8 = 7 / 6, Baris 9 = 8 / 2)
    const targetOlah = Number(el("rptConstTargetOlah")?.value) || 56;
    for (const ln of ["1", "2", "3"]) {
      const aktual = Number(el(`rptL${ln}_waktu_aktual_jam`)?.value) || 0;
      const henti = Number(el(`rptL${ln}_waktu_henti_jam`)?.value) || 0;
      const efektif = Math.max(0, aktual - henti);
      const diolah = Number(el(`rptL${ln}_sampah_diolah_ton`)?.value) || 0;
      const kapAktual = efektif > 0 ? diolah / efektif : 0;
      const perf = kapAktual > 0 ? (kapAktual / targetOlah) * 100 : 0;
      if (el(`rptL${ln}_waktu_efektif_jam`)) el(`rptL${ln}_waktu_efektif_jam`).value = Number(efektif.toFixed(2));
      if (el(`rptL${ln}_kapasitas_aktual`)) el(`rptL${ln}_kapasitas_aktual`).value = Number(kapAktual.toFixed(1));
      if (el(`rptL${ln}_performa_pct`)) el(`rptL${ln}_performa_pct`).value = Number(perf.toFixed(1));
    }

    // 3. Sisa Kapasitas Gudang
    const kapGudang = Number(el("rptConstKapGudang")?.value) || 1250;
    const stokBale = Number(el("rptStokGudangBale")?.value) || 0;
    const sisaBale = Math.max(0, kapGudang - stokBale);
    const sisaPct = kapGudang > 0 ? Math.round((sisaBale / kapGudang) * 100) : 0;
    if (el("rptSisaGudangPreview")) {
      el("rptSisaGudangPreview").textContent = `${fmtRibuanId(kapGudang)} – ${fmtRibuanId(stokBale)} = ${fmtRibuanId(sisaBale)} bale (${sisaPct}%)`;
    }

    // 4. Preview Kesimpulan
    if (el("rptKesimpulanPreview")) {
      const p = el("rptKsmPlant")?.value || "STABIL/TERKENDALI";
      const b = el("rptKsmBunker")?.value || "aman";
      const g = el("rptKsmGudang")?.value || "aman";
      const l = el("rptKsmLingkungan")?.value || "aman";
      el("rptKesimpulanPreview").innerHTML = `Secara keseluruhan kondisi RDF Plant Rorotan <strong>${p}</strong>. Kondisi bunker <strong>${b}</strong>, kapasitas gudang <strong>${g}</strong>, serta kebersihan dan kondisi lingkungan plant <strong>${l}</strong>.`;
    }
  }

  // ============================================================
  // SIMPAN & MUAT DRAFT (SUPABASE + FALLBACK LOKAL)
  // ============================================================
  function collectReportPayload() {
    const tanggal = el("rptTanggal")?.value || getProdDateToday();
    const moisture = { "1": {}, "2": {}, "3": {} };
    for (const ln of ["1", "2", "3"]) {
      for (const pt of MOISTURE_POINTS) {
        const v = el(`rptM${ln}_${pt.key}`)?.value;
        if (v !== "" && v !== undefined) moisture[ln][pt.key] = v;
      }
    }
    return {
      tanggal,
      cutoff_jam: el("rptCutoffJam")?.value || "",
      status_dokumen: el("rptStatusDokumen")?.value || "draft",
      overrides_json: {
        plant: reportState.overrides,
        lines: reportState.lineOverrides,
        moisture_summary: el("rptMoistureSummary")?.value || "",
        catatan_lain: el("rptCatatanLain")?.value || "-",
        status_keseluruhan: el("rptStatusKeseluruhan")?.value || "Stabil",
      },
      moisture_json: moisture,
      bunker_offtaker_json: {
        waktu_tinggal: el("rptWaktuTinggalBunker")?.value || "-",
        status_bunker: el("rptStatusBunker")?.value || "Terkendali",
        status_gudang: el("rptStatusGudang")?.value || "Normal",
        status_offtaker: el("rptStatusOfftaker")?.value || "Stabil",
        kendala_offtaker: el("rptKendalaOfftaker")?.value || "Normal",
        normal_offtaker: el("rptNormalOfftaker")?.value || "Normal",
        aliran_material: el("rptAliranMaterial")?.value || "Normal",
      },
      hse_kebauan_k3_json: {
        kebersihan_status: el("rptKebersihanStatus")?.value || "Normal",
        kebersihan_narasi: el("rptKebersihanNarasi")?.value || "Normal",
        material_tercecer: el("rptMaterialTercecer")?.value || "Tidak ada",
        kondisi_bunker: el("rptKondisiBunkerArea")?.value || "Normal",
        kondisi_gudang: el("rptKondisiGudangArea")?.value || "Normal",
        kondisi_residu: el("rptKondisiResiduArea")?.value || "Normal",
        ket_residu: el("rptKetResidu")?.value || "Diangkut ke TPST Bantargebang",
        kondisi_lindi: el("rptKondisiLindiArea")?.value || "Normal",
        ket_lindi: el("rptKetLindi")?.value || "Dialirkan dan diolah di WWTP",
        kondisi_akses: el("rptKondisiAkses")?.value || "Normal",
        kondisi_kebauan: el("rptKondisiKebauan")?.value || "Normal",
        neg_pressure: el("rptNegPressure")?.value || "Data belum tersedia",
        status_deodorizer: el("rptStatusDeodorizer")?.value || "Normal",
        sistem_kebauan: el("rptSistemKebauan")?.value || "Beroperasi",
        sumber_kebauan: el("rptSumberKebauan")?.value || "Potensi rilis kebauan dari bunker",
        tindakan_kebauan: el("rptTindakanKebauan")?.value || "Penutupan pintu hanggar dan pengoperasian water mist",
        hasil_kebauan: el("rptHasilKebauan")?.value || "Cukup efektif",
        kondisi_k3: el("rptKondisiK3")?.value || "Aman",
        insiden_k3: el("rptInsidenK3")?.value || "-",
        keluhan_warga: el("rptKeluhanWarga")?.value || "-",
        tindak_lanjut_k3: el("rptTindakLanjutK3")?.value || "",
      },
      proyeksi_eksekutif_json: {
        dampak_utama: el("rptDampakUtama")?.value || "-",
        tindakan_dilakukan: el("rptTindakanDilakukan")?.value || "-",
        tindakan_pengendalian: el("rptTindakanPengendalian")?.value || "",
        risiko_utama: el("rptRisikoUtama")?.value || "-",
        proyeksi_24_status: el("rptProyeksi24Status")?.value || "PERLU PENGENDALIAN",
        proyeksi_24_ket: el("rptProyeksi24Ket")?.value || "",
        proyeksi_48_status: el("rptProyeksi48Status")?.value || "PERLU PENGENDALIAN",
        proyeksi_48_ket: el("rptProyeksi48Ket")?.value || "",
        target_besok: el("rptTargetBesok")?.value || "",
        perlu_arahan: el("rptPerluArahan")?.value || "Tidak",
        arahan_ket: el("rptArahanKet")?.value || "NIHIL",
        ksm_plant: el("rptKsmPlant")?.value || "STABIL/TERKENDALI",
        ksm_bunker: el("rptKsmBunker")?.value || "aman",
        ksm_gudang: el("rptKsmGudang")?.value || "aman",
        ksm_lingkungan: el("rptKsmLingkungan")?.value || "aman",
      },
      signatories_json: {
        pm_name: el("rptSignPMName")?.value || "Rufidi Chandra",
        pengawas_name: el("rptSignPengawasName")?.value || "Muhammad Andika Firmansyah",
        pengawas_nip: el("rptSignPengawasNip")?.value || "NIP 199208062019031019",
        kadis_name: el("rptSignKadisName")?.value || "Julius Monangta",
        kadis_nip: el("rptSignKadisNip")?.value || "NIP 198309212001121001",
        waktu_op: el("rptConstWaktuOp")?.value || "2 shift × 8 jam = 16 jam/hari",
        kap_desain: el("rptConstKapDesain")?.value || "833",
        total_kap: el("rptConstTotalKap")?.value || "±2.500 ton/hari",
        target_olah: el("rptConstTargetOlah")?.value || "56",
        kap_gudang: el("rptConstKapGudang")?.value || "1250",
        ambang_neg: el("rptConstAmbangNeg")?.value || "-",
      },
      updated_by: state.currentUser?.full_name || state.currentUser?.username || "",
    };
  }

  function applySavedReportToUI(rec, { skipOverrides = false } = {}) {
    if (!rec) return;
    if (!skipOverrides) {
      if (rec.cutoff_jam !== undefined && el("rptCutoffJam")) el("rptCutoffJam").value = rec.cutoff_jam || "";
      if (rec.status_dokumen && el("rptStatusDokumen")) el("rptStatusDokumen").value = rec.status_dokumen;
      const ovr = rec.overrides_json || {};
      reportState.overrides = ovr.plant || {};
      reportState.lineOverrides = ovr.lines || { "1": {}, "2": {}, "3": {} };
      if (ovr.moisture_summary !== undefined && el("rptMoistureSummary")) el("rptMoistureSummary").value = ovr.moisture_summary;
      if (ovr.catatan_lain !== undefined && el("rptCatatanLain")) el("rptCatatanLain").value = ovr.catatan_lain;
      if (ovr.status_keseluruhan && el("rptStatusKeseluruhan")) el("rptStatusKeseluruhan").value = ovr.status_keseluruhan;

      const m = rec.moisture_json || {};
      for (const ln of ["1", "2", "3"]) {
        for (const pt of MOISTURE_POINTS) {
          const inp = el(`rptM${ln}_${pt.key}`);
          if (inp) inp.value = m[ln]?.[pt.key] ?? "";
        }
      }
    }

    const bo = rec.bunker_offtaker_json || {};
    if (bo.waktu_tinggal !== undefined) el("rptWaktuTinggalBunker").value = bo.waktu_tinggal;
    if (bo.status_bunker) el("rptStatusBunker").value = bo.status_bunker;
    if (bo.status_gudang) el("rptStatusGudang").value = bo.status_gudang;
    if (bo.status_offtaker) el("rptStatusOfftaker").value = bo.status_offtaker;
    if (bo.kendala_offtaker !== undefined) el("rptKendalaOfftaker").value = bo.kendala_offtaker;
    if (bo.normal_offtaker !== undefined) el("rptNormalOfftaker").value = bo.normal_offtaker;
    if (bo.aliran_material !== undefined) el("rptAliranMaterial").value = bo.aliran_material;

    const hse = rec.hse_kebauan_k3_json || {};
    const hseMap = {
      rptKebersihanStatus: "kebersihan_status", rptKebersihanNarasi: "kebersihan_narasi",
      rptMaterialTercecer: "material_tercecer", rptKondisiBunkerArea: "kondisi_bunker",
      rptKondisiGudangArea: "kondisi_gudang", rptKondisiResiduArea: "kondisi_residu",
      rptKetResidu: "ket_residu", rptKondisiLindiArea: "kondisi_lindi",
      rptKetLindi: "ket_lindi", rptKondisiAkses: "kondisi_akses",
      rptKondisiKebauan: "kondisi_kebauan", rptNegPressure: "neg_pressure",
      rptStatusDeodorizer: "status_deodorizer", rptSistemKebauan: "sistem_kebauan",
      rptSumberKebauan: "sumber_kebauan", rptTindakanKebauan: "tindakan_kebauan",
      rptHasilKebauan: "hasil_kebauan", rptKondisiK3: "kondisi_k3",
      rptInsidenK3: "insiden_k3", rptKeluhanWarga: "keluhan_warga",
      rptTindakLanjutK3: "tindak_lanjut_k3",
    };
    Object.entries(hseMap).forEach(([id, k]) => {
      if (hse[k] !== undefined && el(id)) el(id).value = hse[k];
    });

    const pr = rec.proyeksi_eksekutif_json || {};
    const prMap = {
      rptDampakUtama: "dampak_utama", rptTindakanDilakukan: "tindakan_dilakukan",
      rptTindakanPengendalian: "tindakan_pengendalian", rptRisikoUtama: "risiko_utama",
      rptProyeksi24Status: "proyeksi_24_status", rptProyeksi24Ket: "proyeksi_24_ket",
      rptProyeksi48Status: "proyeksi_48_status", rptProyeksi48Ket: "proyeksi_48_ket",
      rptTargetBesok: "target_besok", rptPerluArahan: "perlu_arahan",
      rptArahanKet: "arahan_ket", rptKsmPlant: "ksm_plant",
      rptKsmBunker: "ksm_bunker", rptKsmGudang: "ksm_gudang",
      rptKsmLingkungan: "ksm_lingkungan",
    };
    Object.entries(prMap).forEach(([id, k]) => {
      if (pr[k] !== undefined && el(id)) el(id).value = pr[k];
    });

    const sg = rec.signatories_json || {};
    const sgMap = {
      rptSignPMName: "pm_name", rptSignPengawasName: "pengawas_name",
      rptSignPengawasNip: "pengawas_nip", rptSignKadisName: "kadis_name",
      rptSignKadisNip: "kadis_nip", rptConstWaktuOp: "waktu_op",
      rptConstKapDesain: "kap_desain", rptConstTotalKap: "total_kap",
      rptConstTargetOlah: "target_olah", rptConstKapGudang: "kap_gudang",
      rptConstAmbangNeg: "ambang_neg",
    };
    Object.entries(sgMap).forEach(([id, k]) => {
      if (sg[k] !== undefined && el(id)) el(id).value = sg[k];
    });
  }

  async function fetchSavedReport(tgl) {
    // 1. Coba Supabase
    if (typeof isSupabaseMode === "function" && isSupabaseMode()) {
      try {
        const rows = await supabaseRest(`daily_plant_reports?tanggal=eq.${tgl}&select=*`);
        if (rows && rows[0]) return rows[0];
      } catch { }
    }
    // 2. Coba scada-server lokal
    try {
      if (typeof fetchScadaEndpoint === "function") {
        const res = await fetchScadaEndpoint(`/api/daily-reports?date=${encodeURIComponent(tgl)}`, 3000);
        if (res && res.ok && res.report) return res.report;
      }
    } catch { }
    // 3. Fallback localStorage
    try {
      const raw = localStorage.getItem(`daily_report_${tgl}`);
      if (raw) return JSON.parse(raw);
    } catch { }
    return null;
  }

  async function saveReport() {
    const payload = collectReportPayload();
    const btn = el("rptSaveBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
    try {
      localStorage.setItem(`daily_report_${payload.tanggal}`, JSON.stringify(payload));
      let savedCloud = false;
      if (typeof isSupabaseMode === "function" && isSupabaseMode()) {
        try {
          await supabaseRest("daily_plant_reports?on_conflict=tanggal", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates" },
            body: JSON.stringify({ ...payload, updated_at: new Date().toISOString() }),
          });
          savedCloud = true;
        } catch (err) {
          console.warn("Supabase daily_plant_reports save:", err.message);
        }
      }
      try {
        const base = typeof window.getScadaApiBase === "function"
          ? window.getScadaApiBase()
          : String(window.APP_CONFIG?.SCADA_API_URL || "").replace(/\/+$/, "");
        await fetch(`${base}/api/daily-reports`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
          body: JSON.stringify(payload),
        }).catch(() => {});
      } catch { }

      if (el("rptSaveMeta")) {
        el("rptSaveMeta").textContent = `Tersimpan (${payload.status_dokumen.toUpperCase()}) • ${new Date().toLocaleTimeString("id-ID")}${savedCloud ? " • Cloud" : " • Lokal"}`;
      }
      showToast(`Laporan tanggal ${payload.tanggal} berhasil disimpan!`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "💾 Simpan Laporan"; }
    }
  }

  // ============================================================
  // ENGINE GENERATOR .DOCX (JSZip + DOMParser + OOXML Namespace)
  // ============================================================
  function buildRunProps(xmlDoc, { bold = false, strike = false, sizeHalfPt = "24", font = "Times New Roman" } = {}) {
    const rPr = xmlDoc.createElementNS(W_NS, "w:rPr");
    const rFonts = xmlDoc.createElementNS(W_NS, "w:rFonts");
    rFonts.setAttributeNS(W_NS, "w:ascii", font);
    rFonts.setAttributeNS(W_NS, "w:hAnsi", font);
    rFonts.setAttributeNS(W_NS, "w:eastAsia", font);
    rFonts.setAttributeNS(W_NS, "w:cs", font);
    rPr.appendChild(rFonts);
    if (bold) {
      rPr.appendChild(xmlDoc.createElementNS(W_NS, "w:b"));
      rPr.appendChild(xmlDoc.createElementNS(W_NS, "w:bCs"));
    }
    if (strike) {
      rPr.appendChild(xmlDoc.createElementNS(W_NS, "w:strike"));
    }
    const sz = xmlDoc.createElementNS(W_NS, "w:sz");
    sz.setAttributeNS(W_NS, "w:val", String(sizeHalfPt));
    const szCs = xmlDoc.createElementNS(W_NS, "w:szCs");
    szCs.setAttributeNS(W_NS, "w:val", String(sizeHalfPt));
    rPr.appendChild(sz);
    rPr.appendChild(szCs);
    return rPr;
  }

  function makeRun(xmlDoc, text, opts = {}) {
    const r = xmlDoc.createElementNS(W_NS, "w:r");
    r.appendChild(buildRunProps(xmlDoc, opts));
    const t = xmlDoc.createElementNS(W_NS, "w:t");
    t.setAttributeNS(XML_NS, "xml:space", "preserve");
    t.textContent = text == null ? "" : String(text);
    r.appendChild(t);
    return r;
  }

  function replaceParagraphRuns(xmlDoc, pEl, runsSpec, { clearNumPr = false } = {}) {
    if (!pEl) return;
    let pPr = null;
    for (const ch of Array.from(pEl.childNodes)) {
      if (ch.localName === "pPr") {
        pPr = ch;
      } else {
        pEl.removeChild(ch);
      }
    }
    if (clearNumPr && pPr) {
      const numPr = pPr.getElementsByTagNameNS(W_NS, "numPr")[0];
      if (numPr) pPr.removeChild(numPr);
    }
    const defSize = pPr?.getElementsByTagNameNS(W_NS, "sz")[0]?.getAttributeNS(W_NS, "val") || "24";
    for (const spec of runsSpec) {
      pEl.appendChild(makeRun(xmlDoc, spec.text, {
        bold: Boolean(spec.bold),
        strike: Boolean(spec.strike),
        sizeHalfPt: spec.sizeHalfPt || defSize,
      }));
    }
  }

  function setCellText(xmlDoc, tblEl, rowIdx, colIdx, text, opts = {}) {
    const rows = Array.from(tblEl.childNodes).filter((n) => n.localName === "tr");
    const tr = rows[rowIdx];
    if (!tr) return;
    const cells = Array.from(tr.childNodes).filter((n) => n.localName === "tc");
    const tc = cells[colIdx];
    if (!tc) return;
    const ps = Array.from(tc.childNodes).filter((n) => n.localName === "p");
    if (ps.length === 0) return;
    const lines = Array.isArray(text) ? text : [String(text ?? "")];
    // Pastikan jumlah <w:p> sesuai
    const firstP = ps[0];
    for (let i = 1; i < ps.length; i++) tc.removeChild(ps[i]);
    replaceParagraphRuns(xmlDoc, firstP, [{ text: lines[0], bold: opts.bold, sizeHalfPt: opts.sizeHalfPt }], { clearNumPr: opts.clearNumPr });
    for (let i = 1; i < lines.length; i++) {
      const newP = firstP.cloneNode(false);
      const pPr = firstP.getElementsByTagNameNS(W_NS, "pPr")[0];
      if (pPr) newP.appendChild(pPr.cloneNode(true));
      replaceParagraphRuns(xmlDoc, newP, [{ text: lines[i], bold: opts.bold, sizeHalfPt: opts.sizeHalfPt }], { clearNumPr: opts.clearNumPr });
      tc.appendChild(newP);
    }
  }

  function fmtValUnit(val, unit, zeroText = null) {
    const n = Number(val);
    if (!Number.isFinite(n) || n === 0) return zeroText || `- ${unit}`.trim();
    return `${n} ${unit}`.trim();
  }

  function gatherDocData() {
    const p = collectReportPayload();
    const tgl = p.tanggal;
    const kapGudang = Number(p.signatories_json.kap_gudang) || 1250;
    const stokGudangBale = Number(el("rptStokGudangBale")?.value) || 0;
    const stokGudangTon = Number(el("rptStokGudangTon")?.value) || 0;
    const sisaGudangBale = Math.max(0, kapGudang - stokGudangBale);
    const sisaGudangPct = kapGudang > 0 ? Math.round((sisaGudangBale / kapGudang) * 100) : 0;
    const offtakerBale = Number(el("rptOfftakerBale")?.value) || 0;
    const offtakerTon = Number(el("rptOfftakerTon")?.value) || 0;

    const lines = {};
    for (const ln of ["1", "2", "3"]) {
      lines[ln] = {
        waktu_tersedia: el(`rptL${ln}_waktu_tersedia`)?.value || "16 jam (2 Shift)",
        waktu_aktual_jam: Number(el(`rptL${ln}_waktu_aktual_jam`)?.value) || 0,
        waktu_henti_jam: Number(el(`rptL${ln}_waktu_henti_jam`)?.value) || 0,
        waktu_efektif_jam: Number(el(`rptL${ln}_waktu_efektif_jam`)?.value) || 0,
        sampah_diolah_ton: Number(el(`rptL${ln}_sampah_diolah_ton`)?.value) || 0,
        kapasitas_aktual: Number(el(`rptL${ln}_kapasitas_aktual`)?.value) || 0,
        performa_pct: Number(el(`rptL${ln}_performa_pct`)?.value) || 0,
        produksi_bale: Number(el(`rptL${ln}_produksi_bale`)?.value) || 0,
        est_rdf_ton: Number(el(`rptL${ln}_est_rdf_ton`)?.value) || 0,
        est_residu_ton: Number(el(`rptL${ln}_est_residu_ton`)?.value) || 0,
        moisture_pct: el(`rptL${ln}_moisture_pct`)?.value || "",
        temp_f1_t1: Number(el(`rptL${ln}_temp_f1_t1`)?.value) || 0,
        temp_f1_t2: Number(el(`rptL${ln}_temp_f1_t2`)?.value) || 0,
        temp_f1_t3: Number(el(`rptL${ln}_temp_f1_t3`)?.value) || 0,
        temp_f2_t1: Number(el(`rptL${ln}_temp_f2_t1`)?.value) || 0,
        temp_f2_t2: Number(el(`rptL${ln}_temp_f2_t2`)?.value) || 0,
        temp_f2_t3: Number(el(`rptL${ln}_temp_f2_t3`)?.value) || 0,
        gangguan_utama: el(`rptL${ln}_gangguan_utama`)?.value || "-",
        kondisi_akhir: el(`rptL${ln}_kondisi_akhir`)?.value || "-",
        g_peralatan: el(`rptL${ln}_g_peralatan`)?.value || "-",
        g_jenis: el(`rptL${ln}_g_jenis`)?.value || "-",
        g_lama_jam: el(`rptL${ln}_g_lama_jam`)?.value || "-",
        g_tindakan: el(`rptL${ln}_g_tindakan`)?.value || "-",
        g_status: el(`rptL${ln}_g_status`)?.value || "-",
        g_eta: el(`rptL${ln}_g_eta`)?.value || "-",
        g_eskalasi: el(`rptL${ln}_g_eskalasi`)?.value || "-",
      };
    }

    return {
      payload: p,
      tgl,
      tglIndo: formatTanggalIndo(tgl),
      tglSlash: formatTanggalSlash(tgl),
      cutoffJam: p.cutoff_jam || `08.00 – 24.00 ${formatTanggalPendek(tgl)}`,
      statusPlant: el("rptStatusPlant")?.value || "TIDAK BEROPERASI",
      statusKeseluruhan: el("rptStatusKeseluruhan")?.value || "Stabil",
      trenH1: el("rptTrenH1")?.value || "-",
      jalurOp: el("rptJalurOp")?.value || "-",
      suplaiTon: Number(el("rptSuplaiTon")?.value) || 0,
      ritasi: Number(el("rptRitasi")?.value) || 0,
      dwelling: Number(el("rptDwelling")?.value) || 0,
      sampahDiolah: Number(el("rptSampahDiolah")?.value) || 0,
      totalBale: Number(el("rptTotalBale")?.value) || 0,
      estRdfTon: Number(el("rptEstRdfTon")?.value) || 0,
      yieldPct: Number(el("rptYieldPct")?.value) || 0,
      residuTon: Number(el("rptResiduTon")?.value) || 0,
      moistureSummary: el("rptMoistureSummary")?.value || "- %",
      catatanLain: el("rptCatatanLain")?.value || "-",
      stokBunkerTon: Number(el("rptStokBunkerTon")?.value) || 0,
      stokGudangStr: `${fmtRibuanId(stokGudangBale)} bale / sekitar ${stokGudangTon} ton`,
      kapGudangStr: `${fmtRibuanId(kapGudang)} bale`,
      sisaGudangStr: `${fmtRibuanId(kapGudang)} – ${fmtRibuanId(stokGudangBale)} = ${fmtRibuanId(sisaGudangBale)} bale (${sisaGudangPct}%)`,
      offtakerStr: `${offtakerBale > 0 ? fmtRibuanId(offtakerBale) : "-"} bale / sekitar ${offtakerTon > 0 ? offtakerTon : "-"} ton`,
      lines,
    };
  }

  async function generateDocx(templateUrl, outFilename, transformFn) {
    if (typeof JSZip === "undefined") {
      showToast("Library JSZip belum termuat. Cek koneksi internet.", "error");
      return;
    }
    const res = await fetch(templateUrl);
    if (!res.ok) throw new Error(`Gagal memuat template ${templateUrl} (${res.status})`);
    const buf = await res.arrayBuffer();
    const zip = await JSZip.loadAsync(buf);
    const docXmlStr = await zip.file("word/document.xml").async("string");
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(docXmlStr, "application/xml");
    transformFn(xmlDoc);
    const serializer = new XMLSerializer();
    const updatedXml = serializer.serializeToString(xmlDoc);
    zip.file("word/document.xml", updatedXml);
    const outBlob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(outBlob);
    a.download = outFilename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function generateKondisiHarianDocx() {
    const d = gatherDocData();
    const p = d.payload;
    const hse = p.hse_kebauan_k3_json;
    const pr = p.proyeksi_eksekutif_json;
    const sg = p.signatories_json;

    // Ringkasan gangguan utama tingkat plant
    const activeG = ["1", "2", "3"].filter((ln) => d.lines[ln].g_jenis && d.lines[ln].g_jenis !== "-");
    const gKendala = activeG.length > 0 ? activeG.map((ln) => `Line ${ln}: ${d.lines[ln].g_jenis}`).join("; ") : "-";
    const gPenanganan = activeG.length > 0 ? activeG.map((ln) => `Line ${ln}: ${d.lines[ln].g_tindakan}`).join("; ") : "-";
    const gEta = activeG.length > 0 ? activeG.map((ln) => `Line ${ln}: ${d.lines[ln].g_eta}`).join("; ") : "-";

    const shiftSuffix = (el("rptShiftFilter")?.value || "all") !== "all" ? ` (${el("rptShiftFilter").value})` : "";
    await generateDocx("templates/kondisi-harian.docx", `Kondisi Harian RDF Plant Rorotan - ${d.tgl}${shiftSuffix}.docx`, (xmlDoc) => {
      const body = xmlDoc.getElementsByTagNameNS(W_NS, "body")[0];
      const children = Array.from(body.childNodes);
      const tbls = children.filter((n) => n.localName === "tbl");
      const ps = children.filter((n) => n.localName === "p");

      // Header & Status
      replaceParagraphRuns(xmlDoc, ps[0], [
        { text: "Yth. Bapak Kepala Dinas LH, izin melaporkan " },
        { text: "Kondisi Harian RDF Plant Rorotan", bold: true },
        { text: `, (${d.tglSlash}), data s.d. pukul (${d.cutoffJam}) WIB.` },
      ]);
      replaceParagraphRuns(xmlDoc, ps[1], [{ text: `STATUS PLANT HARI INI : ${d.statusPlant}`, bold: true }]);
      replaceParagraphRuns(xmlDoc, ps[2], [{ text: `TREN VS HARI SEBELUMNYA: ${d.trenH1}`, bold: true }]);

      // Table 1: Operasional dan Produksi
      setCellText(xmlDoc, tbls[0], 0, 2, d.jalurOp);
      setCellText(xmlDoc, tbls[0], 1, 2, fmtValUnit(d.suplaiTon, "ton"));
      setCellText(xmlDoc, tbls[0], 2, 2, fmtValUnit(d.ritasi, "rit"));
      setCellText(xmlDoc, tbls[0], 3, 2, fmtValUnit(d.dwelling, "menit"));
      setCellText(xmlDoc, tbls[0], 4, 2, fmtValUnit(d.sampahDiolah, "ton"));
      setCellText(xmlDoc, tbls[0], 5, 2, fmtValUnit(d.totalBale, "bale"));
      setCellText(xmlDoc, tbls[0], 6, 2, fmtValUnit(d.estRdfTon, "ton"));
      setCellText(xmlDoc, tbls[0], 7, 2, fmtValUnit(d.yieldPct, "%"));
      setCellText(xmlDoc, tbls[0], 8, 2, d.moistureSummary || "- %");
      setCellText(xmlDoc, tbls[0], 9, 2, fmtValUnit(d.residuTon, "ton"));
      setCellText(xmlDoc, tbls[0], 10, 2, d.catatanLain);

      // Table 2: Bunker, Gudang, dan Pengiriman RDF
      setCellText(xmlDoc, tbls[1], 0, 2, `Sekitar ${d.stokBunkerTon > 0 ? d.stokBunkerTon : "-"} ton`);
      setCellText(xmlDoc, tbls[1], 1, 2, d.stokGudangStr);
      setCellText(xmlDoc, tbls[1], 2, 2, d.sisaGudangStr);
      setCellText(xmlDoc, tbls[1], 3, 2, d.offtakerStr);

      // Table 3: Gangguan Utama
      setCellText(xmlDoc, tbls[2], 0, 2, gKendala);
      setCellText(xmlDoc, tbls[2], 1, 2, pr.dampak_utama || "-");
      setCellText(xmlDoc, tbls[2], 2, 2, gPenanganan);
      setCellText(xmlDoc, tbls[2], 3, 2, gEta);

      // Table 4: Kebersihan, Lingkungan, K3
      setCellText(xmlDoc, tbls[3], 0, 2, hse.kebersihan_narasi || "Normal");
      setCellText(xmlDoc, tbls[3], 1, 2, hse.sumber_kebauan || "-");
      setCellText(xmlDoc, tbls[3], 2, 2, hse.sistem_kebauan || "Beroperasi");
      setCellText(xmlDoc, tbls[3], 3, 2, hse.ket_residu || "Diangkut ke TPST Bantargebang");
      setCellText(xmlDoc, tbls[3], 4, 2, hse.ket_lindi || "Dialirkan dan diolah di WWTP");
      setCellText(xmlDoc, tbls[3], 5, 2, hse.kondisi_k3 || "Aman");
      setCellText(xmlDoc, tbls[3], 6, 2, hse.keluhan_warga || "-");

      // Bagian 5, 6, Kesimpulan (Paragraf ps[7]..ps[12])
      replaceParagraphRuns(xmlDoc, ps[7], [
        { text: "5. Pengendalian dan Proyeksi", bold: true },
        { text: ` • Tindakan pengendalian hari ini: ${pr.tindakan_pengendalian || "-"}` },
      ]);
      replaceParagraphRuns(xmlDoc, ps[8], [
        { text: `  • Risiko utama: ${pr.risiko_utama || "-"}  • Proyeksi 24 jam: ${pr.proyeksi_24_status} - ${pr.proyeksi_24_ket || "-"}` },
      ]);
      replaceParagraphRuns(xmlDoc, ps[9], [
        { text: `• Proyeksi 48–72 jam: ${pr.proyeksi_48_status} - ${pr.proyeksi_48_ket || "-"}` },
      ]);
      replaceParagraphRuns(xmlDoc, ps[10], [
        { text: `  • Target pengolahan hari berikutnya: ${pr.target_besok || "-"}` },
      ]);
      replaceParagraphRuns(xmlDoc, ps[11], [
        { text: " 6. Hal yang Memerlukan Arahan Bapak Kepala Dinas", bold: true },
        { text: " : " },
        { text: pr.arahan_ket || "NIHIL", bold: true },
      ]);
      replaceParagraphRuns(xmlDoc, ps[12], [
        { text: "Kesimpulan:", bold: true },
        { text: "Secara keseluruhan kondisi RDF Plant Rorotan " },
        { text: pr.ksm_plant || "STABIL/TERKENDALI", bold: true },
        { text: ". Kondisi bunker " },
        { text: pr.ksm_bunker || "aman", bold: true },
        { text: ", kapasitas gudang " },
        { text: pr.ksm_gudang || "aman", bold: true },
        { text: ", serta kebersihan dan kondisi lingkungan plant " },
        { text: pr.ksm_lingkungan || "aman", bold: true },
        { text: ". " },
      ]);

      // Table 5: Tanda Tangan (pertahankan paragraf kosong di atas nama)
      const sigRows = Array.from(tbls[4].childNodes).filter((n) => n.localName === "tr");
      const r2Cells = Array.from(sigRows[1].childNodes).filter((n) => n.localName === "tc");
      const r2c0Ps = Array.from(r2Cells[0].childNodes).filter((n) => n.localName === "p");
      replaceParagraphRuns(xmlDoc, r2c0Ps[r2c0Ps.length - 1], [{ text: sg.pm_name || "Rufidi Chandra" }]);
      const r2c2Ps = Array.from(r2Cells[2].childNodes).filter((n) => n.localName === "p");
      replaceParagraphRuns(xmlDoc, r2c2Ps[r2c2Ps.length - 2], [{ text: sg.pengawas_name || "Muhammad Andika Firmansyah" }]);
      replaceParagraphRuns(xmlDoc, r2c2Ps[r2c2Ps.length - 1], [{ text: sg.pengawas_nip || "NIP 199208062019031019" }]);
      setCellText(xmlDoc, tbls[4], 4, 0, [sg.kadis_name || "Julius Monangta", sg.kadis_nip || "NIP 198309212001121001"]);
    });
    showToast("Kondisi Harian (.docx) berhasil diunduh!");
  }

  async function generateLaporanKinerjaDocx() {
    const d = gatherDocData();
    const p = d.payload;
    const bo = p.bunker_offtaker_json;
    const hse = p.hse_kebauan_k3_json;
    const pr = p.proyeksi_eksekutif_json;
    const sg = p.signatories_json;

    const buildProyeksiRuns = (prefixLabel, selected, ket) => [
      { text: prefixLabel },
      { text: "AMAN", strike: selected !== "AMAN" },
      { text: " / " },
      { text: "PERLU PENGENDALIAN", strike: selected !== "PERLU PENGENDALIAN" },
      { text: " / " },
      { text: "BERISIKO", strike: selected !== "BERISIKO" },
      { text: ` - keterangan: ${ket || "-"}` },
    ];

    const shiftSuffix = (el("rptShiftFilter")?.value || "all") !== "all" ? ` (${el("rptShiftFilter").value})` : "";
    await generateDocx("templates/laporan-kinerja.docx", `LAPORAN HARIAN KINERJA - ${d.tgl}${shiftSuffix}.docx`, (xmlDoc) => {
      const body = xmlDoc.getElementsByTagNameNS(W_NS, "body")[0];
      const children = Array.from(body.childNodes);
      const tbls = children.filter((n) => n.localName === "tbl");
      const ps = children.filter((n) => n.localName === "p");

      // Table 1: Profil Header
      setCellText(xmlDoc, tbls[0], 0, 1, d.tglIndo);
      setCellText(xmlDoc, tbls[0], 1, 1, sg.waktu_op || "2 shift × 8 jam = 16 jam/hari");
      setCellText(xmlDoc, tbls[0], 2, 1, `±${sg.kap_desain || "833"} ton/hari/Line`);
      setCellText(xmlDoc, tbls[0], 3, 1, sg.total_kap || "±2.500 ton/hari");

      // Table 2: A. STATUS EKSEKUTIF PENGENDALIAN
      const activeG = ["1", "2", "3"].filter((ln) => d.lines[ln].g_jenis && d.lines[ln].g_jenis !== "-");
      const kendalaUtama = activeG.length > 0 ? activeG.map((ln) => `Line ${ln}: ${d.lines[ln].g_jenis}`).join("; ") : "-";
      setCellText(xmlDoc, tbls[1], 0, 2, d.statusKeseluruhan);
      setCellText(xmlDoc, tbls[1], 1, 2, d.trenH1);
      setCellText(xmlDoc, tbls[1], 2, 2, kendalaUtama);
      setCellText(xmlDoc, tbls[1], 3, 2, pr.dampak_utama || "-");
      setCellText(xmlDoc, tbls[1], 4, 2, pr.risiko_utama || "-");
      setCellText(xmlDoc, tbls[1], 5, 2, `${pr.proyeksi_24_status} - ${pr.proyeksi_24_ket || "-"}`);
      setCellText(xmlDoc, tbls[1], 6, 2, pr.perlu_arahan || "Tidak");

      // Table 3: B. RINGKASAN OPERASIONAL
      setCellText(xmlDoc, tbls[2], 0, 2, fmtValUnit(d.suplaiTon, "ton"));
      setCellText(xmlDoc, tbls[2], 1, 2, fmtValUnit(d.ritasi, "rit"));
      setCellText(xmlDoc, tbls[2], 2, 2, fmtValUnit(d.dwelling, "menit"));
      setCellText(xmlDoc, tbls[2], 3, 2, fmtValUnit(d.sampahDiolah, "ton"));
      setCellText(xmlDoc, tbls[2], 4, 2, fmtValUnit(d.stokBunkerTon, "ton"));
      setCellText(xmlDoc, tbls[2], 5, 2, fmtValUnit(d.totalBale, "bale"));
      const _baleKgTxt = typeof getActualKgPerBale === "function" && getActualKgPerBale() > 0
        ? `1 bale = ${Math.round(getActualKgPerBale())} kg aktual`
        : "berat aktual jembatan timbang, 24 bale/rit";
      setCellText(xmlDoc, tbls[2], 6, 2, `${d.estRdfTon > 0 ? d.estRdfTon : "-"} ton (${_baleKgTxt})`);
      setCellText(xmlDoc, tbls[2], 7, 2, fmtValUnit(d.residuTon, "ton"));
      setCellText(xmlDoc, tbls[2], 8, 2, d.moistureSummary || "- %");
      setCellText(xmlDoc, tbls[2], 9, 2, d.stokGudangStr);
      setCellText(xmlDoc, tbls[2], 10, 2, d.offtakerStr);

      // Table 4: C. KINERJA PER JALUR (Row 1..16, Col 2..4 = Line 1..3)
      ["1", "2", "3"].forEach((ln, idx) => {
        const col = 2 + idx;
        const L = d.lines[ln];
        setCellText(xmlDoc, tbls[3], 1, col, `${sg.kap_desain || "833"} ton/hari`);
        setCellText(xmlDoc, tbls[3], 2, col, `±${sg.target_olah || "56"} ton/jam`);
        setCellText(xmlDoc, tbls[3], 3, col, L.waktu_tersedia);
        setCellText(xmlDoc, tbls[3], 4, col, L.waktu_aktual_jam > 0 ? `${L.waktu_aktual_jam} Jam` : "Tidak dioperasikan");
        setCellText(xmlDoc, tbls[3], 5, col, fmtValUnit(L.waktu_henti_jam, "Jam", "-"));
        setCellText(xmlDoc, tbls[3], 6, col, fmtValUnit(L.waktu_efektif_jam, "Jam", "-"));
        setCellText(xmlDoc, tbls[3], 7, col, fmtValUnit(L.sampah_diolah_ton, "ton", "-"));
        setCellText(xmlDoc, tbls[3], 8, col, fmtValUnit(L.kapasitas_aktual, "ton/jam", "-"));
        setCellText(xmlDoc, tbls[3], 9, col, fmtValUnit(L.performa_pct, "%", "-"));
        setCellText(xmlDoc, tbls[3], 10, col, fmtValUnit(L.produksi_bale, "bale", "-"));
        setCellText(xmlDoc, tbls[3], 11, col, fmtValUnit(L.est_rdf_ton, "ton", "-"));
        setCellText(xmlDoc, tbls[3], 12, col, fmtValUnit(L.est_residu_ton, "ton", "-"));
        setCellText(xmlDoc, tbls[3], 13, col, L.moisture_pct ? `${L.moisture_pct} %` : "-");
        const hasTemp = L.temp_f1_t1 > 0 || L.temp_f1_t2 > 0 || L.temp_f1_t3 > 0 || L.temp_f2_t1 > 0 || L.temp_f2_t2 > 0 || L.temp_f2_t3 > 0;
        setCellText(xmlDoc, tbls[3], 14, col, hasTemp ? [
          `F1: T1=${L.temp_f1_t1 || "-"}°C | T2=${L.temp_f1_t2 || "-"}°C | T3=${L.temp_f1_t3 || "-"}°C`,
          `F2: T1=${L.temp_f2_t1 || "-"}°C | T2=${L.temp_f2_t2 || "-"}°C | T3=${L.temp_f2_t3 || "-"}°C`,
        ] : "-");
        setCellText(xmlDoc, tbls[3], 15, col, L.gangguan_utama || "-");
        setCellText(xmlDoc, tbls[3], 16, col, L.kondisi_akhir || "-");
      });

      // Table 5: D. GANGGUAN DAN HAMBATAN UTAMA
      ["1", "2", "3"].forEach((ln, idx) => {
        const col = 2 + idx;
        const L = d.lines[ln];
        setCellText(xmlDoc, tbls[4], 1, col, L.g_peralatan || "-", { clearNumPr: true });
        setCellText(xmlDoc, tbls[4], 2, col, L.g_jenis || "-", { clearNumPr: true });
        setCellText(xmlDoc, tbls[4], 3, col, L.g_lama_jam && L.g_lama_jam !== "-" ? `${L.g_lama_jam} Jam` : "- Jam");
        setCellText(xmlDoc, tbls[4], 4, col, L.g_tindakan || "-");
        setCellText(xmlDoc, tbls[4], 5, col, L.g_status || "-");
        setCellText(xmlDoc, tbls[4], 6, col, L.g_eta || "-");
        setCellText(xmlDoc, tbls[4], 7, col, L.g_eskalasi || "-");
      });

      // Table 6: E. KONDISI BUNKER, GUDANG, DAN PENGIRIMAN RDF
      setCellText(xmlDoc, tbls[5], 0, 2, fmtValUnit(d.stokBunkerTon, "ton"));
      setCellText(xmlDoc, tbls[5], 1, 2, `${bo.waktu_tinggal || "-"} hari`);
      setCellText(xmlDoc, tbls[5], 2, 2, bo.status_bunker || "Terkendali");
      setCellText(xmlDoc, tbls[5], 3, 2, d.stokGudangStr);
      setCellText(xmlDoc, tbls[5], 4, 2, d.kapGudangStr);
      setCellText(xmlDoc, tbls[5], 5, 2, d.sisaGudangStr);
      setCellText(xmlDoc, tbls[5], 6, 2, bo.status_gudang || "Normal");
      setCellText(xmlDoc, tbls[5], 7, 2, d.offtakerStr);
      setCellText(xmlDoc, tbls[5], 8, 2, bo.status_offtaker || "Stabil");
      setCellText(xmlDoc, tbls[5], 9, 2, bo.kendala_offtaker || "Normal");
      setCellText(xmlDoc, tbls[5], 10, 2, bo.normal_offtaker || "Normal");
      setCellText(xmlDoc, tbls[5], 11, 2, bo.aliran_material || "Normal");

      // Table 7: F.1 Kadar Air (Moisture) %
      const hasLine3Moist = MOISTURE_POINTS.some((pt) => Boolean(el(`rptM3_${pt.key}`)?.value));
      if (hasLine3Moist) {
        const tbl7 = tbls[6];
        const grid = tbl7.getElementsByTagNameNS(W_NS, "tblGrid")[0];
        if (grid) {
          Array.from(grid.childNodes).filter((n) => n.localName === "gridCol").forEach((c) => grid.removeChild(c));
          for (const w of ["2820", "1800", "1800", "1800"]) {
            const gc = xmlDoc.createElementNS(W_NS, "w:gridCol");
            gc.setAttributeNS(W_NS, "w:w", w);
            grid.appendChild(gc);
          }
        }
        Array.from(tbl7.childNodes).filter((n) => n.localName === "tr").forEach((tr) => {
          const cells = Array.from(tr.childNodes).filter((n) => n.localName === "tc");
          if (cells.length === 3) tr.appendChild(cells[2].cloneNode(true));
        });
        setCellText(xmlDoc, tbl7, 0, 3, "Moisture Line 3", { bold: true });
      }
      MOISTURE_POINTS.forEach((pt, rIdx) => {
        const m1 = el(`rptM1_${pt.key}`)?.value;
        const m2 = el(`rptM2_${pt.key}`)?.value;
        const m3 = el(`rptM3_${pt.key}`)?.value;
        setCellText(xmlDoc, tbls[6], rIdx + 1, 1, m1 ? `${m1} %` : "- %");
        setCellText(xmlDoc, tbls[6], rIdx + 1, 2, m2 ? `${m2} %` : "-");
        if (hasLine3Moist) {
          setCellText(xmlDoc, tbls[6], rIdx + 1, 3, m3 ? `${m3} %` : "-");
        }
      });

      // Table 8: F.2 Kebersihan
      setCellText(xmlDoc, tbls[7], 0, 2, hse.kebersihan_status || "Normal");
      setCellText(xmlDoc, tbls[7], 1, 2, hse.material_tercecer || "Tidak ada");
      setCellText(xmlDoc, tbls[7], 2, 2, hse.kondisi_bunker || "Normal");
      setCellText(xmlDoc, tbls[7], 3, 2, hse.kondisi_gudang || "Normal");
      setCellText(xmlDoc, tbls[7], 4, 2, hse.kondisi_residu || "Normal");
      setCellText(xmlDoc, tbls[7], 5, 2, hse.kondisi_lindi || "Normal");
      setCellText(xmlDoc, tbls[7], 6, 2, hse.kondisi_akses || "Normal");

      // Table 9: F.3 Pengendalian Kebauan
      setCellText(xmlDoc, tbls[8], 0, 2, hse.kondisi_kebauan || "Normal");
      setCellText(xmlDoc, tbls[8], 1, 2, hse.neg_pressure || "Data belum tersedia");
      setCellText(xmlDoc, tbls[8], 2, 2, sg.ambang_neg || "-");
      setCellText(xmlDoc, tbls[8], 3, 2, hse.status_deodorizer || "Normal");
      setCellText(xmlDoc, tbls[8], 4, 2, hse.sumber_kebauan || "-");
      setCellText(xmlDoc, tbls[8], 5, 2, hse.tindakan_kebauan || "-");
      setCellText(xmlDoc, tbls[8], 6, 2, hse.hasil_kebauan || "-");

      // Table 10: F.4 K3 dan Kejadian
      setCellText(xmlDoc, tbls[9], 0, 2, hse.kondisi_k3 || "Aman");
      setCellText(xmlDoc, tbls[9], 1, 2, hse.insiden_k3 || "-");
      setCellText(xmlDoc, tbls[9], 2, 2, hse.keluhan_warga || "-");

      // F.5 & H. KESIMPULAN, PROYEKSI, DAN TINDAK LANJUT (ps[20]..ps[37])
      const tlLines = String(hse.tindak_lanjut_k3 || "-").split(/\r?\n/).filter(Boolean);
      replaceParagraphRuns(xmlDoc, ps[20], [{ text: `●   ${tlLines.join("; ") || "-"}` }]);

      const lineStat = (ln) => (d.lines[ln].waktu_aktual_jam > 0 || d.lines[ln].produksi_bale > 0 ? "Beroperasi" : "Tidak Beroperasi");
      replaceParagraphRuns(xmlDoc, ps[22], [{ text: `• Kondisi Line 1: ${lineStat("1")}` }]);
      replaceParagraphRuns(xmlDoc, ps[23], [{ text: `• Kondisi Line 2: ${lineStat("2")}` }]);
      replaceParagraphRuns(xmlDoc, ps[24], [{ text: `• Kondisi Line 3: ${lineStat("3")}` }]);
      replaceParagraphRuns(xmlDoc, ps[25], [{ text: `• Kondisi keseluruhan plant: ${d.statusKeseluruhan}` }]);
      replaceParagraphRuns(xmlDoc, ps[27], [{ text: d.lines["3"].g_jenis !== "-" ? `Line 3 : ${d.lines["3"].g_jenis}` : "-" }]);
      replaceParagraphRuns(xmlDoc, ps[28], [{ text: `Line 1 : ${d.lines["1"].g_jenis || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[29], [{ text: `Line 2 : ${d.lines["2"].g_jenis || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[30], [{ text: `• Dampak utama: ${pr.dampak_utama || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[31], [{ text: `• Tindakan yang telah dilakukan: ${pr.tindakan_dilakukan || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[32], [{ text: `• Rencana tindak lanjut Pengendali: ${pr.tindakan_pengendalian || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[33], [{ text: `• Risiko utama yang perlu dikendalikan: ${pr.risiko_utama || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[34], buildProyeksiRuns("• Proyeksi 24 jam: ", pr.proyeksi_24_status, pr.proyeksi_24_ket));
      replaceParagraphRuns(xmlDoc, ps[35], buildProyeksiRuns("• Proyeksi 48-72 jam: ", pr.proyeksi_48_status, pr.proyeksi_48_ket));
      replaceParagraphRuns(xmlDoc, ps[36], [{ text: `• Target pengolahan hari berikutnya: ${pr.target_besok || "-"}` }]);
      replaceParagraphRuns(xmlDoc, ps[37], [{ text: `• Hal yang memerlukan arahan Kepala Dinas: ${pr.arahan_ket || "NIHIL"}` }]);

      // Table 11: Tanda Tangan
      const sigRows = Array.from(tbls[10].childNodes).filter((n) => n.localName === "tr");
      const r2Cells = Array.from(sigRows[1].childNodes).filter((n) => n.localName === "tc");
      const r2c0Ps = Array.from(r2Cells[0].childNodes).filter((n) => n.localName === "p");
      replaceParagraphRuns(xmlDoc, r2c0Ps[r2c0Ps.length - 1], [{ text: sg.pm_name || "Rufidi Chandra" }]);
      const r2c2Ps = Array.from(r2Cells[2].childNodes).filter((n) => n.localName === "p");
      replaceParagraphRuns(xmlDoc, r2c2Ps[r2c2Ps.length - 2], [{ text: sg.pengawas_name || "Muhammad Andika Firmansyah" }]);
      replaceParagraphRuns(xmlDoc, r2c2Ps[r2c2Ps.length - 1], [{ text: sg.pengawas_nip || "NIP 199208062019031019" }]);
      setCellText(xmlDoc, tbls[10], 5, 0, [sg.kadis_name || "Julius Monangta", sg.kadis_nip || "NIP 198309212001121001"]);
    });
    showToast("Laporan Harian Kinerja (.docx) berhasil diunduh!");
  }

  function openWaKadisModal() {
    const d = gatherDocData();
    const pr = d.payload.proyeksi_eksekutif_json;
    const hse = d.payload.hse_kebauan_k3_json;
    const text = [
      `Yth. Bapak Kepala Dinas LH, izin melaporkan *Kondisi Harian RDF Plant Rorotan* (${d.tglSlash}), data s.d. pukul (${d.cutoffJam}) WIB.`,
      ``,
      `*STATUS PLANT HARI INI : ${d.statusPlant}*`,
      `*TREN VS HARI SEBELUMNYA:* ${d.trenH1}`,
      ``,
      `*1. Operasional dan Produksi*`,
      `• Jalur operasional : ${d.jalurOp}`,
      `• Suplai sampah : ${fmtValUnit(d.suplaiTon, "ton")}`,
      `• Jumlah ritasi : ${fmtValUnit(d.ritasi, "rit")}`,
      `• Dwelling time : ${fmtValUnit(d.dwelling, "menit")}`,
      `• Estimasi sampah diolah : ${fmtValUnit(d.sampahDiolah, "ton")}`,
      `• Produksi bale RDF : ${fmtValUnit(d.totalBale, "bale")}`,
      `• Estimasi produksi RDF : ${fmtValUnit(d.estRdfTon, "ton")}`,
      `• Estimasi perolehan RDF : ${fmtValUnit(d.yieldPct, "%")}`,
      `• Moisture RDF : ${d.moistureSummary}`,
      `• Estimasi residu : ${fmtValUnit(d.residuTon, "ton")}`,
      ``,
      `*2. Bunker, Gudang, dan Pengiriman RDF*`,
      `• Stok sampah di bunker : Sekitar ${d.stokBunkerTon > 0 ? d.stokBunkerTon : "-"} ton`,
      `• Stok RDF di gudang : ${d.stokGudangStr}`,
      `• Sisa kapasitas gudang : ${d.sisaGudangStr}`,
      `• Pengangkutan Off-taker : ${d.offtakerStr}`,
      ``,
      `*3. Kebersihan, Kebauan & K3*`,
      `• Kebersihan area : ${hse.kebersihan_narasi}`,
      `• Pengendalian kebauan : ${hse.sistem_kebauan} (${hse.sumber_kebauan})`,
      `• Kondisi K3 : ${hse.kondisi_k3} (Insiden: ${hse.insiden_k3})`,
      ``,
      `*4. Pengendalian, Proyeksi & Arahan*`,
      `• Risiko utama : ${pr.risiko_utama}`,
      `• Proyeksi 24 jam : ${pr.proyeksi_24_status} - ${pr.proyeksi_24_ket || "-"}`,
      `• Proyeksi 48–72 jam : ${pr.proyeksi_48_status} - ${pr.proyeksi_48_ket || "-"}`,
      `• Arahan Kepala Dinas : *${pr.arahan_ket || "NIHIL"}*`,
      ``,
      `*Kesimpulan:* Secara keseluruhan kondisi RDF Plant Rorotan *${pr.ksm_plant}*. Kondisi bunker *${pr.ksm_bunker}*, kapasitas gudang *${pr.ksm_gudang}*, serta kebersihan & lingkungan *${pr.ksm_lingkungan}*.`,
    ].join("\n");

    if (el("waReportText") && el("waReportModal")) {
      el("waReportText").value = text;
      if (el("waLogIdLabel")) el("waLogIdLabel").textContent = `Laporan Harian (${d.tgl})`;
      if (el("openWaLinkBtn")) el("openWaLinkBtn").href = `https://wa.me/?text=${encodeURIComponent(text)}`;
      el("waReportModal").classList.remove("hidden");
    }
  }

  // ============================================================
  // INISIALISASI & EVENT LISTENERS
  // ============================================================
  function applyLabSheetDataToReport(tgl, { forceOverwrite = false } = {}) {
    if (typeof window.getLabReportDataForDate !== "function") return;
    const lab = window.getLabReportDataForDate(tgl);
    const banner = el("rptLabStatusBanner");
    if (banner) {
      if (lab.hasAnyDataForDate) {
        const srcList = ["1", "2", "3"].map((ln) => lab.lines[ln]?.in_dryer_source).filter(Boolean);
        const srcNote = srcList.length > 0 ? ` (Inlet Dryer: ${[...new Set(srcList)].join(", ")})` : "";
        banner.textContent = `✅ Data Lab QC Tanggal Sampling ${tgl} berhasil dimuat dari Google Sheet${srcNote}.`;
        banner.className = "pfd-flow-banner pfd-parallel-ok";
      } else {
        banner.textContent = `ℹ️ Belum ada data lab dengan Tanggal Sampling ${tgl} di Google Sheet (sampling terakhir: ${lab.latestSamplingDate || "-"}).`;
        banner.className = "pfd-flow-banner";
      }
      banner.classList.remove("hidden");
    }

    const balerSummaryParts = [];
    for (const ln of ["1", "2", "3"]) {
      const lData = lab.lines[ln] || {};
      for (const pt of MOISTURE_POINTS) {
        const inp = el(`rptM${ln}_${pt.key}`);
        if (!inp) continue;
        if ((forceOverwrite || inp.value === "") && lData[pt.key] !== null && lData[pt.key] !== undefined) {
          inp.value = String(lData[pt.key]);
        }
      }
      reportState.labBalerMoisture[ln] = lData.baler_moisture ?? null;
      if (lData.baler_moisture !== null && lData.baler_moisture !== undefined) {
        if (el(`rptL${ln}_moisture_pct`) && (forceOverwrite || !el(`rptL${ln}_moisture_pct`).value)) {
          el(`rptL${ln}_moisture_pct`).value = String(lData.baler_moisture);
        }
        balerSummaryParts.push({ ln, val: lData.baler_moisture });
      }
    }

    if (balerSummaryParts.length > 0 && el("rptMoistureSummary") && (forceOverwrite || !el("rptMoistureSummary").dataset.manualEdited)) {
      if (balerSummaryParts.length === 1) {
        el("rptMoistureSummary").value = `${balerSummaryParts[0].val} % (Line ${balerSummaryParts[0].ln})`;
      } else {
        el("rptMoistureSummary").value = balerSummaryParts.map((x) => `${x.val}% (Line ${x.ln})`).join(" • ");
      }
    }

    // Render preview LHU & Komposisi Bale
    const prevEl = el("rptLabQualityPreview");
    if (prevEl) {
      const activeLines = ["1", "2", "3"].filter((ln) => lab.lines[ln]?.lhu || lab.lines[ln]?.komposisi);
      if (activeLines.length === 0) {
        prevEl.classList.add("hidden");
        prevEl.innerHTML = "";
      } else {
        const blocks = activeLines.map((ln) => {
          const lhu = lab.lines[ln].lhu;
          const komp = lab.lines[ln].komposisi;
          const lhuStr = lhu
            ? `<strong>LHU ${lhu.no_lhu}</strong>: Moisture ${lhu.moisture ?? "-"}% • Sizing ${lhu.sizing ?? "-"}% • Ash ${lhu.ash ?? "-"}% • Kalor ${lhu.kalor ? Math.round(lhu.kalor) : "-"} kcal/kg`
            : "";
          const kompStr = komp
            ? `<strong>Komposisi</strong>: Plastik ${komp.plastik ?? "-"}% • Tekstil ${komp.tekstil ?? "-"}% • Organik ${komp.organik ?? "-"}% • Karet ${komp.karet ?? "-"}% • Lainnya ${komp.lainnya ?? "-"}%`
            : "";
          return `<div style="margin-bottom:4px;"><strong>Line ${ln}:</strong> ${[lhuStr, kompStr].filter(Boolean).join(" | ")}</div>`;
        }).join("");
        prevEl.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong>🧪 Ringkasan Kualitas LHU &amp; Komposisi Bale (${tgl})</strong>
            <button type="button" id="rptInsertLabNoteBtn" class="btn btn-ghost btn-sm">+ Sisipkan ke Catatan Lain</button>
          </div>
          ${blocks}
        `;
        prevEl.classList.remove("hidden");
        el("rptInsertLabNoteBtn")?.addEventListener("click", () => {
          const summaryTxt = activeLines.map((ln) => {
            const lhu = lab.lines[ln].lhu;
            const komp = lab.lines[ln].komposisi;
            const parts = [];
            if (lhu) parts.push(`Kalor ${lhu.kalor ? Math.round(lhu.kalor) : "-"} kcal/kg, Ash ${lhu.ash ?? "-"}%, Sizing ${lhu.sizing ?? "-"}%`);
            if (komp) parts.push(`Komposisi (Plastik ${komp.plastik ?? "-"}%, Tekstil ${komp.tekstil ?? "-"}%, Organik ${komp.organik ?? "-"}%)`);
            return `Line ${ln}: ${parts.join("; ")}`;
          }).join(" | ");
          if (el("rptCatatanLain")) {
            const cur = el("rptCatatanLain").value.trim();
            el("rptCatatanLain").value = !cur || cur === "-" ? summaryTxt : `${cur}; ${summaryTxt}`;
            showToast("Ringkasan Kualitas & Komposisi disisipkan ke Catatan Lain.");
          }
        });
      }
    }
  }

  async function loadDateIntoReportTab(tgl) {
    reportState.tanggal = tgl;
    reportState.overrides = {};
    reportState.lineOverrides = { "1": {}, "2": {}, "3": {} };
    reportState.labBalerMoisture = { "1": null, "2": null, "3": null };
    for (const ln of ["1", "2", "3"]) {
      for (const pt of MOISTURE_POINTS) {
        const inp = el(`rptM${ln}_${pt.key}`);
        if (inp) inp.value = "";
      }
    }
    if (el("rptMoistureSummary")) {
      el("rptMoistureSummary").value = "";
      delete el("rptMoistureSummary").dataset.manualEdited;
    }
    if (el("rptCutoffJam")) {
      el("rptCutoffJam").value = `08.00 – 24.00 ${formatTanggalPendek(tgl)}`;
    }
    reportState.peaks = await fetchDailyPeaksForDate(tgl);
    await window.ensureLabSheetsLoaded?.(false);
    computeAutoData(tgl);
    const saved = await fetchSavedReport(tgl);
    if (saved) {
      applySavedReportToUI(saved);
      if (el("rptSaveMeta")) el("rptSaveMeta").textContent = `Dimuat dari simpanan (${String(saved.status_dokumen || "draft").toUpperCase()})`;
    } else if (el("rptSaveMeta")) {
      el("rptSaveMeta").textContent = `Belum tersimpan (Draft baru ${tgl})`;
    }
    applyComputedToInputs();
    applyLabSheetDataToReport(tgl, { forceOverwrite: !saved });
    recalcDerivedUI();
  }

  function bindReportEvents() {
    el("rptTanggal")?.addEventListener("change", () => loadDateIntoReportTab(el("rptTanggal").value));
    el("rptShiftFilter")?.addEventListener("change", () => {
      const tgl = el("rptTanggal")?.value || getProdDateToday();
      const sf = el("rptShiftFilter")?.value || "all";
      if (el("rptCutoffJam")) {
        if (sf === "Shift 1") el("rptCutoffJam").value = `08.00 – 16.00 ${formatTanggalPendek(tgl)} (Shift 1)`;
        else if (sf === "Shift 2") el("rptCutoffJam").value = `16.00 – 24.00 ${formatTanggalPendek(tgl)} (Shift 2)`;
        else el("rptCutoffJam").value = `08.00 – 24.00 ${formatTanggalPendek(tgl)}`;
      }
      computeAutoData(tgl);
      applyComputedToInputs();
      recalcDerivedUI();
    });
    el("rptAutoPullBtn")?.addEventListener("click", async () => {
      const tgl = el("rptTanggal").value || getProdDateToday();
      reportState.peaks = await fetchDailyPeaksForDate(tgl);
      await window.ensureLabSheetsLoaded?.(false);
      computeAutoData(tgl);
      applyComputedToInputs();
      applyLabSheetDataToReport(tgl, { forceOverwrite: true });
      recalcDerivedUI();
      showToast("Data otomatis berhasil ditarik & dihitung ulang!");
    });
    el("rptSyncLabBtn")?.addEventListener("click", async () => {
      const btn = el("rptSyncLabBtn");
      if (btn) { btn.disabled = true; btn.textContent = "Menarik..."; }
      const tgl = el("rptTanggal").value || getProdDateToday();
      await window.ensureLabSheetsLoaded?.(true);
      applyLabSheetDataToReport(tgl, { forceOverwrite: true });
      recalcDerivedUI();
      if (btn) { btn.disabled = false; btn.textContent = "↻ Tarik dari Google Sheet Lab"; }
      showToast("Data Moisture & Kualitas Lab berhasil ditarik dari Google Sheet!");
    });
    el("rptResetOverridesBtn")?.addEventListener("click", () => {
      reportState.overrides = {};
      reportState.lineOverrides = { "1": {}, "2": {}, "3": {} };
      applyComputedToInputs();
      showToast("Semua override manual dikembalikan ke angka sistem.");
    });
    el("rptCopyPrevBtn")?.addEventListener("click", async () => {
      const tgl = el("rptTanggal").value || getProdDateToday();
      let found = null;
      for (let i = 1; i <= 7; i++) {
        found = await fetchSavedReport(shiftDateStr(tgl, -i));
        if (found) break;
      }
      if (!found) {
        showToast("Belum ada laporan tersimpan dalam 7 hari terakhir untuk disalin.");
        return;
      }
      applySavedReportToUI(found, { skipOverrides: true });
      recalcDerivedUI();
      showToast(`Kondisi HSE, Kebauan, K3 & Proyeksi disalin dari ${found.tanggal}`);
    });
    el("rptToggleConfigBtn")?.addEventListener("click", () => {
      el("rptConfigPanel")?.classList.toggle("hidden");
    });
    el("rptSaveBtn")?.addEventListener("click", saveReport);
    el("rptGenKondisiBtn")?.addEventListener("click", () => generateKondisiHarianDocx().catch((e) => showToast("Gagal generate Kondisi Harian: " + e.message)));
    el("rptGenKinerjaBtn")?.addEventListener("click", () => generateLaporanKinerjaDocx().catch((e) => showToast("Gagal generate Laporan Kinerja: " + e.message)));
    el("rptGenWaBtn")?.addEventListener("click", openWaKadisModal);

    // Track override manual
    el("reportTab")?.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset?.ovr) {
        reportState.overrides[t.dataset.ovr] = t.type === "number" ? Number(t.value) : t.value;
        t.classList.add("rpt-is-override");
      } else if (t.dataset?.line && t.dataset?.lkey) {
        const ln = t.dataset.line;
        if (!reportState.lineOverrides[ln]) reportState.lineOverrides[ln] = {};
        reportState.lineOverrides[ln][t.dataset.lkey] = t.type === "number" ? Number(t.value) : t.value;
        t.classList.add("rpt-is-override");
      } else if (t.id === "rptMoistureSummary") {
        t.dataset.manualEdited = "1";
      }
      recalcDerivedUI();
    });
  }

  window.initOrRefreshReportTab = async function initOrRefreshReportTab() {
    buildMatrixTables();
    if (!reportState.initialized) {
      reportState.initialized = true;
      bindReportEvents();
      const tgl = getProdDateToday();
      if (el("rptTanggal")) el("rptTanggal").value = tgl;
      await loadDateIntoReportTab(tgl);
    } else {
      const tgl = el("rptTanggal")?.value || getProdDateToday();
      computeAutoData(tgl);
      applyComputedToInputs();
    }
  };
})();
