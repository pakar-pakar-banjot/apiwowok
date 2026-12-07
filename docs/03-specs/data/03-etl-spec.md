# 03 — Spesifikasi ETL: Backfill & Incremental (A-P3-002)

```yaml
spec_version: 1.2.0
status: DRAF          # ETL-01…ETL-10 disetujui R1 (Lanang, 2026-11-30). Antarmuka writer §13 dikonfirmasi R2 (CR-05); replay poll §4 (CR-06), 2026-12-05; `veg_outside_count` di S6/S7/§13 (usul R3 Zita, skema PR #60) disetujui R1 (Lanang, 2026-12-06); G3. Klarifikasi 2026-12-07 (tanpa perubahan antarmuka, versi tetap): §6 waktu ambil file poll tanpa baris manifest dan §11 `mapkey_status` tidak terbaca, keputusan R1 (Lanang, sesi Claude Code) saat A-P5-001 (PR #64), diterapkan langsung tanpa CR atas permintaan pemilik spesifikasi
owner: R1 (Lanang)
consumers: R2 (writer, tabel run/cakupan), R3 (/pipeline/status, deploy), A-P5 (implementasi)
```

> Fase 3 · Draf agen 2026-11-30 · Label: [legenda](../../00-discovery/README.md#label-status-informasi). Dokumen ini hanya **menerapkan** keputusan yang sudah final: OQ-10 (satu pipeline, dua mode), OQ-25 (poller terus-menerus, backfill manual), OQ-28 (source adapter), HD-09 (periode), HD-10 (satu produk per `(satelit, tanggal UTC)`), HD-11 (DQ-01…DQ-15), CE-01…CE-09 ([kontrak canonical](02-canonical-event-contract.md)), FR-13/FR-14, NFR-10…NFR-18, NFR-31. Pilihan baru diberi ID **ETL-xx** ([§2](#2-keputusan-yang-butuh-konfirmasi)).

## 0. Prinsip

1. **Raw zone dulu.** Setiap respons FIRMS disimpan sebagai file tidak berubah (SHA-256 di manifest), lalu diproses dari file itu. Memproses ulang tidak butuh API.
2. **Re-run selalu aman.** Event deterministik (CE-01) + upsert + agregat dihitung ulang absolut. Checkpoint hanya **penghemat waktu**. Bila checkpoint hilang, pipeline mengulang pekerjaan dan hasilnya tetap sama.
3. **Satu aturan untuk dua mode.** Tahap S3–S8 identik di backfill dan incremental. Yang berbeda hanya S1 (rencana) dan S2 (cara mengambil).
4. **Tidak ada baris hilang diam-diam.** Setiap baris sumber berakhir di tepat satu kategori: dimuat, `OUTSIDE`, ditolak (dengan reason code), atau duplikat. Run log membuktikannya dengan invarian hitungan ([§7](#7-reason-code-dan-penghitungan)).
5. **Satu proses muat pada satu waktu** per database (ETL-01). Dengan begitu tidak ada race pada agregat, tanpa perlu koordinasi yang rumit.

## 1. Ruang lingkup

| Termasuk | Tidak termasuk (pemilik) |
|---|---|
| Tahap, mode, checkpoint, run log, rejected store, semantik re-run, penjaga kuota, cakupan harian (DQ-12) | Bentuk event dan rumus ID ([02](02-canonical-event-contract.md), R1) · tabel, CQL, cara writer menulis (B-P3-001/002, B-P5-002, R2) · endpoint `/pipeline/status` (C-P3-002, R3) · rekonsiliasi NRT→SP (A-P7-003, *Should*, HD-27) · kode (A-P5) |

## 2. Keputusan yang butuh konfirmasi

Rekomendasi agen, dipakai di seluruh dokumen ini. Status semua: **✅ disetujui R1** (Lanang, 2026-11-30, sesi review Claude Code). Perubahan berikutnya lewat CR.

| ID | Keputusan | Rekomendasi | Alternatif (ditolak karena) |
|---|---|---|---|
| **ETL-01** | Backfill dan poller berjalan bersamaan? | **Tidak.** Backfill memegang file kunci `data/state/backfill.lock`. Selama kunci ada, poller **melewatkan siklus** (run `SKIPPED`, `warning=BACKFILL_RUNNING`) tanpa memajukan watermark dan tanpa mengubah `consecutive_failures`. Setelah backfill selesai, catch-up otomatis (§5) mengambil yang terlewat (≤ 5 hari). Kunci yang tidak disentuh > 30 menit dianggap yatim dan diabaikan (`STALE_BACKFILL_LOCK`) | Kunci per tahap muat, sehingga keduanya bisa jalan bergiliran: butuh antrean adil antar-proses, lebih rumit, padahal backfill hanya sekali di awal dan sesekali untuk menambal celah |
| **ETL-02** | Batas SP/NRT per satelit | **Dikunci di konfigurasi:** `SP_END_DATE_N20 = SP_END_DATE_N21 = 2026-07-31` (`data_availability` 2026-11-19, `VERIFIED`). Tanggal ≤ SP_END → SP, sesudahnya → NRT. Nilai ini **hanya** diubah oleh rekonsiliasi A-P7-003 | Membaca `data_availability` setiap run: begitu SP terbit untuk tanggal yang sudah berisi NRT, backfill ulang akan memuat SP di samping NRT. Tanggal itu terhitung dua kali (melanggar HD-10) |
| **ETL-03** | Jendela poll | **`DATE` eksplisit**, `N = min(5, max(2, hari(today_utc − tanggal_poll_sukses_terakhir) + 2))`, `DATE = today_utc − (N − 1)`. Tanpa state: `N = 5`. Celah > 5 hari: muat 5 hari terakhir + `warning=GAP_EXCEEDS_WINDOW` beserta rentang yang harus di-backfill | Tanpa `DATE` ("hari ini mundur N−1" menurut jam server FIRMS): jendela tidak diketahui pasti, sehingga DQ-06 tidak bisa diperiksa dan catch-up tidak bisa diatur |
| **ETL-04** | Poll tanpa data baru | Bila `(source_id, jendela, sha256)` sama dengan file terakhir yang **berhasil dimuat**: tahap S3–S7 dilewati, run `NO_CHANGE`, dan file tidak disimpan ulang | Memproses setiap poll: tetap benar, tetapi ±96 kali/hari/satelit menulis ulang ribuan baris yang sama, padahal batch baru hanya datang ±2–3 kali/hari |
| **ETL-05** | Format `ingest_run_id` (CE-07) | `<started YYYYMMDDTHHMMSSZ>-<b\|i>-<source_id>-<DATE YYYYMMDD>-<N>d`, mis. `20261130T081500Z-i-VIIRS_NOAA20_NRT-20261129-2d` (±48 karakter, `[A-Za-z0-9_-]`, aman sebagai nama file di Windows, terurut waktu) | UUIDv4: unik, tetapi tidak terbaca dan tidak terurut |
| **ETL-06** | Run apa yang dicatat | **Setiap** run, termasuk `NO_CHANGE` (FR-13: "setiap run"). Ditulis ke JSONL lokal (selalu) dan lewat writer ke Cassandra (Q-08). Q-08 bisa memfilter `status` | Hanya run yang memuat data: daftar lebih bersih, tetapi poll yang sehat tidak terlihat |
| **ETL-07** | Rejected store | JSONL lokal per run: `data/rejected/<run_id>.jsonl`, disimpan selama raw zone ada. Hitungan per reason code masuk run log (Cassandra) | Tabel Cassandra: tidak ada query aplikasi yang membutuhkannya. Volume Fase 1 = 0 baris |
| **ETL-08** | Penjaga kuota | Backfill memeriksa `mapkey_status` sebelum **setiap** request API. Bila `current_transactions + biaya > 4.000`, tunggu 60 s lalu cek ulang. Poller **tidak** memeriksa (±8 transaksi/poll), dan kegagalan kuota diperlakukan sebagai kegagalan fetch biasa | Penghitung lokal saja: tidak melihat pemakaian anggota lain yang memakai MAP_KEY yang sama |
| **ETL-09** | Ganti `boundary_version` | Pipeline **menolak memuat** bila `boundary_version` konfigurasi ≠ versi yang tercatat di `data/state/versions.json` (`BOUNDARY_VERSION_CHANGED`). Mengganti batas = muat ulang penuh (hapus lalu muat), yang merupakan operasi destruktif dan butuh persetujuan manusia | Upsert biasa: titik yang berpindah dari INSIDE ke OUTSIDE tetap tertinggal di Cassandra dengan provinsi lama (event OUTSIDE tidak dikirim, CE-03) |
| **ETL-10** | Status cakupan per `(satelit, tanggal UTC)` | `INCOMPLETE_DAY` bila tanggal tercantum di snapshot `missing_data`, atau 0 baris pada tanggal yang sudah lewat (`< today_utc`). Tanggal `today_utc` = `OPEN`. Selain itu `COMPLETE`. Dihitung ulang (absolut) setiap kali tanggal itu dimuat | Menilai 0 baris segera: hari ini selalu tampak "kosong" sebelum lintasan pertama terbit |

## 3. Tahap

```mermaid
flowchart LR
  S1[S1 Rencana] --> S2[S2 Ambil ke raw zone]
  S2 -->|incremental: file sama| S8
  S2 --> S3[S3 Validasi file]
  S3 -->|file ditolak| S8
  S3 --> S4[S4 Transformasi baris]
  S4 -->|baris ditolak| RJ[(rejected store)]
  S4 --> S5[S5 Dedup DQ-08]
  S5 --> S6{S6 Wilayah}
  S6 -->|OUTSIDE: hanya dihitung| S8
  S6 -->|INSIDE| S7[S7 Muat via writer R2]
  S7 --> S8[S8 Catat run + checkpoint]
  S2 -->|gagal| S8
```

Satu **run** = satu file sumber (satu request `source_id × DATE × N`) yang melewati S2–S8. Satu perintah backfill menghasilkan banyak run. Satu siklus poll menghasilkan satu run per satelit.

| Tahap | Input | Output | Kegagalan → perilaku |
|---|---|---|---|
| **S1 Rencana** | Mode + argumen, konfigurasi (§11), state lokal (§6), snapshot batas | Daftar request berurutan `(source_id, DATE, N)` (§4, §5) | Konfigurasi tidak valid, checksum snapshot batas tidak cocok, `BOUNDARY_VERSION_CHANGED` (ETL-09) → **berhenti sebelum request apa pun**: backfill keluar ≠ 0, poller mencatat run `FAILED` lalu mencoba lagi siklus berikutnya. Kunci backfill yang masih segar: backfill kedua menolak mulai, poller mencatat `SKIPPED` (ETL-01) |
| **S2 Ambil** | Request | File di raw zone + baris manifest (`sha256`, `fetched_at_utc`). Backfill memakai file yang sudah ada (biaya 0) | Jaringan/HTTP ≠ 200/isi tidak diawali `latitude` (pesan error FIRMS)/kuota → run `FAILED` (`HTTP_ERROR`, `FIRMS_ERROR`, `QUOTA_WAIT_TIMEOUT`). File ditulis ke `*.tmp` lalu di-rename, sehingga file setengah jadi tidak pernah terlihat. Retry: §4/§5 |
| **S3 Validasi file** | File mentah + metadata request | File diterima | Header ≠ header terdaftar untuk produk itu (SP 15 / NRT 14 kolom, DQ-01), ada baris dengan `version` atau `satellite` yang tidak sesuai source ID (DQ-14/15) → run `FAILED` dengan kode itu. Tidak ada yang dimuat. File tetap di raw zone sebagai bukti |
| **S4 Transformasi baris** | Baris teks + snapshot batas | Canonical event (fungsi referensi `build_event`, [02 §0](02-canonical-event-contract.md#0-artefak)) atau penolakan | Baris gagal → rejected store dengan **satu** reason code (urutan di §7). Itu bukan kegagalan run. Run `FAILED` hanya bila terjadi error program |
| **S5 Dedup** | Event satu file | Satu event per `detection_id`: FRP tertinggi, lalu `bright_ti4` tertinggi, lalu baris pertama di file | — (dihitung sebagai `duplicate_rows` / `duplicate_conflicts`) |
| **S6 Wilayah** | Event unik | INSIDE → daftar muat. OUTSIDE → hanya dihitung (CE-03), barisnya tetap di raw zone. Dua hitungan per `(source_acq_date_utc, satellite, confidence_raw)`: semua tipe (`outside_count`) dan vegetasi (`veg_outside_count`: `processing_level = 'SP'` dan `type = 0`; selalu 0 untuk NRT) | — |
| **S7 Muat** | Event INSIDE + jendela | Lewat writer R2, berurutan: (1) `upsert_events`; (2) `recompute_aggregates(satellite, local_date ∈ [DATE, DATE+N])`, yaitu tanggal lokal jendela + 1 hari (pergeseran lokal maksimum +1 hari, `VERIFIED` [02 §11a](02-canonical-event-contract.md#11a-edge-case)); (3) `upsert_coverage` per tanggal UTC jendela (ETL-10); (4) `upsert_outside_counts` per tanggal UTC jendela, dari kedua hitungan OUTSIDE S6 file ini (`outside_count`, `veg_outside_count`; §13, CR-05) | Error writer → run `FAILED` (`WRITER_ERROR`), checkpoint **tidak** maju. Tulisan yang sudah sebagian masuk tidak berbahaya: run berikutnya mengulang upsert dan menghitung ulang agregat |
| **S8 Catat** | Hasil S2–S7 (selalu dijalankan, juga saat gagal) | Run log lokal + `record_run` + `upsert_source_status` lewat writer. **Setelah itu baru** checkpoint maju (hanya bila `SUCCESS`/`NO_CHANGE`; `SKIPPED` dan `FAILED` tidak memajukannya) | Writer tidak bisa dihubungi → run tetap tercatat di JSONL lokal. Run itu tidak muncul di `/pipeline/status`, tetapi `last_success_at` tidak maju, sehingga status basi tetap benar (NFR-13) |

## 4. Mode backfill

Dijalankan manual (OQ-25 B): `backfill [--satellite N20|N21|all] [--from 2023-01-01] [--to today_utc−2] [--force]`.

**Rencana (S1).** Untuk setiap satelit (N20 dulu, supaya dashboard default cepat terisi):

| Segmen | Rentang tanggal UTC | Jangkar unit |
|---|---|---|
| SP | `[max(from, awal_SP), min(to, SP_END)]`. awal_SP: N20 2023-01-01, N21 2023-03-01 (HD-09) | awal_SP |
| NRT | `[max(from, SP_END+1), to]` | SP_END + 1 |

- **Unit** = 5 hari (`DAY_RANGE` maks), disejajarkan ke jangkar segmen: `jangkar + 5k`. Unit terakhir boleh lebih pendek. Karena jangkar tetap, nama file unit sama di setiap run. Jangkar ini identik dengan unduhan Fase 1 (`scratch/phase1/download.py`): N20 SP 2023-01-01, N21 SP 2023-03-01, NRT 2026-08-01 (N21 NRT Fase 1 berjangkar 2025-08-01, selisih 365 hari = 73 × 5), sehingga **raw zone Fase 1 dipakai ulang tanpa transaksi** (`VERIFIED` dari kode, nama file `{start}_{N}d.csv`).
- `to` default `today_utc − 2`: tanggal NRT yang masih bisa bertambah diserahkan ke poller, yang tumpang tindih dengannya (N = 5 saat pertama jalan).
- Satu unit tidak pernah memuat dua produk, karena segmen dipotong di SP_END (HD-10).

**Checkpoint.** `data/state/backfill_done.jsonl` mendapat satu baris per unit yang `SUCCESS`: `source_id, DATE, N, sha256, boundary_version, run_id, finished_at_utc`. Unit dilewati bila ada baris dengan `(source_id, DATE, N, sha256, boundary_version)` yang sama. `--force` mengabaikan checkpoint, dipakai setelah perbaikan kode.

**Resume.** Jalankan ulang perintah yang sama. Unit yang selesai dilewati. Unit yang terhenti di tengah dimuat ulang dari awal (aman, prinsip 2).

**Retry fetch.** 4 percobaan dengan jeda 20/40/60 s (pola Fase 1: 629 request, semuanya HTTP 200). Setelah itu unit `FAILED`, backfill **lanjut ke unit berikutnya**, dan perintah keluar ≠ 0 bila ada unit gagal. Menjalankan ulang hanya mengulang unit yang gagal.

**Snapshot `missing_data`.** Diperbarui sekali di awal setiap backfill ke `data/firms/missing_data.json`. Endpoint-nya internal dan tidak terdokumentasi (`UNKNOWN` stabilitasnya). Bila gagal, snapshot terakhir dipakai dengan `warning=MISSING_DATA_STALE`.

**Replay poll offline (CR-06).** `replay-poll [--satellite N20|N21|all] [--from today_utc−2] [--to today_utc]`, dijalankan manual. Dipakai rebuild penuh ([04-aggregates §4.3](../database/04-aggregates.md) Prosedur B langkah 4) dan setelah `state/` hilang, untuk tanggal NRT yang belum dicakup `backfill` (`--to today_utc−2`).
- **S1:** daftar file `raw/{source_id}/poll/{DATE}_{N}d_{fetched}.csv` milik sumber NRT satelit terpilih yang jendelanya `[DATE, DATE+N−1]` beririsan dengan `[from, to]`, diurutkan `fetched` naik (§10). **S2 dilewati:** tanpa jaringan, 0 transaksi, `FIRMS_MAP_KEY` tidak dibutuhkan.
- **S3–S8** sama dengan backfill, satu run per file. ETL-04 (`NO_CHANGE`) tidak berlaku: setiap file diproses. Run tercatat `mode = backfill` (enum run log tetap) dengan `warnings` berisi `POLL_REPLAY`.
- Memegang kunci backfill (ETL-01), sehingga poller melewatkan siklus selama replay. Tidak menulis `backfill_done.jsonl` dan tidak mengubah `incremental.json`.
- Idempoten: replay berulang menghasilkan I-1…I-5 yang identik (§10).

## 5. Mode incremental (poller)

Container yang berjalan terus (OQ-25 C, `restart: unless-stopped`, NFR-16). Hanya NRT NOAA-20 dan NOAA-21.

**Jadwal.** Siklus dimulai setiap `POLL_INTERVAL_SECONDS = 900` dihitung dari **awal** siklus sebelumnya (bukan sleep setelah kerja), sehingga selisih antar-poll ≈ 900 s (NFR-10). Bila satu siklus melebihi 900 s, siklus berikutnya langsung dimulai. Dalam satu siklus kedua satelit diproses berurutan.

**Jendela & watermark (ETL-03).** State per source di `data/state/incremental.json`: `last_success_started_at_utc`, `last_loaded = {DATE, N, sha256}`, `consecutive_failures`.

| Keadaan | Jendela |
|---|---|
| Normal (sukses terakhir hari ini) | N = 2: kemarin + hari ini UTC. Ini menutup latensi sumber hingga ±24 jam (teramati 1,8–±9 jam) |
| Poller mati 1–3 hari (termasuk NFR-17: 48 jam) | N = 3…5, dihitung otomatis dari watermark. Poll pertama setelah pulih mengambil semuanya |
| Mati > 3 hari | N = 5 + `GAP_EXCEEDS_WINDOW` dengan rentang `[tanggal_sukses_terakhir − 1, today − 5]` untuk di-backfill (NFR-17: "celah > 5 hari ditangani backfill") |
| Tanpa state (pertama kali / state hilang) | N = 5 |

`DATE` tidak pernah lebih kecil dari `SP_END + 1` (ETL-02). **Watermark hanya maju setelah S8 sukses**, sehingga run yang gagal otomatis tercakup oleh jendela berikutnya. Tidak ada mekanisme catch-up terpisah.

**Tanpa data baru (ETL-04).** Bila sha256 file sama dengan `last_loaded` untuk jendela yang sama, run `NO_CHANGE`. Apakah FIRMS mengembalikan byte yang identik untuk isi yang sama masih `UNKNOWN`. Bila tidak, setiap poll diproses penuh. Itu tetap benar, hanya lebih banyak tulisan. Diukur di A-P5.

**Raw zone poll.** Hanya file yang sha256-nya baru yang disimpan: `raw/{source_id}/poll/{DATE}_{N}d_{fetched YYYYMMDDTHHMMSSZ}.csv`.

**Kegagalan (NFR-18).** Fetch dicoba maksimal 3 kali dalam siklus (jeda 30 s). Bila gagal, run `FAILED` dan loop **tetap jalan**. Setiap run `FAILED` menambah `consecutive_failures`. `SUCCESS`/`NO_CHANGE` mengembalikannya ke 0. Bila `≥ 3`, status source = `degraded`.

**Anggaran latensi (NFR-11 ≤ 5 menit).** Fetch (timeout 180 s) + transformasi (ratusan–ribuan baris) + muat (`UNKNOWN`, B-P5-002). Diukur langsung dari run log sebagai `finished_at_utc − started_at_utc` untuk run `SUCCESS`. Bila p95 > 5 menit, optimasi pertama yang disarankan: kirim ke writer hanya event yang `(detection_id, checksum isi)`-nya tidak ada di file terakhir yang dimuat (`RECOMMENDATION`, tidak dibuat sebelum terbukti perlu).

## 6. Raw zone dan state lokal

Semua di `DATA_DIR` (default `data/`, diabaikan Git). Di cloud, volume yang sama di-mount ke container poller dan backfill (masukan untuk R3).

| Path | Isi | Ditulis oleh |
|---|---|---|
| `firms/raw/{source_id}/{DATE}_{N}d.csv` | File unit backfill (format Fase 1) | S2 backfill |
| `firms/raw/{source_id}/poll/…csv` | File poll yang isinya baru | S2 poller |
| `firms/manifest.csv` | `source,start,days,http,rows,bytes,sha256,fetched_at_utc,file` (format Fase 1), append-only | S2. Bila ada file tanpa baris manifest (crash setelah rename), run berikutnya menambahkan barisnya dengan sha256 dihitung ulang. `fetched_at_utc`-nya: untuk file unit backfill = mtime file; untuk file poll = waktu `fetched` di nama filenya, karena mtime berubah saat raw zone disalin ke mesin lain sedangkan nama file tidak (keputusan R1, 2026-12-07) |
| `firms/missing_data.json` | Snapshot DQ-12 | Backfill (§4) |
| `state/backfill_done.jsonl`, `state/incremental.json`, `state/versions.json`, `state/backfill.lock` | Checkpoint, watermark, `boundary_version` terpasang, kunci | S8 / S1 |
| `runs/runs.jsonl` | Run log lokal (satu baris per run, §8) | S8 |
| `rejected/<run_id>.jsonl` | Baris yang ditolak (§9) | S4 |

Aturan: raw zone **tidak pernah ditimpa atau dihapus** oleh pipeline. State ditulis atomik (tmp + rename). File `*.tmp` sisa crash dihapus di S1. Menghapus `state/` aman: backfill membaca ulang raw zone (0 transaksi), poller kembali ke N = 5.

## 7. Reason code dan penghitungan

| Kode | Tingkat | Tahap | Dasar | Masuk ke |
|---|---|---|---|---|
| `SCHEMA_MISMATCH`, `VERSION_MISMATCH`, `SATELLITE_MISMATCH` | File | S3 | DQ-01, DQ-14, DQ-15 | Run `FAILED` (`error_code`) |
| `MISSING_FIELD`, `NON_NUMERIC`, `COORD_OUT_OF_RANGE`, `INVALID_TIME`, `OUT_OF_WINDOW`, `INVALID_CONFIDENCE`, `CONTRACT_VIOLATION` | Baris | S4 | DQ-02…06, DQ-13, CE-08 | Rejected store + `rejected_by_reason` |
| `DUPLICATE` (baris yang dibuang), `DUPLICATE_CONFLICT` (yang nilainya berbeda) | Hitungan | S5 | DQ-08 | Run log |
| `OUTSIDE` | Hitungan | S6 | DQ-07, CE-03 | Run log |
| `INCOMPLETE_DAY` | Tanggal | S7 | DQ-12, ETL-10 | Cakupan (Q-07) |
| `TI4_SATURATED`, `FRP_ZERO`, `NON_VEGETATION_TYPE`, `MULTI_POLYGON` | Flag event | S4 | DQ-09/10/11/07b, CE-05 | `dq_flags` di event |

**Satu baris = satu reason code**, yaitu pemeriksaan **pertama** yang gagal. Urutannya tetap supaya hitungan deterministik: `satellite`/`version` (sudah dijamin S3) → `acq_date`/`acq_time` → DQ-06 jendela → koordinat (parse, ±90/±180) → DQ-04 bbox `94,-11.5,141.5,6.5` → ukuran → `confidence` → `daynight` → `instrument` → `type` → wilayah/kode provinsi. Urutan ini sama dengan `build_event` ([`canonical_event.py`](samples/canonical_event.py)), dengan DQ-06 dan DQ-04 (yang butuh metadata request) disisipkan tepat setelah pemeriksaan waktu dan koordinat.

**Invarian per run `SUCCESS`** (diperiksa setelah S6, sebelum S7; pelanggaran membuat run `FAILED` dengan `ACCOUNTING_MISMATCH` dan tidak ada yang dimuat):

```
rows_read = events_loaded + outside_count + rejected_count + duplicate_rows
```

Kode error run (bukan DQ): `HTTP_ERROR`, `FIRMS_ERROR`, `QUOTA_WAIT_TIMEOUT`, `WRITER_ERROR`, `BOUNDARY_VERSION_CHANGED`, `CONFIG_ERROR`, `ACCOUNTING_MISMATCH`, `INTERNAL_ERROR`. Peringatan (`warnings`, run tetap sukses): `GAP_EXCEEDS_WINDOW`, `BACKFILL_RUNNING`, `STALE_BACKFILL_LOCK`, `MISSING_DATA_STALE`, `POLL_REPLAY` (§4, CR-06).

## 8. Run log

Satu record per run (FR-13), di `runs/runs.jsonl` dan lewat writer (`record_run`, Q-08). Kunci: `run_id`. Upsert, sehingga mengirim ulang tidak menggandakan.

| Field | Tipe | Isi |
|---|---|---|
| `run_id` | text | ETL-05 |
| `mode` | enum | `backfill` \| `incremental` |
| `source_id`, `processing_level`, `satellite` | text | Dari request |
| `window_start`, `window_days` | date, int | `DATE`, `N` |
| `started_at_utc`, `finished_at_utc` | timestamp | — |
| `status` | enum | `SUCCESS` \| `NO_CHANGE` \| `SKIPPED` (ETL-01) \| `FAILED` |
| `failed_stage`, `error_code`, `error_detail` | text, null bila sukses | `error_detail` ≤ 500 karakter, MAP_KEY diganti `<MAP_KEY>` |
| `warnings` | list<text> | §7 |
| `fetched_from`, `tx_cost` | enum, int | `API` \| `RAW_ZONE`; biaya = 2 × N (`VERIFIED`, 01-source-inventory), 0 dari raw zone |
| `source_file`, `source_file_sha256` | text | Path relatif raw zone |
| `rows_read`, `events_loaded`, `outside_count`, `rejected_count`, `duplicate_rows`, `duplicate_conflicts` | int | Invarian §7 |
| `rejected_by_reason` | map<text,int> | Per reason code (FR-13) |
| `latest_acq_datetime_utc` | timestamp, null | Maks `acq_datetime_utc` event valid (INSIDE + OUTSIDE) di file. Sinyal "data sudah tiba", termasuk lintasan yang semua deteksinya di luar provinsi |
| `boundary_version`, `pipeline_version` | text | Untuk mengulang hasil persis |

**Status per source** (`upsert_source_status`, satu baris per `source_id`, untuk FR-14/NFR-13): `last_poll_at_utc`, `last_success_at_utc`, `consecutive_failures`, `state` (`ok` \| `degraded`), `latest_acq_datetime_utc` (maks sepanjang waktu, tidak pernah mundur). Ambang `warning`/`stale` (NFR-13) dihitung API dari field terakhir ini.

## 9. Rejected store

`rejected/<run_id>.jsonl`, satu baris per baris yang ditolak: `run_id, source_file, line_no` (1 = header), `reason_code, detail, raw_line` (teks asli persis). File yang ditolak di S3 tidak disalin: run log menunjuk file di raw zone. Event `OUTSIDE` bukan penolakan dan tidak disimpan di sini (dapat dibentuk ulang dari raw zone kapan saja, CE-03). Tidak pernah memuat MAP_KEY (yang disimpan baris CSV, bukan URL).

## 10. Semantik re-run dan idempotensi

**Definisi terukur.** Untuk himpunan file raw zone `F`, `boundary_version` `b`, dan `pipeline_version` `v`, memproses `F` sebanyak berapa pun kali, dengan urutan unit backfill apa pun, termasuk dengan crash lalu resume di titik mana pun, menghasilkan nilai yang **identik** untuk:

| # | Ukuran | Cara hitung |
|---|---|---|
| I-1 | Jumlah event di Cassandra | `count` per `(satellite, source_acq_date_utc)` |
| I-2 | Checksum isi event | SHA-256 atas baris JSON kanonis (`sort_keys`, field `CONTENT_FIELDS` saja), diurutkan per `detection_id`. Field muat dikecualikan (CE-04) |
| I-3 | Agregat | Checksum atas semua baris agregat |
| I-4 | Cakupan | Checksum atas record cakupan tanpa `run_id` |
| I-5 | Hitungan run per file | `(rows_read, events_loaded, outside_count, rejected_by_reason, duplicate_rows)` sama untuk `sha256` yang sama |

Lulus = selisih 0 di kelima ukuran (NFR-15, NFR-31). File poll incremental di-replay dalam urutan `fetched_at_utc` naik. Dengan urutan itu hasilnya deterministik juga untuk kasus FIRMS mengubah nilai (`changed` = 0 dalam 106 poll Fase 1, tetapi perilaku setelah 2 hari `UNKNOWN`).

**Harness (A-P5):** (a) muat sampel 2×, bandingkan I-1…I-5; (b) acak urutan unit, bandingkan; (c) bunuh proses di tengah S7, jalankan ulang, bandingkan; (d) hapus `state/`, jalankan ulang, bandingkan.

**Skenario re-run**

| Skenario | Perilaku | Hasil |
|---|---|---|
| Backfill dijalankan ulang | Unit di checkpoint dilewati | Tidak ada tulisan |
| `--force` / `state/` hilang | Semua unit dari raw zone, 0 transaksi | Sama (I-1…I-5) |
| Crash di tengah S7 | Checkpoint tidak maju, unit diulang | Sama. Upsert menimpa, agregat dihitung ulang |
| Crash setelah S7, sebelum S8 | Unit diulang | Sama. Run lama tidak tercatat, run baru tercatat |
| Duplikat di satu file (DQ-08) | Pemilihan tetap (S5) | Event sama di setiap run |
| Deteksi yang sama di beberapa file poll | Upsert ID yang sama | 1 baris. Field muat menunjuk file terakhir (sah, CE-04) |
| FIRMS menghapus deteksi dari jendela | Upsert tidak menghapus | Event tetap ada (`ASSUMPTION`: tidak teramati di Fase 1). Diperbaiki kelak oleh penggantian SP (A-P7-003) |
| SP terbit untuk tanggal yang sudah NRT | SP_END tetap (ETL-02) | NRT tetap sampai rekonsiliasi disetujui (HD-27) |
| Versi batas berganti | Muat ditolak (ETL-09) | Tidak ada campuran versi |
| Kode diperbaiki (`pipeline_version` baru) | Backfill `--force` | Event ditimpa dengan ID yang sama. Rumus ID hanya berubah lewat CR (major) |

## 11. Penjaga kuota

Kuota FIRMS: 5.000 transaksi / 10 menit, satu MAP_KEY dipakai bersama tim (`VERIFIED`). Biaya: 2 transaksi per hari data untuk bbox Indonesia (`VERIFIED`, diukur 2026-11-19).

| Mode | Biaya | Penjaga |
|---|---|---|
| Incremental | 4 transaksi/source/poll (N = 2), maks 10 (N = 5). ±8 per siklus ≈ 5,3 per 10 menit | Tidak ada pemeriksaan sebelum request (ETL-08). Respons kuota/error → `FAILED`, dicoba siklus berikutnya |
| Backfill | 10 per unit 5 hari. Unduh ulang penuh 2023-01-01 … 2026-11-28 = 2.797 hari-satelit ≈ **5.594 transaksi** (dihitung dari biaya terukur). Dengan raw zone Fase 1, hanya tanggal baru yang berbayar | Sebelum setiap request API: `mapkey_status`. Bila `current_transactions + biaya > FIRMS_QUOTA_SOFT_LIMIT (4.000)`, tunggu 60 s. Lebih dari 15 menit → unit `FAILED` (`QUOTA_WAIT_TIMEOUT`). Batas 4.000 menyisakan 1.000 untuk poller dan anggota lain (pola Fase 1). Bila `mapkey_status` sendiri tidak terbaca (jaringan, HTTP ≠ 200, isi tanpa `current_transactions`): peringatan di log, lalu request data **tetap dikirim tanpa cek kuota**; bila kuota memang habis, penolakan FIRMS menjadi kegagalan fetch biasa (retry §4) (keputusan R1, 2026-12-07) |

API FIRMS tidak pernah dipanggil dari test atau CI. Test memakai file raw zone/fixture.

**Konfigurasi** (environment; template `.env.example` milik area lain, lihat §13): `FIRMS_MAP_KEY`, `DATA_DIR=data`, `POLL_INTERVAL_SECONDS=900`, `SP_END_DATE_N20=2026-07-31`, `SP_END_DATE_N21=2026-07-31`, `FIRMS_QUOTA_SOFT_LIMIT=4000`. Bbox dan header terdaftar adalah konstanta kode, bukan konfigurasi.

## 12. Edge case

| Kasus | Perlakuan |
|---|---|
| Pergantian hari UTC di tengah siklus | `today_utc` diambil sekali di awal siklus. Jendela tetap konsisten untuk kedua satelit |
| Jam server meleset | `ASSUMPTION`: host memakai NTP. Jendela eksplisit (ETL-03) mencegah server FIRMS dan pipeline memakai "hari ini" yang berbeda |
| Respons 200 tetapi berisi pesan error (MAP_KEY salah, kuota) | Isi tidak diawali `latitude` → `FIRMS_ERROR`. Isi dicatat setelah redaksi. MAP_KEY salah berulang → `degraded` setelah 3 siklus |
| File hanya header (0 baris) | Valid. Cakupan menilai tanggalnya (ETL-10) |
| Respons terpotong | Baris terakhir yang rusak ditolak (`MISSING_FIELD`/`NON_NUMERIC`). Poller sembuh sendiri di poll berikutnya karena jendela diambil ulang utuh. Backfill: `rejected_count > 0` terlihat di run log, file dihapus manual lalu unit diulang |
| Malam lintas tanggal lokal | Agregat dihitung ulang untuk `[DATE, DATE+N]` lokal (S7) |
| Hari ini belum ada lintasan | Cakupan `OPEN`, bukan `INCOMPLETE_DAY` |
| Satelit berhenti/padam (seperti S-NPP) | 0 baris → `INCOMPLETE_DAY` untuk tanggal yang lewat. `latest_acq_datetime_utc` tidak maju → `stale` (NFR-13) |
| Lintasan dengan semua titik OUTSIDE | `events_loaded = 0`, tetapi `latest_acq_datetime_utc` tetap maju (§8) |
| Dua poller untuk satu database (laptop + cloud) | Dilarang secara operasional (satu poller per database). Bila terjadi, event tetap benar (upsert), hanya agregat yang sesaat bisa usang sampai poll berikutnya |
| Disk penuh / crash saat menulis raw | Gagal di S2. `*.tmp` dibersihkan. Tidak ada file setengah jadi di raw zone |
| Notasi ilmiah koordinat, `type` SP kosong, tanggal tidak nyata | Mengikuti [02 §11a](02-canonical-event-contract.md#11a-edge-case) (diterima / CE-09 / `CONTRACT_VIOLATION`) |

## 13. Source adapter (OQ-28) dan masukan untuk tugas lain

**Source adapter.** Adapter FIRMS mencakup S1–S3 (rencana, ambil, validasi file) dan menghasilkan baris teks berkolom FIRMS beserta metadata `(source_id, DATE, N, sha256, fetched_at_utc)`. S4–S8 tidak tahu dari mana file berasal. Sumber *Could* (NOAA NODD + SNS) cukup menambah adapter yang menghasilkan bentuk yang sama, tanpa mengubah tahap sesudahnya.

| Penerima | Masukan |
|---|---|
| **R2: B-P3-001/002, B-P5-002** | Antarmuka writer yang dibutuhkan pipeline, semuanya idempoten: `upsert_events(events)`, `recompute_aggregates(satellite, local_dates)` (semua provinsi, nilai absolut), `upsert_coverage(records)` (kunci `(satellite, date_utc)`, status `COMPLETE`/`INCOMPLETE_DAY`/`OPEN`, mendukung Q-07), `record_run(run)` (kunci `run_id`, Q-08, bucket per bulan), `upsert_source_status(status)`, `upsert_outside_counts(records)` (kunci `(source_acq_date_utc, satellite, confidence_raw)`, nilai absolut `outside_count` (semua tipe) dan `veg_outside_count` (`processing_level = 'SP'` dan `type = 0`, selalu 0 untuk NRT; untuk filter `exclude_non_veg`) dari hitungan OUTSIDE S6 satu file; untuk setiap tanggal UTC di jendela file, kombinasi yang bernilai 0 dihapus, sehingga file yang diproses terakhir, urut `fetched_at_utc` naik, menentukan nilai; tidak pernah menjumlahkan `ingest_runs.outside_count`; aturan [04-aggregates §3.3](../database/04-aggregates.md)). Bentuk field: §8 dan ETL-10. **Dikonfirmasi R2** di B-P3-002 ([03-data-model §2.2](../database/03-data-model.md)) dan B-P3-003 (CR-05, 2026-12-05) |
| **R3: C-P3-002, C-P4/P5 deploy** | `/pipeline/status` membaca status per source (§8). `degraded` = `consecutive_failures ≥ 3`. Ambang NFR-13 dari `latest_acq_datetime_utc`. Container poller dan backfill berbagi volume `DATA_DIR`. Variabel lingkungan §11 untuk `.env.example` |
| **A-P5-002…** | Implementasi S1–S8. Test: setiap reason code (positif/negatif) dan urutan §7, invarian §7, rumus N (ETL-03, termasuk 48 jam dan > 5 hari), harness I-1…I-5 (§10), kunci backfill, redaksi MAP_KEY di `error_detail` |
| **A-P7-003** | Rekonsiliasi = mengubah SP_END + menghapus NRT per `(satellite, source_acq_date_utc)` + memuat SP + menghitung ulang agregat + `upsert_outside_counts` dari file SP (CR-05). Butuh HD-27 |
| **X-P3-901** | Spesifikasi ini masuk syarat G3 |

## 14. Asumsi dan hal terbuka

| Item | Label |
|---|---|
| Biaya 2 transaksi/hari data juga berlaku untuk jendela poll NRT (bbox sama) | `ASSUMPTION` (diukur untuk Area API, 01-source-inventory) |
| Latensi NRT < 24 jam (dasar N = 2) | `ASSUMPTION` (teramati 1,8–±9 jam dalam 2 hari) |
| FIRMS mengembalikan byte identik bila isi sama (efektivitas ETL-04) | `UNKNOWN`, diukur A-P5. Kebenaran hasil tidak bergantung padanya |
| NRT tidak diubah atau dihapus setelah terbit | `VERIFIED` ±2 hari (106 poll), sesudahnya `UNKNOWN` |
| Waktu tulis writer per batch (NFR-11) | `UNKNOWN`, diukur B-P5-002/A-P5 |
| Stabilitas endpoint `missing_data` | `UNKNOWN` (internal) |
| Ambang kunci yatim 30 menit, ambang kuota 4.000, tunggu kuota maks 15 menit | `RECOMMENDATION` |
| Antarmuka writer (§13) | Dikonfirmasi R2 (B-P3-002/003, CR-05) |
| ETL-01…ETL-10 | `PENDING` persetujuan R1 |
