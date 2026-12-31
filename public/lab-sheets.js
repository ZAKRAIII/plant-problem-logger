// ============================================================
// LAB-SHEETS.JS — Integrasi Google Sheet Kualitas LHU, Moisture & Komposisi Bale RDF
// Acuan tanggal: Tanggal Sampling (YYYY-MM-DD) agar sebanding dengan data produksi.
// ============================================================
(function () {
  const CACHE_KEY = "plant_logger_lab_sheets_v1";
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const labCharts = {};
  let labLoadedAt = 0;
  let labInFlight = null;

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let val = "";
    let inQuotes = false;
    const str = String(text || "");
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQuotes) {
        if (ch === '"') {
          if (str[i + 1] === '"') {
            val += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          val += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(val);
        val = "";
      } else if (ch === "\r") {
        // skip CR
      } else if (ch === "\n") {
        row.push(val);
        rows.push(row);
        row = [];
        val = "";
      } else {
        val += ch;
      }
    }
    if (val.length > 0 || row.length > 0) {
      row.push(val);
      rows.push(row);
    }
    return rows;
  }

  function parseNum(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (!s || s === "-" || /^#/.test(s)) return null;
    const cleaned = s.replace(/,/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function normalizeIndoDate(rawDateStr, fallbackRefDateStr = "") {
    const s = String(rawDateStr || "").trim();
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (!m) return "";
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yyyy = Number(m[3]);
    if (yyyy > 2100) {
      const refM = String(fallbackRefDateStr || "").match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (refM && Number(refM[3]) >= 2020 && Number(refM[3]) <= 2100) {
        yyyy = Number(refM[3]);
      } else {
        yyyy = Number(String(yyyy).replace(/^28/, "20"));
      }
    }
    return `${yyyy}-${mm}-${dd}`;
  }

  function normalizeLine(rawLine) {
    const s = String(rawLine || "").trim();
    if (!s) return "";
    if (/setelah.*wrap|luar\s+analisa/i.test(s)) return "";
    const m = s.match(/^Line\s*([123])(?:\b|[_\s])/i);
    return m ? m[1] : "";
  }

  function normalizeStage(rawPos) {
    const s = String(rawPos || "").trim();
    if (!s) return "";
    if (/^bunker$/i.test(s)) return "bunker";
    if (/^sebelum\s+compacting$/i.test(s)) return "in_compacting";
    if (/^compacting$/i.test(s)) return "out_compacting";
    if (/^secondary\s+shredder$/i.test(s)) return "secondary_shredder";
    if (/^ecostar/i.test(s)) return "ecostar";
    if (/^outlet\s+(?:rotary\s+)?drum\s*dryer\s*(?:[12]\.)?1$/i.test(s)) return "out_dryer_1";
    if (/^outlet\s+(?:rotary\s+)?drum\s*dryer\s*(?:[12]\.)?2$/i.test(s)) return "out_dryer_2";
    if (/^(?:baler|rdf\s+bale)$/i.test(s)) return "baler";
    if (/^residu$/i.test(s)) return "residu";
    return "";
  }

  function parseRawQualityCsv(csvText) {
    const rows = parseCsv(csvText);
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => String(h || "").trim());
    const idx = (name) => headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    const iTglSamp = idx("Tanggal Sampling");
    const iTglAnal = idx("Tanggal Analisa");
    const iPos = idx("Posisi Sampling");
    const iLine = idx("Line Sampling");
    const iLhu = idx("No LHU");
    const iSizing = idx("Sizing (%)");
    const iMoist = idx("Moisture Content (%)");
    const iAsh = idx("Ash (%)");
    const iKalor = idx("Kalor");
    const iKalorAnh = idx("Kalor Terhadap Anhidrat");
    const iCl = idx("Klorin (%/berat)");
    const iHg = idx("Merkuri (mg/kg)");

    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      if (!cols || cols.length < 4) continue;
      const tglAnal = normalizeIndoDate(cols[iTglAnal]);
      const tanggal = normalizeIndoDate(cols[iTglSamp], cols[iTglAnal]);
      const line = normalizeLine(cols[iLine]);
      const stage = normalizeStage(cols[iPos]);
      if (!tanggal || !line || !stage) continue;

      out.push({
        tanggal,
        tanggal_analisa: tglAnal,
        line,
        line_raw: String(cols[iLine] || "").trim(),
        posisi_raw: String(cols[iPos] || "").trim(),
        stage,
        no_lhu: String(cols[iLhu] || "").trim(),
        sizing: parseNum(cols[iSizing]),
        moisture: parseNum(cols[iMoist]),
        ash: parseNum(cols[iAsh]),
        kalor: parseNum(cols[iKalor]),
        kalor_anhidrat: parseNum(cols[iKalorAnh]),
        klorin: parseNum(cols[iCl]),
        merkuri: parseNum(cols[iHg]),
      });
    }
    return out;
  }

  function parseKomposisiCsv(csvText) {
    const rows = parseCsv(csvText);
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => String(h || "").trim());
    const idx = (name) => headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    const iTglSamp = idx("Tanggal Sampling");
    const iTglAnal = idx("Tanggal Analisis");
    const iPos = idx("Posisi Sampling");
    const iLine = idx("Line Sampling");
    const iLhu = idx("No LHU");
    const iPlastik = idx("% Plastik");
    const iTekstil = idx("% Tekstil");
    const iOrganik = idx("% Organik");
    const iKaret = idx("% Karet");
    const iLainnya = idx("% Lainnya");

    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      if (!cols || cols.length < 6) continue;
      const tglAnal = normalizeIndoDate(cols[iTglAnal]);
      const tanggal = normalizeIndoDate(cols[iTglSamp], cols[iTglAnal]);
      const line = normalizeLine(cols[iLine]);
      const stage = normalizeStage(cols[iPos]);
      if (!tanggal || !line || !stage) continue;

      out.push({
        tanggal,
        tanggal_analisa: tglAnal,
        line,
        posisi_raw: String(cols[iPos] || "").trim(),
        stage,
        no_lhu: String(cols[iLhu] || "").trim(),
        plastik: parseNum(cols[iPlastik]),
        tekstil: parseNum(cols[iTekstil]),
        organik: parseNum(cols[iOrganik]),
        karet: parseNum(cols[iKaret]),
        lainnya: parseNum(cols[iLainnya]),
      });
    }
    return out;
  }

  function avgNums(arr) {
    const valid = arr.filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
    if (valid.length === 0) return null;
    return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2));
  }

  async function fetchLabCsvPair(forceRefresh = false) {
    const sheetId = window.APP_CONFIG?.LAB_GSHEET_ID || "1ktt2b81LKxypeThzc-Jt8iVg4Y0n-Tyv69r5MjN7WWo";
    const base = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;

    if (!forceRefresh) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
        if (cached && cached.rawCsv && cached.komposisiCsv && Date.now() - cached.ts < CACHE_TTL_MS) {
          return cached;
        }
      } catch { }
    }

    try {
      const [r1, r2] = await Promise.all([
        fetch(`${base}&sheet=${encodeURIComponent("Raw Data RDF")}`),
        fetch(`${base}&sheet=${encodeURIComponent("Komposisi RDF")}`),
      ]);
      if (!r1.ok || !r2.ok) throw new Error(`Google Sheet HTTP ${r1.status}/${r2.status}`);
      const [rawCsv, komposisiCsv] = await Promise.all([r1.text(), r2.text()]);
      const payload = { rawCsv, komposisiCsv, ts: Date.now(), updatedAt: new Date().toISOString() };
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch { }
      return payload;
    } catch (err) {
      const apiBase = typeof window.getScadaApiBase === "function"
        ? window.getScadaApiBase()
        : String(window.APP_CONFIG?.SCADA_API_URL || "").replace(/\/+$/, "");
      const isLocalOrigin = window.location.port === "3001"
        || window.location.hostname === "localhost"
        || window.location.hostname === "127.0.0.1"
        || /^192\.168\./.test(window.location.hostname)
        || /^10\./.test(window.location.hostname);
      if (apiBase || isLocalOrigin) {
        const res = await fetch(`${apiBase}/api/lab-sheets${forceRefresh ? "?refresh=1" : ""}`, {
          headers: { "ngrok-skip-browser-warning": "true" },
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.ok && json.data) {
          const payload = { ...json.data, ts: Date.now() };
          try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch { }
          return payload;
        }
      }
      throw err;
    }
  }

  async function ensureLabSheetsLoaded(forceRefresh = false) {
    if (!forceRefresh && labLoadedAt && Date.now() - labLoadedAt < CACHE_TTL_MS && (state.labQuality || []).length > 0) {
      return true;
    }
    if (!labInFlight) {
      labInFlight = fetchLabCsvPair(forceRefresh)
        .then((payload) => {
          state.labQuality = parseRawQualityCsv(payload.rawCsv);
          state.baleComposition = parseKomposisiCsv(payload.komposisiCsv);
          labLoadedAt = Date.now();
          if (typeof renderDashLabSection === "function") renderDashLabSection();
          return true;
        })
        .catch((err) => {
          console.warn("[LAB-SHEET] Gagal memuat data:", err.message);
          return false;
        })
        .finally(() => {
          labInFlight = null;
        });
    }
    return labInFlight;
  }

  function getLabReportDataForDate(tgl) {
    const qRows = (state.labQuality || []).filter((r) => r.tanggal === tgl);
    const kRows = (state.baleComposition || []).filter((r) => r.tanggal === tgl);
    const allDates = (state.labQuality || []).map((r) => r.tanggal).filter(Boolean).sort();
    const latestSamplingDate = allDates.length > 0 ? allDates[allDates.length - 1] : "";

    const lines = {};
    let hasAnyDataForDate = false;

    for (const ln of ["1", "2", "3"]) {
      const lq = qRows.filter((r) => r.line === ln);
      const lk = kRows.filter((r) => r.line === ln && r.stage === "baler");
      if (lq.length > 0 || lk.length > 0) hasAnyDataForDate = true;

      const byStage = (st) => lq.filter((r) => r.stage === st);
      const secShredder = avgNums(byStage("secondary_shredder").map((r) => r.moisture));
      const ecostar = avgNums(byStage("ecostar").map((r) => r.moisture));
      const inDryer = secShredder !== null ? secShredder : ecostar;
      const inDryerSource = secShredder !== null ? "Secondary Shredder" : ecostar !== null ? "Ecostar (fallback)" : "";

      const balerRows = byStage("baler");
      const balerMoisture = avgNums(balerRows.map((r) => r.moisture));

      lines[ln] = {
        bunker: avgNums(byStage("bunker").map((r) => r.moisture)),
        in_compacting: avgNums(byStage("in_compacting").map((r) => r.moisture)),
        out_compacting: avgNums(byStage("out_compacting").map((r) => r.moisture)),
        in_dryer: inDryer,
        in_dryer_source: inDryerSource,
        out_dryer_1: avgNums(byStage("out_dryer_1").map((r) => r.moisture)),
        out_dryer_2: avgNums(byStage("out_dryer_2").map((r) => r.moisture)),
        baler_moisture: balerMoisture,
        lhu: balerRows.length > 0 ? {
          no_lhu: balerRows.map((r) => r.no_lhu).filter(Boolean).join(", ") || "-",
          tanggal_analisa: balerRows[0].tanggal_analisa || "-",
          sizing: avgNums(balerRows.map((r) => r.sizing)),
          moisture: balerMoisture,
          ash: avgNums(balerRows.map((r) => r.ash)),
          kalor: avgNums(balerRows.map((r) => r.kalor)),
          kalor_anhidrat: avgNums(balerRows.map((r) => r.kalor_anhidrat)),
          klorin: avgNums(balerRows.map((r) => r.klorin)),
          merkuri: avgNums(balerRows.map((r) => r.merkuri)),
        } : null,
        komposisi: lk.length > 0 ? {
          no_lhu: lk.map((r) => r.no_lhu).filter(Boolean).join(", ") || "-",
          plastik: avgNums(lk.map((r) => r.plastik)),
          tekstil: avgNums(lk.map((r) => r.tekstil)),
          organik: avgNums(lk.map((r) => r.organik)),
          karet: avgNums(lk.map((r) => r.karet)),
          lainnya: avgNums(lk.map((r) => r.lainnya)),
        } : null,
      };
    }

    return { tanggal: tgl, hasAnyDataForDate, latestSamplingDate, lines };
  }

  // ============================================================
  // RENDER PANEL DASHBOARD: KUALITAS LHU & KOMPOSISI BALE RDF
  // ============================================================
  function renderDashLabSection() {
    const stripEl = document.getElementById("dashLabKpiStrip");
    const noticeEl = document.getElementById("dashLabNotice");
    const dryingBody = document.getElementById("dashLabDryingBody");
    const lhuBody = document.getElementById("dashLabLhuBody");
    if (!stripEl || !dryingBody || !lhuBody) return;

    const dFrom = document.getElementById("dashDateFrom")?.value || "";
    const dTo = document.getElementById("dashDateTo")?.value || "";
    const lineFilter = document.getElementById("dashFilterLine")?.value || "all";

    const filterFn = (r) => {
      if (dFrom && r.tanggal < dFrom) return false;
      if (dTo && r.tanggal > dTo) return false;
      if (lineFilter !== "all" && ["1", "2", "3"].includes(lineFilter) && r.line !== lineFilter) return false;
      return true;
    };

    const qFiltered = (state.labQuality || []).filter(filterFn);
    const kFiltered = (state.baleComposition || []).filter(filterFn);
    const balerQ = qFiltered.filter((r) => r.stage === "baler");
    const balerK = kFiltered.filter((r) => r.stage === "baler");

    const allDates = (state.labQuality || []).map((r) => r.tanggal).filter(Boolean).sort();
    const latestDate = allDates.length > 0 ? allDates[allDates.length - 1] : "-";

    if (noticeEl) {
      if ((state.labQuality || []).length === 0) {
        noticeEl.textContent = "Menunggu sinkronisasi Google Sheet Lab QC...";
        noticeEl.classList.remove("hidden");
      } else if (qFiltered.length === 0 && kFiltered.length === 0) {
        noticeEl.textContent = `Belum ada data lab dengan Tanggal Sampling pada rentang filter ini. Data sampling terbaru di Google Sheet: ${latestDate}.`;
        noticeEl.classList.remove("hidden");
      } else {
        noticeEl.classList.add("hidden");
      }
    }

    const avgMoist = avgNums(balerQ.map((r) => r.moisture));
    const moistVals = balerQ.map((r) => r.moisture).filter((v) => v !== null);
    const minMoist = moistVals.length ? Math.min(...moistVals).toFixed(1) : "-";
    const maxMoist = moistVals.length ? Math.max(...moistVals).toFixed(1) : "-";
    const avgKalor = avgNums(balerQ.map((r) => r.kalor));
    const avgKalorAnh = avgNums(balerQ.map((r) => r.kalor_anhidrat));
    const avgSizing = avgNums(balerQ.map((r) => r.sizing));
    const avgAsh = avgNums(balerQ.map((r) => r.ash));
    const avgCl = avgNums(balerQ.map((r) => r.klorin));
    const avgHg = avgNums(balerQ.map((r) => r.merkuri));

    const avgPlastik = avgNums(balerK.map((r) => r.plastik));
    const avgTekstil = avgNums(balerK.map((r) => r.tekstil));
    const avgOrganik = avgNums(balerK.map((r) => r.organik));
    const avgKaret = avgNums(balerK.map((r) => r.karet));
    const avgLainnya = avgNums(balerK.map((r) => r.lainnya));

    stripEl.innerHTML = `
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">💧 Moisture Bale RDF</div>
        <div class="lab-kpi-val">${avgMoist !== null ? `${avgMoist}%` : "-"}</div>
        <div class="muted" style="font-size:11px;">Range: ${minMoist}–${maxMoist}% (${balerQ.length} sampel)</div>
      </div>
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">🔥 Nilai Kalor Bale</div>
        <div class="lab-kpi-val">${avgKalor !== null ? `${Math.round(avgKalor)} kcal/kg` : "-"}</div>
        <div class="muted" style="font-size:11px;">Anhidrat: ${avgKalorAnh !== null ? `${Math.round(avgKalorAnh)} kcal/kg` : "-"}</div>
      </div>
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">📏 Sizing &amp; Ash</div>
        <div class="lab-kpi-val">${avgSizing !== null ? `${avgSizing}%` : "-"} <span class="muted" style="font-size:12px;">Sizing</span></div>
        <div class="muted" style="font-size:11px;">Ash (Abu): ${avgAsh !== null ? `${avgAsh}%` : "-"}</div>
      </div>
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">⚗️ Klorin &amp; Merkuri</div>
        <div class="lab-kpi-val">${avgCl !== null ? `${avgCl}%` : "-"} <span class="muted" style="font-size:12px;">Cl</span></div>
        <div class="muted" style="font-size:11px;">Merkuri (Hg): ${avgHg !== null ? `${avgHg} mg/kg` : "-"}</div>
      </div>
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">♻️ Fraksi Utama Bale</div>
        <div class="lab-kpi-val">${avgPlastik !== null ? `${avgPlastik}%` : "-"} <span class="muted" style="font-size:12px;">Plastik</span></div>
        <div class="muted" style="font-size:11px;">Tekstil: ${avgTekstil !== null ? `${avgTekstil}%` : "-"} (${balerK.length} sampel)</div>
      </div>
      <div class="lab-kpi-card">
        <div class="lab-kpi-label">🌿 Fraksi Lainnya</div>
        <div class="lab-kpi-val">${avgLainnya !== null ? `${avgLainnya}%` : "-"} <span class="muted" style="font-size:12px;">Lainnya</span></div>
        <div class="muted" style="font-size:11px;">Organik: ${avgOrganik ?? "-"}% • Karet: ${avgKaret ?? "-"}%</div>
      </div>
    `;

    // Render Tabel Efektivitas Pengeringan
    const dryGroups = new Map();
    for (const r of qFiltered) {
      const k = `${r.tanggal}|${r.line}`;
      if (!dryGroups.has(k)) dryGroups.set(k, { tanggal: r.tanggal, line: r.line, rows: [] });
      dryGroups.get(k).rows.push(r);
    }
    const dryList = Array.from(dryGroups.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.line.localeCompare(b.line));
    if (dryList.length === 0) {
      dryingBody.innerHTML = `<tr><td colspan="11" class="muted" style="text-align:center;padding:16px;">Belum ada data pengeringan pada rentang filter ini.</td></tr>`;
    } else {
      dryingBody.innerHTML = dryList.slice(0, 60).map((g) => {
        const stAvg = (st) => avgNums(g.rows.filter((x) => x.stage === st).map((x) => x.moisture));
        const bnk = stAvg("bunker");
        const inC = stAvg("in_compacting");
        const outC = stAvg("out_compacting");
        const sec = stAvg("secondary_shredder");
        const eco = stAvg("ecostar");
        const d1 = stAvg("out_dryer_1");
        const d2 = stAvg("out_dryer_2");
        const bal = stAvg("baler");
        const delta = bnk !== null && bal !== null ? (bnk - bal).toFixed(1) : null;
        return `
          <tr>
            <td class="mono">${g.tanggal}</td>
            <td>Line ${g.line}</td>
            <td class="mono">${bnk ?? "-"}</td>
            <td class="mono">${inC ?? "-"}</td>
            <td class="mono">${outC ?? "-"}</td>
            <td class="mono"><strong>${sec ?? "-"}</strong></td>
            <td class="mono">${eco ?? "-"}</td>
            <td class="mono">${d1 ?? "-"}</td>
            <td class="mono">${d2 ?? "-"}</td>
            <td class="mono"><strong>${bal ?? "-"}</strong></td>
            <td class="mono">${delta !== null ? `<span class="badge badge-resolved">-${delta}%</span>` : "-"}</td>
          </tr>
        `;
      }).join("");
    }

    // Render Tabel LHU & Komposisi Bale
    const lhuGroups = new Map();
    for (const r of balerQ) {
      const k = `${r.tanggal}|${r.line}`;
      if (!lhuGroups.has(k)) lhuGroups.set(k, { tanggal: r.tanggal, line: r.line, q: [], k: [] });
      lhuGroups.get(k).q.push(r);
    }
    for (const r of balerK) {
      const k = `${r.tanggal}|${r.line}`;
      if (!lhuGroups.has(k)) lhuGroups.set(k, { tanggal: r.tanggal, line: r.line, q: [], k: [] });
      lhuGroups.get(k).k.push(r);
    }
    const lhuList = Array.from(lhuGroups.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.line.localeCompare(b.line));
    if (lhuList.length === 0) {
      lhuBody.innerHTML = `<tr><td colspan="10" class="muted" style="text-align:center;padding:16px;">Belum ada data LHU / Komposisi Bale pada rentang filter ini.</td></tr>`;
    } else {
      lhuBody.innerHTML = lhuList.slice(0, 60).map((g) => {
        const noLhu = g.q.map((x) => x.no_lhu).find(Boolean) || g.k.map((x) => x.no_lhu).find(Boolean) || "-";
        const tglAnal = g.q.map((x) => x.tanggal_analisa).find(Boolean) || g.k.map((x) => x.tanggal_analisa).find(Boolean) || "-";
        const m = avgNums(g.q.map((x) => x.moisture));
        const sz = avgNums(g.q.map((x) => x.sizing));
        const ash = avgNums(g.q.map((x) => x.ash));
        const kal = avgNums(g.q.map((x) => x.kalor));
        const anh = avgNums(g.q.map((x) => x.kalor_anhidrat));
        const cl = avgNums(g.q.map((x) => x.klorin));
        const hg = avgNums(g.q.map((x) => x.merkuri));

        const pl = avgNums(g.k.map((x) => x.plastik));
        const tk = avgNums(g.k.map((x) => x.tekstil));
        const og = avgNums(g.k.map((x) => x.organik));
        const kr = avgNums(g.k.map((x) => x.karet));
        const ln = avgNums(g.k.map((x) => x.lainnya));
        const kompHtml = g.k.length > 0
          ? `<span class="badge badge-cat">Plastik ${pl ?? "-"}%</span> <span class="badge badge-cat">Tekstil ${tk ?? "-"}%</span> <span class="badge badge-cat">Org ${og ?? "-"}%</span> <span class="badge badge-cat">Karet ${kr ?? "-"}%</span> <span class="badge badge-cat">Lain ${ln ?? "-"}%</span>`
          : `<span class="muted">-</span>`;

        return `
          <tr>
            <td class="mono">${g.tanggal}</td>
            <td class="mono">${tglAnal}</td>
            <td>Line ${g.line}</td>
            <td class="mono">${noLhu}</td>
            <td class="mono"><strong>${m !== null ? `${m}%` : "-"}</strong></td>
            <td class="mono">${sz !== null ? `${sz}%` : "-"}</td>
            <td class="mono">${ash !== null ? `${ash}%` : "-"}</td>
            <td class="mono">${kal !== null ? Math.round(kal) : "-"} / ${anh !== null ? Math.round(anh) : "-"}</td>
            <td class="mono">${cl ?? "-"} / ${hg ?? "-"}</td>
            <td>${kompHtml}</td>
          </tr>
        `;
      }).join("");
    }

    renderDashLabCharts(qFiltered, balerQ, balerK);
  }

  function renderDashLabCharts(qFiltered, balerQ, balerK) {
    if (typeof Chart === "undefined") return;
    const wrap = document.getElementById("dashLabChartsWrap");
    if (!wrap || wrap.classList.contains("hidden")) return;

    const destroyChart = (id) => {
      if (labCharts[id]) {
        labCharts[id].destroy();
        delete labCharts[id];
      }
    };

    // 1. Profil Kadar Air Hulu -> Hilir
    const stageKeys = ["bunker", "in_compacting", "out_compacting", "secondary_shredder", "ecostar", "out_dryer_1", "out_dryer_2", "baler"];
    const stageLabels = ["Bunker", "Sblm Compact", "Compacting", "Sec. Shredder", "Ecostar", "Dryer 1", "Dryer 2", "Baler"];
    const stageVals = stageKeys.map((st) => avgNums(qFiltered.filter((r) => r.stage === st).map((r) => r.moisture)) ?? 0);
    destroyChart("chartLabStages");
    const c1 = document.getElementById("chartLabStages");
    if (c1) {
      labCharts.chartLabStages = new Chart(c1, {
        type: "bar",
        data: {
          labels: stageLabels,
          datasets: [{ label: "Moisture (%)", data: stageVals, backgroundColor: "#2563eb", borderRadius: 4 }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 100 } } },
      });
    }

    // 2. Komposisi Fisik Bale
    const kompVals = [
      avgNums(balerK.map((r) => r.plastik)) ?? 0,
      avgNums(balerK.map((r) => r.tekstil)) ?? 0,
      avgNums(balerK.map((r) => r.organik)) ?? 0,
      avgNums(balerK.map((r) => r.karet)) ?? 0,
      avgNums(balerK.map((r) => r.lainnya)) ?? 0,
    ];
    destroyChart("chartLabComposition");
    const c2 = document.getElementById("chartLabComposition");
    if (c2) {
      labCharts.chartLabComposition = new Chart(c2, {
        type: "doughnut",
        data: {
          labels: ["Plastik", "Tekstil", "Organik", "Karet", "Lainnya"],
          datasets: [{ data: kompVals, backgroundColor: ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#64748b"] }],
        },
        options: { responsive: true, maintainAspectRatio: false },
      });
    }

    // 3. Tren Harian Moisture vs Kalor
    const byDate = new Map();
    for (const r of balerQ) {
      if (!byDate.has(r.tanggal)) byDate.set(r.tanggal, []);
      byDate.get(r.tanggal).push(r);
    }
    const dates = Array.from(byDate.keys()).sort();
    const mSeries = dates.map((d) => avgNums(byDate.get(d).map((x) => x.moisture)));
    const kSeries = dates.map((d) => avgNums(byDate.get(d).map((x) => x.kalor)));
    destroyChart("chartLabTrend");
    const c3 = document.getElementById("chartLabTrend");
    if (c3) {
      labCharts.chartLabTrend = new Chart(c3, {
        data: {
          labels: dates,
          datasets: [
            { type: "bar", label: "Moisture (%)", data: mSeries, backgroundColor: "rgba(37,99,235,0.6)", yAxisID: "y" },
            { type: "line", label: "Kalor (kcal/kg)", data: kSeries, borderColor: "#d97706", backgroundColor: "#d97706", tension: 0.25, yAxisID: "y1" },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { type: "linear", position: "left", beginAtZero: true, title: { display: true, text: "Moisture %" } },
            y1: { type: "linear", position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: "Kalor" } },
          },
        },
      });
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", () => {
      document.getElementById("refreshLabSheetsBtn")?.addEventListener("click", async () => {
        const btn = document.getElementById("refreshLabSheetsBtn");
        if (btn) { btn.disabled = true; btn.textContent = "Menyinkronkan..."; }
        await ensureLabSheetsLoaded(true);
        if (btn) { btn.disabled = false; btn.textContent = "↻ Sync Sheet Lab"; }
        if (typeof showToast === "function") showToast("Data Google Sheet Lab QC berhasil disinkronkan!");
      });
      document.getElementById("toggleLabChartsBtn")?.addEventListener("click", () => {
        const wrap = document.getElementById("dashLabChartsWrap");
        if (!wrap) return;
        wrap.classList.toggle("hidden");
        renderDashLabSection();
      });
    });
  }

  // Exports untuk browser & Node.js test
  if (typeof window !== "undefined") {
    window.ensureLabSheetsLoaded = ensureLabSheetsLoaded;
    window.getLabReportDataForDate = getLabReportDataForDate;
    window.renderDashLabSection = renderDashLabSection;
    window._labSheetsTest = { parseCsv, normalizeIndoDate, normalizeLine, normalizeStage, parseRawQualityCsv, parseKomposisiCsv };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseCsv, normalizeIndoDate, normalizeLine, normalizeStage, parseRawQualityCsv, parseKomposisiCsv, avgNums };
  }
})();
