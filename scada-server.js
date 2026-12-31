const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

// Load .env file if present
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) process.env[key] = val;
  }
}

const PORT = Number(process.env.PORT || 3001);
const SCADA_URL = "https://dashboard.rdfjakarta.id/scada";
const TIMBANGAN_URL = "https://dashboard.rdfjakarta.id/timbangan";
const CACHE_TTL_MS = 15 * 1000; // 15 detik (near real-time)
const TIMBANGAN_TTL_MS = 5 * 60 * 1000; // 5 menit
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const AUTO_BALE_CFG_PATH = path.join(DATA_DIR, "scada-auto-bale.json");
const BALE_EVENTS_PATH = path.join(DATA_DIR, "scada-bale-events.json");
const PROD_STATE_PATH = path.join(DATA_DIR, "scada-prod-state.json");
const PROD_LOG_PATH = path.join(DATA_DIR, "scada-prod-log.json");
const DAILY_PEAKS_PATH = path.join(DATA_DIR, "scada-daily-peaks.json");
const DAILY_REPORTS_PATH = path.join(DATA_DIR, "daily-reports.json");
const LAB_GSHEET_ID = process.env.LAB_GSHEET_ID || "1ktt2b81LKxypeThzc-Jt8iVg4Y0n-Tyv69r5MjN7WWo";
const LAB_CACHE_PATH = path.join(DATA_DIR, "lab-sheets-cache.json");
const LAB_TTL_MS = 5 * 60 * 1000;

// Fallback baca SUPABASE_URL & SUPABASE_ANON_KEY dari public/config.js bila tidak ada di .env
function resolveSupabaseConfig() {
  let url = process.env.SUPABASE_URL || "";
  let key = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !key) {
    try {
      const cfgPath = path.join(PUBLIC_DIR, "config.js");
      if (fs.existsSync(cfgPath)) {
        const raw = fs.readFileSync(cfgPath, "utf8");
        const mUrl = raw.match(/SUPABASE_URL\s*:\s*["']([^"']+)["']/);
        const mKey = raw.match(/SUPABASE_ANON_KEY\s*:\s*["']([^"']+)["']/);
        if (!url && mUrl) url = mUrl[1].trim();
        if (!key && mKey) key = mKey[1].trim();
      }
    } catch (err) {
      console.warn("[SCADA] Gagal membaca public/config.js:", err.message);
    }
  }
  return { url: url.replace(/\/+$/, ""), key };
}

const SUPABASE_CFG = resolveSupabaseConfig();

function loadAutoBaleConfig() {
  const defaults = { "1": true, "2": true, "3": true };
  try {
    if (fs.existsSync(AUTO_BALE_CFG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AUTO_BALE_CFG_PATH, "utf8"));
      return {
        "1": parsed["1"] !== false,
        "2": parsed["2"] !== false,
        "3": parsed["3"] !== false,
      };
    }
  } catch (err) {
    console.warn("[SCADA] Gagal membaca scada-auto-bale.json:", err.message);
  }
  return defaults;
}

function saveAutoBaleConfig(cfg) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(AUTO_BALE_CFG_PATH, JSON.stringify(cfg, null, 2), "utf8");
  } catch (err) {
    console.warn("[SCADA] Gagal menyimpan scada-auto-bale.json:", err.message);
  }
}

let autoBaleConfig = loadAutoBaleConfig();
let cachedResult = null;
let cachedAt = 0;
let inFlightPromise = null;
let cachedYesterday = null;
let cachedYesterdayAt = 0;
let cachedYesterdayDate = "";
let cachedTimbangan = null;
let cachedTimbanganAt = 0;
let timbanganInFlight = null;
let latestTodayBaleRows = [];
let lastSeenLines = null;

const BALE_EVENTS_RETENTION_MS = 35 * 24 * 3600 * 1000; // 35 hari
let baleEventsSupabaseWarned = false;
const confirmedEventBase = { "1": null, "2": null, "3": null };
const pendingEventCand = { "1": null, "2": null, "3": null };
const resetEventStreak = { "1": 0, "2": 0, "3": 0 };

function normalizeBaleEvent(e) {
  const ts = Number(e && e.ts) || Date.now();
  const d = new Date(ts);
  const hh = d.getHours();
  return {
    ts,
    tanggal: (e && e.tanggal) || fmtLocalDate(ts),
    prodDate: (e && e.prodDate) || getProductionDateStr(d),
    shift: (e && e.shift) || (hh >= 8 && hh < 16 ? "Shift 1" : "Shift 2"),
    line: String((e && e.line) || "1"),
    delta: Number(e && e.delta) || 0,
    totalAfter: e && e.totalAfter != null ? Number(e.totalAfter) : null,
    source: (e && e.source) || "SCADA Auto",
  };
}

function loadBaleEvents() {
  try {
    if (fs.existsSync(BALE_EVENTS_PATH)) {
      const arr = JSON.parse(fs.readFileSync(BALE_EVENTS_PATH, "utf8"));
      if (Array.isArray(arr)) {
        const cutoff = Date.now() - BALE_EVENTS_RETENTION_MS;
        return arr
          .filter((e) => e && Number(e.ts) >= cutoff && Number(e.delta) > 0)
          .map(normalizeBaleEvent);
      }
    }
  } catch (err) {
    console.warn("[SCADA] Gagal membaca scada-bale-events.json:", err.message);
  }
  return [];
}

function saveBaleEvents(events) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(BALE_EVENTS_PATH, JSON.stringify(events), "utf8");
  } catch (err) {
    console.warn("[SCADA] Gagal menyimpan scada-bale-events.json:", err.message);
  }
}

let baleEvents = loadBaleEvents();

async function syncBaleEventsToSupabase(events) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key || !Array.isArray(events) || events.length === 0) return;
  try {
    const payload = events.map((e) => ({
      event_ts: new Date(e.ts).toISOString(),
      tanggal: e.tanggal,
      prod_tanggal: e.prodDate,
      line: e.line,
      shift: e.shift,
      delta_bale: e.delta,
      total_after: e.totalAfter,
      source: e.source || "SCADA Auto",
    }));
    await supabaseServerRest("bale_increment_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (!baleEventsSupabaseWarned) {
      baleEventsSupabaseWarned = true;
      console.warn("[SCADA] Skip sync bale_increment_events ke Supabase (tabel belum dibuat / error):", err.message);
    }
  }
}

function recordBaleIncrements(lines, now = Date.now()) {
  const cutoff = now - BALE_EVENTS_RETENTION_MS;
  const newlyAdded = [];

  const todayProdDate = getProductionDateStr(new Date(now));

  for (const [ln, raw] of [["1", lines.line1], ["2", lines.line2], ["3", lines.line3]]) {
    const cur = Number(raw);
    if (!Number.isFinite(cur) || cur < 0 || !Number.isInteger(cur)) continue;

    if (confirmedEventBase[ln] === null) {
      let lastTodayTotal = null;
      for (let i = baleEvents.length - 1; i >= 0; i--) {
        const ev = baleEvents[i];
        if (String(ev.line) === ln && ev.prodDate === todayProdDate && Number.isInteger(Number(ev.totalAfter)) && Number(ev.totalAfter) >= 0) {
          lastTodayTotal = Number(ev.totalAfter);
          break;
        }
      }
      if (lastTodayTotal !== null && cur > lastTodayTotal) {
        confirmedEventBase[ln] = lastTodayTotal;
        console.log(`[SCADA] Restore baseline Line ${ln} (${todayProdDate}): ${lastTodayTotal} (SCADA saat ini: ${cur}, menunggu konfirmasi catch-up)`);
      } else {
        confirmedEventBase[ln] = cur;
        continue;
      }
    }

    const base = confirmedEventBase[ln];
    if (cur > base) {
      resetEventStreak[ln] = 0;
      if (!pendingEventCand[ln]) {
        pendingEventCand[ln] = { val: cur, ts: now };
        continue;
      }
      const confirmedVal = Math.min(cur, pendingEventCand[ln].val);
      if (confirmedVal > base) {
        if (confirmedVal - base > 10 && Math.abs(cur - pendingEventCand[ln].val) > 2) {
          pendingEventCand[ln] = { val: cur, ts: now };
          continue;
        }
        const ev = normalizeBaleEvent({
          ts: now,
          line: ln,
          delta: confirmedVal - base,
          totalAfter: confirmedVal,
          source: "SCADA Auto",
        });
        baleEvents.push(ev);
        newlyAdded.push(ev);
        confirmedEventBase[ln] = confirmedVal;
      }
      pendingEventCand[ln] =
        cur > confirmedEventBase[ln] && cur - confirmedEventBase[ln] <= 10
          ? { val: cur, ts: now }
          : null;
    } else if (cur === base) {
      pendingEventCand[ln] = null;
      resetEventStreak[ln] = 0;
    } else {
      pendingEventCand[ln] = null;
      resetEventStreak[ln] += 1;
      if (resetEventStreak[ln] >= 2) {
        if (cur > 0 && cur <= 10) {
          const ev = normalizeBaleEvent({
            ts: now,
            line: ln,
            delta: cur,
            totalAfter: cur,
            source: "SCADA Auto",
          });
          baleEvents.push(ev);
          newlyAdded.push(ev);
        }
        confirmedEventBase[ln] = cur;
        resetEventStreak[ln] = 0;
      }
    }
  }

  if (newlyAdded.length > 0) {
    baleEvents = baleEvents.filter((e) => e.ts >= cutoff);
    saveBaleEvents(baleEvents);
    syncBaleEventsToSupabase(newlyAdded);
  }
  lastSeenLines = { ...lines };
  return newlyAdded;
}

