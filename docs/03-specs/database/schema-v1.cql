-- NusaFire — Spesifikasi Skema Cassandra v1 (B-P3-002)
-- Target: Apache Cassandra 5.0.9 (ADR-001)
-- Aturan: Tanpa counter table, tanpa ALLOW FILTERING, idempoten (IF NOT EXISTS).
-- Catatan: Untuk klaster 3 node (B-P7-003), ganti kelas replikasi ke NetworkTopologyStrategy.

CREATE KEYSPACE IF NOT EXISTS nusafire_dev
WITH replication = {
  'class': 'SimpleStrategy',
  'replication_factor': 1
};

USE nusafire_dev;

-- ============================================================================
-- Q-01: Metadata sistem, daftar 38 provinsi BIG & rentang data tersedia
-- ============================================================================
CREATE TABLE IF NOT EXISTS metadata_registry (
  registry_scope text,
  entry_type text,
  entry_key text,
  province_name text,
  local_tz text,
  boundary_version text,
  min_date date,
  max_date date,
  data_updated_at timestamp,
  latest_acq_n20_utc timestamp,
  latest_acq_n21_utc timestamp,
  payload_json text,
  updated_at_utc timestamp,
  PRIMARY KEY ((registry_scope), entry_type, entry_key)
) WITH CLUSTERING ORDER BY (entry_type ASC, entry_key ASC)
  AND comment = 'Q-01: 38 provinsi BIG + 1 ringkasan sistem dalam 1 partisi GLOBAL';

-- ============================================================================
-- Q-02 & Q-04: Agregat harian per provinsi (KPI & Ranking Top-N)
-- Menjawab RC-03: satellite & confidence_raw di clustering key.
-- FR-10 (Should): veg_detection_count menyimpan jumlah type=0 (SP-only).
-- ============================================================================
CREATE TABLE IF NOT EXISTS daily_province_aggregates (
  local_month text,
  local_date date,
  province_code text,
  satellite text,
  confidence_raw text,
  detection_count int,
  veg_detection_count int,
  processing_levels set<text>,
  rebuilt_at_utc timestamp,
  PRIMARY KEY ((local_month), local_date, province_code, satellite, confidence_raw)
) WITH CLUSTERING ORDER BY (local_date ASC, province_code ASC, satellite ASC, confidence_raw ASC)
  AND comment = 'Q-02 & Q-04: agregat absolut harian per provinsi, satelit, dan confidence';

