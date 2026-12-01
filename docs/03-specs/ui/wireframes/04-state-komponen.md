# Wireframe 04 — State panel dan komponen bersama

> Berlaku untuk semua panel (FR-G8): memuat, kosong, galat harus dapat dibedakan. Ditambah state khusus data tidak lengkap/sebagian, terpotong, dan basi. Teks adalah usulan (`RECOMMENDATION`); tidak ada angka dari data.

## 1. Empat state dasar sebuah panel

```text
 MEMUAT                        KOSONG                          GALAT
+---------------------+       +---------------------------+   +-------------------------------+
| <judul panel>       |       | <judul panel>             |   | <judul panel>                 |
|                     |       |                           |   |                               |
|   Memuat data...    |       |  Tidak ada deteksi        |   |  Data tidak dapat dimuat.     |
|   (indikator)       |       |  hotspot untuk filter ini.|   |  <pesan singkat dari API>     |
|                     |       |  (ikon netral)            |   |  [Coba lagi]   kode: <req id> |
+---------------------+       +---------------------------+   +-------------------------------+
```

- Kosong ≠ galat ≠ tidak lengkap: tiga tampilan berbeda (AC-G8.2, AC-G8.3, AC-G7.1).
- Galat memakai `error.message` dan `error.request_id` dari skema galat seragam; UI tidak menampilkan isi `error.details` mentah.
- Kode galat `RATE_LIMITED` dan `SERVICE_UNAVAILABLE` diberi pesan "coba lagi beberapa saat"; `VALIDATION_ERROR` dari nilai URL → alur AC-G6.3 (kembali ke default + pemberitahuan).
- "Belum ada data" (sistem baru): waktu pembaruan menampilkan "belum ada data" (AC-G2.2).

## 2. Data tidak lengkap dan sebagian pada linimasa

```text
 jumlah
  |        ||
  |   ||   ||   /////   ||    ::::
  |  ||||  ||||  /////  ||||   ::::
  +---------------------------------> tanggal lokal
                 ^                    ^
   "Data tidak lengkap"         "Sebagian" (hari berjalan / belum lengkap)
   (arsir + tooltip), BUKAN 0   (garis putus-putus + tooltip)
```

- `status = INCOMPLETE` (`count` = null) → arsir, tidak pernah batang 0 (AC-G7.1, AC-05.3).
- `status = PARTIAL` → ditandai "sebagian"; angkanya tampil tetapi diberi label.
- `processing_level = NRT` atau `MIXED` → penanda "sementara" pada periode itu.

## 3. Peta terpotong

```text
+----------------------------------------------------------------------+
| (!) Menampilkan <returned_count> dari <total_count> deteksi hotspot. |
|     Peta dibatasi agar tetap cepat; persempit rentang atau filter.   |
+----------------------------------------------------------------------+
```

## 4. Pemberitahuan (notice) dari API

```text
+----------------------------------------------------------------------+
| (i) <notice.message>        (teks Indonesia siap tampil dari API)    |
+----------------------------------------------------------------------+
```

Kode yang harus punya tampilan: `COMBINED_SATELLITES`, `SATELLITE_NOT_AVAILABLE`, `PROVISIONAL_NRT`, `INCOMPLETE_DAYS`, `PARTIAL_DAYS`. Notice bukan galat: panel tetap menampilkan datanya.

## 5. Kesegaran data (`[SH-3]`, `[ST-1]`)

```text
 OK                [ NOAA-20  terbaru: <waktu lokal>  (UTC <waktu>) ]
 PERINGATAN        [ NOAA-20  terbaru: ...  (!) data lebih lama dari yang biasa ]
 BASI              [ NOAA-20  terbaru: ...  (X) data basi; angka mungkin belum mencerminkan kondisi terkini ]
 TIDAK DIKETAHUI   [ NOAA-20  belum ada data ]
```

Aturan status ada di [spesifikasi §6](../01-ui-spec.md#6-indikator-kesegaran-data). Warna tidak boleh menjadi satu-satunya pembeda (selalu disertai teks/ikon).

## 6. Bantuan filter `(?)`

```text
 Confidence (?)  -> "low / nominal / high adalah kelas keyakinan deteksi dari sumber.
                     Kelas low tidak muncul pada malam hari di Indonesia."
 Satelit (?)     -> "Jumlah deteksi bergantung pada jumlah lintasan satelit. NOAA-21 tersedia
                     sejak 2023-03-01."
 Di luar provinsi (?) -> "Deteksi di luar poligon 38 provinsi. Tidak ikut total provinsi maupun peringkat."
```