function queryBaleEvents({ from = "", to = "", line = "all", limit = 20000 } = {}) {
  const lineStr = String(line || "all");
  const filtered = baleEvents
    .map(normalizeBaleEvent)
    .filter((e) => e.delta > 0)
    .filter((e) => (!from || e.tanggal >= from) && (!to || e.tanggal <= to))
    .filter((e) => lineStr === "all" || e.line === lineStr);
  filtered.sort((a, b) => a.ts - b.ts);
  if (filtered.length > limit) {
    return filtered.slice(filtered.length - limit);
  }
  return filtered;
}

function getScadaTonPerBale() {
  const out = cachedTimbangan && cachedTimbangan.outputs;
  const kg = out ? Number(out.rdfIndocementKg) || 0 : 0;
  const rit = out ? Number(out.rdfIndocementRit) || 0 : 0;
  if (kg > 0 && rit > 0) {
    return (kg / (rit * 24)) / 1000;
  }
  // Fallback saat masih produksi / belum ada rit RDF Indocement hari ini
  return 0.8;
}

function calcStatsForEvents(events) {
  const tonPerBale = getScadaTonPerBale();
  const oneHourAgo = Date.now() - 3600 * 1000;
  const recent = events.filter((e) => e.ts >= oneHourAgo);
  const lastHourBales = recent.reduce((s, e) => s + (Number(e.delta) || 0), 0);
  const lastHourTons = tonPerBale !== null ? Number((lastHourBales * tonPerBale).toFixed(1)) : null;

  let lastCycleSec = null;
  let instantTonsPerHour = null;
  if (events.length >= 2) {
    const last = events[events.length - 1];
    const prev = events[events.length - 2];
    const dtSec = Math.round((last.ts - prev.ts) / 1000);
    if (dtSec > 0 && dtSec <= 3600) {
      const perBaleSec = Math.round(dtSec / Math.max(1, Number(last.delta) || 1));
      lastCycleSec = perBaleSec;
      instantTonsPerHour = tonPerBale !== null ? Number(((3600 / perBaleSec) * tonPerBale).toFixed(1)) : null;
    }
  }
  return { lastHourBales, lastHourTons, lastCycleSec, instantTonsPerHour, kgPerBale: tonPerBale !== null ? Math.round(tonPerBale * 1000) : null };
}

function computeLiveCapacity() {
  const total = calcStatsForEvents(baleEvents);
  const byLine = {};
  for (const ln of ["1", "2", "3"]) {
    byLine[ln] = calcStatsForEvents(baleEvents.filter((e) => String(e.line) === ln));
  }
  return { ...total, byLine };
}

function getRecentBaleEventsByLine(limit = 5) {
  const todayCal = fmtLocalDate(Date.now());
  const byLine = { "1": [], "2": [], "3": [] };
  for (let i = baleEvents.length - 1; i >= 0; i--) {
    const ev = baleEvents[i];
    const ln = String(ev.line || "");
    if (!byLine[ln]) continue;
    if (fmtLocalDate(ev.ts) !== todayCal) continue;
    if (byLine[ln].length < limit) {
      byLine[ln].push({ ts: ev.ts, line: ln, delta: Number(ev.delta) || 0 });
    }
  }
  return byLine;
}

// ============================================================
// AUTO-SUGGEST START / STOP PRODUKSI (2-TAHAP: PRE-START + BALE-CONFIRMED)
// ============================================================
const PROD_THRESHOLDS = {
  WARMUP_TT1: 150,
  WARMUP_TT2: 100,
  COOL_TT2: 95,
  PRE_START_STREAK: 8, // ~2 menit Damper ON + suhu hangat berturut-turut (8 x 15 dtk)
  PRE_START_MAX_WINDOW_MS: 45 * 60 * 1000,
  PRE_START_EXPIRY_MS: 60 * 60 * 1000,
  DEFAULT_START_BACKDATE_MS: 15 * 60 * 1000,
  STOP_FAST_IDLE_MS: 45 * 60 * 1000, // 45 menit tanpa Bale saat Damper OFF / TT2 < 95°C
  STOP_HARD_IDLE_MS: 90 * 60 * 1000, // 90 menit tanpa Bale meski Damper masih ON
  OPEN_PROBLEM_MAX_HOLD_MS: 4 * 3600 * 1000,
};

function fmtLocalTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function fmtLocalDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function defaultLineProdState() {
  return {
    prodDate: "",
    phase: "standby",
    isRunning: false,
    hotStreak: 0,
    candidateStartTs: null,
    suggestedStart: null,
    suggestedStop: null,
    lastBaleTs: null,
    lastActiveTs: null,
    coolSinceTs: null,
    heldByProblem: false,
    lastTelemetry: null,
  };
}

function loadProdDetectState() {
  const init = { "1": defaultLineProdState(), "2": defaultLineProdState(), "3": defaultLineProdState() };
  try {
    if (fs.existsSync(PROD_STATE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PROD_STATE_PATH, "utf8"));
      for (const ln of ["1", "2", "3"]) {
        if (parsed && parsed[ln]) init[ln] = { ...defaultLineProdState(), ...parsed[ln] };
      }
    }
  } catch (err) {
    console.warn("[SCADA] Gagal membaca scada-prod-state.json:", err.message);
  }
  return init;
}

function saveProdDetectState(st) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROD_STATE_PATH, JSON.stringify(st, null, 2), "utf8");
  } catch (err) {
    console.warn("[SCADA] Gagal menyimpan scada-prod-state.json:", err.message);
  }
}

let prodDetectState = loadProdDetectState();

function loadProdLogs() {
  try {
    if (fs.existsSync(PROD_LOG_PATH)) {
      const arr = JSON.parse(fs.readFileSync(PROD_LOG_PATH, "utf8"));
      return Array.isArray(arr) ? arr : [];
    }
  } catch { }
  return [];
}

let prodLogs = loadProdLogs();

function appendProdLog(line, event, detail = "") {
  const entry = {
    ts: new Date().toISOString(),
    time: fmtLocalTime(Date.now()),
    tanggal: fmtLocalDate(Date.now()),
    line: String(line),
    event,
    detail,
  };
  prodLogs.unshift(entry);
  if (prodLogs.length > 100) prodLogs = prodLogs.slice(0, 100);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROD_LOG_PATH, JSON.stringify(prodLogs, null, 2), "utf8");
  } catch { }
}

