-- ============================================================
-- 13_app_settings_schema.sql
-- Menyimpan pengaturan aplikasi global (termasuk izin Mode Guest)
-- ============================================================

create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now(),
  updated_by text default ''
);

alter table public.app_settings enable row level security;
drop policy if exists "Allow all app_settings" on public.app_settings;
create policy "Allow all app_settings" on public.app_settings
  for all using (true) with check (true);

grant all on table public.app_settings to anon, authenticated;
