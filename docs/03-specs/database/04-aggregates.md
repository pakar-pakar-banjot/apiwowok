# 04 — Strategi Read Model / Agregat & Rebuild (`B-P3-003`)

```yaml
contract: C (Cassandra → Backend), bagian strategi agregat & rebuild
contract_version: 1.0.0
status: DRAF            # Menunggu persetujuan G3
owner: R2 (Abi Funn)
consumers: R2 (B-P5-003 — implementasi rebuild), R1 (A-P5 — pemanggilan S7), R3 (konsistensi angka API)
```

> Fase 3 · Draf agen 2026-12-05 · Pemilik: R2 (Abi Funn)
> Input: [03-data-model.md](03-data-model.md) (`B-P3-002`), [schema-v1.cql](schema-v1.cql), [03-etl-spec.md](../data/03-etl-spec.md) (`A-P3-002`), [01-data-semantics.md](../data/01-data-semantics.md) (`SEM-00`).

---

## 1. Prinsip & Invarian (`SEM-00`, `STATUS §2.5`)

1. **Nilai absolut, bukan increment:** Seluruh tabel agregat menyimpan bilangan bulat absolut (`int`) hasil hitung ulang dari data sumber. Tidak ada `COUNTER` table dan tidak ada operasi `count + delta`.
2. **Idempotensi penuh:** Menjalankan ulang `recompute_aggregates` atau `rebuild` pada himpunan data yang sama menghasilkan nilai tabel agregat yang **100% identik**.
3. **Invarian konsistensi (`SEM-00`):** Untuk setiap filter `(satellite, confidence_raw, local_date)` yang sama:
   - `SUM(daily_province_aggregates.detection_count)` == `COUNT(detections_by_province_date)`
   - `SUM(timeline_aggregates[NATIONAL, DAILY])` == `SUM(timeline_aggregates[NATIONAL, MONTHLY])` == `SUM(daily_province_aggregates)`
   - `SUM(daily_frp_histogram.detection_count)` == `SUM(daily_province_aggregates.detection_count)`

---

## 2. Granularitas & Tabel Agregat

| Tabel | Granularitas | Partition Key | Clustering Key | Sumber Hitung |
|---|---|---|---|---|
| `daily_province_aggregates` | Per `(local_date, province_code, satellite, confidence_raw)` | `(local_month)` | `(local_date, province_code, satellite, confidence_raw)` | `detections_by_province_date` |
| `timeline_aggregates` (`DAILY`) | Per `(scope_key, period_start=local_date, satellite, confidence_raw)` | `(scope_key, 'DAILY')` | `(period_start, satellite, confidence_raw)` | `daily_province_aggregates` |
| `timeline_aggregates` (`MONTHLY`) | Per `(scope_key, period_start=YYYY-MM-01, satellite, confidence_raw)` | `(scope_key, 'MONTHLY')` | `(period_start, satellite, confidence_raw)` | `daily_province_aggregates` |
| `daily_frp_histogram` | Per `(local_date, province_code, satellite, confidence_raw, frp_bin)` | `(local_month)` | `(local_date, province_code, satellite, confidence_raw, frp_bin)` | `detections_by_province_date` |
| `daily_outside_counts` | Per `(source_acq_date_utc, satellite, confidence_raw)` | `(acq_year)` | `(source_acq_date_utc, satellite, confidence_raw)` | Raw zone / hasil `S6` (`upsert_outside_counts`) |

Semua baris agregat `INSIDE` menyimpan dua kolom absolut (`RC-03` & `FR-10`):
- `detection_count`: jumlah seluruh deteksi (`SEM-00`).
- `veg_detection_count`: jumlah deteksi dengan `processing_level = 'SP'` dan `type = 0` (`SEM-05`).

---

## 3. Pemicu Hitung Ulang (Incremental & Backfill — `S7`)

### 3.1 Pemicu
1. **Setiap selesai `upsert_events` pada tahap `S7` (`03-etl-spec.md §3`):** ETL memanggil `recompute_aggregates(satellite, local_dates)` untuk jendela `local_date ∈ [DATE, DATE + N + 1]` (ditambah `+1` hari karena konversi UTC ke WIT/WITA/WIB dapat menggeser tanggal lokal maksimal +1 hari per `SEM-03` butir 6).
2. **Setelah penggantian NRT→SP (`HD-10`):** Setelah baris NRT dihapus dan baris SP dimuat untuk `(satellite, source_acq_date_utc)`, `recompute_aggregates` dipanggil untuk `local_date ∈ [D, D + 1]`.
3. **Untuk `OUTSIDE` (`FR-02`):** Pipeline memanggil `upsert_outside_counts(records)` per `(source_acq_date_utc, satellite, confidence_raw)` dengan nilai absolut dari file unit/raw zone, **bukan** menjumlahkan `ingest_runs.outside_count`.

### 3.2 Prosedur `recompute_aggregates(satellite, local_dates)`
Untuk setiap `local_date` dalam `local_dates`:
1. **Baca detail:** Iterasi 38 `province_code` BIG pada `detections_by_province_date WHERE province_code = ? AND local_date = ?` (tanpa `ALLOW FILTERING`; p99 ≤ 970 baris/partisi, maks 13.217 baris) dan saring `satellite` target di memori.
2. **Hitung nilai absolut:** Kelompokkan per `(province_code, confidence_raw)`:
   - Hitung `detection_count`, `veg_detection_count`, dan `processing_levels`.
   - Petakan tiap `frp` ke 8 bin tetap (`01_0-5` … `08_500+` MW per `02-access-patterns.md §4.5`) untuk `daily_frp_histogram`.