function evaluateProdTransition(prevState, reading) {
  let st = { ...defaultLineProdState(), ...prevState };
  const ts = Number(reading.ts) || Date.now();
  const curProdDate = getProductionDateStr(new Date(ts));
  // Reset state otomatis saat berganti hari produksi (08:00 WIB)
  if (st.prodDate && st.prodDate !== curProdDate) {
    let rolloverStop = null;
    if (st.isRunning) {
      const stopTs = st.lastBaleTs || st.lastActiveTs || ts;
      rolloverStop = { tanggal: fmtLocalDate(stopTs), time: fmtLocalTime(stopTs) };
    }
    st = { ...defaultLineProdState(), prodDate: curProdDate, suggestedStop: rolloverStop };
  } else if (!st.prodDate) {
    st.prodDate = curProdDate;
  }

  const maxTt1 = Number(reading.maxTt1) || 0;
  const maxTt2 = Number(reading.maxTt2) || 0;
  const damperOn = Boolean(reading.damperOn ?? reading.fuelOn);
  const baleIncreased = Boolean(reading.baleIncreased);
  const hasOpenBlockingProblem = Boolean(reading.hasOpenBlockingProblem);

  st.lastTelemetry = {
    maxTt1,
    maxTt2,
    damperOn,
    updatedAt: new Date(ts).toISOString(),
  };

  if (!st.isRunning) {
    if (baleIncreased) {
      let startTs;
      if (st.candidateStartTs && ts - st.candidateStartTs <= PROD_THRESHOLDS.PRE_START_EXPIRY_MS) {
        startTs = Math.max(st.candidateStartTs, ts - PROD_THRESHOLDS.PRE_START_MAX_WINDOW_MS);
      } else {
        const dayStartMs = new Date(`${fmtLocalDate(ts)}T00:00:00`).getTime();
        startTs = Math.max(dayStartMs, ts - PROD_THRESHOLDS.DEFAULT_START_BACKDATE_MS);
      }
      st.phase = "running";
      st.isRunning = true;
      st.hotStreak = PROD_THRESHOLDS.PRE_START_STREAK;
      st.candidateStartTs = null;
      st.suggestedStart = { tanggal: fmtLocalDate(startTs), time: fmtLocalTime(startTs) };
      st.suggestedStop = null;
      st.lastBaleTs = ts;
      st.lastActiveTs = ts;
      st.coolSinceTs = null;
      st.heldByProblem = false;
    } else if (
      damperOn &&
      (maxTt1 >= PROD_THRESHOLDS.WARMUP_TT1 || maxTt2 >= PROD_THRESHOLDS.WARMUP_TT2)
    ) {
      st.hotStreak += 1;
      if (st.hotStreak >= PROD_THRESHOLDS.PRE_START_STREAK) {
        st.phase = "pre_start";
        if (!st.candidateStartTs) {
          st.candidateStartTs = ts - (PROD_THRESHOLDS.PRE_START_STREAK - 1) * 15000;
        } else if (ts - st.candidateStartTs > PROD_THRESHOLDS.PRE_START_EXPIRY_MS) {
          st.candidateStartTs = ts - PROD_THRESHOLDS.PRE_START_MAX_WINDOW_MS;
        }
      }
    } else {
      st.hotStreak = 0;
      if (st.candidateStartTs && ts - st.candidateStartTs > PROD_THRESHOLDS.PRE_START_EXPIRY_MS) {
        st.candidateStartTs = null;
        st.phase = "standby";
      } else if (!st.candidateStartTs) {
        st.phase = "standby";
      }
    }
  } else {
    st.phase = "running";
    if (baleIncreased) {
      st.lastBaleTs = ts;
      st.lastActiveTs = ts;
      st.coolSinceTs = null;
      st.heldByProblem = false;
    } else {
      const refLastBaleTs = st.lastBaleTs || st.lastActiveTs || ts;
      if (!st.coolSinceTs) st.coolSinceTs = refLastBaleTs;
      const idleMs = ts - refLastBaleTs;
      const isDryerOffOrCool = !damperOn || maxTt2 < PROD_THRESHOLDS.COOL_TT2;
      const thresholdMs = isDryerOffOrCool
        ? PROD_THRESHOLDS.STOP_FAST_IDLE_MS
        : PROD_THRESHOLDS.STOP_HARD_IDLE_MS;

      if (idleMs >= thresholdMs) {
        if (hasOpenBlockingProblem && idleMs < PROD_THRESHOLDS.OPEN_PROBLEM_MAX_HOLD_MS) {
          st.heldByProblem = true;
        } else {
          st.isRunning = false;
          st.phase = "standby";
          st.hotStreak = 0;
          st.candidateStartTs = null;
          st.coolSinceTs = null;
          st.heldByProblem = false;
          st.suggestedStop = { tanggal: fmtLocalDate(refLastBaleTs), time: fmtLocalTime(refLastBaleTs) };
        }
      } else {
        st.heldByProblem = false;
      }
    }
  }
  return st;
}

function runProdDetectSelfTest() {
  const baseTs = new Date("2026-12-20T08:00:00").getTime();
  const min = 60 * 1000;
  const results = [];

  // 1. Plant mati tapi Damper ON (TT1: 137°C, TT2: 73°C, Bale: 0) -> HARUS tetap stand-by
  let s1 = defaultLineProdState();
  for (let i = 0; i < 12; i++) {
    s1 = evaluateProdTransition(s1, { ts: baseTs + i * 5 * min, maxTt1: 137, maxTt2: 73, damperOn: true, baleIncreased: false });
  }
  results.push({
    name: "1. Plant Mati dgn Damper ON (TT1:137, TT2:73, Bale:0)",
    pass: s1.isRunning === false && s1.phase === "standby",
    detail: `phase=${s1.phase}, isRunning=${s1.isRunning}`,
  });

  // 2. Pre-Start Warm-up (Damper ON + TT2>=100) -> pre_start, lalu +1 Bale -> running (backdated)
  let s2 = defaultLineProdState();
  for (let i = 0; i < 8; i++) {
    s2 = evaluateProdTransition(s2, { ts: baseTs + i * 15000, maxTt1: 155, maxTt2: 108, damperOn: true, baleIncreased: false });
  }
  const preOk = s2.phase === "pre_start" && s2.isRunning === false;
  s2 = evaluateProdTransition(s2, { ts: baseTs + 20 * min, maxTt1: 160, maxTt2: 115, damperOn: true, baleIncreased: true });
  results.push({
    name: "2. Pre-Start Warm-up -> Confirmed Start saat +1 Bale",
    pass: preOk && s2.isRunning === true && Boolean(s2.suggestedStart),
    detail: `preOk=${preOk}, isRunning=${s2.isRunning}, start=${s2.suggestedStart?.time || "-"}`,
  });

  // 3. Ditahan oleh Log Problem OPEN (60 mnt tanpa Bale tapi ada problem hambat produksi OPEN)
  let s3 = evaluateProdTransition(s2, { ts: baseTs + 80 * min, maxTt1: 130, maxTt2: 85, damperOn: false, baleIncreased: false, hasOpenBlockingProblem: true });
  results.push({
    name: "3. Tahan Stop saat ada Log Problem OPEN (60 mnt idle)",
    pass: s3.isRunning === true && s3.heldByProblem === true,
    detail: `isRunning=${s3.isRunning}, heldByProblem=${s3.heldByProblem}`,
  });

  // 4. Fast Auto-Stop (46 mnt tanpa Bale saat Damper OFF / TT2 < 95°C)
  const lastBaleTs = baseTs + 20 * min;
  let s4 = evaluateProdTransition(s2, { ts: lastBaleTs + 46 * min, maxTt1: 120, maxTt2: 80, damperOn: false, baleIncreased: false, hasOpenBlockingProblem: false });
  results.push({
    name: "4. Fast Auto-Stop (46 mnt tanpa Bale, Damper OFF)",
    pass: s4.isRunning === false && s4.suggestedStop?.time === fmtLocalTime(lastBaleTs),
    detail: `isRunning=${s4.isRunning}, stop=${s4.suggestedStop?.time || "-"}`,
  });

  // 5. Hard Auto-Stop (91 mnt tanpa Bale meski Damper ON & TT2 >= 95°C)
  let s5 = evaluateProdTransition(s2, { ts: lastBaleTs + 91 * min, maxTt1: 155, maxTt2: 110, damperOn: true, baleIncreased: false, hasOpenBlockingProblem: false });
  results.push({
    name: "5. Hard Auto-Stop (91 mnt tanpa Bale walau Damper ON)",
    pass: s5.isRunning === false && s5.suggestedStop?.time === fmtLocalTime(lastBaleTs),
    detail: `isRunning=${s5.isRunning}, stop=${s5.suggestedStop?.time || "-"}`,
  });

  const passed = results.filter((r) => r.pass).length;
  return { passed, total: results.length, results };
}

// Persistent Playwright browser state
let sharedBrowser = null;
let sharedContext = null;
let sharedPage = null;

