# 03 — Model Data Logis & Fisik + Spesifikasi CQL (`B-P3-002`)

```yaml
contract: C (Cassandra → Backend), bagian model data & DDL
contract_version: 1.0.0
status: DRAF            # Sintaks CQL terverifikasi cqlsh di container dev; menunggu persetujuan G3
owner: R2 (Abi Funn)
consumers: R3 (Zita — repository API), R1 (Lanang — keselarasan writer ETL)
```

> Fase 3 · Draf agen 2026-12-01 · Pemilik: R2 (Abi Funn)
> Input: [02-access-patterns.md](02-access-patterns.md) (`B-P3-001`), [02-canonical-event-contract.md](../data/02-canonical-event-contract.md) (`A-P3-001`), [03-etl-spec.md](../data/03-etl-spec.md) (`A-P3-002`), [00-volume-estimates.md](00-volume-estimates.md) (`B-P1-001`).
> Skema DDL normatif: [schema-v1.cql](schema-v1.cql).

---

## 1. Model Data Logis

Model logis menghubungkan **canonical event** (`A-P3-001`), run log & status ETL (`A-P3-002`), dan 8 kebutuhan query aplikasi (`Q-01` … `Q-08`):

```mermaid
erDiagram
  INGEST_SOURCE_FILES ||--o{ DETECTIONS_BY_PROVINCE_DATE : "source_file"
  INGEST_RUNS ||--o{ DETECTIONS_BY_PROVINCE_DATE : "ingest_run_id"
  DETECTIONS_BY_PROVINCE_DATE }o--|| DAILY_PROVINCE_AGGREGATES : "agregasi harian"
  DETECTIONS_BY_PROVINCE_DATE }o--|| TIMELINE_AGGREGATES : "agregasi timeline"
  DETECTIONS_BY_PROVINCE_DATE }o--|| DAILY_FRP_HISTOGRAM : "agregasi FRP"
  DETECTIONS_BY_SOURCE_DATE ||--|| DETECTIONS_BY_PROVINCE_DATE : "indeks NRT->SP & FRP (HD-10)"
```

### Pemetaan Tabel ↔ `Q-xx` & Kebutuhan Writer (`A-P3-002`)

| Tabel | Query / Kebutuhan | Peran |
|---|---|---|
| `metadata_registry` | `Q-01`, `upsert_source_status`, `/pipeline/status` | 38 provinsi (`entry_type='PROVINCE'`, `entry_key=province_code`), 4 status sumber (`entry_type='SOURCE'`, `entry_key=source_id`: `available_from`, `sp_end_date`, `last_poll_at_utc`, `last_success_at_utc`, `consecutive_failures`, `state`, `latest_acq_datetime_utc`), dan 1 ringkasan (`entry_type='SYSTEM'`, `entry_key='GLOBAL'`) dalam partisi `GLOBAL`. *(Lihat catatan §2.2 untuk sumber & penurunan `available_from`/`sp_end_date`.)* |
| `daily_province_aggregates` | `Q-02`, `Q-04` | KPI periode & ranking Top-N provinsi |
| `daily_outside_counts` | `Q-02` (`FR-02`) | Jumlah `OUTSIDE` per `(source_acq_date_utc, satellite, confidence_raw)` |
| `timeline_aggregates` | `Q-03` | Seri waktu `DAILY` & `MONTHLY` nasional / per provinsi |
| `detections_by_province_date` | `Q-05` | Detail deteksi `INSIDE` untuk peta interaktif |
| `daily_frp_histogram` | `Q-06` | Histogram distribusi FRP (8 bin tetap) |
| `incomplete_days` | `Q-07`, `upsert_coverage` | Status `COMPLETE` / `INCOMPLETE_DAY` / `OPEN` per `(acq_year, acq_date_utc, satellite)` |
| `ingest_runs` | `Q-08`, `record_run` | Riwayat run ingest & metrik DQ selaras `A-P3-002 §8`. `run_month` (`YYYY-MM` UTC) & `started_at_utc` diambil dari record run (bukan waktu tulis) agar retry `S8` tetap upsert ke baris yang sama |
| `detections_by_source_date` | Internal ETL | Peta `(satellite, source_acq_date_utc, detection_id)` → primary key lengkap tabel detail |
| `ingest_source_files` | Internal ETL (`CE-04`) | Metadata provenance per file (`source_file_sha256`, `fetched_at_utc`) |

