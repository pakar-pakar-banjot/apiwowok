# 00 — Inventaris Toolchain & Opsi Cloud (C-P1-001, NA-07)

Status: **DRAFT** · Pemilik: R3 (Zita) · Dibaca/diverifikasi: **2026-11-29** · Konsumen: C-P3-001 (ADR-001 versi stack, ADR-002 paritas lokal↔cloud), C-P3-003 / HD-16 (penyedia cloud).

> Dokumen ini **mengumpulkan fakta dan menyusun rekomendasi**. Pemilihan versi final dicatat di ADR-001 (C-P3-001). Pemilihan penyedia cloud dan anggaran adalah **keputusan manusia (HD-16)**. Label status mengikuti [legenda](../../00-discovery/README.md#label-status-informasi). Setiap angka di bawah berasal dari halaman resmi yang dibaca pada tanggal di atas atau dari perintah yang dijalankan. Versi paket dapat berubah setelah tanggal baca. Penguncian (lock) dilakukan di tugas implementasi (NFR-30).

## 1. Ringkasan

| Komponen | Rekomendasi | Dasar | Status |
|---|---|---|---|
| Python (pipeline, API) | **3.13** (image `python:3.13-slim`, tag patch dikunci saat implementasi) | Satu-satunya minor yang masuk ke semua rentang: driver Cassandra 3.10–3.14, FastAPI/pandas/GeoPandas/uvicorn ≥ 3.11, cqlsh 3.8–3.13 | `RECOMMENDATION` |
| Node.js (frontend) | **24 LTS "Krypton"** | Sudah dipakai D-P4-001 (diuji Node v24.14.1); memenuhi `engines` Vite 8 | `RECOMMENDATION` |
| Apache Cassandra | **5.0.9** (image `cassandra:5.0.9`) | GA terbaru; sudah dipakai B-P4-001 | `VERIFIED` (versi) · `RECOMMENDATION` (pilihan) |
| Driver Python Cassandra | **`cassandra-driver` 3.30.1** | Rilis terbaru; wheel Windows tersedia untuk cp310–cp314 | `VERIFIED` (versi) · `RECOMMENDATION` |
| Docker / Compose | Docker Engine/Desktop dengan **Compose v2+** (`docker compose`) | Dokumen 07; terpasang di laptop R3 | `VERIFIED` (lokal R3) |
| Cloud | Kandidat utama **Azure for Students** (tanpa kartu kredit); cadangan **Oracle Cloud Always Free (Ampere A1)** dan **DigitalOcean** berbayar | §4 | `RECOMMENDATION`, keputusan **HD-16** |

## 2. Matriks versi

### 2.1 Runtime dan basis data

| Komponen | Versi / status yang tercatat di sumber resmi | Sumber (dibaca 2026-11-29) | Label |
|---|---|---|---|
| Python 3.12 | status *security*; rilis pertama 2023-10-02; EOL terjadwal 2028-10; patch terbaru 3.12.16 | [devguide.python.org/versions](https://devguide.python.org/versions/), [python.org/downloads](https://www.python.org/downloads/) | `VERIFIED` |
| Python 3.13 | status *security*; rilis pertama 2024-10-07; EOL terjadwal 2029-10; patch terbaru 3.13.18 | idem | `VERIFIED` |
| Python 3.14 | status *bugfix*; rilis pertama 2025-10-07; EOL terjadwal 2030-10; patch terbaru 3.14.10 | idem | `VERIFIED` |
| Python 3.15 | status *bugfix*; rilis pertama 2026-10-09; EOL terjadwal 2031-10; patch terbaru 3.15.2 | idem | `VERIFIED` |
| Node.js 20 "Iron" | **EOL** (terakhir v20.20.2) | [nodejs.org/en/about/previous-releases](https://nodejs.org/en/about/previous-releases) | `VERIFIED` |
| Node.js 22 "Jod" | LTS, terbaru v22.23.5 | idem | `VERIFIED` |
| Node.js 24 "Krypton" | LTS, terbaru v24.22.3 | idem | `VERIFIED` |
| Node.js 26 "Lithium" | LTS ("Latest LTS"), terbaru v26.13.1 | idem | `VERIFIED` |
| Apache Cassandra 5.0 | GA terbaru **5.0.9** (2026-08-07); "Maintained until 8.0 release" | [cassandra.apache.org/_/download.html](https://cassandra.apache.org/_/download.html) | `VERIFIED` |
| Apache Cassandra 4.1 / 4.0 | 4.1.12 / 4.0.21 (keduanya 2026-08-07); dipelihara sampai rilis 7.0 / 6.0 | idem | `VERIFIED` |
| Java untuk Cassandra 5.0 | "Install the latest version of **Java 11 or Java 17**" (Java 21 tidak disebut) | [Cassandra 5.0 — Installing](https://cassandra.apache.org/doc/5.0/cassandra/installing/installing.html) | `VERIFIED` |
| Python untuk `cqlsh` (Cassandra 5.0) | "Python **3.8–3.13**" | idem | `VERIFIED` |

Catatan: halaman dokumentasi Cassandra juga mencantumkan 6.0-alpha2 dan 7.0 di menu versi, tetapi halaman unduhan tidak mencantumkan rilis 6.0. Dokumen ini tidak memakai versi prarilis.

### 2.2 Pustaka Python

| Paket | Versi terbaru | Tanggal rilis | `Requires-Python` | Sumber | Label |
|---|---|---|---|---|---|
| `cassandra-driver` | **3.30.1** | 2026-07-06 | `>=3.10`; classifier 3.10–3.14; wheel `win_amd64` cp310–cp314 | [pypi.org/pypi/cassandra-driver/json](https://pypi.org/pypi/cassandra-driver/json), [halaman unduhan Cassandra](https://cassandra.apache.org/_/download.html) | `VERIFIED` |
| `fastapi` | 0.165.0 | 2026-11-18 | `>=3.11` | [pypi.org/project/fastapi](https://pypi.org/project/fastapi/) | `VERIFIED` |
| `pydantic` | 2.14.4 | 2026-11-19 | `>=3.10` | [pypi.org/project/pydantic](https://pypi.org/project/pydantic/) | `VERIFIED` |
| `uvicorn` | 0.55.0 | 2026-11-28 | `>=3.11` | [pypi.org/project/uvicorn](https://pypi.org/project/uvicorn/) | `VERIFIED` |
| `pandas` | 3.1.1 | 2026-11-04 | `>=3.11` | [pypi.org/project/pandas](https://pypi.org/project/pandas/) | `VERIFIED` |
| `geopandas` | 1.2.0 | 2026-09-28 | `>=3.11` | [pypi.org/project/geopandas](https://pypi.org/project/geopandas/) | `VERIFIED` |

Ketidaksesuaian sumber: README GitHub `apache/cassandra-python-driver` menyebut dukungan "Python 3.11 through 3.15", sedangkan metadata PyPI 3.30.1 menyebut `>=3.10` dengan classifier 3.10–3.14 dan **tidak ada wheel cp315**. Untuk rilis yang terpasang lewat `pip`, metadata PyPI yang dipakai. Akibatnya Python 3.15 **tidak** direkomendasikan. README yang sama menyebut dukungan "Apache Cassandra (2.1+)" tanpa batas atas eksplisit untuk 5.0 (`UNKNOWN` formal; uji koneksi ke 5.0.9 dilakukan di C-P4-004/C-P6-007).

Dependensi transitif GeoPandas (`shapely`, `pyogrio`, `pyproj`) **belum** diperiksa per versi Python (`UNKNOWN`). Hal ini diverifikasi saat lock file dibuat (A-P4).

### 2.3 Pilihan yang sudah ada di branch tim (2026-11-29)

| Branch / tugas | Pilihan | Selaras dengan §1? |
|---|---|---|
| `b/B-P4-001-cassandra-dev` (Abi) | `cassandra:5.0.9`, `MAX_HEAP_SIZE=1G`, `mem_limit: 2g`, `cpus: 2.0` (dev single-node) | Versi: ya. **Catatan:** NFR-34 meminta heap ≥ 2 GB untuk stack aplikasi; konfigurasi 1 GB hanya untuk dev dan perlu disebut eksplisit di ADR-002 (profil dev vs aplikasi). |
| `D/D-P4-001-react-scaffold` (Abigail) | React 19, Vite 8, TypeScript 6, Vitest 5; diuji Node v24.14.1 / npm 11.11.0; `engines` Vite: `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | Ya (Node 24 LTS) |

### 2.4 Toolchain lokal R3 (diperiksa dengan perintah, 2026-11-29)

| Alat | Versi terpasang | Perintah |
|---|---|---|
| Python | 3.12.5 | `python --version` |
| Node.js / npm | v22.17.1 / 11.4.2 | `node --version`, `npm --version` |
| Docker / Compose | 29.4.2 / v5.1.3 | `docker --version`, `docker compose version` |
| Git | 2.47.1.windows.2 | `git --version` |
| Java | 21.0.4 LTS | `java -version` (tidak dipakai Cassandra di container) |
| WSL | 2.4.13.0 (kernel 5.15.167.4-1) | `wsl --version` |

Python 3.12.5 lokal masuk ke semua rentang di §2.2, sehingga cukup untuk pengembangan, tetapi image container memakai versi yang dikunci (3.13). Node 22.17.1 memenuhi `engines` Vite 8 (`^22.12.0`); Node 24 tetap direkomendasikan agar sama dengan D-P4-001.

## 3. Alasan rekomendasi versi

1. **Python 3.13.** Irisan rentang: driver Cassandra (3.10–3.14, PyPI) ∩ FastAPI/pandas/GeoPandas/uvicorn (≥ 3.11) ∩ cqlsh (3.8–3.13) = **3.11–3.13**. Dari ketiganya, 3.13 paling baru dan EOL-nya terjauh (2029-10). Kelemahan: 3.13 sudah berstatus *security* (tanpa perbaikan bug biasa), yang dapat diterima untuk proyek 3 minggu. Alternatif: **3.14** bila tim tidak menjalankan `cqlsh` dari lingkungan Python proyek (cqlsh berjalan di dalam container Cassandra), karena driver punya wheel cp314; namun dependensi GeoPandas untuk 3.14 belum diverifikasi.
2. **Node 24 LTS.** Sudah dipakai dan diuji D-P4-001. Node 20 sudah EOL. Node 26 juga LTS, tetapi pindah versi tidak memberi manfaat bagi proyek ini.
3. **Cassandra 5.0.9.** GA terbaru dan dipelihara paling lama ("until 8.0"), dan sudah dipakai B-P4-001. Image resmi membawa runtime Java sendiri; versi Java di dalam image `5.0.9` belum diperiksa (`UNKNOWN`, cek dengan `docker run --rm cassandra:5.0.9 java -version` di C-P4-004).
4. **`cassandra-driver` 3.30.1.** Rilis terbaru; wheel Windows tersedia sehingga anggota tim di Windows tidak perlu compiler C. `libev` opsional.

## 4. Opsi cloud

Kebutuhan minimum dari NFR: **NFR-35** VM ≥ 8 GB RAM, 2 vCPU, ≥ 20 GB disk untuk stack single-node; **NFR-34** Cassandra heap ≥ 2 GB, container ≤ 4 GB, seluruh stack ≤ 8 GB. Dokumen 07 mencatat panduan produksi Cassandra minimal 2 core dan 8 GB RAM per node (`VERIFIED`, dibaca 2026-11-19). Hosting cloud dijadwalkan setelah integrasi lokal (OQ-21, ±D13 = 2026-12-01) sampai presentasi (±2026-12-10, HD-23), sehingga perkiraan masa pakai ±10 hari (`ASSUMPTION`).

### 4.1 Perbandingan

| Opsi | Kredit / biaya (sumber resmi) | Kartu kredit | Ukuran VM yang memenuhi NFR-35 | Kecocokan | Label |
|---|---|---|---|---|---|
| **A. Azure for Students** | **$100**, berlaku 12 bulan; diperbarui tiap tahun selama masih mahasiswa; bila habis, langganan dinonaktifkan kecuali pindah ke pay-as-you-go. Gratis 750 jam/bulan B1s, B2pts v2, B2ats v2 (12 bulan) | **Tidak perlu** | `Standard_B2as_v2` (2 vCPU, 8 GiB) atau `Standard_B4as_v2` (4 vCPU, 16 GiB). Ukuran gratis `B2ats_v2` hanya 1 GiB, **tidak cukup** untuk Cassandra | Memenuhi NFR-35 dengan B2as_v2. **Harga per jam B2as_v2 belum diperoleh** (tabel harga tidak terbaca), sehingga lama kredit $100 bertahan = `UNKNOWN` | `VERIFIED` (kredit, ukuran) · `UNKNOWN` (harga) |
| **B. Oracle Cloud Always Free** | Ampere A1: 1.500 OCPU-jam + 9.000 GB-jam per bulan gratis, setara **2 OCPU + 12 GB RAM**; block volume total 200 GB; trial $300 selama 30 hari | Umumnya **perlu** (nomor HP + kartu kredit; tidak ditagih kecuali upgrade) | A1 2 OCPU / 12 GB | Memenuhi NFR-35 tanpa biaya. Arsitektur **ARM (aarch64)**: dukungan arm64 image `cassandra:5.0.9` dan image lain belum diperiksa (`UNKNOWN`) | `VERIFIED` (kuota) · `UNKNOWN` (arm64, ketersediaan kapasitas) |
| **C. DigitalOcean (berbayar)** | Basic 8 GiB / 4 vCPU / 160 GiB SSD = **$48/bulan** ($0,07143/jam); Basic 4 GiB / 2 vCPU = $24/bulan. Kredit promosi tidak tetap | Ya (akun berbayar) | Basic 8 GiB | Memenuhi NFR-35. Perkiraan 10 hari × 24 jam × $0,07143 ≈ **$17** (hitungan dari harga per jam) | `VERIFIED` (harga) |
| D. Google Cloud | Trial **$300** selama 90 hari; e2-micro always-free (RAM tidak disebut di halaman) | **Perlu** | Ukuran ≥ 8 GB tidak diperiksa | Kredit cukup besar, tetapi perlu kartu dan ukuran VM belum diperiksa | `VERIFIED` (kredit) · `UNKNOWN` (VM) |
| E. AWS Free Tier | Hingga **$200** ($100 saat daftar + $100 dari eksplorasi), akun ditutup setelah 6 bulan atau saat kredit habis; Free plan terbatas pada layanan tertentu | Tidak disebut | Ukuran ≥ 8 GB tidak diperiksa | Butuh verifikasi apakah VM 8 GB termasuk layanan Free plan | `VERIFIED` (kredit) · `UNKNOWN` (VM, kartu) |

Sumber (dibaca 2026-11-29): [Azure for Students](https://azure.microsoft.com/en-us/free/students/), [Azure Basv2-series](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/general-purpose/basv2-series), [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), [Oracle Free Tier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm), [DigitalOcean Droplet pricing](https://www.digitalocean.com/pricing/droplets), [Google Cloud free features](https://docs.cloud.google.com/free/docs/free-cloud-features), [AWS Free Tier](https://aws.amazon.com/free/), [GitHub Student Developer Pack](https://education.github.com/pack).

GitHub Student Developer Pack mencantumkan "$100 in Azure credit" (18+), Heroku $13/bulan selama 24 bulan, dan Codespaces. DigitalOcean tidak terlihat di daftar penawaran Pack saat dibaca (bagian halaman terpotong; `UNKNOWN`). Heroku tidak cocok untuk Cassandra self-managed (OQ-24 opsi A).

### 4.2 Akses yang dimiliki anggota tim

| Anggota | Akun / kredit cloud | Laptop (untuk stack lokal) | Status |
|---|---|---|---|
| Abigail (R4) | GitHub Student Developer Pack (`namarabigail`, terverifikasi sejak Feb 2026); Azure for Students **dapat diklaim, belum diklaim** | Windows 11 Home 64-bit, RAM 3,8 GB (bebas ±0,4 GB), Intel Core i3-1005G1 2C/4T, disk C: bebas 4 GB | `USER` (2026-11-28) |
| Zita (R3) | `PENDING` | Windows 11 Home 64-bit, RAM 15,3 GB, AMD Ryzen 5 7540U 6C/12T, disk C: bebas 30 GB dari 476 GB, virtualisasi aktif | `VERIFIED` (perintah, 2026-11-29) · akun `PENDING` |
| Lanang (R1) | `PENDING` | `PENDING` | menunggu jawaban |
| Abi Funn (R2) | `PENDING` | `PENDING` | menunggu jawaban |

Implikasi untuk alur kerja (OQ-27, masukan ADR-002):
- Laptop Abigail (RAM 3,8 GB, disk bebas 4 GB) **tidak memenuhi** syarat single-node dokumen 07 (≥ 8 GB RAM) maupun NFR-34. Abigail mengembangkan frontend dengan mock berbasis kontrak (OQ-27 opsi A), lalu memakai API dev bersama setelah deployment awal (opsi B).
- Laptop Zita (15,3 GB) memenuhi syarat single-node. Untuk eksperimen 3 node, laptop ini berada **di bawah** minimum 16 GB dokumen 07, sehingga perlu smoke test (§4 dokumen 07) atau laptop lain/cloud.

## 5. Rekomendasi untuk HD-16 (keputusan manusia)

1. **Utama: Azure for Students** dengan `Standard_B2as_v2` (2 vCPU, 8 GiB), naik ke `B4as_v2` bila pengukuran NFR-34 melebihi 8 GB. Alasan: tanpa kartu kredit, kredit $100 cukup besar untuk ±10 hari, dan Abigail sudah memenuhi syarat. Syarat sebelum memilih: (a) satu anggota mengklaim Azure for Students; (b) harga per jam B2as_v2 di region terdekat (mis. Southeast Asia) dicek di Azure Pricing Calculator dan dicatat di ADR-003.
2. **Cadangan 1: Oracle Cloud Always Free (A1, 2 OCPU / 12 GB)**, bila ada anggota dengan kartu kredit dan image arm64 terbukti tersedia.
3. **Cadangan 2: DigitalOcean Basic 8 GiB** berbayar (±$17 untuk 10 hari), bila kedua opsi di atas gagal dan tim menyetujui biaya.
4. Desain tetap **netral terhadap penyedia** (container + environment variable, OQ-23; NFR-32), sehingga opsi bisa diganti tanpa mengubah kode.

## 6. Hal yang belum terverifikasi

| Item | Cara menutup | Tugas |
|---|---|---|
| ~~Harga per jam Azure `B2as_v2` / `B4as_v2`~~ **Ditutup 2026-11-30:** Linux Southeast Asia $0,0944/jam / $0,189/jam (Azure Retail Prices API, `VERIFIED`) | Lihat [ADR-003 §3](adr/ADR-003-deployment.md#3-kriteria-pemilihan-penyedia-masukan-hd-16) | C-P3-003 |
| Akun cloud, kartu, batas biaya, dan laptop Lanang & Abi | Jawaban anggota | C-P1-001 (pembaruan dokumen ini) |
| Versi Java di image `cassandra:5.0.9` | `docker run --rm cassandra:5.0.9 java -version` | C-P4-004 |
| Dukungan arm64 image `cassandra:5.0.9` (Oracle A1) | Docker Hub manifest | Bila opsi B dipilih |
| Kompatibilitas resmi `cassandra-driver` 3.30.1 ↔ Cassandra 5.0 | Uji koneksi + query di container | C-P4-004 / C-P6-007 |
| Dependensi GeoPandas per versi Python | Pembuatan lock file | A-P4 |
| Konfigurasi heap dev (1 GB, B-P4-001) vs NFR-34 (≥ 2 GB) | Bedakan profil dev dan aplikasi | C-P3-001 (ADR-002) |
