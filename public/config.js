// Konfigurasi Plant Problem Logger
// USE_SUPABASE:
// - "auto" (default): otomatis pakai server lokal saat dibuka di localhost, dan pakai Supabase saat di-deploy online (GitHub Pages).
// - true  : paksa pakai Supabase (termasuk di localhost).
// - false : paksa pakai server lokal (server.ps1).

window.APP_CONFIG = {
  USE_SUPABASE: "auto",
  SUPABASE_URL: "https://mzczuofvngnvcafubhdh.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_EyxeticMeak-YvYrscCKGw_ifZRncMW",
  SUPABASE_BUCKET: "plant-media",
  SCADA_API_URL: "https://agreements-associate-performance-consciousness.trycloudflare.com",
  LAB_GSHEET_ID: "1ktt2b81LKxypeThzc-Jt8iVg4Y0n-Tyv69r5MjN7WWo",

  CATEGORIES: ["elektrikal", "mekanikal", "material", "preparation", "Maint. Day", "Start Feeding"],
  STATUSES: ["critical", "moderate"],
  SHIFTS: ["Shift 1", "Shift 2"],
};
