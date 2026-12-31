const $ = (id) => document.getElementById(id);

const state = {
  equipments: [],
  logs: [],
  categories: [],
  statuses: [],
  shifts: [],
  users: [],
  currentUser: null, // { id, username, full_name, role }
  baleToday: { tanggal: "", total_bale: 0, updated_at: "", updated_by: "" },
  baleHistory: [],
  baleTimelineEvents: [],
  baleTimelineUnit: 60,
  baleTimelineScope: "trim",
  baleGanttShowDowntime: true,
  baleGanttPinnedKey: null,
  guestPermissions: null,
  prodSessions: [],
  timbanganHistory: [],
  bunkerCalibrations: [],
  damagedBales: [],
  labQuality: [],
  baleComposition: [],
  logsPage: 1,
  dashReportPage: 1,
  formReportMedia: [],
  formResolveMedia: [],
  editReportMedia: [],
  editResolveMedia: [],
};

// ============================================================
// STANDAR DESKRIPSI KENDALA PER KATEGORI (F10)
// ============================================================
const PROBLEM_DESCRIPTIONS_BY_CAT = {
  elektrikal: [
    "Motor trip / overload",
    "Kabel putus / terkelupas",
    "MCB / Kontaktor rusak",
    "Inverter / VFD fault",
    "Panel kontrol error",
    "Power loss / mati listrik",
  ],
  mekanikal: [
    "Belt konveyor slip / putus / miring",
    "Bearing aus / macet / overheat",
    "Gearbox / reducer bocor / rusak",
    "Rantai / sprocket putus / lepas",
    "Pisau shredder tumpul / patah",
    "Baut / bracket kendor / patah",
    "Seal / hidrolik bocor (Baler/Press)",
    "Material nyangkut / jamming",
    "UNP / Bracing patah (perlu pengelasan)",
  ],
  material: [
    "Material terlalu basah / kadar air tinggi",
    "Material terlalu besar / oversize",
    "Kontaminan keras (besi/batu/kawat)",
    "Stok umpan / feeding kosong",
    "Hopper / chute tersumbat (clogging)",
    "Penumpukan / tumpahan material",
  ],
  instrument: [
    "Sensor / proximity tidak terbaca",
    "Limit switch rusak / bergeser",
    "Load cell / timbangan error",
    "Thermocouple / sensor suhu error",
    "Pressure switch / transmitter error",
    "Komunikasi PLC / HMI terputus",
  ],
  preparation: [
    "Pemanasan / warm-up mesin",
    "Pembersihan rutin / cleaning",
    "Pengecekan pra-operasi",
  ],
  "Maint. Day": [
    "Penggantian komponen terjadwal",
    "Preventive maintenance / inspeksi rutin",
    "Pembersihan rutin / cleaning",
  ],
  "Start Feeding": [
    "Persiapan start feeding",
    "Penyesuaian kecepatan umpan / conveyor",
    "Pengecekan aliran material awal",
    "Stop feeding",
    "Jam istirahat siang",
  ],
};

function getDescriptionsForCategory(cat) {
  if (!cat) return [];
  if (PROBLEM_DESCRIPTIONS_BY_CAT[cat]) return PROBLEM_DESCRIPTIONS_BY_CAT[cat];
  const lower = String(cat).toLowerCase();
  const key = Object.keys(PROBLEM_DESCRIPTIONS_BY_CAT).find((k) => k.toLowerCase() === lower);
  return key ? PROBLEM_DESCRIPTIONS_BY_CAT[key] : [];
}

function toggleManualDescription(selectEl, manualEl) {
  const isManual = selectEl.value === "__manual__";
  manualEl.classList.toggle("hidden", !isManual);
  manualEl.required = isManual;
  if (!isManual) manualEl.value = "";
}

function populateDescriptionSelect(catVal, selectEl, manualEl) {
  const list = getDescriptionsForCategory(catVal);
  selectEl.innerHTML =
    `<option value="">-- Pilih Deskripsi Kendala --</option>` +
    list.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("") +
    `<option value="__manual__">Lainnya (isi manual)...</option>`;
  toggleManualDescription(selectEl, manualEl);
}

function readDescriptionValue(selectEl, manualEl, noteEl) {
  const base = selectEl.value === "__manual__" ? manualEl.value.trim() : selectEl.value;
  const note = noteEl ? noteEl.value.trim() : "";
  if (!base) return "";
  return note ? `${base} (${note})` : base;
}

function setDescriptionFields(catVal, rawText, selectEl, manualEl, noteEl) {
  populateDescriptionSelect(catVal, selectEl, manualEl);
  const text = (rawText || "").trim();
  if (noteEl) noteEl.value = "";
  if (!text) return;

  const list = getDescriptionsForCategory(catVal);
  const exact = list.find((d) => d === text);
  if (exact) {
    selectEl.value = exact;
    toggleManualDescription(selectEl, manualEl);
    return;
  }
  const withNote = list.find((d) => text.startsWith(d + " (") && text.endsWith(")"));
  if (withNote) {
    selectEl.value = withNote;
    if (noteEl) noteEl.value = text.slice(withNote.length + 2, -1);
    toggleManualDescription(selectEl, manualEl);
    return;
  }
  selectEl.value = "__manual__";
  toggleManualDescription(selectEl, manualEl);
  manualEl.value = text;
}

// ============================================================
// AUTH — SHA-256, Login, Logout
// ============================================================
async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function saveSession(user) {
  localStorage.setItem("plant_logger_session", JSON.stringify(user));
  state.currentUser = user;
}

function clearSession() {
  localStorage.removeItem("plant_logger_session");
  state.currentUser = null;
}

function loadSession() {
  try {
    const raw = localStorage.getItem("plant_logger_session");
    if (raw) return JSON.parse(raw);
  } catch { }
  return null;
}

const USER_PERMITS = [
  { key: "view_dashboard", label: "Dashboard" },
  { key: "view_dash_laporan", label: "Dashboard Laporan" },
  { key: "view_kpi_cards", label: "KPI" },
  { key: "view_bale_counter", label: "Bale RDF" },
  { key: "view_prod_time", label: "Waktu Produksi" },
  { key: "view_category_bars", label: "Kategori" },
  { key: "view_logs_table", label: "Log Problem" },
  { key: "view_bale_timeline", label: "Gantt Bale" },
  { key: "view_dash_report", label: "Rekap Dash" },
  { key: "view_dash_charts", label: "Chart Dash" },
  { key: "view_wa_report", label: "Report WA" },
  { key: "export_data", label: "Export CSV" },
  { key: "view_add_kendala_btn", label: "+ Kendala" },
  { key: "create_problem", label: "Catat Problem Baru" },
  { key: "view_scada", label: "SCADA" },
  { key: "view_lab_qc", label: "Kualitas LHU & Bale" },
  { key: "manage_timbangan", label: "Timbangan" },
  { key: "manage_reports", label: "Laporan Harian" },
  { key: "manage_equip", label: "Equipment" },
  { key: "edit_all_logs", label: "Edit Semua" },
  { key: "delete_logs", label: "Hapus Log" },
];

const DEFAULT_GUEST_PERMS = {
  view_dashboard: true,
  view_dash_laporan: true,
  view_kpi_cards: true,
  view_bale_counter: true,
  view_prod_time: true,
  view_category_bars: true,
  view_logs_table: true,
  view_bale_timeline: true,
  view_dash_report: true,
  view_dash_charts: true,
  view_wa_report: true,
  view_export_csv: true,
  view_add_kendala_btn: true,
};

function hasGuestPermit(key) {
  const u = state.currentUser;
  if (!u) return false;
  if (u.role === "admin") return true;
  if (u.role === "guest") {
    const gp = state.guestPermissions || DEFAULT_GUEST_PERMS;
    return gp[key] !== false;
  }
  const p = u.permissions && typeof u.permissions === "object" ? u.permissions : {};
  if (u.role === "pimpinan" || u.role === "leader") {
    if (key === "view_export_csv") return Boolean(p.export_data || p.view_export_csv);
    return Boolean(p[key]);
  }
  // teknisi: jika permissions sudah pernah diset (ada key view_*/export_data), ikuti nilai eksplisit;
  // jika belum pernah dikonfigurasi sama sekali ({}), default tampil agar akun lama tidak terkunci.
  const hasExplicitViewConfig = Object.keys(p).some((k) => k.startsWith("view_") || k === "export_data");
  if (key === "view_export_csv") {
    if ("export_data" in p) return Boolean(p.export_data);
    if ("view_export_csv" in p) return Boolean(p.view_export_csv);
    return !hasExplicitViewConfig;
  }
  if (key in p) return Boolean(p[key]);
  return !hasExplicitViewConfig;
}

async function loadGuestPermissions() {
  let perms = null;
  try {
    const raw = localStorage.getItem("plant_logger_guest_perms");
    if (raw) perms = JSON.parse(raw);
  } catch { }
  if (isSupabaseMode()) {
    try {
      const rows = await supabaseRest("app_settings?key=eq.guest_permissions&select=value");
      if (rows && rows[0] && rows[0].value && typeof rows[0].value === "object") {
        perms = rows[0].value;
        localStorage.setItem("plant_logger_guest_perms", JSON.stringify(perms));
      }
    } catch { }
  }
  state.guestPermissions = { ...DEFAULT_GUEST_PERMS, ...(perms || {}) };
  setPermitsInGroup("guestPermGroup", state.guestPermissions);
}

async function saveGuestPermissions(perms) {
  const clean = { ...DEFAULT_GUEST_PERMS };
  Object.keys(clean).forEach((k) => {
    clean[k] = Boolean(perms[k]);
  });
  state.guestPermissions = clean;
  localStorage.setItem("plant_logger_guest_perms", JSON.stringify(clean));
  if (isSupabaseMode()) {
    try {
      await supabaseRest("app_settings?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          key: "guest_permissions",
          value: clean,
          updated_at: new Date().toISOString(),
          updated_by: state.currentUser?.username || "admin",
        }),
      });
    } catch (err) {
      console.warn("Simpan guest_permissions ke Supabase:", err.message);
    }
  }
}

function hasPermit(key) {
  if (!state.currentUser) return false;
  if (state.currentUser.role === "admin") return true;
  return Boolean(state.currentUser.permissions && state.currentUser.permissions[key]);
}

function readPermitsFromGroup(groupId) {
  const perms = {};
  const el = $(groupId);
  if (!el) return perms;
  el.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    perms[cb.value] = Boolean(cb.checked);
  });
  return perms;
}

function setPermitsInGroup(groupId, perms) {
  const el = $(groupId);
  if (!el) return;
  const p = perms && typeof perms === "object" ? perms : {};
  el.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.checked = Boolean(p[cb.value]);
  });
}

async function performLogin(username, password) {
  const hash = await sha256(password);
  if (!isSupabaseMode()) {
    throw new Error("Mode lokal tidak mendukung login. Gunakan GitHub Pages dengan Supabase.");
  }

  // Prioritaskan RPC verify_login (aman, tidak mengekspos pwd_hash ke browser)
  try {
    const rpcRows = await supabaseRest("rpc/verify_login", {
      method: "POST",
      body: JSON.stringify({ p_username: username, p_pwd_hash: hash }),
    });
    if (Array.isArray(rpcRows)) {
      if (rpcRows.length === 0) {
        throw new Error("Username / password salah atau akun non-aktif.");
      }
      const u = rpcRows[0];
      let permissions = {};
      try {
        const permRows = await supabaseRest(`app_users?id=eq.${u.id}&select=permissions`);
        if (permRows && permRows[0] && permRows[0].permissions) permissions = permRows[0].permissions;
      } catch { }
      return { id: u.id, username: u.username, full_name: u.full_name, role: u.role, permissions };
    }
  } catch (rpcErr) {
    // Jika RPC sudah terpasang dan menolak kredensial, langsung lempar error login
    if (String(rpcErr.message || "").includes("Username / password salah")) {
      throw rpcErr;
    }
    // Fallback ke query tabel lama bila 07_secure_login_rpc.sql belum dijalankan di Supabase
  }

  const rows = await supabaseRest(
    `app_users?username=eq.${encodeURIComponent(username)}&is_active=eq.true&select=id,username,full_name,role,pwd_hash`
  );
  if (!rows || rows.length === 0) throw new Error("Username tidak ditemukan atau non-aktif.");
  const user = rows[0];
  if (user.pwd_hash !== hash) throw new Error("Password salah.");
  let permissions = {};
  try {
    const permRows = await supabaseRest(`app_users?id=eq.${user.id}&select=permissions`);
    if (permRows && permRows[0] && permRows[0].permissions) permissions = permRows[0].permissions;
  } catch { }
  return { id: user.id, username: user.username, full_name: user.full_name, role: user.role, permissions };
}

function applyRoleUI() {
  const role = state.currentUser?.role || "";
  const isAdminUser = role === "admin";
  const isGuestUser = role === "guest" || role === "pimpinan";
  const isAuthUser = role === "admin" || role === "teknisi" || role === "leader";

  document.querySelectorAll(".admin-only").forEach((el) => {
    el.classList.toggle("hidden", !isAdminUser);
  });
  document.querySelectorAll(".dash-access").forEach((el) => {
    el.classList.toggle("hidden", !state.currentUser);
  });
  document.querySelectorAll(".auth-only").forEach((el) => {
    el.classList.toggle("hidden", !isAuthUser);
  });
  document.querySelectorAll(".guest-only").forEach((el) => {
    el.classList.toggle("hidden", !isGuestUser);
  });
  document.querySelectorAll(".report-access").forEach((el) => {
    el.classList.toggle("hidden", !(isAdminUser || hasPermit("manage_reports")));
  });

  // Permit khusus untuk teknisi yang diberi izin oleh Admin
  const equipTabBtn = document.querySelector('.tab-btn[data-tab="equipTab"]');
  if (equipTabBtn) equipTabBtn.classList.toggle("hidden", !(isAdminUser || hasPermit("manage_equip")));
  if ($("dashTimbanganSection")) {
    $("dashTimbanganSection").classList.toggle("hidden", !(isAdminUser || hasPermit("manage_timbangan")));
  }
  if ($("scadaOutputBall")?.closest(".card")) {
    $("scadaOutputBall").closest(".card").classList.toggle("hidden", !(isAdminUser || hasPermit("view_scada")));
  }
  if ($("exportCsvBtn")) {
    $("exportCsvBtn").classList.toggle("hidden", !isAdminUser && !hasGuestPermit("view_export_csv"));
  }
  if (!isAdminUser) {
    const canDash = hasGuestPermit("view_dashboard");
    const dashTabBtn = document.querySelector('.tab-btn[data-tab="dashboardTab"]');
    if (dashTabBtn) dashTabBtn.classList.toggle("hidden", !canDash);
    if (!canDash && $("dashboardTab")?.classList.contains("active")) {
      document.querySelector('.tab-btn[data-tab="logsTab"]')?.click();
    }
    const canDashLap = hasGuestPermit("view_dash_laporan");
    const dashLapBtn = document.querySelector('.tab-btn[data-tab="dashReportTab"]');
    if (dashLapBtn) dashLapBtn.classList.toggle("hidden", !canDashLap);
    if (!canDashLap && $("dashReportTab")?.classList.contains("active")) {
      document.querySelector('.tab-btn[data-tab="logsTab"]')?.click();
    }
    if ($("kpiTotal")?.closest(".kpi-grid")) {
      $("kpiTotal").closest(".kpi-grid").classList.toggle("hidden", !hasGuestPermit("view_kpi_cards"));
    }
    if ($("baleTodayCount")?.closest(".card")) {
      $("baleTodayCount").closest(".card").classList.toggle("hidden", !hasGuestPermit("view_bale_counter"));
    }
    if ($("prodTodayNet")?.closest(".card")) {
      $("prodTodayNet").closest(".card").classList.toggle("hidden", !hasGuestPermit("view_prod_time"));
    }
    if ($("categoryBars")?.closest(".collapsible-section")) {
      $("categoryBars").closest(".collapsible-section").classList.toggle("hidden", !hasGuestPermit("view_category_bars"));
    }
    if ($("logsTableBody")?.closest(".collapsible-section")) {
      $("logsTableBody").closest(".collapsible-section").classList.toggle("hidden", !hasGuestPermit("view_logs_table"));
    }
    if ($("dashBaleTimelineCard")?.closest(".collapsible-section")) {
      $("dashBaleTimelineCard").closest(".collapsible-section").classList.toggle("hidden", !hasGuestPermit("view_bale_timeline"));
    }
    if ($("dashReportTableBody")?.closest(".collapsible-section")) {
      $("dashReportTableBody").closest(".collapsible-section").classList.toggle("hidden", !hasGuestPermit("view_dash_report"));
    }
    if ($("dashToggleChartBtn")) {
      $("dashToggleChartBtn").classList.toggle("hidden", !hasGuestPermit("view_dash_charts"));
    }
    if ($("dashCopyWaBtn")) {
      $("dashCopyWaBtn").classList.toggle("hidden", !hasGuestPermit("view_wa_report"));
    }
    if ($("dashCatatanRdfBtn")) {
      $("dashCatatanRdfBtn").classList.toggle("hidden", !hasGuestPermit("view_wa_report"));
    }
    if ($("dashExportCsvBtn")) {
      $("dashExportCsvBtn").classList.toggle("hidden", !hasGuestPermit("view_export_csv"));
    }
    if ($("guestAddProblemBtn")) {
      $("guestAddProblemBtn").classList.toggle("hidden", !isGuestUser || !hasGuestPermit("view_add_kendala_btn"));
    }
    const canCreateProblem = role !== "guest" && hasGuestPermit("create_problem");
    const quickInputSec = $("quickInputCard")?.closest(".collapsible-section");
    if (quickInputSec) {
      quickInputSec.classList.toggle("hidden", !canCreateProblem);
    }
    if ($("quickInputCard")) {
      $("quickInputCard").classList.toggle("hidden", !canCreateProblem);
    }
    if ($("dashProdSection")) {
      $("dashProdSection").classList.toggle("hidden", !hasGuestPermit("view_prod_time"));
    }
    if ($("dashLabSection")) {
      $("dashLabSection").classList.toggle("hidden", !hasGuestPermit("view_lab_qc"));
    }
  }

  // Update topbar
  const nameEl = $("currentUserName");
  const roleEl = $("currentUserRole");
  const logoutBtn = $("logoutBtn");
  if (nameEl) nameEl.textContent = state.currentUser ? state.currentUser.full_name : "-";
  if (roleEl) {
    const roleLabel = isAdminUser ? "Admin" : role === "pimpinan" ? "Pimpinan" : role === "leader" ? "Leader" : role === "guest" ? "Guest" : role === "teknisi" ? "Teknisi" : "";
    roleEl.textContent = roleLabel;
    roleEl.className = "role-badge role-" + role;
  }
  if (logoutBtn) {
    logoutBtn.textContent = role === "guest" ? "Login" : "Logout";
  }
}

// Login form submit
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("loginUsername").value.trim();
  const password = $("loginPassword").value;
  const errEl = $("loginError");
  const btn = $("loginSubmitBtn");
  errEl.classList.add("hidden");
  errEl.textContent = "";
  btn.disabled = true;
  btn.textContent = "Memeriksa...";
  try {
    const user = await performLogin(username, password);
    saveSession(user);
    $("loginModal").classList.add("hidden");
    applyRoleUI();
    showToast(`Selamat datang, ${user.full_name}!`);
    // Load data after login
    await loadAppData();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Login";
  }
});

function getShortDeviceInfo() {
  const ua = navigator.userAgent || "";
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iPhone / iOS";
  if (/windows/i.test(ua)) return "Windows PC";
  if (/macintosh|mac os/i.test(ua)) return "Mac";
  if (/linux/i.test(ua)) return "Linux";
  return "Browser";
}

function getGuestDeviceId() {
  let uid = localStorage.getItem("plant_logger_guest_uid");
  if (!uid) {
    uid = "gst-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem("plant_logger_guest_uid", uid);
  }
  return uid;
}

async function logGuestAccess() {
  if (!isSupabaseMode()) return;
  try {
    await supabaseRest("guest_access_logs", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        accessed_at: new Date().toISOString(),
        session_id: getGuestDeviceId(),
        device_info: getShortDeviceInfo(),
        user_agent: (navigator.userAgent || "").slice(0, 240),
      }),
    });
  } catch (err) {
    console.warn("Guest access log:", err.message);
  }
}

$("guestLoginBtn").addEventListener("click", async () => {
  const guestUser = { id: null, username: "guest", full_name: "Guest", role: "guest" };
  saveSession(guestUser);
  $("loginModal").classList.add("hidden");
  $("loginError").classList.add("hidden");
  applyRoleUI();
  showToast("Masuk sebagai Guest (hanya lihat log)");
  logGuestAccess();
  await loadAppData();
});

function openLoginScreen() {
  clearSession();
  applyRoleUI();
  $("loginModal").classList.remove("hidden");
  $("loginUsername").value = "";
  $("loginPassword").value = "";
  $("loginError").classList.add("hidden");
  $("loginUsername").focus();
}

$("logoutBtn").addEventListener("click", () => {
  const isGuestUser = state.currentUser?.role === "guest";
  if (!isGuestUser && !confirm("Yakin ingin logout?")) return;
  openLoginScreen();
});

function closeGuestInfoModal() {
  $("guestInfoModal").classList.add("hidden");
}
$("guestAddProblemBtn").addEventListener("click", () => {
  $("guestInfoModal").classList.remove("hidden");
});
$("closeGuestInfoModalBtn").addEventListener("click", closeGuestInfoModal);
$("okGuestInfoModalBtn").addEventListener("click", closeGuestInfoModal);
$("guestToLoginBtn").addEventListener("click", () => {
  closeGuestInfoModal();
  openLoginScreen();
});
$("guestInfoModal").addEventListener("click", (e) => {
  if (e.target === $("guestInfoModal")) closeGuestInfoModal();
});

function asArray(val) {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr.filter((x) => x && typeof x === "object" && !Array.isArray(x) && x.url);
}

function isVideoFile(item) {
  const mime = (item.mimeType || "").toLowerCase();
  const name = (item.name || item.url || "").toLowerCase();
  return mime.startsWith("video/") || /\.(mp4|mov|webm|mkv)$/.test(name);
}

async function uploadMediaFiles(fileList, targetArray, renderFn) {
  const files = Array.from(fileList || []);
  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) {
      showToast(`File "${file.name}" melebihi batas 25 MB`);
      continue;
    }
    try {
      showToast(`Mengunggah ${file.name}...`);
      let data;
      if (isSupabaseMode()) {
        data = await supabaseUpload(file);
      } else {
        const res = await fetch(`/api/upload?filename=${encodeURIComponent(file.name)}`, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Upload gagal");
      }
      targetArray.push(data);
      renderFn();
      showToast(`${file.name} terunggah`);
    } catch (err) {
      showToast(`Gagal unggah ${file.name}: ${err.message}`);
    }
  }
}

function renderMediaChips(containerId, items, onRemove) {
  const el = $(containerId);
  if (!items || items.length === 0) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = items
    .map((item, idx) => {
      const icon = isVideoFile(item) ? "🎬" : "📷";
      return `
        <span class="media-chip">
          <button type="button" class="media-chip-link" data-idx="${idx}" title="Lihat ${escapeHtml(item.name)}">${icon} ${escapeHtml(item.name)}</button>
          <button type="button" class="media-chip-del" data-del="${idx}" title="Hapus lampiran">&times;</button>
        </span>
      `;
    })
    .join("");

  el.querySelectorAll(".media-chip-link").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      openMediaLightbox("Pratinjau Lampiran", [items[idx]]);
    });
  });
  el.querySelectorAll(".media-chip-del").forEach((btn) => {
    btn.addEventListener("click", () => {
      onRemove(Number(btn.dataset.del));
    });
  });
}

window.openMediaLightbox = function (title, items) {
  const list = asArray(items);
  $("mediaModalTitle").textContent = title;
  $("mediaModalBody").innerHTML = list
    .map((item) => {
      const mediaHtml = isVideoFile(item)
        ? `<video controls src="${escapeHtml(item.url)}"></video>`
        : `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" />`;
      return `
        <div class="media-gallery-item">
          <div><strong>${escapeHtml(item.name)}</strong> <a href="${escapeHtml(item.url)}" target="_blank" class="btn-link" style="margin-left:8px;">Buka tab baru</a></div>
          ${mediaHtml}
        </div>
      `;
    })
    .join("");
  $("mediaModal").classList.remove("hidden");
};

window.openLogMedia = function (logId, stage) {
  const log = state.logs.find((l) => Number(l.id) === Number(logId));
  if (!log) return;
  const items = stage === "report" ? asArray(log.lampiran_report) : asArray(log.lampiran_resolve);
  const label = stage === "report" ? `Dokumentasi Report — Log #${logId}` : `Dokumentasi Resolve — Log #${logId}`;
  openMediaLightbox(label, items);
};

$("closeMediaModalBtn").addEventListener("click", () => $("mediaModal").classList.add("hidden"));
$("mediaModal").addEventListener("click", (e) => {
  if (e.target === $("mediaModal")) $("mediaModal").classList.add("hidden");
});

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}

function getLocalDateStr(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getLocalTimeStr(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDuration(minutes) {
  if (minutes === null || minutes === undefined || minutes === "") return "-";
  const m = Number(minutes);
  if (Number.isNaN(m)) return "-";
  if (m < 60) return `${m} mnt`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h} jam ${rem} mnt` : `${h} jam`;
}

function calcDurationMinutes(sDate, sTime, eDate, eTime) {
  if (!sDate || !sTime || !eDate || !eTime) return null;
  const start = new Date(`${sDate}T${sTime.length === 5 ? sTime + ":00" : sTime}`);
  const end = new Date(`${eDate}T${eTime.length === 5 ? eTime + ":00" : eTime}`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.round((end - start) / 60000);
  return diff < 0 ? 0 : diff;
}

// Hitung total durasi tanpa double-count untuk problem yang terjadi bersamaan (per Line)
function calcMergedDowntimeMinutes(logs) {
  if (!logs || logs.length === 0) return 0;
  const byLine = new Map();
  const nowMs = Date.now();

  for (const l of logs) {
    if (!l.tanggal_problem_masuk || !l.jam_problem_masuk) continue;
    const sTime = l.jam_problem_masuk.length === 5 ? l.jam_problem_masuk + ":00" : l.jam_problem_masuk;
    const startMs = new Date(`${l.tanggal_problem_masuk}T${sTime}`).getTime();
    if (Number.isNaN(startMs)) continue;

    let endMs = nowMs;
    if (l.tanggal_problem_selesai && l.jam_problem_selesai) {
      const eTime = l.jam_problem_selesai.length === 5 ? l.jam_problem_selesai + ":00" : l.jam_problem_selesai;
      const parsedEnd = new Date(`${l.tanggal_problem_selesai}T${eTime}`).getTime();
      if (!Number.isNaN(parsedEnd)) endMs = parsedEnd;
    }
    if (endMs < startMs) endMs = startMs;

    const lineKey = String(l.line || "1");
    if (!byLine.has(lineKey)) byLine.set(lineKey, []);
    byLine.get(lineKey).push({ start: startMs, end: endMs });
  }

  let totalMin = 0;
  for (const intervals of byLine.values()) {
    intervals.sort((a, b) => a.start - b.start);
    const merged = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const cur = merged[merged.length - 1];
      const next = intervals[i];
      if (next.start <= cur.end) {
        cur.end = Math.max(cur.end, next.end);
      } else {
        merged.push(next);
      }
    }
    for (const iv of merged) {
      totalMin += Math.round((iv.end - iv.start) / 60000);
    }
  }
  return totalMin;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSupabaseMode() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("supabase") === "1") return true;
  const cfg = window.APP_CONFIG || {};
  if (cfg.USE_SUPABASE === true) return true;
  if (cfg.USE_SUPABASE === false) return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

function getSupabaseCfg() {
  const cfg = window.APP_CONFIG || {};
  const url = String(cfg.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/i, "")
    .replace(/\/+$/, "");
  const key = String(cfg.SUPABASE_ANON_KEY || "").trim();
  const bucket = String(cfg.SUPABASE_BUCKET || "plant-media").trim();
  if (!url || !key || key.includes("PASTE_YOUR_")) {
    throw new Error("Isi SUPABASE_ANON_KEY di file public/config.js terlebih dahulu.");
  }
  return { url, key, bucket };
}

function supabaseHeaders(extra = {}) {
  const { key } = getSupabaseCfg();
  const headers = {
    apikey: key,
    ...extra,
  };
  if (!key.startsWith("sb_publishable_")) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function supabaseRest(path, options = {}) {
  const { url } = getSupabaseCfg();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: supabaseHeaders({
      "Content-Type": "application/json",
      ...(options.headers || {}),
    }),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error((data && (data.message || data.error || data.hint)) || "Supabase request failed");
  }
  return data;
}

const BALES_PER_RIT = 24;

function getActualBaleWeightInfo(rowsOverride = null) {
  const todayStr = getLocalDateStr();
  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const byDate = new Map();
  const src = Array.isArray(rowsOverride)
    ? rowsOverride
    : (state.timbanganHistory || []).filter((r) => String(r.line) === "ALL");
  for (const r of src) {
    if (String(r.line) !== "ALL") continue;
    if (!rowsOverride) {
      if (dFrom && r.tanggal < dFrom) continue;
      if (dTo && r.tanggal > dTo) continue;
    }
    byDate.set(r.tanggal, r);
  }
  const live = state.timbanganLive;
  if (live && (rowsOverride || ((!dFrom || todayStr >= dFrom) && (!dTo || todayStr <= dTo)))) {
    byDate.set(todayStr, {
      tanggal: todayStr,
      line: "ALL",
      rdf_out_kg: live.outputs?.rdfKg || 0,
      rdf_out_rit: live.outputs?.rdfRit || 0,
    });
  }
  let pKg = 0;
  let pRit = 0;
  for (const r of byDate.values()) {
    const kg = Number(r.rdf_out_kg) || 0;
    const rit = Number(r.rdf_out_rit) || 0;
    if (kg > 0 && rit > 0) {
      pKg += kg;
      pRit += rit;
    }
  }
  if (pRit > 0) {
    const kgPerBale = pKg / (pRit * BALES_PER_RIT);
    return { kgPerBale, tonPerBale: kgPerBale / 1000, totalKg: pKg, totalRit: pRit, totalBales: pRit * BALES_PER_RIT, source: "periode" };
  }
  const includesToday = Array.isArray(rowsOverride)
    ? (rowsOverride.length === 0 || rowsOverride.some((r) => r && r.tanggal >= todayStr))
    : (!dTo || dTo >= todayStr);
  if (includesToday) {
    return { kgPerBale: 800, tonPerBale: 0.8, totalKg: 0, totalRit: 0, totalBales: 0, source: "estimasi" };
  }
  let hKg = 0;
  let hRit = 0;
  for (const r of (state.timbanganHistory || [])) {
    if (String(r.line) !== "ALL") continue;
    const kg = Number(r.rdf_out_kg) || 0;
    const rit = Number(r.rdf_out_rit) || 0;
    if (kg > 0 && rit > 0) {
      hKg += kg;
      hRit += rit;
    }
  }
  if (live?.outputs?.rdfKg > 0 && live?.outputs?.rdfRit > 0) {
    hKg += Number(live.outputs.rdfKg) || 0;
    hRit += Number(live.outputs.rdfRit) || 0;
  }
  if (hRit > 0) {
    const kgPerBale = hKg / (hRit * BALES_PER_RIT);
    return { kgPerBale, tonPerBale: kgPerBale / 1000, totalKg: hKg, totalRit: hRit, totalBales: hRit * BALES_PER_RIT, source: "historis" };
  }
  // Jika belum ada pengiriman RDF Indocement pada periode terpilih (masih produksi),
  // gunakan estimasi ~800 kg/bale (bila histori ada, tetap bisa dibedakan lewat label).
  return { kgPerBale: 800, tonPerBale: 0.8, totalKg: 0, totalRit: 0, totalBales: 0, source: "estimasi" };
}

function getActualKgPerBale(rowsOverride = null) {
  return getActualBaleWeightInfo(rowsOverride).kgPerBale;
}

function getActualTonPerBale(rowsOverride = null) {
  return getActualBaleWeightInfo(rowsOverride).tonPerBale;
}

function formatBaleWeightTag(info) {
  if (!info || !info.kgPerBale || info.source === "estimasi") return "~800 kg/bale • estimasi";
  const srcLabel = info.source === "periode" ? "aktual periode" : "aktual histori";
  return `${Math.round(info.kgPerBale)} kg/bale • ${srcLabel}`;
}

function getScadaApiBase() {
  const host = String(location.hostname || "").toLowerCase();
  const port = String(location.port || "");
  if (port === "3001" || host === "localhost" || host === "127.0.0.1" || /^192\.168\./.test(host) || /^10\./.test(host)) {
    return "";
  }
  return String(window.APP_CONFIG?.SCADA_API_URL || "").replace(/\/+$/, "");
}
window.getScadaApiBase = getScadaApiBase;

async function supabaseFetchAll(path, maxRows = 10000) {
  const pageSize = 1000;
  const all = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const sep = path.includes("?") ? "&" : "?";
    const chunk = await supabaseRest(`${path}${sep}limit=${pageSize}&offset=${offset}`);
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    all.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return all;
}

const MAX_VIDEO_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_IMAGE_DIM = 1280;
const IMAGE_COMPRESS_QUALITY = 0.72;

async function compressImageForUpload(file) {
  try {
    if (!file || !file.type || !file.type.startsWith("image/")) return file;
    if (file.type === "image/gif" || file.type === "image/svg+xml") return file;
    if (file.size <= 150 * 1024) return file;

    let imgSource = null;
    let width = 0;
    let height = 0;
    let revokeUrl = null;

    if (typeof createImageBitmap === "function") {
      try {
        imgSource = await createImageBitmap(file);
        width = imgSource.width;
        height = imgSource.height;
      } catch {
        imgSource = null;
      }
    }

    if (!imgSource) {
      revokeUrl = URL.createObjectURL(file);
      imgSource = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = revokeUrl;
      });
      width = imgSource.naturalWidth || imgSource.width;
      height = imgSource.naturalHeight || imgSource.height;
    }

    if (!width || !height) {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      if (imgSource && typeof imgSource.close === "function") imgSource.close();
      showToast(`Kompresi foto dilewati (${file.name}), mengunggah ukuran asli (${(file.size / 1024).toFixed(0)} KB).`);
      return file;
    }

    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(imgSource, 0, 0, targetW, targetH);

    if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    if (imgSource && typeof imgSource.close === "function") imgSource.close();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", IMAGE_COMPRESS_QUALITY));
    if (!blob || blob.size >= file.size) {
      showToast(`Foto "${file.name}" sudah optimal / tidak diperkecil, mengunggah ukuran asli (${(file.size / 1024).toFixed(0)} KB).`);
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch (err) {
    console.warn("Kompresi foto dilewati:", err?.message || err);
    showToast(`Gagal mengompres "${file.name}", mengunggah ukuran asli (${(file.size / 1024).toFixed(0)} KB).`);
    return file;
  }
}

async function supabaseUpload(file) {
  if (file && file.type && file.type.startsWith("video/") && file.size > MAX_VIDEO_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`Ukuran video terlalu besar (${mb} MB). Maksimal 20 MB — silakan kompres atau potong durasi video terlebih dahulu.`);
  }
  const uploadFile = await compressImageForUpload(file);
  if (uploadFile !== file) {
    console.info(
      `[Upload] Foto dikompres: ${(file.size / 1024).toFixed(0)} KB -> ${(uploadFile.size / 1024).toFixed(0)} KB (${Math.round((1 - uploadFile.size / file.size) * 100)}% lebih hemat)`
    );
  }
  const { url, bucket } = getSupabaseCfg();
  const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  const objectPath = `${stamp}_${rand}_${safeName}`;
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
    method: "POST",
    headers: supabaseHeaders({
      "Content-Type": uploadFile.type || "application/octet-stream",
      "x-upsert": "true",
    }),
    body: uploadFile,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || "Gagal upload ke Supabase Storage");
  }
  return {
    name: uploadFile.name,
    url: `${url}/storage/v1/object/public/${bucket}/${objectPath}`,
    mimeType: uploadFile.type || "application/octet-stream",
    size: uploadFile.size,
  };
}

async function api(url, options = {}) {
  if (!isSupabaseMode()) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Terjadi kesalahan server");
    return data;
  }

  const cfg = window.APP_CONFIG || {};
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : null;

  if (url === "/api/bootstrap" && method === "GET") {
    const fetchUsers = isAdmin()
      ? supabaseRest("app_users?select=id,username,full_name,role,is_active,permissions&order=id.asc")
          .catch(() => supabaseRest("app_users?select=id,username,full_name,role,is_active&order=id.asc"))
      : Promise.resolve([]);
    const [equipments, logsDesc, users] = await Promise.all([
      supabaseFetchAll("equipments?select=*&order=id.asc", 5000),
      supabaseFetchAll("problem_logs?select=*&order=id.desc", 20000),
      fetchUsers,
    ]);
    const logs = Array.isArray(logsDesc) ? logsDesc.reverse() : [];
    return {
      equipments: equipments || [],
      logs: logs || [],
      users: users || [],
      categories: cfg.CATEGORIES || ["elektrikal", "mekanikal", "material", "instrument"],
      statuses: cfg.STATUSES || ["critical", "moderate"],
      shifts: cfg.SHIFTS || ["Shift 1", "Shift 2", "Shift 3"],
    };
  }

  if (url === "/api/logs" && method === "POST") {
    const durasi = calcDurationMinutes(
      body.tanggal_problem_masuk,
      body.jam_problem_masuk,
      body.tanggal_problem_selesai,
      body.jam_problem_selesai
    );
    const payload = {
      ...body,
      durasi_menit: durasi,
      lampiran_report: asArray(body.lampiran_report),
      lampiran_resolve: asArray(body.lampiran_resolve),
    };
    try {
      const rows = await supabaseRest("problem_logs", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      return rows[0];
    } catch (err) {
      if (/estimasi_normal|perlu_eskalasi/i.test(String(err.message || ""))) {
        const { estimasi_normal, perlu_eskalasi, ...legacyPayload } = payload;
        const rows = await supabaseRest("problem_logs", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(legacyPayload),
        });
        return rows[0];
      }
      throw err;
    }
  }

  const logMatch = url.match(/^\/api\/logs\/(\d+)$/);
  if (logMatch && method === "PUT") {
    const id = logMatch[1];
    const durasi = calcDurationMinutes(
      body.tanggal_problem_masuk,
      body.jam_problem_masuk,
      body.tanggal_problem_selesai,
      body.jam_problem_selesai
    );
    const payload = {
      ...body,
      durasi_menit: durasi,
      lampiran_report: asArray(body.lampiran_report),
      lampiran_resolve: asArray(body.lampiran_resolve),
    };
    try {
      const rows = await supabaseRest(`problem_logs?id=eq.${id}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      return rows[0];
    } catch (err) {
      if (/estimasi_normal|perlu_eskalasi/i.test(String(err.message || ""))) {
        const { estimasi_normal, perlu_eskalasi, ...legacyPayload } = payload;
        const rows = await supabaseRest(`problem_logs?id=eq.${id}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(legacyPayload),
        });
        return rows[0];
      }
      throw err;
    }
  }

  if (logMatch && method === "DELETE") {
    const id = logMatch[1];
    await supabaseRest(`problem_logs?id=eq.${id}`, { method: "DELETE" });
    return { deleted: Number(id) };
  }

  if (url === "/api/equipments" && method === "POST") {
    const rows = await supabaseRest("equipments", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(body),
    });
    return rows[0];
  }

  const eqMatch = url.match(/^\/api\/equipments\/(\d+)$/);
  if (eqMatch && method === "PUT") {
    const id = eqMatch[1];
    const rows = await supabaseRest(`equipments?id=eq.${id}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(body),
    });
    return rows[0];
  }

  throw new Error(`Endpoint tidak dikenal: ${method} ${url}`);
}

async function refreshCurrentUserPermissions(userId) {
  if (!userId || !isSupabaseMode() || !state.currentUser) return;
  try {
    const rows = await supabaseRest(`app_users?id=eq.${userId}&select=role,full_name,is_active,permissions`);
    if (rows && rows[0]) {
      const latest = rows[0];
      if (latest.is_active === false) {
        clearSession();
        applyRoleUI();
        $("loginModal")?.classList.remove("hidden");
        return;
      }
      saveSession({
        ...state.currentUser,
        role: latest.role || state.currentUser.role,
        full_name: latest.full_name ?? state.currentUser.full_name,
        permissions: latest.permissions && typeof latest.permissions === "object" ? latest.permissions : {},
      });
      applyRoleUI();
    }
  } catch (err) {
    console.warn("Gagal sync permissions:", err.message);
  }
}

// --- Auth Init ---
function initAuth() {
  const session = loadSession();
  if (session) {
    state.currentUser = session;
    $("loginModal").classList.add("hidden");
    applyRoleUI();
    refreshCurrentUserPermissions(session.id);
  } else {
    // loginModal is already visible by default (no .hidden class in HTML)
    $("loginUsername").focus();
  }
}

// --- Tabs ---
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "dashboardTab" && canViewDashboard()) {
      renderDashBaleTimeline();
      if (dashChartsVisible) renderDashCharts();
    }
    if (btn.dataset.tab === "dashReportTab" && canViewDashboard()) {
      window.initOrRefreshDashReportTab?.();
    }
    if (btn.dataset.tab === "reportTab" && (isAdmin() || hasPermit("manage_reports"))) {
      window.initOrRefreshReportTab?.();
    }
  });
});

// --- Populate Dropdowns ---
function getUniqueLines(onlyActive = false) {
  const lines = new Set(
    state.equipments
      .filter((e) => !onlyActive || e.is_active !== false)
      .map((e) => String(e.line))
  );
  return Array.from(lines).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
}

function populateSelectOptions() {
  const lines = getUniqueLines(true);
  const allLines = getUniqueLines(false);

  // Main form line
  const fLine = $("fLine");
  const curLine = fLine.value;
  fLine.innerHTML = `<option value="">-- Pilih Line --</option>` +
    lines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");
  if (curLine) fLine.value = curLine;

  // Edit modal line
  $("eLine").innerHTML = allLines
    .map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`)
    .join("");

  // Filters
  $("filterLine").innerHTML = `<option value="all">Semua Line</option>` +
    allLines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");

  $("equipFilterLine").innerHTML = `<option value="all">Semua Line</option>` +
    allLines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");

  if ($("dashFilterLine")) {
    $("dashFilterLine").innerHTML = `<option value="all">Semua Line</option>` +
      allLines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");
  }

  if ($("baleLineSelect")) {
    const baleLines = lines.length > 0 ? lines : ["1", "2", "3"];
    const curBaleLine = $("baleLineSelect").value;
    $("baleLineSelect").innerHTML = baleLines
      .map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`)
      .join("");
    if (curBaleLine && baleLines.includes(curBaleLine)) {
      $("baleLineSelect").value = curBaleLine;
    }
  }
  if ($("baleShiftSelect")) {
    const h = new Date().getHours();
    $("baleShiftSelect").value = h >= 7 && h < 15 ? "Shift 1" : "Shift 2";
  }

  const prodLines = lines.length > 0 ? lines : ["1", "2", "3"];
  const prodLineOpts = prodLines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");
  if ($("prodLineSelect")) {
    const cur = $("prodLineSelect").value;
    $("prodLineSelect").innerHTML = prodLineOpts;
    if (cur && prodLines.includes(cur)) $("prodLineSelect").value = cur;
  }
  if ($("pmLine")) $("pmLine").innerHTML = prodLineOpts;

  const catOpts = state.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  $("fKategori").innerHTML = catOpts;
  $("eKategori").innerHTML = catOpts;
  $("filterKategori").innerHTML = `<option value="all">Semua Kategori</option>` + catOpts;

  // Fitur Severity dinonaktifkan sementara (di-comment di HTML)
  // const statOpts = state.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  if ($("fStatus")) $("fStatus").innerHTML = state.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  if ($("eStatus")) $("eStatus").innerHTML = state.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  if ($("filterStatus")) {
    $("filterStatus").innerHTML = `<option value="all">Semua Severity</option>` +
      state.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  }

  const shiftOpts = `<option value="">-- Pilih Shift --</option>` +
    state.shifts.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  $("fShift").innerHTML = shiftOpts;
  $("eShift").innerHTML = shiftOpts;
  if ($("dashFilterShift")) {
    $("dashFilterShift").innerHTML = `<option value="all">Semua Shift</option><option value="00_24">Kalender (00:00 – 23:59)</option>` +
      state.shifts.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  }

  populateDescriptionSelect($("fKategori").value, $("fDeskripsiSelect"), $("fDeskripsiManual"));
}

const PFD_CONFIG_BY_LINE = {
  "1": {
    stages: [
      "1. Penerimaan & Pencacahan Awal",
      "2. Pencacahan Utama & Magnetic Separator Stage-1",
      "3. Pengeringan Mekanis (Dewatering)",
      "4. Pengayakan & Air Classification",
      "5. Pencacahan Sekunder, Magnetic Stage-2 & Eddy Current",
      "6. Buffer Feeder & Rotary Drum Dryer",
      "7. Transportasi Akhir, Bahan Bakar Furnace & Pengepakan",
      "8. Utility & Lainnya",
    ],
    topology: {
      // Tahap 1: Penerimaan & Pencacahan Awal
      "101-WL-001":       { order: 1,  stage: 0, mode: "series", from: "Bunker Area", to: "101-OGC-001" },
      "101-OGC-001":      { order: 2,  stage: 0, mode: "series", from: "Bunker Area", to: "101-BPS-001 & 101-MGC-001" },
      "101-MGC-001":      { order: 3,  stage: 0, mode: "parallel", group: "feeding", branch: "A", branchLabel: "Jalur Hopper", from: "101-OGC-001", to: "101-HP-001" },
      "101-HP-001":       { order: 4,  stage: 0, mode: "parallel", group: "feeding", branch: "A", branchLabel: "Jalur Hopper", from: "101-MGC-001", to: "101-HC-00-SS1" },
      "101-BPS-001":      { order: 5,  stage: 0, mode: "parallel", group: "feeding", branch: "B", branchLabel: "Jalur Bulky Shredder", from: "101-OGC-001", to: "101-HC-00-SS1" },
      "101-HC-00-SS1":    { order: 6,  stage: 0, mode: "series", from: "101-BPS-001 & 101-HP-001", to: "101-IC-001-SS1" },
      "101-IC-001-SS1":   { order: 7,  stage: 0, mode: "series", from: "101-HC-00-SS1", to: "101-PS-001" },
      // Tahap 2: Pencacahan Utama & Magnetic Separator Stage-1
      "101-PS-001":       { order: 8,  stage: 1, mode: "series", from: "101-IC-001-SS1", to: "101-HC-001-SS1" },
      "101-HC-001-SS1":   { order: 9,  stage: 1, mode: "series", from: "101-PS-001", to: "101-HCIC-001-SS1" },
      "101-HCIC-001-SS1": { order: 10, stage: 1, mode: "series", from: "101-HC-001-SS1", to: "101-MSP-001" },
      "101-MSP-001":      { order: 11, stage: 1, mode: "series", from: "101-HCIC-001-SS1", to: "101-HP-002 & 101-HC-002 (Fe)" },
      "101-HC-002":       { order: 12, stage: 1, mode: "side", from: "101-MSP-001", to: "Waste Fe Metal (Residu)" },
      "101-HP-002":       { order: 13, stage: 1, mode: "series", from: "101-MSP-001", to: "101-HC-003A-SS1 (R) & 101-HC-003B-SS1 (L)" },
      // Tahap 3: Pengeringan Mekanis (Dewatering)
      "101-HC-003A-SS1":  { order: 14, stage: 2, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Jalur R (CD 1.1)", from: "101-HP-002 (R)", to: "101-IC-002A-SS1" },
      "101-HC-003B-SS1":  { order: 15, stage: 2, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Jalur L (CD 1.2)", from: "101-HP-002 (L)", to: "101-IC-002B-SS1" },
      "101-IC-002A-SS1":  { order: 16, stage: 2, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Jalur R (CD 1.1)", from: "101-HC-003A-SS1", to: "101-CD-001" },
      "101-IC-002B-SS1":  { order: 17, stage: 2, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Jalur L (CD 1.2)", from: "101-HC-003B-SS1", to: "101-CD-002" },
      "101-CD-001":       { order: 18, stage: 2, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Jalur R (CD 1.1)", from: "101-IC-002A-SS1", to: "101-HCIC-002A-SS1" },
      "101-CD-002":       { order: 19, stage: 2, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Jalur L (CD 1.2)", from: "101-IC-002B-SS1", to: "101-HCIC-002B-SS1" },
      "101-HCIC-002A-SS1":{ order: 20, stage: 2, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Jalur R (CD 1.1)", from: "101-CD-001", to: "101-ICHC-005-SS1" },
      "101-HCIC-002B-SS1":{ order: 21, stage: 2, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Jalur L (CD 1.2)", from: "101-CD-002", to: "101-ICHC-005-SS1" },
      // Tahap 4: Pengayakan & Air Classification
      "101-ICHC-005-SS1": { order: 22, stage: 3, mode: "series", from: "101-HCIC-002A/B-SS1", to: "101-DS-001" },
      "101-DS-001":       { order: 23, stage: 3, mode: "series", from: "101-ICHC-005-SS1", to: "101-HCIC-003-SS1, 101-HC-005A-SS1 & 101-HC-005-SS1" },
      "101-HC-005-SS1":   { order: 24, stage: 3, mode: "side", from: "101-DS-001", to: "101-HCIC-004 (Residu)" },
      "101-HCIC-004":     { order: 25, stage: 3, mode: "side", from: "101-HC-005-SS1", to: "Line Residu" },
      "101-HC-005A-SS1":  { order: 26, stage: 3, mode: "side", from: "101-DS-001 (Bawah)", to: "101-HC-017-SS1" },
      "101-HC-017-SS1":   { order: 27, stage: 3, mode: "side", from: "101-HC-005A-SS1", to: "101-HCIC-007-SS1" },
      "101-HCIC-007-SS1": { order: 28, stage: 3, mode: "side", from: "101-HC-017-SS1", to: "101-RD1-IH1-3-M & 101-RD2-IH1-3-M" },
      "101-HCIC-003-SS1": { order: 29, stage: 3, mode: "series", from: "101-DS-001", to: "101-WS-001" },
      "101-WS-001":       { order: 30, stage: 3, mode: "series", from: "101-HCIC-003-SS1", to: "101-HC-010A/B-SS1 & 101-HC-008" },
      "101-HC-008":       { order: 31, stage: 3, mode: "side", from: "101-WS-001", to: "Waste High Fraction (Residu)" },
      "101-HC-010A-SS1":  { order: 32, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-WS-001", to: "101-SS-001" },
      "101-HC-010B-SS1":  { order: 33, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-WS-001", to: "101-SS-002" },
      // Tahap 5: Pencacahan Sekunder, Magnetic Stage-2 & Eddy Current
      "101-SS-001":       { order: 34, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HC-010A-SS1", to: "101-HCIC-004A-SS1" },
      "101-SS-002":       { order: 35, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HC-010B-SS1", to: "101-HCIC-004B-SS1" },
      "101-HCIC-004A-SS1":{ order: 36, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-SS-001", to: "101-MSS-001" },
      "101-HCIC-004B-SS1":{ order: 37, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-SS-002", to: "101-MSS-002" },
      "101-MSS-001":      { order: 38, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HCIC-004A-SS1", to: "101-EC-001 & 101-HC-011 (Fe)" },
      "101-MSS-002":      { order: 39, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HCIC-004B-SS1", to: "101-EC-002 & 101-HC-011 (Fe)" },
      "101-HC-011":       { order: 40, stage: 4, mode: "side", from: "101-MSS-001 / 002", to: "Waste Fe Metal (Residu)" },
      "101-EC-001":       { order: 41, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-MSS-001", to: "101-HC-013A-SS1 & 101-HC-012" },
      "101-EC-002":       { order: 42, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-MSS-002", to: "101-HC-013B-SS1 & 101-HC-012" },
      "101-HC-012":       { order: 43, stage: 4, mode: "side", from: "101-EC-001 / 002", to: "Waste Non-Fe Metal (Residu)" },
      "101-HC-013A-SS1":  { order: 44, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-EC-001", to: "101-HCIC-010A-SS1" },
      "101-HC-013B-SS1":  { order: 45, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-EC-002", to: "101-HCIC-010B-SS1" },
      "101-HCIC-010A-SS1":{ order: 46, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HC-013A-SS1", to: "101-RD1-IH1-3-M & 101-HC-018-SS1" },
      "101-HCIC-010B-SS1":{ order: 47, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HC-013B-SS1", to: "101-RD2-IH1-3-M" },
      // Tahap 6: Buffer Feeder & Rotary Drum Dryer
      "101-HC-018-SS1":   { order: 48, stage: 5, mode: "side", from: "101-HCIC-010A-SS1", to: "101-RD2-IH1-3-M (Cross-feed)" },
      "101-RD1-IH1-3-M":  { order: 49, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HCIC-010A-SS1 & 101-HCIC-007-SS1", to: "101-HCIC-005A-SS1" },
      "101-RD2-IH1-3-M":  { order: 50, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HCIC-010B-SS1, 101-HC-018-SS1 & 101-HCIC-007-SS1", to: "101-HCIC-005B-SS1" },
      "101-HCIC-005A-SS1":{ order: 51, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-RD1-IH1-3-M", to: "101-HC-014A-SS1" },
      "101-HCIC-005B-SS1":{ order: 52, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-RD2-IH1-3-M", to: "101-HC-014B-SS1" },
      "101-HC-014A-SS1":  { order: 53, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HCIC-005A-SS1", to: "101-RD-001" },
      "101-HC-014B-SS1":  { order: 54, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HCIC-005B-SS1", to: "101-RD-002" },
      "101-RD-001":       { order: 55, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HC-014A-SS1 & 101-HC-016A-SS1", to: "101-HCIC-006A-SS1" },
      "101-RD-002":       { order: 56, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HC-014B-SS1 & 101-HC-016B-SS1", to: "101-HCIC-006B-SS1" },
      // Tahap 7: Transportasi Akhir, Bahan Bakar Furnace & Pengepakan
      "101-HCIC-006A-SS1":{ order: 57, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-RD-001", to: "101-ICHC-011A-SS1" },
      "101-HCIC-006B-SS1":{ order: 58, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-RD-002", to: "101-ICHC-011B-SS1" },
      "101-ICHC-011A-SS1":{ order: 59, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-HCIC-006A-SS1", to: "101-SDC-001" },
      "101-ICHC-011B-SS1":{ order: 60, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-HCIC-006B-SS1", to: "101-SDC-001" },
      "101-SDC-001":      { order: 61, stage: 6, mode: "series", from: "101-ICHC-011A/B-SS1", to: "101-IC-015-SS1 & 101-IC-012-SS1" },
      "101-IC-012-SS1":   { order: 62, stage: 6, mode: "series", from: "101-SDC-001", to: "101-HC-016A-SS1 & 101-HC-016B-SS1" },
      "101-HC-016A-SS1":  { order: 63, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "101-IC-012-SS1", to: "101-RD-001 (RTF1)" },
      "101-HC-016B-SS1":  { order: 64, stage: 6, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "101-IC-012-SS1", to: "101-RD-002 (RTF2)" },
      "101-IC-015-SS1":   { order: 65, stage: 6, mode: "series", from: "101-SDC-001", to: "101-BM-001" },
      "101-BM-001":       { order: 66, stage: 6, mode: "series", from: "101-IC-015-SS1", to: "101-SSL-001" },
      "101-SSL-001":      { order: 67, stage: 6, mode: "series", from: "101-BM-001", to: "RDF in Bale (End Process)" },
      // Tahap 8: Utility & Lainnya
      "IST":              { order: 68, stage: 7, mode: "side", from: "-", to: "-" },
    },
    legacyMap: {
      "101 HC 000": "101-HC-00-SS1",
      "101 IC 001": "101-IC-001-SS1",
      "101 PS 001": "101-PS-001",
      "101 HC 001": "101-HC-001-SS1",
      "101 HC 03A": "101-HC-003A-SS1",
      "101 HC 03B": "101-HC-003B-SS1",
      "101 IC 002A": "101-IC-002A-SS1",
      "101 IC 002B": "101-IC-002B-SS1",
      "101 CD 001": "101-CD-001",
      "101 CD 002": "101-CD-002",
      "101 HCIC 002A": "101-HCIC-002A-SS1",
      "101 HCIC 002B": "101-HCIC-002B-SS1",
      "101 ICHC 005": "101-ICHC-005-SS1",
      "101 DS 001": "101-DS-001",
      "101 HCIC 003": "101-HCIC-003-SS1",
      "101 WS 001": "101-WS-001",
      "101 HC 008 (Residu)": "101-HC-008",
      "101 HC 010A": "101-HC-010A-SS1",
      "101 HC 010B": "101-HC-010B-SS1",
      "101 SS 001": "101-SS-001",
      "101 SS 002": "101-SS-002",
      "101 HCIC 004A": "101-HCIC-004A-SS1",
      "101 HCIC 004B": "101-HCIC-004B-SS1",
      "101 MSS 001": "101-MSS-001",
      "101 MSS 002": "101-MSS-002",
      "101 EC 001": "101-EC-001",
      "101 EC 002": "101-EC-002",
      "101 HC 013A": "101-HC-013A-SS1",
      "101 HC 013B": "101-HC-013B-SS1",
      "101 HCIC 010A": "101-HCIC-010A-SS1",
      "101 HCIC 010B": "101-HCIC-010B-SS1",
      "101 HC 018": "101-HC-018-SS1",
      "101 RD1 IH1-3": "101-RD1-IH1-3-M",
      "101 RD2 IH1-3": "101-RD2-IH1-3-M",
      "101 HCIC 005A": "101-HCIC-005A-SS1",
      "101 HCIC 005B": "101-HCIC-005B-SS1",
      "101 HC 014A": "101-HC-014A-SS1",
      "101 HC 014B": "101-HC-014B-SS1",
      "101 RD 001": "101-RD-001",
      "101 RD 002": "101-RD-002",
      "101 HCIC 006A": "101-HCIC-006A-SS1",
      "101 HCIC 006B": "101-HCIC-006B-SS1",
      "101 ICHC 011A": "101-ICHC-011A-SS1",
      "101 ICHC 011B": "101-ICHC-011B-SS1",
      "101 IC 012": "101-IC-012-SS1",
      "101 HC 016A": "101-HC-016A-SS1",
      "101 HC 016B": "101-HC-016B-SS1",
      "101 IC 015": "101-IC-015-SS1",
      "101 BM 001": "101-BM-001",
    },
  },
  "3": {
    stages: [
      "1. Penerimaan & Pencacahan Awal",
      "2. Pengeringan Mekanis (Dewatering)",
      "3. Pencacahan Utama & Pengayakan",
      "4. Air Classification & Pencacahan Sekunder",
      "5. Pengeringan Termal (Rotary Drum Dryer)",
      "6. Transportasi Akhir, Furnace & Pengepakan",
      "7. Utility & Lainnya",
    ],
    topology: {
      // Tahap 1
      "103-WL-001":       { order: 1,  stage: 0, mode: "series", from: "Bunker Area", to: "103-OGC-001" },
      "103-OGC-001":      { order: 2,  stage: 0, mode: "series", from: "103-WL-001", to: "103-BPS-001 & 103-MGC-001" },
      "103-MGC-001":      { order: 3,  stage: 0, mode: "parallel", group: "feeding", branch: "A", branchLabel: "Jalur Hopper", from: "103-OGC-001", to: "103-HP-001" },
      "103-HP-001":       { order: 4,  stage: 0, mode: "parallel", group: "feeding", branch: "A", branchLabel: "Jalur Hopper", from: "103-MGC-001", to: "103-HC-00-SS1" },
      "103-BPS-001":      { order: 5,  stage: 0, mode: "parallel", group: "feeding", branch: "B", branchLabel: "Jalur Bulky Shredder", from: "103-OGC-001", to: "103-HC-00-SS1" },
      "103-HC-00-SS1":    { order: 6,  stage: 0, mode: "series", from: "103-BPS-001 & 103-HP-001", to: "103-HCIC-001-SS1" },
      // Tahap 2
      "103-HCIC-001-SS1": { order: 7,  stage: 1, mode: "series", from: "103-HC-00-SS1", to: "103-HC-003A-SS1 & 103-CD-002" },
      "103-HC-003A-SS1":  { order: 8,  stage: 1, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Dewatering 1.1", from: "103-HCIC-001-SS1", to: "103-CD-001" },
      "103-CD-001":       { order: 9,  stage: 1, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Dewatering 1.1", from: "103-HC-003A-SS1", to: "103-HCIC-002B-SS1" },
      "103-CD-002":       { order: 10, stage: 1, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Dewatering 1.2", from: "103-HCIC-001-SS1", to: "103-HCIC-002A-SS1" },
      "103-HCIC-002B-SS1":{ order: 11, stage: 1, mode: "parallel", group: "dewatering", branch: "A", branchLabel: "Dewatering 1.1", from: "103-CD-001", to: "103-PS-001" },
      "103-HCIC-002A-SS1":{ order: 12, stage: 1, mode: "parallel", group: "dewatering", branch: "B", branchLabel: "Dewatering 1.2", from: "103-CD-002", to: "103-PS-001" },
      // Tahap 3
      "103-PS-001":       { order: 13, stage: 2, mode: "series", from: "103-HCIC-002A/B-SS1", to: "103-HCIC-009-SS1" },
      "103-HCIC-009-SS1": { order: 14, stage: 2, mode: "series", from: "103-PS-001", to: "103-HCIC-005-SS1" },
      "103-HCIC-005-SS1": { order: 15, stage: 2, mode: "series", from: "103-HCIC-009-SS1", to: "103-DS-001" },
      "103-DS-001":       { order: 16, stage: 2, mode: "series", from: "103-HCIC-005-SS1", to: "103-HCIC-003-SS1 & 103-HC-005-SS1" },
      "103-HC-005-SS1":   { order: 17, stage: 2, mode: "side", from: "103-DS-001", to: "101-HCIC-004 (Line Residu)" },
      // Tahap 4
      "103-HCIC-003-SS1": { order: 18, stage: 3, mode: "series", from: "103-DS-001", to: "103-WS-001" },
      "103-WS-001":       { order: 19, stage: 3, mode: "series", from: "103-HCIC-003-SS1", to: "103-HC-010A-SS1 & 103-HC-010B-SS1" },
      "103-HC-010A-SS1":  { order: 20, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-WS-001", to: "103-SS-001" },
      "103-HC-010B-SS1":  { order: 21, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-WS-001", to: "103-SS-002" },
      "103-SS-001":       { order: 22, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-HC-010A-SS1", to: "103-HCIC-004A-SS1" },
      "103-SS-002":       { order: 23, stage: 3, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-HC-010B-SS1", to: "103-HCIC-004B-SS1" },
      // Tahap 5
      "103-HCIC-004A-SS1":{ order: 24, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-SS-001", to: "103-SCFH-A" },
      "103-HCIC-004B-SS1":{ order: 25, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-SS-002", to: "103-SCFH-B" },
      "103-SCFH-A":       { order: 26, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-HCIC-004A-SS1", to: "103-RD-001" },
      "103-SCFH-B":       { order: 27, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-HCIC-004B-SS1", to: "103-RD-002" },
      "103-FH-001":       { order: 28, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-SCFH-A", to: "103-RD-001" },
      "103-FH-002":       { order: 29, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-SCFH-B", to: "103-RD-002" },
      "103-RD-001":       { order: 30, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-SCFH-A & 103-HC-016A-SS1", to: "103-HCIC-006A-SS1" },
      "103-RD-002":       { order: 31, stage: 4, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-SCFH-B & 103-HC-016B-SS1", to: "103-HCIC-006B-SS1" },
      // Tahap 6
      "103-HCIC-006A-SS1":{ order: 32, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-RD-001", to: "103-IC-011A-SS1" },
      "103-HCIC-006B-SS1":{ order: 33, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-RD-002", to: "103-IC-011B-SS1" },
      "103-IC-011A-SS1":  { order: 34, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-HCIC-006A-SS1", to: "103-IC-015-SS1 & 103-IC-012-SS1" },
      "103-IC-011B-SS1":  { order: 35, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-HCIC-006B-SS1", to: "103-IC-015-SS1 & 103-IC-012-SS1" },
      "103-IC-012-SS1":   { order: 36, stage: 5, mode: "series", from: "103-IC-011A/B-SS1", to: "103-HC-016A-SS1 & 103-HC-016B-SS1" },
      "103-HC-016A-SS1":  { order: 37, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "A", branchLabel: "Train A (1.1)", from: "103-IC-012-SS1", to: "103-RD-001 (Furnace)" },
      "103-HC-016B-SS1":  { order: 38, stage: 5, mode: "parallel", group: "secondary_dryer", branch: "B", branchLabel: "Train B (1.2)", from: "103-IC-012-SS1", to: "103-RD-002 (Furnace)" },
      "103-IC-015-SS1":   { order: 39, stage: 5, mode: "series", from: "103-IC-011A/B-SS1", to: "103-BM-001" },
      "103-BM-001":       { order: 40, stage: 5, mode: "series", from: "103-IC-015-SS1", to: "103-SSL-001" },
      "103-SSL-001":      { order: 41, stage: 5, mode: "series", from: "103-BM-001", to: "RDF in Bale (End Process)" },
      // Utility & Lainnya
      "103 -":            { order: 42, stage: 6, mode: "side", from: "Rotary Drum Dryer / Furnace", to: "Stack Emisi (APC)" },
      "IST":              { order: 43, stage: 6, mode: "side", from: "-", to: "-" },
    },
    legacyMap: {
      "103 HCIC 00": "103-HC-00-SS1",
      "103 HCIC 01": "103-HCIC-001-SS1",
      "103 HC 03A": "103-HC-003A-SS1",
      "103 HCIC 02A": "103-HCIC-002A-SS1",
      "103 HCIC 02B": "103-HCIC-002B-SS1",
      "103 HCIC 05": "103-HCIC-005-SS1",
      "103 HCIC 03": "103-HCIC-003-SS1",
      "103 HC 10A": "103-HC-010A-SS1",
      "103 HC 10B": "103-HC-010B-SS1",
      "103 HCIC 04A": "103-HCIC-004A-SS1",
      "103 HCIC 04B": "103-HCIC-004B-SS1",
      "103 HCIC 06A": "103-HCIC-006A-SS1",
      "103 HCIC 06B": "103-HCIC-006B-SS1",
      "103 IC 11A": "103-IC-011A-SS1",
      "103 IC 11B": "103-IC-011B-SS1",
      "103 IC 15": "103-IC-015-SS1",
      "103 IC 12": "103-IC-012-SS1",
      "103 HC 16A": "103-HC-016A-SS1",
      "103 HC 16B": "103-HC-016B-SS1",
      "103 CD 001": "103-CD-001",
      "103 CD 002": "103-CD-002",
      "103 PS 001": "103-PS-001",
      "103 DS 001": "103-DS-001",
      "103 WS 001": "103-WS-001",
      "103 SS 001": "103-SS-001",
      "103 SS 002": "103-SS-002",
      "103 RD 001": "103-RD-001",
      "103 RD 002": "103-RD-002",
      "103 BM 001": "103-BM-001",
      "Feeding Hood 3.1": "103-FH-001",
      "Feeding Hood 3.2": "103-FH-002",
    },
  },
};

function resolvePfdNode(lineVal, rawCode) {
  const ln = String(lineVal || "").trim();
  const cfg = PFD_CONFIG_BY_LINE[ln];
  const code = String(rawCode || "").trim();
  if (!cfg || !code) return null;
  const canonical = cfg.legacyMap[code] || code;
  return cfg.topology[canonical]
    ? { line: ln, canonical, stageLabel: cfg.stages[cfg.topology[canonical].stage] || `Line ${ln}`, ...cfg.topology[canonical] }
    : null;
}

function populateKodeByLine(lineVal, selectEl, equipmentInputEl, includeInactive = false) {
  if (!lineVal) {
    selectEl.innerHTML = `<option value="">-- Pilih Line dulu --</option>`;
    selectEl.disabled = true;
    equipmentInputEl.value = "";
    return;
  }
  const filtered = state.equipments.filter(
    (eq) => String(eq.line) === String(lineVal) && (includeInactive || eq.is_active !== false)
  );
  selectEl.disabled = false;

  const pfdCfg = PFD_CONFIG_BY_LINE[String(lineVal)];
  if (pfdCfg) {
    const fallbackStageIdx = pfdCfg.stages.length - 1;
    const sorted = [...filtered].sort((a, b) => {
      const oa = resolvePfdNode(lineVal, a.kode_mesin)?.order ?? 999;
      const ob = resolvePfdNode(lineVal, b.kode_mesin)?.order ?? 999;
      return oa !== ob ? oa - ob : a.kode_mesin.localeCompare(b.kode_mesin);
    });
    const byStage = new Map();
    for (const eq of sorted) {
      const stIdx = resolvePfdNode(lineVal, eq.kode_mesin)?.stage ?? fallbackStageIdx;
      const stLabel = pfdCfg.stages[stIdx] || pfdCfg.stages[fallbackStageIdx];
      if (!byStage.has(stLabel)) byStage.set(stLabel, []);
      byStage.get(stLabel).push(eq);
    }
    let html = `<option value="">-- Pilih Kode Mesin (Urut Alur PFD) --</option>`;
    for (const [stageLabel, items] of byStage.entries()) {
      html += `<optgroup label="${escapeHtml(stageLabel)}">` +
        items
          .map(
            (eq) =>
              `<option value="${escapeHtml(eq.kode_mesin)}" data-name="${escapeHtml(eq.jenis_equipment)}">${escapeHtml(eq.kode_mesin)} — ${escapeHtml(eq.jenis_equipment)}</option>`
          )
          .join("") +
        `</optgroup>`;
    }
    selectEl.innerHTML = html;
    return;
  }

  selectEl.innerHTML =
    `<option value="">-- Pilih Kode Mesin --</option>` +
    filtered
      .map(
        (eq) =>
          `<option value="${escapeHtml(eq.kode_mesin)}" data-name="${escapeHtml(eq.jenis_equipment)}">${escapeHtml(eq.kode_mesin)} — ${escapeHtml(eq.jenis_equipment)}</option>`
      )
      .join("");
}

$("fLine").addEventListener("change", () => {
  impactManualOverride.f = false;
  populateKodeByLine($("fLine").value, $("fKode"), $("fEquipment"), false);
  evaluatePfdImpact("f", true);
});

$("fKode").addEventListener("change", () => {
  impactManualOverride.f = false;
  const opt = $("fKode").selectedOptions[0];
  $("fEquipment").value = opt && opt.dataset.name ? opt.dataset.name : "";
  evaluatePfdImpact("f", true);
});

$("eLine").addEventListener("change", () => {
  impactManualOverride.e = false;
  populateKodeByLine($("eLine").value, $("eKode"), $("eEquipment"), true);
  evaluatePfdImpact("e", true);
});

$("eKode").addEventListener("change", () => {
  impactManualOverride.e = false;
  const opt = $("eKode").selectedOptions[0];
  $("eEquipment").value = opt && opt.dataset.name ? opt.dataset.name : "";
  evaluatePfdImpact("e", true);
});

$("fKategori").addEventListener("change", () => {
  populateDescriptionSelect($("fKategori").value, $("fDeskripsiSelect"), $("fDeskripsiManual"));
});
$("fDeskripsiSelect").addEventListener("change", () => {
  toggleManualDescription($("fDeskripsiSelect"), $("fDeskripsiManual"));
});
$("eKategori").addEventListener("change", () => {
  populateDescriptionSelect($("eKategori").value, $("eDeskripsiSelect"), $("eDeskripsiManual"));
});
$("eDeskripsiSelect").addEventListener("change", () => {
  toggleManualDescription($("eDeskripsiSelect"), $("eDeskripsiManual"));
});

// --- Main Form Time & Media Helpers ---
function renderFormMediaPreviews() {
  renderMediaChips("fReportPreview", state.formReportMedia, (idx) => {
    state.formReportMedia.splice(idx, 1);
    renderFormMediaPreviews();
  });
  renderMediaChips("fResolvePreview", state.formResolveMedia, (idx) => {
    state.formResolveMedia.splice(idx, 1);
    renderFormMediaPreviews();
  });
}

$("fReportFiles").addEventListener("change", async (e) => {
  await uploadMediaFiles(e.target.files, state.formReportMedia, renderFormMediaPreviews);
  e.target.value = "";
});

$("fResolveFiles").addEventListener("change", async (e) => {
  await uploadMediaFiles(e.target.files, state.formResolveMedia, renderFormMediaPreviews);
  e.target.value = "";
});

// Direct camera photo & video capture handlers (mobile-friendly)
document.querySelectorAll("[data-camera-target]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.cameraTarget);
    if (input) input.click();
  });
});

[
  ["fReportCamPhoto", () => state.formReportMedia, renderFormMediaPreviews],
  ["fReportCamVideo", () => state.formReportMedia, renderFormMediaPreviews],
  ["fResolveCamPhoto", () => state.formResolveMedia, renderFormMediaPreviews],
  ["fResolveCamVideo", () => state.formResolveMedia, renderFormMediaPreviews],
  ["eReportCamPhoto", () => state.editReportMedia, renderEditMediaPreviews],
  ["eReportCamVideo", () => state.editReportMedia, renderEditMediaPreviews],
  ["eResolveCamPhoto", () => state.editResolveMedia, renderEditMediaPreviews],
  ["eResolveCamVideo", () => state.editResolveMedia, renderEditMediaPreviews],
].forEach(([inputId, getTargetArr, renderFn]) => {
  $(inputId)?.addEventListener("change", async (e) => {
    await uploadMediaFiles(e.target.files, getTargetArr(), renderFn);
    e.target.value = "";
  });
});

function resetLogFormDefaults() {
  $("fTanggalMasuk").value = getLocalDateStr();
  $("fJamMasuk").value = getLocalTimeStr();
  $("fTanggalSelesai").value = "";
  $("fJamSelesai").value = "";
  populateDescriptionSelect($("fKategori").value, $("fDeskripsiSelect"), $("fDeskripsiManual"));
  $("fDeskripsiCatatan").value = "";
  $("fMenghambatProduksi").checked = false;
  impactManualOverride.f = false;
  syncImpactToggle("f");
  evaluatePfdImpact("f", false);
  $("fPic").value = "";
  $("fKegiatanPerbaikan").value = "";
  state.formReportMedia = [];
  state.formResolveMedia = [];
  renderFormMediaPreviews();
}

$("nowMasukBtn").addEventListener("click", () => {
  $("fTanggalMasuk").value = getLocalDateStr();
  $("fJamMasuk").value = getLocalTimeStr();
});

$("clearSelesaiFormBtn").addEventListener("click", () => {
  $("fTanggalSelesai").value = "";
  $("fJamSelesai").value = "";
});

$("resetFormBtn").addEventListener("click", () => {
  $("logForm").reset();
  populateKodeByLine("", $("fKode"), $("fEquipment"), false);
  resetLogFormDefaults();
});

// --- Create Problem Log ---
$("logForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.currentUser || state.currentUser.role === "guest") {
    showToast("Mode Guest tidak dapat menambah log. Hubungi teknisi in-charge.");
    return;
  }
  const payload = {
    line: $("fLine").value,
    kode: $("fKode").value,
    nama_equipment: $("fEquipment").value,
    kategori: $("fKategori").value,
    // Fitur Severity dinonaktifkan sementara — pakai nilai default agar kompatibel dengan kolom DB
    status: $("fStatus") ? $("fStatus").value : (state.statuses[0] || "moderate"),
    shift: $("fShift").value,
    tanggal_problem_masuk: $("fTanggalMasuk").value,
    jam_problem_masuk: $("fJamMasuk").value,
    pelapor: state.currentUser ? (state.currentUser.full_name || state.currentUser.username) : "",
    deskripsi_kendala: readDescriptionValue($("fDeskripsiSelect"), $("fDeskripsiManual"), $("fDeskripsiCatatan")),
    menghambat_produksi: $("fMenghambatProduksi").checked,
    pic_teknisi: $("fPic").value.trim(),
    deskripsi_kegiatan_perbaikan: $("fKegiatanPerbaikan").value.trim(),
    estimasi_normal: $("fEstimasiNormal") ? $("fEstimasiNormal").value.trim() : "",
    perlu_eskalasi: $("fPerluEskalasi") ? $("fPerluEskalasi").value === "true" : false,
    lampiran_report: state.formReportMedia,
    lampiran_resolve: state.formResolveMedia,
    tanggal_problem_selesai: $("fTanggalSelesai").value,
    jam_problem_selesai: $("fJamSelesai").value,
    created_by_id: state.currentUser ? state.currentUser.id : null,
    created_by_name: state.currentUser ? (state.currentUser.full_name || state.currentUser.username) : null,
  };

  try {
    const created = await api("/api/logs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.logs.push(created);
    renderAll();
    populateDescriptionSelect($("fKategori").value, $("fDeskripsiSelect"), $("fDeskripsiManual"));
    $("fDeskripsiCatatan").value = "";
    $("fMenghambatProduksi").checked = false;
    impactManualOverride.f = false;
    syncImpactToggle("f");
    evaluatePfdImpact("f", true);
    $("fKegiatanPerbaikan").value = "";
    $("fTanggalSelesai").value = "";
    $("fJamSelesai").value = "";
    state.formReportMedia = [];
    state.formResolveMedia = [];
    renderFormMediaPreviews();
    $("fTanggalMasuk").value = getLocalDateStr();
    $("fJamMasuk").value = getLocalTimeStr();
    showToast(`Problem #${created.id} berhasil dicatat`);
  } catch (err) {
    showToast("Gagal menyimpan: " + err.message);
  }
});

// --- Render KPIs & Category Breakdown ---
function renderDashboard() {
  const total = state.logs.length;
  const openLogs = state.logs.filter((l) => !l.tanggal_problem_selesai || !l.jam_problem_selesai);
  const criticalOpen = openLogs.filter((l) => l.status === "critical").length;
  const totalMinutes = calcMergedDowntimeMinutes(
    state.logs.filter((l) => l.menghambat_produksi === true)
  );

  $("kpiTotal").textContent = total;
  $("kpiOpen").textContent = openLogs.length;
  if ($("kpiCriticalOpen")) $("kpiCriticalOpen").textContent = criticalOpen;
  $("kpiDowntime").textContent = formatDuration(totalMinutes);

  const counts = {};
  state.categories.forEach((c) => (counts[c] = 0));
  state.logs.forEach((l) => {
    counts[l.kategori] = (counts[l.kategori] || 0) + 1;
  });

  const maxVal = Math.max(1, ...Object.values(counts));
  $("categoryBars").innerHTML = Object.entries(counts)
    .map(([cat, count]) => {
      const pct = Math.round((count / maxVal) * 100);
      return `
        <div class="cat-item">
          <div class="cat-top">
            <span>${escapeHtml(cat)}</span>
            <span>${count}</span>
          </div>
          <div class="cat-track">
            <div class="cat-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

// --- Role-Based Log Action Buttons ---
function renderLogActionButtons(log, isResolved) {
  const cu = state.currentUser;
  if (!cu || cu.role === "guest") return "";
  const isAdminUser = cu.role === "admin";
  const isOwner = log.created_by_id && log.created_by_id === cu.id;
  const canEdit = isAdminUser || isOwner || hasPermit("edit_all_logs");
  const canDelete = isAdminUser || hasPermit("delete_logs");

  let btns = "";
  if (!isResolved && canEdit) {
    btns += `<button type="button" class="btn btn-success btn-sm" onclick="openEditLogModal(${log.id}, true)">Selesaikan</button>`;
  }
  if (canEdit) {
    btns += `<button type="button" class="btn btn-ghost btn-sm" onclick="openEditLogModal(${log.id}, false)">Edit</button>`;
  } else {
    btns += `<button type="button" class="btn btn-ghost btn-sm" onclick="requestEditLog(${log.id})">Minta Edit</button>`;
  }
  if (canDelete) {
    btns += `<button type="button" class="btn btn-danger btn-sm" onclick="deleteLog(${log.id})">Hapus</button>`;
  }
  return btns;
}

// --- Render Logs Table ---
function getFilteredLogs() {
  const q = $("filterSearch").value.trim().toLowerCase();
  const prog = $("filterProgress").value;
  const line = $("filterLine").value;
  const kat = $("filterKategori").value;
  const stat = $("filterStatus") ? $("filterStatus").value : "all";
  const dFrom = $("filterDateFrom").value;
  const dTo = $("filterDateTo").value;

  return state.logs
    .filter((l) => {
      const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
      if (prog === "open" && isResolved) return false;
      if (prog === "resolved" && !isResolved) return false;
      if (line !== "all" && String(l.line) !== line) return false;
      if (kat !== "all" && l.kategori !== kat) return false;
      if (stat !== "all" && l.status !== stat) return false;
      if (dFrom && l.tanggal_problem_masuk < dFrom) return false;
      if (dTo && l.tanggal_problem_masuk > dTo) return false;
      if (q) {
        const kegiatan = l.deskripsi_kegiatan_perbaikan || l.tindakan || "";
        const hay = `${l.id} ${l.kode} ${l.nama_equipment} ${l.deskripsi_kendala} ${kegiatan} ${l.pelapor} ${l.pic_teknisi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.id) - Number(a.id));
}

const LOGS_PER_PAGE = 20;

function renderLogsTable() {
  const allFiltered = getFilteredLogs();
  const totalPages = Math.max(1, Math.ceil(allFiltered.length / LOGS_PER_PAGE));
  if (state.logsPage > totalPages) state.logsPage = totalPages;
  if (state.logsPage < 1) state.logsPage = 1;

  const startIdx = (state.logsPage - 1) * LOGS_PER_PAGE;
  const rows = allFiltered.slice(startIdx, startIdx + LOGS_PER_PAGE);

  if (allFiltered.length === 0) {
    $("logCountInfo").textContent = `0 dari ${state.logs.length} log`;
  } else {
    $("logCountInfo").textContent = `${startIdx + 1}–${startIdx + rows.length} dari ${allFiltered.length} log`;
  }

  const pagEl = $("logsPagination");
  if (pagEl) {
    pagEl.classList.toggle("hidden", totalPages <= 1);
    $("logsPageInfo").textContent = `Halaman ${state.logsPage} dari ${totalPages}`;
    $("logsPrevPageBtn").disabled = state.logsPage <= 1;
    $("logsNextPageBtn").disabled = state.logsPage >= totalPages;
  }

  if (rows.length === 0) {
    $("logsTableBody").innerHTML = `<tr><td colspan="14" class="muted" style="text-align:center;padding:24px;">Tidak ada data log yang sesuai filter.</td></tr>`;
    return;
  }

  const lineFilter = $("filterLine")?.value || "all";
  const dFrom = $("filterDateFrom")?.value || "";
  const dTo = $("filterDateTo")?.value || "";
  const toTs = (d, t) => `${d || "0000-00-00"} ${(t || "00:00:00").padEnd(8, ":00").slice(0, 8)}`;

  const oldestRow = rows[rows.length - 1];
  const minTs = toTs(oldestRow.tanggal_problem_masuk, oldestRow.jam_problem_masuk);
  const newestRow = rows[0];
  const maxTs = state.logsPage === 1 ? "9999-99-99 99:99:99" : toTs(newestRow.tanggal_problem_masuk, newestRow.jam_problem_masuk);

  const prodEvents = [];
  (state.prodSessions || []).forEach((s) => {
    if (lineFilter !== "all" && String(s.line) !== String(lineFilter)) return;
    if (dFrom && s.tanggal < dFrom) return;
    if (dTo && s.tanggal > dTo) return;
    if (s.waktu_mulai) {
      const ts = toTs(s.tanggal, s.waktu_mulai);
      if (ts >= minTs && ts <= maxTs) {
        prodEvents.push({ type: "prod_start", ts, session: s });
      }
    }
    if (s.waktu_selesai) {
      const ts = toTs(s.tanggal, s.waktu_selesai);
      if (ts >= minTs && ts <= maxTs) {
        prodEvents.push({ type: "prod_stop", ts, session: s });
      }
    }
  });

  const timeline = [
    ...rows.map((l) => ({ type: "log", ts: toTs(l.tanggal_problem_masuk, l.jam_problem_masuk), log: l })),
    ...prodEvents,
  ].sort((a, b) => b.ts.localeCompare(a.ts));

  let lastShift = null;
  $("logsTableBody").innerHTML = timeline
    .map((item) => {
      if (item.type === "prod_start") {
        const s = item.session;
        return `
          <tr class="log-event-row log-event-start">
            <td colspan="14">
              <div class="log-event-block">
                <span>▶ <strong>WAKTU MULAI PRODUKSI</strong> — Line ${escapeHtml(s.line)}${s.shift ? ` (${escapeHtml(s.shift)})` : ""}</span>
                <span class="mono">${escapeHtml(s.tanggal)} ${escapeHtml(s.waktu_mulai)}${s.created_by ? ` • ${escapeHtml(s.created_by)}` : ""}</span>
              </div>
            </td>
          </tr>
        `;
      }
      if (item.type === "prod_stop") {
        const s = item.session;
        return `
          <tr class="log-event-row log-event-stop">
            <td colspan="14">
              <div class="log-event-block">
                <span>⏹ <strong>STOP PRODUKSI</strong> — Line ${escapeHtml(s.line)}${s.shift ? ` (${escapeHtml(s.shift)})` : ""}${s.durasi_menit != null ? ` • Durasi: ${formatDuration(s.durasi_menit)}` : ""}</span>
                <span class="mono">${escapeHtml(s.tanggal)} ${escapeHtml(s.waktu_selesai)}${s.catatan ? ` • ${escapeHtml(s.catatan)}` : ""}</span>
              </div>
            </td>
          </tr>
        `;
      }

      const l = item.log;
      const kegiatan = l.deskripsi_kegiatan_perbaikan || l.tindakan || "";
      const inferShift = (timeStr) => {
        const hh = parseInt(String(timeStr || "").split(":")[0], 10);
        if (Number.isNaN(hh)) return "";
        if (hh >= 8 && hh < 16) return "Shift 1";
        if (hh >= 16 && hh < 24) return "Shift 2";
        return "Shift 3";
      };

      let shiftBlockHtml = "";
      const curShift = String(l.shift || "").trim() || inferShift(l.jam_problem_masuk);
      if (curShift && curShift !== lastShift) {
        const shiftLabel = lastShift === null
          ? `🔄 <strong>SHIFT: ${escapeHtml(curShift)}</strong>`
          : `🔄 <strong>PERGANTIAN SHIFT</strong> — ${escapeHtml(curShift)}`;
        shiftBlockHtml = `
          <tr class="log-event-row log-event-shift">
            <td colspan="14">
              <div class="log-event-block">
                <span>${shiftLabel}</span>
                <span class="mono">${escapeHtml(l.tanggal_problem_masuk)}</span>
              </div>
            </td>
          </tr>
        `;
      }
      if (curShift) lastShift = curShift;

      const textCombined = `${l.kategori || ""} ${l.deskripsi_kendala || ""} ${kegiatan}`.toLowerCase();
      let logEventBlockHtml = "";
      if (String(l.kategori || "").toLowerCase() === "start feeding" || textCombined.includes("start feeding")) {
        logEventBlockHtml += `
          <tr class="log-event-row log-event-start">
            <td colspan="14">
              <div class="log-event-block">
                <span>▶ <strong>WAKTU MULAI PRODUKSI</strong> — Line ${escapeHtml(l.line)}${curShift ? ` (${escapeHtml(curShift)})` : ""}</span>
                <span class="mono">${escapeHtml(l.tanggal_problem_masuk)} ${escapeHtml(l.jam_problem_masuk)}</span>
              </div>
            </td>
          </tr>
        `;
      } else if (textCombined.includes("stop feeding") || textCombined.includes("stop produksi")) {
        logEventBlockHtml += `
          <tr class="log-event-row log-event-stop">
            <td colspan="14">
              <div class="log-event-block">
                <span>⏹ <strong>STOP PRODUKSI</strong> — Line ${escapeHtml(l.line)}${curShift ? ` (${escapeHtml(curShift)})` : ""}</span>
                <span class="mono">${escapeHtml(l.tanggal_problem_masuk)} ${escapeHtml(l.jam_problem_masuk)}</span>
              </div>
            </td>
          </tr>
        `;
      }

      const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
      const sevBadge = l.status === "critical" ? "badge-critical" : "badge-moderate";
      const impactBadge = l.menghambat_produksi === true
        ? `<span class="badge badge-critical" style="font-size:10px;">Hambat Produksi</span>`
        : `<span class="badge badge-inactive" style="font-size:10px;">Lokal Alat</span>`;
      const progBadge = isResolved
        ? `<span class="badge badge-resolved">Resolved</span>`
        : `<span class="badge badge-open">Open</span>`;
      const repFiles = asArray(l.lampiran_report);
      const resFiles = asArray(l.lampiran_resolve);
      const docBtns = [];
      if (repFiles.length > 0) {
        docBtns.push(`<button type="button" class="doc-btn" onclick="openLogMedia(${l.id}, 'report')">📷 Report (${repFiles.length})</button>`);
      }
      if (resFiles.length > 0) {
        docBtns.push(`<button type="button" class="doc-btn" onclick="openLogMedia(${l.id}, 'resolve')">✅ Resolve (${resFiles.length})</button>`);
      }

      return `${shiftBlockHtml}${logEventBlockHtml}
        <tr>
          <td class="mono">#${l.id}</td>
          <td class="mono">${escapeHtml(l.tanggal_problem_masuk)}<br>${escapeHtml(l.jam_problem_masuk)}</td>
          <td>Line ${escapeHtml(l.line)}</td>
          <td>
            <strong class="mono">${escapeHtml(l.kode)}</strong><br>
            <span class="muted">${escapeHtml(l.nama_equipment)}</span>
          </td>
          <td><span class="badge badge-cat">${escapeHtml(l.kategori)}</span></td>
          <td>${escapeHtml(l.deskripsi_kendala)}</td>
          <td>${kegiatan ? escapeHtml(kegiatan) : `<span class="muted">-</span>`}</td>
          <td><div class="doc-badges">${docBtns.length ? docBtns.join("") : `<span class="muted">-</span>`}</div></td>
          <!-- <td><span class="badge ${sevBadge}">${escapeHtml(l.status)}</span>${impactBadge}</td> -->
          <td>${impactBadge}</td>
          <td>${progBadge}</td>
          <td class="mono">${isResolved ? `${escapeHtml(l.tanggal_problem_selesai)}<br>${escapeHtml(l.jam_problem_selesai)}` : `<span class="muted">Belum selesai</span>`}</td>
          <td class="mono">${formatDuration(l.durasi_menit)}</td>
          <td>
            <div>${escapeHtml(l.pelapor || "-")}</div>
            ${l.pic_teknisi ? `<div class="muted">PIC: ${escapeHtml(l.pic_teknisi)}</div>` : ""}
            ${l.created_by_name ? `<div class="muted" style="font-size:11px;">By: ${escapeHtml(l.created_by_name)}</div>` : ""}
          </td>
          <td>
            <div class="actions-cell">
              ${(!isGuest() || hasGuestPermit("view_wa_report")) ? `<button type="button" class="btn btn-secondary btn-sm" onclick="openWaReportModal(${l.id})">Report WA</button>` : ""}
              ${renderLogActionButtons(l, isResolved)}
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

["filterSearch", "filterProgress", "filterLine", "filterKategori", "filterStatus", "filterDateFrom", "filterDateTo"].forEach((id) => {
  const el = $(id);
  if (!el) return;
  const onFilterChange = () => {
    state.logsPage = 1;
    renderLogsTable();
  };
  el.addEventListener("input", onFilterChange);
  el.addEventListener("change", onFilterChange);
});

$("refreshTimbanganBtn")?.addEventListener("click", () => loadTimbanganData(true));

async function loadTimbanganData(forceRefresh = false) {
  if (!isAdmin() && !hasPermit("manage_timbangan")) return;
  const btn = $("refreshTimbanganBtn");
  const updEl = $("timbanganUpdatedAt");
  const base = getScadaApiBase();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Memuat...";
  }
  try {
    const res = await fetch(`${base}/api/timbangan${forceRefresh ? "?refresh=1" : ""}`, {
      headers: { "ngrok-skip-browser-warning": "true" },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok || !json.data) throw new Error(json.error || `HTTP ${res.status}`);
    state.timbanganLive = json.data;
    const upd = json.data.updatedAt
      ? new Date(json.data.updatedAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "medium" })
      : "-";
    if (updEl) updEl.textContent = `Update Timbangan: ${upd} • Dwelling: ${json.data.dwellingMin ?? "-"} mnt`;
    renderDashTimbangan();
  } catch (err) {
    if (updEl) updEl.textContent = `Timbangan tidak terhubung (${err.message})`;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Refresh Timbangan";
    }
  }
}

function renderDashTimbangan() {
  const stripEl = $("timbanganSummaryStrip");
  const tbody = $("dashTimbanganTableBody");
  if (!tbody) return;

  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const lineFilter = $("dashFilterLine")?.value || "all";
  const todayStr = getLocalDateStr();
  const live = state.timbanganLive;

  const histRows = (state.timbanganHistory || []).filter((r) => {
    if (dFrom && r.tanggal < dFrom) return false;
    if (dTo && r.tanggal > dTo) return false;
    return true;
  });

  const byDateLine = new Map();
  for (const r of histRows) {
    byDateLine.set(`${r.tanggal}|${r.line}`, r);
  }
  if (live && (!dFrom || todayStr >= dFrom) && (!dTo || todayStr <= dTo)) {
    for (const ln of ["1", "2", "3"]) {
      byDateLine.set(`${todayStr}|${ln}`, {
        tanggal: todayStr,
        line: ln,
        input_kg: live.lines?.[ln]?.kg || 0,
        input_rit: live.lines?.[ln]?.rit || 0,
      });
    }
    byDateLine.set(`${todayStr}|ALL`, {
      tanggal: todayStr,
      line: "ALL",
      input_kg: live.totalKg || 0,
      input_rit: live.totalRit || 0,
      residu_out_kg: live.outputs?.residuKg || 0,
      rdf_out_kg: live.outputs?.rdfKg || 0,
      rdf_out_rit: live.outputs?.rdfRit || 0,
      b3_out_kg: live.outputs?.b3Kg || 0,
      dwelling_min: live.dwellingMin,
    });
  }

  const allMerged = Array.from(byDateLine.values());
  if (allMerged.length === 0) {
    if (stripEl) stripEl.innerHTML = "";
    tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:18px;">Belum ada data timbangan pada rentang filter ini. Klik "Refresh Timbangan" atau isi histori DB.</td></tr>`;
    return;
  }

  const allSummaryRows = allMerged.filter((r) => r.line === "ALL");
  const totalInKg = allSummaryRows.reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
  const totalRit = allSummaryRows.reduce((s, r) => s + (Number(r.input_rit) || 0), 0);
  const totalResKg = allSummaryRows.reduce((s, r) => s + (Number(r.residu_out_kg) || 0), 0);
  const totalRdfOutKg = allSummaryRows.reduce((s, r) => s + (Number(r.rdf_out_kg) || 0), 0);
  const totalLainnyaKg = allSummaryRows.reduce((s, r) => s + (Number(r.b3_out_kg) || 0), 0);
  const dwellVals = allSummaryRows.map((r) => Number(r.dwelling_min)).filter((v) => Number.isFinite(v) && v > 0);
  const avgDwell = dwellVals.length > 0 ? (dwellVals.reduce((a, b) => a + b, 0) / dwellVals.length).toFixed(1) : "-";

  const baleWeightInfo = getActualBaleWeightInfo(allSummaryRows);
  const kgPerBale = baleWeightInfo.kgPerBale;
  const baleWeightTag = formatBaleWeightTag(baleWeightInfo);
  const baleFiltered = getFilteredBaleHistory();
  const totalActBales = baleFiltered.reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
  const totalActRdfKg = totalActBales * kgPerBale;

  if (stripEl) {
    const inTon = (totalInKg / 1000).toFixed(1);
    const resTon = (totalResKg / 1000).toFixed(1);
    const actRdfTon = (totalActRdfKg / 1000).toFixed(1);
    const rdfOutTon = (totalRdfOutKg / 1000).toFixed(1);
    const lainnyaTon = (totalLainnyaKg / 1000).toFixed(1);
    const resRatio = totalInKg > 0 ? ((totalResKg / totalInKg) * 100).toFixed(1) : "0.0";
    const actRdfRatio = totalInKg > 0 ? ((totalActRdfKg / totalInKg) * 100).toFixed(1) : "0.0";
    const lainnyaRatio = totalInKg > 0 ? ((totalLainnyaKg / totalInKg) * 100).toFixed(1) : "0.0";

    const refEnd = dTo || todayStr;
    const calLines = ["1", "2", "3"].map((ln) => {
      const c = (state.bunkerCalibrations || []).find((x) => String(x.line) === ln && x.tanggal <= refEnd);
      return { ln, kg: c ? Number(c.stok_awal_kg) || 0 : null, tgl: c ? c.tanggal : null };
    });
    const hasAnyCal = calLines.some((c) => c.kg !== null);
    const totalExistTon = (calLines.reduce((s, c) => s + (c.kg || 0), 0) / 1000).toFixed(1);
    const existDetail = hasAnyCal
      ? calLines.map((c) => `L${c.ln}: ${c.kg !== null ? (c.kg / 1000).toFixed(1) + "T" : "-"}`).join(" • ")
      : "Belum dikalibrasi";

    const inByLine = ["1", "2", "3"].map((ln) => {
      const kg = allMerged.filter((r) => String(r.line) === ln).reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
      return `L${ln}: ${(kg / 1000).toFixed(1)}T`;
    }).join(" • ");

    const deltaRdfKg = totalActRdfKg - totalRdfOutKg;
    const deltaRdfTon = (Math.abs(deltaRdfKg) / 1000).toFixed(1);
    const deltaRdfBales = kgPerBale > 0 ? Math.round(Math.abs(deltaRdfKg) / kgPerBale) : 0;
    const deltaSign = deltaRdfKg > 0 ? "+" : deltaRdfKg < 0 ? "-" : "";
    const deltaLabel = deltaRdfKg > 0 ? "Naik / Tertahan" : deltaRdfKg < 0 ? "Turun / Terserap" : "Seimbang";
    const deltaColor = deltaRdfKg > 0 ? "#d97706" : deltaRdfKg < 0 ? "#10b981" : "#64748b";
    const offtakePct = totalActRdfKg > 0
      ? ((totalRdfOutKg / totalActRdfKg) * 100).toFixed(1) + "%"
      : totalRdfOutKg > 0 ? ">100%" : "0.0%";

    const gudangCal = (state.bunkerCalibrations || []).find((c) => String(c.line) === "GUDANG_RDF" && c.tanggal <= refEnd);
    let gudangSaldoHtml = `<span class="muted" style="font-size:12px;">Belum ada patokan awal</span>`;
    if (gudangCal) {
      const calTs = gudangCal.created_at ? new Date(gudangCal.created_at).getTime() : 0;
      const prodAfterDayKg = (state.baleHistory || [])
        .filter((r) => r.tanggal > gudangCal.tanggal && r.tanggal <= refEnd)
        .reduce((s, r) => s + (Number(r.total_bale) || 0), 0) * kgPerBale;
      const prodSameDayAfterCalKg = calTs > 0
        ? (state.baleTimelineEvents || [])
            .filter((ev) => ev && ev.ts > calTs && getLocalDateStr(new Date(ev.ts)) === gudangCal.tanggal && gudangCal.tanggal <= refEnd)
            .reduce((s, ev) => s + (Number(ev.delta) || 0), 0) * kgPerBale
        : 0;
      const prodSinceKg = prodAfterDayKg + prodSameDayAfterCalKg;
      const outSinceKg = (state.timbanganHistory || [])
        .filter((r) => String(r.line) === "ALL" && r.tanggal > gudangCal.tanggal && r.tanggal <= refEnd)
        .reduce((s, r) => s + (Number(r.rdf_out_kg) || 0), 0);
      const dmgSinceKg = (state.damagedBales || [])
        .filter((d) => {
          if (d.tanggal > gudangCal.tanggal && d.tanggal <= refEnd) return true;
          if (d.tanggal === gudangCal.tanggal && d.tanggal <= refEnd) {
            const dTs = d.created_at ? new Date(d.created_at).getTime() : 0;
            return calTs > 0 && dTs > calTs;
          }
          return false;
        })
        .reduce((s, d) => s + (Number(d.berat_kg) || 0), 0);
      const gudangSaldoKg = Math.max(0, (Number(gudangCal.stok_awal_kg) || 0) + prodSinceKg - outSinceKg - dmgSinceKg);
      const gudangSaldoTon = (gudangSaldoKg / 1000).toFixed(1);
      const gudangSaldoBales = kgPerBale > 0 ? Math.round(gudangSaldoKg / kgPerBale) : 0;
      gudangSaldoHtml = `<strong style="font-size:16px;color:#0f172a;">${gudangSaldoTon} Ton</strong> <span class="muted" style="font-size:11px;">(${kgPerBale > 0 ? `~${gudangSaldoBales} Bale • ` : ""}${escapeHtml(baleWeightTag)} • sejak ${escapeHtml(gudangCal.tanggal)})</span>`;
    }
    const gudangCalBtnHtml = isAdmin()
      ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openGudangCalModal()" style="padding:3px 8px;font-size:11px;">📍 ${gudangCal ? "Update Patokan" : "Set Patokan Gudang"}</button> <button type="button" class="btn btn-ghost btn-sm" onclick="openDamagedBaleModal()" style="padding:3px 8px;font-size:11px;">⚠️ + Bale Rusak</button>`
      : "";

    stripEl.innerHTML = `
      <div style="background:var(--bg-muted,#f8fafc);padding:12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:6px;">📦 Exist (Stok Awal Bunker)</div>
        <div style="font-size:18px;font-weight:700;">${hasAnyCal ? `${totalExistTon} Ton` : "-"}</div>
        <div class="muted" style="font-size:11px;margin-top:4px;">${existDetail}</div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#2563eb;margin-bottom:6px;">📥 Penambahan (Masuk)</div>
        <div style="font-size:18px;font-weight:700;">${inTon} Ton <span class="muted" style="font-size:11px;">(${totalRit} rit)</span></div>
        <div class="muted" style="font-size:11px;margin-top:4px;">${inByLine} • Dwell: ${avgDwell} mnt</div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);grid-column:span 2 / span 2;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#059669;margin-bottom:6px;">📤 Keluar</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;">
          <div>
            <div class="muted" style="font-size:11px;">Produk (RDF)</div>
            <div style="font-size:16px;font-weight:700;color:#10b981;">${actRdfTon} Ton <span class="muted" style="font-size:11px;">(${actRdfRatio}%)</span></div>
            <div class="muted" style="font-size:10px;">Kirim Timbangan: ${rdfOutTon} T</div>
          </div>
          <div>
            <div class="muted" style="font-size:11px;">Residu</div>
            <div style="font-size:16px;font-weight:700;color:#d97706;">${resTon} Ton <span class="muted" style="font-size:11px;">(${resRatio}%)</span></div>
          </div>
          <div>
            <div class="muted" style="font-size:11px;">Limbah B3 / Lainnya</div>
            <div style="font-size:16px;font-weight:700;color:#64748b;">${lainnyaTon} Ton <span class="muted" style="font-size:11px;">(${lainnyaRatio}%)</span></div>
          </div>
        </div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div>
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#0f172a;margin-bottom:2px;">🏭 Gudang Produk RDF (Pergerakan &amp; Estimasi Stok)</div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin-top:4px;">
            <div>
              <span class="muted" style="font-size:11px;">Estimasi Isi Gudang:</span>
              <div>${gudangSaldoHtml} ${gudangCalBtnHtml}</div>
            </div>
            <div>
              <span class="muted" style="font-size:11px;">Δ Periode Terpilih:</span>
              <div style="font-size:15px;font-weight:700;color:${deltaColor};">${deltaSign}${deltaRdfTon} Ton <span class="muted" style="font-size:11px;font-weight:500;">(${deltaLabel} • ~${deltaRdfBales} Bale)</span></div>
            </div>
          </div>
        </div>
        <div style="text-align:right;">
          <div class="muted" style="font-size:11px;">Rasio Penyerapan Kirim (Off-take)</div>
          <div style="font-size:16px;font-weight:700;color:#2563eb;">${offtakePct} <span class="muted" style="font-size:11px;font-weight:400;">(${rdfOutTon}T kirim / ${actRdfTon}T prod)</span></div>
        </div>
        <div style="width:100%;height:180px;margin-top:6px;"><canvas id="chartGudangBale"></canvas></div>
      </div>
    `;

    if (typeof Chart !== "undefined" && $("chartGudangBale")) {
      if (dashChartInstances.gudangBale) {
        dashChartInstances.gudangBale.destroy();
        delete dashChartInstances.gudangBale;
      }
      const dateSet = new Set();
      const prodByDate = new Map();
      const outByDate = new Map();
      for (const r of baleFiltered) {
        if (!r.tanggal) continue;
        dateSet.add(r.tanggal);
        prodByDate.set(r.tanggal, (prodByDate.get(r.tanggal) || 0) + (Number(r.total_bale) || 0));
      }
      for (const r of allSummaryRows) {
        if (!r.tanggal) continue;
        dateSet.add(r.tanggal);
        outByDate.set(r.tanggal, (outByDate.get(r.tanggal) || 0) + (kgPerBale > 0 ? Math.round((Number(r.rdf_out_kg) || 0) / kgPerBale) : 0));
      }
      const labels = Array.from(dateSet).sort();
      dashChartInstances.gudangBale = new Chart($("chartGudangBale"), {
        type: "bar",
        data: {
          labels,
          datasets: [
            { label: "Bale Produksi", data: labels.map((d) => prodByDate.get(d) || 0), backgroundColor: "#10b981", borderRadius: 4 },
            { label: `Bale Terkirim (${kgPerBale > 0 ? `${Math.round(kgPerBale)} kg/bale aktual` : "belum ada data rit"})`, data: labels.map((d) => outByDate.get(d) || 0), backgroundColor: "#2563eb", borderRadius: 4 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "top", labels: { boxWidth: 12, font: { size: 11 } } } },
          scales: { y: { beginAtZero: true } },
        },
      });
    }
  }

  const targetLines = lineFilter !== "all" && ["1", "2", "3"].includes(lineFilter) ? [lineFilter] : ["1", "2", "3"];
  tbody.innerHTML = targetLines.map((ln) => {
    const lineRows = allMerged.filter((r) => String(r.line) === ln);
    const inKg = lineRows.reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
    const inRit = lineRows.reduce((s, r) => s + (Number(r.input_rit) || 0), 0);
    const estMinBale = kgPerBale > 0 ? Math.round((inKg * 0.65) / kgPerBale) : 0;
    const estMaxBale = kgPerBale > 0 ? Math.round((inKg * 0.70) / kgPerBale) : 0;
    const estRdfMidTon = ((inKg * 0.675) / 1000).toFixed(1);

    const actBales = baleFiltered
      .filter((r) => String(r.line || "1") === ln)
      .reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
    const actKg = actBales * kgPerBale;
    const processedEstKg = Math.round(actKg / 0.675);
    const deltaBunkerKg = inKg - processedEstKg;
    const deltaTon = (deltaBunkerKg / 1000).toFixed(1);
    const deltaBadge = deltaBunkerKg >= 0
      ? `<span class="badge badge-resolved">+${deltaTon} Ton (Naik)</span>`
      : `<span class="badge badge-moderate">${deltaTon} Ton (Pakai Stok)</span>`;
    const yieldPct = inKg > 0 ? `${((actKg / inKg) * 100).toFixed(1)}%` : "-";

    const refEnd = dTo || todayStr;
    const cal = (state.bunkerCalibrations || []).find((c) => String(c.line) === ln && c.tanggal <= refEnd);
    let saldoStr = `<span class="muted">-</span>`;
    if (cal) {
      const inSince = (state.timbanganHistory || [])
        .filter((r) => String(r.line) === ln && r.tanggal >= cal.tanggal && r.tanggal <= refEnd)
        .reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
      const baleSince = (state.baleHistory || [])
        .filter((r) => String(r.line || "1") === ln && r.tanggal >= cal.tanggal && r.tanggal <= refEnd)
        .reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
      const procSince = Math.round((baleSince * kgPerBale) / 0.675);
      const dmgAddKg = (state.damagedBales || []).reduce((sum, d) => {
        if (!d.tanggal || d.tanggal < cal.tanggal || d.tanggal > refEnd) return sum;
        const linesArr = String(d.active_lines || "").split(",").map((x) => x.trim()).filter(Boolean);
        if (!linesArr.includes(ln) || linesArr.length === 0) return sum;
        return sum + ((Number(d.berat_kg) || 0) / linesArr.length);
      }, 0);
      const saldoKg = Math.max(0, (Number(cal.stok_awal_kg) || 0) + inSince + dmgAddKg - procSince);
      saldoStr = `<strong>${(saldoKg / 1000).toFixed(1)} Ton</strong><div class="muted" style="font-size:10px;">sejak ${escapeHtml(cal.tanggal)}</div>`;
    }

    return `
      <tr>
        <td><strong>Line ${ln}</strong></td>
        <td class="mono">${(inKg / 1000).toFixed(1)} Ton <span class="muted">(${inRit} rit)</span></td>
        <td class="mono">${estRdfMidTon} Ton <span class="muted">(${estMinBale}–${estMaxBale} Bale)</span></td>
        <td class="mono"><strong>${actBales} Bale</strong> <span class="muted">(${(actKg / 1000).toFixed(1)} Ton)</span></td>
        <td class="mono">${(processedEstKg / 1000).toFixed(1)} Ton</td>
        <td>${deltaBadge}</td>
        <td class="mono">${saldoStr}</td>
        <td class="mono"><strong>${yieldPct}</strong></td>
      </tr>
    `;
  }).join("");
}

document.addEventListener("click", (e) => {
  const tip = e.target.closest?.(".info-tip");
  document.querySelectorAll(".info-tip.active").forEach((el) => {
    if (el !== tip) el.classList.remove("active");
  });
  if (tip) {
    e.stopPropagation();
    tip.classList.toggle("active");
  }
});

$("dashToggleChartBtn")?.addEventListener("click", () => {
  const sec = $("dashChartsSection");
  if (!sec) return;
  dashChartsVisible = !dashChartsVisible;
  sec.classList.toggle("hidden", !dashChartsVisible);
  $("dashToggleChartBtn").textContent = dashChartsVisible ? "📊 Sembunyikan Chart" : "📊 Tampilkan Chart";
  if (dashChartsVisible) renderDashCharts();
});

let dashChartsVisible = false;
let lastDashData = { rows: [], baleRows: [], prodRows: [] };
const dashChartInstances = {};

function renderDashCharts() {
  if (typeof Chart === "undefined") {
    showToast("Library Chart.js belum termuat. Cek koneksi internet.", "error");
    return;
  }
  const { rows, baleRows, prodRows } = lastDashData;

  // Executive Summary: MTTR & Availability
  const execEl = $("dashExecSummary");
  if (execEl) {
    const resolvedRows = rows.filter((l) => Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai));
    const resolvedMinutes = resolvedRows.reduce((s, l) => s + getEffectiveDurationMinutes(l).minutes, 0);
    const mttr = resolvedRows.length > 0 ? Math.round(resolvedMinutes / resolvedRows.length) : 0;

    const totalProdMin = (prodRows || []).reduce((s, p) => s + getProdSessionMinutes(p).minutes, 0);
    const blockingMin = rows
      .filter((l) => l.menghambat_produksi === true)
      .reduce((s, l) => s + getEffectiveDurationMinutes(l).minutes, 0);
    const availability = totalProdMin > 0
      ? `${Math.max(0, ((totalProdMin - blockingMin) / totalProdMin) * 100).toFixed(1)}%`
      : "-";

    const totalBaleAll = (baleRows || []).reduce((s, b) => s + (Number(b.total_bale) || 0), 0);
    const avgBalePerHour = totalProdMin > 0 ? totalBaleAll / (totalProdMin / 60) : 0;
    const estLostBales = avgBalePerHour > 0 ? Math.round((blockingMin / 60) * avgBalePerHour) : 0;
    const estLostTons = (estLostBales * getActualTonPerBale()).toFixed(1);

    execEl.innerHTML = `
      <div style="background:var(--bg-muted,#f8fafc);padding:10px 12px;border-radius:8px;border:1px solid var(--border,#e2e8f0);">
        <div class="muted" style="font-size:11px;">MTTR (Rata-rata Perbaikan) <span class="info-tip" data-tip="Mean Time To Repair: Total durasi problem Resolved dibagi jumlah problem Resolved">i</span></div>
        <div style="font-size:18px;font-weight:700;">${mttr > 0 ? formatDuration(mttr) : "-"}</div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:10px 12px;border-radius:8px;border:1px solid var(--border,#e2e8f0);">
        <div class="muted" style="font-size:11px;">Availability Produksi <span class="info-tip" data-tip="(Total Jam Produksi - Downtime Hambat Produksi) / Total Jam Produksi x 100%">i</span></div>
        <div style="font-size:18px;font-weight:700;">${availability}</div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:10px 12px;border-radius:8px;border:1px solid var(--border,#e2e8f0);">
        <div class="muted" style="font-size:11px;">Downtime Hambat Produksi <span class="info-tip" data-tip="Total durasi kendala yang menghambat jalannya produksi (tidak termasuk Lokal Alat)">i</span></div>
        <div style="font-size:18px;font-weight:700;color:#ef4444;">${formatDuration(blockingMin)}</div>
      </div>
      <div style="background:var(--bg-muted,#f8fafc);padding:10px 12px;border-radius:8px;border:1px solid var(--border,#e2e8f0);">
        <div class="muted" style="font-size:11px;">Est. Potensi Hilang <span class="info-tip" data-tip="Estimasi output yang hilang akibat Downtime Hambat Produksi berdasarkan rata-rata Bale/jam &amp; berat bale aktual jembatan timbang (24 bale/rit)">i</span></div>
        <div style="font-size:18px;font-weight:700;color:#d97706;">${avgBalePerHour > 0 ? `~${estLostTons} Ton (${estLostBales} Bale)` : "-"}</div>
      </div>
    `;
  }

  const makeOrReplace = (id, config) => {
    const canvas = $(id);
    if (!canvas) return;
    if (dashChartInstances[id]) {
      dashChartInstances[id].destroy();
    }
    dashChartInstances[id] = new Chart(canvas.getContext("2d"), config);
  };

  const _cMode = window._chartPerLineModes || (window._chartPerLineModes = {});
  const _lineHex = { "1": "#2563eb", "2": "#f59e0b", "3": "#10b981" };
  const _lineKeys = ["1", "2", "3"];

  // 1. Top 5 Mesin Downtime Terlama (Menit)
  const equipMap = new Map();
  rows.forEach((l) => {
    const ln = String(l.line || "1");
    const key = _cMode.topEquip ? `[L${ln}] ${l.kode} (${l.nama_equipment})` : `${l.kode} (${l.nama_equipment})`;
    const { minutes } = getEffectiveDurationMinutes(l);
    const cur = equipMap.get(key) || { total: 0, line: ln };
    cur.total += minutes;
    equipMap.set(key, cur);
  });
  const topEquip = _cMode.topEquip
    ? _lineKeys.flatMap((ln) =>
        Array.from(equipMap.entries())
          .filter(([, v]) => v.line === ln)
          .sort((a, b) => b[1].total - a[1].total)
          .slice(0, 3)
      )
    : Array.from(equipMap.entries())
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 5);
  makeOrReplace("chartTopEquip", {
    type: "bar",
    data: {
      labels: topEquip.map(([k]) => (k.length > 26 ? `${k.slice(0, 24)}…` : k)),
      datasets: [{
        label: "Downtime (menit)",
        data: topEquip.map(([, v]) => v.total),
        backgroundColor: _cMode.topEquip
          ? topEquip.map(([, v]) => _lineHex[v.line] || "#64748b")
          : "#ef4444",
        borderRadius: 6,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true } },
    },
  });

  // 2. Distribusi Problem per Kategori
  const catMap = new Map();
  rows.forEach((l) => {
    const cat = l.kategori || "Lainnya";
    catMap.set(cat, (catMap.get(cat) || 0) + 1);
  });
  const catEntries = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  if (_cMode.category) {
    const cats = catEntries.map(([k]) => k);
    makeOrReplace("chartByCategory", {
      type: "bar",
      data: {
        labels: cats,
        datasets: _lineKeys.map((ln) => ({
          label: `Line ${ln}`,
          data: cats.map((c) => rows.filter((l) => (l.kategori || "Lainnya") === c && String(l.line || "1") === ln).length),
          backgroundColor: _lineHex[ln],
          borderRadius: 4,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    });
  } else {
    makeOrReplace("chartByCategory", {
      type: "doughnut",
      data: {
        labels: catEntries.map(([k]) => k),
        datasets: [{
          data: catEntries.map(([, v]) => v),
          backgroundColor: ["#3b82f6", "#f59e0b", "#10b981", "#8b5cf6", "#ef4444", "#06b6d4", "#64748b"],
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
      },
    });
  }

  // 3. Tren Downtime Harian (Menit)
  const dayMap = new Map();
  const dayLineMap = { "1": new Map(), "2": new Map(), "3": new Map() };
  rows.forEach((l) => {
    const d = l.tanggal_problem_masuk || "-";
    const ln = String(l.line || "1");
    const { minutes } = getEffectiveDurationMinutes(l);
    dayMap.set(d, (dayMap.get(d) || 0) + minutes);
    if (dayLineMap[ln]) dayLineMap[ln].set(d, (dayLineMap[ln].get(d) || 0) + minutes);
  });
  const dayEntries = Array.from(dayMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const dtDays = dayEntries.map(([d]) => d);
  makeOrReplace("chartDailyTrend", {
    type: _cMode.dailyTrend ? "line" : "bar",
    data: {
      labels: dtDays,
      datasets: _cMode.dailyTrend
        ? _lineKeys.map((ln) => ({
            label: `Line ${ln}`,
            data: dtDays.map((d) => dayLineMap[ln].get(d) || 0),
            borderColor: _lineHex[ln],
            backgroundColor: _lineHex[ln],
            tension: 0.25,
          }))
        : [{
            label: "Total Downtime (menit)",
            data: dayEntries.map(([, v]) => v),
            backgroundColor: "#f59e0b",
            borderRadius: 6,
          }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: Boolean(_cMode.dailyTrend), position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: { y: { beginAtZero: true } },
    },
  });

  // 4. Total Produksi Bale per Line (or Harian stacked per Line)
  if (_cMode.baleLine) {
    const bDates = Array.from(new Set((baleRows || []).map((b) => b.tanggal || "").filter(Boolean))).sort();
    makeOrReplace("chartBaleLine", {
      type: "bar",
      data: {
        labels: bDates,
        datasets: _lineKeys.map((ln) => ({
          label: `Line ${ln}`,
          data: bDates.map((d) =>
            (baleRows || []).filter((b) => b.tanggal === d && String(b.line || "1") === ln).reduce((s, b) => s + (Number(b.total_bale) || 0), 0)
          ),
          backgroundColor: _lineHex[ln],
          borderRadius: 4,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    });
  } else {
    const baleLineMap = new Map();
    (baleRows || []).forEach((b) => {
      const ln = `Line ${b.line || "1"}`;
      baleLineMap.set(ln, (baleLineMap.get(ln) || 0) + (Number(b.total_bale) || 0));
    });
    const baleEntries = Array.from(baleLineMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    makeOrReplace("chartBaleLine", {
      type: "bar",
      data: {
        labels: baleEntries.map(([ln]) => ln),
        datasets: [{
          label: "Total Bale",
          data: baleEntries.map(([, v]) => v),
          backgroundColor: "#10b981",
          borderRadius: 6,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true } },
      },
    });
  }

  // 5. Perbandingan Downtime per Line (Hambat Produksi vs Lokal Alat, or Harian stacked per Line)
  if (_cMode.dtCompare) {
    makeOrReplace("chartDowntimeCompare", {
      type: "bar",
      data: {
        labels: dtDays,
        datasets: _lineKeys.map((ln) => ({
          label: `Line ${ln}`,
          data: dtDays.map((d) => dayLineMap[ln].get(d) || 0),
          backgroundColor: _lineHex[ln],
          borderRadius: 4,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    });
  } else {
    const dtLineMap = new Map();
    rows.forEach((l) => {
      const ln = `Line ${l.line || "1"}`;
      const { minutes } = getEffectiveDurationMinutes(l);
      if (!dtLineMap.has(ln)) dtLineMap.set(ln, { prod: 0, local: 0 });
      const entry = dtLineMap.get(ln);
      if (l.menghambat_produksi === true) entry.prod += minutes;
      else entry.local += minutes;
    });
    const dtEntries = Array.from(dtLineMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    makeOrReplace("chartDowntimeCompare", {
      type: "bar",
      data: {
        labels: dtEntries.map(([ln]) => ln),
        datasets: [
          {
            label: "Hambat Produksi (menit)",
            data: dtEntries.map(([, v]) => v.prod),
            backgroundColor: "#ef4444",
            borderRadius: 4,
          },
          {
            label: "Lokal Alat (menit)",
            data: dtEntries.map(([, v]) => v.local),
            backgroundColor: "#64748b",
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    });
  }

  // 6. Tren Downtime vs Output Produksi (Bale) - Time Series
  const baleDayMap = new Map();
  const baleDayLineMap = { "1": new Map(), "2": new Map(), "3": new Map() };
  (baleRows || []).forEach((b) => {
    const d = b.tanggal || "-";
    const ln = String(b.line || "1");
    baleDayMap.set(d, (baleDayMap.get(d) || 0) + (Number(b.total_bale) || 0));
    if (baleDayLineMap[ln]) baleDayLineMap[ln].set(d, (baleDayLineMap[ln].get(d) || 0) + (Number(b.total_bale) || 0));
  });
  const allDates = Array.from(new Set([...baleDayMap.keys(), ...dayMap.keys()])).sort((a, b) => a.localeCompare(b));
  makeOrReplace("chartProdVsDowntime", {
    type: "bar",
    data: {
      labels: allDates,
      datasets: _cMode.prodVsDt
        ? [
            ..._lineKeys.map((ln) => ({
              label: `Bale L${ln}`,
              data: allDates.map((d) => baleDayLineMap[ln].get(d) || 0),
              backgroundColor: _lineHex[ln],
              borderRadius: 4,
              yAxisID: "y",
            })),
            ..._lineKeys.map((ln) => ({
              label: `DT L${ln} (m)`,
              type: "line",
              data: allDates.map((d) => dayLineMap[ln].get(d) || 0),
              borderColor: _lineHex[ln],
              borderDash: [4, 3],
              tension: 0.25,
              yAxisID: "y1",
            })),
          ]
        : [
            {
              label: "Total Bale",
              data: allDates.map((d) => baleDayMap.get(d) || 0),
              backgroundColor: "rgba(16, 185, 129, 0.75)",
              borderRadius: 6,
              yAxisID: "y",
            },
            {
              label: "Total Downtime (menit)",
              type: "line",
              data: allDates.map((d) => dayMap.get(d) || 0),
              borderColor: "#ef4444",
              backgroundColor: "#ef4444",
              tension: 0.25,
              yAxisID: "y1",
            },
          ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: {
        y: { type: "linear", position: "left", beginAtZero: true, title: { display: true, text: "Bale" } },
        y1: { type: "linear", position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: "Menit" } },
      },
    },
  });

  // 7. Tonase In vs Out (Ton) — Timbangan DB + Live + Out Produksi (Bale)
  const dFromT = $("dashDateFrom")?.value || "";
  const dToT = $("dashDateTo")?.value || "";
  const lineFilterT = $("dashFilterLine")?.value || "all";
  const todayStrT = getLocalDateStr();
  const tonByDateLine = new Map();
  for (const r of (state.timbanganHistory || [])) {
    if (dFromT && r.tanggal < dFromT) continue;
    if (dToT && r.tanggal > dToT) continue;
    tonByDateLine.set(`${r.tanggal}|${r.line}`, r);
  }
  const liveT = state.timbanganLive;
  if (liveT && (!dFromT || todayStrT >= dFromT) && (!dToT || todayStrT <= dToT)) {
    for (const ln of ["1", "2", "3"]) {
      tonByDateLine.set(`${todayStrT}|${ln}`, {
        tanggal: todayStrT,
        line: ln,
        input_kg: liveT.lines?.[ln]?.kg || 0,
      });
    }
    tonByDateLine.set(`${todayStrT}|ALL`, {
      tanggal: todayStrT,
      line: "ALL",
      input_kg: liveT.totalKg || 0,
      rdf_out_kg: liveT.outputs?.rdfKg || 0,
      residu_out_kg: liveT.outputs?.residuKg || 0,
    });
  }
  const tonAllRows = Array.from(tonByDateLine.values());
  const isSingleLine = lineFilterT !== "all" && ["1", "2", "3"].includes(lineFilterT);
  const tonPerLineMode = Boolean(window._tonasePerLineMode);
  const _tpbTon = getActualTonPerBale();

  const tonMetaEl = $("chartTonaseInOutMeta");
  if (tonPerLineMode) {
    const lineList = isSingleLine ? [lineFilterT] : ["1", "2", "3"];
    const inPerLn = lineList.map((ln) =>
      tonAllRows.filter((r) => String(r.line) === ln).reduce((s, r) => s + (Number(r.input_kg) || 0), 0) / 1000
    );
    const prodPerLn = lineList.map((ln) =>
      (baleRows || []).filter((b) => String(b.line || "1") === ln).reduce((s, b) => s + (Number(b.total_bale) || 0), 0) * _tpbTon
    );
    if (tonMetaEl) {
      tonMetaEl.textContent = lineList
        .map((ln, i) => `L${ln}: In ${inPerLn[i].toFixed(1)}T / Prod ${prodPerLn[i].toFixed(1)}T`)
        .join(" • ");
    }
    makeOrReplace("chartTonaseInOut", {
      type: "bar",
      data: {
        labels: lineList.map((ln) => `Line ${ln}`),
        datasets: [
          {
            label: "Tonase In (T)",
            data: inPerLn.map((v) => Number(v.toFixed(1))),
            backgroundColor: "#2563eb",
            borderRadius: 5,
          },
          {
            label: "Out Produksi Bale (T)",
            data: prodPerLn.map((v) => Number(v.toFixed(1))),
            backgroundColor: "#16a34a",
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, title: { display: true, text: "Ton" } } },
      },
    });
  } else {
    const tonDatesSet = new Set();
    const tonInMap = new Map();
    const tonOutProdMap = new Map();
    const tonOutRdfMap = new Map();
    const tonOutResMap = new Map();
    for (const r of tonAllRows) {
      if (!r.tanggal) continue;
      if (isSingleLine && String(r.line) === lineFilterT) {
        tonDatesSet.add(r.tanggal);
        tonInMap.set(r.tanggal, (tonInMap.get(r.tanggal) || 0) + (Number(r.input_kg) || 0) / 1000);
      } else if (!isSingleLine && String(r.line) === "ALL") {
        tonDatesSet.add(r.tanggal);
        tonInMap.set(r.tanggal, (tonInMap.get(r.tanggal) || 0) + (Number(r.input_kg) || 0) / 1000);
        tonOutRdfMap.set(r.tanggal, (tonOutRdfMap.get(r.tanggal) || 0) + (Number(r.rdf_out_kg) || 0) / 1000);
        tonOutResMap.set(r.tanggal, (tonOutResMap.get(r.tanggal) || 0) + (Number(r.residu_out_kg) || 0) / 1000);
      }
    }
    for (const b of (baleRows || [])) {
      if (!b.tanggal) continue;
      if (isSingleLine && String(b.line || "1") !== lineFilterT) continue;
      tonDatesSet.add(b.tanggal);
      tonOutProdMap.set(b.tanggal, (tonOutProdMap.get(b.tanggal) || 0) + (Number(b.total_bale) || 0) * _tpbTon);
    }
    const tonDates = Array.from(tonDatesSet).sort();
    const sumInT = tonDates.reduce((s, d) => s + (tonInMap.get(d) || 0), 0);
    const sumOutProdT = tonDates.reduce((s, d) => s + (tonOutProdMap.get(d) || 0), 0);
    const sumOutRdfT = tonDates.reduce((s, d) => s + (tonOutRdfMap.get(d) || 0), 0);
    const sumOutResT = tonDates.reduce((s, d) => s + (tonOutResMap.get(d) || 0), 0);
    if (tonMetaEl) {
      tonMetaEl.textContent = tonDates.length === 0
        ? "Belum ada data timbangan pada rentang filter"
        : isSingleLine
          ? `L${lineFilterT} • In: ${sumInT.toFixed(1)} T • Out Produksi: ${sumOutProdT.toFixed(1)} T`
          : `In: ${sumInT.toFixed(1)} T • Out Prod: ${sumOutProdT.toFixed(1)} T • Kirim RDF: ${sumOutRdfT.toFixed(1)} T • Residu: ${sumOutResT.toFixed(1)} T`;
    }
    const tonDatasets = [
      {
        label: isSingleLine ? `Tonase In L${lineFilterT} (T)` : "Tonase In (T)",
        data: tonDates.map((d) => Number((tonInMap.get(d) || 0).toFixed(1))),
        backgroundColor: "#2563eb",
        borderRadius: 4,
      },
      {
        label: isSingleLine ? `Out Produksi L${lineFilterT} (T)` : "Out Produksi (T)",
        data: tonDates.map((d) => Number((tonOutProdMap.get(d) || 0).toFixed(1))),
        backgroundColor: "#16a34a",
        borderRadius: 4,
      },
    ];
    if (!isSingleLine) {
      tonDatasets.push(
        {
          label: "Out Kirim RDF (T)",
          data: tonDates.map((d) => Number((tonOutRdfMap.get(d) || 0).toFixed(1))),
          backgroundColor: "#0ea5e9",
          borderRadius: 4,
        },
        {
          label: "Residu Out (T)",
          data: tonDates.map((d) => Number((tonOutResMap.get(d) || 0).toFixed(1))),
          backgroundColor: "#f59e0b",
          borderRadius: 4,
        }
      );
    }
    makeOrReplace("chartTonaseInOut", {
      type: "bar",
      data: { labels: tonDates, datasets: tonDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, title: { display: true, text: "Ton" } } },
      },
    });
  }

  // 8. Moisture In vs Out (%) — Lab QC Google Sheet
  const labQ = (state.labQuality || []).filter((r) => {
    if (!r || !r.tanggal) return false;
    if (dFromT && r.tanggal < dFromT) return false;
    if (dToT && r.tanggal > dToT) return false;
    if (isSingleLine && String(r.line) !== lineFilterT) return false;
    return r.moisture !== null && r.moisture !== undefined && Number.isFinite(Number(r.moisture));
  });
  const avgOrNull = (arr) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const mInStages = ["bunker", "in_compacting", "secondary_shredder", "ecostar"];
  const pickInMoisture = (rowsSubset) => {
    for (const st of mInStages) {
      const vals = rowsSubset.filter((x) => x.stage === st).map((x) => Number(x.moisture));
      if (vals.length > 0) return Number(avgOrNull(vals).toFixed(1));
    }
    return null;
  };
  const pickOutMoisture = (rowsSubset) => {
    const vals = rowsSubset.filter((x) => x.stage === "baler").map((x) => Number(x.moisture));
    return vals.length > 0 ? Number(avgOrNull(vals).toFixed(1)) : null;
  };
  const moistPerLineMode = Boolean(window._moisturePerLineMode);
  const moistMetaEl = $("chartMoistureInOutMeta");
  if ((state.labQuality || []).length === 0) {
    if (moistMetaEl) moistMetaEl.textContent = "Memuat data Lab QC Google Sheet...";
    if (typeof window.ensureLabSheetsLoaded === "function") {
      window.ensureLabSheetsLoaded(false).then(() => {
        if (dashChartsVisible) renderDashCharts();
      }).catch(() => {});
    }
  }
  if (moistPerLineMode) {
    const lineList = isSingleLine ? [lineFilterT] : ["1", "2", "3"];
    const inPerLn = lineList.map((ln) => pickInMoisture(labQ.filter((x) => String(x.line) === ln)));
    const outPerLn = lineList.map((ln) => pickOutMoisture(labQ.filter((x) => String(x.line) === ln)));
    if (moistMetaEl && (state.labQuality || []).length > 0) {
      moistMetaEl.textContent = lineList
        .map((ln, i) => `L${ln}: ${inPerLn[i] ?? "-"}% → ${outPerLn[i] ?? "-"}%`)
        .join(" • ");
    }
    makeOrReplace("chartMoistureInOut", {
      type: "bar",
      data: {
        labels: lineList.map((ln) => `Line ${ln}`),
        datasets: [
          {
            label: "Moisture In (%)",
            data: inPerLn,
            backgroundColor: "#0ea5e9",
            borderRadius: 5,
          },
          {
            label: "Moisture Out / Bale (%)",
            data: outPerLn,
            backgroundColor: "#16a34a",
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, max: 100, title: { display: true, text: "%" } } },
      },
    });
  } else {
    const mByDate = new Map();
    for (const r of labQ) {
      if (!mByDate.has(r.tanggal)) mByDate.set(r.tanggal, []);
      mByDate.get(r.tanggal).push(r);
    }
    const moistDates = Array.from(mByDate.keys()).sort();
    const moistInSeries = moistDates.map((d) => pickInMoisture(mByDate.get(d)));
    const moistOutSeries = moistDates.map((d) => pickOutMoisture(mByDate.get(d)));
    const avgInAll = avgOrNull(moistInSeries.filter((v) => v !== null));
    const avgOutAll = avgOrNull(moistOutSeries.filter((v) => v !== null));
    if (moistMetaEl && (state.labQuality || []).length > 0) {
      if (moistDates.length === 0) {
        moistMetaEl.textContent = "Belum ada data moisture pada rentang filter";
      } else {
        const inTxt = avgInAll !== null ? `${avgInAll.toFixed(1)}%` : "-";
        const outTxt = avgOutAll !== null ? `${avgOutAll.toFixed(1)}%` : "-";
        const diffTxt = avgInAll !== null && avgOutAll !== null ? ` • Δ ${(avgOutAll - avgInAll).toFixed(1)}%` : "";
        moistMetaEl.textContent = `Avg In: ${inTxt} • Avg Out (Bale): ${outTxt}${diffTxt}`;
      }
    }
    makeOrReplace("chartMoistureInOut", {
      type: "line",
      data: {
        labels: moistDates,
        datasets: [
          {
            label: "Moisture In (%)",
            data: moistInSeries,
            borderColor: "#0ea5e9",
            backgroundColor: "rgba(14, 165, 233, 0.15)",
            tension: 0.25,
            spanGaps: true,
          },
          {
            label: "Moisture Out / Bale (%)",
            data: moistOutSeries,
            borderColor: "#16a34a",
            backgroundColor: "rgba(22, 163, 74, 0.15)",
            tension: 0.25,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, max: 100, title: { display: true, text: "%" } } },
      },
    });
  }
}

$("toggleTonasePerLineBtn")?.addEventListener("click", () => {
  window._tonasePerLineMode = !window._tonasePerLineMode;
  const btn = $("toggleTonasePerLineBtn");
  if (btn) btn.textContent = window._tonasePerLineMode ? "Harian" : "Per Line";
  renderDashCharts();
});

$("toggleMoisturePerLineBtn")?.addEventListener("click", () => {
  window._moisturePerLineMode = !window._moisturePerLineMode;
  const btn = $("toggleMoisturePerLineBtn");
  if (btn) btn.textContent = window._moisturePerLineMode ? "Harian" : "Per Line";
  renderDashCharts();
});

document.querySelectorAll(".chart-perline-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.chartKey;
    const modes = window._chartPerLineModes || (window._chartPerLineModes = {});
    modes[key] = !modes[key];
    if (key === "baleLine" || key === "dtCompare") {
      btn.textContent = modes[key] ? "Total" : "Harian";
    } else {
      btn.textContent = modes[key] ? "Gabungan" : "Per Line";
    }
    renderDashCharts();
  });
});

$("toggleAllChartsPerLineBtn")?.addEventListener("click", () => {
  const next = !window._allChartsPerLineActive;
  window._allChartsPerLineActive = next;
  window._tonasePerLineMode = next;
  window._moisturePerLineMode = next;
  const modes = window._chartPerLineModes || (window._chartPerLineModes = {});
  ["topEquip", "category", "dailyTrend", "baleLine", "dtCompare", "prodVsDt"].forEach((k) => {
    modes[k] = next;
  });
  const masterBtn = $("toggleAllChartsPerLineBtn");
  if (masterBtn) masterBtn.textContent = next ? "⇄ Semua Gabungan" : "⇄ Semua Per Line";
  if ($("toggleTonasePerLineBtn")) $("toggleTonasePerLineBtn").textContent = next ? "Harian" : "Per Line";
  if ($("toggleMoisturePerLineBtn")) $("toggleMoisturePerLineBtn").textContent = next ? "Harian" : "Per Line";
  document.querySelectorAll(".chart-perline-btn").forEach((btn) => {
    const key = btn.dataset.chartKey;
    btn.textContent = (key === "baleLine" || key === "dtCompare")
      ? (next ? "Total" : "Harian")
      : (next ? "Gabungan" : "Per Line");
  });
  renderDashCharts();
});

$("logsPrevPageBtn")?.addEventListener("click", () => {
  if (state.logsPage > 1) {
    state.logsPage--;
    renderLogsTable();
  }
});

$("dashReportPrevPageBtn")?.addEventListener("click", () => {
  if (state.dashReportPage > 1) {
    state.dashReportPage--;
    renderAdminDashboard();
  }
});

$("dashReportNextPageBtn")?.addEventListener("click", () => {
  state.dashReportPage++;
  renderAdminDashboard();
});

$("logsNextPageBtn")?.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(getFilteredLogs().length / LOGS_PER_PAGE));
  if (state.logsPage < totalPages) {
    state.logsPage++;
    renderLogsTable();
  }
});

$("resetFilterBtn").addEventListener("click", () => {
  state.logsPage = 1;
  $("filterSearch").value = "";
  $("filterProgress").value = "all";
  $("filterLine").value = "all";
  $("filterKategori").value = "all";
  if ($("filterStatus")) $("filterStatus").value = "all";
  $("filterDateFrom").value = "";
  $("filterDateTo").value = "";
  renderLogsTable();
});

// --- Edit / Resolve Log Modal ---
function updateDurationPreview() {
  const mins = calcDurationMinutes(
    $("eTanggalMasuk").value,
    $("eJamMasuk").value,
    $("eTanggalSelesai").value,
    $("eJamSelesai").value
  );
  $("eDurationPreview").textContent = mins === null ? "Open (Belum selesai)" : formatDuration(mins);
}

function renderEditMediaPreviews() {
  renderMediaChips("eReportPreview", state.editReportMedia, (idx) => {
    state.editReportMedia.splice(idx, 1);
    renderEditMediaPreviews();
  });
  renderMediaChips("eResolvePreview", state.editResolveMedia, (idx) => {
    state.editResolveMedia.splice(idx, 1);
    renderEditMediaPreviews();
  });
}

$("eReportFiles").addEventListener("change", async (e) => {
  await uploadMediaFiles(e.target.files, state.editReportMedia, renderEditMediaPreviews);
  e.target.value = "";
});

$("eResolveFiles").addEventListener("change", async (e) => {
  await uploadMediaFiles(e.target.files, state.editResolveMedia, renderEditMediaPreviews);
  e.target.value = "";
});

window.openEditLogModal = function (id, quickResolve = false) {
  const log = state.logs.find((l) => Number(l.id) === Number(id));
  if (!log) return;

  $("editLogId").value = log.id;
  $("editLogIdLabel").textContent = log.id;
  $("eLine").value = String(log.line);
  populateKodeByLine(log.line, $("eKode"), $("eEquipment"), true);
  $("eKode").value = log.kode;
  if ($("eKode").value !== log.kode && log.kode) {
    const legacyOpt = document.createElement("option");
    legacyOpt.value = log.kode;
    legacyOpt.dataset.name = log.nama_equipment || "";
    legacyOpt.textContent = `${log.kode} — ${log.nama_equipment || ""} (Tag Historis)`;
    $("eKode").appendChild(legacyOpt);
    $("eKode").value = log.kode;
  }
  $("eEquipment").value = log.nama_equipment;
  $("eKategori").value = log.kategori;
  // Fitur Severity dinonaktifkan sementara
  if ($("eStatus")) $("eStatus").value = log.status;
  $("eShift").value = log.shift || "";
  setDescriptionFields(log.kategori, log.deskripsi_kendala || "", $("eDeskripsiSelect"), $("eDeskripsiManual"), $("eDeskripsiCatatan"));
  $("eMenghambatProduksi").checked = Boolean(log.menghambat_produksi);
  $("ePic").value = log.pic_teknisi || "";
  $("eKegiatanPerbaikan").value = log.deskripsi_kegiatan_perbaikan || log.tindakan || "";
  if ($("eEstimasiNormal")) $("eEstimasiNormal").value = log.estimasi_normal || "";
  if ($("ePerluEskalasi")) $("ePerluEskalasi").value = log.perlu_eskalasi ? "true" : "false";
  $("eTanggalMasuk").value = log.tanggal_problem_masuk || "";
  $("eJamMasuk").value = log.jam_problem_masuk || "";
  state.editReportMedia = [...asArray(log.lampiran_report)];
  state.editResolveMedia = [...asArray(log.lampiran_resolve)];
  renderEditMediaPreviews();

  if (quickResolve && (!log.tanggal_problem_selesai || !log.jam_problem_selesai)) {
    $("eTanggalSelesai").value = getLocalDateStr();
    $("eJamSelesai").value = getLocalTimeStr();
    if (!$("ePic").value && state.userName) $("ePic").value = state.userName;
  } else {
    $("eTanggalSelesai").value = log.tanggal_problem_selesai || "";
    $("eJamSelesai").value = log.jam_problem_selesai || "";
  }

  updateDurationPreview();
  impactManualOverride.e = true;
  syncImpactToggle("e");
  evaluatePfdImpact("e", false);
  $("editLogModal").classList.remove("hidden");
};

["eTanggalMasuk", "eJamMasuk", "eTanggalSelesai", "eJamSelesai"].forEach((id) => {
  $(id).addEventListener("input", updateDurationPreview);
  $(id).addEventListener("change", updateDurationPreview);
});

$("fillNowResolveBtn").addEventListener("click", () => {
  $("eTanggalSelesai").value = getLocalDateStr();
  $("eJamSelesai").value = getLocalTimeStr();
  updateDurationPreview();
});

$("clearResolveBtn").addEventListener("click", () => {
  $("eTanggalSelesai").value = "";
  $("eJamSelesai").value = "";
  updateDurationPreview();
});

function closeEditModal() {
  $("editLogModal").classList.add("hidden");
}
$("closeEditModalBtn").addEventListener("click", closeEditModal);
$("cancelEditModalBtn").addEventListener("click", closeEditModal);

$("editLogForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("editLogId").value;
  const payload = {
    line: $("eLine").value,
    kode: $("eKode").value,
    nama_equipment: $("eEquipment").value,
    kategori: $("eKategori").value,
    // Fitur Severity dinonaktifkan sementara — pertahankan nilai lama jika ada
    status: $("eStatus") ? $("eStatus").value : ((state.logs.find((l) => String(l.id) === String(id)) || {}).status || state.statuses[0] || "moderate"),
    shift: $("eShift").value,
    deskripsi_kendala: readDescriptionValue($("eDeskripsiSelect"), $("eDeskripsiManual"), $("eDeskripsiCatatan")),
    menghambat_produksi: $("eMenghambatProduksi").checked,
    pic_teknisi: $("ePic").value.trim(),
    deskripsi_kegiatan_perbaikan: $("eKegiatanPerbaikan").value.trim(),
    estimasi_normal: $("eEstimasiNormal") ? $("eEstimasiNormal").value.trim() : "",
    perlu_eskalasi: $("ePerluEskalasi") ? $("ePerluEskalasi").value === "true" : false,
    lampiran_report: state.editReportMedia,
    lampiran_resolve: state.editResolveMedia,
    tanggal_problem_masuk: $("eTanggalMasuk").value,
    jam_problem_masuk: $("eJamMasuk").value,
    tanggal_problem_selesai: $("eTanggalSelesai").value,
    jam_problem_selesai: $("eJamSelesai").value,
  };

  try {
    const updated = await api(`/api/logs/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    const idx = state.logs.findIndex((l) => Number(l.id) === Number(id));
    if (idx !== -1) state.logs[idx] = updated;
    closeEditModal();
    renderAll();
    showToast(`Log #${id} berhasil diperbarui`);
  } catch (err) {
    showToast("Gagal memperbarui: " + err.message);
  }
});

window.deleteLog = async function (id) {
  if (!state.currentUser || state.currentUser.role !== "admin") {
    showToast("Hanya admin yang dapat menghapus log.");
    return;
  }
  if (!confirm(`Yakin ingin menghapus Problem Log #${id}?`)) return;
  try {
    await api(`/api/logs/${id}`, { method: "DELETE" });
    state.logs = state.logs.filter((l) => Number(l.id) !== Number(id));
    renderAll();
    showToast(`Log #${id} dihapus`);
  } catch (err) {
    showToast("Gagal menghapus: " + err.message);
  }
};

window.requestEditLog = function (id) {
  showToast(`Log #${id}: Hubungi admin untuk meminta perubahan data.`);
};

// --- Master Equipment ---
function renderEquipTable() {
  const q = $("equipSearch").value.trim().toLowerCase();
  const lineFilter = $("equipFilterLine").value;

  const rows = state.equipments
    .filter((eq) => {
      if (lineFilter !== "all" && String(eq.line) !== lineFilter) return false;
      if (q) {
        const pfdNode = resolvePfdNode(eq.line, eq.kode_mesin);
        const hay = `${eq.kode_mesin} ${eq.jenis_equipment} ${eq.line} ${pfdNode ? pfdNode.stageLabel : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const la = String(a.line);
      const lb = String(b.line);
      if (la !== lb) return Number(la) - Number(lb) || la.localeCompare(lb);
      const oa = resolvePfdNode(la, a.kode_mesin)?.order ?? 999;
      const ob = resolvePfdNode(lb, b.kode_mesin)?.order ?? 999;
      if (oa !== ob) return oa - ob;
      return Number(a.id) - Number(b.id);
    });

  $("equipCount").textContent = rows.length;
  $("equipTableBody").innerHTML = rows
    .map((eq) => {
      const activeBadge =
        eq.is_active !== false
          ? `<span class="badge badge-resolved">Aktif</span>`
          : `<span class="badge badge-inactive">Non-aktif</span>`;
      const pfdNode = resolvePfdNode(eq.line, eq.kode_mesin);
      const stageSub = pfdNode
        ? `<div class="muted" style="font-size:11px;margin-top:2px;">PFD #${pfdNode.order} • ${escapeHtml(pfdNode.stageLabel)}</div>`
        : "";
      return `
        <tr>
          <td class="mono">${eq.id}</td>
          <td>Line ${escapeHtml(eq.line)}</td>
          <td class="mono"><strong>${escapeHtml(eq.kode_mesin)}</strong></td>
          <td>${escapeHtml(eq.jenis_equipment)}${stageSub}</td>
          <td>${activeBadge}</td>
          <td>
            <button type="button" class="btn btn-ghost btn-sm" onclick="openEditEquipModal(${eq.id})">Edit</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

$("equipSearch").addEventListener("input", renderEquipTable);
$("equipFilterLine").addEventListener("change", renderEquipTable);

$("equipForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    line: $("eqLine").value.trim(),
    kode_mesin: $("eqKode").value.trim(),
    jenis_equipment: $("eqJenis").value.trim(),
    is_active: true,
  };
  try {
    const created = await api("/api/equipments", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.equipments.push(created);
    $("equipForm").reset();
    populateSelectOptions();
    renderEquipTable();
    showToast(`Equipment ${created.kode_mesin} ditambahkan`);
  } catch (err) {
    showToast("Gagal menambah equipment: " + err.message);
  }
});

window.openEditEquipModal = function (id) {
  const eq = state.equipments.find((x) => Number(x.id) === Number(id));
  if (!eq) return;
  $("editEqId").value = eq.id;
  $("editEqLine").value = eq.line;
  $("editEqKode").value = eq.kode_mesin;
  $("editEqJenis").value = eq.jenis_equipment;
  $("editEqActive").checked = eq.is_active !== false;
  $("editEquipModal").classList.remove("hidden");
};

function closeEquipModal() {
  $("editEquipModal").classList.add("hidden");
}
$("closeEquipModalBtn").addEventListener("click", closeEquipModal);
$("cancelEquipModalBtn").addEventListener("click", closeEquipModal);

$("editEquipForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("editEqId").value;
  const payload = {
    line: $("editEqLine").value.trim(),
    kode_mesin: $("editEqKode").value.trim(),
    jenis_equipment: $("editEqJenis").value.trim(),
    is_active: $("editEqActive").checked,
  };
  try {
    const updated = await api(`/api/equipments/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    const idx = state.equipments.findIndex((x) => Number(x.id) === Number(id));
    if (idx !== -1) state.equipments[idx] = updated;
    closeEquipModal();
    populateSelectOptions();
    renderEquipTable();
    showToast(`Equipment ${updated.kode_mesin} diperbarui`);
  } catch (err) {
    showToast("Gagal memperbarui equipment: " + err.message);
  }
});

// --- Export CSV ---
function escapeCsvCell(val) {
  const s = String(val ?? "");
  if (/[,"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

$("exportCsvBtn").addEventListener("click", () => {
  if (!isSupabaseMode()) {
    window.location.href = "/api/export/csv";
    return;
  }
  const headers = [
    "id",
    "tanggal_problem_masuk",
    "jam_problem_masuk",
    "line",
    "kode",
    "nama equipment",
    "kategori",
    "deskripsi kendala",
    "status",
    "tanggal_problem_selesai",
    "jam_problem_selesai",
    "durasi_menit",
    "shift",
    "pelapor",
    "pic_teknisi",
    "deskripsi_kegiatan_perbaikan",
    "lampiran_report",
    "lampiran_resolve",
  ];
  const lines = [headers.join(",")];
  for (const l of state.logs) {
    const rep = asArray(l.lampiran_report).map((x) => x.name).join("; ");
    const res = asArray(l.lampiran_resolve).map((x) => x.name).join("; ");
    lines.push(
      [
        l.id,
        escapeCsvCell(l.tanggal_problem_masuk),
        escapeCsvCell(l.jam_problem_masuk),
        escapeCsvCell(l.line),
        escapeCsvCell(l.kode),
        escapeCsvCell(l.nama_equipment),
        escapeCsvCell(l.kategori),
        escapeCsvCell(l.deskripsi_kendala),
        escapeCsvCell(l.status),
        escapeCsvCell(l.tanggal_problem_selesai),
        escapeCsvCell(l.jam_problem_selesai),
        l.durasi_menit ?? "",
        escapeCsvCell(l.shift),
        escapeCsvCell(l.pelapor),
        escapeCsvCell(l.pic_teknisi),
        escapeCsvCell(l.deskripsi_kegiatan_perbaikan || l.tindakan || ""),
        escapeCsvCell(rep),
        escapeCsvCell(res),
      ].join(",")
    );
  }
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "plant_problem_logs.csv";
  a.click();
  URL.revokeObjectURL(a.href);
});

// --- Generate WA Report & Copy Image ---
function buildWaReportText(log) {
  const isResolved = Boolean(log.tanggal_problem_selesai && log.jam_problem_selesai);
  const progressLabel = isResolved ? "RESOLVED (SELESAI)" : "OPEN (DALAM PENANGANAN)";
  const sevLabel = String(log.status || "-").toUpperCase();
  const kegiatan = log.deskripsi_kegiatan_perbaikan || log.tindakan || "";
  const repFiles = asArray(log.lampiran_report);
  const resFiles = asArray(log.lampiran_resolve);

  const lines = [
    `*LAPORAN PROBLEM PLANT #${log.id}*`,
    // `Status: *${progressLabel}* | Severity: *${sevLabel}*`,
    `Status: *${progressLabel}*`,
    `--------------------------------`,
    `• *Line:* Line ${log.line}`,
    `• *Mesin:* ${log.kode} (${log.nama_equipment})`,
    `• *Kategori:* ${log.kategori}`,
    log.shift ? `• *Shift:* ${log.shift}` : null,
    `• *Waktu Masuk:* ${log.tanggal_problem_masuk} ${log.jam_problem_masuk}`,
    isResolved ? `• *Waktu Selesai:* ${log.tanggal_problem_selesai} ${log.jam_problem_selesai}` : null,
    isResolved ? `• *Durasi Downtime:* ${formatDuration(log.durasi_menit)}` : null,
    `• *Pelapor:* ${log.pelapor || "-"}`,
    log.pic_teknisi ? `• *PIC Teknisi:* ${log.pic_teknisi}` : null,
    ``,
    `*Deskripsi Kendala:*`,
    log.deskripsi_kendala || "-",
  ].filter((x) => x !== null);

  if (kegiatan) {
    lines.push(``, `*Kegiatan Perbaikan:*`, kegiatan);
  }
  if (repFiles.length > 0) {
    lines.push(``, `*Dokumentasi Report:*`);
    repFiles.forEach((f, i) => lines.push(`${i + 1}. ${f.url}`));
  }
  if (resFiles.length > 0) {
    lines.push(``, `*Dokumentasi Resolve:*`);
    resFiles.forEach((f, i) => lines.push(`${i + 1}. ${f.url}`));
  }
  return lines.join("\n");
}

async function copyImageToClipboard(imageUrl) {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Browser tidak mendukung salin gambar langsung ke clipboard.");
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error("Gagal memuat gambar untuk disalin."));
    img.src = imageUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);

  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!pngBlob) throw new Error("Gagal mengonversi gambar ke PNG.");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
}

window.openWaReportModal = function (id) {
  const log = state.logs.find((l) => Number(l.id) === Number(id));
  if (!log) return;

  $("waLogIdLabel").textContent = log.id;
  const text = buildWaReportText(log);
  $("waReportText").value = text;
  $("openWaLinkBtn").href = `https://wa.me/?text=${encodeURIComponent(text)}`;

  const allMedia = [
    ...asArray(log.lampiran_report).map((m) => ({ ...m, stage: "Report" })),
    ...asArray(log.lampiran_resolve).map((m) => ({ ...m, stage: "Resolve" })),
  ];

  const listEl = $("waMediaList");
  if (allMedia.length === 0) {
    $("waMediaSection").classList.add("hidden");
    listEl.innerHTML = "";
  } else {
    $("waMediaSection").classList.remove("hidden");
    listEl.innerHTML = allMedia
      .map((item, idx) => {
        const isVid = isVideoFile(item);
        const viewUrl = getMediaViewerUrl(item.url, isVid ? "video" : "image");
        const preview = isVid
          ? `<video class="wa-media-thumb" src="${escapeHtml(item.url)}" controls preload="metadata" playsinline></video>`
          : `<img class="wa-media-thumb" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" />`;
        const actionBtn = isVid
          ? `<button type="button" class="btn btn-secondary btn-sm" data-copy-link="${idx}">Salin Link</button>`
          : `<button type="button" class="btn btn-primary btn-sm" data-copy-img="${idx}">Copy Gambar</button>`;
        return `
          <div class="wa-media-card">
            ${preview}
            <div class="wa-media-meta" title="${escapeHtml(item.name)}">[${item.stage}] ${escapeHtml(item.name)}</div>
            <div class="wa-media-btns">
              ${actionBtn}
              <a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">Buka</a>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-copy-img]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = allMedia[Number(btn.dataset.copyImg)];
        try {
          await copyImageToClipboard(item.url);
          showToast(`Gambar "${item.name}" disalin! Tinggal Ctrl+V di WhatsApp`);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    listEl.querySelectorAll("[data-copy-link]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = allMedia[Number(btn.dataset.copyLink)];
        try {
          await navigator.clipboard.writeText(item.url);
          showToast(`Link video "${item.name}" disalin`);
        } catch {
          showToast("Gagal menyalin link");
        }
      });
    });
  }

  $("waReportModal").classList.remove("hidden");
};

$("waReportText").addEventListener("input", () => {
  $("openWaLinkBtn").href = `https://wa.me/?text=${encodeURIComponent($("waReportText").value)}`;
});

$("copyWaTextBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("waReportText").value);
    showToast("Teks laporan disalin! Tinggal Ctrl+V di WhatsApp");
  } catch {
    $("waReportText").select();
    document.execCommand("copy");
    showToast("Teks laporan disalin");
  }
});

$("closeWaModalBtn").addEventListener("click", () => $("waReportModal").classList.add("hidden"));
$("waReportModal").addEventListener("click", (e) => {
  if (e.target === $("waReportModal")) $("waReportModal").classList.add("hidden");
});

// --- Bootstrap ---
function isAdmin() {
  return state.currentUser && state.currentUser.role === "admin";
}

function isGuest() {
  return state.currentUser && (state.currentUser.role === "guest" || state.currentUser.role === "pimpinan");
}

function canViewDashboard() {
  return Boolean(state.currentUser);
}

function renderAll() {
  renderDashboard();
  renderBaleCounter();
  renderProdWidget();
  renderLogsTable();
  renderEquipTable();
  if (isAdmin()) renderUserTable();
  if (isAdmin()) renderDevTab();
  if (canViewDashboard()) renderAdminDashboard();
}

// ============================================================
// DEV TAB (ADMIN ONLY - ALL DATA & FILTERS)
// ============================================================
function getDevFilteredRows() {
  const ds = $("devDataset")?.value || "logs";
  const q = ($("devFilterSearch")?.value || "").trim().toLowerCase();
  const line = $("devFilterLine")?.value || "all";
  const shift = $("devFilterShift")?.value || "all";
  const dFrom = $("devFilterDateFrom")?.value || "";
  const dTo = $("devFilterDateTo")?.value || "";

  const raw = Array.isArray(state[ds]) ? state[ds] : [];
  return raw.filter((row) => {
    if (line !== "all" && row.line !== undefined && String(row.line) !== line) return false;
    if (shift !== "all") {
      const rShift = String(row.shift || "").trim();
      if (rShift && rShift !== shift) return false;
    }
    const rowDate = row.tanggal_problem_masuk || row.tanggal || "";
    if (dFrom && rowDate && rowDate < dFrom) return false;
    if (dTo && rowDate && rowDate > dTo) return false;
    if (q) {
      const hay = JSON.stringify(row).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderDevTab() {
  if (!isAdmin()) return;
  const lineSel = $("devFilterLine");
  if (lineSel && lineSel.options.length <= 1) {
    const lines = [...new Set((state.equipments || []).map((e) => String(e.line)).filter(Boolean))].sort();
    lineSel.innerHTML = `<option value="all">Semua Line</option>` +
      lines.map((l) => `<option value="${escapeHtml(l)}">Line ${escapeHtml(l)}</option>`).join("");
  }

  const rows = getDevFilteredRows();
  const ds = $("devDataset")?.value || "logs";
  const total = (state[ds] || []).length;
  if ($("devCountInfo")) {
    $("devCountInfo").textContent = `${rows.length} dari ${total} data (${ds})`;
  }

  const thead = $("devTableHead");
  const tbody = $("devTableBody");
  if (!thead || !tbody) return;

  if (rows.length === 0) {
    thead.innerHTML = "";
    tbody.innerHTML = `<tr><td class="muted" style="text-align:center;padding:24px;">Tidak ada data yang sesuai filter.</td></tr>`;
    return;
  }

  const cols = [...new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r)))];
  thead.innerHTML = `<tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr>`;
  tbody.innerHTML = rows.slice(0, 200).map((r) => `
    <tr>${cols.map((c) => {
      const val = r[c];
      const txt = val === null || val === undefined ? "-" : (typeof val === "object" ? JSON.stringify(val) : String(val));
      return `<td class="mono" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(txt)}">${escapeHtml(txt)}</td>`;
    }).join("")}</tr>
  `).join("");
}

["devDataset", "devFilterSearch", "devFilterLine", "devFilterShift", "devFilterDateFrom", "devFilterDateTo"].forEach((id) => {
  $(id)?.addEventListener("input", renderDevTab);
  $(id)?.addEventListener("change", renderDevTab);
});

$("devResetFilterBtn")?.addEventListener("click", () => {
  if ($("devFilterSearch")) $("devFilterSearch").value = "";
  if ($("devFilterLine")) $("devFilterLine").value = "all";
  if ($("devFilterShift")) $("devFilterShift").value = "all";
  if ($("devFilterDateFrom")) $("devFilterDateFrom").value = "";
  if ($("devFilterDateTo")) $("devFilterDateTo").value = "";
  renderDevTab();
});

$("devExportJsonBtn")?.addEventListener("click", () => {
  const ds = $("devDataset")?.value || "logs";
  const rows = getDevFilteredRows();
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `dev-${ds}-${getLocalDateStr()}.json`;
  a.click();
});

// ============================================================
// DASHBOARD REPORT (admin only)
// ============================================================
function getEffectiveDurationMinutes(log) {
  const isResolved = Boolean(log.tanggal_problem_selesai && log.jam_problem_selesai);
  if (isResolved) {
    const mins = log.durasi_menit !== null && log.durasi_menit !== undefined
      ? Number(log.durasi_menit)
      : calcDurationMinutes(log.tanggal_problem_masuk, log.jam_problem_masuk, log.tanggal_problem_selesai, log.jam_problem_selesai);
    return { minutes: Number.isFinite(mins) ? mins : 0, isLive: false };
  }
  const liveMins = calcDurationMinutes(log.tanggal_problem_masuk, log.jam_problem_masuk, getLocalDateStr(), getLocalTimeStr());
  return { minutes: liveMins !== null ? liveMins : 0, isLive: true };
}

function getMergedDowntimeMinutes(logs) {
  const intervals = [];
  const nowMs = Date.now();
  (logs || []).forEach((l) => {
    const startStr = `${l.tanggal_problem_masuk}T${(l.jam_problem_masuk || "00:00:00").padEnd(8, ":00").slice(0, 8)}`;
    const startMs = new Date(startStr).getTime();
    if (!Number.isFinite(startMs)) return;
    let endMs = nowMs;
    if (l.tanggal_problem_selesai && l.jam_problem_selesai) {
      const endStr = `${l.tanggal_problem_selesai}T${(l.jam_problem_selesai || "00:00:00").padEnd(8, ":00").slice(0, 8)}`;
      const parsedEnd = new Date(endStr).getTime();
      if (Number.isFinite(parsedEnd)) endMs = parsedEnd;
    }
    if (endMs > startMs) intervals.push([startMs, endMs]);
  });
  if (intervals.length === 0) return 0;
  intervals.sort((a, b) => a[0] - b[0]);
  const merged = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    if (intervals[i][0] <= prev[1]) {
      prev[1] = Math.max(prev[1], intervals[i][1]);
    } else {
      merged.push(intervals[i]);
    }
  }
  const totalMs = merged.reduce((acc, [s, e]) => acc + (e - s), 0);
  return Math.round(totalMs / 60000);
}

function applyDashPreset(preset) {
  const today = new Date();
  const todayStr = getLocalDateStr(today);
  let from = "";
  let to = "";
  let label = "Semua Waktu";

  if (preset === "today") {
    from = todayStr;
    to = todayStr;
    label = `Hari Ini (${todayStr})`;
  } else if (preset === "yesterday") {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const yStr = getLocalDateStr(y);
    from = yStr;
    to = yStr;
    label = `Kemarin (${yStr})`;
  } else if (preset === "7days") {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    from = getLocalDateStr(start);
    to = todayStr;
    label = `7 Hari Terakhir (${from} s/d ${to})`;
  } else if (preset === "month") {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    from = getLocalDateStr(first);
    to = todayStr;
    label = `Bulan Ini (${from} s/d ${to})`;
  }

  if ($("dashDateFrom")) $("dashDateFrom").value = from;
  if ($("dashDateTo")) $("dashDateTo").value = to;
  if (typeof dashRangePicker !== "undefined" && dashRangePicker) {
    if (from && to) dashRangePicker.setDate([from, to], false);
    else dashRangePicker.clear(false);
  } else if ($("dashDateRange")) {
    $("dashDateRange").value = from && to ? (from === to ? from : `${from} s/d ${to}`) : "Semua Waktu";
  }
  if ($("dashPeriodLabel")) $("dashPeriodLabel").textContent = `Periode: ${label}`;

  document.querySelectorAll("#dashPresets .preset-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.preset === preset);
  });
}

function calcClippedWindowMin(sDate, sTime, eDate, eTime, winStartMs, winEndMs) {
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

function calcMergedClippedDowntimeMinutes(logs, winStartMs, winEndMs) {
  const byLine = new Map();
  for (const l of (logs || [])) {
    if (!l || !l.tanggal_problem_masuk || !l.jam_problem_masuk) continue;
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
    if (oe <= os) continue;
    const ln = String(l.line || "1");
    if (!byLine.has(ln)) byLine.set(ln, []);
    byLine.get(ln).push([os, oe]);
  }
  let totalMs = 0;
  for (const ivs of byLine.values()) {
    ivs.sort((a, b) => a[0] - b[0]);
    let [cs, ce] = ivs[0];
    for (let i = 1; i < ivs.length; i++) {
      if (ivs[i][0] <= ce) ce = Math.max(ce, ivs[i][1]);
      else {
        totalMs += ce - cs;
        [cs, ce] = ivs[i];
      }
    }
    totalMs += ce - cs;
  }
  return Math.round(totalMs / 60000);
}

function getDashFilteredLogs() {
  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const line = $("dashFilterLine")?.value || "all";
  const shift = $("dashFilterShift")?.value || "all";
  const prog = $("dashFilterProgress")?.value || "all";
  const minDur = $("dashFilterMinDuration")?.value || "all";
  const impact = $("dashFilterImpact")?.value || "all";
  const winStartMs = dFrom ? new Date(`${dFrom}T00:00:00`).getTime() : 0;
  const winEndMs = dTo ? new Date(`${dTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;

  return state.logs
    .filter((l) => {
      const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
      if (shift === "00_24") {
        if (calcClippedWindowMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs) <= 0) return false;
      } else {
        if (dFrom && l.tanggal_problem_masuk < dFrom) return false;
        if (dTo && l.tanggal_problem_masuk > dTo) return false;
        if (shift !== "all" && String(l.shift || "") !== shift) return false;
      }
      if (line !== "all" && String(l.line) !== line) return false;
      if (prog === "open" && isResolved) return false;
      if (prog === "resolved" && !isResolved) return false;
      if (impact === "prod" && l.menghambat_produksi !== true) return false;
      if (impact === "local" && l.menghambat_produksi === true) return false;
      if (minDur === "gte15") {
        const { minutes } = getEffectiveDurationMinutes(l);
        if (minutes < 15) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.id) - Number(a.id));
}

function renderAdminDashboard() {
  if (!canViewDashboard() || !$("dashReportTableBody")) return;
  const rows = getDashFilteredLogs();
  const impactFilter = $("dashFilterImpact")?.value || "all";
  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const lineFilter = $("dashFilterLine")?.value || "all";
  const shiftFilter = $("dashFilterShift")?.value || "all";
  const isCal0024 = shiftFilter === "00_24";
  const winStartMs = dFrom ? new Date(`${dFrom}T00:00:00`).getTime() : 0;
  const winEndMs = dTo ? new Date(`${dTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;

  const getRowDur = (l) => (isCal0024
    ? calcClippedWindowMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs)
    : getEffectiveDurationMinutes(l).minutes);

  let openCount = 0;
  let totalMinutes = 0;
  let prodMinutes = 0;
  const equipMap = new Map();

  rows.forEach((l) => {
    const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
    if (!isResolved) openCount++;
    const minutes = getRowDur(l);
    totalMinutes += minutes;
    if (l.menghambat_produksi === true) prodMinutes += minutes;

    const eqKey = `${l.line}__${l.kode}__${l.nama_equipment}`;
    if (!equipMap.has(eqKey)) {
      equipMap.set(eqKey, {
        line: l.line,
        kode: l.kode,
        nama: l.nama_equipment,
        count: 0,
        minutes: 0,
      });
    }
    const eqItem = equipMap.get(eqKey);
    eqItem.count += 1;
    eqItem.minutes += minutes;
  });

  const targetDtLogs = impactFilter === "all" ? rows.filter((l) => l.menghambat_produksi === true) : rows;
  const shownTotalMinutes = isCal0024
    ? calcMergedClippedDowntimeMinutes(targetDtLogs, winStartMs, winEndMs)
    : calcMergedDowntimeMinutes(targetDtLogs);
  const avgMinutes = rows.length > 0 ? Math.round(shownTotalMinutes / rows.length) : 0;
  const baleRows = getFilteredBaleHistory();
  const totalBale = baleRows.reduce((acc, b) => acc + (Number(b.total_bale) || 0), 0);

  const prodRows = getFilteredProdSessions();
  const prodGrossMin = prodRows.reduce((acc, s) => acc + (
    isCal0024
      ? calcClippedWindowMin(s.tanggal, s.waktu_mulai, s.waktu_selesai ? s.tanggal : "", s.waktu_selesai, winStartMs, winEndMs)
      : getProdSessionMinutes(s).minutes
  ), 0);
  const allProdDtLogs = state.logs.filter((l) => {
    if (l.menghambat_produksi !== true) return false;
    if (lineFilter !== "all" && String(l.line) !== lineFilter) return false;
    if (isCal0024) {
      return calcClippedWindowMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs) > 0;
    }
    if (dFrom && l.tanggal_problem_masuk < dFrom) return false;
    if (dTo && l.tanggal_problem_masuk > dTo) return false;
    return true;
  });
  const allProdDowntimeMin = isCal0024
    ? calcMergedClippedDowntimeMinutes(allProdDtLogs, winStartMs, winEndMs)
    : calcMergedDowntimeMinutes(allProdDtLogs);
  const mergedDowntimeMin = isCal0024 ? shownTotalMinutes : getMergedDowntimeMinutes(rows);
  const prodNetMin = Math.max(0, prodGrossMin - allProdDowntimeMin);
  const availPct = prodGrossMin > 0 ? Math.round((prodNetMin / prodGrossMin) * 100) : null;
  const baleRate = prodNetMin > 0 ? (totalBale / (prodNetMin / 60)).toFixed(1) : "0";

  $("dashKpiTotal").textContent = rows.length;
  $("dashKpiOpen").textContent = openCount;
  $("dashKpiDowntime").textContent = formatDuration(mergedDowntimeMin);
  $("dashKpiAvg").textContent = formatDuration(avgMinutes);
  const _kpiBaleInfo = getActualBaleWeightInfo();
  const totalTons = (totalBale * _kpiBaleInfo.tonPerBale).toFixed(1);
  const tonRate = (Number(baleRate) * _kpiBaleInfo.tonPerBale).toFixed(1);
  if ($("dashKpiBale")) $("dashKpiBale").textContent = `${totalBale} Bale`;
  if ($("dashKpiTonnage")) $("dashKpiTonnage").textContent = _kpiBaleInfo.kgPerBale > 0 ? `${totalTons} Ton (${Math.round(_kpiBaleInfo.kgPerBale)} kg/bale aktual)` : `- (belum ada rit RDF)`;
  if ($("dashKpiProdNet")) $("dashKpiProdNet").textContent = formatDuration(prodNetMin);
  if ($("dashKpiProdGross")) $("dashKpiProdGross").textContent = formatDuration(prodGrossMin);
  if ($("dashKpiAvail")) $("dashKpiAvail").textContent = availPct !== null ? `${availPct}%` : "-";
  if ($("dashKpiBaleRate")) $("dashKpiBaleRate").textContent = `${baleRate} Bale/jam • ${tonRate} Ton/jam`;
  $("dashReportCount").textContent = `${rows.length} data`;

  lastDashData = { rows, baleRows, prodRows };
  if (dashChartsVisible) renderDashCharts();
  renderDashBaleTimeline();
  renderDashTimbangan();
  window.renderDashLabSection?.();

  renderDashBaleTable(baleRows);
  renderDashProdTable(prodRows);

  const pagEl = $("dashReportPagination");
  if (rows.length === 0) {
    if (pagEl) pagEl.classList.add("hidden");
    $("dashReportTableBody").innerHTML = `<tr><td colspan="9" class="muted" style="text-align:center;padding:24px;">Tidak ada problem pada rentang waktu ini.</td></tr>`;
    $("dashTopEquipBody").innerHTML = `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px;">Tidak ada data mesin pada rentang waktu ini.</td></tr>`;
    return;
  }

  const perPage = 7;
  const totalPages = Math.max(1, Math.ceil(rows.length / perPage));
  if (state.dashReportPage > totalPages) state.dashReportPage = totalPages;
  if (state.dashReportPage < 1) state.dashReportPage = 1;
  if (pagEl) {
    pagEl.classList.toggle("hidden", totalPages <= 1);
    $("dashReportPageInfo").textContent = `Halaman ${state.dashReportPage} dari ${totalPages}`;
    $("dashReportPrevPageBtn").disabled = state.dashReportPage <= 1;
    $("dashReportNextPageBtn").disabled = state.dashReportPage >= totalPages;
  }
  const pagedRows = rows.slice((state.dashReportPage - 1) * perPage, state.dashReportPage * perPage);

  $("dashReportTableBody").innerHTML = pagedRows
    .map((l) => {
      const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
      const { minutes, isLive } = getEffectiveDurationMinutes(l);
      const sevBadge = l.status === "critical" ? "badge-critical" : "badge-moderate";
      const impactBadge = l.menghambat_produksi === true
        ? `<span class="badge badge-critical" style="font-size:10px;">Hambat Produksi</span>`
        : `<span class="badge badge-inactive" style="font-size:10px;">Lokal Alat</span>`;
      const progBadge = isResolved
        ? `<span class="badge badge-resolved">Resolved</span>`
        : `<span class="badge badge-open">Open</span>`;
      const durText = isLive
        ? `${formatDuration(minutes)} <span class="muted" style="font-size:11px;">(berjalan)</span>`
        : formatDuration(minutes);
      const waktuBerakhir = isResolved
        ? `${escapeHtml(l.tanggal_problem_selesai)}<br>${escapeHtml(l.jam_problem_selesai)}`
        : `<span class="muted">Belum selesai</span>`;

      return `
        <tr>
          <td class="mono">${escapeHtml(l.tanggal_problem_masuk)}<br>${escapeHtml(l.jam_problem_masuk)}</td>
          <td class="mono">${waktuBerakhir}</td>
          <td>Line ${escapeHtml(l.line)}</td>
          <td>
            <strong class="mono">${escapeHtml(l.kode)}</strong><br>
            <span class="muted">${escapeHtml(l.nama_equipment)}</span>
          </td>
          <td><span class="badge badge-cat">${escapeHtml(l.kategori)}</span></td>
          <td>${escapeHtml(l.deskripsi_kendala)}</td>
          <!-- <td><span class="badge ${sevBadge}">${escapeHtml(l.status)}</span>${impactBadge}</td> -->
          <td>${impactBadge}</td>
          <td>${progBadge}</td>
          <td class="mono">${durText}</td>
        </tr>
      `;
    })
    .join("");

  const topEquip = Array.from(equipMap.values()).sort(
    (a, b) => b.minutes - a.minutes || b.count - a.count
  );
  $("dashTopEquipBody").innerHTML = topEquip
    .map((eq, idx) => `
      <tr>
        <td class="mono">${idx + 1}</td>
        <td>Line ${escapeHtml(eq.line)}</td>
        <td class="mono"><strong>${escapeHtml(eq.kode)}</strong></td>
        <td>${escapeHtml(eq.nama)}</td>
        <td class="mono">${eq.count}x</td>
        <td class="mono"><strong>${formatDuration(eq.minutes)}</strong></td>
      </tr>
    `)
    .join("");
}

function getFilteredBaleHistory() {
  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const line = $("dashFilterLine")?.value || "all";
  const shift = $("dashFilterShift")?.value || "all";
  const inferShiftFromIso = (isoStr) => {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const hh = d.getHours();
    if (hh >= 8 && hh < 16) return "Shift 1";
    if (hh >= 16 && hh < 24) return "Shift 2";
    return "Shift 3";
  };
  if (shift === "00_24") {
    const agg = new Map();
    const datesWithEvents = new Set();
    for (const ev of (state.baleTimelineEvents || [])) {
      if (!ev || !ev.ts) continue;
      const dt = getLocalDateStr(new Date(ev.ts));
      if (dFrom && dt < dFrom) continue;
      if (dTo && dt > dTo) continue;
      const ln = String(ev.line || "1");
      if (line !== "all" && ln !== line) continue;
      datesWithEvents.add(dt);
      const sh = ev.shift || "Shift 1";
      const key = `${dt}|${ln}|${sh}`;
      if (!agg.has(key)) {
        agg.set(key, { tanggal: dt, line: ln, shift: sh, total_bale: 0, updated_at: new Date(ev.ts).toISOString(), updated_by: "SCADA Auto (00-24)" });
      }
      const item = agg.get(key);
      item.total_bale += Number(ev.delta) || 0;
      if (new Date(ev.ts).toISOString() > item.updated_at) item.updated_at = new Date(ev.ts).toISOString();
    }
    for (const b of (state.baleHistory || [])) {
      if (dFrom && b.tanggal < dFrom) continue;
      if (dTo && b.tanggal > dTo) continue;
      if (line !== "all" && String(b.line || "1") !== line) continue;
      if (datesWithEvents.has(b.tanggal)) continue;
      const key = `${b.tanggal}|${b.line || "1"}|${b.shift || "Shift 1"}`;
      if (!agg.has(key)) agg.set(key, b);
    }
    return Array.from(agg.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || String(a.line).localeCompare(String(b.line)));
  }
  return (state.baleHistory || []).filter((b) => {
    if (dFrom && b.tanggal < dFrom) return false;
    if (dTo && b.tanggal > dTo) return false;
    if (line !== "all" && String(b.line || "1") !== line) return false;
    if (shift !== "all" && shift !== "00_24") {
      const bShift = String(b.shift || "").trim() || inferShiftFromIso(b.updated_at);
      if (bShift !== shift) return false;
    }
    return true;
  });
}

function renderDashBaleTable(baleRows) {
  const tbody = $("dashBaleBody");
  if (!tbody) return;
  if (!baleRows || baleRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px;">Belum ada catatan produksi Bale RDF pada rentang waktu ini.</td></tr>`;
    return;
  }
  tbody.innerHTML = baleRows
    .map((b) => {
      const updTime = b.updated_at
        ? new Date(b.updated_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })
        : "-";
      return `
        <tr>
          <td class="mono">${escapeHtml(b.tanggal)}</td>
          <td>Line ${escapeHtml(b.line || "1")}</td>
          <td>${escapeHtml(b.shift || "Shift 1")}</td>
          <td class="mono"><strong>${Number(b.total_bale) || 0} Bale</strong></td>
          <td class="mono">${escapeHtml(updTime)}</td>
          <td>${escapeHtml(b.updated_by || "-")}</td>
        </tr>
      `;
    })
    .join("");
}

document.querySelectorAll("#dashPresets .preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyDashPreset(btn.dataset.preset);
    renderAdminDashboard();
  });
});

let dashRangePicker = null;
if (typeof flatpickr !== "undefined" && $("dashDateRange")) {
  dashRangePicker = flatpickr($("dashDateRange"), {
    mode: "range",
    dateFormat: "Y-m-d",
    locale: { rangeSeparator: " s/d " },
    onClose(selectedDates) {
      if (selectedDates.length === 0) return;
      const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const from = fmt(selectedDates[0]);
      const to = fmt(selectedDates[selectedDates.length - 1]);
      if ($("dashDateFrom")) $("dashDateFrom").value = from;
      if ($("dashDateTo")) $("dashDateTo").value = to;
      document.querySelectorAll("#dashPresets .preset-btn").forEach((b) => b.classList.remove("active"));
      if ($("dashPeriodLabel")) $("dashPeriodLabel").textContent = `Periode: Custom (${from} s/d ${to})`;
      renderAdminDashboard();
    },
  });
}

["dashFilterLine", "dashFilterShift", "dashFilterProgress", "dashFilterMinDuration", "dashFilterImpact"].forEach((id) => {
  $(id)?.addEventListener("change", renderAdminDashboard);
});

$("dashCopyWaBtn")?.addEventListener("click", async () => {
  const rows = getDashFilteredLogs();
  const periodText = $("dashPeriodLabel")?.textContent || "Periode: -";
  const fLine = $("dashFilterLine")?.value || "all";
  const fShift = $("dashFilterShift")?.value || "all";
  const fProg = $("dashFilterProgress")?.value || "all";
  const fDur = $("dashFilterMinDuration")?.value || "all";
  const fImpact = $("dashFilterImpact")?.value || "all";

  const filterTags = [
    fLine !== "all" ? `Line ${fLine}` : "Semua Line",
    fShift !== "all" ? fShift : "Semua Shift",
    fProg !== "all" ? (fProg === "open" ? "Open" : "Resolved") : null,
    fDur === "gte15" ? "Durasi ≥ 15 mnt" : null,
    fImpact === "prod" ? "Hambat Produksi" : fImpact === "local" ? "Lokal Alat" : null,
  ].filter(Boolean);

  let openCount = 0;
  let rawTotalMin = 0;
  const itemLines = rows.map((l, idx) => {
    const { minutes, isLive } = getEffectiveDurationMinutes(l);
    rawTotalMin += minutes;
    if (isLive) openCount++;
    const statusTag = isLive ? "OPEN" : "RESOLVED";
    const mulai = `${l.tanggal_problem_masuk} ${l.jam_problem_masuk}`;
    const berakhir = isLive ? "Belum selesai" : `${l.tanggal_problem_selesai} ${l.jam_problem_selesai}`;
    const impactTag = l.menghambat_produksi === true ? "Hambat Produksi" : "Lokal Alat";
    return `${idx + 1}. [Line ${l.line}] *${l.kode}* (${l.nama_equipment})\n   • Problem: ${l.deskripsi_kendala}\n   • Waktu: ${mulai} s/d ${berakhir}\n   • Durasi: ${formatDuration(minutes)}${isLive ? " (berjalan)" : ""} [${statusTag} | ${impactTag}]`;
  });

  const totalMin = fImpact === "all"
    ? calcMergedDowntimeMinutes(rows.filter((l) => l.menghambat_produksi === true))
    : calcMergedDowntimeMinutes(rows);

  const baleRows = getFilteredBaleHistory();
  const totalBale = baleRows.reduce((acc, b) => acc + (Number(b.total_bale) || 0), 0);
  const totalTons = (totalBale * getActualTonPerBale()).toFixed(1);
  const baleByLine = ["1", "2", "3"]
    .map((ln) => {
      const sum = baleRows
        .filter((b) => String(b.line || "1") === ln)
        .reduce((acc, b) => acc + (Number(b.total_bale) || 0), 0);
      return `L${ln}: ${sum}`;
    })
    .join(" • ");
  const prodRows = getFilteredProdSessions();
  const prodGrossMin = prodRows.reduce((acc, s) => acc + getProdSessionMinutes(s).minutes, 0);
  const prodNetMin = Math.max(0, prodGrossMin - totalMin);
  const availPct = prodGrossMin > 0 ? Math.round((prodNetMin / prodGrossMin) * 100) : null;

  const text = [
    `*REPORT KENDALA MESIN PLANT*`,
    periodText,
    `Filter: ${filterTags.join(" | ")}`,
    `Total Problem: *${rows.length}* (Open: ${openCount})`,
    `Total Downtime: *${formatDuration(totalMin)}*`,
    `Total Waktu Keseluruhan (Akumulasi): *${formatDuration(rawTotalMin)}*`,
    `Total Produksi Bale RDF: *${totalBale} Bale* (~${totalTons} Ton | ${baleByLine})`,
    `Waktu Produksi Efektif: *${formatDuration(prodNetMin)}* (Bruto: ${formatDuration(prodGrossMin)}${availPct !== null ? `, Avail: ${availPct}%` : ""})`,
    `--------------------------------`,
    rows.length > 0 ? itemLines.join("\n") : "_Tidak ada kendala tercatat._",
  ].filter((x) => x !== null).join("\n");

  if ($("waReportText") && $("waReportModal")) {
    $("waReportText").value = text;
    if ($("waLogIdLabel")) $("waLogIdLabel").textContent = "Dashboard";
    if ($("openWaLinkBtn")) $("openWaLinkBtn").href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    if ($("waMediaSection")) $("waMediaSection").classList.add("hidden");
    if ($("waMediaList")) $("waMediaList").innerHTML = "";
    $("waReportModal").classList.remove("hidden");
  } else {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Ringkasan Report Dashboard disalin untuk WhatsApp!");
    } catch {
      showToast("Gagal menyalin ke clipboard.");
    }
  }
});

$("dashExportCsvBtn")?.addEventListener("click", () => {
  const rows = getDashFilteredLogs();
  if (rows.length === 0) {
    showToast("Tidak ada data untuk diexport.");
    return;
  }
  const headers = [
    "id", "tanggal_mulai", "jam_mulai", "tanggal_berakhir", "jam_berakhir",
    "line", "kode_mesin", "nama_equipment", "kategori", "deskripsi_kendala",
    "severity", "status_progress", "durasi_menit", "durasi_terformat"
  ];
  const lines = [headers.join(",")];
  rows.forEach((l) => {
    const isResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
    const { minutes, isLive } = getEffectiveDurationMinutes(l);
    lines.push([
      l.id,
      escapeCsvCell(l.tanggal_problem_masuk),
      escapeCsvCell(l.jam_problem_masuk),
      escapeCsvCell(l.tanggal_problem_selesai || ""),
      escapeCsvCell(l.jam_problem_selesai || ""),
      escapeCsvCell(l.line),
      escapeCsvCell(l.kode),
      escapeCsvCell(l.nama_equipment),
      escapeCsvCell(l.kategori),
      escapeCsvCell(l.deskripsi_kendala),
      escapeCsvCell(l.status),
      isResolved ? "Resolved" : "Open",
      minutes,
      escapeCsvCell(formatDuration(minutes) + (isLive ? " (berjalan)" : "")),
    ].join(","));
  });
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  const from = $("dashDateFrom")?.value || "all";
  const to = $("dashDateTo")?.value || "all";
  a.href = URL.createObjectURL(blob);
  a.download = `dashboard_report_${from}_${to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ============================================================
// MANAJEMEN USER (admin only)
// ============================================================
function renderUserTable() {
  const tbody = $("userTableBody");
  if (!tbody) return;
  $("userCount").textContent = state.users.length;
  if (state.users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:24px;">Belum ada user.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.users.map((u) => {
    const roleBadge = u.role === "admin"
      ? `<span class="badge badge-critical">Admin</span>`
      : u.role === "pimpinan"
        ? `<span class="badge badge-moderate">Pimpinan</span>`
        : u.role === "leader"
          ? `<span class="badge badge-moderate">Leader</span>`
        : `<span class="badge badge-cat">Teknisi</span>`;
    const activeBadge = u.is_active !== false
      ? `<span class="badge badge-resolved">Aktif</span>`
      : `<span class="badge badge-inactive">Non-aktif</span>`;
    let permitHtml = `<span class="muted">-</span>`;
    if (u.role === "admin") {
      permitHtml = `<span class="badge badge-resolved">Semua (Admin)</span>`;
    } else if (u.permissions && typeof u.permissions === "object") {
      const granted = USER_PERMITS.filter((p) => u.permissions[p.key]);
      if (granted.length > 0) {
        const shown = granted.slice(0, 4).map((p) => `<span class="badge badge-cat" style="margin:1px 2px;">${escapeHtml(p.label)}</span>`).join(" ");
        const extra = granted.length > 4 ? ` <span class="badge badge-inactive" style="margin:1px 2px;" title="${escapeHtml(granted.map((g) => g.label).join(", "))}">+${granted.length - 4}</span>` : "";
        permitHtml = shown + extra;
      }
    }
    return `
      <tr>
        <td class="mono">${u.id.slice(0, 8)}…</td>
        <td class="mono">${escapeHtml(u.username)}</td>
        <td>${escapeHtml(u.full_name || "-")}</td>
        <td>${roleBadge}</td>
        <td>${permitHtml}</td>
        <td>${activeBadge}</td>
        <td>
          <button type="button" class="btn btn-ghost btn-sm" onclick="openEditUserModal('${u.id}')">Edit</button>
        </td>
      </tr>
    `;
  }).join("");
}

$("addUserForm") && $("addUserForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) { showToast("Akses ditolak."); return; }
  const username = $("newUserUsername").value.trim();
  const full_name = $("newUserFullname").value.trim();
  const password = $("newUserPassword").value;
  const role = $("newUserRole").value;
  const permissions = readPermitsFromGroup("newUserPermGroup");
  try {
    const pwd_hash = await sha256(password);
    const rows = await supabaseRest("app_users?select=id,username,full_name,role,is_active,permissions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ username, full_name, role, pwd_hash, is_active: true, permissions }),
    });
    state.users.push(rows[0]);
    $("addUserForm").reset();
    renderUserTable();
    showToast(`User ${username} berhasil ditambahkan`);
  } catch (err) {
    showToast("Gagal tambah user: " + err.message);
  }
});

window.openEditUserModal = function (id) {
  const u = state.users.find((x) => x.id === id);
  if (!u) return;
  $("editUserId").value = u.id;
  $("editUserLabel").textContent = u.username;
  $("editUserFullname").value = u.full_name || "";
  $("editUserRole").value = u.role;
  $("editUserPassword").value = "";
  $("editUserActive").checked = u.is_active !== false;
  setPermitsInGroup("editUserPermGroup", u.permissions);
  $("editUserModal").classList.remove("hidden");
};

function closeUserModal() { $("editUserModal").classList.add("hidden"); }
$("closeUserModalBtn") && $("closeUserModalBtn").addEventListener("click", closeUserModal);
$("cancelUserModalBtn") && $("cancelUserModalBtn").addEventListener("click", closeUserModal);

$("guestPermSelectAllBtn")?.addEventListener("click", () => {
  setPermitsInGroup("guestPermGroup", DEFAULT_GUEST_PERMS);
});

$("guestPermClearAllBtn")?.addEventListener("click", () => {
  setPermitsInGroup("guestPermGroup", {});
});

$("newUserPermSelectAllBtn")?.addEventListener("click", () => {
  const all = {};
  USER_PERMITS.forEach((p) => { all[p.key] = true; });
  setPermitsInGroup("newUserPermGroup", all);
});
$("newUserPermClearAllBtn")?.addEventListener("click", () => setPermitsInGroup("newUserPermGroup", {}));
$("editUserPermSelectAllBtn")?.addEventListener("click", () => {
  const all = {};
  USER_PERMITS.forEach((p) => { all[p.key] = true; });
  setPermitsInGroup("editUserPermGroup", all);
});
$("editUserPermClearAllBtn")?.addEventListener("click", () => setPermitsInGroup("editUserPermGroup", {}));

$("saveGuestPermsBtn")?.addEventListener("click", async () => {
  if (!isAdmin()) { showToast("Akses ditolak."); return; }
  const perms = readPermitsFromGroup("guestPermGroup");
  await saveGuestPermissions(perms);
  showToast("Pengaturan akses Mode Guest berhasil disimpan!");
});

$("editUserForm") && $("editUserForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) { showToast("Akses ditolak."); return; }
  const id = $("editUserId").value;
  const payload = {
    full_name: $("editUserFullname").value.trim(),
    role: $("editUserRole").value,
    is_active: $("editUserActive").checked,
    permissions: readPermitsFromGroup("editUserPermGroup"),
  };
  const newPwd = $("editUserPassword").value;
  if (newPwd) payload.pwd_hash = await sha256(newPwd);
  try {
    const rows = await supabaseRest(`app_users?id=eq.${id}&select=id,username,full_name,role,is_active,permissions`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(payload),
    });
    const idx = state.users.findIndex((x) => x.id === id);
    if (idx !== -1) state.users[idx] = { ...state.users[idx], ...rows[0] };
    closeUserModal();
    renderUserTable();
    showToast("User berhasil diperbarui");
  } catch (err) {
    showToast("Gagal update user: " + err.message);
  }
});

// ============================================================
// ONBOARDING TUTORIAL (dengan opsi Skip)
// ============================================================
let tutorialStepIdx = 0;

function getTutorialStorageKey() {
  const role = state.currentUser?.role || "guest";
  return `plant_logger_tutorial_done_${role}`;
}

function getTutorialSteps() {
  const role = state.currentUser?.role || "guest";
  const isAdminUser = role === "admin";
  const isGuestUser = role === "guest";
  const hasDashAccess = isAdminUser || hasGuestPermit("view_dashboard") || hasGuestPermit("view_dash_laporan") || hasPermit("manage_reports");

  const steps = [
    {
      title: "1. Ringkasan Status, Bale & Waktu Produksi",
      html: `
        <h4>📊 Pantau Kondisi Plant Sekilas</h4>
        <p>Di bagian atas halaman <strong>Log Problem</strong>, Anda dapat memantau kondisi mesin &amp; produksi secara real-time:</p>
        <ul>
          <li><strong>Total Log Tercatat</strong>, <strong>Problem Aktif (Open)</strong>, dan <strong>Total Downtime Produksi</strong>.</li>
          <li><strong>Produksi Bale RDF Hari Ini</strong> (tersinkronisasi otomatis berbasis delta dari web SCADA) &amp; <strong>Waktu Produksi Hari Ini</strong>.</li>
          <li><strong>Ringkasan per Kategori</strong> untuk melihat distribusi kendala.</li>
        </ul>
      `,
    },
  ];

  if (isGuestUser) {
    steps.push({
      title: "2. Mode Guest & Tambah Kendala",
      html: `
        <h4>👀 Akses Hanya Lihat (Read-Only)</h4>
        <p>Pada <strong>Mode Guest</strong>, Anda dapat memantau daftar log kendala dan melihat dokumentasi foto/video sesuai izin yang diatur Admin.</p>
        <ul>
          <li>Untuk melaporkan kendala baru, klik tombol <strong>+ Tambah Kendala</strong> di atas tabel untuk melihat panduan menghubungi <strong>tim teknisi in-charge</strong>.</li>
          <li>Jika Anda memiliki akun <strong>Teknisi / Leader / Pimpinan / Admin</strong>, klik tombol <strong>Login</strong> di pojok kanan atas.</li>
        </ul>
      `,
    });
  } else {
    steps.push({
      title: "2. Catat Problem Baru",
      html: `
        <h4>📝 Input Kendala Cepat (Searchable Combobox)</h4>
        <p>Gunakan form <strong>Catat Problem Baru</strong> untuk melaporkan kendala mesin:</p>
        <ul>
          <li>Dropdown <strong>Line</strong>, <strong>Kode Mesin</strong> (dikelompokkan per section), <strong>Kategori</strong>, dan <strong>Deskripsi Kendala</strong> bisa <strong>diketik langsung</strong> untuk mencari cepat.</li>
          <li>Pilih <strong>Dampak ke Produksi</strong> (<em>Masalah Lokal</em> atau <em>Hambat Produksi</em>). Khusus <strong>Line Residu</strong> otomatis tercatat sebagai <strong>Hambat Produksi</strong>.</li>
          <li><strong>Foto</strong> otomatis dikompres sebelum unggah; <strong>Video</strong> dibatasi maks. <strong>20 MB</strong>.</li>
        </ul>
      `,
    });
  }

  steps.push({
    title: "3. Daftar Log, Filter, & Report WA",
    html: `
      <h4>📋 Kelola &amp; Bagikan Laporan</h4>
      <p>Pada tabel <strong>Daftar Log Problem</strong>, gunakan pencarian dan filter (Progress, Line, Kategori, Tanggal) untuk menemukan data dengan cepat.</p>
      <ul>
        <li>Klik <strong>Report WA</strong> di baris log untuk menyalin teks laporan + gambar dokumentasi ke WhatsApp.</li>
        ${isGuestUser
        ? `<li>Pada mode Guest, aksi edit dan hapus log dinonaktifkan.</li>`
        : isAdminUser
          ? `<li>Sebagai <strong>Admin</strong>, Anda dapat mengedit, menyelesaikan, maupun menghapus semua log.</li>`
          : `<li>Hak edit/hapus log mengikuti role (<strong>Leader / Teknisi / Pimpinan</strong>) serta izin granular yang diberikan <strong>Admin</strong>.</li>`
      }
      </ul>
    `,
  });

  if (hasDashAccess) {
    steps.push({
      title: "4. Dashboard, Visualisasi, & Laporan",
      html: `
        <h4>📈 Analisis, Mass Balance, &amp; Generate Laporan</h4>
        <ul>
          <li><strong>Rekap Sesi Waktu Produksi:</strong> Tampil tepat di bawah KPI (pagination maks. <strong>5 hari/halaman</strong>) + <strong>Timeline Gantt Bale RDF</strong>.</li>
          <li><strong>8 Grafik Visualisasi:</strong> Termasuk <em>Tonase In vs Out</em> &amp; <em>Moisture In vs Out</em>, dengan tombol <strong>Per Line</strong> / <strong>⇄ Semua Per Line</strong>. <strong>Klik kartu grafik</strong> untuk membuka popup perbesar.</li>
          <li><strong>Report WA:</strong> Tersedia <strong>Copy Report WA</strong> dan <strong>📋 Catatan Tim RDF (WA)</strong> (perhitungan bucket 850 kg, Lindi %, Residu %, dan preview yang bisa diedit).</li>
          <li><strong>Mass Balance &amp; Lab QC:</strong> Berat bale dihitung dari data aktual jembatan timbang <strong>RDF Indocement (24 bale/rit)</strong>, atau estimasi <strong>~800 kg/bale</strong> saat hari berjalan belum ada rit keluar; dilengkapi fitur <strong>+ Bale Rusak</strong>, <strong>Kualitas LHU &amp; Komposisi Bale</strong>, <strong>Dashboard Laporan (00:00–23:59)</strong>, serta <strong>📄 Laporan Harian (.docx &amp; WA Kadis)</strong>.</li>
        </ul>
      `,
    });
  }

  return steps;
}

function renderTutorialStep() {
  const steps = getTutorialSteps();
  if (tutorialStepIdx < 0) tutorialStepIdx = 0;
  if (tutorialStepIdx >= steps.length) tutorialStepIdx = steps.length - 1;

  const step = steps[tutorialStepIdx];
  $("tutorialTitle").textContent = step.title;
  $("tutorialStepBadge").textContent = `Langkah ${tutorialStepIdx + 1} / ${steps.length}`;
  $("tutorialContent").innerHTML = step.html;

  $("tutorialDots").innerHTML = steps
    .map((_, i) => `<span class="tutorial-dot ${i === tutorialStepIdx ? "active" : ""}"></span>`)
    .join("");

  $("prevTutorialBtn").disabled = tutorialStepIdx === 0;
  $("nextTutorialBtn").textContent = tutorialStepIdx === steps.length - 1 ? "Selesai" : "Lanjut";
}

function openTutorial(startIndex = 0) {
  tutorialStepIdx = startIndex;
  renderTutorialStep();
  $("tutorialModal").classList.remove("hidden");
}

function finishTutorial(skipped = false) {
  localStorage.setItem(getTutorialStorageKey(), "1");
  $("tutorialModal").classList.add("hidden");
  showToast(
    skipped
      ? "Tutorial dilewati. Klik '? Panduan' di atas kapan saja untuk melihat ulang."
      : "Tutorial selesai! Klik '? Panduan' di atas kapan saja untuk melihat ulang."
  );
}

function maybeShowTutorial() {
  if (!state.currentUser) return;
  if (!localStorage.getItem(getTutorialStorageKey())) {
    openTutorial(0);
  }
}

$("openTutorialBtn")?.addEventListener("click", () => openTutorial(0));
$("skipTutorialBtn")?.addEventListener("click", () => finishTutorial(true));
$("skipTutorialTopBtn")?.addEventListener("click", () => finishTutorial(true));
$("prevTutorialBtn")?.addEventListener("click", () => {
  if (tutorialStepIdx > 0) {
    tutorialStepIdx--;
    renderTutorialStep();
  }
});
$("nextTutorialBtn")?.addEventListener("click", () => {
  const steps = getTutorialSteps();
  if (tutorialStepIdx < steps.length - 1) {
    tutorialStepIdx++;
    renderTutorialStep();
  } else {
    finishTutorial(false);
  }
});
$("tutorialModal")?.addEventListener("click", (e) => {
  if (e.target === $("tutorialModal")) finishTutorial(true);
});

// ============================================================
// COUNTER BALE RDF HARIAN PER LINE (F11 — counter up & reset per 00:00)
// ============================================================
function renderBaleCounter() {
  const todayStr = getLocalDateStr();
  const todayRows = (state.baleHistory || []).filter((r) => r.tanggal === todayStr);
  const totalAll = todayRows.reduce((acc, r) => acc + (Number(r.total_bale) || 0), 0);

  if ($("baleTodayDate")) $("baleTodayDate").textContent = todayStr;
  if ($("baleTodayCount")) $("baleTodayCount").textContent = totalAll;

  if ($("balePerLineList")) {
    const lines = getUniqueLines(true).filter((l) => String(l).toLowerCase() !== "residu");
    const displayLines = lines.length > 0 ? lines : ["1", "2", "3"];
    const byLine = new Map();
    todayRows.forEach((r) => {
      const k = String(r.line || "1");
      if (k.toLowerCase() === "residu") return;
      if (!displayLines.includes(k)) displayLines.push(k);
      if (!byLine.has(k)) byLine.set(k, { total: 0, s1: 0, s2: 0 });
      const entry = byLine.get(k);
      const val = Number(r.total_bale) || 0;
      entry.total += val;
      if (String(r.shift || "Shift 1") === "Shift 2") entry.s2 += val;
      else entry.s1 += val;
    });
    const rec = state.baleRecentEvents || {};
    const fmtLogTime = (ts) =>
      new Date(ts).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

    $("balePerLineList").style.alignItems = "flex-start";
    $("balePerLineList").innerHTML = displayLines
      .map((l) => {
        const ln = String(l);
        const d = byLine.get(ln) || { total: 0, s1: 0, s2: 0 };
        const list = Array.isArray(rec[ln]) ? rec[ln].slice(0, 5) : [];
        const logsListHtml =
          list.length > 0
            ? `<ul style="margin:6px 0 0 0;padding-left:16px;font-size:11.5px;color:#475569;line-height:1.45;">${list
                .map((ev) => {
                  const src = ev.manual ? " (manual)" : "";
                  return `<li><strong>+${Number(ev.delta) || 0}</strong>${src} <span class="muted">• ${escapeHtml(fmtLogTime(ev.ts))}</span></li>`;
                })
                .join("")}</ul>`
            : `<div class="muted" style="font-size:11px;margin-top:5px;padding-left:4px;">Belum ada log</div>`;
        return `
          <div style="display:flex;flex-direction:column;min-width:170px;">
            <span class="bale-line-pill">Line ${escapeHtml(ln)}: <strong>${d.total}</strong> <span class="muted">(S1: ${d.s1} | S2: ${d.s2})</span></span>
            ${logsListHtml}
          </div>
        `;
      })
      .join("");
  }

  if ($("baleLastUpdated")) {
    const latest = todayRows
      .filter((r) => r.updated_at)
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))[0];
    if (latest) {
      const timePart = new Date(latest.updated_at).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const byPart = latest.updated_by ? ` oleh ${latest.updated_by}` : "";
      $("baleLastUpdated").textContent = `Update terakhir Line ${latest.line || "1"} (${latest.shift || "Shift 1"}) jam ${timePart}${byPart}`;
    } else {
      $("baleLastUpdated").textContent = "Belum ada update hari ini";
    }
  }

  if ($("baleRecentLogs")) {
    $("baleRecentLogs").textContent = "";
  }
}

async function loadBaleCounter() {
  const todayStr = getLocalDateStr();
  if (!isSupabaseMode()) {
    state.baleHistory = [];
    renderBaleCounter();
    return;
  }
  try {
    const rows = await supabaseFetchAll(`bale_daily_counters?select=*&order=tanggal.desc,line.asc`, 5000);
    state.baleHistory = rows || [];
  } catch (err) {
    console.warn("Bale counter load:", err.message);
    state.baleHistory = [];
  }
  renderBaleCounter();
}

async function incrementBaleCounter(delta) {
  if (!state.currentUser || state.currentUser.role === "guest") {
    showToast("Mode Guest tidak dapat mengubah counter bale.");
    return;
  }
  const addVal = parseInt(delta, 10);
  if (!Number.isFinite(addVal) || addVal <= 0) {
    showToast("Jumlah penambahan bale harus minimal 1.");
    return;
  }
  const todayStr = getLocalDateStr();
  const selectedLine = $("baleLineSelect")?.value || "1";
  const selectedShift = $("baleShiftSelect")?.value || "Shift 1";
  const actor = state.currentUser.full_name || state.currentUser.username || "";
  try {
    // Ambil nilai terbaru hari ini untuk line & shift terpilih agar tidak menimpa update teknisi lain
    const existing = await supabaseRest(
      `bale_daily_counters?tanggal=eq.${todayStr}&line=eq.${encodeURIComponent(selectedLine)}&shift=eq.${encodeURIComponent(selectedShift)}&select=*`
    );
    const currentTotal = existing && existing.length > 0 ? Number(existing[0].total_bale) || 0 : 0;
    const newTotal = currentTotal + addVal;

    const rows = await supabaseRest("bale_daily_counters", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        tanggal: todayStr,
        line: selectedLine,
        shift: selectedShift,
        total_bale: newTotal,
        updated_at: new Date().toISOString(),
        updated_by: actor,
      }),
    });
    const saved = rows && rows[0] ? rows[0] : {
      tanggal: todayStr,
      line: selectedLine,
      shift: selectedShift,
      total_bale: newTotal,
      updated_at: new Date().toISOString(),
      updated_by: actor,
    };
    const hIdx = state.baleHistory.findIndex(
      (r) => r.tanggal === todayStr && String(r.line || "1") === String(selectedLine) && String(r.shift || "Shift 1") === String(selectedShift)
    );
    if (hIdx !== -1) state.baleHistory[hIdx] = saved;
    else state.baleHistory.unshift(saved);
    state.baleRecentEvents = state.baleRecentEvents || { "1": [], "2": [], "3": [] };
    const lnKey = String(selectedLine || "1");
    if (!Array.isArray(state.baleRecentEvents[lnKey])) state.baleRecentEvents[lnKey] = [];
    const nowTs = Date.now();
    state.baleRecentEvents[lnKey].unshift({ ts: nowTs, line: lnKey, delta: addVal, manual: true });
    state.baleRecentEvents[lnKey] = state.baleRecentEvents[lnKey].slice(0, 5);
    state.baleTimelineEvents = mergeBaleTimelineEvents(state.baleTimelineEvents, [
      { ts: nowTs, line: lnKey, delta: addVal, shift: selectedShift, totalAfter: saved.total_bale, source: "Manual" },
    ]);
    if (isSupabaseMode()) {
      const nowDate = new Date(nowTs);
      const prodDate = new Date(nowDate);
      if (nowDate.getHours() < 8) prodDate.setDate(prodDate.getDate() - 1);
      supabaseRest("bale_increment_events", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          event_ts: nowDate.toISOString(),
          tanggal: todayStr,
          prod_tanggal: getLocalDateStr(prodDate),
          line: lnKey,
          shift: selectedShift,
          delta_bale: addVal,
          total_after: saved.total_bale,
          source: actor ? `Manual (${actor})` : "Manual",
        }),
      }).catch(() => {});
    }
    renderBaleCounter();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`+${addVal} Bale Line ${selectedLine} (${selectedShift}) — Total: ${saved.total_bale}`);
  } catch (err) {
    showToast("Gagal update Bale: " + err.message);
  }
}

document.querySelectorAll(".bale-quick-btn").forEach((btn) => {
  btn.addEventListener("click", () => incrementBaleCounter(btn.dataset.baleAdd));
});

$("baleAddBtn")?.addEventListener("click", async () => {
  const val = $("baleAddInput")?.value;
  await incrementBaleCounter(val);
  if ($("baleAddInput")) $("baleAddInput").value = "";
});

// ============================================================
// WAKTU PRODUKSI PER LINE (F12 Opsi C — Start/Stop + Manual)
// ============================================================
function inferProdEndDate(s) {
  if (!s || !s.tanggal) return getLocalDateStr();
  if (s.tanggal_selesai) return s.tanggal_selesai;
  if (!s.waktu_mulai || !s.waktu_selesai) return s.tanggal;
  const sTime = s.waktu_mulai.length === 5 ? s.waktu_mulai + ":00" : s.waktu_mulai;
  const start = new Date(`${s.tanggal}T${sTime}`);
  if (!Number.isNaN(start.getTime())) {
    if (s.durasi_menit !== null && s.durasi_menit !== undefined && Number(s.durasi_menit) > 0) {
      const end = new Date(start.getTime() + Number(s.durasi_menit) * 60000);
      const y = end.getFullYear();
      const m = String(end.getMonth() + 1).padStart(2, "0");
      const d = String(end.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    const eTime = s.waktu_selesai.length === 5 ? s.waktu_selesai + ":00" : s.waktu_selesai;
    if (eTime < sTime) {
      const nextDay = new Date(start.getTime() + 86400000);
      const y = nextDay.getFullYear();
      const m = String(nextDay.getMonth() + 1).padStart(2, "0");
      const d = String(nextDay.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  return s.tanggal;
}

function getProdSessionMinutes(s) {
  if (s.waktu_selesai) {
    const mins = s.durasi_menit !== null && s.durasi_menit !== undefined
      ? Number(s.durasi_menit)
      : calcDurationMinutes(s.tanggal, s.waktu_mulai, inferProdEndDate(s), s.waktu_selesai);
    return { minutes: Number.isFinite(mins) ? mins : 0, isLive: false };
  }
  const live = calcDurationMinutes(s.tanggal, s.waktu_mulai, getLocalDateStr(), getLocalTimeStr());
  return { minutes: live !== null ? live : 0, isLive: true };
}

function getShiftOverlapMinutes(s, shift) {
  const toMin = (t) => {
    const parts = String(t || "").split(":");
    const hh = parseInt(parts[0], 10);
    const mm = parseInt(parts[1], 10) || 0;
    return Number.isNaN(hh) ? null : hh * 60 + mm;
  };
  const startM = toMin(s.waktu_mulai);
  if (startM === null) return 0;
  let endM = s.waktu_selesai ? toMin(s.waktu_selesai) : toMin(getLocalTimeStr());
  if (endM === null) return 0;
  if (endM <= startM) endM += 24 * 60;

  let wStart = 0, wEnd = 24 * 60;
  if (shift === "Shift 1") { wStart = 8 * 60; wEnd = 16 * 60; }
  else if (shift === "Shift 2") { wStart = 16 * 60; wEnd = 24 * 60; }
  else if (shift === "Shift 3") { wStart = 0; wEnd = 8 * 60; }

  const overlap1 = Math.max(0, Math.min(endM, wEnd) - Math.max(startM, wStart));
  const overlap2 = Math.max(0, Math.min(endM, wEnd + 24 * 60) - Math.max(startM, wStart + 24 * 60));
  return overlap1 + overlap2;
}

function getFilteredProdSessions() {
  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const line = $("dashFilterLine")?.value || "all";
  const shift = $("dashFilterShift")?.value || "all";
  const winStartMs = dFrom ? new Date(`${dFrom}T00:00:00`).getTime() : 0;
  const winEndMs = dTo ? new Date(`${dTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
  return (state.prodSessions || []).filter((s) => {
    if (line !== "all" && String(s.line) !== line) return false;
    if (shift === "00_24") {
      return calcClippedWindowMin(s.tanggal, s.waktu_mulai, s.waktu_selesai ? s.tanggal : "", s.waktu_selesai, winStartMs, winEndMs) > 0;
    }
    if (dFrom && s.tanggal < dFrom) return false;
    if (dTo && s.tanggal > dTo) return false;
    if (shift !== "all") {
      if (s.shift && String(s.shift).trim() !== shift) return false;
      if (!s.shift && getShiftOverlapMinutes(s, shift) <= 0) return false;
    }
    return true;
  });
}

const DASH_PROD_DAYS_PER_PAGE = 5;
let dashProdPage = 1;
let lastDashProdRows = [];

function renderDashProdTable(prodRows, keepPage = false) {
  const tbody = $("dashProdBody");
  const pagerEl = $("dashProdPagination");
  if (!tbody) return;
  lastDashProdRows = Array.isArray(prodRows) ? prodRows : [];
  if (!keepPage) dashProdPage = 1;

  if (lastDashProdRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px;">Belum ada sesi waktu produksi pada rentang waktu ini.</td></tr>`;
    if (pagerEl) pagerEl.innerHTML = "";
    return;
  }

  // Kelompokkan per tanggal unik (terbaru di atas), maks. 5 hari per halaman
  const uniqueDates = Array.from(new Set(lastDashProdRows.map((s) => s.tanggal || "")))
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));
  const totalPages = Math.max(1, Math.ceil(uniqueDates.length / DASH_PROD_DAYS_PER_PAGE));
  if (dashProdPage > totalPages) dashProdPage = totalPages;
  if (dashProdPage < 1) dashProdPage = 1;

  const startIdx = (dashProdPage - 1) * DASH_PROD_DAYS_PER_PAGE;
  const pageDates = uniqueDates.slice(startIdx, startIdx + DASH_PROD_DAYS_PER_PAGE);
  const pageDateSet = new Set(pageDates);
  const pageRows = lastDashProdRows
    .filter((s) => pageDateSet.has(s.tanggal || ""))
    .sort((a, b) => {
      const dCmp = String(b.tanggal || "").localeCompare(String(a.tanggal || ""));
      if (dCmp !== 0) return dCmp;
      const lCmp = String(a.line || "").localeCompare(String(b.line || ""));
      if (lCmp !== 0) return lCmp;
      return String(a.waktu_mulai || "").localeCompare(String(b.waktu_mulai || ""));
    });

  const canEditProd = state.currentUser && (isAdmin() || state.currentUser.role === "teknisi" || state.currentUser.role === "leader");
  tbody.innerHTML = pageRows
    .map((s) => {
      const { minutes, isLive } = getProdSessionMinutes(s);
      const selesaiHtml = s.waktu_selesai
        ? escapeHtml(s.waktu_selesai)
        : `<span class="badge badge-resolved">Berjalan</span>`;
      const durHtml = isLive
        ? `${formatDuration(minutes)} <span class="muted" style="font-size:11px;">(berjalan)</span>`
        : formatDuration(minutes);
      const actionHtml = canEditProd
        ? `<td><div class="actions-cell">
            <button type="button" class="btn btn-ghost btn-sm" onclick="openProdSessionModal(${s.id})">Edit</button>
            ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" onclick="deleteProdSession(${s.id})">Hapus</button>` : ""}
           </div></td>`
        : `<td class="auth-only hidden"></td>`;
      return `
        <tr>
          <td class="mono">${escapeHtml(s.tanggal)}</td>
          <td>Line ${escapeHtml(s.line)}</td>
          <td class="mono">${escapeHtml(s.waktu_mulai)}</td>
          <td class="mono">${selesaiHtml}</td>
          <td class="mono"><strong>${durHtml}</strong></td>
          <td>${escapeHtml(s.catatan || "-")}</td>
          <td>${escapeHtml(s.created_by || "-")}</td>
          ${actionHtml}
        </tr>
      `;
    })
    .join("");

  if (pagerEl) {
    const newest = pageDates[0] || "";
    const oldest = pageDates[pageDates.length - 1] || "";
    const rangeTxt = oldest && newest ? (oldest === newest ? newest : `${oldest} s.d. ${newest}`) : "-";
    pagerEl.innerHTML = `
      <span class="muted" style="font-size:12px;">
        Halaman <strong>${dashProdPage}</strong> / ${totalPages} • Menampilkan <strong>${pageDates.length}</strong> hari (${escapeHtml(rangeTxt)}) dari ${uniqueDates.length} hari • ${pageRows.length} sesi
      </span>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn btn-ghost btn-sm" ${dashProdPage <= 1 ? "disabled" : ""} onclick="window.setDashProdPage(${dashProdPage - 1})">‹ Sebelumnya</button>
        <button type="button" class="btn btn-ghost btn-sm" ${dashProdPage >= totalPages ? "disabled" : ""} onclick="window.setDashProdPage(${dashProdPage + 1})">Berikutnya ›</button>
      </div>
    `;
  }
}

window.setDashProdPage = function setDashProdPage(p) {
  dashProdPage = p;
  renderDashProdTable(lastDashProdRows, true);
};

function renderProdWidget() {
  const todayStr = getLocalDateStr();
  const todaySessions = (state.prodSessions || []).filter((s) => s.tanggal === todayStr);
  const todayGross = todaySessions.reduce((acc, s) => acc + getProdSessionMinutes(s).minutes, 0);
  const todayProdDowntime = calcMergedDowntimeMinutes(
    (state.logs || []).filter((l) => l.tanggal_problem_masuk === todayStr && l.menghambat_produksi === true)
  );
  const todayNet = Math.max(0, todayGross - todayProdDowntime);

  if ($("prodTodayDate")) $("prodTodayDate").textContent = todayStr;
  if ($("prodTodayGross")) $("prodTodayGross").textContent = formatDuration(todayGross);
  if ($("prodTodayNet")) $("prodTodayNet").textContent = formatDuration(todayNet);

  if ($("prodPerLineList")) {
    const lines = getUniqueLines(true);
    const displayLines = lines.length > 0 ? lines : ["1", "2", "3"];
    $("prodPerLineList").innerHTML = displayLines
      .map((l) => {
        const lineSessions = todaySessions.filter((s) => String(s.line) === String(l));
        const active = lineSessions.find((s) => !s.waktu_selesai);
        const totalMin = lineSessions.reduce((acc, s) => acc + getProdSessionMinutes(s).minutes, 0);
        if (active) {
          return `<span class="bale-line-pill" style="border-color:#86efac;background:#f0fdf4;color:#166534;">🟢 Line ${escapeHtml(l)}: Jalan (${formatDuration(totalMin)})</span>`;
        }
        return `<span class="bale-line-pill">Line ${escapeHtml(l)}: <strong>${formatDuration(totalMin)}</strong></span>`;
      })
      .join("");
  }

  // Toggle Start / Stop button for selected line
  const selLine = $("prodLineSelect")?.value || "1";
  const runningOnSel = todaySessions.find((s) => String(s.line) === String(selLine) && !s.waktu_selesai);
  if ($("prodStartBtn")) $("prodStartBtn").classList.toggle("hidden", Boolean(runningOnSel));
  if ($("prodStopBtn")) $("prodStopBtn").classList.toggle("hidden", !runningOnSel);
  renderProdSuggestBox();
}

function renderProdSuggestBox() {
  const box = $("prodSuggestBox");
  if (!box) return;
  const detectMap = state.scadaProdDetect;
  if (!detectMap) {
    box.textContent = "";
    return;
  }
  const todayStr = getLocalDateStr();
  const canEdit = Boolean(state.currentUser && state.currentUser.role !== "guest");
  const linesHtml = ["1", "2", "3"]
    .map((ln) => {
      const det = detectMap[ln];
      if (!det || !det.lastTelemetry) return "";
      const tel = det.lastTelemetry;
      const todaySessions = (state.prodSessions || []).filter((s) => s.tanggal === todayStr && String(s.line) === ln);
      const running = todaySessions.find((s) => !s.waktu_selesai);

      let actionHtml = "";
      if (canEdit && !running && det.suggestedStart && det.suggestedStart.tanggal === todayStr && todaySessions.length === 0) {
        actionHtml = ` <button type="button" class="btn btn-success btn-sm" style="padding:2px 8px;font-size:11px;margin-left:6px;" onclick="applyScadaSuggestStart('${ln}','${det.suggestedStart.tanggal}','${det.suggestedStart.time}')">✅ Terapkan Start ${escapeHtml(det.suggestedStart.time)}</button>`;
      } else if (canEdit && running && det.suggestedStop) {
        actionHtml = ` <button type="button" class="btn btn-danger btn-sm" style="padding:2px 8px;font-size:11px;margin-left:6px;" onclick="applyScadaSuggestStop(${running.id},'${det.suggestedStop.tanggal}','${det.suggestedStop.time}')">⏹ Terapkan Stop ${escapeHtml(det.suggestedStop.time)}</button>`;
      }
      const stateBadge = det.isRunning
        ? (det.heldByProblem ? "⏸️ Aktif (Ditahan Problem OPEN)" : "🔥 Produksi Aktif")
        : (det.phase === "pre_start" ? "⏳ Pre-Start (Menunggu Bale)" : "❄️ Stand-by");
      const damperVal = tel.damperOn ?? tel.fuelOn;
      return `<div style="margin-top:3px;">🌡️ <strong>Line ${ln}</strong>: TT1 <strong>${tel.maxTt1}°C</strong> • TT2 <strong>${tel.maxTt2}°C</strong> • Damper: <strong>${damperVal ? "ON" : "OFF"}</strong> (${stateBadge})${actionHtml}</div>`;
    })
    .filter(Boolean)
    .join("");

  box.innerHTML = linesHtml;
}

window.applyScadaSuggestStart = async function (line, tanggal, waktu_mulai) {
  if (!state.currentUser || state.currentUser.role === "guest") return;
  const actor = state.currentUser.full_name || state.currentUser.username || "";
  try {
    const rows = await supabaseRest("production_sessions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        tanggal,
        line,
        shift: "",
        waktu_mulai,
        waktu_selesai: "",
        durasi_menit: null,
        catatan: "Auto-suggest SCADA",
        created_by: actor,
      }),
    });
    if (rows && rows[0]) state.prodSessions.unshift(rows[0]);
    renderProdWidget();
    renderLogsTable();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`Start produksi Line ${line} diterapkan (${waktu_mulai})`);
  } catch (err) {
    showToast("Gagal menerapkan saran Start: " + err.message);
  }
};

window.applyScadaSuggestStop = async function (sessionId, tanggalSelesai, waktu_selesai) {
  if (!state.currentUser || state.currentUser.role === "guest") return;
  const running = (state.prodSessions || []).find((s) => Number(s.id) === Number(sessionId));
  if (!running) return;
  const dur = calcDurationMinutes(running.tanggal, running.waktu_mulai, tanggalSelesai, waktu_selesai);
  try {
    const rows = await supabaseRest(`production_sessions?id=eq.${running.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ waktu_selesai, durasi_menit: dur }),
    });
    if (rows && rows[0]) {
      const idx = state.prodSessions.findIndex((x) => Number(x.id) === Number(running.id));
      if (idx !== -1) state.prodSessions[idx] = rows[0];
    }
    renderProdWidget();
    renderLogsTable();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`Stop produksi Line ${running.line} diterapkan (${waktu_selesai})`);
  } catch (err) {
    showToast("Gagal menerapkan saran Stop: " + err.message);
  }
};

$("prodLogToggleBtn")?.addEventListener("click", () => {
  const box = $("prodAutoLogBox");
  if (!box) return;
  const hidden = box.classList.toggle("hidden");
  $("prodLogToggleBtn").textContent = hidden ? "📋 Log Status" : "📋 Tutup Log";
  if (!hidden) renderProdAutoLogs();
});

function renderProdAutoLogs() {
  const box = $("prodAutoLogBox");
  if (!box) return;
  const logs = state.scadaProdLogs || [];
  if (logs.length === 0) {
    box.innerHTML = `<span class="muted">Belum ada log transisi Start/Stop tercatat.</span>`;
    return;
  }
  box.innerHTML = logs
    .map((l) => `<div><span class="mono muted">${escapeHtml(l.tanggal)} ${escapeHtml(l.time)}</span> • <strong>Line ${escapeHtml(l.line)}</strong> • <strong>${escapeHtml(l.event)}</strong>${l.detail ? ` — ${escapeHtml(l.detail)}` : ""}</div>`)
    .join("");
}

$("prodTestDetectBtn")?.addEventListener("click", () => {
  $("simResultBox")?.classList.add("hidden");
  $("prodTestModal")?.classList.remove("hidden");
});

function closeProdTestModal() {
  $("prodTestModal")?.classList.add("hidden");
}
$("closeProdTestModalBtn")?.addEventListener("click", closeProdTestModal);
$("closeProdTestFooterBtn")?.addEventListener("click", closeProdTestModal);

window.fillProdSimPreset = function (preset) {
  if (preset === "plant_off") {
    $("simInitialState").value = "standby";
    $("simTt1").value = 137;
    $("simTt2").value = 73;
    $("simFuel").value = "true";
    $("simBale").value = "false";
    if ($("simOpenProblem")) $("simOpenProblem").value = "false";
    $("simMinutes").value = 30;
  } else if (preset === "start") {
    $("simInitialState").value = "standby";
    $("simTt1").value = 155;
    $("simTt2").value = 108;
    $("simFuel").value = "true";
    $("simBale").value = "true";
    if ($("simOpenProblem")) $("simOpenProblem").value = "false";
    $("simMinutes").value = 5;
  } else if (preset === "problem_hold") {
    $("simInitialState").value = "running";
    $("simTt1").value = 130;
    $("simTt2").value = 85;
    $("simFuel").value = "false";
    $("simBale").value = "false";
    if ($("simOpenProblem")) $("simOpenProblem").value = "true";
    $("simMinutes").value = 60;
  } else if (preset === "stop") {
    $("simInitialState").value = "running";
    $("simTt1").value = 110;
    $("simTt2").value = 80;
    $("simFuel").value = "false";
    $("simBale").value = "false";
    if ($("simOpenProblem")) $("simOpenProblem").value = "false";
    $("simMinutes").value = 50;
  }
};

$("runProdSimBtn")?.addEventListener("click", async () => {
  const base = getScadaApiBase();
  const resBox = $("simResultBox");
  const payload = {
    initialRunning: $("simInitialState").value === "running",
    maxTt1: Number($("simTt1").value) || 0,
    maxTt2: Number($("simTt2").value) || 0,
    damperOn: $("simFuel").value === "true",
    baleIncreased: $("simBale").value === "true",
    hasOpenBlockingProblem: $("simOpenProblem")?.value === "true",
    minutesElapsed: Number($("simMinutes").value) || 0,
  };
  try {
    const res = await fetch(`${base}/api/scada/test-prod-detect`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "true" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.ok || !json.state) throw new Error(json.error || `HTTP ${res.status}`);
    const st = json.state;
    let statusText = "";
    let cls = "pfd-side";
    if (!payload.initialRunning && st.isRunning) {
      cls = "pfd-parallel-ok";
      statusText = `🔥 <strong>START TERKONFIRMASI (+Bale)!</strong> Sesi dicatat mulai <strong>${escapeHtml(st.suggestedStart?.time || "-")}</strong>.`;
    } else if (!payload.initialRunning && st.phase === "pre_start") {
      cls = "pfd-side";
      statusText = `⏳ <strong>PRE-START (Menunggu Bale):</strong> Warm-up terdeteksi, belum disimpan ke DB sampai minimal +1 Bale keluar.`;
    } else if (payload.initialRunning && st.isRunning && st.heldByProblem) {
      cls = "pfd-parallel-ok";
      statusText = `⏸️ <strong>DITAHAN PROBLEM OPEN:</strong> Tidak ada Bale baru, namun Auto-Stop ditahan karena ada Log Problem Hambat Produksi yang masih OPEN.`;
    } else if (payload.initialRunning && !st.isRunning && st.suggestedStop) {
      cls = "pfd-series";
      statusText = `⏹ <strong>AUTO-STOP TERDETEKSI!</strong> Tanpa Bale baru melewati batas waktu → Stop dicatat mundur ke Bale terakhir: <strong>${escapeHtml(st.suggestedStop.time)}</strong>.`;
    } else if (payload.initialRunning && st.isRunning) {
      cls = "pfd-parallel-ok";
      statusText = `✅ <strong>TETAP AKTIF:</strong> Belum melewati batas idle tanpa Bale (45 mnt saat Damper OFF / 90 mnt saat Damper ON).`;
    } else {
      cls = "pfd-side";
      statusText = `❄️ <strong>TETAP STAND-BY:</strong> Tidak ada Bale baru dan suhu belum masuk kriteria Warm-up (Damper ON + TT1≥150°C atau TT2≥100°C).`;
    }
    resBox.className = `pfd-flow-banner ${cls}`;
    resBox.innerHTML = statusText;
  } catch (err) {
    resBox.className = "pfd-flow-banner pfd-series";
    resBox.textContent = "Gagal menjalankan simulasi: " + err.message;
  }
});

async function loadProdSessions() {
  if (!isSupabaseMode()) {
    state.prodSessions = [];
    renderProdWidget();
    return;
  }
  try {
    const rows = await supabaseFetchAll("production_sessions?select=*&order=tanggal.desc,id.desc", 5000);
    state.prodSessions = rows || [];
  } catch (err) {
    console.warn("Prod sessions load:", err.message);
    state.prodSessions = [];
  }
  renderProdWidget();
  renderLogsTable();
}

async function loadTimbanganHistory() {
  if (!isSupabaseMode()) {
    state.timbanganHistory = [];
    state.bunkerCalibrations = [];
    return;
  }
  try {
    const [rows, cals, dmgs] = await Promise.all([
      supabaseFetchAll("timbangan_daily_summary?select=*&order=tanggal.desc,line.asc", 5000),
      supabaseRest("bunker_calibrations?select=*&order=tanggal.desc").catch(() => []),
      supabaseRest("damaged_bales?select=*&order=tanggal.desc,id.desc").catch(() => []),
    ]);
    state.timbanganHistory = rows || [];
    state.bunkerCalibrations = cals || [];
    state.damagedBales = dmgs || [];
  } catch (err) {
    console.warn("Timbangan history load (tabel belum dibuat?):", err.message);
    state.timbanganHistory = [];
    state.bunkerCalibrations = [];
    state.damagedBales = [];
  }
  if (canViewDashboard()) renderDashTimbangan();
}

window.openDamagedBaleModal = function openDamagedBaleModal() {
  if (!isAdmin()) return;
  if ($("dbTanggal")) $("dbTanggal").value = getLocalDateStr();
  if ($("dbJumlahBale")) $("dbJumlahBale").value = "1";
  const _dbInfo = getActualBaleWeightInfo();
  if ($("dbTonPreview")) $("dbTonPreview").textContent = _dbInfo.kgPerBale > 0 ? `= ${_dbInfo.tonPerBale.toFixed(2)} Ton (${Math.round(_dbInfo.kgPerBale)} kg/bale aktual)` : "= - (belum ada rit RDF)";
  if ($("dbCatatan")) $("dbCatatan").value = "";
  $("damagedBaleModal")?.classList.remove("hidden");
};
function closeDamagedBaleModal() { $("damagedBaleModal")?.classList.add("hidden"); }
$("closeDamagedBaleBtn")?.addEventListener("click", closeDamagedBaleModal);
$("cancelDamagedBaleBtn")?.addEventListener("click", closeDamagedBaleModal);
$("dbJumlahBale")?.addEventListener("input", () => {
  const n = Number($("dbJumlahBale").value) || 0;
  const _dbInfo = getActualBaleWeightInfo();
  if ($("dbTonPreview")) $("dbTonPreview").textContent = _dbInfo.kgPerBale > 0 ? `= ${(n * _dbInfo.tonPerBale).toFixed(1)} Ton (${Math.round(n * _dbInfo.kgPerBale)} kg • ${Math.round(_dbInfo.kgPerBale)} kg/bale aktual)` : "= - (belum ada rit RDF)";
});
$("damagedBaleForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) return;
  const tanggal = $("dbTanggal").value;
  const jumlah_bale = Math.max(1, Math.round(Number($("dbJumlahBale").value) || 0));
  const berat_kg = Math.round(jumlah_bale * getActualKgPerBale());
  const activeArr = Array.from(document.querySelectorAll('#dbActiveLinesGroup input[type="checkbox"]:checked')).map((cb) => cb.value);
  if (activeArr.length === 0) {
    showToast("Pilih minimal 1 bunker aktif.");
    return;
  }
  const active_lines = activeArr.join(",");
  const catatan = $("dbCatatan").value.trim();
  const created_by = state.currentUser?.full_name || state.currentUser?.username || "";
  try {
    const rows = await supabaseRest("damaged_bales", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ tanggal, jumlah_bale, berat_kg, active_lines, catatan, created_by }),
    });
    if (rows && rows[0]) state.damagedBales.unshift(rows[0]);
    closeDamagedBaleModal();
    renderDashTimbangan();
    showToast(`${jumlah_bale} Bale rusak dicatat & dibagi rata ke Bunker Line ${active_lines}`);
  } catch (err) {
    showToast("Gagal menyimpan bale rusak (pastikan sql/14_damaged_bales_schema.sql sudah dijalankan): " + err.message);
  }
});

$("openBunkerCalBtn")?.addEventListener("click", () => {
  if (!isAdmin()) return;
  $("bcTanggal").value = getLocalDateStr();
  if ($("bcLine")) $("bcLine").value = "1";
  $("bcStokTon").value = "0";
  if ($("bcStokBale")) $("bcStokBale").value = "0";
  $("bcCatatan").value = "";
  $("bunkerCalModal")?.classList.remove("hidden");
});
window.openGudangCalModal = function openGudangCalModal() {
  if (!isAdmin()) return;
  $("bcTanggal").value = getLocalDateStr();
  if ($("bcLine")) $("bcLine").value = "GUDANG_RDF";
  $("bcStokTon").value = "0";
  if ($("bcStokBale")) $("bcStokBale").value = "0";
  $("bcCatatan").value = "";
  $("bunkerCalModal")?.classList.remove("hidden");
};
function closeBunkerCalModal() { $("bunkerCalModal")?.classList.add("hidden"); }
$("closeBunkerCalBtn")?.addEventListener("click", closeBunkerCalModal);
$("cancelBunkerCalBtn")?.addEventListener("click", closeBunkerCalModal);
$("bcZeroBtn")?.addEventListener("click", () => {
  if ($("bcStokTon")) $("bcStokTon").value = "0";
  if ($("bcStokBale")) $("bcStokBale").value = "0";
});
$("bcStokTon")?.addEventListener("input", () => {
  const ton = Number($("bcStokTon").value);
  if ($("bcStokBale") && Number.isFinite(ton)) {
    const _bcKg = getActualKgPerBale();
    $("bcStokBale").value = _bcKg > 0 ? String(Math.round((ton * 1000) / _bcKg)) : "0";
  }
});
$("bcStokBale")?.addEventListener("input", () => {
  const bale = Number($("bcStokBale").value);
  if ($("bcStokTon") && Number.isFinite(bale)) {
    const _bcTon = getActualTonPerBale();
    $("bcStokTon").value = _bcTon > 0 ? String(Number((bale * _bcTon).toFixed(1))) : "0";
  }
});

$("bunkerCalForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) return;
  const tanggal = $("bcTanggal").value;
  const line = $("bcLine").value;
  const stok_awal_kg = Math.round((Number($("bcStokTon").value) || 0) * 1000);
  const catatan = $("bcCatatan").value.trim();
  const actor = state.currentUser?.full_name || state.currentUser?.username || "";
  try {
    const rows = await supabaseRest("bunker_calibrations?on_conflict=tanggal,line", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ tanggal, line, stok_awal_kg, catatan, created_by: actor }),
    });
    if (rows && rows[0]) {
      const idx = state.bunkerCalibrations.findIndex((c) => c.tanggal === tanggal && String(c.line) === String(line));
      if (idx !== -1) state.bunkerCalibrations[idx] = rows[0];
      else state.bunkerCalibrations.unshift(rows[0]);
    }
    closeBunkerCalModal();
    renderDashTimbangan();
    showToast(`Kalibrasi bunker Line ${line} (${tanggal}) disimpan`);
  } catch (err) {
    showToast("Gagal menyimpan kalibrasi: " + err.message);
  }
});

$("prodLineSelect")?.addEventListener("change", renderProdWidget);

$("prodStartBtn")?.addEventListener("click", async () => {
  if (!state.currentUser || state.currentUser.role === "guest") return;
  const todayStr = getLocalDateStr();
  const line = $("prodLineSelect")?.value || "1";
  const nowTime = getLocalTimeStr();
  const actor = state.currentUser.full_name || state.currentUser.username || "";
  try {
    const rows = await supabaseRest("production_sessions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        tanggal: todayStr,
        line,
        waktu_mulai: nowTime,
        waktu_selesai: "",
        durasi_menit: null,
        catatan: "",
        created_by: actor,
      }),
    });
    if (rows && rows[0]) state.prodSessions.unshift(rows[0]);
    renderProdWidget();
    renderLogsTable();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`Produksi Line ${line} dimulai (${nowTime})`);
  } catch (err) {
    showToast("Gagal start produksi: " + err.message);
  }
});

$("prodStopBtn")?.addEventListener("click", async () => {
  if (!state.currentUser || state.currentUser.role === "guest") return;
  const todayStr = getLocalDateStr();
  const line = $("prodLineSelect")?.value || "1";
  const running = (state.prodSessions || []).find(
    (s) => s.tanggal === todayStr && String(s.line) === String(line) && !s.waktu_selesai
  );
  if (!running) return;
  const nowTime = getLocalTimeStr();
  const dur = calcDurationMinutes(running.tanggal, running.waktu_mulai, todayStr, nowTime);
  try {
    const rows = await supabaseRest(`production_sessions?id=eq.${running.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ waktu_selesai: nowTime, durasi_menit: dur }),
    });
    if (rows && rows[0]) {
      const idx = state.prodSessions.findIndex((x) => Number(x.id) === Number(running.id));
      if (idx !== -1) state.prodSessions[idx] = rows[0];
    }
    renderProdWidget();
    renderLogsTable();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`Produksi Line ${line} dihentikan (${formatDuration(dur)})`);
  } catch (err) {
    showToast("Gagal stop produksi: " + err.message);
  }
});

window.openProdSessionModal = function (id = null) {
  if (!state.currentUser || state.currentUser.role === "guest") return;
  if (id) {
    const s = state.prodSessions.find((x) => Number(x.id) === Number(id));
    if (!s) return;
    $("prodModalTitle").textContent = `Edit Sesi Produksi #${s.id}`;
    $("prodSessionId").value = s.id;
    $("pmTanggal").value = s.tanggal;
    $("pmTanggalSelesai").value = inferProdEndDate(s);
    $("pmLine").value = String(s.line);
    $("pmMulai").value = s.waktu_mulai || "";
    $("pmSelesai").value = s.waktu_selesai || "";
    $("pmCatatan").value = s.catatan || "";
  } else {
    $("prodModalTitle").textContent = "+ Input Manual Waktu Produksi";
    $("prodSessionId").value = "";
    $("pmTanggal").value = getLocalDateStr();
    $("pmTanggalSelesai").value = getLocalDateStr();
    $("pmLine").value = $("prodLineSelect")?.value || "1";
    $("pmMulai").value = "08:00:00";
    $("pmSelesai").value = getLocalTimeStr();
    $("pmCatatan").value = "";
  }
  $("prodSessionModal").classList.remove("hidden");
};

function closeProdModal() {
  $("prodSessionModal")?.classList.add("hidden");
}
$("prodManualBtn")?.addEventListener("click", () => openProdSessionModal(null));
$("dashAddProdBtn")?.addEventListener("click", () => openProdSessionModal(null));
$("closeProdModalBtn")?.addEventListener("click", closeProdModal);
$("cancelProdModalBtn")?.addEventListener("click", closeProdModal);

function syncProdModalEndDate() {
  const sDate = $("pmTanggal")?.value;
  const eDateEl = $("pmTanggalSelesai");
  const sTime = $("pmMulai")?.value;
  const eTime = $("pmSelesai")?.value;
  if (!sDate || !eDateEl) return;
  if (!eDateEl.value || eDateEl.value < sDate) {
    eDateEl.value = sDate;
  }
  if (sTime && eTime && eTime < sTime && eDateEl.value === sDate) {
    const d = new Date(`${sDate}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      d.setDate(d.getDate() + 1);
      eDateEl.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
  }
}
$("pmTanggal")?.addEventListener("change", syncProdModalEndDate);
$("pmMulai")?.addEventListener("change", syncProdModalEndDate);
$("pmSelesai")?.addEventListener("change", syncProdModalEndDate);

$("prodSessionForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.currentUser || state.currentUser.role === "guest") return;
  const id = $("prodSessionId").value;
  const tanggal = $("pmTanggal").value;
  const tanggal_selesai = $("pmTanggalSelesai").value || tanggal;
  const line = $("pmLine").value;
  const waktu_mulai = $("pmMulai").value;
  const waktu_selesai = $("pmSelesai").value;
  const catatan = $("pmCatatan").value.trim();
  const durasi_menit = waktu_selesai ? calcDurationMinutes(tanggal, waktu_mulai, tanggal_selesai, waktu_selesai) : null;
  const actor = state.currentUser.full_name || state.currentUser.username || "";

  try {
    if (id) {
      const rows = await supabaseRest(`production_sessions?id=eq.${id}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ tanggal, line, waktu_mulai, waktu_selesai, durasi_menit, catatan }),
      });
      if (rows && rows[0]) {
        const idx = state.prodSessions.findIndex((x) => Number(x.id) === Number(id));
        if (idx !== -1) state.prodSessions[idx] = rows[0];
      }
      showToast(`Sesi produksi #${id} diperbarui`);
    } else {
      const rows = await supabaseRest("production_sessions", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ tanggal, line, waktu_mulai, waktu_selesai, durasi_menit, catatan, created_by: actor }),
      });
      if (rows && rows[0]) state.prodSessions.unshift(rows[0]);
      showToast("Sesi waktu produksi ditambahkan");
    }
    closeProdModal();
    renderProdWidget();
    if (canViewDashboard()) renderAdminDashboard();
  } catch (err) {
    showToast("Gagal menyimpan sesi: " + err.message);
  }
});

window.deleteProdSession = async function (id) {
  if (!isAdmin()) return;
  if (!confirm(`Yakin hapus sesi waktu produksi #${id}?`)) return;
  try {
    await supabaseRest(`production_sessions?id=eq.${id}`, { method: "DELETE" });
    state.prodSessions = state.prodSessions.filter((x) => Number(x.id) !== Number(id));
    renderProdWidget();
    if (canViewDashboard()) renderAdminDashboard();
    showToast(`Sesi #${id} dihapus`);
  } catch (err) {
    showToast("Gagal menghapus: " + err.message);
  }
};

// ============================================================
// SCADA OUTPUT BALL (GET /api/scada)
// ============================================================
async function loadScadaOutputBall(forceRefresh = false) {
  if (!isAdmin() && !hasPermit("view_scada")) return;
  const valEl = $("scadaOutputBall");
  const timeEl = $("scadaUpdatedAt");
  const btnEl = $("scadaRefreshBtn");
  if (!valEl || !timeEl) return;

  const base = getScadaApiBase();
  const endpoint = `${base}/api/scada${forceRefresh ? "?refresh=1" : ""}`;

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "Memuat...";
  }
  try {
    const res = await fetch(endpoint, {
      headers: { "ngrok-skip-browser-warning": "true" },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok || !json.data) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    valEl.textContent = json.data.outputBall ?? "-";
    if (json.data.prodDetect) {
      state.scadaProdDetect = json.data.prodDetect;
      renderProdSuggestBox();
    }
    if (Array.isArray(json.data.prodLogs)) {
      state.scadaProdLogs = json.data.prodLogs;
      if (!$("prodAutoLogBox")?.classList.contains("hidden")) renderProdAutoLogs();
    }
    if (json.data.recentBaleEvents && typeof json.data.recentBaleEvents === "object") {
      state.baleRecentEvents = json.data.recentBaleEvents;
      const flatRecent = Object.values(json.data.recentBaleEvents).flat();
      if (flatRecent.length > 0) {
        state.baleTimelineEvents = mergeBaleTimelineEvents(state.baleTimelineEvents, flatRecent);
        if (canViewDashboard() && $("dashboardTab")?.classList.contains("active")) {
          renderDashBaleTimeline();
        }
      }
      renderBaleCounter();
    }
    if (json.data.autoBale && typeof json.data.autoBale === "object") {
      for (const ln of ["1", "2", "3"]) {
        if (ln in json.data.autoBale) {
          localStorage.setItem(`scada_auto_bale_${ln}`, json.data.autoBale[ln] ? "true" : "false");
        }
      }
      renderScadaAutoBaleBtn();
    }
    if (Array.isArray(json.data.todayBaleRows) && json.data.todayBaleRows.length > 0) {
      let changed = false;
      for (const saved of json.data.todayBaleRows) {
        const hIdx = state.baleHistory.findIndex(
          (r) =>
            r.tanggal === saved.tanggal &&
            String(r.line || "1") === String(saved.line || "1") &&
            String(r.shift || "Shift 1") === String(saved.shift || "Shift 1")
        );
        if (hIdx !== -1) {
          if (Number(state.baleHistory[hIdx].total_bale) !== Number(saved.total_bale)) changed = true;
          state.baleHistory[hIdx] = saved;
        } else {
          state.baleHistory.unshift(saved);
          changed = true;
        }
      }
      if (changed) {
        renderBaleCounter();
        if (canViewDashboard()) renderAdminDashboard();
      }
    }
    if ($("scadaWebCompare")) {
      const yw = json.data.yesterdayWeb;
      if (yw) {
        const yd = new Date();
        yd.setDate(yd.getDate() - 1);
        const yDate = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, "0")}-${String(yd.getDate()).padStart(2, "0")}`;
        const yRows = (state.baleHistory || []).filter((r) => r.tanggal === yDate);
        const appSum = (ln) => yRows.filter((r) => String(r.line || "1") === ln).reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
        const a1 = appSum("1"), a2 = appSum("2"), a3 = appSum("3");
        const appTotal = a1 + a2 + a3;
        const diff = appTotal - (Number(yw.total) || 0);
        const diffStr = `${diff >= 0 ? "+" : ""}${diff} Ball`;
        $("scadaWebCompare").innerHTML =
          `🔍 Pembanding Kemarin (${escapeHtml(yDate)}): ` +
          `<strong>Web RDF: ${yw.total} Ball</strong> (L1: ${yw.line1} • L2: ${yw.line2} • L3: ${yw.line3}) &nbsp;|&nbsp; ` +
          `<strong>Aplikasi: ${appTotal} Ball</strong> (Selisih dini hari: <strong>${diffStr}</strong>)`;
      } else {
        $("scadaWebCompare").textContent = "";
      }
    }
    if ($("scadaLiveCapacity")) {
      const lc = json.data.liveCapacity;
      const fmtSec = (sec) => {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m > 0 ? `${m} mnt ${s} dtk` : `${s} dtk`;
      };
      if (lc && (lc.lastHourBales > 0 || lc.lastCycleSec)) {
        const _fallbackTpb = getActualTonPerBale();
        const totalTonsVal = lc.lastHourTons !== null && lc.lastHourTons !== undefined
          ? lc.lastHourTons
          : Number((lc.lastHourBales * _fallbackTpb).toFixed(1));
        const totalText = lc.lastHourBales > 0
          ? `<strong>Total: ${lc.lastHourBales} Bale/jam (${totalTonsVal} Ton/jam)</strong>`
          : `<strong>Total: 0 Bale/jam (0 Ton/jam)</strong>`;
        const lineHtml = ["1", "2", "3"]
          .map((ln) => {
            const st = lc.byLine?.[ln];
            if (!st || (st.lastHourBales <= 0 && !st.lastCycleSec)) {
              return `<span class="bale-line-pill">L${ln}: -</span>`;
            }
            const lnTonsVal = st.lastHourTons !== null && st.lastHourTons !== undefined
              ? st.lastHourTons
              : Number((st.lastHourBales * _fallbackTpb).toFixed(1));
            const rateStr = `${st.lastHourBales} Bale/jam (${lnTonsVal} T/j)`;
            const cycStr = st.lastCycleSec ? ` • Cycle: ${fmtSec(st.lastCycleSec)}` : "";
            return `<span class="bale-line-pill">L${ln}: <strong>${rateStr}</strong>${cycStr}</span>`;
          })
          .join("");
        $("scadaLiveCapacity").innerHTML =
          `<div>⚡ Kapasitas Aktual (1 Jam Terakhir) — ${totalText}</div>` +
          `<div class="bale-line-badges" style="margin-top:4px;">${lineHtml}</div>`;
      } else {
        $("scadaLiveCapacity").textContent = "⚡ Kapasitas Aktual: Menunggu bale baru masuk untuk menghitung rate...";
      }
    }
    if ($("scadaPerLineList") && json.data.lines) {
      const { line1, line2, line3 } = json.data.lines;
      $("scadaPerLineList").innerHTML = [
        `<span class="bale-line-pill">Line 1: <strong>${line1 ?? "-"}</strong></span>`,
        `<span class="bale-line-pill">Line 2: <strong>${line2 ?? "-"}</strong></span>`,
        `<span class="bale-line-pill">Line 3: <strong>${line3 ?? "-"}</strong></span>`,
      ].join("");

      const isScadaGlitch = Number(line1) > 0 && Number(line1) === Number(line2) && Number(line2) === Number(line3);
      // Fallback browser sync hanya berjalan bila server belum melakukan serverSynced
      if (!json.data.serverSynced && !isScadaGlitch && isSupabaseMode() && state.currentUser && state.currentUser.role !== "guest") {
        const now = new Date();
        const hh = now.getHours();
        const prodDate = new Date(now);
        if (hh < 8) prodDate.setDate(prodDate.getDate() - 1);
        const todayStr = `${prodDate.getFullYear()}-${String(prodDate.getMonth() + 1).padStart(2, "0")}-${String(prodDate.getDate()).padStart(2, "0")}`;
        const curShift = hh >= 8 && hh < 16 ? "Shift 1" : "Shift 2";
        const linePairs = [["1", line1], ["2", line2], ["3", line3]];
        for (const [ln, rawVal] of linePairs) {
          if (!isScadaAutoBaleEnabled(ln)) continue;
          const scadaVal = Number(rawVal);
          if (!Number.isFinite(scadaVal) || scadaVal <= 0) continue;
          const existing = (state.baleHistory || []).find(
            (r) => r.tanggal === todayStr && String(r.line || "1") === ln && String(r.shift || "Shift 1") === curShift
          );
          const curVal = existing ? Number(existing.total_bale) || 0 : 0;
          const prevShiftsTotal = (state.baleHistory || [])
            .filter((r) => r.tanggal === todayStr && String(r.line || "1") === ln && String(r.shift || "Shift 1") !== curShift)
            .reduce((sum, r) => sum + (Number(r.total_bale) || 0), 0);
          const shiftBaleVal = Math.max(0, scadaVal - prevShiftsTotal);
          if (curVal > 0 && shiftBaleVal - curVal > 50) {
            console.warn(`SCADA spike ditolak untuk Line ${ln}: ${curVal} -> ${shiftBaleVal} (naik > 50)`);
            continue;
          }
          if (shiftBaleVal > curVal) {
            try {
              const rows = await supabaseRest("bale_daily_counters?on_conflict=tanggal,line,shift", {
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
              const saved = rows && rows[0] ? rows[0] : {
                tanggal: todayStr,
                line: ln,
                shift: curShift,
                total_bale: shiftBaleVal,
                updated_at: new Date().toISOString(),
                updated_by: "SCADA Auto",
              };
              const hIdx = state.baleHistory.findIndex(
                (r) => r.tanggal === todayStr && String(r.line || "1") === ln && String(r.shift || "Shift 1") === curShift
              );
              if (hIdx !== -1) state.baleHistory[hIdx] = saved;
              else state.baleHistory.unshift(saved);
              renderBaleCounter();
              if (canViewDashboard()) renderAdminDashboard();
            } catch (syncErr) {
              console.warn("SCADA auto-sync bale error:", syncErr.message);
            }
          }
        }
      }
    }
    const upd = json.data.updatedAt
      ? new Date(json.data.updatedAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "medium" })
      : "-";
    timeEl.textContent = `Update terakhir: ${upd}`;
  } catch (err) {
    timeEl.textContent = `SCADA tidak terhubung (${err.message})`;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = "Refresh SCADA";
    }
  }
}

function isScadaAutoBaleEnabled(line = "1") {
  return localStorage.getItem(`scada_auto_bale_${line}`) !== "false";
}

function renderScadaAutoBaleBtn() {
  [["1", "scadaAutoBaleL1Btn"], ["2", "scadaAutoBaleL2Btn"], ["3", "scadaAutoBaleL3Btn"]].forEach(([ln, id]) => {
    const btn = $(id);
    if (!btn) return;
    const on = isScadaAutoBaleEnabled(ln);
    btn.textContent = `Auto L${ln}: ${on ? "ON" : "OFF"}`;
    btn.classList.toggle("btn-primary", on);
    btn.classList.toggle("btn-ghost", !on);
  });
}

[["1", "scadaAutoBaleL1Btn"], ["2", "scadaAutoBaleL2Btn"], ["3", "scadaAutoBaleL3Btn"]].forEach(([ln, id]) => {
  $(id)?.addEventListener("click", async () => {
    if (!isAdmin()) return;
    const next = !isScadaAutoBaleEnabled(ln);
    localStorage.setItem(`scada_auto_bale_${ln}`, next ? "true" : "false");
    renderScadaAutoBaleBtn();
    const base = getScadaApiBase();
    try {
      await fetch(`${base}/api/scada/auto-bale`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({ line: ln, enabled: next }),
      });
    } catch (err) {
      console.warn("Gagal sinkron toggle Auto Bale ke server:", err.message);
    }
    showToast(`Auto Bale Line ${ln}: ${next ? "ON" : "OFF (Manual)"}`);
  });
});

$("scadaRefreshBtn")?.addEventListener("click", () => loadScadaOutputBall(true));

// Auto-refresh SCADA Output Ball setiap 15 detik (near real-time, khusus Admin)
setInterval(() => {
  if (state.currentUser && isAdmin()) {
    loadScadaOutputBall(false);
  }
}, 15 * 1000);

// Auto-refresh Timbangan setiap 5 menit (khusus Admin)
setInterval(() => {
  if (state.currentUser && isAdmin()) {
    loadTimbanganData(false);
  }
}, 5 * 60 * 1000);

// Auto-refresh data Supabase (Log Problem, Bale, Sesi Produksi) setiap 60 detik
setInterval(async () => {
  if (!state.currentUser || document.hidden) return;
  try {
    const data = await api("/api/bootstrap");
    state.logs = data.logs || state.logs;
    state.equipments = data.equipments || state.equipments;
    await Promise.all([loadBaleCounter(), loadProdSessions(), loadTimbanganHistory(), loadBaleTimelineEvents(false), loadGuestPermissions()]);
    applyRoleUI();
    renderKPIs();
    renderCategoryBars();
    renderLogsTable();
    if (canViewDashboard()) renderAdminDashboard();
  } catch (err) {
    console.warn("Auto-sync Supabase error:", err.message);
  }
}, 60 * 1000);

async function loadAppData() {
  try {
    const data = await api("/api/bootstrap");
    state.equipments = data.equipments || [];
    state.logs = data.logs || [];
    state.users = data.users || [];
    state.categories = data.categories || state.categories;
    state.statuses = data.statuses || state.statuses;
    state.shifts = data.shifts || state.shifts;
  } catch (err) {
    console.error("Bootstrap error:", err);
    showToast("Gagal memuat data dari server: " + err.message);
    const main = document.querySelector("main.container");
    if (main && !$("bootstrapErrorBanner")) {
      const banner = document.createElement("div");
      banner.id = "bootstrapErrorBanner";
      banner.style.cssText = "background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:12px 16px;border-radius:8px;margin-bottom:16px;font-weight:600;";
      banner.textContent = "Koneksi database gagal: " + err.message;
      main.prepend(banner);
    }
  } finally {
    populateSelectOptions();
    resetLogFormDefaults();
    if (canViewDashboard()) applyDashPreset("today");
    await Promise.all([loadBaleCounter(), loadProdSessions(), loadTimbanganHistory(), loadBaleTimelineEvents(false), loadGuestPermissions()]);
    applyRoleUI();
    if (isAdmin() || hasPermit("manage_timbangan")) loadTimbanganData(false);
    renderScadaAutoBaleBtn();
    loadScadaOutputBall(false);
    window.ensureLabSheetsLoaded?.(false);
    renderAll();
    window.initOrRefreshDashReportTab?.();
    window.initOrRefreshReportTab?.();
    maybeShowTutorial();
  }
}

async function init() {
  const cfg = window.APP_CONFIG || {};
  state.categories = cfg.CATEGORIES || ["elektrikal", "mekanikal", "material", "instrument"];
  state.statuses = cfg.STATUSES || ["critical", "moderate"];
  state.shifts = cfg.SHIFTS || ["Shift 1", "Shift 2", "Shift 3"];

  // Check session first
  initAuth();

  // Only load data if user is logged in
  if (!state.currentUser) return;

  await loadAppData();
}

// ============================================================
// IMPACT TOGGLE (LOKAL vs STOP PRODUKSI) + PFD TOPOLOGY ENGINE
// ============================================================
const impactManualOverride = { f: false, e: false };

function parseFormWindowMs(prefix) {
  const sDate = $(`${prefix}TanggalMasuk`)?.value || getLocalDateStr();
  const sTimeRaw = $(`${prefix}JamMasuk`)?.value || getLocalTimeStr();
  const eDate = $(`${prefix}TanggalSelesai`)?.value || "";
  const eTimeRaw = $(`${prefix}JamSelesai`)?.value || "";

  const toIsoTime = (t) => (t && t.length === 5 ? `${t}:00` : t || "00:00:00");
  const startMs = new Date(`${sDate}T${toIsoTime(sTimeRaw)}`).getTime();
  const hasEnd = Boolean(eDate && eTimeRaw);
  const endMs = hasEnd ? new Date(`${eDate}T${toIsoTime(eTimeRaw)}`).getTime() : Number.POSITIVE_INFINITY;
  return {
    startMs: Number.isNaN(startMs) ? Date.now() : startMs,
    endMs: Number.isNaN(endMs) ? Number.POSITIVE_INFINITY : Math.max(startMs, endMs),
    isOpen: !hasEnd,
  };
}

function findParallelPartnerConflicts(node, prefix) {
  if (!node || node.mode !== "parallel") return [];
  const excludeId = prefix === "e" ? Number($("editLogId")?.value || 0) : 0;
  const { startMs, endMs } = parseFormWindowMs(prefix);

  return (state.logs || []).filter((l) => {
    if (String(l.line) !== String(node.line)) return false;
    if (excludeId && Number(l.id) === excludeId) return false;
    const kat = String(l.kategori || "").toLowerCase();
    if (kat === "preparation" || kat === "start feeding") return false;

    const otherNode = resolvePfdNode(l.line, l.kode);
    if (!otherNode || otherNode.mode !== "parallel") return false;
    if (otherNode.group !== node.group || otherNode.branch === node.branch) return false;

    const lTimeIn = l.jam_problem_masuk && l.jam_problem_masuk.length === 5 ? `${l.jam_problem_masuk}:00` : l.jam_problem_masuk || "00:00:00";
    const lStart = new Date(`${l.tanggal_problem_masuk}T${lTimeIn}`).getTime();
    if (Number.isNaN(lStart)) return false;

    const lResolved = Boolean(l.tanggal_problem_selesai && l.jam_problem_selesai);
    let lEnd = Number.POSITIVE_INFINITY;
    if (lResolved) {
      const lTimeOut = l.jam_problem_selesai.length === 5 ? `${l.jam_problem_selesai}:00` : l.jam_problem_selesai;
      const parsedEnd = new Date(`${l.tanggal_problem_selesai}T${lTimeOut}`).getTime();
      if (!Number.isNaN(parsedEnd)) lEnd = parsedEnd;
    }

    return startMs <= lEnd && lStart <= endMs;
  });
}

function evaluatePfdImpact(prefix, applyAutoSelection = true) {
  const bannerEl = $(`${prefix}PfdFlowBanner`);
  const lineVal = String($(`${prefix}Line`)?.value || "");
  const codeVal = $(`${prefix}Kode`)?.value || "";
  const katVal = String($(`${prefix}Kategori`)?.value || "").toLowerCase();
  const cb = $(`${prefix}MenghambatProduksi`);

  if (!bannerEl) return;
  bannerEl.className = "pfd-flow-banner hidden";
  bannerEl.innerHTML = "";

  if (!PFD_CONFIG_BY_LINE[lineVal] || !codeVal) {
    syncImpactToggle(prefix);
    return;
  }

  const node = resolvePfdNode(lineVal, codeVal);
  if (!node) {
    syncImpactToggle(prefix);
    return;
  }

  const flowInfo = `<div><strong>📍 PFD Line ${escapeHtml(lineVal)} — ${escapeHtml(node.stageLabel)}</strong> • Alur: <span class="mono">${escapeHtml(node.from)} → <strong>${escapeHtml(node.canonical)}</strong> → ${escapeHtml(node.to)}</span></div>`;
  const isNonStopCat = katVal === "preparation" || katVal === "start feeding";

  let recommendedProd = false;
  let reasonHtml = "";
  let variantClass = "pfd-side";

  if (isNonStopCat) {
    recommendedProd = false;
    variantClass = "pfd-side";
    reasonHtml = `<div>Kategori <strong>${escapeHtml($(`${prefix}Kategori`)?.value || "")}</strong> tidak dihitung sebagai downtime produksi → diset <strong>🟡 Masalah Lokal</strong>.</div>`;
  } else if (node.mode === "series") {
    recommendedProd = true;
    variantClass = "pfd-series";
    reasonHtml = `<div>🔴 <strong>Jalur Seri Utama (Bottleneck):</strong> Tidak memiliki jalur cadangan. Jika unit ini berhenti, produksi Line ${escapeHtml(lineVal)} keseluruhan ikut terhenti → otomatis diset <strong>Hambat / Stop Produksi</strong>. <em>(Ubah ke Masalah Lokal hanya jika unit tetap berjalan normal).</em></div>`;
  } else if (node.mode === "parallel") {
    const conflicts = findParallelPartnerConflicts(node, prefix);
    if (conflicts.length > 0) {
      recommendedProd = true;
      variantClass = "pfd-parallel-both";
      const partnerList = conflicts
        .slice(0, 2)
        .map((c) => `${escapeHtml(c.kode)} (${!c.tanggal_problem_selesai ? "masih OPEN" : `${escapeHtml(c.jam_problem_masuk)}–${escapeHtml(c.jam_problem_selesai)}`})`)
        .join(", ");
      reasonHtml = `<div>⚠️ <strong>Kedua Cabang Paralel Bermasalah!</strong> Unit ini berada di <strong>${escapeHtml(node.branchLabel)}</strong>, dan jalur pasangannya juga tercatat terkendala di waktu yang sama: <strong>${partnerList}</strong> → aliran proses terputus total, otomatis diset <strong>🔴 Hambat / Stop Produksi</strong>.</div>`;
    } else {
      recommendedProd = false;
      variantClass = "pfd-parallel-ok";
      reasonHtml = `<div>🔀 <strong>Jalur Paralel Redundan (${escapeHtml(node.branchLabel)}):</strong> Jalur pasangan terpantau normal pada waktu ini, sehingga produksi Line ${escapeHtml(lineVal)} masih dapat berjalan lewat cabang sebelah → otomatis diset <strong>🟡 Masalah Lokal</strong>. <em>(Klik Stop Produksi bila kedua jalur ikut dimatikan).</em></div>`;
    }
  } else {
    recommendedProd = false;
    variantClass = "pfd-side";
    reasonHtml = `<div>↪️ <strong>Jalur Samping / Bypass / Utility:</strong> Tidak memutus jalur utama RDF menuju Baler → otomatis diset <strong>🟡 Masalah Lokal</strong>.</div>`;
  }

  bannerEl.className = `pfd-flow-banner ${variantClass}`;
  bannerEl.innerHTML = flowInfo + reasonHtml;

  if (applyAutoSelection && !impactManualOverride[prefix] && cb) {
    cb.checked = recommendedProd;
  }
  syncImpactToggle(prefix);
}

function syncImpactToggle(prefix) {
  const cb = $(`${prefix}MenghambatProduksi`);
  const wrap = $(`${prefix}ImpactToggle`);
  const lineEl = $(`${prefix}Line`);
  const hintEl = $(`${prefix}ImpactHint`);
  if (!cb || !wrap) return;

  const lineStr = String(lineEl?.value || "");
  const isResidu = lineStr.toLowerCase() === "residu";
  if (isResidu) cb.checked = true;

  const prodBtn = wrap.querySelector('[data-impact="prod"]');
  const localBtn = wrap.querySelector('[data-impact="local"]');
  if (prodBtn) {
    prodBtn.disabled = false;
    prodBtn.classList.toggle("active", isResidu || cb.checked);
  }
  if (localBtn) {
    localBtn.disabled = isResidu;
    localBtn.classList.toggle("active", !isResidu && !cb.checked);
  }
  if (hintEl) {
    hintEl.textContent = isResidu
      ? "Line Residu otomatis tercatat sebagai Hambat Produksi (mengganggu proses pembuangan residu dari equipment)."
      : PFD_CONFIG_BY_LINE[lineStr]
        ? `Otomatis disesuaikan dari topologi PFD Line ${lineStr} (tetap bisa diubah manual sesuai kondisi aktual di lapangan).`
        : "Pilih Stop Produksi hanya jika feeding/output bale terhenti.";
  }
}

["f", "e"].forEach((prefix) => {
  const wrap = $(`${prefix}ImpactToggle`);
  const cb = $(`${prefix}MenghambatProduksi`);
  if (!wrap || !cb) return;
  wrap.querySelectorAll(".impact-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      impactManualOverride[prefix] = true;
      cb.checked = btn.dataset.impact === "prod";
      syncImpactToggle(prefix);
    });
  });
  $(`${prefix}Line`)?.addEventListener("change", () => syncImpactToggle(prefix));
  ["TanggalMasuk", "JamMasuk", "TanggalSelesai", "JamSelesai"].forEach((suffix) => {
    $(`${prefix}${suffix}`)?.addEventListener("change", () => evaluatePfdImpact(prefix, !impactManualOverride[prefix]));
  });
});

$("fKategori")?.addEventListener("change", () => {
  evaluatePfdImpact("f", !impactManualOverride.f);
  const kat = String($("fKategori")?.value || "").toLowerCase();
  if (kat === "start feeding" || kat === "preparation") {
    if ($("fMenghambatProduksi")) $("fMenghambatProduksi").checked = false;
    syncImpactToggle("f");
  }
});

$("eKategori")?.addEventListener("change", () => {
  evaluatePfdImpact("e", !impactManualOverride.e);
});

$("fDeskripsi")?.addEventListener("input", () => {
  const txt = String($("fDeskripsi")?.value || "").toLowerCase();
  if ((txt.includes("stop feeding") || txt.includes("stop produksi")) && String($("fLine")?.value || "").toLowerCase() !== "residu") {
    if ($("fMenghambatProduksi")) $("fMenghambatProduksi").checked = true;
    syncImpactToggle("f");
  }
});

function getMediaViewerUrl(rawUrl, type = "image") {
  if (!rawUrl) return "";
  return `${window.location.origin}${window.location.pathname}?view=${encodeURIComponent(rawUrl)}&type=${encodeURIComponent(type)}`;
}

function renderStandaloneMediaViewer() {
  const params = new URLSearchParams(window.location.search);
  const viewUrl = params.get("view");
  if (!viewUrl) return false;
  const type = params.get("type") || "image";
  const isVid = type === "video" || /\.(mp4|webm|mov|ogg)(\?|$)/i.test(viewUrl);
  document.body.innerHTML = `
    <div style="min-height:100vh;background:#0f172a;color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;gap:16px;font-family:system-ui,sans-serif;">
      ${isVid
        ? `<video src="${escapeHtml(viewUrl)}" controls autoplay playsinline style="max-width:100%;max-height:80vh;border-radius:10px;background:#000;"></video>`
        : `<img src="${escapeHtml(viewUrl)}" alt="Lampiran" style="max-width:100%;max-height:80vh;border-radius:10px;object-fit:contain;" />`
      }
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;text-decoration:none;font-size:14px;">Buka File Asli ↗</a>
      </div>
    </div>
  `;
  return true;
}

// ============================================================
// TIMELINE UPDATE BALE RDF (Swimlane Gantt + Downtime Overlay)
// ============================================================
let ganttInspectMap = new Map();

function parseLogIntervalMs(log) {
  if (!log || !log.tanggal_problem_masuk || !log.jam_problem_masuk) return null;
  const sTime = log.jam_problem_masuk.length === 5 ? `${log.jam_problem_masuk}:00` : log.jam_problem_masuk;
  const startMs = new Date(`${log.tanggal_problem_masuk}T${sTime}`).getTime();
  if (!Number.isFinite(startMs)) return null;
  const isOpen = !(log.tanggal_problem_selesai && log.jam_problem_selesai);
  let endMs = Date.now();
  if (!isOpen) {
    const eTime = log.jam_problem_selesai.length === 5 ? `${log.jam_problem_selesai}:00` : log.jam_problem_selesai;
    const parsed = new Date(`${log.tanggal_problem_selesai}T${eTime}`).getTime();
    if (Number.isFinite(parsed)) endMs = parsed;
  }
  return { startMs, endMs: Math.max(startMs + 60000, endMs), isOpen };
}

function parseProdSessionIntervalMs(s) {
  if (!s || !s.tanggal || !s.waktu_mulai) return null;
  const sTime = s.waktu_mulai.length === 5 ? `${s.waktu_mulai}:00` : s.waktu_mulai;
  const startMs = new Date(`${s.tanggal}T${sTime}`).getTime();
  if (!Number.isFinite(startMs)) return null;
  const isLive = !s.waktu_selesai;
  let endMs = Date.now();
  if (!isLive) {
    const eDate = inferProdEndDate(s);
    const eTime = s.waktu_selesai.length === 5 ? `${s.waktu_selesai}:00` : s.waktu_selesai;
    const parsed = new Date(`${eDate}T${eTime}`).getTime();
    if (Number.isFinite(parsed)) endMs = parsed;
  }
  return { startMs, endMs: Math.max(startMs + 60000, endMs), isLive };
}

function computeGanttWindow({ filteredEvents, downtimeItems, sessionItems, dFrom, dTo, unitMin, scope }) {
  const stepMs = unitMin * 60 * 1000;
  const todayStr = getLocalDateStr();
  const includesToday = (!dFrom || dFrom <= todayStr) && (!dTo || dTo >= todayStr);

  const allTs = [];
  for (const ev of filteredEvents) allTs.push(ev.ts);
  for (const dt of downtimeItems) { allTs.push(dt.startMs, dt.endMs); }
  for (const ss of sessionItems) { allTs.push(ss.startMs, ss.endMs); }

  const minAct = allTs.length > 0 ? Math.min(...allTs) : null;
  const maxAct = allTs.length > 0 ? Math.max(...allTs) : null;

  let windowStartMs;
  let windowEndMs;

  if (scope === "3h") {
    const anchorEnd = includesToday
      ? floorToBucketMs(Date.now(), unitMin) + stepMs
      : maxAct !== null
        ? floorToBucketMs(maxAct, unitMin) + stepMs
        : floorToBucketMs(new Date(`${dTo || todayStr}T23:59:00`).getTime(), unitMin) + stepMs;
    windowEndMs = anchorEnd;
    windowStartMs = windowEndMs - 3 * 3600 * 1000;
  } else if (scope === "24h") {
    const endDate = dTo || (maxAct ? getLocalDateStr(new Date(maxAct)) : todayStr);
    const startDate = dFrom || endDate;
    windowStartMs = new Date(`${startDate}T07:00:00`).getTime();
    windowEndMs = new Date(`${endDate}T07:00:00`).getTime() + 24 * 3600 * 1000;
    const maxSpanMs = unitMin === 1 ? 24 * 3600 * 1000 : unitMin === 30 ? 7 * 24 * 3600 * 1000 : 14 * 24 * 3600 * 1000;
    if (windowEndMs - windowStartMs > maxSpanMs) {
      windowStartMs = windowEndMs - maxSpanMs;
    }
  } else {
    // trim: potong otomatis dari aktivitas pertama s/d terakhir
    if (minAct !== null && maxAct !== null) {
      windowStartMs = floorToBucketMs(minAct, unitMin);
      windowEndMs = floorToBucketMs(maxAct, unitMin) + stepMs;
      const minSpanMs = unitMin === 1 ? 30 * 60 * 1000 : unitMin === 30 ? 4 * 3600 * 1000 : 6 * 3600 * 1000;
      if (windowEndMs - windowStartMs < minSpanMs) {
        windowEndMs = windowStartMs + minSpanMs;
      }
      const maxSpanMs = unitMin === 1 ? 24 * 3600 * 1000 : unitMin === 30 ? 7 * 24 * 3600 * 1000 : 14 * 24 * 3600 * 1000;
      if (windowEndMs - windowStartMs > maxSpanMs) {
        windowStartMs = windowEndMs - maxSpanMs;
      }
    } else {
      const refDate = dTo || todayStr;
      windowStartMs = new Date(`${refDate}T08:00:00`).getTime();
      windowEndMs = new Date(`${refDate}T20:00:00`).getTime();
    }
  }

  if (!Number.isFinite(windowStartMs) || !Number.isFinite(windowEndMs) || windowEndMs <= windowStartMs) {
    const refDate = dTo || todayStr;
    windowStartMs = new Date(`${refDate}T08:00:00`).getTime();
    windowEndMs = windowStartMs + Math.max(stepMs, 12 * 3600 * 1000);
  }
  return { windowStartMs, windowEndMs };
}

function renderGanttInspector(key, isPinned = false) {
  const el = $("baleGanttInspector");
  if (!el) return;
  if (!key || !ganttInspectMap.has(key)) {
    el.innerHTML = `<span class="muted">💡 Arahkan kursor atau klik blok/pin pada grafik Gantt di atas untuk melihat rincian jam keluar tiap bale atau detail kendala mesin.</span>`;
    return;
  }
  const item = ganttInspectMap.get(key);
  const unpinBtn = isPinned
    ? `<button type="button" id="unpinGanttInspectorBtn" class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:11px;">✕ Lepas Pin</button>`
    : `<span class="muted" style="font-size:11px;">Klik blok untuk pin</span>`;

  if (item.type === "downtime") {
    const l = item.log;
    const statusBadge = item.isOpen
      ? `<span class="badge badge-open">Open (Berjalan)</span>`
      : `<span class="badge badge-resolved">Resolved</span>`;
    const impactBadge = l.menghambat_produksi === true
      ? `<span class="badge badge-critical">Hambat Produksi</span>`
      : `<span class="badge badge-moderate">Lokal Alat</span>`;
    const timeRange = `${l.jam_problem_masuk || "-"} – ${item.isOpen ? "Sekarang" : (l.jam_problem_selesai || "-")}`;
    el.innerHTML = `
      <div style="flex:1;min-width:240px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong>🔴 Downtime Line ${escapeHtml(l.line)} — ${escapeHtml(l.kode)} (${escapeHtml(l.nama_equipment)})</strong>
          ${impactBadge} ${statusBadge}
        </div>
        <div style="margin-top:4px;">${escapeHtml(l.deskripsi_kendala || "-")}</div>
        <div class="muted" style="font-size:11.5px;margin-top:3px;">Waktu: <span class="mono">${escapeHtml(l.tanggal_problem_masuk)} ${escapeHtml(timeRange)}</span> • Durasi: <strong>${formatDuration(item.minutes)}</strong></div>
      </div>
      <div>${unpinBtn}</div>
    `;
    return;
  }

  // Bale block or pin
  const sortedEvs = item.events.toSorted((a, b) => a.ts - b.ts);
  const chipsHtml = sortedEvs
    .map((ev) => {
      const tStr = new Date(ev.ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      return `<span class="inspector-chip"><strong>+${ev.delta}</strong> @ ${escapeHtml(tStr)}</span>`;
    })
    .join("");
  const tons = (item.total * getActualTonPerBale()).toFixed(1);
  el.innerHTML = `
    <div style="flex:1;min-width:240px;">
      <div>
        <strong>📦 Line ${escapeHtml(item.line)}</strong> • Slot <span class="mono">${escapeHtml(item.slotLabel)}</span>
        — <strong>+${item.total} Bale</strong> <span class="muted">(${tons} Ton • ${sortedEvs.length} kali keluar)</span>
      </div>
      <div class="inspector-time-chips">${chipsHtml}</div>
    </div>
    <div>${unpinBtn}</div>
  `;
}

function renderDashBaleTimeline(shouldAutoScroll = false) {
  const card = $("dashBaleTimelineCard");
  if (!card) return;
  const metaEl = $("baleTimelineMeta");
  const noticeEl = $("baleTimelineNotice");
  const sumEl = $("baleTimelineSummary");
  const boardEl = $("baleGanttBoard");
  const tbody = $("dashBaleTimelineBody");
  const tblSummary = $("baleTimelineTableSummary");

  const unitMin = Number(state.baleTimelineUnit) || 60;
  const scope = state.baleTimelineScope || "trim";
  const stepMs = unitMin * 60 * 1000;
  const unitLabel = unitMin === 1 ? "Menit" : unitMin === 30 ? "30 Menit" : "Jam";

  const dFrom = $("dashDateFrom")?.value || "";
  const dTo = $("dashDateTo")?.value || "";
  const lineFilter = $("dashFilterLine")?.value || "all";
  const shiftFilter = $("dashFilterShift")?.value || "all";

  const filteredEvents = (state.baleTimelineEvents || []).filter((ev) => {
    if (dFrom && ev.tanggal < dFrom) return false;
    if (dTo && ev.tanggal > dTo) return false;
    if (lineFilter !== "all" && String(ev.line) !== String(lineFilter)) return false;
    if (shiftFilter !== "all" && String(ev.shift) !== String(shiftFilter)) return false;
    return true;
  });

  const histTotalBale = getFilteredBaleHistory().reduce((s, r) => s + (Number(r.total_bale) || 0), 0);
  if (noticeEl) {
    if (filteredEvents.length === 0 && histTotalBale > 0) {
      noticeEl.classList.remove("hidden");
      noticeEl.innerHTML =
        `ℹ️ Terdapat total <strong>${histTotalBale} Bale</strong> pada rekap harian untuk filter ini, tetapi belum ada timestamp event per penambahan bale. ` +
        `Timeline otomatis terisi setiap kali SCADA mendeteksi penambahan bale baru (atau saat Anda menjalankan <code>sql/11_bale_timeline_events_schema.sql</code> untuk penyimpanan cloud jangka panjang).`;
    } else {
      noticeEl.classList.add("hidden");
      noticeEl.innerHTML = "";
    }
  }

  const showDt = state.baleGanttShowDowntime !== false;
  const downtimeItems = [];
  if (showDt) {
    for (const l of getDashFilteredLogs()) {
      const iv = parseLogIntervalMs(l);
      if (!iv) continue;
      const { minutes } = getEffectiveDurationMinutes(l);
      downtimeItems.push({ ...iv, line: String(l.line || "1"), log: l, minutes });
    }
  }
  const sessionItems = [];
  if (showDt) {
    for (const s of getFilteredProdSessions()) {
      const iv = parseProdSessionIntervalMs(s);
      if (!iv) continue;
      sessionItems.push({ ...iv, line: String(s.line || "1"), session: s });
    }
  }

  const { windowStartMs, windowEndMs } = computeGanttWindow({
    filteredEvents,
    downtimeItems,
    sessionItems,
    dFrom,
    dTo,
    unitMin,
    scope,
  });
  const spanMs = Math.max(stepMs, windowEndMs - windowStartMs);
  const slotCount = Math.max(1, Math.round(spanMs / stepMs));
  const multiDay = getLocalDateStr(new Date(windowStartMs)) !== getLocalDateStr(new Date(windowEndMs - 1000));

  const minSlotPx = unitMin === 1
    ? (slotCount <= 90 ? 16 : slotCount <= 240 ? 11 : 7)
    : unitMin === 30 ? 38 : 50;
  const trackPx = slotCount * minSlotPx;

  const visibleLines = lineFilter !== "all" && ["1", "2", "3"].includes(lineFilter)
    ? [lineFilter]
    : ["1", "2", "3"];
  const lineRgb = { "1": "37, 99, 235", "2": "217, 119, 6", "3": "5, 150, 105" };
  const lineHex = { "1": "#2563eb", "2": "#d97706", "3": "#059669" };

  ganttInspectMap = new Map();

  // Build axis ticks (target ~8-14 readable labels)
  const tickStepHours = spanMs <= 4 * 3600 * 1000 ? 0.5
    : spanMs <= 14 * 3600 * 1000 ? 1
    : spanMs <= 36 * 3600 * 1000 ? 2
    : spanMs <= 96 * 3600 * 1000 ? 6
    : 24;
  const tickStepMs = tickStepHours * 3600 * 1000;
  const firstTickMs = Math.ceil(windowStartMs / tickStepMs) * tickStepMs;
  let axisHtml = "";
  let gridLinesHtml = "";
  for (let t = firstTickMs; t < windowEndMs; t += tickStepMs) {
    const pct = ((t - windowStartMs) / spanMs) * 100;
    const label = multiDay ? formatShortDateHm(t) : formatHm(t);
    axisHtml += `<div class="gantt-axis-tick" style="left:${pct.toFixed(4)}%;">${escapeHtml(label)}</div>`;
    gridLinesHtml += `<div class="gantt-grid-line" style="left:${pct.toFixed(4)}%;"></div>`;
  }

  // Group events per line & bucket
  const eventsByLine = { "1": [], "2": [], "3": [] };
  for (const ev of filteredEvents) {
    if (ev.ts >= windowStartMs && ev.ts < windowEndMs && eventsByLine[ev.line]) {
      eventsByLine[ev.line].push(ev);
    }
  }

  const totalBySlot = new Map();
  let rowsHtml = "";

  for (const ln of visibleLines) {
    const lnEvs = eventsByLine[ln] || [];
    const lnTotal = lnEvs.reduce((s, e) => s + e.delta, 0);
    const lnTons = (lnTotal * getActualTonPerBale()).toFixed(1);

    // Production session bands
    let bandsHtml = "";
    for (const ss of sessionItems) {
      if (ss.line !== ln) continue;
      const sMs = Math.max(windowStartMs, ss.startMs);
      const eMs = Math.min(windowEndMs, ss.endMs);
      if (eMs <= sMs) continue;
      const leftPct = ((sMs - windowStartMs) / spanMs) * 100;
      const widthPct = ((eMs - sMs) / spanMs) * 100;
      bandsHtml += `<div class="gantt-prod-band ${ss.isLive ? "" : "has-stop"}" style="left:${leftPct.toFixed(4)}%;width:${widthPct.toFixed(4)}%;"></div>`;
    }

    // Downtime blocks
    let dtHtml = "";
    for (const dt of downtimeItems) {
      if (dt.line !== ln) continue;
      const sMs = Math.max(windowStartMs, dt.startMs);
      const eMs = Math.min(windowEndMs, dt.endMs);
      if (eMs <= sMs) continue;
      const leftPct = ((sMs - windowStartMs) / spanMs) * 100;
      const widthPct = Math.max(0.35, ((eMs - sMs) / spanMs) * 100);
      const isProd = dt.log.menghambat_produksi === true;
      const key = `dt-${dt.log.id}`;
      ganttInspectMap.set(key, { type: "downtime", line: ln, log: dt.log, minutes: dt.minutes, isOpen: dt.isOpen });
      const pinnedCls = state.baleGanttPinnedKey === key ? " is-pinned" : "";
      const label = isProd ? escapeHtml(dt.log.kode || "DT") : "";
      dtHtml += `<button type="button" class="gantt-dt-block ${isProd ? "dt-prod" : "dt-local"}${pinnedCls}" data-gantt-key="${key}" style="left:${leftPct.toFixed(4)}%;width:${widthPct.toFixed(4)}%;" title="${escapeHtml(dt.log.kode)}: ${escapeHtml(dt.log.deskripsi_kendala)}">${label}</button>`;
    }

    // Bale pins (1m) or heatmap blocks (30m / 60m)
    const slotMap = new Map();
    for (const ev of lnEvs) {
      const bTs = floorToBucketMs(ev.ts, unitMin);
      let b = slotMap.get(bTs);
      if (!b) {
        b = { ts: bTs, total: 0, events: [] };
        slotMap.set(bTs, b);
      }
      b.total += ev.delta;
      b.events.push(ev);

      let tot = totalBySlot.get(bTs);
      if (!tot) {
        tot = { ts: bTs, l1: 0, l2: 0, l3: 0, total: 0, events: [] };
        totalBySlot.set(bTs, tot);
      }
      if (ln === "1") tot.l1 += ev.delta;
      else if (ln === "2") tot.l2 += ev.delta;
      else if (ln === "3") tot.l3 += ev.delta;
      tot.total += ev.delta;
      tot.events.push(ev);
    }

    const sortedSlots = Array.from(slotMap.values()).toSorted((a, b) => a.ts - b.ts);
    const maxSlotTotal = Math.max(1, ...sortedSlots.map((s) => s.total));
    let baleHtml = "";

    if (unitMin === 1) {
      let lastLabelPx = -999;
      for (const s of sortedSlots) {
        const pct = ((s.ts + 30000 - windowStartMs) / spanMs) * 100;
        const pxX = (pct / 100) * trackPx;
        const showTime = pxX - lastLabelPx >= 34;
        if (showTime) lastLabelPx = pxX;
        const key = `bale-L${ln}-${s.ts}`;
        const slotLabel = multiDay ? `${getLocalDateStr(new Date(s.ts))} ${formatHm(s.ts)}` : formatHm(s.ts);
        ganttInspectMap.set(key, { type: "bale", line: ln, slotLabel, total: s.total, events: s.events });
        const pinnedCls = state.baleGanttPinnedKey === key ? " is-pinned" : "";
        baleHtml += `
          <button type="button" class="gantt-bale-pin${pinnedCls}" data-gantt-key="${key}" style="--line-rgb:${lineRgb[ln]};left:${pct.toFixed(4)}%;" aria-label="Line ${ln} pukul ${slotLabel}: +${s.total} bale">
            <span class="gantt-pin-badge">+${s.total}</span>
            <span class="gantt-pin-stem"></span>
            ${showTime ? `<span class="gantt-pin-time">${escapeHtml(formatHm(s.ts))}</span>` : `<span class="gantt-pin-time" style="visibility:hidden;">00:00</span>`}
          </button>
        `;
      }
    } else {
      for (const s of sortedSlots) {
        const leftPct = ((s.ts - windowStartMs) / spanMs) * 100;
        const widthPct = (stepMs / spanMs) * 100;
        const blockPx = (widthPct / 100) * trackPx;
        const alpha = (0.48 + 0.5 * (s.total / maxSlotTotal)).toFixed(2);
        const sortedEvs = s.events.toSorted((a, b) => a.ts - b.ts);
        const subTime = sortedEvs.length === 1
          ? formatHm(sortedEvs[0].ts)
          : `${formatHm(sortedEvs[0].ts)}–${formatHm(sortedEvs[sortedEvs.length - 1].ts)}`;
        const key = `bale-L${ln}-${s.ts}`;
        const slotLabel = `${formatHm(s.ts)} – ${formatHm(s.ts + stepMs)}`;
        ganttInspectMap.set(key, { type: "bale", line: ln, slotLabel, total: s.total, events: sortedEvs });
        const pinnedCls = state.baleGanttPinnedKey === key ? " is-pinned" : "";
        baleHtml += `
          <button type="button" class="gantt-bale-block${pinnedCls}" data-gantt-key="${key}" style="--line-rgb:${lineRgb[ln]};--heat-alpha:${alpha};left:calc(${leftPct.toFixed(4)}% + 1px);width:calc(${widthPct.toFixed(4)}% - 2px);" aria-label="Line ${ln} ${slotLabel}: +${s.total} bale">
            <span class="gantt-block-count">+${s.total}</span>
            ${blockPx >= 46 ? `<span class="gantt-block-sub">${escapeHtml(subTime)}</span>` : ""}
          </button>
        `;
      }
    }

    rowsHtml += `
      <div class="bale-gantt-row">
        <div class="bale-gantt-label">
          <div class="bale-gantt-label-title"><span class="bale-gantt-label-dot" style="background:${lineHex[ln]};"></span>Line ${ln}</div>
          <div class="bale-gantt-label-sub">${lnTotal} Bale • ${lnTons} T</div>
        </div>
        <div class="bale-gantt-track" style="width:${trackPx}px;min-width:calc(100% - 138px);">
          ${gridLinesHtml}${bandsHtml}${dtHtml}${baleHtml}
        </div>
      </div>
    `;
  }

  // Total summary row when viewing all lines
  let totalRowHtml = "";
  if (visibleLines.length > 1) {
    let totalChipsHtml = "";
    if (unitMin > 1) {
      for (const s of totalBySlot.values()) {
        const leftPct = ((s.ts - windowStartMs) / spanMs) * 100;
        const widthPct = (stepMs / spanMs) * 100;
        totalChipsHtml += `<div class="gantt-total-chip" style="left:calc(${leftPct.toFixed(4)}% + 1px);width:calc(${widthPct.toFixed(4)}% - 2px);">+${s.total}</div>`;
      }
    }
    const grandTotal = filteredEvents.filter((e) => e.ts >= windowStartMs && e.ts < windowEndMs).reduce((a, b) => a + b.delta, 0);
    totalRowHtml = `
      <div class="bale-gantt-total-row">
        <div class="bale-gantt-label">
          <div class="bale-gantt-label-title">Total</div>
          <div class="bale-gantt-label-sub">${grandTotal} Bale • ${(grandTotal * getActualTonPerBale()).toFixed(1)} T</div>
        </div>
        <div class="bale-gantt-track" style="width:${trackPx}px;min-width:calc(100% - 138px);">
          ${gridLinesHtml}${totalChipsHtml}
        </div>
      </div>
    `;
  }

  if (boardEl) {
    boardEl.innerHTML = `
      <div class="bale-gantt-header-row">
        <div class="bale-gantt-label">
          <div class="bale-gantt-label-title" style="font-size:12px;">Line / Jam</div>
        </div>
        <div class="bale-gantt-axis" style="width:${trackPx}px;min-width:calc(100% - 138px);">${axisHtml}</div>
      </div>
      ${rowsHtml}
      ${totalRowHtml}
    `;
  }

  // Keep pinned inspector in sync
  if (state.baleGanttPinnedKey && ganttInspectMap.has(state.baleGanttPinnedKey)) {
    renderGanttInspector(state.baleGanttPinnedKey, true);
  } else {
    state.baleGanttPinnedKey = null;
    renderGanttInspector(null, false);
  }

  // Summary strip
  const windowLabel = `${multiDay ? formatShortDateHm(windowStartMs) : formatHm(windowStartMs)} – ${multiDay ? formatShortDateHm(windowEndMs) : formatHm(windowEndMs)}`;
  if (metaEl) {
    metaEl.textContent = `Satuan: Per ${unitLabel} • Rentang: ${windowLabel} • ${filteredEvents.length} event tercatat`;
  }

  if (sumEl) {
    const totalBale = filteredEvents.reduce((s, e) => s + e.delta, 0);
    const _tlBaleInfo = getActualBaleWeightInfo();
    const totalTons = (totalBale * _tlBaleInfo.tonPerBale).toFixed(1);
    const firstEvTs = filteredEvents.length > 0 ? filteredEvents[0].ts : null;
    const lastEvTs = filteredEvents.length > 0 ? filteredEvents[filteredEvents.length - 1].ts : null;
    const activeRangeStr = firstEvTs && lastEvTs
      ? `${formatHm(firstEvTs)} – ${formatHm(lastEvTs)}`
      : "-";

    const activeBuckets = Array.from(totalBySlot.values()).toSorted((a, b) => a.ts - b.ts);
    let peakSlot = null;
    for (const b of activeBuckets) {
      if (!peakSlot || b.total > peakSlot.total) peakSlot = b;
    }

    // Intra-line average cycle time (<= 60 min gaps)
    const cycleGapsSec = [];
    for (const ln of ["1", "2", "3"]) {
      const evs = filteredEvents.filter((e) => e.line === ln);
      for (let i = 1; i < evs.length; i++) {
        const dtSec = Math.round((evs[i].ts - evs[i - 1].ts) / 1000);
        if (dtSec > 0 && dtSec <= 3600) {
          cycleGapsSec.push(Math.round(dtSec / Math.max(1, evs[i].delta)));
        }
      }
    }
    let cycleStr = "-";
    if (cycleGapsSec.length > 0) {
      const avgSec = Math.round(cycleGapsSec.reduce((a, b) => a + b, 0) / cycleGapsSec.length);
      const cm = Math.floor(avgSec / 60);
      const cs = avgSec % 60;
      cycleStr = cm > 0 ? `~${cm}m ${cs}d / bale` : `~${cs}d / bale`;
    }

    sumEl.innerHTML = `
      <div class="bale-timeline-stat">
        <div class="bale-timeline-stat-label">Total Bale di Timeline</div>
        <div class="bale-timeline-stat-val">+${totalBale} Bale</div>
        <div class="muted" style="font-size:11px;">${_tlBaleInfo.kgPerBale > 0 ? `${totalTons} Ton (${Math.round(_tlBaleInfo.kgPerBale)} kg/bale aktual)` : `- (belum ada rit RDF)`}</div>
      </div>
      <div class="bale-timeline-stat">
        <div class="bale-timeline-stat-label">Rentang Jam Keluar Bale</div>
        <div class="bale-timeline-stat-val">${escapeHtml(activeRangeStr)}</div>
        <div class="muted" style="font-size:11px;">${filteredEvents.length} kali update tercatat</div>
      </div>
      <div class="bale-timeline-stat">
        <div class="bale-timeline-stat-label">Puncak Output</div>
        <div class="bale-timeline-stat-val" style="color:#10b981;">${peakSlot ? `+${peakSlot.total} Bale` : "-"}</div>
        <div class="muted" style="font-size:11px;">${peakSlot ? `pukul ${formatHm(peakSlot.ts)} (per ${unitLabel})` : "Belum ada output"}</div>
      </div>
      <div class="bale-timeline-stat">
        <div class="bale-timeline-stat-label">Rata-rata Jeda Antar-Bale</div>
        <div class="bale-timeline-stat-val" style="font-size:16px;">${escapeHtml(cycleStr)}</div>
        <div class="muted" style="font-size:11px;">${lastEvTs ? `Terakhir: ${formatHm(lastEvTs)}` : "Menunggu data"}</div>
      </div>
    `;
  }

  // Collapsible table
  const activeSlots = Array.from(totalBySlot.values()).toSorted((a, b) => a.ts - b.ts);
  if (tblSummary) {
    tblSummary.textContent = `📋 Lihat Tabel Rincian Jam Keluar Bale (${activeSlots.length} slot aktif • ${filteredEvents.length} kejadian)`;
  }
  if (tbody) {
    if (activeSlots.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:18px;">Belum ada event penambahan bale pada rentang filter ini.</td></tr>`;
    } else {
      let cum = 0;
      const withCum = activeSlots.map((s) => {
        cum += s.total;
        return { ...s, cum };
      });
      tbody.innerHTML = withCum
        .toReversed()
        .slice(0, 250)
        .map((s) => {
          const intervalLabel = unitMin === 1
            ? (multiDay ? `${getLocalDateStr(new Date(s.ts))} ${formatHm(s.ts)}` : formatHm(s.ts))
            : (multiDay ? `${getLocalDateStr(new Date(s.ts))} ${formatHm(s.ts)}–${formatHm(s.ts + stepMs)}` : `${formatHm(s.ts)}–${formatHm(s.ts + stepMs)}`);
          const exactTimes = s.events
            .toSorted((a, b) => a.ts - b.ts)
            .slice(0, 10)
            .map((e) => `L${e.line} ${formatHm(e.ts)}(+${e.delta})`)
            .join(", ") + (s.events.length > 10 ? ` … (+${s.events.length - 10})` : "");
          return `
            <tr>
              <td class="mono">${escapeHtml(intervalLabel)}</td>
              <td class="mono">${s.l1 > 0 ? `<strong>+${s.l1}</strong>` : `<span class="muted">0</span>`}</td>
              <td class="mono">${s.l2 > 0 ? `<strong>+${s.l2}</strong>` : `<span class="muted">0</span>`}</td>
              <td class="mono">${s.l3 > 0 ? `<strong>+${s.l3}</strong>` : `<span class="muted">0</span>`}</td>
              <td class="mono" style="font-size:11.5px;">${escapeHtml(exactTimes)}</td>
              <td class="mono"><strong>+${s.total}</strong> <span class="muted">(${(s.total * getActualTonPerBale()).toFixed(1)} T)</span></td>
              <td class="mono"><strong>${s.cum} Bale</strong></td>
            </tr>
          `;
        })
        .join("");
    }
  }

  if (shouldAutoScroll && unitMin === 1) {
    requestAnimationFrame(() => {
      const sc = $("baleGanttScroll");
      if (sc && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = sc.scrollWidth;
    });
  }
}

document.querySelectorAll("#baleTimelineUnitGroup .timeline-unit-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.baleTimelineUnit = Number(btn.dataset.unit) || 60;
    state.baleGanttPinnedKey = null;
    document.querySelectorAll("#baleTimelineUnitGroup .timeline-unit-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderDashBaleTimeline(true);
  });
});

$("baleTimelineScope")?.addEventListener("change", (e) => {
  state.baleTimelineScope = e.target.value || "trim";
  state.baleGanttPinnedKey = null;
  renderDashBaleTimeline(true);
});

$("baleGanttDowntimeBtn")?.addEventListener("click", () => {
  state.baleGanttShowDowntime = !state.baleGanttShowDowntime;
  const btn = $("baleGanttDowntimeBtn");
  if (btn) {
    btn.classList.toggle("active", state.baleGanttShowDowntime);
    btn.setAttribute("aria-pressed", state.baleGanttShowDowntime ? "true" : "false");
    btn.textContent = state.baleGanttShowDowntime ? "🔴 Overlay Downtime: ON" : "⚪ Overlay Downtime: OFF";
  }
  renderDashBaleTimeline(false);
});

$("baleGanttBoard")?.addEventListener("mouseover", (e) => {
  if (state.baleGanttPinnedKey) return;
  const target = e.target.closest?.("[data-gantt-key]");
  if (target) renderGanttInspector(target.dataset.ganttKey, false);
});

$("baleGanttBoard")?.addEventListener("focusin", (e) => {
  if (state.baleGanttPinnedKey) return;
  const target = e.target.closest?.("[data-gantt-key]");
  if (target) renderGanttInspector(target.dataset.ganttKey, false);
});

$("baleGanttBoard")?.addEventListener("click", (e) => {
  const target = e.target.closest?.("[data-gantt-key]");
  if (!target) return;
  const key = target.dataset.ganttKey;
  state.baleGanttPinnedKey = state.baleGanttPinnedKey === key ? null : key;
  document.querySelectorAll("#baleGanttBoard [data-gantt-key]").forEach((el) => {
    el.classList.toggle("is-pinned", el.dataset.ganttKey === state.baleGanttPinnedKey);
  });
  renderGanttInspector(state.baleGanttPinnedKey, Boolean(state.baleGanttPinnedKey));
});

$("baleGanttInspector")?.addEventListener("click", (e) => {
  if (e.target.closest?.("#unpinGanttInspectorBtn")) {
    state.baleGanttPinnedKey = null;
    document.querySelectorAll("#baleGanttBoard .is-pinned").forEach((el) => el.classList.remove("is-pinned"));
    renderGanttInspector(null, false);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.baleGanttPinnedKey) {
    state.baleGanttPinnedKey = null;
    document.querySelectorAll("#baleGanttBoard .is-pinned").forEach((el) => el.classList.remove("is-pinned"));
    renderGanttInspector(null, false);
  }
});

$("refreshBaleTimelineBtn")?.addEventListener("click", () => loadBaleTimelineEvents(true));

function normalizeClientBaleEvent(raw) {
  if (!raw) return null;
  const rawTs = raw.ts != null ? Number(raw.ts) : raw.event_ts ? new Date(raw.event_ts).getTime() : NaN;
  const delta = Number(raw.delta ?? raw.delta_bale);
  if (!Number.isFinite(rawTs) || !Number.isFinite(delta) || delta <= 0) return null;
  const d = new Date(rawTs);
  const hh = d.getHours();
  const prodDate = new Date(rawTs);
  if (hh < 7) prodDate.setDate(prodDate.getDate() - 1);
  return {
    ts: rawTs,
    tanggal: getLocalDateStr(prodDate),
    line: String(raw.line || "1"),
    shift: raw.shift || (hh >= 8 && hh < 16 ? "Shift 1" : "Shift 2"),
    delta,
    totalAfter: raw.totalAfter != null ? Number(raw.totalAfter) : raw.total_after != null ? Number(raw.total_after) : null,
    source: raw.source || (raw.manual ? "Manual" : "SCADA Auto"),
  };
}

function mergeBaleTimelineEvents(...lists) {
  const combined = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const ev = normalizeClientBaleEvent(item);
      if (ev) combined.push(ev);
    }
  }
  const sorted = combined.toSorted((a, b) => a.ts - b.ts);
  const deduped = [];
  for (const ev of sorted) {
    let isDup = false;
    for (let i = deduped.length - 1; i >= 0; i--) {
      const prev = deduped[i];
      if (ev.ts - prev.ts > 5000) break;
      if (prev.line === ev.line && prev.delta === ev.delta) {
        isDup = true;
        break;
      }
    }
    if (!isDup) deduped.push(ev);
  }
  return deduped;
}

async function fetchScadaEndpoint(pathAndQuery, timeoutMs = 8000) {
  const bases = [];
  const cfgBase = getScadaApiBase();
  if (cfgBase === "") {
    bases.push("");
  } else if (cfgBase) {
    if (
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
      window.location.port === "3001"
    ) {
      bases.push("");
    }
    bases.push(cfgBase);
  }
  if (bases.length === 0) return null;

  let lastErr = null;
  for (const base of bases) {
    try {
      const res = await fetch(`${base}${pathAndQuery}`, {
        headers: { "ngrok-skip-browser-warning": "true" },
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
      });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) console.warn("SCADA timeline fetch:", lastErr.message);
  return null;
}

async function loadBaleTimelineEvents(showFeedback = false) {
  const btn = $("refreshBaleTimelineBtn");
  if (showFeedback && btn) {
    btn.disabled = true;
    btn.textContent = "Memuat...";
  }
  try {
    const [scadaJson, supaRows] = await Promise.all([
      fetchScadaEndpoint("/api/scada/bale-events?limit=20000").catch(() => null),
      isSupabaseMode()
        ? supabaseFetchAll("bale_increment_events?select=*&order=event_ts.asc", 10000).catch(() => [])
        : Promise.resolve([]),
    ]);
    const scadaEvents = scadaJson && scadaJson.ok && Array.isArray(scadaJson.events) ? scadaJson.events : [];
    const merged = mergeBaleTimelineEvents(state.baleTimelineEvents, scadaEvents, supaRows);
    state.baleTimelineEvents = merged;
    if (showFeedback) showToast(`Timeline bale diperbarui (${merged.length} event)`);
  } catch (err) {
    console.warn("loadBaleTimelineEvents:", err.message);
  } finally {
    if (showFeedback && btn) {
      btn.disabled = false;
      btn.textContent = "↻ Refresh";
    }
    if (canViewDashboard()) renderDashBaleTimeline();
  }
}

function floorToBucketMs(ts, unitMin) {
  const d = new Date(ts);
  if (unitMin >= 60) {
    d.setMinutes(0, 0, 0);
  } else {
    d.setMinutes(Math.floor(d.getMinutes() / unitMin) * unitMin, 0, 0);
  }
  return d.getTime();
}

function formatHm(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatShortDateHm(ts) {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd} ${formatHm(ts)}`;
}


async function openGuestAccessLogModal() {
  const modal = $("guestAccessLogModal");
  const tbody = $("guestAccessLogBody");
  if (!modal || !tbody) return;
  modal.classList.remove("hidden");
  tbody.innerHTML = `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px;">Memuat log akses...</td></tr>`;
  if (!isSupabaseMode()) {
    tbody.innerHTML = `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px;">Hanya tersedia pada mode Supabase.</td></tr>`;
    return;
  }
  try {
    const rows = (await supabaseRest("guest_access_logs?select=*&order=accessed_at.desc&limit=50")) || [];
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px;">Belum ada log akses Guest tercatat.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map((r) => {
        const t = r.accessed_at
          ? new Date(r.accessed_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "medium" })
          : "-";
        return `
          <tr>
            <td class="mono">${escapeHtml(t)}</td>
            <td><strong>${escapeHtml(r.device_info || "-")}</strong></td>
            <td class="mono">${escapeHtml(r.session_id || "-")}</td>
          </tr>
        `;
      })
      .join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px;">Gagal memuat: ${escapeHtml(err.message)}</td></tr>`;
  }
}

let guestPillClickCount = 0;
let guestPillClickTimer = null;
$("userBadge")?.addEventListener("click", () => {
  if (!isAdmin()) return;
  guestPillClickCount += 1;
  clearTimeout(guestPillClickTimer);
  guestPillClickTimer = setTimeout(() => {
    guestPillClickCount = 0;
  }, 2000);
  if (guestPillClickCount >= 5) {
    guestPillClickCount = 0;
    openGuestAccessLogModal();
  }
});

$("closeGuestAccessModalBtn")?.addEventListener("click", () => $("guestAccessLogModal")?.classList.add("hidden"));
$("okGuestAccessModalBtn")?.addEventListener("click", () => $("guestAccessLogModal")?.classList.add("hidden"));
$("refreshGuestAccessBtn")?.addEventListener("click", openGuestAccessLogModal);

// ============================================================
// Searchable Combobox untuk Dropdown Form (+ Catat Problem Baru)
// ============================================================
function attachSearchableCombobox(selectEl) {
  if (!selectEl || selectEl.dataset.comboAttached === "1") return;
  selectEl.dataset.comboAttached = "1";
  selectEl.classList.add("combo-native-hidden");
  selectEl.tabIndex = -1;

  const wrap = document.createElement("div");
  wrap.className = "combo-wrap";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "combo-input";
  input.autocomplete = "off";
  input.spellcheck = false;

  const caret = document.createElement("span");
  caret.className = "combo-caret";
  caret.textContent = "▾";

  const menu = document.createElement("div");
  menu.className = "combo-menu hidden";

  wrap.appendChild(input);
  wrap.appendChild(caret);
  wrap.appendChild(menu);
  selectEl.insertAdjacentElement("afterend", wrap);

  let activeIndex = -1;
  let isOpen = false;
  let currentMatches = [];

  const getOptions = () => {
    const out = [];
    Array.from(selectEl.children).forEach((child) => {
      if (child.tagName === "OPTGROUP") {
        const groupLabel = child.getAttribute("label") || "";
        Array.from(child.children).forEach((opt) => {
          if (opt.tagName === "OPTION") {
            out.push({
              value: opt.value,
              label: opt.textContent || "",
              disabled: opt.disabled,
              group: groupLabel,
            });
          }
        });
      } else if (child.tagName === "OPTION") {
        out.push({
          value: child.value,
          label: child.textContent || "",
          disabled: child.disabled,
          group: "",
        });
      }
    });
    return out;
  };

  const syncFromSelect = () => {
    input.disabled = selectEl.disabled;
    const selOpt = selectEl.selectedOptions && selectEl.selectedOptions[0];
    if (selectEl.disabled) {
      input.value = "";
      input.placeholder = selOpt ? selOpt.textContent : "-- Tidak aktif --";
      closeMenu();
      return;
    }
    const opts = getOptions();
    const emptyOpt = opts.find((o) => o.value === "");
    input.placeholder = emptyOpt ? emptyOpt.label : "Ketik untuk mencari...";
    if (selOpt && selOpt.value !== "") {
      input.value = selOpt.textContent || "";
    } else {
      input.value = "";
    }
  };

  const renderMenu = (query = "") => {
    const q = String(query || "").trim().toLowerCase();
    const opts = getOptions().filter((o) => !o.disabled);
    currentMatches = opts.filter((o) => {
      if (!q) return true;
      return (
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.group && o.group.toLowerCase().includes(q))
      );
    });
    activeIndex = -1;
    menu.innerHTML = "";
    if (currentMatches.length === 0) {
      const empty = document.createElement("div");
      empty.className = "combo-empty";
      empty.textContent = "Tidak ditemukan";
      menu.appendChild(empty);
      return;
    }
    let lastGroup = null;
    let groupWrap = menu;
    currentMatches.forEach((o, idx) => {
      if (o.group && o.group !== lastGroup) {
        groupWrap = document.createElement("div");
        groupWrap.className = "combo-group";
        const hdr = document.createElement("div");
        hdr.className = "combo-group-header";
        hdr.textContent = o.group;
        groupWrap.appendChild(hdr);
        menu.appendChild(groupWrap);
        lastGroup = o.group;
      } else if (!o.group && lastGroup !== "") {
        groupWrap = menu;
        lastGroup = "";
      }
      const item = document.createElement("div");
      item.className = o.group ? "combo-option has-group" : "combo-option";
      if (o.value === selectEl.value && o.value !== "") item.classList.add("is-selected");
      item.textContent = o.label;
      item.dataset.idx = String(idx);
      item.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        chooseOption(o);
      });
      groupWrap.appendChild(item);
    });
  };

  const openMenu = (filterQuery = "") => {
    if (selectEl.disabled) return;
    isOpen = true;
    renderMenu(filterQuery);
    menu.classList.remove("hidden");
  };

  const closeMenu = () => {
    isOpen = false;
    activeIndex = -1;
    menu.classList.add("hidden");
  };

  const chooseOption = (opt) => {
    selectEl.value = opt.value;
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    syncFromSelect();
    closeMenu();
  };

  const updateActiveItem = () => {
    const items = menu.querySelectorAll(".combo-option");
    items.forEach((el, i) => el.classList.toggle("is-active", i === activeIndex));
    if (activeIndex >= 0 && items[activeIndex]) {
      items[activeIndex].scrollIntoView({ block: "nearest" });
    }
  };

  input.addEventListener("focus", () => {
    if (selectEl.disabled) return;
    input.select();
    openMenu("");
  });

  input.addEventListener("click", () => {
    if (selectEl.disabled) return;
    if (!isOpen) openMenu("");
  });

  input.addEventListener("input", () => {
    openMenu(input.value);
  });

  input.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (!isOpen) openMenu("");
      if (currentMatches.length > 0) {
        activeIndex = (activeIndex + 1) % currentMatches.length;
        updateActiveItem();
      }
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!isOpen) openMenu("");
      if (currentMatches.length > 0) {
        activeIndex = (activeIndex - 1 + currentMatches.length) % currentMatches.length;
        updateActiveItem();
      }
    } else if (ev.key === "Enter") {
      if (isOpen && currentMatches.length > 0) {
        ev.preventDefault();
        const pick = activeIndex >= 0 ? currentMatches[activeIndex] : currentMatches[0];
        chooseOption(pick);
      }
    } else if (ev.key === "Escape") {
      closeMenu();
      syncFromSelect();
    }
  });

  input.addEventListener("blur", () => {
    setTimeout(() => {
      closeMenu();
      syncFromSelect();
    }, 120);
  });

  // Hubungkan label for="..." ke input combobox
  if (selectEl.id) {
    const lbl = document.querySelector(`label[for="${selectEl.id}"]`);
    if (lbl) {
      lbl.addEventListener("click", (ev) => {
        if (!selectEl.disabled) {
          ev.preventDefault();
          input.focus();
        }
      });
    }
  }

  // Pantau perubahan option/disabled/value dari JS
  const observer = new MutationObserver(() => syncFromSelect());
  observer.observe(selectEl, { childList: true, attributes: true, attributeFilter: ["disabled"] });
  selectEl.addEventListener("change", syncFromSelect);

  const form = selectEl.closest("form");
  if (form) {
    form.addEventListener("reset", () => setTimeout(syncFromSelect, 0));
  }

  syncFromSelect();
}

function initLogFormComboboxes() {
  ["fLine", "fKode", "fKategori", "fDeskripsiSelect", "fShift", "fPerluEskalasi"].forEach((id) => {
    attachSearchableCombobox($(id));
  });
}

// ============================================================
// Generate Catatan Tim RDF (Format WhatsApp) + Preview Modal
// ============================================================
function fmtJamMenitLong(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h} jam ${String(rem).padStart(2, "0")} menit`;
  if (h > 0) return `${h} jam`;
  return `${rem} menit`;
}

function fmtIdDateShort(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || "-";
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const [y, m, d] = isoStr.split("-");
  return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
}

function fmtTonExactId(kg) {
  return ((Number(kg) || 0) / 1000).toLocaleString("id-ID", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function buildCatatanRdfWaText() {
  const dFrom = $("dashDateFrom")?.value || getLocalDateStr();
  const dTo = $("dashDateTo")?.value || dFrom;
  const lineFilter = $("dashFilterLine")?.value || "all";
  const shiftFilter = $("dashFilterShift")?.value || "all";
  const todayStr = getLocalDateStr();

  const bucketKg = Math.max(1, Number($("crdfBucketKg")?.value) || 850);
  const lindiPct = Math.max(0, Math.min(90, Number($("crdfLindiPct")?.value) || 0));
  const residuPct = Math.max(0, Math.min(90, Number($("crdfResiduPct")?.value) || 0));
  const totalLossPct = lindiPct + residuPct;
  const yieldFraction = Math.max(0.05, (100 - totalLossPct) / 100);

  if ($("crdfFormulaHint")) {
    $("crdfFormulaHint").innerHTML = `<strong>Yield RDF:</strong> ${(yieldFraction * 100).toFixed(1).replace(".", ",")}% <span class="muted">(Loss ${totalLossPct.toFixed(1).replace(".", ",")}%)</span>`;
  }

  // Merge timbangan DB + live today
  const byDateLine = new Map();
  for (const r of (state.timbanganHistory || [])) {
    if (dFrom && r.tanggal < dFrom) continue;
    if (dTo && r.tanggal > dTo) continue;
    byDateLine.set(`${r.tanggal}|${r.line}`, r);
  }
  const live = state.timbanganLive;
  if (live && (!dFrom || todayStr >= dFrom) && (!dTo || todayStr <= dTo)) {
    for (const ln of ["1", "2", "3"]) {
      byDateLine.set(`${todayStr}|${ln}`, {
        tanggal: todayStr,
        line: ln,
        input_kg: live.lines?.[ln]?.kg || 0,
        input_rit: live.lines?.[ln]?.rit || 0,
      });
    }
    byDateLine.set(`${todayStr}|ALL`, {
      tanggal: todayStr,
      line: "ALL",
      input_kg: live.totalKg || 0,
      input_rit: live.totalRit || 0,
      rdf_out_kg: live.outputs?.rdfKg || 0,
      rdf_out_rit: live.outputs?.rdfRit || 0,
    });
  }
  const allMerged = Array.from(byDateLine.values());
  const allSummaryRows = allMerged.filter((r) => String(r.line) === "ALL");
  const totalInKg = allSummaryRows.reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
  const inByLine = { "1": 0, "2": 0, "3": 0 };
  for (const ln of ["1", "2", "3"]) {
    inByLine[ln] = allMerged
      .filter((r) => String(r.line) === ln)
      .reduce((s, r) => s + (Number(r.input_kg) || 0), 0);
  }

  const baleWeightInfo = getActualBaleWeightInfo(allSummaryRows);
  const kgPerBale = baleWeightInfo.kgPerBale || 0;
  if ($("crdfBaleKgHint")) {
    $("crdfBaleKgHint").textContent = baleWeightInfo.source === "estimasi"
      ? "Bale: ~800 kg/bale (estimasi produksi)"
      : `Bale: ${Math.round(kgPerBale)} kg/bale (${baleWeightInfo.source})`;
  }

  const periodLabel = dFrom === dTo
    ? fmtIdDateShort(dFrom)
    : `${fmtIdDateShort(dFrom)} – ${fmtIdDateShort(dTo)}`;

  const linesOut = [
    `Catatan tim RDF operasional ${periodLabel}:`,
    ``,
    `Total sampah masuk: ${fmtTonExactId(totalInKg)} ton`,
    `Line 3: ${fmtTonExactId(inByLine["3"])} ton`,
    `Line 2: ${fmtTonExactId(inByLine["2"])} ton`,
    `Line 1: ${fmtTonExactId(inByLine["1"])} ton`,
  ];

  const isCal0024 = shiftFilter === "00_24";
  const winStartMs = dFrom ? new Date(`${dFrom}T00:00:00`).getTime() : 0;
  const winEndMs = dTo ? new Date(`${dTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
  const baleRowsAll = getFilteredBaleHistory();
  const prodRowsAll = getFilteredProdSessions();
  const logRowsAll = (state.logs || []).filter((l) => {
    if (isCal0024) {
      return calcClippedWindowMin(l.tanggal_problem_masuk, l.jam_problem_masuk, l.tanggal_problem_selesai, l.jam_problem_selesai, winStartMs, winEndMs) > 0;
    }
    if (dFrom && l.tanggal_problem_masuk < dFrom) return false;
    if (dTo && l.tanggal_problem_masuk > dTo) return false;
    if (shiftFilter !== "all" && l.shift && String(l.shift) !== shiftFilter) return false;
    return true;
  });

  const orderLines = lineFilter !== "all" && ["1", "2", "3"].includes(lineFilter)
    ? [lineFilter]
    : ["3", "2", "1"];

  for (const ln of orderLines) {
    const lnBale = baleRowsAll
      .filter((b) => String(b.line || "1") === ln)
      .reduce((s, b) => s + (Number(b.total_bale) || 0), 0);
    const lnProdSessions = prodRowsAll.filter((s) => String(s.line) === ln);
    const lnLogs = logRowsAll.filter((l) => String(l.line) === ln);

    // Lewati Line 2 (atau line kosong) jika tidak ada aktivitas sama sekali saat filter "all"
    if (lineFilter === "all" && lnBale === 0 && lnProdSessions.length === 0 && lnLogs.length === 0 && ln === "2") {
      continue;
    }

    const grossMin = lnProdSessions.reduce((acc, s) => {
      if (isCal0024) {
        return acc + calcClippedWindowMin(s.tanggal, s.waktu_mulai, s.waktu_selesai ? s.tanggal : "", s.waktu_selesai, winStartMs, winEndMs);
      }
      if (shiftFilter !== "all" && !s.shift) return acc + getShiftOverlapMinutes(s, shiftFilter);
      return acc + getProdSessionMinutes(s).minutes;
    }, 0);

    const isPrepCat = (cat) => {
      const c = String(cat || "").toLowerCase();
      return c.includes("preparation") || c.includes("start feeding") || c.includes("persiapan");
    };
    const prepLogs = lnLogs.filter((l) => isPrepCat(l.kategori));
    const dtLogs = lnLogs.filter((l) => l.menghambat_produksi === true && !isPrepCat(l.kategori));

    const prepMin = isCal0024
      ? calcMergedClippedDowntimeMinutes(prepLogs, winStartMs, winEndMs)
      : calcMergedDowntimeMinutes(prepLogs);
    const dtMin = isCal0024
      ? calcMergedClippedDowntimeMinutes(dtLogs, winStartMs, winEndMs)
      : calcMergedDowntimeMinutes(dtLogs);
    const effectiveMin = Math.max(0, grossMin - dtMin - prepMin);

    const lnBaleTon = (lnBale * kgPerBale) / 1000;
    const estFeedingTon = kgPerBale > 0 ? lnBaleTon / yieldFraction : 0;
    const estBuckets = estFeedingTon > 0 ? Math.round((estFeedingTon * 1000) / bucketKg) : 0;

    linesOut.push(``);
    linesOut.push(`Line ${ln}:`);
    if (kgPerBale > 0) {
      linesOut.push(`Feeding: ${estBuckets} bucket (sekitar ${Math.round(estFeedingTon)} ton)`);
    } else {
      linesOut.push(`Feeding: - (belum ada data rit RDF Indocement)`);
    }
    linesOut.push(`Produksi: ${lnBale} bale`);
    linesOut.push(`Waktu efektif: ${fmtJamMenitLong(effectiveMin)}`);
    if (prepMin > 0) {
      const prepReasons = Array.from(new Set(prepLogs.map((l) => (l.deskripsi_kendala || "").trim()).filter(Boolean)));
      linesOut.push(`Persiapan operasional: ${fmtJamMenitLong(prepMin)}${prepReasons.length > 0 ? ` (${prepReasons.join("; ")})` : ""}`);
    }
    if (dtLogs.length > 0) {
      linesOut.push(`Downtime: ${fmtJamMenitLong(dtMin)} :`);
      const seenBullets = new Set();
      for (const l of dtLogs) {
        const eq = (l.nama_equipment || l.kode || "").trim();
        const desc = (l.deskripsi_kendala || "").trim();
        const bullet = [eq, desc].filter(Boolean).join(" ");
        if (!bullet || seenBullets.has(bullet)) continue;
        seenBullets.add(bullet);
        linesOut.push(`• ${bullet}`);
      }
    } else {
      linesOut.push(`Downtime: ${fmtJamMenitLong(dtMin)}`);
    }
  }

  return linesOut.join("\n");
}

function updateCrdfPreview() {
  const text = buildCatatanRdfWaText();
  if ($("crdfWaText")) $("crdfWaText").value = text;
  if ($("crdfOpenWaBtn")) $("crdfOpenWaBtn").href = `https://wa.me/?text=${encodeURIComponent(text)}`;
}

$("dashCatatanRdfBtn")?.addEventListener("click", () => {
  updateCrdfPreview();
  $("catatanRdfWaModal")?.classList.remove("hidden");
});
$("closeCrdfModalBtn")?.addEventListener("click", () => $("catatanRdfWaModal")?.classList.add("hidden"));
$("crdfRecalcBtn")?.addEventListener("click", updateCrdfPreview);
["crdfBucketKg", "crdfLindiPct", "crdfResiduPct"].forEach((id) => {
  $(id)?.addEventListener("input", updateCrdfPreview);
});
$("crdfCopyBtn")?.addEventListener("click", async () => {
  const txt = $("crdfWaText")?.value || "";
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    showToast("Catatan Tim RDF berhasil disalin untuk WhatsApp!");
  } catch {
    $("crdfWaText")?.select();
    document.execCommand("copy");
    showToast("Catatan Tim RDF berhasil disalin!");
  }
});

// ============================================================
// Popup / Zoom Modal saat Kartu Grafik Dashboard diklik
// ============================================================
let zoomedChartInstance = null;

function closeChartZoomModal() {
  $("chartZoomModal")?.classList.add("hidden");
  if (zoomedChartInstance) {
    zoomedChartInstance.destroy();
    zoomedChartInstance = null;
  }
}

function openChartZoomModal(cardEl) {
  if (!cardEl || typeof Chart === "undefined") return;
  const srcCanvas = cardEl.querySelector("canvas");
  if (!srcCanvas || !srcCanvas.id) return;
  const srcChart = dashChartInstances[srcCanvas.id];
  if (!srcChart) return;

  const titleEl = cardEl.querySelector("h4");
  const titleText = titleEl
    ? Array.from(titleEl.childNodes)
        .filter((n) => !(n.classList && n.classList.contains("info-tip")))
        .map((n) => n.textContent || "")
        .join("")
        .trim()
    : "Visualisasi Grafik";
  const metaEl = cardEl.querySelector('[id$="Meta"]');

  if ($("chartZoomTitle")) $("chartZoomTitle").textContent = titleText;
  if ($("chartZoomMeta")) $("chartZoomMeta").textContent = metaEl ? (metaEl.textContent || "") : "";

  $("chartZoomModal")?.classList.remove("hidden");
  if (zoomedChartInstance) {
    zoomedChartInstance.destroy();
    zoomedChartInstance = null;
  }

  const cloneData = {
    labels: Array.isArray(srcChart.config.data?.labels) ? [...srcChart.config.data.labels] : [],
    datasets: (srcChart.config.data?.datasets || []).map((ds) => ({
      ...ds,
      data: Array.isArray(ds.data) ? [...ds.data] : ds.data,
    })),
  };

  let clonedOpts = {};
  try {
    clonedOpts = JSON.parse(JSON.stringify(srcChart.config.options || {}));
  } catch { }

  zoomedChartInstance = new Chart($("chartZoomCanvas"), {
    type: srcChart.config.type,
    data: cloneData,
    options: {
      ...clonedOpts,
      responsive: true,
      maintainAspectRatio: false,
    },
  });
}

function initDashChartCardPopups() {
  const sec = $("dashChartsSection");
  if (!sec) return;
  sec.querySelectorAll("canvas").forEach((canvas) => {
    const card = canvas.closest("div[style*='border-radius:10px']");
    if (!card || card.dataset.zoomBound === "1") return;
    card.dataset.zoomBound = "1";
    card.classList.add("dash-chart-card-clickable");
    card.title = "Klik untuk memperbesar grafik";
    card.addEventListener("click", (ev) => {
      if (ev.target.closest("button, a, input, select, .info-tip")) return;
      openChartZoomModal(card);
    });
  });
}

$("closeChartZoomBtn")?.addEventListener("click", closeChartZoomModal);
$("chartZoomModal")?.addEventListener("click", (ev) => {
  if (ev.target === $("chartZoomModal")) closeChartZoomModal();
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && !$("chartZoomModal")?.classList.contains("hidden")) {
    closeChartZoomModal();
  }
});
initDashChartCardPopups();

if (!renderStandaloneMediaViewer()) {
  initLogFormComboboxes();
  init();
}