async function closeSharedBrowser() {
  const b = sharedBrowser;
  sharedBrowser = null;
  sharedContext = null;
  sharedPage = null;
  if (b) {
    await b.close().catch(() => {});
  }
}

async function ensureScadaPage() {
  if (sharedBrowser && sharedBrowser.isConnected() && sharedPage && !sharedPage.isClosed()) {
    return sharedPage;
  }
  await closeSharedBrowser();
  sharedBrowser = await chromium.launch({ headless: true });
  sharedContext = await sharedBrowser.newContext();
  sharedPage = await sharedContext.newPage();
  return sharedPage;
}

function getProductionDateStr(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < 7) d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getCurrentShift() {
  const hh = new Date().getHours();
  return hh >= 8 && hh < 16 ? "Shift 1" : "Shift 2";
}

async function supabaseServerRest(endpointPath, options = {}) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key) {
    throw new Error("Supabase URL/Key tidak tersedia.");
  }
  const res = await fetch(`${SUPABASE_CFG.url}/rest/v1/${endpointPath}`, {
    ...options,
    headers: {
      apikey: SUPABASE_CFG.key,
      Authorization: `Bearer ${SUPABASE_CFG.key}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error((data && (data.message || data.error)) || `Supabase HTTP ${res.status}`);
  }
  return data;
}

function calcDurationMinutesServer(sDate, sTime, eDate, eTime) {
  if (!sDate || !sTime || !eDate || !eTime) return null;
  const start = new Date(`${sDate}T${sTime.length === 5 ? sTime + ":00" : sTime}`);
  const end = new Date(`${eDate}T${eTime.length === 5 ? eTime + ":00" : eTime}`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.round((end - start) / 60000);
  return diff < 0 ? 0 : diff;
}

let cachedOpenProblemLines = new Set();
let cachedOpenProblemAt = 0;

async function getOpenBlockingLines() {
  const now = Date.now();
  if (now - cachedOpenProblemAt < 60 * 1000) return cachedOpenProblemLines;
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key) return cachedOpenProblemLines;
  try {
    const cutoffDate = fmtLocalDate(now - 2 * 24 * 3600 * 1000);
    const rows = (await supabaseServerRest(
      `problem_logs?menghambat_produksi=eq.true&jam_problem_selesai=eq.&tanggal_problem_masuk=gte.${cutoffDate}&select=line`
    )) || [];
    cachedOpenProblemLines = new Set(rows.map((r) => String(r.line || "")).filter(Boolean));
    cachedOpenProblemAt = now;
  } catch (err) {
    console.warn("[SCADA] Gagal cek open problem:", err.message);
  }
  return cachedOpenProblemLines;
}

async function autoSyncProdSessionToSupabase(ln, prevSt, nextSt) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key) return;
  try {
    const justStopped = prevSt.isRunning && !nextSt.isRunning && nextSt.suggestedStop;
    const justStarted = !prevSt.isRunning && nextSt.isRunning && nextSt.suggestedStart;

    // Tutup sesi terbuka jika baru saja terdeteksi Stop (atau masih ada sesi terbuka dari hari sebelumnya saat status sudah Stand-by)
    if (justStopped || (!nextSt.isRunning && nextSt.suggestedStop)) {
      const openRows = (await supabaseServerRest(`production_sessions?line=eq.${ln}&waktu_selesai=eq.&order=id.desc&limit=1`)) || [];
      if (openRows.length > 0) {
        const open = openRows[0];
        const dur = calcDurationMinutesServer(open.tanggal, open.waktu_mulai, nextSt.suggestedStop.tanggal, nextSt.suggestedStop.time);
        await supabaseServerRest(`production_sessions?id=eq.${open.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            waktu_selesai: nextSt.suggestedStop.time,
            durasi_menit: dur,
          }),
        });
        console.log(`[SCADA] Auto-Stop sesi produksi Line ${ln} (#${open.id}) -> ${nextSt.suggestedStop.tanggal} ${nextSt.suggestedStop.time}`);
        appendProdLog(ln, "AUTO-STOP DB", `Sesi #${open.id} ditutup (${nextSt.suggestedStop.tanggal} ${nextSt.suggestedStop.time})`);
      }
    }

    if (justStarted) {
      // Pastikan tidak ada sesi terbuka sebelumnya; jika ada dari hari sebelumnya, tutup dulu
      const openRows = (await supabaseServerRest(`production_sessions?line=eq.${ln}&waktu_selesai=eq.&order=id.desc&limit=1`)) || [];
      if (openRows.length > 0) {
        const open = openRows[0];
        if (open.tanggal !== nextSt.suggestedStart.tanggal) {
          const fallbackStop = prevSt.suggestedStop || { tanggal: open.tanggal, time: "23:59:00" };
          const dur = calcDurationMinutesServer(open.tanggal, open.waktu_mulai, fallbackStop.tanggal, fallbackStop.time);
          await supabaseServerRest(`production_sessions?id=eq.${open.id}`, {
            method: "PATCH",
            body: JSON.stringify({ waktu_selesai: fallbackStop.time, durasi_menit: dur }),
          });
          console.log(`[SCADA] Auto-Close sesi lama Line ${ln} (#${open.id}) sebelum Start baru`);
          appendProdLog(ln, "AUTO-CLOSE SESI LAMA", `Sesi #${open.id} (${open.tanggal}) ditutup -> ${fallbackStop.time}`);
        } else {
          return; // Sudah ada sesi berjalan hari ini
        }
      }
      const dupRows = (await supabaseServerRest(`production_sessions?tanggal=eq.${nextSt.suggestedStart.tanggal}&line=eq.${ln}&waktu_mulai=eq.${encodeURIComponent(nextSt.suggestedStart.time)}&select=id&limit=1`)) || [];
      if (dupRows.length === 0) {
        await supabaseServerRest("production_sessions", {
          method: "POST",
          body: JSON.stringify({
            tanggal: nextSt.suggestedStart.tanggal,
            line: ln,
            shift: "",
            waktu_mulai: nextSt.suggestedStart.time,
            waktu_selesai: "",
            durasi_menit: null,
            catatan: "Auto-sync SCADA",
            created_by: "SCADA Auto",
          }),
        });
        console.log(`[SCADA] Auto-Start sesi produksi Line ${ln} -> ${nextSt.suggestedStart.time}`);
        appendProdLog(ln, "AUTO-START DB", `Sesi baru dibuat (${nextSt.suggestedStart.tanggal} ${nextSt.suggestedStart.time})`);
      }
    }
  } catch (err) {
    console.warn(`[SCADA] Gagal auto-sync sesi produksi Line ${ln}:`, err.message);
    appendProdLog(ln, "ERROR SYNC", err.message);
  }
}

const pendingBaleConfirm = { "1": null, "2": null, "3": null };

