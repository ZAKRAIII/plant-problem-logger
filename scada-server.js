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
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

const PORT = Number(process.env.PORT || 3001);
const SCADA_URL = "https://dashboard.rdfjakarta.id/scada";
const CACHE_TTL_MS = 15 * 1000; // 15 detik (near real-time)
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const AUTO_BALE_CFG_PATH = path.join(DATA_DIR, "scada-auto-bale.json");
const BALE_EVENTS_PATH = path.join(DATA_DIR, "scada-bale-events.json");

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
      if (Number.isFinite(cur) && Number.isFinite(prev) && cur > prev && cur - prev <= 50) {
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

function getLocalDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentShift() {
  const hh = new Date().getHours();
  return hh >= 8 && hh < 16 ? "Shift 1" : hh >= 16 ? "Shift 2" : "Shift 3";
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

async function syncScadaBaleToSupabase(scadaData) {
  if (!SUPABASE_CFG.url || !SUPABASE_CFG.key || !scadaData || !scadaData.lines) {
    return false;
  }
  const { line1, line2, line3 } = scadaData.lines;
  const isGlitch = Number(line1) > 0 && Number(line1) === Number(line2) && Number(line2) === Number(line3);
  if (isGlitch) return false;

  const todayStr = getLocalDateStr();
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

      if (curVal > 0 && shiftBaleVal - curVal > 50) {
        console.warn(`[SCADA] Spike ditolak untuk Line ${ln} (${curShift}): ${curVal} -> ${shiftBaleVal} (naik > 50)`);
        continue;
      }

      if (shiftBaleVal > curVal) {
        const savedRows = await supabaseServerRest("bale_daily_counters?on_conflict=tanggal,line,shift", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify({
            tanggal: todayStr,
            line: ln,
            shift: curShift,
            total_bale: shiftBaleVal,
            updated_at: new Date().toISOString(),
            updated_by: "SCADA Auto",
          }),
        });
        const saved = savedRows && savedRows[0] ? savedRows[0] : {
          tanggal: todayStr,
          line: ln,
          shift: curShift,
          total_bale: shiftBaleVal,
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

    const readCurrentTabOutputBall = async () => {
      return page.evaluate(() => {
        const allEls = Array.from(document.querySelectorAll("*"));
        const labelEl = allEls.find(
          (el) => el.children.length === 0 && /^OUTPUT\s+BALL$/i.test((el.textContent || "").trim())
        );
        if (!labelEl) return null;
        const card = labelEl.parentElement;
        const cardText = card ? card.innerText : "";
        const m = cardText.match(/OUTPUT\s+BALL[\s\S]*?(\d+(?:[.,]\d+)?)/i);
        return m ? Number(m[1].replace(/,/g, "")) : null;
      });
    };

    const tab1 = page.locator('button:has-text("Line 1"), [role="tab"]:has-text("Line 1")').first();
    if (await tab1.isVisible().catch(() => false)) {
      await tab1.click();
      await page.waitForTimeout(600);
    }
    const line1 = await readCurrentTabOutputBall();

    let line2 = null;
    const tab2 = page.locator('button:has-text("Line 2"), [role="tab"]:has-text("Line 2")').first();
    if (await tab2.isVisible().catch(() => false)) {
      await tab2.click();
      await page.waitForTimeout(700);
      line2 = await readCurrentTabOutputBall();
    }

    let line3 = null;
    const tab3 = page.locator('button:has-text("Line 3"), [role="tab"]:has-text("Line 3")').first();
    if (await tab3.isVisible().catch(() => false)) {
      await tab3.click();
      await page.waitForTimeout(700);
      line3 = await readCurrentTabOutputBall();
    }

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

    recordBaleIncrements(freshData.lines);
    const serverSynced = await syncScadaBaleToSupabase(freshData);
    return {
      ...freshData,
      serverSynced,
      autoBale: autoBaleConfig,
      todayBaleRows: latestTodayBaleRows,
      liveCapacity: computeLiveCapacity(),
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
