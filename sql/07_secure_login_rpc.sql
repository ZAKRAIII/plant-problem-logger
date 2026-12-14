-- ============================================================
-- 07_secure_login_rpc.sql
-- Jalankan di Supabase SQL Editor untuk menutup eksposur kolom pwd_hash
-- ============================================================

-- 1. Fungsi RPC verifikasi login di sisi database (SECURITY DEFINER)
create or replace function public.verify_login(p_username text, p_pwd_hash text)
returns table (
  id uuid,
  username text,
  full_name text,
  role text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select u.id, u.username, u.full_name, u.role
  from public.app_users u
  where u.username = p_username
    and u.pwd_hash = p_pwd_hash
    and u.is_active = true
  limit 1;
end;
$$;

grant execute on function public.verify_login(text, text) to anon, authenticated;

-- 2. Tutup akses SELECT pada kolom pwd_hash untuk role anon & authenticated
revoke select on table public.app_users from anon, authenticated;
grant select (id, username, full_name, role, is_active, created_at) on table public.app_users to anon, authenticated;
