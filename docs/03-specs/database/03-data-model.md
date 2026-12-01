# 03 — Model Data Logis & Fisik + Spesifikasi CQL (`B-P3-002`)

```yaml
contract: C (Cassandra → Backend), bagian model data & DDL
contract_version: 1.0.0
status: DRAF            # Menunggu verifikasi sintaks cqlsh dan persetujuan G3
owner: R2 (Abi Funn)
consumers: R3 (Zita — repository API), R1 (Lanang — keselarasan writer ETL)
```

> Fase 3 · Draf agen 2026-12-01 · Pemilik: R2 (Abi Funn)
> Input: [02-access-patterns.md](02-access-patterns.md) (`B-P3-001`), [02-canonical-event-contract.md](../data/02-canonical-event-contract.md) (`A-P3-001`), [00-volume-estimates.md](00-volume-estimates.md) (`B-P1-001`).
> Skema DDL normatif: [schema-v1.cql](schema-v1.cql).

---

## 1. Model Data Logis

Model logis menghubungkan **canonical event** (`A-P3-001`) dengan 8 kebutuhan query aplikasi (`Q-01` … `Q-08`) dan 2 kebutuhan internal ETL (`HD-10` & `CE-04`):

```mermaid
erDiagram
  INGEST_SOURCE_FILES ||--o{ DETECTIONS_BY_PROVINCE_DATE : "source_file"
  INGEST_RUNS ||--o{ DETECTIONS_BY_PROVINCE_DATE : "ingest_run_id"
  DETECTIONS_BY_PROVINCE_DATE }o--|| DAILY_PROVINCE_AGGREGATES : "agregasi harian"
  DETECTIONS_BY_PROVINCE_DATE }o--|| TIMELINE_AGGREGATES : "agregasi timeline"
  DETECTIONS_BY_PROVINCE_DATE }o--|| DAILY_FRP_HISTOGRAM : "agregasi FRP"
  DETECTIONS_BY_SOURCE_DATE ||--|| DETECTIONS_BY_PROVINCE_DATE : "indeks NRT->SP (HD-10)"
```

### Pemetaan Tabel ↔ `Q-xx` (Kriteria Penerimaan)

| Tabel | Query / Kebutuhan | Peran |
|---|---|---|
| `metadata_registry` | `Q-01` | Data referensi 38 provinsi + metadata sistem global |
| `daily_province_aggregates` | `Q-02`, `Q-04` | KPI periode & ranking Top-N provinsi |
| `daily_outside_counts` | `Q-02` (`FR-02`) | Jumlah `OUTSIDE` per `(source_acq_date_utc, satellite, confidence_raw)` |
| `timeline_aggregates` | `Q-03` | Seri waktu `DAILY` & `MONTHLY` nasional / per provinsi |
| `detections_by_province_date` | `Q-05` | Detail deteksi `INSIDE` untuk peta interaktif |
| `daily_frp_histogram` | `Q-06` | Histogram distribusi FRP (8 bin tetap) |
| `incomplete_days` | `Q-07` | Daftar tanggal `INCOMPLETE_DAY` (`DQ-12`) |
| `ingest_runs` | `Q-08` | Riwayat run ingest & metrik DQ |
| `detections_by_source_date` | Internal ETL | Peta `(satellite, source_acq_date_utc)` → kunci deteksi untuk penggantian NRT→SP |
| `ingest_source_files` | Internal ETL (`CE-04`) | Metadata provenance per file (`source_file_sha256`, `fetched_at_utc`) |

---

## 2. Model Data Fisik & Keputusan Desain

### 2.1 Keselarasan dengan Canonical Event (`A-P3-001`)
Seluruh 30 field pada `02-canonical-event-contract.md §3` terakomodasi:
- **28 field** disimpan langsung pada `detections_by_province_date`.
- **2 field level file (`source_file_sha256`, `fetched_at_utc`)** dinormalisasi ke tabel `ingest_source_files` dan dirujuk lewat `source_file` (sesuai rekomendasi `CE-04` & `00-volume-estimates.md §3` untuk menghemat ±64 byte/baris).
- Event `region_status = 'OUTSIDE'` **tidak** masuk ke `detections_by_province_date` (`CE-03`, `SEM-02`), melainkan dihitung di `daily_outside_counts` dan `ingest_runs`.

