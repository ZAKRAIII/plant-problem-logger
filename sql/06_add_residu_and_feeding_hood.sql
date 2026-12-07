-- ============================================================
-- 06_add_residu_and_feeding_hood.sql
-- Jalankan di Supabase SQL Editor untuk menambah section Line Residu
-- dan Feeding Hood 3.1 / 3.2 pada Line 3
-- ============================================================

insert into public.equipments (kode_mesin, jenis_equipment, line, is_active)
values
  ('Residu 1.1', 'Line Residu', 'Residu', true),
  ('Residu 1.2', 'Line Residu', 'Residu', true),
  ('Residu 2.1', 'Line Residu', 'Residu', true),
  ('Residu 2.2', 'Line Residu', 'Residu', true),
  ('Feeding Hood 3.1', 'Feeding Hood', '3', true),
  ('Feeding Hood 3.2', 'Feeding Hood', '3', true);
