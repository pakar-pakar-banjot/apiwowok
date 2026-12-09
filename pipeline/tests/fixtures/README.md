# Fixtures uji pipeline (A-P4-001)

Subset kecil data FIRMS **nyata** dari raw zone Fase 1, ditambah golden output. Total ±36 KB (batas 1 MB, dicek
`test_fixtures_stay_under_1_mb`). Tidak ada baris yang diedit (keputusan R1, 2026-12-01). Kasus baris rusak untuk
aturan DQ diuji di A-P5 dengan baris yang dibuat di kode test.

| Path | Isi |
|---|---|
| `firms/<source_id>/<file>.csv` | Header + baris terpilih, disalin byte demi byte dari `data/firms/raw/<source_id>/<file>.csv` (urutan sumber) |
| `cases.csv` | Satu baris per kasus: nama kasus, letak baris di fixture dan di file sumber, SHA-256 file sumber, `fetched_at_utc`, dan hasil pencarian provinsi (`province_code`, `province_name`, `n_polygon_hits`; kosong = `OUTSIDE`) |
| `golden/canonical-events.jsonl` | Canonical event yang diharapkan, urutan sama dengan `cases.csv`; `ingest_run_id = fixture-A-P4-001` |

**Kasus (26).** Baris yang sama dengan sampel A-P3-001 ([`canonical-events.sample.cases.csv`](../../../docs/03-specs/data/samples/canonical-events.sample.cases.csv)):
per source (NOAA-20/21 × SP/NRT) siang, malam lintas tanggal, dan `OUTSIDE`; malam lintas tanggal di WIB, WITA, WIT;
type 1/2/3; `TI4_SATURATED`; confidence `l`; `FRP_ZERO`; `MULTI_POLYGON`; latitude notasi ilmiah.

**Provinsi.** Geometri batas BIG tidak di-commit (keputusan R1, 2026-12-01). `build_fixtures.py` menghitung provinsi
terhadap snapshot penuh (checksum diverifikasi) dan hanya menyimpan hasilnya di `cases.csv`. `test_fixtures.py`
memeriksa S4 (baris → event) dengan provinsi dari `cases.csv`.

**Point-in-polygon (S6, A-P5-004).** `test_region.py` punya dua kelompok test:

| Kelompok | Butuh snapshot BIG | Jalan di CI |
|---|---|---|
| Loader + checksum, aturan poligon (lubang, multipoligon, poligon pertama, tanpa snapping), indeks vs pemeriksaan semua sisi, pemisahan INSIDE/OUTSIDE. Geometrinya dibuat di kode test | tidak | ya |
| Golden `test_real_snapshot_*`: provinsi dan jumlah poligon 26 kasus `cases.csv`, dan event golden dibentuk ulang dari baris mentah + lookup | ya | **tidak** (dilewati, tercetak sebagai `SKIPPED`) |

Kelompok golden membaca snapshot dari `DATA_DIR` (default `data/` di root repo). Di worktree, arahkan ke checkout
utama:

```bash
DATA_DIR=D:/Kuliah/apiwowok/data uv run --project pipeline pytest pipeline
```

Pembanding terhadap seluruh hasil Fase 1 (`data/firms/profile/coord_assign.csv`; keluar 0 hanya bila selisih 0):

```bash
uv run --project pipeline python pipeline/scripts/compare_coord_assign.py --data-dir D:/Kuliah/apiwowok/data
```

**Membangun ulang** (butuh `data/` lokal; hasil identik bila raw zone sama):

```bash
uv run --project pipeline python pipeline/scripts/build_fixtures.py --data-dir D:/Kuliah/apiwowok/data
```

Skrip berhenti bila checksum batas atau file mentah tidak cocok dengan manifest, atau bila event berbeda dari sampel
A-P3-001 yang sudah disetujui.

`.gitattributes` di folder ini menjaga akhir baris LF seperti aslinya, juga di checkout Windows.

## Atribusi

- Data hotspot: NASA FIRMS, VIIRS 375 m NOAA-20/NOAA-21 (data publik). Kalimat atribusi resmi:
  [01-source-inventory §1.2](../../../docs/01-dataset/01-source-inventory.md). Hotspot ≠ kebakaran terkonfirmasi.
- Provinsi di `cases.csv` diturunkan dari batas wilayah Badan Informasi Geospasial (BIG), Batas Wilayah Administrasi
  edisi Juni 2026 ([05-boundary-sources](../../../docs/01-dataset/05-boundary-sources.md)).