### 2.2 Strategi Partisi, Bucketing & Ukuran
- **Partisi detail (`detections_by_province_date`):** `(province_code, local_date)` tanpa sub-bucketing tambahan karena ukuran terukur p99 hanya `970` baris (±0,39 MB) dan maksimum `13.217` baris (±5,3 MB) — di bawah batas ideal `10 MB` (`02-access-patterns.md §3`).
- **Partisi agregat (`daily_province_aggregates`, `daily_frp_histogram`):** `(local_month)` menjaga jumlah partisi kecil (maks 47 untuk 4 tahun) dengan ukuran maks ≤ 5,7 MB per partisi.
- **Tanpa counter table (`STATUS §2.5`):** Semua tabel agregat memakai tipe `int` absolut hasil hitung ulang per partisi.

### 2.3 Kebijakan TTL & Compaction
- **TTL (`default_time_to_live = 0`):** Tidak ada penghapusan otomatis; seluruh riwayat sejak `2023-01-01` disimpan permanen (`HD-09`). Penggantian NRT→SP (`HD-10`) dilakukan eksplisit oleh ETL memakai `DELETE` per kunci partisi yang ditemukan di `detections_by_source_date`.
- **Compaction:** Menggunakan `SizeTieredCompactionStrategy` (default Cassandra 5.0.9), memadai untuk beban tulis batch/micro-batch dengan volume total < 1 GB.

---

## 3. Contoh Query CQL per `Q-xx` (Prepared Statements)

Seluruh kueri menggunakan prepared statements dan **tanpa `ALLOW FILTERING`**:

```sql
-- Q-01: Metadata & daftar provinsi
SELECT entry_type, entry_key, province_name, local_tz, boundary_version,
       min_date, max_date, data_updated_at, latest_acq_n20_utc, latest_acq_n21_utc, payload_json
FROM metadata_registry
WHERE registry_scope = 'GLOBAL';

-- Q-02 & Q-04: Agregat harian per provinsi (dipanggil per local_month dalam rentang)
SELECT local_date, province_code, satellite, confidence_raw,
       detection_count, veg_detection_count, processing_levels
FROM daily_province_aggregates
WHERE local_month = ? AND local_date >= ? AND local_date <= ?;

-- Q-02 (FR-02): Jumlah OUTSIDE per tahun
SELECT source_acq_date_utc, satellite, confidence_raw, outside_count
FROM daily_outside_counts
WHERE acq_year = ? AND source_acq_date_utc >= ? AND source_acq_date_utc <= ?;

-- Q-03: Timeline (scope_key = 'NATIONAL' atau province_code; granularity = 'DAILY' | 'MONTHLY')
SELECT period_start, satellite, confidence_raw,
       detection_count, veg_detection_count, processing_levels
FROM timeline_aggregates
WHERE scope_key = ? AND granularity = ? AND period_start >= ? AND period_start <= ?;

-- Q-05: Titik deteksi peta per (province_code, local_date) terurut deterministik KEP-05
SELECT detection_id, source_id, processing_level, version_raw, satellite,
       acq_datetime_utc, local_date, local_tz, latitude, longitude,
       province_code, province_name, boundary_version,
       bright_ti4, bright_ti5, frp, confidence_raw, confidence_class, daynight, type
FROM detections_by_province_date
WHERE province_code = ? AND local_date = ?;

-- Q-06: Histogram distribusi FRP (dipanggil per local_month dalam rentang)
SELECT local_date, province_code, satellite, confidence_raw, frp_bin,
       detection_count, veg_detection_count
FROM daily_frp_histogram
WHERE local_month = ? AND local_date >= ? AND local_date <= ?;

-- Q-07: Daftar hari tidak lengkap
SELECT acq_date_utc, satellite, reason_code, source_note
FROM incomplete_days
WHERE acq_year = ? AND acq_date_utc >= ? AND acq_date_utc <= ?;

-- Q-08: Daftar run ingest terbaru
SELECT run_id, started_at_utc, finished_at_utc, mode, source_id, source_scope,
       status, accepted_count, rejected_count, rejected_by_reason, duplicate_count, outside_count
FROM ingest_runs
WHERE run_month = ?
LIMIT ?;
```
