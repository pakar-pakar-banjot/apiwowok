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
> Label: [legenda](../../00-discovery/README.md#label-status-informasi). Strategi di bawah berstatus `RECOMMENDATION` sampai disetujui G3.

---

## 1. Prinsip & Invarian (`SEM-00`, `STATUS §2.5`)

1. **Nilai absolut, bukan increment:** Seluruh tabel agregat menyimpan bilangan bulat absolut (`int`) hasil hitung ulang dari data sumber. Tidak ada `COUNTER` table dan tidak ada operasi `count + delta`.
2. **Idempotensi penuh:** Menjalankan ulang `recompute_aggregates` atau `rebuild` pada himpunan data yang sama menghasilkan nilai **kolom kunci dan nilai data** yang **100% identik** (`detection_count`, `veg_detection_count`, `processing_levels`, `outside_count`, `veg_outside_count`; kolom timestamp audit seperti `rebuilt_at_utc`, `updated_at_utc`, dan `data_updated_at` dikecualikan dari perbandingan).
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
Demikian pula `daily_outside_counts` menyimpan `outside_count` (seluruh tipe) dan `veg_outside_count` (`processing_level = 'SP'` dan `type = 0`) agar filter `exclude_non_veg=true` konsisten di `/summary`.

---

## 3. Pemicu Hitung Ulang (Incremental & Backfill — `S7`)

### 3.1 Pemicu
1. **Setiap selesai `upsert_events` pada tahap `S7` (`03-etl-spec.md §3`):** ETL memanggil `recompute_aggregates(satellite, local_dates)` untuk jendela `local_date ∈ [DATE, DATE + N]` (sesuai `03-etl-spec.md §S7`, mencakup pergeseran zona lokal maks +1 hari per `SEM-03` butir 6).
2. **Setelah penggantian NRT→SP (`HD-10`):** Setelah baris NRT dihapus dan baris SP dimuat untuk `(satellite, source_acq_date_utc = D)`, `recompute_aggregates` dipanggil untuk `local_date ∈ [D, D + 1]`, dan `upsert_outside_counts` dipanggil ulang dari file SP tanggal `D` (§3.3).
3. **Untuk `OUTSIDE` (`FR-02`):** Pipeline memanggil `upsert_outside_counts(records)` per `(source_acq_date_utc, satellite, confidence_raw)` dengan nilai absolut dari file unit/raw zone (§3.3), **bukan** menjumlahkan `ingest_runs.outside_count`.

### 3.2 Prosedur `recompute_aggregates(satellite, local_dates)`
Untuk setiap `local_date` dalam `local_dates` (langkah 1–3 & `DAILY`), lalu satu kali per `local_month` unik dalam `local_dates` (langkah 4b):
1. **Baca detail:** Iterasi 38 `province_code` BIG pada `detections_by_province_date WHERE province_code = ? AND local_date = ?` (tanpa `ALLOW FILTERING`; p99 ≤ `970` baris/partisi, maks `13.217` baris [`VERIFIED`, `00-volume-estimates.md`]) dan saring `satellite` target di memori.
2. **Hitung nilai absolut:** Kelompokkan per `(province_code, confidence_raw)`:
   - Hitung `detection_count`, `veg_detection_count`, dan `processing_levels`.
   - Petakan tiap `frp` ke 8 bin tetap (`01_0-5` … `08_500+` MW per `02-access-patterns.md §4.5`) untuk `daily_frp_histogram`.
3. **Upsert & hapus sisa nol (*zero-row cleanup*):**
   - Baca kunci existing pada `daily_province_aggregates` dan `daily_frp_histogram` untuk `(local_month, local_date)` dan `satellite` target (simpan daftar `province_code` yang sebelumnya ada untuk dipakai di langkah 4).
   - Tulis seluruh kombinasi `(province_code, confidence_raw)` dengan `count > 0`, dan **hapus baris** yang sebelumnya ada tetapi kini bernilai `0` (mis. saat NRT→SP menurunkan jumlah deteksi menjadi 0).
4. **Perbarui `timeline_aggregates` (`DAILY` & `MONTHLY`) dengan *zero-row cleanup*:**
   - **4a (`DAILY`, per `local_date`):** Bangun himpunan `scope_key` = `{'NATIONAL'}` ∪ `{province_code dengan count > 0 pada langkah 2}` ∪ `{province_code yang sebelumnya punya baris di langkah 3}`. Untuk tiap `(scope_key, confidence_raw)` pada `(local_date, satellite)`: tulis jika total > 0, dan **hapus baris `DAILY`** jika total barunya = `0` (agar `Q-03` selalu identik dengan `Q-02`/`Q-04`).
   - **4b (`MONTHLY`, sekali per `local_month` unik dalam `local_dates` setelah semua `local_date` bulan tersebut diperbarui):** Baca partisi `daily_province_aggregates WHERE local_month = ?` (maks `7.068` baris [`VERIFIED`], ≤ `1,1 MB` [`ASSUMPTION`]) dan hitung total bulanan per `(scope_key, satellite, confidence_raw)` (`scope_key` = `'NATIONAL'` dan setiap `province_code`). Baca juga baris `MONTHLY` existing untuk `(scope_key, 'MONTHLY', local_month, satellite)` di `timeline_aggregates`; tulis jika total > 0 dan **hapus baris `MONTHLY`** yang total barunya = `0`.
5. **Perbarui ringkasan sistem secara monoton:**
   Perbarui `entry_type='SYSTEM'` di `metadata_registry` lintas **kedua satelit** (`N20` & `N21`) tanpa memundurkan rentang:
   - `min_date = min(existing_min_date, min(local_dates_with_data))`
   - `max_date = max(existing_max_date, max(local_dates_with_data))`
   - `data_updated_at = max(existing_data_updated_at, now_utc)`

### 3.3 Aturan `upsert_outside_counts` (NRT Poll Tumpang Tindih & NRT→SP)
- **Aturan pemenang file untuk tanggal NRT yang sama (`RECOMMENDATION`):** Jika beberapa file poll NRT (`DAY_RANGE=2`) mencakup `source_acq_date_utc = D` yang sama, nilai absolut `outside_count` dan `veg_outside_count` per `(D, satellite, confidence_raw)` diambil dari **file poll terbaru menurut `fetched_at_utc`** (selaras dengan pemrosesan unit file secara berurutan menurut `fetched_at_utc` menaik).
- **Penggantian NRT→SP & *zero-row cleanup*:** Saat SP menggantikan NRT untuk `(satellite, source_acq_date_utc = D)`, `upsert_outside_counts` membaca baris existing di `daily_outside_counts` untuk `(D.year, D, satellite)`, menulis `outside_count > 0` dari file SP, dan **menghapus** kombinasi `(D, satellite, confidence_raw)` yang kini bernilai `0` agar nilai NRT lama tidak tertinggal.

---

## 4. Prosedur Rebuild Penuh (`full_rebuild`)

### 4.1 Pemicu Rebuild
1. **Perubahan aturan agregasi / bin FRP:** Mis. perubahan definisi `frp_bin` atau filter `SEM-xx` → jalankan **Prosedur A**.
2. **Inkonsistensi agregat (`SUM(aggregates) != COUNT(detail)`):** Jalankan **Prosedur A**.
3. **Orphan row pada tabel detail (`COUNT(detections_by_source_date) != COUNT(detections_by_province_date)`):** **Jangan** langsung jalankan Prosedur A (karena baris orphan akan ikut terhitung ulang). Jalankan **pemindaian & perbaikan orphan** pada partisi `(province_code, local_date)` terdampak terlebih dahulu (hapus baris yang tidak ada di `detections_by_source_date`), atau jalankan **Prosedur B** bila cakupan orphan tidak diketahui.
4. **Penggantian `boundary_version` (`ETL-09`):** Mengubah batas provinsi dapat memindahkan titik antarprovinsi atau `INSIDE ↔ OUTSIDE` → wajib jalankan **Prosedur B**.

### 4.2 Prosedur A — Rebuild Agregat dari Cassandra (tanpa perubahan `boundary_version`)
1. *(Opsional, wajib persetujuan eksplisit manusia per `STATUS §2.4`)*: `TRUNCATE` `daily_province_aggregates`, `timeline_aggregates`, dan `daily_frp_histogram`. Jika tanpa `TRUNCATE`, langkah 3.2 butir 3–4 otomatis menghapus baris nol yang tersisa.
2. Kumpulkan **setiap tanggal kalender (`local_date`)** dari `2023-01-01` hingga `max_date` (termasuk tanggal yang mungkin kini kosong di detail agar *zero-row cleanup* tetap membersihkan sisa agregat lama).
3. Jalankan `recompute_aggregates(satellite, all_local_dates)` untuk `N20` dan `N21` secara berurutan (per bulan agar `MONTHLY` hanya dihitung sekali per bulan).
4. Jalankan **cek konsistensi** (§5).

### 4.3 Prosedur B — Rebuild Penuh dari Raw Zone (`boundary_version` berubah atau rebuild `daily_outside_counts`)
Karena event `OUTSIDE` tidak disimpan di Cassandra (`CE-03`) dan `boundary_version` menentukan `province_code` & `local_date`:
1. **Persetujuan manusia & pembersihan tabel (`STATUS §2.4`):**
   - **Tabel yang dibersihkan (`TRUNCATE`):** `detections_by_province_date`, `detections_by_source_date`, `daily_province_aggregates`, `timeline_aggregates`, `daily_frp_histogram`, `daily_outside_counts`, `incomplete_days`, dan `ingest_source_files`.
   - **Tabel yang dipertahankan:** `metadata_registry` (diperbarui `boundary_version` baru) dan `ingest_runs` (riwayat audit tetap disimpan).
2. **Perbarui state versi sebelum backfill:** Perbarui `boundary_version` di `data/state/versions.json` agar sesuai snapshot batas baru sehingga tahap `S1` tidak berhenti dengan `BOUNDARY_VERSION_CHANGED` (`ETL-09`).
3. **Replay arsip backfill:** Jalankan pipeline mode `backfill --force` dari `data/firms/raw/` untuk seluruh rentang `2023-01-01 … today_utc - 2` (`N20` dan `N21`, membaca file `{DATE}_{N}d.csv` tanpa panggilan API FIRMS).
4. **Replay file poll NRT terbaru (offline, permintaan antarmuka ke R1 / `A-P5`):** Karena `backfill` pada `03-etl-spec.md` hanya membaca `{DATE}_{N}d.csv` sampai `today_utc - 2`, jendela `today_utc - 2 … today_utc` direplay secara offline dari file CSV yang sudah tersimpan di `data/firms/raw/{source_id}/poll/` **dalam urutan `fetched_at_utc` menaik** (`03-etl-spec.md §10` untuk hasil deterministik, tanpa panggilan API FIRMS). Memerlukan subperintah/flag `replay-poll` pada CLI ETL (permintaan ke Role A untuk `A-P5`).
5. Jalankan **cek konsistensi** (§5).

---

## 5. Verifikasi & Uji Wajib (`B-P5-003` & Kriteria Penerimaan)

| Uji | Cara Verifikasi | Kriteria Lulus |
|---|---|---|
| **Idempotensi re-run** | Jalankan `recompute_aggregates` 2× berturut-turut pada data sampel yang sama | Checksum atas **kolom kunci dan kolom nilai saja** (`detection_count`, `veg_detection_count`, `processing_levels`, `outside_count`, `veg_outside_count`; mengecualikan `rebuilt_at_utc`, `updated_at_utc`, `data_updated_at`) di semua tabel agregat identik (selisih 0) |
| **Invarian `SEM-00`** | Bandingkan `SUM(detection_count)` agregat vs `COUNT(*)` di `detections_by_province_date` | Selisih = `0` untuk semua kombinasi `(satellite, confidence_raw)` |
| **Pembersihan baris nol (`DAILY`/`MONTHLY`/`OUTSIDE`)** | Simulasikan NRT→SP yang menurunkan deteksi satu provinsi pada tanggal `D` (dan `OUTSIDE`) menjadi `0` | Baris agregat pada `daily_province_aggregates`, `timeline_aggregates` (`DAILY` & `MONTHLY`), dan `daily_outside_counts` untuk tanggal/bulan tersebut terhapus |
| **Konsistensi indeks vs detail** | Bandingkan `COUNT(*)` `detections_by_source_date` vs `detections_by_province_date` (`03-data-model.md §2.3`) | Selisih = `0` (tidak ada orphan row) |
