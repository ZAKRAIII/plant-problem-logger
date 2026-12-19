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

function loadBaleEvents() {
  try {
    if (fs.existsSync(BALE_EVENTS_PATH)) {
      const arr = JSON.parse(fs.readFileSync(BALE_EVENTS_PATH, "utf8"));
      if (Array.isArray(arr)) {
        const cutoff = Date.now() - 24 * 3600 * 1000;
        return arr.filter((e) => e && e.ts >= cutoff);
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

function recordBaleIncrements(lines) {
  const now = Date.now();
  const cutoff = now - 24 * 3600 * 1000;
  if (lastSeenLines) {
    let added = false;
    for (const [ln, raw] of [["1", lines.line1], ["2", lines.line2], ["3", lines.line3]]) {
      const cur = Number(raw);
      const prev = Number(lastSeenLines[`line${ln}`]);
      if (Number.isFinite(cur) && Number.isFinite(prev) && cur > prev && cur - prev <= 10) {
        baleEvents.push({ ts: now, line: ln, delta: cur - prev });
        added = true;
      }
    }
    if (added) {
      baleEvents = baleEvents.filter((e) => e.ts >= cutoff);
      saveBaleEvents(baleEvents);
    }
  }
  lastSeenLines = { ...lines };
}

function calcStatsForEvents(events) {
  const oneHourAgo = Date.now() - 3600 * 1000;
  const recent = events.filter((e) => e.ts >= oneHourAgo);
  const lastHourBales = recent.reduce((s, e) => s + (Number(e.delta) || 0), 0);
  const lastHourTons = Number((lastHourBales * 0.8).toFixed(1));

  let lastCycleSec = null;
  let instantTonsPerHour = null;
  if (events.length >= 2) {
    const last = events[events.length - 1];
    const prev = events[events.length - 2];
    const dtSec = Math.round((last.ts - prev.ts) / 1000);
    if (dtSec > 0 && dtSec <= 3600) {
      const perBaleSec = Math.round(dtSec / Math.max(1, Number(last.delta) || 1));
      lastCycleSec = perBaleSec;
      instantTonsPerHour = Number(((3600 / perBaleSec) * 0.8).toFixed(1));
    }
  }
  return { lastHourBales, lastHourTons, lastCycleSec, instantTonsPerHour };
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
// AUTO-SUGGEST START / STOP PRODUKSI DARI SUHU & FUEL SCADA
// ============================================================
const PROD_THRESHOLDS = {
  FUEL_START_STREAK: 8, // ~2 menit Fuel ON berturut-turut (8 x 15 dtk)
  STOP_COOLDOWN_MS: 45 * 60 * 1000, // 45 menit Fuel OFF & tanpa bale baru dianggap Stop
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
    isRunning: false,
    hotStreak: 0,
    suggestedStart: null,
    suggestedStop: null,
    lastActiveTs: null,
    coolSinceTs: null,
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
  // Reset state otomatis saat berganti hari produksi (08:00 WIB) agar tidak nyangkut dari hari kemarin
  if (st.prodDate && st.prodDate !== curProdDate) {
    st = { ...defaultLineProdState(), prodDate: curProdDate };
  } else if (!st.prodDate) {
    st.prodDate = curProdDate;
  }

  const maxTt1 = Number(reading.maxTt1) || 0;
  const maxTt2 = Number(reading.maxTt2) || 0;
  const damperOn = Boolean(reading.damperOn ?? reading.fuelOn);
  const baleIncreased = Boolean(reading.baleIncreased);

  st.lastTelemetry = {
    maxTt1,
    maxTt2,
    damperOn,
    updatedAt: new Date(ts).toISOString(),
  };

  if (baleIncreased || damperOn) {
    st.lastActiveTs = ts;
    st.coolSinceTs = null;
  }

  if (!st.isRunning) {
    if (baleIncreased) {
      st.isRunning = true;
      st.hotStreak = PROD_THRESHOLDS.FUEL_START_STREAK;
      st.suggestedStart = { tanggal: fmtLocalDate(ts), time: fmtLocalTime(ts) };
      st.suggestedStop = null;
      st.lastActiveTs = ts;
    } else if (damperOn) {
      st.hotStreak += 1;
      if (st.hotStreak >= PROD_THRESHOLDS.FUEL_START_STREAK) {
        st.isRunning = true;
        st.suggestedStart = { tanggal: fmtLocalDate(ts), time: fmtLocalTime(ts) };
        st.suggestedStop = null;
        st.lastActiveTs = ts;
      }
    } else {
      st.hotStreak = 0;
    }
  } else {
    if (!damperOn && !baleIncreased) {
      if (!st.coolSinceTs) st.coolSinceTs = ts;
      if (ts - st.coolSinceTs >= PROD_THRESHOLDS.STOP_COOLDOWN_MS) {
        const stopTs = st.lastActiveTs || st.coolSinceTs;
        st.isRunning = false;
        st.hotStreak = 0;
        st.suggestedStop = { tanggal: fmtLocalDate(stopTs), time: fmtLocalTime(stopTs) };
        st.coolSinceTs = null;
      }
    } else {
      st.coolSinceTs = null;
    }
  }
  return st;
}

function runProdDetectSelfTest() {
  const baseTs = new Date("2026-12-17T08:00:00").getTime();
  const min = 60 * 1000;
  const results = [];

  // Skenario 1: Start Pagi (Output Ball bertambah atau Fuel ON)
  let s = defaultLineProdState();
  s = evaluateProdTransition(s, { ts: baseTs, maxTt1: 90, maxTt2: 65, fuelOn: false, baleIncreased: false });
  s = evaluateProdTransition(s, { ts: baseTs + 1 * min, maxTt1: 140, maxTt2: 95, fuelOn: true, baleIncreased: true });
  results.push({
    name: "1. Deteksi Start Pagi (Bale +1 / Fuel ON)",
    pass: s.isRunning === true && Boolean(s.suggestedStart),
    detail: `isRunning=${s.isRunning}, suggestedStart=${s.suggestedStart?.time || "-"}`,
  });

  // Skenario 2: Jeda Istirahat / Downtime 25 menit (Fuel OFF, tanpa Bale < 45 mnt) -> TIDAK boleh Stop
  s = evaluateProdTransition(s, { ts: baseTs + 240 * min, maxTt1: 135, maxTt2: 85, fuelOn: false, baleIncreased: false });
  s = evaluateProdTransition(s, { ts: baseTs + 265 * min, maxTt1: 130, maxTt2: 82, fuelOn: false, baleIncreased: false });
  s = evaluateProdTransition(s, { ts: baseTs + 270 * min, maxTt1: 145, maxTt2: 118, fuelOn: true, baleIncreased: true });
  results.push({
    name: "2. Anti-False-Stop saat Istirahat / Downtime (< 45 mnt)",
    pass: s.isRunning === true && s.suggestedStop === null,
    detail: `isRunning=${s.isRunning}, suggestedStop=${s.suggestedStop || "null"}`,
  });

  // Skenario 3: Selesai Produksi Malam (Fuel OFF & tanpa Bale >= 45 menit, walau TT1 masih 133°C) -> Stop tercatat mundur
  const lastActive = baseTs + 270 * min;
  s = evaluateProdTransition(s, { ts: baseTs + 900 * min, maxTt1: 135, maxTt2: 85, fuelOn: false, baleIncreased: false });
  s = evaluateProdTransition(s, { ts: baseTs + 946 * min, maxTt1: 133, maxTt2: 83, fuelOn: false, baleIncreased: false });
  results.push({
    name: "3. Deteksi Stop Malam setelah 45 mnt Idle (walau TT1 masih 133°C)",
    pass: s.isRunning === false && Boolean(s.suggestedStop) && s.suggestedStop.time === fmtLocalTime(lastActive),
    detail: `isRunning=${s.isRunning}, suggestedStop=${s.suggestedStop?.time || "-"}`,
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
  if (d.getHours() < 8) d.setDate(d.getDate() - 1);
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
      const todayRows = (await supabaseServerRest(`production_sessions?tanggal=eq.${nextSt.suggestedStart.tanggal}&line=eq.${ln}&select=id&limit=1`)) || [];
      if (todayRows.length === 0) {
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

async function syncScadaBaleToSupabase(scadaData) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key || !scadaData || !scadaData.lines) {
    return false;
  }
  const { line1, line2, line3 } = scadaData.lines;
  const isGlitch = Number(line1) > 0 && Number(line1) === Number(line2) && Number(line2) === Number(line3);
  if (isGlitch) return false;

  const todayStr = getProductionDateStr();
  const curShift = getCurrentShift();

  try {
    const todayRows = (await supabaseServerRest(`bale_daily_counters?tanggal=eq.${todayStr}&select=*`)) || [];
    const linePairs = [["1", line1], ["2", line2], ["3", line3]];

    for (const [ln, rawVal] of linePairs) {
      if (!autoBaleConfig[ln]) continue;
      const scadaVal = Number(rawVal);
      if (!Number.isFinite(scadaVal) || scadaVal <= 0) continue;

      const existing = todayRows.find(
        (r) => String(r.line || "1") === ln && String(r.shift || "Shift 1") === curShift
      );
      const curVal = existing ? Number(existing.total_bale) || 0 : 0;
      const prevShiftsTotal = todayRows
        .filter((r) => String(r.line || "1") === ln && String(r.shift || "Shift 1") !== curShift)
        .reduce((sum, r) => sum + (Number(r.total_bale) || 0), 0);

      const shiftBaleVal = Math.max(0, scadaVal - prevShiftsTotal);

      if (shiftBaleVal - curVal > 10) {
        console.warn(`[SCADA] Spike ditolak untuk Line ${ln} (${curShift}): ${curVal} -> ${shiftBaleVal} (naik > 10)`);
        pendingBaleConfirm[ln] = null;
        continue;
      }

      if (shiftBaleVal <= curVal) {
        pendingBaleConfirm[ln] = null;
        continue;
      }

      // Wajib 2x polling berturut-turut melihat kenaikan sebelum simpan ke DB
      const cand = pendingBaleConfirm[ln];
      if (!cand || cand.date !== todayStr || cand.shift !== curShift) {
        pendingBaleConfirm[ln] = { val: shiftBaleVal, date: todayStr, shift: curShift };
        console.log(`[SCADA] Menunggu konfirmasi 2x untuk Line ${ln} (${curShift}): ${curVal} -> ${shiftBaleVal}`);
        continue;
      }
      const confirmedVal = Math.min(shiftBaleVal, cand.val);
      pendingBaleConfirm[ln] = null;

      if (confirmedVal > curVal) {
        const savedRows = await supabaseServerRest("bale_daily_counters?on_conflict=tanggal,line,shift", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify({
            tanggal: todayStr,
            line: ln,
            shift: curShift,
            total_bale: confirmedVal,
            updated_at: new Date().toISOString(),
            updated_by: "SCADA Auto",
          }),
        });
        const saved = savedRows && savedRows[0] ? savedRows[0] : {
          tanggal: todayStr,
          line: ln,
          shift: curShift,
          total_bale: confirmedVal,
          updated_at: new Date().toISOString(),
          updated_by: "SCADA Auto",
        };
        const idx = todayRows.findIndex(
          (r) => String(r.line || "1") === ln && String(r.shift || "Shift 1") === curShift
        );
        if (idx !== -1) todayRows[idx] = saved;
        else todayRows.push(saved);
        console.log(`[SCADA] Synced Bale Line ${ln} (${curShift}): ${curVal} -> ${shiftBaleVal} (SCADA total: ${scadaVal})`);
      }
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
};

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
        const maxTt1 = tt1Matches.length > 0 ? Math.max(...tt1Matches) : 0;
        const maxTt2 = tt2Matches.length > 0 ? Math.max(...tt2Matches) : 0;
        const damperOn = /RD[12]\s+Damper\s+ON/i.test(bodyText);
        return { outputBall, maxTt1, maxTt2, damperOn };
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
      : { outputBall: null, maxTt1: 0, maxTt2: 0, damperOn: false };
    const line2 = tel2.outputBall;

    const tab3 = page.locator('button:has-text("Line 3"), [role="tab"]:has-text("Line 3")').first();
    const tel3 = (await tab3.isVisible().catch(() => false))
      ? await readStableTabTelemetry(tab3, line2 ?? line1)
      : { outputBall: null, maxTt1: 0, maxTt2: 0, damperOn: false };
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

    const prevLinesSnapshot = lastSeenLines ? { ...lastSeenLines } : null;
    recordBaleIncrements(freshData.lines);
    const nowTs = Date.now();
    const tels = { "1": tel1, "2": tel2, "3": tel3 };
    for (const ln of ["1", "2", "3"]) {
      const curBale = Number(freshData.lines[`line${ln}`]);
      const prevBale = prevLinesSnapshot ? Number(prevLinesSnapshot[`line${ln}`]) : NaN;
      const baleIncreased = Number.isFinite(curBale) && Number.isFinite(prevBale) && curBale > prevBale && curBale - prevBale <= 50;
      const prevSt = prodDetectState[ln];
      const nextSt = evaluateProdTransition(prevSt, {
        ts: nowTs,
        maxTt1: tels[ln].maxTt1,
        maxTt2: tels[ln].maxTt2,
        damperOn: tels[ln].damperOn,
        baleIncreased,
      });
      if (!prevSt.isRunning && nextSt.isRunning) {
        appendProdLog(ln, "START TERDETEKSI", `Bale:${baleIncreased ? "+1" : "0"} Damper:${tels[ln].damperOn ? "ON" : "OFF"} (TT1:${tels[ln].maxTt1}°C)`);
      } else if (prevSt.isRunning && !nextSt.isRunning) {
        appendProdLog(ln, "STOP TERDETEKSI", `Idle 45 mnt tanpa Damper & Bale (stop: ${nextSt.suggestedStop?.time || "-"})`);
      } else if (!prevSt.coolSinceTs && nextSt.coolSinceTs) {
        appendProdLog(ln, "IDLE MULAI", `Damper:OFF & tanpa Bale (TT1:${tels[ln].maxTt1}°C)`);
      } else if (prevSt.coolSinceTs && !nextSt.coolSinceTs && nextSt.isRunning) {
        appendProdLog(ln, "IDLE BATAL", `Aktif kembali (Bale:${baleIncreased ? "+1" : "0"} Damper:${tels[ln].damperOn ? "ON" : "OFF"})`);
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

    const serverSynced = await syncScadaBaleToSupabase(freshData);
    return {
      ...freshData,
      serverSynced,
      autoBale: autoBaleConfig,
      todayBaleRows: latestTodayBaleRows,
      liveCapacity: computeLiveCapacity(),
      prodDetect: prodDetectState,
      prodLogs: prodLogs.slice(0, 30),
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
    const matchProdukTotal = (secName) => {
      const secMatch = produkBlock.match(
        new RegExp(`(?:^|\\n)${secName}\\s*\\nProduk\\tKg\\tRit\\s*\\n([\\s\\S]*?)(?=\\n(?:Residu|RDF|Lainnya)\\s*\\nProduk\\tKg\\tRit|\\n(?:Distribusi|Penerimaan|Riwayat)\\b|$)`, "i")
      );
      if (!secMatch) return 0;
      const m = secMatch[1].match(/Total\s*\t\s*([\d.]+)\s*\t\s*(\d+)/i);
      return m ? numId(m[1]) : 0;
    };
    const residuKg = matchProdukTotal("Residu");
    const rdfKg = matchProdukTotal("RDF");
    const lainnyaKg = matchProdukTotal("Lainnya");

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
        residuKg,
        rdfKg,
        b3Kg: lainnyaKg,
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
      console.warn("[TIMBANGAN] Skip sync Supabase (tabel belum dibuat / error):", err.message);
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
            st.isRunning = true;
            st.hotStreak = PROD_THRESHOLDS.START_STREAK;
            st.suggestedStart = { tanggal: fmtLocalDate(baseTs - 3600 * 1000), time: fmtLocalTime(baseTs - 3600 * 1000) };
            st.lastActiveTs = baseTs;
          }
          const r = {
            ts: baseTs,
            maxTt1: Number(body.maxTt1) || 0,
            maxTt2: Number(body.maxTt2) || 0,
            fuelOn: Boolean(body.fuelOn),
            baleIncreased: Boolean(body.baleIncreased),
          };
          st = evaluateProdTransition(st, r);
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
