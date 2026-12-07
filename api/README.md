# api

> Maintainer: Role C (R3, Zita). Kepemilikan: [07-file-ownership-matrix](../docs/10-execution-plan/07-file-ownership-matrix.md).

Backend **read-only** (FastAPI) di atas Cassandra. Kontrak bentuk data: [`docs/03-specs/api/openapi.yaml`](../docs/03-specs/api/openapi.yaml) (catatan: [01-api-notes](../docs/03-specs/api/01-api-notes.md)). Kontrak query: [06 §C](../docs/10-execution-plan/06-interface-contracts.md#c-cassandra--backend).

## Status

| Tugas | Isi | Status |
|---|---|---|
| C-P6-001 | Skeleton: konfigurasi env, `/health`, `/ready` (cek Cassandra), skema error seragam, CORS, access log, Dockerfile | ada |
| C-P6-002 | Antarmuka repository per Q-xx, fake in-memory dari sampel canonical, dependency injection | ada |
| C-P6-003 … C-P6-010 | Endpoint `/api/v1/*`, repository Cassandra (C-P6-007), test integrasi | belum |

Belum ada endpoint `/api/v1/*`; semua path selain `/health` dan `/ready` menjawab 404 dengan skema error.

## Struktur

```
api/
├── pyproject.toml, uv.lock     # Python 3.13; FastAPI 0.165.0, uvicorn 0.55.0, cassandra-driver 3.30.1 (ADR-001)
├── Dockerfile                  # python:3.13.14-slim, user non-root (SEC-12)
├── src/nusafire_api/
│   ├── config.py               # Settings dari env (nama = .env.example); nilai tidak pernah dicetak
│   ├── errors.py               # {"error":{code,message,details,request_id}} untuk semua 4xx/5xx
│   ├── readiness.py            # probe Cassandra (cassandra-driver)
│   ├── repositories/
│   │   ├── protocol.py         # HotspotRepository: 1 metode = 1 prepared statement Q-01…Q-08
│   │   ├── rows.py             # dataclass baris per tabel schema-v1.cql, 8 bin FRP
│   │   └── fake.py             # InMemoryRepository (+ from_canonical_events)
│   ├── dependencies.py         # get_repository / alias Repository untuk Depends
│   ├── app.py                  # create_app(): CORS, request id, access log, /health, /ready
│   └── __main__.py             # python -m nusafire_api
└── tests/                      # pytest + contract test terhadap openapi.yaml
```

## Menjalankan

Test (dari folder `api/`, butuh [uv](https://docs.astral.sh/uv/)):

```bash
uv sync --locked
uv run --locked pytest
```

Server: **jalankan di container Linux.** Di Windows dengan Python 3.13, `cassandra-driver` 3.30.1 tidak bisa membuat koneksi (C extension libev tidak tersedia dan `asyncore` dihapus sejak Python 3.12; `VERIFIED` 2026-12-01: `import cassandra.cluster` → `DependencyException`). Di image `python:3.13.14-slim` driver memakai `LibevConnection` (`VERIFIED`). Test unit tetap jalan di Windows karena memakai probe palsu.

```bash
docker build -t nusafire-api ./api
docker run --rm --network <jaringan-compose> -p 127.0.0.1:8000:8000 -e CASSANDRA_HOSTS=cassandra nusafire-api
```

Service `api` di `docker-compose.yml` masih memakai placeholder C-P4-004; penggantiannya dengan image ini dilakukan saat endpoint data tersedia (C-P6).

## Repository (kontrak C)

`HotspotRepository` ([`repositories/protocol.py`](src/nusafire_api/repositories/protocol.py)) punya satu metode per prepared statement di [03-data-model §3](../docs/03-specs/database/03-data-model.md). Parameternya sama dengan bind variable query, termasuk partition key (`local_month`, `acq_year`, `(province_code, local_date)`, …), jadi rentang lintas bulan dipecah per partisi oleh pemanggil dan tidak ada jalan untuk scan. Baris kembali dalam clustering order tabel. Tabel pemetaan `x-repository-method` → metode Q-xx ada di docstring modul itu.

`InMemoryRepository` menyimpan tabel per partisi. `InMemoryRepository.from_canonical_events(events, provinces, sources, coverage, runs)` menghitung semua tabel layanan dengan aturan [04-aggregates](../docs/03-specs/database/04-aggregates.md) (`veg_*` = SP dan `type = 0`; OUTSIDE per tanggal UTC; timeline DAILY/MONTHLY nasional dan per provinsi; tanpa baris nol). Atribut `calls` mencatat setiap pembacaan (untuk menguji jumlah partisi per request).

Endpoint mengambil repository lewat DI:

```python
from nusafire_api.dependencies import Repository


@app.get("/api/v1/...")
def handler(repo: Repository): ...
```

Sumbernya `create_app(repository=...)`. Tanpa repository, endpoint data menjawab 503 `SERVICE_UNAVAILABLE` sampai repository Cassandra tersedia (C-P6-007). Di test: fixture `fake_repository` (26 sampel canonical yang sama dengan contoh `openapi.yaml`) atau `app.dependency_overrides[get_repository]`. `tests/test_repositories.py` merakit ulang angka setiap contoh respons `openapi.yaml` hanya dari metode repository.

## Konfigurasi (environment)

| Variabel | Default | Catatan |
|---|---|---|
| `CASSANDRA_HOSTS` | `cassandra` | Dipisah koma |
| `CASSANDRA_PORT` | `9042` | |
| `CASSANDRA_KEYSPACE` | `nusafire_dev` | Belum dipakai skeleton (repository C-P6-007) |
| `API_PORT` | `8000` | Port di dalam container |
| `API_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | `*` ditolak saat start (NFR-23) |
| `LOG_LEVEL` | `INFO` | `DEBUG`/`INFO`/`WARNING`/`ERROR` |

Konfigurasi salah → aplikasi gagal start dengan pesan yang hanya menyebut **nama** variabel.

## Perilaku yang dijamin

- Hanya `GET` (+ preflight CORS); metode lain → 405 `METHOD_NOT_ALLOWED` dengan header `Allow: GET` (NFR-24, SEC-07).
- Semua 4xx/5xx memakai skema `Error`; galat tak tertangani → 500 `INTERNAL_ERROR` tanpa stack trace, host, atau query; detail hanya di log server dengan `request_id` yang sama (NFR-26, SEC-11).
- Setiap respons punya header `X-Request-ID` = `error.request_id`.
- Access log hanya method, path, status, durasi; tanpa query string, header, atau body. Probe readiness hanya mencatat nama kelas exception (SEC-14).
- `/docs`, `/redoc`, `/openapi.json` dimatikan: kontrak tunggal adalah `openapi.yaml`.
- `/ready` memakai `SELECT release_version FROM system.local`. Setelah skema B-P3-002 ada, probe dapat diganti Q-01 sesuai `x-query` di kontrak.
