-- ============================================================
-- 16_add_leader_role.sql
-- Menambahkan role 'leader' ke constraint tabel app_users
-- ============================================================

alter table public.app_users
  drop constraint if exists app_users_role_check;

alter table public.app_users
  add constraint app_users_role_check
  check (role in ('admin', 'teknisi', 'leader', 'pimpinan'));
