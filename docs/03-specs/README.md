# 03 — Spesifikasi & Kontrak (Fase 3)

> Indeks spesifikasi Fase 3 dan laporan konsistensi lintas kontrak untuk gerbang **G3** (`X-P3-901`).
> Penyusun: agen Claude Code atas izin Abi Funn (R2, koordinator), dijalankan bersama Lanang (R1), 2026-12-05.
> Label: [legenda](../00-discovery/README.md#label-status-informasi). Kerangka kontrak: [06-interface-contracts](../10-execution-plan/06-interface-contracts.md).

## 1. Daftar spesifikasi

| Kontrak / dokumen | Pemilik | Artefak | Versi | Tugas |
|---|---|---|---|---|
| B. ETL → Cassandra (canonical event) | R1 (Lanang) | [data/02-canonical-event-contract.md](data/02-canonical-event-contract.md) + [samples/](data/samples/) | 1.0.0 | A-P3-001 |
| Spesifikasi ETL dua mode | R1 (Lanang) | [data/03-etl-spec.md](data/03-etl-spec.md) | 1.2.0 | A-P3-002 |
| Semantik data (SEM-xx) | R1 (Lanang) | [data/01-data-semantics.md](data/01-data-semantics.md) | — | A-P2-001 (G2) |
| C. Cassandra → Backend: access patterns | R2 (Abi Funn) | [database/02-access-patterns.md](database/02-access-patterns.md) | 1.0.1 | B-P3-001 |
| C. Model data + skema CQL | R2 (Abi Funn) | [database/03-data-model.md](database/03-data-model.md), [database/schema-v1.cql](database/schema-v1.cql) | 1.0.0 | B-P3-002 |
| C. Strategi agregat & rebuild | R2 (Abi Funn) | [database/04-aggregates.md](database/04-aggregates.md) | 1.0.0 | B-P3-003 |
| Rencana eksperimen Cassandra | R2 (Abi Funn) | [database/05-experiment-plan.md](database/05-experiment-plan.md) | — | B-P3-004 |
| D. Backend → Frontend (OpenAPI) | R3 (Zita) | [api/openapi.yaml](api/openapi.yaml), [api/01-api-notes.md](api/01-api-notes.md) | 1.0.3 | C-P3-002 |
| Arsitektur + ADR-001/002 | R3 (Zita) | [architecture/01-architecture.md](architecture/01-architecture.md), [adr/](architecture/adr/) | — | C-P3-001 |
| ADR-003/004 (deployment, keamanan) | R3 (Zita) | [adr/ADR-003-deployment.md](architecture/adr/ADR-003-deployment.md), [adr/ADR-004-security.md](architecture/adr/ADR-004-security.md) | — | C-P3-003 |
| E. Frontend → User (UI spec) | R4 (Abigail) | [ui/01-ui-spec.md](ui/01-ui-spec.md) + [wireframes/](ui/wireframes/) | — | D-P3-001 |

Keputusan tim atas isi dokumen di atas (2026-12-05) dicatat di [12-human-decision-register](../10-execution-plan/12-human-decision-register.md#diputuskan-di-g3-2026-12-05).

## 2. Laporan konsistensi lintas kontrak (`X-P3-901`, 2026-12-05)

Basis: `main` `91480e2` (setelah PR #55, B-P3-003). Kriteria penerimaan: **0 ketidakcocokan terbuka saat G3 disetujui**.

**Hasil akhir (2026-12-06): 0 ketidakcocokan terbuka.** Pemeriksaan pertama (2026-12-05) menemukan K-1…K-4; persetujuan bersyarat Zita atas skema menambah K-5. Semuanya tertutup lewat CR-05…CR-09. Tidak ada ketidakcocokan nama atau tipe field.

### 2.1 Cara memeriksa

Skrip sekali pakai (tidak di-commit) membaca keempat lapisan, lalu membandingkan nama field, tipe, dan nilai enum:

| Lapisan | Sumber yang dibaca |
|---|---|
| Canonical | `data/samples/canonical-event.schema.json` (30 field) |
| CQL | `database/schema-v1.cql` (10 tabel) |
| OpenAPI | `api/openapi.yaml` (35 skema, 158 field daun, 10 operasi + `x-query`) |
| UI | `ui/01-ui-spec.md` §7 (29 baris elemen ↔ operasi ↔ field) |

Pemeriksaan semantik (status cakupan, aturan turunan) dibaca langsung dari SEM-08, API-xx, dan ETL §8/§13.

### 2.2 Jejak field lintas lapisan

Kolom UI berisi ID elemen di [ui-spec §7](ui/01-ui-spec.md). "—" = field tidak dipakai di lapisan itu (sah; bukan ketidakcocokan).

| Canonical (A-P3-001) | CQL (B-P3-002) | OpenAPI (C-P3-002) | UI (D-P3-001) |
|---|---|---|---|
| `detection_id` (sha256 hex) | `detections_by_province_date.detection_id` text, `detections_by_source_date` | `DetectionFeature.id` | (identitas fitur peta) |
| `source_id` | `detections_by_province_date`, `ingest_runs`, `ingest_source_files` | `SourceStatus.source_id`, `Run.source_id` | ST-1, ST-3 |
| `processing_level` (SP/NRT) | `detections_by_province_date`; agregat: `processing_levels` set<text> | `DetectionProperties.processing_level`; `TimelinePoint.processing_level` (SP/NRT/MIXED, turunan dari set, API-04) | DB-4, DB-7, ST-1 |
| `version_raw` | `detections_by_province_date` | `DetectionProperties.version_raw` | DB-7 |
| `satellite` (N20/N21) | semua tabel layanan | `Satellite` enum, filter `satellite` | CP-1, DB-1, DB-5…8, SH-2d, SH-3, ST-1 |
| `instrument` | `detections_by_province_date` | — | — |
| `acq_datetime_utc` | `detections_by_province_date` (clustering), `detections_by_source_date` | `DetectionProperties.acq_datetime_utc` | DB-7 |
| `source_acq_date_utc` | `detections_by_province_date`, `detections_by_source_date` (partisi), `daily_outside_counts` | — (dasar `outside_count`, API-02) | DB-3 (keterangan "per tanggal UTC") |
| `local_date` | `detections_by_province_date` (partisi), `daily_province_aggregates`, `daily_frp_histogram` | `DetectionProperties.local_date`; `date_from`/`date_to` lokal | DB-7, SH-2a |
| `local_tz` | `detections_by_province_date`, `metadata_registry` | `Province.local_tz` | DB-7, SH-2b |
| `latitude`, `longitude` | `detections_by_province_date` double | `geometry.coordinates` `[lon, lat]` (API-07) | DB-6 |
| `region_status` | `detections_by_province_date` (selalu `INSIDE`; OUTSIDE tidak disimpan, CE-03) | — (OUTSIDE hanya `outside_count`) | DB-3 |
| `province_code` (38 kode + null) | `detections_by_province_date` (partisi), agregat, `metadata_registry.entry_key` | `ProvinceCode` (38 kode, sama persis) | CP-1, DB-1, DB-3, DB-5, DB-6, DB-8, SH-2b |
| `province_name` | `detections_by_province_date`, `metadata_registry` | `Province.name`, `RankingItem.province_name` | DB-5, SH-2b |
| `boundary_version` | `detections_by_province_date`, `metadata_registry`, `ingest_runs` | `Meta.boundary_version`, `DetectionCollection.boundary_version` | CP-3, DB-6, DB-7, SH-5 |
| `frp` | `detections_by_province_date` (clustering), agregat: `frp_bin` 8 bin | `DetectionProperties.frp`; `FrpBin.bin` (8 label sama persis) | DB-7, DB-8 |
| `bright_ti4`, `bright_ti5`, `scan`, `track` | `detections_by_province_date` double | — | — |
| `confidence_raw` (l/n/h) | `detections_by_province_date`, semua agregat (kunci, RC-03) | `ConfidenceRaw` enum, filter `confidence` | DB-7, SH-2c |
| `confidence_class` | `detections_by_province_date` | `ConfidenceClass` enum | — |
| `daynight` | `detections_by_province_date` | `DetectionProperties.daynight` | DB-7 |
| `type` (0–3/null) | `detections_by_province_date` int; agregat: `veg_detection_count` (SEM-05) | `DetectionProperties.type`; filter `exclude_non_veg` | DB-7, SH-2e |
| `dq_flags` | `detections_by_province_date` set<text> | `DetectionProperties.dq_flags` | — |
| `source_file` | `detections_by_province_date`, `ingest_runs`, `ingest_source_files` (kunci) | — | — |
| `source_file_sha256`, `fetched_at_utc` | hanya `ingest_source_files` (dinormalisasi, CE-04) | — | — |
| `ingest_run_id` | `detections_by_province_date`, `ingest_source_files` | `Run.run_id` (dari `ingest_runs.run_id`) | ST-3 |

Field non-canonical:

| Sumber | CQL | OpenAPI | UI |
|---|---|---|---|
| Run log ETL §8 (28 field) | `ingest_runs` (28 field + kunci partisi `run_month`) | `Run` | ST-3 |
| Status sumber ETL §8 (`state` ok/degraded, `consecutive_failures`, `last_*`) | `metadata_registry` (`entry_type='SOURCE'`) | `SourceStatus` (+ `freshness`, `data_age_hours` dihitung API, API-13) | SH-3, ST-1 |
| Cakupan ETL-10 (`COMPLETE`/`INCOMPLETE_DAY`/`OPEN` per tanggal UTC) | `incomplete_days.status` | `incomplete_dates` (UTC); `TimelinePoint.status` `COMPLETE`/`INCOMPLETE`/`PARTIAL` per tanggal **lokal** (turunan SEM-08 butir 2–3, API-03) | CP-4, DB-1, DB-4 |
| Agregat (B-P3-003) | `daily_province_aggregates`, `timeline_aggregates`, `daily_frp_histogram` (`detection_count`, `veg_detection_count`) | `count`, `total_detections`, `by_confidence`, `bins[].count` | DB-1, DB-4, DB-5, DB-8 |
| Ringkasan sistem | `metadata_registry` `SYSTEM` (`min_date`, `max_date`, `data_updated_at`) | `Meta.data_range`, `data_updated_at` | SH-2a, SH-4 |

### 2.3 Hasil cek otomatis

| Cek | Hasil |
|---|---|
| Field canonical → kolom CQL | 30/30 terpetakan; `source_file_sha256` dan `fetched_at_utc` sengaja hanya di `ingest_source_files` (CE-04). Kolom `detections_by_province_date` yang bukan field canonical: 0 |
| Field OpenAPI → sumber | Setiap field daun berasal dari kolom CQL, turunan yang dicatat di API-01…API-14 (hitungan, `freshness`, `rank`, `truncated`), atau konfigurasi (`limits`, `defaults`, `frp_bins`) |
| Field & operasi UI §7 → OpenAPI | 29 baris; operasi tidak dikenal: 0; nama field tidak dikenal: 0 |
| Enum | `satellite`, `confidence_raw`, `confidence_class`, `local_tz`, `processing_level`, `province_code` (38), label `frp_bin` (8), `RunStatus` (4), `Run.mode` (2), `SourceStatus.state` (2): sama di semua lapisan yang memakainya |
| Run log ETL §8 → `ingest_runs` | 28/28; kolom tambahan hanya `run_month` (kunci partisi, 03-data-model §1) |
| Tabel ↔ Q-xx | Q-01…Q-08 masing-masing punya tabel; 2 tabel internal ETL (`detections_by_source_date`, `ingest_source_files`) dipakai writer, bukan jalur baca aplikasi |
| `ALLOW FILTERING` / tipe `counter` di `schema-v1.cql` dan `db/` | 0 / 0 |
| `validate_openapi.py` (openapi-spec-validator 0.8.4) | `[spec] OK (OpenAPI 3.1)`, `69 contoh diperiksa pada 10 operasi`, `ERRORS: 0` |
| `validate_samples.py` | schema 26/26, rules 26/26, coverage, selftest 34, edge 156/156: `RESULT: PASS` (trace dilewati, tanpa `--data-dir`) |

### 2.4 Ketidakcocokan terbuka

| ID | Ketidakcocokan | Pemilik perbaikan | Cara menutup | CR |
|---|---|---|---|---|
| ~~K-1~~ **tertutup** | Antarmuka writer. [ETL §13](data/03-etl-spec.md#13-source-adapter-oq-28-dan-masukan-untuk-tugas-lain) mencantumkan 5 metode writer dan masih meminta konfirmasi R2; header ETL masih `PENDING: antarmuka writer`. [03-data-model §2.2](database/03-data-model.md) dan [04-aggregates §3.3](database/04-aggregates.md) memakai metode ke-6 `upsert_outside_counts(records)`, yang sudah dikonfirmasi R1 (catatan `disetujui:` B-P3-002, 2026-12-04) tetapi belum tertulis di ETL. | R1 (Lanang), `docs/03-specs/data/` | Patch ETL §13: tambah `upsert_outside_counts` (kunci `(source_acq_date_utc, satellite, confidence_raw)`, nilai absolut, aturan §3.3 B-P3-003) dan tandai antarmuka writer dikonfirmasi R2 | [CR-05](../change-requests/CR-05.md) |
| ~~K-2~~ **tertutup** | Replay poll offline. [04-aggregates §4.3](database/04-aggregates.md) langkah 4 butuh subperintah/flag `replay-poll` (replay `raw/{source_id}/poll/` urut `fetched_at_utc` naik, tanpa API). [ETL §4](data/03-etl-spec.md) hanya punya `backfill` yang membaca `{DATE}_{N}d.csv`. | R1 (Lanang), `docs/03-specs/data/` | Tambah mode replay poll di ETL (§4/§10), atau R2 mengganti langkah 4 dengan alat yang sudah ada | [CR-06](../change-requests/CR-06.md) |
| ~~K-3~~ **tertutup** (PR #58, #59; R3 setuju 2026-12-06) | Koreksi review R3 atas UI spec belum masuk. Catatan `disetujui:` D-P3-001 (2026-12-03): koreksi G-4 (rumus `exclude_non_veg`: nonaktif bila `date_to` > `sp_end_date`), G-8 (istilah `PARTIAL`/`INCOMPLETE`), dan 3 catatan perilaku "masuk PR berikutnya". `ui/01-ui-spec.md` terakhir berubah 2026-12-01, dan §9 masih mencantumkan G-1…G-9 sebagai pertanyaan terbuka. | R4 (Abigail), `docs/03-specs/ui/` | PR D-P3-001 lanjutan: terapkan G-4, G-8, 3 catatan perilaku, dan tulis jawaban R3 untuk G-1…G-9 | [CR-07](../change-requests/CR-07.md) |
| ~~K-4~~ **tertutup** | Jejak Q-xx `/pipeline/status`. `PipelineStatus.sources[]` dibaca dari `metadata_registry` (tabel Q-01, [03-data-model §1](database/03-data-model.md)), tetapi `x-query` `getPipelineStatus` hanya `[Q-08]` dan baris Q-01 di access patterns hanya menyebut `/meta`, `/ready`. | R3 (Zita) untuk `openapi.yaml`; R2 untuk `02-access-patterns.md` | `x-query: [Q-08, Q-01]` di `getPipelineStatus`; tambah `/pipeline/status` di baris Q-01 | [CR-08](../change-requests/CR-08.md) |
| ~~K-5~~ **tertutup** (PR #60) | `outside_count` tidak bisa disaring `exclude_non_veg`: `daily_outside_counts` tidak punya hitungan vegetasi, dan kontrak API tidak menjelaskan perilakunya (syarat persetujuan A4 dari Zita, 2026-12-05). | R2 (skema), R1 (ETL), R3 (OpenAPI) | Kolom `veg_outside_count` (SP, `type = 0`) di skema, S6/S7/§13 ETL 1.2.0, deskripsi `outside_count` OpenAPI 1.0.2. Dicek ulang 2026-12-06: definisi sama di 5 dokumen; `validate_openapi` `ERRORS: 0`; `validate_samples` `RESULT: PASS` | [CR-09](../change-requests/CR-09.md) |

### 2.5 Sudah dicek, bukan ketidakcocokan

- **Status cakupan beda nama.** CQL menyimpan status per tanggal UTC (`INCOMPLETE_DAY`/`OPEN`). API melaporkan per tanggal lokal (`INCOMPLETE`/`PARTIAL`) dengan aturan [SEM-08](data/01-data-semantics.md) butir 2–3 (API-03). `PARTIAL` diturunkan dari `latest_acq_datetime_utc`, bukan dari `OPEN`.
- **`outside_count` per tanggal UTC** sementara filter per tanggal lokal: disengaja (API-02, SEM-03); UI memberi keterangan (G-5).
- **Atribusi di `/meta` (G-1)** belum ada field-nya: ditunda sebagai versi minor OpenAPI setelah teks final (HD-25), sudah tercatat di api-notes.
- **Library grafik:** Recharts (HD-14). Belum ada di `web/package.json` dan belum disebut di ADR-001; ditambahkan oleh pemiliknya (tindak lanjut, bukan ketidakcocokan kontrak).
- **Header status dokumen** masih `DRAF` / "menunggu review silang R3" (02-access-patterns). Review R3 sudah tercatat di `disetujui:` B-P3-001. Header diganti pemiliknya saat GATE-G3 dicatat.

## 3. Penutupan GATE-G3

1. CR-05, CR-06, CR-08 diterapkan (PR #57, 2026-12-05); CR-07 (PR #58, #59) dan CR-09 (PR #60), 2026-12-06.
2. Pemeriksaan ulang 2026-12-06: 0 ketidakcocokan terbuka (§2.4).
3. `GATE-G3` dicatat di tracker dengan persetujuan tim 4/4 (2026-12-05; syarat A4 Zita terpenuhi 2026-12-06). Tag `g3-approved` dipasang otomatis oleh `gate-tag.yml`.

Tindak lanjut yang tidak menghalangi G3: Recharts (HD-14) dan catatan `cassandra-driver` di Windows + Python 3.13 (API/ETL dijalankan di container) ditambahkan ke ADR-001 oleh R3.
