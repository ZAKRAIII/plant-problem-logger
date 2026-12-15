.0-- ============================================================
-- 09_update_line1_pfd_equipments.sql
-- Sinkronisasi Master Equipment Line 1 berdasarkan PFD SCADA RDF Rorotan
-- ============================================================

-- 1. Update 49 unit existing Line 1 (id 79..127) agar sesuai Tag SCADA & deskripsi alur PFD
update public.equipments as e
set kode_mesin = u.kode_mesin,
    jenis_equipment = u.jenis_equipment,
    is_active = true
from (values
  (79,  '101-HC-00-SS1',      'Conveyor (dari BPS/Hopper)'),
  (80,  '101-IC-001-SS1',     'Conveyor (menuju PS)'),
  (81,  '101-PS-001',         'Primary Shredder'),
  (82,  '101-CD-001',         'Compacting Dehydrator 1.1'),
  (83,  '101-CD-002',         'Compacting Dehydrator 1.2'),
  (84,  '101-DS-001',         'Dynamic Screener'),
  (85,  '101-WS-001',         'Wind Shifter'),
  (86,  '101-SS-001',         'Secondary Shredder 1.1'),
  (87,  '101-SS-002',         'Secondary Shredder 1.2'),
  (88,  '101-MSS-001',        'Magnetic Separator Stage-2 (A)'),
  (89,  '101-MSS-002',        'Magnetic Separator Stage-2 (B)'),
  (90,  '101-EC-001',         'Eddy Current 1.1'),
  (91,  '101-EC-002',         'Eddy Current 1.2'),
  (92,  '101-RD1-IH1-3-M',    'Buffer Feeder 1'),
  (93,  '101-RD2-IH1-3-M',    'Buffer Feeder 2'),
  (94,  '101-RD-001',         'Rotary Drum Dryer 1.1'),
  (95,  '101-RD-002',         'Rotary Drum Dryer 1.2'),
  (96,  '101-BM-001',         'Waste Baler'),
  (97,  '101-HC-001-SS1',     'Conveyor (dari PS)'),
  (98,  '101-HC-003A-SS1',    'Conveyor Jalur R (ke IC-002A)'),
  (99,  '101-HC-003B-SS1',    'Conveyor Jalur L (ke IC-002B)'),
  (100, '101-IC-002A-SS1',    'Conveyor (menuju CD 1.1)'),
  (101, '101-IC-002B-SS1',    'Conveyor (menuju CD 1.2)'),
  (102, '101-HCIC-002A-SS1',  'Conveyor (dari CD 1.1)'),
  (103, '101-HCIC-002B-SS1',  'Conveyor (dari CD 1.2)'),
  (104, '101-ICHC-005-SS1',   'Conveyor (menuju Screener)'),
  (105, '101-HCIC-003-SS1',   'Conveyor Utama (menuju WS)'),
  (106, '101-HC-008',         'Conveyor Residu WS (High Fraction)'),
  (107, '101-HC-010A-SS1',    'Conveyor Jalur A (ke SS 1.1)'),
  (108, '101-HC-010B-SS1',    'Conveyor Jalur B (ke SS 1.2)'),
  (109, '101-HCIC-004A-SS1',  'Conveyor (dari SS 1.1 ke MSS-001)'),
  (110, '101-HCIC-004B-SS1',  'Conveyor (dari SS 1.2 ke MSS-002)'),
  (111, '101-HC-013A-SS1',    'Conveyor (dari EC 1.1)'),
  (112, '101-HC-013B-SS1',    'Conveyor (dari EC 1.2)'),
  (113, '101-HCIC-010A-SS1',  'Conveyor (menuju Buffer Feeder 1)'),
  (114, '101-HCIC-010B-SS1',  'Conveyor (menuju Buffer Feeder 2)'),
  (115, '101-HC-018-SS1',     'Conveyor Penghubung Buffer (Cross-feed)'),
  (116, '101-HCIC-005A-SS1',  'Conveyor (dari Buffer Feeder 1)'),
  (117, '101-HCIC-005B-SS1',  'Conveyor (dari Buffer Feeder 2)'),
  (118, '101-HC-014A-SS1',    'Conveyor Umpan RD 1.1'),
  (119, '101-HC-014B-SS1',    'Conveyor Umpan RD 1.2'),
  (120, '101-HCIC-006A-SS1',  'Conveyor Keluaran RD 1.1'),
  (121, '101-HCIC-006B-SS1',  'Conveyor Keluaran RD 1.2'),
  (122, '101-ICHC-011A-SS1',  'Conveyor Lanjutan Jalur A'),
  (123, '101-ICHC-011B-SS1',  'Conveyor Lanjutan Jalur B'),
  (124, '101-IC-012-SS1',     'Conveyor Umpan Furnace (RTF)'),
  (125, '101-HC-016A-SS1',    'Conveyor Furnace RD 1.1 (RTF1)'),
  (126, '101-HC-016B-SS1',    'Conveyor Furnace RD 1.2 (RTF2)'),
  (127, '101-IC-015-SS1',     'Conveyor Menuju Baler')
) as u(id, kode_mesin, jenis_equipment)
where e.id = u.id and e.line = '1';

-- 2. Tambahkan unit baru PFD Line 1 bila belum ada
insert into public.equipments (kode_mesin, jenis_equipment, line, is_active)
select v.kode_mesin, v.jenis_equipment, '1', true
from (values
  ('101-WL-001',        'Wheel Loader'),
  ('101-OGC-001',       'Overhead Grab Crane'),
  ('101-MGC-001',       'Mobile Grab Crane'),
  ('101-HP-001',        'Hopper'),
  ('101-BPS-001',       'Bulky Primary Shredder'),
  ('101-HCIC-001-SS1',  'Conveyor (menuju MSP-1)'),
  ('101-MSP-001',       'Magnetic Separator Stage-1'),
  ('101-HC-002',        'Conveyor Residu Fe (MSP-1)'),
  ('101-HP-002',        'Divertion Hopper Right-Left'),
  ('101-HC-005-SS1',    'Conveyor Residu Screener'),
  ('101-HCIC-004',      'Conveyor Line Residu Screener'),
  ('101-HC-005A-SS1',   'Conveyor Bawah Screener 1 (ke HC-017)'),
  ('101-HC-017-SS1',    'Conveyor Bawah Screener 2 (ke HCIC-007)'),
  ('101-HCIC-007-SS1',  'Conveyor Bawah Screener 3 (ke Buffer Feeder)'),
  ('101-HC-011',        'Conveyor Residu Fe (MSS Stage-2)'),
  ('101-HC-012',        'Conveyor Residu Non-Fe (Eddy Current)'),
  ('101-SDC-001',       'Titik Cabang / Splitter Produk & RTF'),
  ('101-SSL-001',       'Skid Steer Loader')
) as v(kode_mesin, jenis_equipment)
where not exists (
  select 1 from public.equipments e
  where e.line = '1' and e.kode_mesin = v.kode_mesin
);
