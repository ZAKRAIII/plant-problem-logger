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
const CACHE_TTL_MS = 60 * 1000; // 1 menit
const PUBLIC_DIR = path.join(__dirname, "public");

let cachedResult = null;
let cachedAt = 0;
let inFlightPromise = null;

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
    throw new Error("Environment variable RDF_EMAIL dan RDF_PASSWORD belum diisi.");
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(SCADA_URL, { waitUntil: "domcontentloaded", timeout: 45000 });

    // Tunggu sebentar apakah form login muncul atau langsung masuk ke dashboard Blazor
    await page.waitForTimeout(1500);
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
      // Pastikan pindah ke halaman /scada setelah login (karena default redirect ke Executive Summary)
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
    await page.waitForTimeout(1500);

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

    const line1 = await readCurrentTabOutputBall();

    let line2 = null;
    const tab2 = page.locator('button:has-text("Line 2"), [role="tab"]:has-text("Line 2")').first();
    if (await tab2.isVisible().catch(() => false)) {
      await tab2.click();
      await page.waitForTimeout(800);
      line2 = await readCurrentTabOutputBall();
    }

    let line3 = null;
    const tab3 = page.locator('button:has-text("Line 3"), [role="tab"]:has-text("Line 3")').first();
    if (await tab3.isVisible().catch(() => false)) {
      await tab3.click();
      await page.waitForTimeout(800);
      line3 = await readCurrentTabOutputBall();
    }

    const validNums = [line1, line2, line3].filter((v) => v !== null && !Number.isNaN(v));
    const outputBall = validNums.length > 0 ? validNums.reduce((a, b) => a + b, 0) : null;

    console.log("[SCADA] Monitoring SCADA parsed:", { outputBall, line1, line2, line3 });

    if (line1 !== null && line1 > 0 && line1 === line2 && line2 === line3) {
      console.warn("[SCADA] Glitch terdeteksi (semua line bernilai sama:", line1, ") — memakai data sebelumnya.");
      if (scadaCache.data) return scadaCache.data;
      throw new Error(`Glitch SCADA: semua line bernilai sama (${line1})`);
    }

    if (outputBall === null || Number.isNaN(outputBall)) {
      throw new Error("Angka OUTPUT BALL tidak ditemukan di halaman Monitoring SCADA.");
    }

    return {
      outputBall,
      lines: { line1, line2, line3 },
      updatedAt: new Date().toISOString(),
    };
  } finally {
    await browser.close();
  }
}

async function getScadaData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedResult && now - cachedAt < CACHE_TTL_MS) {
    return cachedResult;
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
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, ngrok-skip-browser-warning",
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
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

  // Serve static files from public/
  let relPath = decodeURIComponent(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname);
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

server.listen(PORT, () => {
  console.log(`SCADA & Plant Problem Logger server running at http://localhost:${PORT}`);
});
