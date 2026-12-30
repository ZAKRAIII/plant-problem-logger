// ============================================================
// DASH-REPORT.JS — Tab "Dashboard Laporan" (Filter Kalender 00:00 - 23:59)
// ============================================================
(function () {
  let drInitialized = false;

  function el(id) {
    return document.getElementById(id);
  }

  function localDateStr(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function shiftDays(dateStr, delta) {
    const d = new Date(`${dateStr}T00:00:00`);
    d.setDate(d.getDate() + delta);
    return localDateStr(d);
  }

  function fmtDur(mins) {
    const m = Math.round(Number(mins) || 0);
    if (m <= 0) return "0 mnt";
    const h = Math.floor(m / 60);
    const r = m % 60;
    return h > 0 ? `${h}j ${r}m` : `${r} mnt`;
  }

  function calcClippedMin(sDate, sTime, eDate, eTime, winStartMs, winEndMs) {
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
    const os = Math.max(sMs, winStartMs);
    const oe = Math.min(eMs, winEndMs);
    return oe > os ? Math.round((oe - os) / 60000) : 0;
  }

  function calcMergedClippedMin(logs, winStartMs, winEndMs) {
    const ivs = [];
    for (const l of (logs || [])) {
      if (!l.tanggal_problem_masuk || !l.jam_problem_masuk) continue;
      const tS = l.jam_problem_masuk.length === 5 ? `${l.jam_problem_masuk}:00` : l.jam_problem_masuk;
      const sMs = new Date(`${l.tanggal_problem_masuk}T${tS}`).getTime();
      if (Number.isNaN(sMs)) continue;
      let eMs;
      if (l.tanggal_problem_selesai && l.jam_problem_selesai) {
        const tE = l.jam_problem_selesai.length === 5 ? `${l.jam_problem_selesai}:00` : l.jam_problem_selesai;
        eMs = new Date(`${l.tanggal_problem_selesai}T${tE}`).getTime();
        if (Number.isNaN(eMs)) eMs = Date.now();
        if (eMs < sMs) eMs += 24 * 3600 * 1000;
      } else {
        eMs = Math.min(Date.now(), winEndMs);
      }
      const os = Math.max(sMs, winStartMs);
      const oe = Math.min(eMs, winEndMs);
      if (oe > os) ivs.push([os, oe]);
    }
    if (ivs.length === 0) return 0;
    ivs.sort((a, b) => a[0] - b[0]);
    let totalMs = 0;
    let [cs, ce] = ivs[0];
    for (let i = 1; i < ivs.length; i++) {
      if (ivs[i][0] <= ce) ce = Math.max(ce, ivs[i][1]);
      else {
        totalMs += ce - cs;
        [cs, ce] = ivs[i];
      }
    }
    totalMs += ce - cs;
    return Math.round(totalMs / 60000);
  }

  function applyDrPreset(preset) {
    const today = localDateStr();
    let from = today;
    let to = today;
    if (preset === "yesterday") {
      from = shiftDays(today, -1);
      to = from;
    } else if (preset === "7days") {
      from = shiftDays(today, -6);
    } else if (preset === "month") {
      from = `${today.slice(0, 8)}01`;
    }
    if (el("drDateFrom")) el("drDateFrom").value = from;
    if (el("drDateTo")) el("drDateTo").value = to;
    document.querySelectorAll("#drPresets .preset-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.drPreset === preset);
    });
    renderDashReportTab();
  }

  function renderDashReportTab() {
    if (!el("drDailyTableBody")) return;
    const today = localDateStr();
    const dFrom = el("drDateFrom")?.value || today;
    const dTo = el("drDateTo")?.value || dFrom;
    const lineFilter = el("drFilterLine")?.value || "all";
    const shiftFilter = el("drFilterShift")?.value || "all";

    if (el("drPeriodLabel")) {
      el("drPeriodLabel").textContent = dFrom === dTo
        ? `Periode: ${dFrom} (00:00 – 23:59)`
        : `Periode: ${dFrom} 00:00 s/d ${dTo} 23:59`;
    }

    const winStartMs = new Date(`${dFrom}T00:00:00`).getTime();
    const winEndMs = new Date(`${dTo}T23:59:59.999`).getTime();
    const targetLines = lineFilter !== "all" && ["1", "2", "3"].includes(lineFilter) ? [lineFilter] : ["1", "2", "3"];

    // Generate list of dates in [dFrom, dTo] (max 62 days guard)
    const dates = [];
    let cur = dFrom;
    for (let i = 0; i < 62 && cur <= dTo; i++) {
      dates.push(cur);
      cur = shiftDays(cur, 1);
    }

    let totBale = 0;
    let totGrossMin = 0;
    let totDtMin = 0;
    const dailyRowsHtml = [];

    for (const dt of dates.slice().reverse()) {
      const dsMs = new Date(`${dt}T00:00:00`).getTime();
      const deMs = new Date(`${dt}T23:59:59.999`).getTime();
      const timbAll = (state.timbanganHistory || []).find((r) => r.tanggal === dt && String(r.line) === "ALL");
      const labData = typeof window.getLabReportDataForDate === "function" ? window.getLabReportDataForDate(dt) : null;

      for (const ln of targetLines) {
        const evDay = (state.baleTimelineEvents || []).filter((ev) => {
          if (!ev || !ev.ts || String(ev.line || "1") !== ln) return false;
          if (localDateStr(new Date(ev.ts)) !== dt) return false;
          if (shiftFilter !== "all" && String(ev.shift || "Shift 1") !== shiftFilter) return false;
          return true;
        });
        const bale = evDay.length > 0
          ? evDay.reduce((s, ev) => s + (Number(ev.delta) || 0), 0)
          : (state.baleHistory || [])
              .filter((b) => b.tanggal === dt && String(b.line || "1") === ln && (shiftFilter === "all" || String(b.shift || "Shift 1") === shiftFilter))
              .reduce((s, b) => s + (Number(b.total_bale) || 0), 0);

        const grossMin = (state.prodSessions || [])
          .filter((s) => String(s.line) === ln && (shiftFilter === "all" || !s.shift || String(s.shift) === shiftFilter))
          .reduce((acc, s) => acc + calcClippedMin(s.tanggal, s.waktu_mulai, s.waktu_selesai ? s.tanggal : "", s.waktu_selesai, dsMs, deMs), 0);

        const dtMin = calcMergedClippedMin(
          (state.logs || []).filter((l) => String(l.line) === ln && l.menghambat_produksi === true && (shiftFilter === "all" || !l.shift || String(l.shift) === shiftFilter)),
          dsMs,
          deMs
        );

        const netMin = Math.max(0, grossMin - dtMin);
        const avail = grossMin > 0 ? `${Math.round((netMin / grossMin) * 100)}%` : "-";
        const timbLine = (state.timbanganHistory || []).find((r) => r.tanggal === dt && String(r.line) === ln);
        const suplaiTon = timbLine ? (Number(timbLine.input_kg) / 1000).toFixed(1) : "-";
        const residuTon = timbAll && ln === "1" ? (Number(timbAll.residu_out_kg) / 1000).toFixed(1) : "-";
        const moist = labData?.lines?.[ln]?.baler_moisture ?? "-";

        totBale += bale;
        totGrossMin += grossMin;
        totDtMin += dtMin;

        if (bale > 0 || grossMin > 0 || dtMin > 0 || suplaiTon !== "-" || moist !== "-") {
          dailyRowsHtml.push(`
            <tr>
              <td class="mono">${dt}</td>
              <td>Line ${ln}</td>
              <td class="mono"><strong>${bale}</strong> (${(bale * (typeof getActualTonPerBale === "function" ? getActualTonPerBale() : 0)).toFixed(1)} T)</td>
              <td class="mono">${fmtDur(grossMin)}</td>
              <td class="mono">${fmtDur(dtMin)}</td>
              <td class="mono"><strong>${fmtDur(netMin)}</strong></td>
              <td class="mono">${avail}</td>
              <td class="mono">${suplaiTon}</td>
              <td class="mono">${residuTon}</td>
              <td class="mono">${moist !== "-" ? `${moist}%` : "-"}</td>
            </tr>
          `);
        }
      }
    }

    const totNetMin = Math.max(0, totGrossMin - totDtMin);
    const totAvail = totGrossMin > 0 ? `${Math.round((totNetMin / totGrossMin) * 100)}%` : "-";
    const baleRate = totNetMin > 0 ? (totBale / (totNetMin / 60)).toFixed(1) : "0";

    const periodProblems = (state.logs || [])
      .filter((l) => {
        if (lineFilter !== "all" && String(l.line) !== lineFilter) return false;
        if (shiftFilter !== "all" && l.shift && String(l.shift) !== shiftFilter) return false;
        return calcClippedMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs) > 0;
      });
    const openCount = periodProblems.filter((l) => !l.jam_problem_selesai).length;

    const _drBaleInfo = typeof getActualBaleWeightInfo === "function"
      ? getActualBaleWeightInfo()
      : { kgPerBale: 0, tonPerBale: 0 };
    if (el("drKpiBale")) el("drKpiBale").textContent = `${totBale} Bale`;
    if (el("drKpiTonnage")) el("drKpiTonnage").textContent = _drBaleInfo.kgPerBale > 0
      ? `${(totBale * _drBaleInfo.tonPerBale).toFixed(1)} Ton (${Math.round(_drBaleInfo.kgPerBale)} kg/bale aktual)`
      : `- (belum ada rit RDF)`;
    if (el("drKpiGross")) el("drKpiGross").textContent = fmtDur(totGrossMin);
    if (el("drKpiDowntime")) el("drKpiDowntime").textContent = fmtDur(totDtMin);
    if (el("drKpiNet")) el("drKpiNet").textContent = fmtDur(totNetMin);
    if (el("drKpiAvail")) el("drKpiAvail").textContent = totAvail;
    if (el("drKpiBaleRate")) el("drKpiBaleRate").textContent = `${baleRate} Bale/jam`;
    if (el("drKpiProblems")) el("drKpiProblems").textContent = String(periodProblems.length);
    if (el("drKpiOpen")) el("drKpiOpen").textContent = `Open: ${openCount}`;

    el("drDailyTableBody").innerHTML = dailyRowsHtml.length > 0
      ? dailyRowsHtml.join("")
      : `<tr><td colspan="10" class="muted" style="text-align:center;padding:18px;">Tidak ada aktivitas produksi pada rentang 00:00 – 23:59 ini.</td></tr>`;

    el("drProblemTableBody").innerHTML = periodProblems.length > 0
      ? periodProblems.map((l) => {
          const clipMin = calcClippedMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs);
          const endStr = l.jam_problem_selesai ? `${l.tanggal_problem_selesai} ${l.jam_problem_selesai}` : "Open";
          const imp = l.menghambat_produksi ? `<span class="badge badge-critical">Hambat Produksi</span>` : `<span class="badge badge-inactive">Lokal</span>`;
          return `
            <tr>
              <td class="mono">${l.tanggal_problem_masuk} ${l.jam_problem_masuk}</td>
              <td class="mono">${endStr}</td>
              <td>Line ${l.line}</td>
              <td><strong class="mono">${l.kode}</strong> <span class="muted">${l.nama_equipment || ""}</span></td>
              <td>${l.deskripsi_kendala || "-"}</td>
              <td>${imp}</td>
              <td class="mono"><strong>${fmtDur(clipMin)}</strong></td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="7" class="muted" style="text-align:center;padding:18px;">Tidak ada problem pada rentang 00:00 – 23:59 ini.</td></tr>`;
  }

  window.initOrRefreshDashReportTab = function initOrRefreshDashReportTab() {
    if (!drInitialized) {
      drInitialized = true;
      const today = localDateStr();
      if (el("drDateFrom")) el("drDateFrom").value = today;
      if (el("drDateTo")) el("drDateTo").value = today;
      document.querySelectorAll("#drPresets .preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => applyDrPreset(btn.dataset.drPreset));
      });
      ["drDateFrom", "drDateTo", "drFilterLine", "drFilterShift"].forEach((id) => {
        el(id)?.addEventListener("change", renderDashReportTab);
      });
      el("drRefreshBtn")?.addEventListener("click", renderDashReportTab);
    }
    renderDashReportTab();
  };
})();