async function syncScadaBaleToSupabase(scadaData, confirmedEvents = []) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key || !scadaData || !scadaData.lines) {
    return false;
  }
  const { line1, line2, line3 } = scadaData.lines;
  const isGlitch = Number(line1) > 0 && Number(line1) === Number(line2) && Number(line2) === Number(line3);
  if (isGlitch) return false;

  const todayStr = getProductionDateStr();

  try {
    const todayRows = (await supabaseServerRest(`bale_daily_counters?tanggal=eq.${todayStr}&select=*`)) || [];

    // Delta-based sync: hanya tambahkan selisih (delta) dari event terkonfirmasi.
    // Tidak pernah menyalin angka absolut scadaVal agar angka kemarin yang belum
    // direset web SCADA (misal saat libur / maintenance) tidak mencemari hari baru.
    for (const ev of (Array.isArray(confirmedEvents) ? confirmedEvents : [])) {
      const ln = String(ev.line || "1");
      if (!autoBaleConfig[ln]) continue;
      const delta = Number(ev.delta) || 0;
      if (!Number.isInteger(delta) || delta <= 0) continue;

      const evDate = ev.prodDate || todayStr;
      const evShift = ev.shift || getCurrentShift();

      const existingRows = evDate === todayStr
        ? todayRows
        : (await supabaseServerRest(`bale_daily_counters?tanggal=eq.${evDate}&select=*`)) || [];
      const existing = existingRows.find(
        (r) => String(r.line || "1") === ln && String(r.shift || "Shift 1") === evShift
      );
      const curVal = existing ? Number(existing.total_bale) || 0 : 0;
      const nextVal = curVal + delta;

      const savedRows = await supabaseServerRest("bale_daily_counters?on_conflict=tanggal,line,shift", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({
          tanggal: evDate,
          line: ln,
          shift: evShift,
          total_bale: nextVal,
          updated_at: new Date().toISOString(),
          updated_by: "SCADA Auto",
        }),
      });
      const saved = savedRows && savedRows[0] ? savedRows[0] : {
        tanggal: evDate,
        line: ln,
        shift: evShift,
        total_bale: nextVal,
        updated_at: new Date().toISOString(),
        updated_by: "SCADA Auto",
      };
      if (evDate === todayStr) {
        const idx = todayRows.findIndex(
          (r) => String(r.line || "1") === ln && String(r.shift || "Shift 1") === evShift
        );
        if (idx !== -1) todayRows[idx] = saved;
        else todayRows.push(saved);
      }
      console.log(`[SCADA] Delta-synced Bale Line ${ln} (${evDate} ${evShift}): ${curVal} + ${delta} -> ${nextVal}`);
    }

    latestTodayBaleRows = todayRows;
    return true;
  } catch (err) {
    console.warn("[SCADA] Gagal auto-sync Bale ke Supabase:", err.message);
    return false;
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

let dailyPeaksSupabaseWarned = false;
function loadDailyPeaks() {
  try {
    if (fs.existsSync(DAILY_PEAKS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DAILY_PEAKS_PATH, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    }
  } catch { }
  return {};
}
let dailyPeaks = loadDailyPeaks();

function saveDailyPeaks(peaks) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DAILY_PEAKS_PATH, JSON.stringify(peaks, null, 2), "utf8");
  } catch { }
}

async function updateDailyPeakTelemetry(prodDate, telsByLine) {
  if (!prodDate || !telsByLine) return;
  if (!dailyPeaks[prodDate]) dailyPeaks[prodDate] = {};
  const changedRows = [];
  for (const ln of ["1", "2", "3"]) {
    const tel = telsByLine[ln] || {};
    const prev = dailyPeaks[prodDate][ln] || {
      maxTt1: 0, maxTt2: 0, maxTt3: 0,
      f1: { maxTt1: 0, maxTt2: 0, maxTt3: 0 },
      f2: { maxTt1: 0, maxTt2: 0, maxTt3: 0 },
      updatedAt: null,
    };
    const prevF1 = prev.f1 || { maxTt1: 0, maxTt2: 0, maxTt3: 0 };
    const prevF2 = prev.f2 || { maxTt1: 0, maxTt2: 0, maxTt3: 0 };
    const curF1 = tel.f1 || { tt1: 0, tt2: 0, tt3: 0 };
    const curF2 = tel.f2 || { tt1: 0, tt2: 0, tt3: 0 };

    const nextTt1 = Math.max(Number(prev.maxTt1) || 0, Number(tel.maxTt1) || 0);
    const nextTt2 = Math.max(Number(prev.maxTt2) || 0, Number(tel.maxTt2) || 0);
    const nextTt3 = Math.max(Number(prev.maxTt3) || 0, Number(tel.maxTt3) || 0);
    const nextF1 = {
      maxTt1: Math.max(Number(prevF1.maxTt1) || 0, Number(curF1.tt1) || 0),
      maxTt2: Math.max(Number(prevF1.maxTt2) || 0, Number(curF1.tt2) || 0),
      maxTt3: Math.max(Number(prevF1.maxTt3) || 0, Number(curF1.tt3) || 0),
    };
    const nextF2 = {
      maxTt1: Math.max(Number(prevF2.maxTt1) || 0, Number(curF2.tt1) || 0),
      maxTt2: Math.max(Number(prevF2.maxTt2) || 0, Number(curF2.tt2) || 0),
      maxTt3: Math.max(Number(prevF2.maxTt3) || 0, Number(curF2.tt3) || 0),
    };
    const changed =
      nextTt1 > (Number(prev.maxTt1) || 0) || nextTt2 > (Number(prev.maxTt2) || 0) || nextTt3 > (Number(prev.maxTt3) || 0) ||
      nextF1.maxTt1 > (Number(prevF1.maxTt1) || 0) || nextF1.maxTt2 > (Number(prevF1.maxTt2) || 0) || nextF1.maxTt3 > (Number(prevF1.maxTt3) || 0) ||
      nextF2.maxTt1 > (Number(prevF2.maxTt1) || 0) || nextF2.maxTt2 > (Number(prevF2.maxTt2) || 0) || nextF2.maxTt3 > (Number(prevF2.maxTt3) || 0);
    if (changed) {
      const nowIso = new Date().toISOString();
      dailyPeaks[prodDate][ln] = { maxTt1: nextTt1, maxTt2: nextTt2, maxTt3: nextTt3, f1: nextF1, f2: nextF2, updatedAt: nowIso };
      changedRows.push({
        tanggal: prodDate,
        line: ln,
        max_tt1: nextTt1,
        max_tt2: nextTt2,
        max_tt3: nextTt3,
        updated_at: nowIso,
      });
    }
  }
  if (changedRows.length > 0) {
    // Retensi 45 hari terakhir
    const keys = Object.keys(dailyPeaks).sort();
    if (keys.length > 45) {
      for (const oldKey of keys.slice(0, keys.length - 45)) delete dailyPeaks[oldKey];
    }
    saveDailyPeaks(dailyPeaks);
    if (SUPABASE_CFG.url && SUPABASE_CFG.key) {
      try {
        await supabaseServerRest("scada_daily_telemetry?on_conflict=tanggal,line", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify(changedRows),
        });
      } catch (err) {
        if (!dailyPeaksSupabaseWarned) {
          dailyPeaksSupabaseWarned = true;
          console.warn("[SCADA] Skip sync scada_daily_telemetry ke Supabase (tabel belum dibuat / error):", err.message);
        }
      }
    }
  }
}

function loadDailyReportsLocal() {
  try {
    if (fs.existsSync(DAILY_REPORTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DAILY_REPORTS_PATH, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    }
  } catch { }
  return {};
}
function saveDailyReportsLocal(map) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DAILY_REPORTS_PATH, JSON.stringify(map, null, 2), "utf8");
  } catch { }
}

let cachedLabSheets = null;
let cachedLabSheetsAt = 0;

async function getLabSheetsData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedLabSheets && now - cachedLabSheetsAt < LAB_TTL_MS) {
    return cachedLabSheets;
  }
  const base = `https://docs.google.com/spreadsheets/d/${LAB_GSHEET_ID}/gviz/tq?tqx=out:csv`;
  try {
    const [rawRes, kompRes] = await Promise.all([
      fetch(`${base}&sheet=${encodeURIComponent("Raw Data RDF")}`),
      fetch(`${base}&sheet=${encodeURIComponent("Komposisi RDF")}`),
    ]);
    if (!rawRes.ok || !kompRes.ok) {
      throw new Error(`Google Sheet HTTP ${rawRes.status}/${kompRes.status}`);
    }
    const [rawCsv, komposisiCsv] = await Promise.all([rawRes.text(), kompRes.text()]);
    const payload = { rawCsv, komposisiCsv, updatedAt: new Date().toISOString() };
    cachedLabSheets = payload;
    cachedLabSheetsAt = now;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(LAB_CACHE_PATH, JSON.stringify(payload), "utf8");
    } catch { }
    return payload;
  } catch (err) {
    if (cachedLabSheets) return cachedLabSheets;
    if (fs.existsSync(LAB_CACHE_PATH)) {
      return JSON.parse(fs.readFileSync(LAB_CACHE_PATH, "utf8"));
    }
    throw err;
  }
}

