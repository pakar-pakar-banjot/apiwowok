# 02 — Access Pattern Matrix (`B-P3-001`)

```yaml
contract: C (Cassandra → Backend), bagian access patterns
contract_version: 1.0.1
status: DRAF            # Menunggu review silang R3 (C-P3-002) dan persetujuan G3
owner: R2 (Abi Funn)
consumers: R3 (Zita — C-P3-002), R1 (Lanang — validasi kompatibilitas B-P3-001/A-P3-001)
```

> Fase 3 · Draf agen 2026-11-30 · Pemilik: R2 (Abi Funn)
> Input: [01-query-requirements.md](01-query-requirements.md) (`B-P2-001`), [00-volume-estimates.md](00-volume-estimates.md) (`B-P1-001`), [02-canonical-event-contract.md](../data/02-canonical-event-contract.md) (`A-P3-001`), [06-interface-contracts.md](../../10-execution-plan/06-interface-contracts.md) §C.
> Label: [legenda](../../00-discovery/README.md#label-status-informasi).

---

## 1. Prinsip & Batas Desain

1. **Query-driven modeling (`STATUS §2.5`):** Setiap `Q-01` … `Q-08` dipetakan ke **tepat satu** tabel/query utama tanpa `ALLOW FILTERING` dan tanpa full table scan di jalur aplikasi.
2. **Tanpa counter table (`STATUS §2.5`):** Semua tabel agregat menyimpan bilangan bulat absolut (`int` / `bigint`) hasil hitung ulang per partisi (`SEM-00`).
3. **Batas ukuran partisi (`B-P1-001 §4`):** Target ideal **≤ 10 MB** per partisi (dan wajib **≪ 100 MB** sebagai batas keras Cassandra). Estimasi byte per baris event = **±300–400 B** (`ASSUMPTION`, sebelum kompresi), dan baris agregat = **±100–150 B** (`ASSUMPTION`).
4. **Filter aplikasi dalam memori partisi:** Bila satu partisi sudah kecil dan bounded (mis. `≤ 10 MB`), filter tambahan (`satellite`, `confidence_raw`, `exclude_non_veg`) pada tabel non-agregat atau metadata dilakukan di layer repository setelah membaca partisi target — tanpa `ALLOW FILTERING`.

---

## 2. Jawaban Eksplisit Risiko `RC-03` (Dimensi Kunci Agregat)

> **Pertanyaan (`role-b-cassandra-engineering.md`, `06 §C`):** Apakah filter `confidence` (`FR-08`) dan `satellite` (`FR-09`) perlu menjadi dimensi kunci tabel agregat?

**Keputusan: YA, WAJIB.**
- **Alasan:** `FR-08` (`confidence_raw` ∈ `{l, n, h}`) dan `FR-09` (`satellite` ∈ `{N20, N21}`) adalah **filter global** (`FR-G6`) yang berlaku seragam di semua panel agregat (`Q-02`, `Q-03`, `Q-04`, `Q-06`). Tanpa memasukkan kedua kolom tersebut ke dalam clustering key tabel agregat, Cassandra tidak dapat melayani filter tersebut tanpa memindai tabel detail (`2.233.114` baris, melanggar `NFR-03` p95 ≤ 500 ms) atau memakai `ALLOW FILTERING`.
- **Dampak kardinalitas:** Maksimal `2 (satellite) × 3 (confidence_raw) = 6×` jumlah baris agregat dasar (`VERIFIED` dari `00-volume-estimates.md §3`). Untuk tabel harian per provinsi, total baris tetap sangat kecil (`±324 ribu` baris untuk 47 bulan penuh) sehingga aman dan tetap cepat di-rebuild.
- **Penanganan `FR-10` (`exclude_non_veg`, `Should`, SP-only per `SEM-05`):** Tidak dimasukkan ke primary key. Sebagai gantinya, setiap baris agregat menyimpan dua kolom nilai absolut: `detection_count` (semua tipe, `SEM-00`) dan `veg_detection_count` (khusus `type = 0` pada data SP). Repository memilih kolom yang dijumlahkan sesuai parameter `exclude_non_veg`, dengan nol partisi tambahan dan nol `ALLOW FILTERING`.

---

## 3. Matriks Access Pattern (`Q-01` … `Q-08`)

| ID | Query & Endpoint Kontrak D | Tabel Target | Partition Key (`K`) | Clustering Key (`C`) | Pola Query CQL (tanpa `ALLOW FILTERING`) | Partisi Dibaca per Request | Baris/Partisi (p99 / Maks) | Ukuran Partisi (p99 / Maks) | Status Batas (≤ 10 MB) |
|---|---|---|---|---|---|---|---|---|---|
| `Q-01` | Metadata sistem, 38 provinsi & rentang tersedia, status per sumber (`/meta`, `/ready`, `/pipeline/status`, CR-08) | `metadata_registry` | `(registry_scope)` | `(entry_type ASC, entry_key ASC)` | `SELECT * FROM metadata_registry WHERE registry_scope = 'GLOBAL'` | **1** | 39 / < 50 (`VERIFIED`) | ±6 KB / < 15 KB (`ASSUMPTION`) | ✅ Aman |
| `Q-02` | Ringkasan KPI periode & provinsi aktif (`/summary`, `/provinces/{code}`) | `daily_province_aggregates` | `(local_month)` | `(local_date ASC, province_code ASC, satellite ASC, confidence_raw ASC)` | `SELECT ... FROM daily_province_aggregates WHERE local_month = ? AND local_date >= ? AND local_date <= ?` (per bulan di rentang) | **1–2** (default 30 hari); maks 47 (4 tahun) | ~3.500 / 7.068 (`VERIFIED` max: `31×38×6`) | ±0,5 MB / ±1,1 MB (`ASSUMPTION`) | ✅ Aman |
| `Q-03` | Timeline harian / bulanan, nasional atau per provinsi (`/timeline`) | `timeline_aggregates` | `(scope_key, granularity)` | `(period_start ASC, satellite ASC, confidence_raw ASC)` | `SELECT ... FROM timeline_aggregates WHERE scope_key = ? AND granularity = ? AND period_start >= ? AND period_start <= ?` | **1** | Harian: 8.514 (`1.419×6`); Bulanan: 282 (`47×6`) (`VERIFIED`) | Harian: ±1,3 MB; Bulanan: ±45 KB (`ASSUMPTION`) | ✅ Aman |
| `Q-04` | Ranking Top-N provinsi (`/provinces/ranking`) | `daily_province_aggregates` | `(local_month)` | `(local_date ASC, province_code ASC, satellite ASC, confidence_raw ASC)` | `SELECT ... FROM daily_province_aggregates WHERE local_month = ? AND local_date >= ? AND local_date <= ?` (agregasi & sort di app) | **1–2** (default 30 hari); maks 47 (4 tahun) | ~3.500 / 7.068 (`VERIFIED`) | ±0,5 MB / ±1,1 MB (`ASSUMPTION`) | ✅ Aman |
| `Q-05` | Titik deteksi peta per provinsi, maks 7 hari (`/detections`) | `detections_by_province_date` | `(province_code, local_date)` | `(frp DESC, acq_datetime_utc DESC, detection_id ASC)` | `SELECT ... FROM detections_by_province_date WHERE province_code = ? AND local_date = ?` (loop `N ≤ 7` hari, filter `S`/`C`/`type` & `limit` di repo) | **1–7** (`NFR-08`) | p99: **970** · Maks: **13.217** (`VERIFIED`) | p99: **±0,39 MB** · Maks: **±5,3 MB** (`ASSUMPTION`) | ✅ Aman |
| `Q-06` | Histogram distribusi FRP (`/frp/distribution`, `Should`) | `daily_frp_histogram` | `(local_month)` | `(local_date ASC, province_code ASC, satellite ASC, confidence_raw ASC, frp_bin ASC)` | `SELECT ... FROM daily_frp_histogram WHERE local_month = ? AND local_date >= ? AND local_date <= ?` | **1–2** (default 30 hari); maks 47 | ~28.000 / 56.544 (`8 bin × 7.068`, `ASSUMPTION`) | ±2,8 MB / ±5,7 MB (`ASSUMPTION`) | ✅ Aman |
| `Q-07` | Daftar hari tidak lengkap `INCOMPLETE_DAY` (`/timeline`, `/summary`, `/meta`) | `incomplete_days` | `(acq_year)` | `(acq_date_utc ASC, satellite ASC)` | `SELECT * FROM incomplete_days WHERE acq_year = ?` (loop tahun di rentang) | **1–4** | < 15 / < 50 (`VERIFIED`) | < 3 KB (`ASSUMPTION`) | ✅ Aman |
| `Q-08` | Status pipeline & daftar run ingest terbaru (`/pipeline/status`, `/ready`) | `ingest_runs` | `(run_month)` | `(started_at_utc DESC, run_id ASC)` | `SELECT * FROM ingest_runs WHERE run_month = ? LIMIT ?` | **1–2** | ~2.976 (`15m poll/bln`, `ASSUMPTION`) | ±1,5 MB (`ASSUMPTION`) | ✅ Aman |

---

## 4. Catatan Desain per Query & Penyelarasan Kontrak

### 4.1 `Q-01` — `metadata_registry`
- Menyimpan 38 entri `entry_type = 'PROVINCE'` (kode BIG, nama `WADMPR`, `local_tz`, `boundary_version`) dan 1 entri `entry_type = 'SYSTEM'` (`min_date`, `max_date`, `data_updated_at`, `latest_acq_n20_utc`, `latest_acq_n21_utc`, `boundary_version`, atribusi).
- Nilai `registry_scope = 'GLOBAL'` menjaga seluruh metadata dalam 1 partisi (< 15 KB) dan 1 query tunggal.

### 4.2 `Q-02` & `Q-04` — `daily_province_aggregates` & `OUTSIDE` (`FR-02`)
- `local_month` berformat `YYYY-MM` (dari `local_date`).
- Untuk `Q-02` (ringkasan nasional/provinsi) dan `Q-04` (ranking 38 provinsi), repository menjumlahkan `detection_count` (atau `veg_detection_count` bila `exclude_non_veg = true`) per `province_code` dan per `confidence_raw`, lalu mengurutkan `DESC` dengan tie-break `province_code ASC` (`AC-06.3`).
- **Jumlah `OUTSIDE` (`FR-02`):** Sesuai `SEM-02` dan `CE-03`, deteksi `OUTSIDE` tidak masuk ke tabel layanan deteksi maupun ranking. Jumlah `OUTSIDE` per `(source_acq_date_utc, satellite, confidence_raw)` dicatat oleh ETL ke tabel ringan **`daily_outside_counts`** (partition key `(acq_year)`, clustering key `(source_acq_date_utc ASC, satellite ASC, confidence_raw ASC)`, < 2.200 baris/tahun, < 250 KB) untuk dibaca bersama `Q-02` pada endpoint `/summary`.

### 4.3 `Q-03` — `timeline_aggregates`
- `scope_key` bernilai `'NATIONAL'` atau `province_code` (38 kode BIG).
- `granularity` bernilai `'DAILY'` (`period_start` = `YYYY-MM-DD`) atau `'MONTHLY'` (`period_start` = `YYYY-MM-01`).
- Mengembalikan deret waktu untuk seluruh rentang 47 bulan hanya dalam **1 partisi tunggal** (±1,3 MB untuk harian nasional).

### 4.4 `Q-05` — `detections_by_province_date` & Pemotongan Deterministik (`KEP-05`)
- Clustering key `(frp DESC, acq_datetime_utc DESC, detection_id ASC)` langsung menyelaraskan urutan fisik Cassandra dengan aturan pemotongan deterministik `KEP-05` / `SEM-12`.
- Karena ukuran partisi maksimal terukur hanya **13.217 baris (±5,3 MB)** dan p99 hanya **970 baris (±0,39 MB)**, tidak diperlukan sub-bucketing tambahan pada kunci partisi.
- Repository memanggil query per `local_date` dalam rentang `≤ 7` hari (`NFR-08`), menyaring `satellite`, `confidence_raw`, dan opsional `type = 0` di memori, menggabungkan lalu memotong deterministik hingga `limit` (`2.000` default, `5.000` maks per `NFR-06`). Nilai `total_count` untuk notice `truncated=true` (`FR-03`) diambil dari `Q-02` (menggunakan `veg_detection_count` bila `exclude_non_veg = true`).

### 4.5 `Q-06` — `daily_frp_histogram` (Batas Bin FRP, `Should`)
- Menggunakan **8 bin tetap** (`RECOMMENDATION`, diselaraskan dengan `D-P3-001`, satuan MW): `[0, 5)`, `[5, 10)`, `[10, 20)`, `[20, 50)`, `[50, 100)`, `[100, 200)`, `[200, 500)`, `[500, +∞)`.
- `frp_bin` disimpan sebagai kode/label terurut (`01_0-5`, `02_5-10`, …, `08_500+`) agar urutan clustering `ASC` langsung sesuai urutan bin.

---

## 5. Access Pattern Internal ETL (Non-Aplikasi)

Untuk memenuhi `HD-10` dan `SEM-06` (penggantian NRT → SP per `(satellite, source_acq_date_utc)`, di mana 1 tanggal UTC dapat memengaruhi 2 `local_date` per `SEM-03` butir 6), ETL memerlukan dua akses internal (bukan `Q-xx` aplikasi):

| Keperluan ETL | Tabel Target | Partition Key | Clustering Key | Ukuran Partisi Maks |
|---|---|---|---|---|
| Penggantian NRT → SP & rekonsiliasi per tanggal UTC | `detections_by_source_date` | `(satellite, source_acq_date_utc)` | `(detection_id ASC)` | ±7.831–12.000 baris (±3–4,8 MB, `VERIFIED`/`ASSUMPTION`) ✅ |
| Penyimpanan metadata file sumber (`CE-04` catatan B-P3-002) | `ingest_source_files` | `(source_file)` | `—` | 1 baris per file (< 1 KB) ✅ |

---

## 6. Konsistensi & Prepared Statements (`STATUS §2.5`)

- **Prepared statements:** Wajib untuk seluruh query `Q-01` … `Q-08` dan penulisan ETL.
- **Consistency level:**
  - **Dev single-node (`RF=1`):** `LOCAL_ONE` untuk baca dan tulis.
  - **Klaster 3 node (`RF=3`, eksperimen `B-P7-003`):** `LOCAL_QUORUM` untuk baca dan tulis agar read-after-write konsisten.
- **Konfirmasi kontrak `A-P3-001` (`CE-01`, `CE-03`, `CE-04`):** Seluruh kolom di `02-canonical-event-contract.md §3` kompatibel dengan desain partisi di atas. Rincian tipe CQL final dan DDL `CREATE TABLE` didefinisikan pada `B-P3-002`.
