# api

> Maintainer: Role C (R3, Zita). Kepemilikan: [07-file-ownership-matrix](../docs/10-execution-plan/07-file-ownership-matrix.md).

Backend **read-only** (FastAPI) di atas Cassandra. Kontrak bentuk data: [`docs/03-specs/api/openapi.yaml`](../docs/03-specs/api/openapi.yaml) (catatan: [01-api-notes](../docs/03-specs/api/01-api-notes.md)). Kontrak query: [06 §C](../docs/10-execution-plan/06-interface-contracts.md#c-cassandra--backend).

## Status

| Tugas | Isi | Status |
|---|---|---|
| C-P6-001 | Skeleton: konfigurasi env, `/health`, `/ready` (cek Cassandra), skema error seragam, CORS, access log, Dockerfile | ada |
| C-P6-002 … C-P6-010 | Repository, endpoint `/api/v1/*`, test kontrak/integrasi | belum |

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
