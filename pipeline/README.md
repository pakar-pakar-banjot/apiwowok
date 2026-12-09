# pipeline/ — ETL NusaFire (Role A, R1)

Paket pipeline (A-P4-001): `pyproject.toml` + `uv.lock`, modul `src/nusafire_pipeline/` (satu modul per tahap ETL
S1–S8, [03-etl-spec §3](../docs/03-specs/data/03-etl-spec.md#3-tahap); implementasi di A-P5), dan test di `tests/`
dengan fixtures data nyata ([`tests/fixtures/README.md`](tests/fixtures/README.md)). Jalankan test dari root repo:

```bash
uv sync --project pipeline
uv run --project pipeline pytest pipeline
```

Test golden penetapan provinsi (S6) butuh snapshot batas BIG di `DATA_DIR`, yang tidak di-commit. Tanpa snapshot
test itu dilewati (`SKIPPED`); cara menjalankannya ada di [`tests/fixtures/README.md`](tests/fixtures/README.md).

Sisa dokumen ini berisi **panduan tooling Python bersama** (A-P4-002) yang berlaku untuk **semua kode Python di repo**: `pipeline/`, `api/`, `db/`,
`deploy/`, dan skrip di `docs/`. Konfigurasinya ada di [`ruff.toml`](../ruff.toml) dan
[`.pre-commit-config.yaml`](../.pre-commit-config.yaml).

## 1. Istilah singkat

| Istilah | Artinya | Alat di repo ini |
|---|---|---|
| **Lint** | Analisis statis: membaca kode tanpa menjalankannya untuk mencari bug yang mungkin terjadi (import tak terpakai, variabel tak terdefinisi) dan pola yang dilarang | `ruff check` |
| **Format** | Menata ulang tampilan kode (spasi, pemecahan baris, tanda kutip). Tidak mengubah arti kode | `ruff format` |
| **Type check** | Memeriksa apakah tipe data cocok (mis. `str` dikirim ke fungsi yang meminta `int`) | **Belum ada.** Lihat §6 |
| **ruff** | Satu alat yang melakukan lint *dan* format. Jadi "ruff" adalah alatnya, sedangkan "lint" dan "format" adalah pekerjaannya | versi dikunci di `.pre-commit-config.yaml` |
| **pre-commit** | Pelari *hook*: menjalankan semua pemeriksaan otomatis setiap `git commit`, dan menolak commit bila ada yang gagal | `pre-commit` |
| **gitleaks** | Pemindai rahasia (token, API key) pada perubahan yang akan di-commit | hook `gitleaks` |

## 2. Setup sekali per clone

Python **3.13** sesuai [ADR-001](../docs/03-specs/architecture/adr/ADR-001-stack-versions.md). Laptop boleh 3.11–3.13;
image Docker dan CI memakai 3.13.

```bash
# Dengan uv (disarankan; uv bisa mengunduh Python 3.13 sendiri)
uv venv --python 3.13 .venv
uv pip install --python .venv pre-commit

# Tanpa uv
python3.13 -m venv .venv                  # Windows: py -3.13 -m venv .venv
.venv/bin/pip install pre-commit          # Windows: .venv\Scripts\pip install pre-commit

source .venv/bin/activate                 # Windows: .venv\Scripts\activate
pre-commit install                        # WAJIB: memasang hook ke git clone ini
pre-commit run --all-files                # cek seluruh repo; harus lulus
```

- `.venv/` di root diabaikan Git dan hanya berisi alat. Dependensi tiap komponen (pytest, pandas, cassandra-driver, …)
  dikunci di lock file komponennya (ADR-001).
- ruff tidak perlu dipasang sendiri: pre-commit memasang versi yang dikunci. Run pertama butuh internet dan ±1–2 menit
  (gitleaks dibangun dari sumber Go; pre-commit mengunduh Go sendiri bila belum ada).

## 3. Apa yang dicek setiap commit

| Hook | Memeriksa | Bila gagal |
|---|---|---|
| `end-of-file-fixer` | File diakhiri tepat satu baris baru | Memperbaiki file sendiri; `git add` lagi lalu commit ulang |
| `check-added-large-files` | File baru > 500 KB | Jangan commit file besar/data |
| `check-merge-conflict` | Sisa penanda konflik `<<<<<<<` | Selesaikan konfliknya |
| `check-yaml`, `check-toml` | Sintaks YAML/TOML | Perbaiki sintaks |
| `detect-private-key` | Private key (`-----BEGIN … PRIVATE KEY-----`) | Hapus dari file |
| `ruff-check` | Aturan lint (§4) | Lihat §5 |
| `ruff-format` | Format (§4) | Memformat file sendiri; `git add` lagi lalu commit ulang |
| `gitleaks` | Token/API key umum di perubahan yang di-stage | Hapus rahasia; bila sudah ter-commit, rotasi key |
| `forbid-firms-map-key` | MAP_KEY FIRMS di file (`MAP_KEY=…`, di URL API/WFS) | Baca dari environment (`FIRMS_MAP_KEY`), jangan ditulis |
| `forbid-env-files` | File `.env`, `.env.*` (kecuali `.env.example`) | Jangan commit `.env` |
| `forbid-data-dir` | File di `data/` mana pun (kecuali `docs/03-specs/data/`) | Data mentah tetap lokal |

Hook hanya memeriksa file yang di-stage. `pre-commit run --all-files` memeriksa seluruh repo.

## 4. Aturan gaya

**Format (`ruff format`, gaya Black):** lebar baris 100, kutip ganda, indentasi 4 spasi, koma di akhir daftar
multi-baris. Jangan diatur manual: jalankan formatter.

**Lint (`ruff check`):** daftar aturan eksplisit di `ruff.toml`. Daftar ini sengaja tidak memakai default ruff, yang
berisi ratusan aturan dan bisa bertambah sendiri saat ruff diperbarui.

| Kode | Kelompok | Contoh yang ditolak | Tulis seperti ini |
|---|---|---|---|
| `F` | Pyflakes: bug nyata | `import os` tak dipakai; nama tak terdefinisi; `f"teks"` tanpa `{}` | hapus import; `"teks"` |
| `E`, `W` | pycodestyle | `import os, sys`; `x = 1; y = 2`; `f = lambda x: x + 1`; import di tengah file | satu import per baris; satu pernyataan per baris; `def f(x): return x + 1` |
| `I` | Urutan import | import tidak berurutan | stdlib → pihak ketiga → lokal, alfabetis (`ruff check --fix` merapikan) |
| `B` | Bugbear: pola rawan bug | `zip(a, b)` tanpa `strict=`; variabel loop tak dipakai; default argumen mutable (`def f(x=[])`) | `zip(a, b, strict=True)`; `for _i in …`; `def f(x=None)` |
| `UP` | Sintaks Python modern | `Optional[str]`, `List[int]`, `"%d" % n`, `from typing import Callable` | `str \| None`, `list[int]`, `f"{n:d}"`, `from collections.abc import Callable` |

`E501` (baris terlalu panjang) dimatikan: panjang baris diurus formatter. Hanya `scratch/` yang dikecualikan.

## 5. Bila hook gagal

```bash
pre-commit run ruff-check --all-files                      # lihat temuan lint
pre-commit run ruff-format --all-files                     # format semua file
```

Bila `ruff` terpasang di venv (`uv pip install --python .venv ruff`), `ruff check --fix <file>` memperbaiki temuan yang
aman otomatis. **Periksa diff-nya sebelum commit.** Jangan memakai `--unsafe-fixes` tanpa membaca setiap perubahan.

Pelajaran dari A-P4-002 (perbaikan otomatis tidak selalu aman):
- **Anotasi vs nilai runtime.** `def f() -> str | None` aman di file dengan `from __future__ import annotations`, karena
  anotasi tidak dijalankan. Tetapi alias seperti `Validator = Callable[[str], str | None]` **dijalankan** saat import, dan
  `X | None` membuat skrip gagal di Python 3.8/3.9 (`deploy/scripts/check_env.py`, yang bisa dijalankan di Python laptop).
- **`E402` setelah `sys.path.insert`.** Bila import memang harus setelah `sys.path.insert(...)`, jangan dipindah;
  beri `# noqa: E402` dengan alasan.
- **`B905` `zip(strict=True)`.** Hanya bila panjang semua iterable *dijamin* sama; bila tidak, pilih `strict=False`
  secara sadar. `strict=True` melempar error bila panjang berbeda.
- **Variabel loop di level modul tetap ada setelah loop.** Sebelum mengganti nama (`ty` → `_ty`), pastikan nilainya tidak
  dibaca lagi sesudah loop.

**Aturan `# noqa`:** hanya untuk satu baris, dengan kode aturan *dan* alasannya (`# noqa: E402 (butuh sys.path di atas)`).
Jangan menambah `per-file-ignores` atau `extend-exclude` di `ruff.toml` untuk kode baru. Perubahan `ruff.toml` dan
`.pre-commit-config.yaml` lewat PR (milik R1).

## 6. Apa yang TIDAK dicek (belum)

- **Type check (mypy/pyright): belum ada.** Aturan `UP` hanya mengatur *cara menulis* anotasi, bukan kebenaran tipe.
  Memakai mypy adalah keputusan tim ([08-automation-strategy](../docs/10-execution-plan/08-automation-strategy.md):
  "ruff (+ mypy bila disepakati)"). Anotasi tipe tetap dianjurkan pada fungsi publik.
- **Test (pytest):** tidak dijalankan di pre-commit karena lambat. Konfigurasi pytest ada di `pyproject.toml` tiap komponen
  (`pipeline/` di A-P4-001); test dijalankan di CI.

## 7. Seberapa wajib

| Lapisan | Status | Catatan |
|---|---|---|
| Hook pre-commit lokal | Aktif setelah `pre-commit install` di tiap clone | Hook **tidak** otomatis terpasang dari repo; setiap anggota wajib menjalankannya. `git commit --no-verify` (melewati hook) dilarang tanpa izin manusia |
| CI GitHub Actions | Belum ada; dibuat di C-P4-005 (R3) | Setelah itu PR yang gagal lint/format/test tidak boleh di-merge |
| Agen AI | Prompt peran A sudah mewajibkan `pre-commit run --all-files` sebelum melapor; peran lain belum | Standar per bahasa untuk semua agen ditulis di `AGENTS.md` (D-P4-003, R4) |