async function scrapeOutputBall() {
  const email = process.env.RDF_EMAIL;
  const password = process.env.RDF_PASSWORD;
  if (!email || !password) {
    throw new Error("Environment variable RDF_EMAIL dan RDF_PASSWORD belum diisi di .env.");
  }

  try {
    const page = await ensureScadaPage();

    await page.goto(SCADA_URL, { waitUntil: "domcontentloaded", timeout: 45000 });

    // Cek apakah sesi belum login / expired sehingga form password muncul
    await page.waitForTimeout(1000);
    const hasPasswordInput = await page.locator('input[type="password"]').first().isVisible().catch(() => false);

    if (hasPasswordInput) {
      const emailInput = page.locator('input[type="email"], input[name*="email" i], input[name*="user" i], input[type="text"]').first();
      const passInput = page.locator('input[type="password"]').first();
      await emailInput.fill(email);
      await passInput.fill(password);

      const submitBtn = page.locator('button[type="submit"], input[type="submit"], button:has-text("Login"), button:has-text("Sign In"), button:has-text("Masuk")').first();
      await Promise.all([
        page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {}),
        submitBtn.click(),
      ]);
      if (!page.url().includes("/scada")) {
        await page.goto(SCADA_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
      }
    }

    // Tunggu hingga halaman Monitoring SCADA & teks "OUTPUT BALL" muncul
    await page.waitForFunction(
      () => {
        const t = (document.body?.innerText || "").toUpperCase();
        return t.includes("MONITORING SCADA") && t.includes("OUTPUT BALL");
      },
      null,
      { timeout: 45000 }
    );

    // Beri jeda agar angka live dari SignalR/Blazor Server selesai ter-render
    await page.waitForTimeout(1200);

    const readCurrentTabTelemetry = async () => {
      return page.evaluate(() => {
        const allEls = Array.from(document.querySelectorAll("*"));
        const labelEl = allEls.find(
          (el) => el.children.length === 0 && /^OUTPUT\s+BALL$/i.test((el.textContent || "").trim())
        );
        let outputBall = null;
        if (labelEl) {
          const card = labelEl.parentElement;
          const cardText = card ? card.innerText : "";
          const m = cardText.match(/OUTPUT\s+BALL[\s\S]*?(\d+(?:[.,]\d+)?)/i);
          outputBall = m ? Number(m[1].replace(/,/g, "")) : null;
        }
        const bodyText = document.body?.innerText || "";
        const tt1Matches = [...bodyText.matchAll(/\bTT1\s+(\d+(?:[.,]\d+)?)\s*°C/gi)].map((m) => Number(m[1].replace(/,/g, "")));
        const tt2Matches = [...bodyText.matchAll(/\bTT2\s+(\d+(?:[.,]\d+)?)\s*°C/gi)].map((m) => Number(m[1].replace(/,/g, "")));
        const tt3Matches = [...bodyText.matchAll(/\bTT3\s+(\d+(?:[.,]\d+)?)\s*°C/gi)].map((m) => Number(m[1].replace(/,/g, "")));
        const maxTt1 = tt1Matches.length > 0 ? Math.max(...tt1Matches) : 0;
        const maxTt2 = tt2Matches.length > 0 ? Math.max(...tt2Matches) : 0;
        const maxTt3 = tt3Matches.length > 0 ? Math.max(...tt3Matches) : 0;
        const f1 = { tt1: tt1Matches[0] || 0, tt2: tt2Matches[0] || 0, tt3: tt3Matches[0] || 0 };
        const f2 = { tt1: tt1Matches[1] || 0, tt2: tt2Matches[1] || 0, tt3: tt3Matches[1] || 0 };
        const damperOn = /RD[12]\s+Damper\s+ON/i.test(bodyText);
        return { outputBall, maxTt1, maxTt2, maxTt3, f1, f2, damperOn };
      });
    };

    const readStableTabTelemetry = async (tabLocator, prevOutputBall = null) => {
      if (tabLocator && (await tabLocator.isVisible().catch(() => false))) {
        await tabLocator.click();
        await page.waitForTimeout(1200);
      }
      // Jika sebelumnya ada nilai dari tab lain, beri waktu SignalR/Blazor mengganti angka
      let tel = await readCurrentTabTelemetry();
      if (prevOutputBall !== null && tel.outputBall === prevOutputBall) {
        for (let i = 0; i < 4; i++) {
          await page.waitForTimeout(500);
          tel = await readCurrentTabTelemetry();
          if (tel.outputBall !== prevOutputBall) break;
        }
      }
      // Pastikan 2 pembacaan berurutan stabil (tidak sedang berubah)
      await page.waitForTimeout(400);
      const telConfirm = await readCurrentTabTelemetry();
      return telConfirm.outputBall !== null ? telConfirm : tel;
    };

    const tab1 = page.locator('button:has-text("Line 1"), [role="tab"]:has-text("Line 1")').first();
    const tel1 = await readStableTabTelemetry(tab1, null);
    const line1 = tel1.outputBall;

    const tab2 = page.locator('button:has-text("Line 2"), [role="tab"]:has-text("Line 2")').first();
    const tel2 = (await tab2.isVisible().catch(() => false))
      ? await readStableTabTelemetry(tab2, line1)
      : { outputBall: null, maxTt1: 0, maxTt2: 0, maxTt3: 0, damperOn: false };
    const line2 = tel2.outputBall;

    const tab3 = page.locator('button:has-text("Line 3"), [role="tab"]:has-text("Line 3")').first();
    const tel3 = (await tab3.isVisible().catch(() => false))
      ? await readStableTabTelemetry(tab3, line2 ?? line1)
      : { outputBall: null, maxTt1: 0, maxTt2: 0, maxTt3: 0, damperOn: false };
    const line3 = tel3.outputBall;

    const validNums = [line1, line2, line3].filter((v) => v !== null && !Number.isNaN(v));
    const outputBall = validNums.length > 0 ? validNums.reduce((a, b) => a + b, 0) : null;

    console.log("[SCADA] Monitoring SCADA parsed:", { outputBall, line1, line2, line3 });

    if (line1 !== null && line1 > 0 && line1 === line2 && line2 === line3) {
      console.warn("[SCADA] Glitch terdeteksi (semua line bernilai sama:", line1, ") — memakai data sebelumnya.");
      if (cachedResult) return cachedResult;
      throw new Error(`Glitch SCADA: semua line bernilai sama (${line1})`);
    }

    if (outputBall === null || Number.isNaN(outputBall)) {
      throw new Error("Angka OUTPUT BALL tidak ditemukan di halaman Monitoring SCADA.");
    }

    const freshData = {
      outputBall,
      lines: { line1, line2, line3 },
      updatedAt: new Date().toISOString(),
    };

    const nowTs = Date.now();
    const confirmedEvents = recordBaleIncrements(freshData.lines, nowTs);
    const confirmedLineSet = new Set(confirmedEvents.map((e) => String(e.line)));
    const openBlockingLines = await getOpenBlockingLines();
    const tels = { "1": tel1, "2": tel2, "3": tel3 };
    await updateDailyPeakTelemetry(getProductionDateStr(new Date(nowTs)), tels);
    for (const ln of ["1", "2", "3"]) {
      const baleIncreased = confirmedLineSet.has(ln);
      const prevSt = prodDetectState[ln];
      const nextSt = evaluateProdTransition(prevSt, {
        ts: nowTs,
        maxTt1: tels[ln].maxTt1,
        maxTt2: tels[ln].maxTt2,
        damperOn: tels[ln].damperOn,
        baleIncreased,
        hasOpenBlockingProblem: openBlockingLines.has(ln),
      });
      if (prevSt.phase !== "pre_start" && nextSt.phase === "pre_start" && !nextSt.isRunning) {
        appendProdLog(ln, "PRE-START", `Warm-up terdeteksi, menunggu Bale pertama (TT1:${tels[ln].maxTt1}°C TT2:${tels[ln].maxTt2}°C)`);
      } else if (!prevSt.isRunning && nextSt.isRunning) {
        appendProdLog(ln, "START TERKONFIRMASI", `Bale keluar! Start di-backdate ke ${nextSt.suggestedStart?.time || "-"}`);
      } else if (!prevSt.heldByProblem && nextSt.heldByProblem) {
        appendProdLog(ln, "STOP DITAHAN (PROBLEM OPEN)", `Idle tanpa Bale ditahan karena ada Log Problem OPEN`);
      } else if (prevSt.isRunning && !nextSt.isRunning) {
        appendProdLog(ln, "STOP TERDETEKSI", `Tidak ada Bale baru -> Stop tercatat di bale terakhir (${nextSt.suggestedStop?.time || "-"})`);
      }
      prodDetectState[ln] = nextSt;
      await autoSyncProdSessionToSupabase(ln, prevSt, nextSt);
    }
    saveProdDetectState(prodDetectState);

    // Baca pembanding "Kemarin" dari web SCADA setiap 15 menit (atau saat ganti tanggal)
    const todayCal = fmtLocalDate(Date.now());
    const needYesterday = !cachedYesterday || cachedYesterdayDate !== todayCal || Date.now() - cachedYesterdayAt > 15 * 60 * 1000;
    if (needYesterday) {
      try {
        const kemarinBtn = page.locator('button:has-text("Kemarin")').first();
        if (await kemarinBtn.isVisible().catch(() => false)) {
          await kemarinBtn.click();
          await page.waitForTimeout(1200);
          const y3 = (await readCurrentTabTelemetry()).outputBall;
          let y1 = null, y2 = null;
          if (await tab1.isVisible().catch(() => false)) { await tab1.click(); await page.waitForTimeout(600); y1 = (await readCurrentTabTelemetry()).outputBall; }
          if (await tab2.isVisible().catch(() => false)) { await tab2.click(); await page.waitForTimeout(600); y2 = (await readCurrentTabTelemetry()).outputBall; }
          const liveBtn = page.locator('button:has-text("Live")').first();
          if (await liveBtn.isVisible().catch(() => false)) { await liveBtn.click(); await page.waitForTimeout(600); }
          cachedYesterday = {
            line1: y1 ?? 0,
            line2: y2 ?? 0,
            line3: y3 ?? 0,
            total: (y1 || 0) + (y2 || 0) + (y3 || 0),
          };
          cachedYesterdayAt = Date.now();
          cachedYesterdayDate = todayCal;
        }
      } catch (yErr) {
        console.warn("[SCADA] Gagal membaca data Kemarin:", yErr.message);
      }
    }

    const serverSynced = await syncScadaBaleToSupabase(freshData, confirmedEvents);
    return {
      ...freshData,
      serverSynced,
      autoBale: autoBaleConfig,
      todayBaleRows: latestTodayBaleRows,
      liveCapacity: computeLiveCapacity(),
      prodDetect: prodDetectState,
      prodLogs: prodLogs.slice(0, 30),
      dailyPeaks: dailyPeaks[getProductionDateStr()] || {},
      yesterdayWeb: cachedYesterday,
      recentBaleEvents: getRecentBaleEventsByLine(5),
    };
  } catch (err) {
    // Reset browser session jika terjadi crash/timeout agar percobaan berikutnya bersih
    await closeSharedBrowser();
    throw err;
  }
}