---

## 2. Model Data Fisik & Keputusan Desain

### 2.1 Konfirmasi Kontrak `A-P3-001` (Persetujuan R2)
Dengan ini R2 (Abi Funn) mengonfirmasi dan menyetujui poin kontrak `02-canonical-event-contract.md`:
- **`CE-01` (Disetujui R2):** `detection_id` menggunakan SHA-256 hex 64 karakter (`text`).
- **`CE-03` (Disetujui R2):** Event `region_status = 'OUTSIDE'` tidak dikirim ke tabel layanan detail; jumlahnya disimpan per tanggal UTC di `daily_outside_counts` dan per run di `ingest_runs`.
- **`CE-04` (Disetujui R2):** Pemisahan field *isi* vs field *muat*, dengan `source_file_sha256` dan `fetched_at_utc` dinormalisasi ke tabel `ingest_source_files` (dirujuk lewat `source_file`) untuk menghemat ±64 B/baris.
- **Tipe CQL `§3` (Dikonfirmasi R2):** Seluruh tipe CQL yang diusulkan di `02-canonical-event-contract.md §3` dikonfirmasi dan sesuai dengan `schema-v1.cql`.

### 2.2 Strategi Partisi, Bucketing & Ukuran
- **Partisi detail (`detections_by_province_date`):** `(province_code, local_date)` tanpa sub-bucketing tambahan karena ukuran terukur p99 hanya `970` baris (±0,39 MB) dan maksimum `13.217` baris (±5,3 MB) — di bawah batas ideal `10 MB` (`02-access-patterns.md §3`).
- **Partisi agregat (`daily_province_aggregates`, `daily_frp_histogram`):** `(local_month)` menjaga jumlah partisi kecil (maks 47 untuk 4 tahun) dengan ukuran maks ≤ 5,7 MB per partisi.
- **Status kelengkapan (`incomplete_days` / `upsert_coverage`):** Menyimpan status `COMPLETE`, `INCOMPLETE_DAY`, dan `OPEN` per `(acq_year, acq_date_utc, satellite)` (~730 baris/tahun/partisi, < 50 KB). Untuk `Q-07`, repository menyaring `status = 'INCOMPLETE_DAY'` di memori partisi tanpa `ALLOW FILTERING`.
- **Catatan `daily_outside_counts` & metode writer (`upsert_outside_counts`):**
  - Karena `upsert_events` tidak menerima event `OUTSIDE` (`CE-03`, `KEP-02`) dan `A-P3-002 §13` belum memiliki metode penulis untuk tabel ini, R2 mengusulkan penambahan metode writer idempoten **`upsert_outside_counts(records)`** dengan kunci `(source_acq_date_utc, satellite, confidence_raw)` serta nilai absolut `outside_count` dan `veg_outside_count` (khusus `type = 0` pada SP, mendukung filter `exclude_non_veg=true` di `/summary`) per tanggal UTC (permintaan antarmuka & konfirmasi ke R1/Lanang untuk `A-P3-002 §13` / `B-P5-002`, serta dirinci di `B-P3-003`).
  - Nilainya dihitung ulang per tanggal UTC langsung dari file/raw zone (`data/firms/raw/`), **bukan** dengan menjumlahkan `ingest_runs.outside_count` (karena poll NRT `DAY_RANGE=2` yang tumpang tindih akan menyebabkan penghitungan ganda) dan **tidak dapat di-rebuild dari Cassandra** (`CE-03`).
  - Kunci waktunya adalah `source_acq_date_utc` (karena titik `OUTSIDE` tidak memiliki provinsi/zona waktu lokal, `SEM-03`), sedangkan `Q-02` menyaring deteksi `INSIDE` berdasarkan `local_date`.
