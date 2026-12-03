# web — Dashboard NusaFire (React + TypeScript + Leaflet)

Kerangka frontend (tugas D-P4-001, Role D). Saat ini hanya menampilkan **peta dasar statis dengan atribusi**. Data deteksi, filter, dan disclaimer final ditambahkan di Fase 6 setelah kontrak API (`openapi.yaml`) disetujui.

## Perintah

| Perintah                                  | Fungsi                                                         |
| ----------------------------------------- | -------------------------------------------------------------- |
| `npm install`                             | Pasang dependensi (diuji dengan Node.js v24.14.1, npm 11.11.0) |
| `npm run dev`                             | Jalankan server pengembangan (Vite)                            |
| `npm run lint`                            | ESLint (TypeScript + React hooks)                              |
| `npm test`                                | Vitest (jsdom + Testing Library)                               |
| `npm run build`                           | Cek tipe (`tsc -b`) dan build produksi ke `dist/`              |
| `npm run format` / `npm run format:check` | Prettier                                                       |

Kriteria penerimaan tugas: `npm run lint && npm test && npm run build` harus lulus.

## Mock API (D-P4-002)

Selama backend belum ada, frontend dapat memakai mock yang **hanya berisi contoh dari `docs/03-specs/api/openapi.yaml`** (MSW). Setiap operasi GET di kontrak punya handler; isinya dibaca langsung dari kontrak, jadi tidak ada data yang disalin atau dikarang.

| Hal        | Keterangan                                                                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Menyalakan | `VITE_USE_MOCK=true npm run dev` (PowerShell: `$env:VITE_USE_MOCK='true'; npm run dev`). Tanpa flag itu mock mati dan kodenya tidak ikut ke bundel produksi.                                        |
| Galat      | 422 untuk parameter/nilai tidak dikenal, `province_code` kosong di `/detections`, dan rentang peta > 7 hari; 404 untuk kode provinsi yang tidak ada di `/api/v1/meta`. Isinya contoh galat kontrak. |
| Test       | `src/mocks/mocks.test.ts` memvalidasi setiap contoh dan respons mock terhadap skema OpenAPI (Ajv, JSON Schema 2020-12).                                                                             |
| Berkas     | `src/mocks/` (`contract.ts`, `handlers.ts`, `browser.ts`, `server.ts`, `enable.ts`); `public/mockServiceWorker.js` dibuat oleh `npx msw init public --save` dan jangan diedit.                      |

Catatan build: `public/mockServiceWorker.js` selalu ikut tersalin ke `dist/` (aturan folder `public/` Vite), tetapi tidak aktif karena tidak pernah didaftarkan bila flag mati. Kode mock (handler dan contoh kontrak) tidak ada di bundel JS.

**Peringatan:** jangan set `VITE_USE_MOCK=true` pada build produksi atau cloud. Mock bukan data nyata; angkanya contoh kontrak dan tidak boleh ditampilkan sebagai data deteksi.

## Keputusan yang dipakai

- **HD-14:** TypeScript + Vitest; Playwright untuk E2E menyusul di D-P7-001. Library chart dipilih di ADR-001 (belum diputuskan), jadi **belum ada library chart** di sini.
- **Basemap:** tile OpenStreetMap standar sebagai penyedia **sementara** (`ASSUMPTION`, lihat `src/constants.ts`). Penyedia final dan kebijakan pemakaian tile diputuskan tim sebelum aplikasi dipublikasikan.
- **Atribusi (FR-G5):** atribusi basemap sudah tampil. Atribusi NASA FIRMS dan BIG ditambahkan bersama lapisan datanya.

## Aturan

- Teks UI berbahasa Indonesia (OQ-20); pakai istilah "deteksi hotspot", tidak pernah "kebakaran" (FR-G1).
- Jangan membaca atau menulis `.env`; jangan menaruh kunci API di kode frontend.