async function getScadaData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedResult && now - cachedAt < CACHE_TTL_MS) {
    return {
      ...cachedResult,
      autoBale: autoBaleConfig,
      todayBaleRows: latestTodayBaleRows,
      liveCapacity: computeLiveCapacity(),
      prodDetect: prodDetectState,
      recentBaleEvents: getRecentBaleEventsByLine(5),
    };
  }
  if (!inFlightPromise) {
    inFlightPromise = scrapeOutputBall()
      .then((data) => {
        cachedResult = data;
        cachedAt = Date.now();
        return data;
      })
      .finally(() => {
        inFlightPromise = null;
      });
  }
  return inFlightPromise;
}

// ============================================================
// TIMBANGAN SCRAPER & SYNC (GET /api/timbangan)
// ============================================================
async function scrapeTimbangan() {
  const email = process.env.RDF_EMAIL;
  const password = process.env.RDF_PASSWORD;
  if (!email || !password) {
    throw new Error("Environment variable RDF_EMAIL dan RDF_PASSWORD belum diisi di .env.");
  }

  const page = await ensureScadaPage();
  await page.goto(TIMBANGAN_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(1000);
  const hasPasswordInput = await page.locator('input[type="password"]').first().isVisible().catch(() => false);
  if (hasPasswordInput) {
    await page.locator('input[type="email"], input[name*="email" i], input[name*="user" i], input[type="text"]').first().fill(email);
    await page.locator('input[type="password"]').first().fill(password);
    await Promise.all([
      page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {}),
      page.locator('button[type="submit"], input[type="submit"], button:has-text("Login"), button:has-text("Masuk")').first().click(),
    ]);
    if (!page.url().includes("/timbangan")) {
      await page.goto(TIMBANGAN_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
    }
  }

  await page.waitForFunction(
    () => (document.body?.innerText || "").includes("Dashboard Timbangan"),
    null,
    { timeout: 30000 }
  );
  await page.waitForTimeout(1500);

  const parsed = await page.evaluate(() => {
    const text = document.body?.innerText || "";
    const numId = (s) => {
      if (!s) return 0;
      return Number(String(s).replace(/\./g, "").replace(/,/g, ".")) || 0;
    };
    const matchLine = (ln) => {
      const m = text.match(new RegExp(`Sampah\\s+Line\\s+${ln}\\s*\\n\\s*([\\d.]+)\\s*kg\\s*\\n\\s*(\\d+)\\s*ritase`, "i"));
      return m ? { kg: numId(m[1]), rit: Number(m[2]) || 0 } : { kg: 0, rit: 0 };
    };
    const mTon = text.match(/Tonase Hari Ini\s*\n\s*([\d.]+)\s*kg/i);
    const mRit = text.match(/Total Ritase Hari Ini\s*\n\s*(\d+)\s*Rit/i);
    const mDwell = text.match(/Rata-rata Dwelling Time\s*\n\s*([\d.,]+)\s*Min/i);
    const produkStart = text.indexOf("PRODUK");
    const produkBlock = produkStart !== -1 ? text.slice(produkStart, produkStart + 900) : "";
    const matchProdukRow = (secName, rowLabel) => {
      const secMatch = produkBlock.match(
        new RegExp(`(?:^|\\n)${secName}\\s*\\nProduk\\tKg\\tRit\\s*\\n([\\s\\S]*?)(?=\\n(?:Residu|RDF|Lainnya)\\s*\\nProduk\\tKg\\tRit|\\n(?:Distribusi|Penerimaan|Riwayat)\\b|$)`, "i")
      );
      if (!secMatch) return { kg: 0, rit: 0 };
      const m = secMatch[1].match(new RegExp(`(?:^|\\n)\\s*${rowLabel}\\s*\\t\\s*([\\d.]+)\\s*\\t\\s*(\\d+)`, "i"));
      return m ? { kg: numId(m[1]), rit: Number(m[2]) || 0 } : { kg: 0, rit: 0 };
    };
    const matchProdukTotal = (secName) => matchProdukRow(secName, "Total");
    const residuRes = matchProdukTotal("Residu");
    const rdfRes = matchProdukTotal("RDF");
    // Rasio 1 rit = 24 bale hanya berlaku untuk RDF Indocement
    const rdfIndoRes = matchProdukRow("RDF", "RDF\\s+Indocement");
    const lainnyaRes = matchProdukTotal("Lainnya");

    return {
      totalKg: mTon ? numId(mTon[1]) : 0,
      totalRit: mRit ? Number(mRit[1]) || 0 : 0,
      dwellingMin: mDwell ? numId(mDwell[1]) : null,
      lines: {
        "1": matchLine(1),
        "2": matchLine(2),
        "3": matchLine(3),
      },
      outputs: {
        residuKg: residuRes.kg,
        residuRit: residuRes.rit,
        rdfKg: rdfRes.kg,
        rdfRit: rdfIndoRes.rit,
        rdfIndocementKg: rdfIndoRes.kg,
        rdfIndocementRit: rdfIndoRes.rit,
        b3Kg: lainnyaRes.kg,
        b3Rit: lainnyaRes.rit,
      },
      updatedAt: new Date().toISOString(),
    };
  });

  // Best-effort sync ke tabel timbangan_daily_summary jika sudah dibuat di Supabase
  if (SUPABASE_CFG.url && SUPABASE_CFG.key) {
    const todayCal = fmtLocalDate(Date.now());
    const rowsToSave = [
      ...["1", "2", "3"].map((ln) => ({
        tanggal: todayCal,
        line: ln,
        input_kg: parsed.lines[ln].kg,
        input_rit: parsed.lines[ln].rit,
        residu_out_kg: 0,
        rdf_out_kg: 0,
        rdf_out_rit: 0,
        b3_out_kg: 0,
        dwelling_min: parsed.dwellingMin,
        updated_at: parsed.updatedAt,
        updated_by: "Timbangan Sync",
      })),
      {
        tanggal: todayCal,
        line: "ALL",
        input_kg: parsed.totalKg,
        input_rit: parsed.totalRit,
        residu_out_kg: parsed.outputs.residuKg,
        rdf_out_kg: parsed.outputs.rdfKg,
        rdf_out_rit: parsed.outputs.rdfRit,
        b3_out_kg: parsed.outputs.b3Kg,
        dwelling_min: parsed.dwellingMin,
        updated_at: parsed.updatedAt,
        updated_by: "Timbangan Sync",
      },
    ];
    try {
      await supabaseServerRest("timbangan_daily_summary?on_conflict=tanggal,line", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(rowsToSave),
      });
    } catch (err) {
      if (String(err.message || "").includes("rdf_out_rit")) {
        console.warn("[TIMBANGAN] Kolom rdf_out_rit belum ada — jalankan sql/17_add_rdf_out_rit.sql. Fallback tanpa rdf_out_rit.");
        const fallbackRows = rowsToSave.map(({ rdf_out_rit, ...rest }) => rest);
        await supabaseServerRest("timbangan_daily_summary?on_conflict=tanggal,line", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify(fallbackRows),
        }).catch(() => {});
      } else {
        console.warn("[TIMBANGAN] Skip sync Supabase (tabel belum dibuat / error):", err.message);
      }
    }
  }

  return parsed;
}