- **Sumber & penurunan `available_from` dan `sp_end_date` (`metadata_registry`, `entry_type='SOURCE'`):**
  - *Siapa yang menulis:* `available_from` dan `sp_end_date` **tidak** dikirim oleh `upsert_source_status` (`A-P3-002 §8`). Keduanya ditulis oleh skrip seed/konfigurasi awal (`B-P5-001` / `B-P5-002`) berdasarkan `data_availability` / `STATUS §4`, dan `sp_end_date` diperbarui saat backfill atau penggantian SP memperluas rentang SP.
  - *Cara menurunkan `Meta.satellites[]` per satelit (untuk R3):* Dari 4 baris `SOURCE` (`VIIRS_NOAA20_SP`, `VIIRS_NOAA20_NRT`, `VIIRS_NOAA21_SP`, `VIIRS_NOAA21_NRT`), nilai per satelit (`N20` / `N21`) diturunkan dengan: `available_from` = `min(available_from)` lintas baris `_SP` dan `_NRT` milik satelit tersebut (`2023-01-01` untuk `N20`, `2023-03-01` untuk `N21`), dan `sp_end_date` = `sp_end_date` pada baris `_SP` milik satelit tersebut.
- **Tanpa counter table (`STATUS §2.5`):** Semua tabel agregat memakai tipe `int` absolut hasil hitung ulang per partisi.

### 2.3 Kebijakan TTL, Penggantian NRT→SP, dan Upsert Idempoten
- **TTL (`default_time_to_live = 0`):** Tidak ada penghapusan otomatis; seluruh riwayat sejak `2023-01-01` disimpan permanen (`HD-09`).
- **Penggantian NRT→SP (`HD-10` — *Row Delete*, BUKAN *Partition Delete*):**
  Satu partisi `(province_code, local_date)` pada `detections_by_province_date` memuat data dari **kedua satelit** dan hingga **dua tanggal UTC** (`SEM-03` butir 6). Oleh karena itu, **dilarang** melakukan *partition delete*. Penggantian NRT→SP wajib dilakukan dengan **row delete** menggunakan primary key lengkap `(province_code, local_date, frp, acq_datetime_utc, detection_id)` yang dibaca dari `detections_by_source_date` untuk `(satellite, source_acq_date_utc)` target, lalu menghapus baris tersebut dari `detections_by_source_date` sebelum memuat ulang data SP.
- **Menjaga idempotensi `upsert_events` saat kunci deteksi berubah (`DQ-08` / `KEP-05`):**
  Karena kunci partisi/clustering `detections_by_province_date` memuat `(province_code, local_date, frp, acq_datetime_utc)` sedangkan `detection_id` hanya bergantung pada `(processing_level, satellite, acq_datetime_utc, lat, lon)` (`A-P3-001 §4`), pemrosesan ulang dapat mengubah salah satu field kunci tersebut. Untuk mencegah baris ganda:
  1. Writer (`B-P5-002`) membaca **satu partisi penuh** `(satellite, source_acq_date_utc)` dari `detections_by_source_date` sekaligus ke memori (≤ 12.000 baris/hari), bukan query per event.
  2. Untuk setiap event `INSIDE` yang masuk: bandingkan **seluruh kunci tersimpan** `(province_code, local_date, frp, acq_datetime_utc)` di indeks. Jika `detection_id` sudah ada dan **salah satu** field kunci tersebut berubah, writer menjalankan **row delete** pada `detections_by_province_date` memakai kunci lama sebelum menulis baris baru.
  3. Sesuai `CE-03` (pipeline tidak mengirim event `OUTSIDE` ke `upsert_events`) dan `ETL-09` (muat ditolak bila `boundary_version` berganti), perpindahan status `INSIDE → OUTSIDE` akibat penggantian `boundary_version` **tidak** ditangani lewat `upsert_events`, melainkan lewat **rebuild penuh** (`B-P3-003`).