-- ============================================================================
-- Q-02 (FR-02): Jumlah deteksi OUTSIDE terpisah (tidak masuk ranking/detail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS daily_outside_counts (
  acq_year int,
  source_acq_date_utc date,
  satellite text,
  confidence_raw text,
  outside_count int,
  updated_at_utc timestamp,
  PRIMARY KEY ((acq_year), source_acq_date_utc, satellite, confidence_raw)
) WITH CLUSTERING ORDER BY (source_acq_date_utc ASC, satellite ASC, confidence_raw ASC)
  AND comment = 'Q-02 (FR-02): jumlah deteksi OUTSIDE per tanggal UTC';

-- ============================================================================
-- Q-03: Timeline harian & bulanan (nasional atau per provinsi)
-- ============================================================================
CREATE TABLE IF NOT EXISTS timeline_aggregates (
  scope_key text,
  granularity text,
  period_start date,
  satellite text,
  confidence_raw text,
  detection_count int,
  veg_detection_count int,
  processing_levels set<text>,
  rebuilt_at_utc timestamp,
  PRIMARY KEY ((scope_key, granularity), period_start, satellite, confidence_raw)
) WITH CLUSTERING ORDER BY (period_start ASC, satellite ASC, confidence_raw ASC)
  AND comment = 'Q-03: timeline DAILY/MONTHLY untuk NATIONAL atau province_code';

-- ============================================================================
-- Q-05: Titik deteksi untuk peta interaktif (bounded per provinsi + rentang <= 7 hari)
-- Urutan clustering sesuai pemotongan deterministik KEP-05 / SEM-12.
-- ============================================================================
CREATE TABLE IF NOT EXISTS detections_by_province_date (
  province_code text,
  local_date date,
  frp double,
  acq_datetime_utc timestamp,
  detection_id text,
  source_id text,
  processing_level text,
  version_raw text,
  satellite text,
  instrument text,
  source_acq_date_utc date,
  local_tz text,
  latitude double,
  longitude double,
  region_status text,
  province_name text,
  boundary_version text,
  bright_ti4 double,
  bright_ti5 double,
  scan double,
  track double,
  confidence_raw text,
  confidence_class text,
  daynight text,
  type int,
  dq_flags set<text>,
  source_file text,
  ingest_run_id text,
  PRIMARY KEY ((province_code, local_date), frp, acq_datetime_utc, detection_id)
) WITH CLUSTERING ORDER BY (frp DESC, acq_datetime_utc DESC, detection_id ASC)
  AND comment = 'Q-05: detail deteksi INSIDE per (province_code, local_date) terurut KEP-05';

-- ============================================================================
-- Q-06: Histogram distribusi FRP (Should, 8 bin tetap)
-- ============================================================================
CREATE TABLE IF NOT EXISTS daily_frp_histogram (
  local_month text,
  local_date date,
  province_code text,
  satellite text,
  confidence_raw text,
  frp_bin text,
  detection_count int,
  veg_detection_count int,
  rebuilt_at_utc timestamp,
  PRIMARY KEY ((local_month), local_date, province_code, satellite, confidence_raw, frp_bin)
) WITH CLUSTERING ORDER BY (local_date ASC, province_code ASC, satellite ASC, confidence_raw ASC, frp_bin ASC)
  AND comment = 'Q-06: histogram FRP 8 bin tetap';

-- ============================================================================
-- Q-07: Daftar hari tidak lengkap (INCOMPLETE_DAY, DQ-12)
-- ============================================================================
CREATE TABLE IF NOT EXISTS incomplete_days (
  acq_year int,
  acq_date_utc date,
  satellite text,
  reason_code text,
  source_note text,
  recorded_at_utc timestamp,
  PRIMARY KEY ((acq_year), acq_date_utc, satellite)
) WITH CLUSTERING ORDER BY (acq_date_utc ASC, satellite ASC)
  AND comment = 'Q-07: hari tidak lengkap per (acq_year, acq_date_utc, satellite)';

-- ============================================================================
-- Q-08: Status pipeline & daftar run ingest terbaru
-- ============================================================================
CREATE TABLE IF NOT EXISTS ingest_runs (
  run_month text,
  started_at_utc timestamp,
  run_id text,
  finished_at_utc timestamp,
  mode text,
  source_id text,
  source_scope text,
  status text,
  accepted_count int,
  rejected_count int,
  rejected_by_reason map<text, int>,
  duplicate_count int,
  outside_count int,
  error_message text,
  PRIMARY KEY ((run_month), started_at_utc, run_id)
) WITH CLUSTERING ORDER BY (started_at_utc DESC, run_id ASC)
  AND comment = 'Q-08: log setiap run ingest backfill maupun incremental';

-- ============================================================================
-- Internal ETL: Indeks penggantian NRT -> SP per (satellite, source_acq_date_utc)
-- ============================================================================
CREATE TABLE IF NOT EXISTS detections_by_source_date (
  satellite text,
  source_acq_date_utc date,
  detection_id text,
  processing_level text,
  province_code text,
  local_date date,
  frp double,
  acq_datetime_utc timestamp,
  PRIMARY KEY ((satellite, source_acq_date_utc), detection_id)
) WITH CLUSTERING ORDER BY (detection_id ASC)
  AND comment = 'Internal ETL (HD-10 / SEM-06): memetakan tanggal UTC ke kunci tabel layanan saat penggantian NRT->SP';

-- ============================================================================
-- Internal ETL (CE-04): Metadata file sumber (menghindari duplikasi SHA-256 64 B per baris)
-- ============================================================================
CREATE TABLE IF NOT EXISTS ingest_source_files (
  source_file text,
  source_file_sha256 text,
  fetched_at_utc timestamp,
  source_id text,
  ingest_run_id text,
  row_count int,
  PRIMARY KEY ((source_file))
) WITH comment = 'Internal ETL (CE-04): metadata provenance per file sumber';
