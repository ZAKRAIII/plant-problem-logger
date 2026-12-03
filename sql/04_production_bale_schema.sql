-- ============================================================
-- 04_production_bale_schema.sql
-- Jalankan di Supabase SQL Editor (sekali saja)
-- ============================================================

-- 1. Tambah kolom menghambat_produksi pada problem_logs
alter table public.problem_logs
  add column if not exists menghambat_produksi boolean not null default false;

-- 2. Tabel Counter Bale RDF Harian (reset otomatis per tanggal)
create table if not exists public.bale_daily_counters (
  tanggal     date primary key,
  total_bale  integer not null default 0 check (total_bale >= 0),
  updated_at  timestamptz default now(),
  updated_by  text default ''
);

-- 3. Aktifkan RLS & izinkan akses via anon key
alter table public.bale_daily_counters enable row level security;
drop policy if exists "Allow all bale_daily_counters" on public.bale_daily_counters;
create policy "Allow all bale_daily_counters" on public.bale_daily_counters
  for all using (true) with check (true);

grant all on table public.bale_daily_counters to anon, authenticated;