- **Urutan tulis & pemulihan penulisan lintas partisi (non-atomik):**
  `detections_by_province_date` dan `detections_by_source_date` berada di partisi berbeda sehingga tidak bisa digabung dalam satu `LOGGED/UNLOGGED BATCH` (`06 §B` aturan 3).
  - *Urutan tulis:* (1) cek & hapus baris lama di `detections_by_province_date` bila salah satu field kunci berubah; (2) upsert ke `detections_by_province_date`; (3) upsert ke `detections_by_source_date`.
  - *Pemulihan kegagalan parsial & risiko orphan row:* Checkpoint ETL hanya maju di tahap `S8` setelah writer sukses (`03-etl-spec.md §S7–S8`), sehingga re-run melengkapi penulisan tertunda. Namun, bila crash terjadi setelah menulis nilai kunci baru dan sebelum memperbarui indeks lalu poll berikutnya membawa nilai kunci berbeda lagi, baris sebelumnya dapat tertinggal sebagai *orphan* karena indeks masih menunjuk kunci awal. Untuk menanganinya: (a) penggantian NRT→SP dapat memindai partisi `(province_code, local_date)` terdampak (maks 38 provinsi × 2 hari, masing-masing ≤ 13 ribu baris, filter `satellite`/`source_acq_date_utc` di aplikasi tanpa `ALLOW FILTERING`); dan (b) cek konsistensi jumlah baris `detections_by_source_date` vs `detections_by_province_date` ditambahkan pada `B-P5-002` / `B-P3-003`.
- **Compaction:** Menggunakan `SizeTieredCompactionStrategy` (default Cassandra 5.0.9), memadai untuk beban tulis batch/micro-batch dengan volume total < 1 GB.

---

## 3. Contoh Query CQL per `Q-xx` (Prepared Statements)

Seluruh kueri menggunakan prepared statements dan **tanpa `ALLOW FILTERING`**:

```sql
-- Q-01 & /pipeline/status: Metadata, 38 provinsi, dan status 4 source
SELECT entry_type, entry_key, province_name, local_tz, boundary_version,
       min_date, max_date, available_from, sp_end_date, data_updated_at,
       last_poll_at_utc, last_success_at_utc, consecutive_failures, state,
       latest_acq_datetime_utc, latest_acq_n20_utc, latest_acq_n21_utc, payload_json
FROM metadata_registry
WHERE registry_scope = 'GLOBAL';

-- Q-02 & Q-04: Agregat harian per provinsi (dipanggil per local_month dalam rentang)
SELECT local_date, province_code, satellite, confidence_raw,
       detection_count, veg_detection_count, processing_levels
FROM daily_province_aggregates
WHERE local_month = ? AND local_date >= ? AND local_date <= ?;

-- Q-02 (FR-02): Jumlah OUTSIDE per tahun (berbasis source_acq_date_utc)
SELECT source_acq_date_utc, satellite, confidence_raw, outside_count, veg_outside_count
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
       bright_ti4, bright_ti5, frp, confidence_raw, confidence_class, daynight, type, dq_flags
FROM detections_by_province_date
WHERE province_code = ? AND local_date = ?;

-- Q-06: Histogram distribusi FRP (dipanggil per local_month dalam rentang)
SELECT local_date, province_code, satellite, confidence_raw, frp_bin,
       detection_count, veg_detection_count
FROM daily_frp_histogram
WHERE local_month = ? AND local_date >= ? AND local_date <= ?;

-- Q-07: Daftar hari tidak lengkap (repository menyaring status = 'INCOMPLETE_DAY')
SELECT acq_date_utc, satellite, status, reason_code, source_note
FROM incomplete_days
WHERE acq_year = ? AND acq_date_utc >= ? AND acq_date_utc <= ?;

-- Q-08: Daftar run ingest terbaru (selaras A-P3-002 §8)
SELECT run_id, started_at_utc, finished_at_utc, mode, source_id, processing_level, satellite,
       window_start, window_days, status, failed_stage, error_code, error_detail,
       warnings, fetched_from, tx_cost, source_file, source_file_sha256,
       rows_read, events_loaded, outside_count, rejected_count, rejected_by_reason,
       duplicate_rows, duplicate_conflicts, latest_acq_datetime_utc,
       boundary_version, pipeline_version
FROM ingest_runs
WHERE run_month = ?
LIMIT ?;
```
