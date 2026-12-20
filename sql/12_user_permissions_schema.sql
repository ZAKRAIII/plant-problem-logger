-- ============================================================
-- 12_user_permissions_schema.sql
-- Menambahkan kolom permissions (JSONB) pada app_users
-- agar Admin dapat memberikan izin (permit) per fitur ke user lain
-- ============================================================

alter table public.app_users
  add column if not exists permissions jsonb not null default '{}'::jsonb;

-- Pastikan role anon/authenticated dapat membaca kolom permissions
grant select (permissions) on table public.app_users to anon, authenticated;
