-- ============================================================
-- 17_add_rdf_out_rit.sql
-- Menambahkan kolom rdf_out_rit (jumlah rit pengiriman RDF keluar)
-- agar estimasi berat per bale dihitung dari data aktual jembatan
-- timbang: rdf_out_kg / (rdf_out_rit * 24 bale)
-- ============================================================

alter table public.timbangan_daily_summary
  add column if not exists rdf_out_rit integer not null default 0;