async function getTimbanganData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedTimbangan && now - cachedTimbanganAt < TIMBANGAN_TTL_MS) {
    return cachedTimbangan;
  }
  if (!timbanganInFlight) {
    // Tunggu jika scrapeOutputBall sedang memakai shared browser page agar tidak bentrok tab
    const run = async () => {
      if (inFlightPromise) await inFlightPromise.catch(() => {});
      return scrapeTimbangan();
    };
    timbanganInFlight = run()
      .then((data) => {
        cachedTimbangan = data;
        cachedTimbanganAt = Date.now();
        return data;
      })
      .finally(() => {
        timbanganInFlight = null;
      });
  }
  return timbanganInFlight;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, ngrok-skip-browser-warning",
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error("Payload terlalu besar"));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(new Error("JSON tidak valid"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, ngrok-skip-browser-warning",
    });
    res.end();
    return;
  }

  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);

  if (reqUrl.pathname === "/api/scada" && req.method === "GET") {
    try {
      const force = reqUrl.searchParams.get("refresh") === "1";
      const data = await getScadaData(force);
      sendJson(res, 200, { ok: true, data });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (reqUrl.pathname === "/api/timbangan" && req.method === "GET") {
    try {
      const force = reqUrl.searchParams.get("refresh") === "1";
      const data = await getTimbanganData(force);
      sendJson(res, 200, { ok: true, data });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (reqUrl.pathname === "/api/scada/test-prod-detect" && (req.method === "GET" || req.method === "POST")) {
    if (req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        if (body && ("maxTt1" in body || "maxTt2" in body)) {
          const baseTs = Date.now();
          const mins = Math.max(0, Number(body.minutesElapsed) || 0);
          let st = defaultLineProdState();
          if (body.initialRunning) {
            st.phase = "running";
            st.isRunning = true;
            st.hotStreak = PROD_THRESHOLDS.PRE_START_STREAK;
            st.suggestedStart = { tanggal: fmtLocalDate(baseTs - 3600 * 1000), time: fmtLocalTime(baseTs - 3600 * 1000) };
            st.lastBaleTs = baseTs;
            st.lastActiveTs = baseTs;
          }
          const r = {
            ts: baseTs,
            maxTt1: Number(body.maxTt1) || 0,
            maxTt2: Number(body.maxTt2) || 0,
            damperOn: Boolean(body.damperOn ?? body.fuelOn),
            baleIncreased: Boolean(body.baleIncreased),
            hasOpenBlockingProblem: Boolean(body.hasOpenBlockingProblem),
          };
          if (!body.initialRunning && r.damperOn && !r.baleIncreased) {
            for (let i = 0; i < PROD_THRESHOLDS.PRE_START_STREAK; i++) {
              st = evaluateProdTransition(st, { ...r, ts: baseTs + i * 15000 });
            }
          } else {
            st = evaluateProdTransition(st, r);
          }
          if (mins > 0) {
            st = evaluateProdTransition(st, { ...r, ts: baseTs + mins * 60 * 1000 });
          }
          sendJson(res, 200, { ok: true, mode: "simulate", state: st });
          return;
        }
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return;
      }
    }
    const report = runProdDetectSelfTest();
    sendJson(res, 200, { ok: true, mode: "selftest", ...report });
    return;
  }

  if (reqUrl.pathname === "/api/scada/bale-events" && req.method === "GET") {
    const from = reqUrl.searchParams.get("from") || "";
    const to = reqUrl.searchParams.get("to") || "";
    const line = reqUrl.searchParams.get("line") || "all";
    const limit = Math.min(50000, Math.max(1, Number(reqUrl.searchParams.get("limit")) || 20000));
    sendJson(res, 200, { ok: true, events: queryBaleEvents({ from, to, line, limit }) });
    return;
  }

  if (reqUrl.pathname === "/api/scada/daily-peaks" && req.method === "GET") {
    const date = reqUrl.searchParams.get("date") || "";
    sendJson(res, 200, { ok: true, date, peaks: date ? (dailyPeaks[date] || {}) : dailyPeaks });
    return;
  }

  if (reqUrl.pathname === "/api/lab-sheets" && req.method === "GET") {
    try {
      const force = reqUrl.searchParams.get("refresh") === "1";
      const data = await getLabSheetsData(force);
      sendJson(res, 200, { ok: true, data });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (reqUrl.pathname === "/api/daily-reports") {
    const all = loadDailyReportsLocal();
    if (req.method === "GET") {
      const date = reqUrl.searchParams.get("date") || "";
      if (date) {
        sendJson(res, 200, { ok: true, report: all[date] || null });
      } else {
        const list = Object.values(all).sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
        sendJson(res, 200, { ok: true, reports: list });
      }
      return;
    }
    if (req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        if (!body || !body.tanggal) {
          sendJson(res, 400, { ok: false, error: "Field tanggal wajib diisi" });
          return;
        }
        all[body.tanggal] = { ...body, updated_at: new Date().toISOString() };
        saveDailyReportsLocal(all);
        sendJson(res, 200, { ok: true, report: all[body.tanggal] });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
  }

  if (reqUrl.pathname === "/api/scada/auto-bale") {
    if (req.method === "GET") {
      sendJson(res, 200, { ok: true, autoBale: autoBaleConfig });
      return;
    }
    if (req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        if (body && body.line && ["1", "2", "3"].includes(String(body.line))) {
          autoBaleConfig[String(body.line)] = Boolean(body.enabled);
        } else if (body && typeof body === "object") {
          for (const ln of ["1", "2", "3"]) {
            if (ln in body) autoBaleConfig[ln] = Boolean(body[ln]);
          }
        }
        saveAutoBaleConfig(autoBaleConfig);
        sendJson(res, 200, { ok: true, autoBale: autoBaleConfig });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
  }

  // Serve static files from public/
  const relPath = decodeURIComponent(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname);
  const filePath = path.join(PUBLIC_DIR, relPath);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

// Background auto-poll setiap 1 menit agar Bale tetap tersimpan 24/7 walau tidak ada browser yang buka
function startBackgroundScadaLoop() {
  if (!process.env.RDF_EMAIL || !process.env.RDF_PASSWORD) {
    console.warn("[SCADA] RDF_EMAIL / RDF_PASSWORD belum diisi di .env — background auto-poll menunggu konfigurasi.");
    return;
  }
  const tick = async () => {
    try {
      await getScadaData(false);
    } catch (err) {
      console.warn("[SCADA] Background poll error:", err.message);
    }
  };
  setTimeout(tick, 3000);
  setInterval(tick, CACHE_TTL_MS);

  const tickTimbangan = async () => {
    try {
      await getTimbanganData(false);
    } catch (err) {
      console.warn("[TIMBANGAN] Background poll error:", err.message);
    }
  };
  setTimeout(tickTimbangan, 12000);
  setInterval(tickTimbangan, TIMBANGAN_TTL_MS);
}

process.on("SIGINT", async () => {
  await closeSharedBrowser();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await closeSharedBrowser();
  process.exit(0);
});

server.listen(PORT, () => {
  console.log(`SCADA & Plant Problem Logger server running at http://localhost:${PORT}`);
  startBackgroundScadaLoop();
});
