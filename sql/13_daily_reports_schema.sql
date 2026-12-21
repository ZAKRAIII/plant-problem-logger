-- ============================================================
-- 13_daily_reports_schema.sql
-- Skema database untuk Fitur Auto-Generate Laporan Harian
-- (Non-breaking terhadap tabel yang sudah berjalan di main)
-- ============================================================

-- 1. Tambah kolom ETA & Eskalasi pada problem_logs
alter table public.problem_logs
  add column if not exists estimasi_normal text default '';

alter table public.problem_logs
  add column if not exists perlu_eskalasi boolean not null default false;

-- 2. Tabel rekor suhu pengeringan tertinggi harian dari SCADA
create table if not exists public.scada_daily_telemetry (
  tanggal          date not null,
  line             text not null,
  max_tt1          numeric(6,2) default 0,
  max_tt2          numeric(6,2) default 0,
  max_tt3          numeric(6,2) default 0,
  max_neg_pressure numeric(8,2),
  updated_at       timestamptz default now(),
  primary key (tanggal, line)
);

alter table public.scada_daily_telemetry enable row level security;
drop policy if exists "Allow all scada_daily_telemetry" on public.scada_daily_telemetry;
create policy "Allow all scada_daily_telemetry" on public.scada_daily_telemetry
  for all using (true) with check (true);
grant all on table public.scada_daily_telemetry to anon, authenticated;

-- 3. Tabel penyimpanan Draft / Final Laporan Harian Terpadu
create table if not exists public.daily_plant_reports (
  tanggal                 date primary key,
  cutoff_jam              text default '',
  status_dokumen          text not null default 'draft',
  overrides_json          jsonb not null default '{}'::jsonb,
  moisture_json           jsonb not null default '{}'::jsonb,
  bunker_offtaker_json    jsonb not null default '{}'::jsonb,
  hse_kebauan_k3_json     jsonb not null default '{}'::jsonb,
  proyeksi_eksekutif_json jsonb not null default '{}'::jsonb,
  signatories_json        jsonb not null default '{}'::jsonb,
  updated_by              text default '',
  updated_at              timestamptz default now()
);

alter table public.daily_plant_reports enable row level security;
drop policy if exists "Allow all daily_plant_reports" on public.daily_plant_reports;
create policy "Allow all daily_plant_reports" on public.daily_plant_reports
  for all using (true) with check (true);
grant all on table public.daily_plant_reports to anon, authenticated;
