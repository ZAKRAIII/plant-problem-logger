-- ============================================================
-- 08_update_line3_pfd_equipments.sql
-- Sinkronisasi Master Equipment Line 3 berdasarkan PFD SCADA RDF Rorotan
-- ============================================================

-- 1. Update 29 unit existing Line 3 agar sesuai Tag SCADA & deskripsi alur PFD
update public.equipments as e
set kode_mesin = u.kode_mesin,
    jenis_equipment = u.jenis_equipment,
    is_active = true
from (values
  (1,  '103-HC-00-SS1',     'Conveyor (dari BPS/Hopper)'),
  (2,  '103-HCIC-001-SS1',  'Conveyor (menuju CD 1.2 & HC-003A)'),
  (3,  '103-HC-003A-SS1',   'Conveyor (menuju CD 1.1)'),
  (4,  '103-HCIC-002A-SS1', 'Conveyor (dari CD 1.2 ke PS)'),
  (5,  '103-HCIC-002B-SS1', 'Conveyor (dari CD 1.1 ke PS)'),
  (7,  '103-HCIC-005-SS1',  'Conveyor (menuju Screener)'),
  (8,  '103-HCIC-003-SS1',  'Conveyor (menuju Wind Shifter)'),
  (9,  '103-HC-010A-SS1',   'Conveyor Jalur A (ke SS 1.1)'),
  (10, '103-HC-010B-SS1',   'Conveyor Jalur B (ke SS 1.2)'),
  (11, '103-HCIC-004A-SS1', 'Conveyor (dari SS 1.1 ke SCFH-A)'),
  (12, '103-HCIC-004B-SS1', 'Conveyor (dari SS 1.2 ke SCFH-B)'),
  (13, '103-HCIC-006A-SS1', 'Conveyor Utama (dari RD 1.1)'),
  (14, '103-HCIC-006B-SS1', 'Conveyor Utama (dari RD 1.2)'),
  (15, '103-IC-011A-SS1',   'Conveyor Lanjutan Jalur A'),
  (16, '103-IC-011B-SS1',   'Conveyor Lanjutan Jalur B'),
  (17, '103-IC-015-SS1',    'Conveyor Menuju Baler'),
  (18, '103-IC-012-SS1',    'Conveyor Umpan Furnace'),
  (19, '103-HC-016A-SS1',   'Conveyor Bahan Bakar Furnace RD 1.1'),
  (20, '103-HC-016B-SS1',   'Conveyor Bahan Bakar Furnace RD 1.2'),
  (21, '103-CD-001',        'Compacting Dehydrator 1.1'),
  (22, '103-CD-002',        'Compacting Dehydrator 1.2'),
  (23, '103-PS-001',        'Primary Shredder'),
  (24, '103-DS-001',        'Dynamic Screener'),
  (25, '103-WS-001',        'Wind Shifter'),
  (26, '103-SS-001',        'Secondary Shredder 1.1'),
  (27, '103-SS-002',        'Secondary Shredder 1.2'),
  (28, '103-RD-001',        'Rotary Drum Dryer 1.1'),
  (29, '103-RD-002',        'Rotary Drum Dryer 1.2'),
  (31, '103-BM-001',        'Waste Baler'),
  (132, '103-FH-001',       'Feeding Hood 1.1'),
  (133, '103-FH-002',       'Feeding Hood 1.2')
) as u(id, kode_mesin, jenis_equipment)
where e.id = u.id and e.line = '3';

-- 2. Nonaktifkan konveyor lama 103 IC 04A yang tidak ada di PFD terbaru
update public.equipments
set is_active = false
where id = 6 and line = '3';

-- 3. Tambahkan 10 unit baru PFD Line 3 bila belum ada
insert into public.equipments (kode_mesin, jenis_equipment, line, is_active)
select v.kode_mesin, v.jenis_equipment, '3', true
from (values
  ('103-WL-001',        'Wheel Loader'),
  ('103-OGC-001',       'Overhead Grab Crane'),
  ('103-MGC-001',       'Mobile Grab Crane'),
  ('103-HP-001',        'Hopper'),
  ('103-BPS-001',       'Bulky Primary Shredder'),
  ('103-HCIC-009-SS1',  'Conveyor (dari PS ke HCIC-005)'),
  ('103-HC-005-SS1',    'Conveyor Residu (dari DS)'),
  ('103-SCFH-A',        'Screw Feeder A (ke RD 1.1)'),
  ('103-SCFH-B',        'Screw Feeder B (ke RD 1.2)'),
  ('103-SSL-001',       'Skid Steer Loader')
) as v(kode_mesin, jenis_equipment)
where not exists (
  select 1 from public.equipments e
  where e.line = '3' and e.kode_mesin = v.kode_mesin
);