3. **Upsert & hapus sisa nol (*zero-row cleanup*):**
   - Tulis seluruh kombinasi `(province_code, confidence_raw)` yang memiliki `count > 0` ke `daily_province_aggregates` dan `daily_frp_histogram`.
   - Baca kunci existing pada `daily_province_aggregates` dan `daily_frp_histogram` untuk `(local_month, local_date)` dan `satellite` target; **hapus baris** yang sebelumnya ada tetapi kini bernilai `0` (penting saat NRT→SP menurunkan atau mengosongkan jumlah deteksi pada hari tersebut).
4. **Perbarui `timeline_aggregates`:**
   - **`DAILY`:** Untuk `scope_key = 'NATIONAL'` dan setiap `province_code` yang terdampak pada `local_date`, jumlahkan langsung dari hasil langkah 2 (`count > 0`, atau hapus baris `DAILY` bila kini 0).
   - **`MONTHLY`:** Untuk `local_month` milik `local_date` (dan `local_month` sebelumnya bila jendela melintasi batas bulan), baca partisi `daily_province_aggregates WHERE local_month = ?` (maks 7.068 baris, ≤ 1,1 MB) dan hitung ulang baris `MONTHLY` (`period_start = YYYY-MM-01`) untuk `'NATIONAL'` serta setiap `province_code` pada `satellite` target.
5. **Perbarui ringkasan sistem:** Perbarui `min_date`, `max_date`, dan `data_updated_at` pada baris `entry_type='SYSTEM'` di `metadata_registry`.

---

## 4. Prosedur Rebuild Penuh (`full_rebuild`)

### 4.1 Pemicu Rebuild Penuh
1. **Penggantian `boundary_version` (`ETL-09`):** Mengubah batas provinsi dapat memindahkan titik antarprovinsi atau `INSIDE ↔ OUTSIDE`.
2. **Perubahan aturan agregasi / bin FRP:** Mis. perubahan definisi `frp_bin` atau filter `SEM-xx`.
3. **Deteksi inkonsistensi / pemulihan insiden:** Jumlah baris `detections_by_source_date != detections_by_province_date` (`03-data-model.md §2.3`), atau `SUM(aggregates) != COUNT(detail)`.

### 4.2 Prosedur A — Rebuild Agregat dari Cassandra (tanpa perubahan `boundary_version`)
1. *(Opsional, wajib persetujuan eksplisit manusia per `STATUS §2.4`)*: `TRUNCATE` `daily_province_aggregates`, `timeline_aggregates`, dan `daily_frp_histogram`. Jika tanpa `TRUNCATE`, langkah 3.2 butir 3 otomatis menghapus baris nol yang tersisa.
2. Kumpulkan seluruh `local_date` aktif dari `2023-01-01` hingga `max_date` (atau daftar tanggal dari `metadata_registry`).
3. Jalankan `recompute_aggregates(satellite, all_local_dates)` untuk `N20` dan `N21` secara berurutan (per bulan agar `MONTHLY` hanya dihitung sekali per bulan).
4. Jalankan **cek konsistensi** (§5).

### 4.3 Prosedur B — Rebuild Penuh dari Raw Zone (`boundary_version` berubah atau rebuild `daily_outside_counts`)
Karena event `OUTSIDE` tidak disimpan di Cassandra (`CE-03`) dan `boundary_version` menentukan `province_code` & `local_date`:
1. Dengan **persetujuan manusia** (`STATUS §2.4`), bersihkan tabel layanan & agregat (atau jalankan pada keyspace baru).
2. Jalankan pipeline mode `backfill --force` dari `data/firms/raw/` untuk seluruh rentang `2023-01-01 … today` (`N20` dan `N21`), yang otomatis mengisi ulang `detections_by_province_date`, `detections_by_source_date`, `daily_outside_counts` (lewat `upsert_outside_counts`), `incomplete_days`, serta seluruh tabel agregat.

---

## 5. Verifikasi & Uji Wajib (`B-P5-003` & Kriteria Penerimaan)

| Uji | Cara Verifikasi | Kriteria Lulus |
|---|---|---|
| **Idempotensi re-run** | Jalankan `recompute_aggregates` 2× berturut-turut pada data sampel yang sama | Seluruh baris & checksum nilai di `daily_province_aggregates`, `timeline_aggregates`, `daily_frp_histogram` identik (selisih 0) |
| **Invarian `SEM-00`** | Bandingkan `SUM(detection_count)` agregat vs `COUNT(*)` di `detections_by_province_date` | Selisih = `0` untuk semua kombinasi `(satellite, confidence_raw)` |
| **Pembersihan baris nol** | Simulasikan NRT→SP yang menurunkan deteksi satu provinsi pada tanggal `D` menjadi `0` | Baris agregat provinsi tersebut pada tanggal `D` terhapus (tidak tertinggal angka lama) |
| **Konsistensi indeks vs detail** | Bandingkan `COUNT(*)` `detections_by_source_date` vs `detections_by_province_date` (`03-data-model.md §2.3`) | Selisih = `0` (tidak ada orphan row) |
