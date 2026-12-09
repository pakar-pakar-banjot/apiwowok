---
name: explain-implementation
description: "Menjelaskan hasil /implement sebelum tracker dicentang. Isinya apa yang dibuat atau diubah dan kenapa, cara kerjanya dengan bahasa sederhana, status setiap kriteria penerimaan beserta buktinya, keputusan yang harus diambil manusia, bagian yang perlu di-review, asumsi, sisa pekerjaan, dan dampak ke peran lain. Hanya membaca. Dijalankan di worktree tugas. Pakai saat anggota tim bertanya \"tadi agennya ngerjain apa?\" atau mengetik /explain-implementation <ID>."
argument-hint: "<TASK-ID>  (kosong = diambil dari nama branch)"
allowed-tools: Read, Grep, Glob, Bash(python -I docs/10-execution-plan/tools/task.py:*), Bash(git status:*), Bash(git branch:*), Bash(git diff:*), Bash(git log:*), Bash(git merge-base:*), Bash(git fetch:*), Bash(gh pr view:*), Bash(gh pr list:*)
---

# /explain-implementation: jelaskan hasil kerja sebelum dicentang

Posisi di alur: `/implement` → **`/explain-implementation`** → `/update-tracker` → `/submit-pr`.

Argumen: `$ARGUMENTS` = task ID. Bila kosong, ambil dari nama branch (`<peran>/<ID>-<slug>`).

Tujuannya: manusia yang memegang tugas ini **paham dan bisa mempertanggungjawabkan** hasil kerja agen sebelum menyatakannya selesai. Ia juga harus tahu apa yang perlu diputuskan, dan di bagian mana reviewer perlu melihat.

## Batasan
- **Hanya membaca.** Tidak mengubah file, tidak mencentang tracker, tidak commit/push. Mencentang adalah tugas `/update-tracker`.
- Jangan membaca `.env` atau memuat isi `data/`. Jangan memanggil API FIRMS. Patuhi anggaran baca AGENTS.md §2.
- **Jujur.** Kriteria yang belum terbukti ditulis "belum terbukti". Jangan menyebut test lulus tanpa output perintah yang benar-benar dijalankan.

## Langkah

`T` = `python -I docs/10-execution-plan/tools/task.py`

1. **Pastikan konteksnya benar.** `git branch --show-current` harus branch tugas `<ID>`. Di `main` atau branch lain → STOP. Arahkan ke worktree tugas (`git worktree list`).
2. **Kartu.** `T check <ID>`: Tujuan, Output, File tugas, Langkah, Spesifikasi, Kriteria penerimaan, Verifikasi, Bukti wajib, Serah-terima.
3. **Kumpulkan perubahan** (termasuk yang belum di-commit):
   ```bash
   git fetch -q origin
   BASE="$(git merge-base origin/main HEAD)"
   git diff --stat "$BASE"            # committed + belum di-commit (file terlacak)
   git status --short                 # file baru (??) juga dihitung
   git log --oneline "$BASE"..HEAD
   ```
   Baca diff per file. File baru yang besar dibaca per bagian. Untuk file data/fixture, cukup ukuran, jumlah baris, dan kepalanya.
4. **Bandingkan dengan spesifikasi.** Buka bagian Spesifikasi/Input yang relevan (Grep ID-nya, Read dengan `offset`/`limit`). Catat setiap **penyimpangan** dari spesifikasi atau kontrak di `06-interface-contracts.md`.
5. **Kumpulkan bukti.**
   - Pakai output verifikasi dari sesi `/implement` bila masih ada di percakapan, dan sebut asalnya.
   - Tidak ada → jalankan perintah **Verifikasi** kartu bila aman (lint/test lokal; tanpa API, tanpa operasi destruktif), lalu `T scope <ID>`.
   - Tidak bisa dijalankan → tulis "belum diverifikasi" beserta alasannya.
6. **Cari titik rawan** di diff: `TODO`/`FIXME`/`XXX`, nilai hard-coded, label `ASSUMPTION`/`UNKNOWN`/`PENDING`, test yang di-skip, file di luar File tugas, dependensi baru, perubahan bentuk data/API/CQL, angka di dokumen tanpa log asal, hal yang tampak seperti secret.

## Gaya penjelasan (WAJIB)

Pembaca harus bisa memahami alurnya tanpa membaca file dari awal sampai akhir dan tanpa menebak konteksnya.

- **Ikuti alur eksekusi, bukan urutan isi file.** Mulai dari titik masuk (siapa yang memanggil), lalu pindah ke file dan baris berikutnya sesuai urutan kode benar-benar berjalan. Sebut `file:baris` di setiap langkah supaya pembaca bisa membuka tepat di bagian itu.
- **Satu contoh konkret dari awal sampai akhir.** Pakai nilai nyata dari kode, fixture, atau spesifikasi (nama sumber, tanggal, nama file yang terbentuk), bukan `foo`/`x`. Jalur lain (gagal, retry, mode lain) diringkas sesudah jalur utama.
- **Jelaskan sintaks di tempat ia muncul.** Konstruksi yang asing bagi pemula (Python: decorator `@...`, `@dataclass(frozen=True)`, type hint bertingkat seperti `Callable[[str, float], X]`, method `__dunder__`, awalan `_`, `lambda`, `Protocol`, `*` di daftar parameter; juga konstruksi TypeScript/CQL yang setara) dijelaskan singkat saat pertama muncul, dengan potongan kode asli dari diff.
- **Analogi konkret, sebagai pelengkap.** Pakai benda yang memang mirip perannya di kode (folder raw zone = lemari arsip, manifest = daftar isi lemari). Hindari analogi abstrak. Analogi tidak menggantikan penjelasan teknisnya.
- **Simulasikan bagian yang membingungkan.** Untuk loop, perubahan state, atau objek yang dipakai di dua momen berbeda (dibuat lalu dipanggil), buat tabel `baris kode → yang terjadi → isi variabel` dengan nilai contoh.

## Format jawaban (WAJIB, bahasa Indonesia yang mudah dipahami)

Tulis untuk anggota tim yang mungkin tidak mengikuti sesi `/implement`. Gunakan kalimat pendek, jelaskan setiap istilah teknis saat pertama muncul, dan sebut path file dalam `backtick`.

```
## <ID> — apa yang sudah dikerjakan
Branch `<branch>` · <N> file berubah · <commit / belum di-commit>

### Intinya
3–5 kalimat tanpa jargon: apa yang sekarang ada dan sebelumnya belum ada, dan untuk apa.

### Apa saja yang dibuat / diubah
| File | Baru/ubah | Isinya, dengan bahasa biasa | Kenapa perlu |
Kelompokkan per bagian (kode, test, dokumen, konfigurasi). File di luar "File tugas" ditandai ⚠ beserta alasannya.

### Cara kerjanya
Ikuti "Gaya penjelasan". Untuk kode, empat bagian berurutan:
1. Gambaran besar: masalah yang diselesaikan, 2–4 kalimat.
2. Peran tiap file: | File | Perannya dalam satu kalimat |.
3. Siapa memanggil siapa: pohon panggilan dalam blok kode, dari titik masuk sampai I/O (jaringan, disk,
   database), dengan `file:baris`. Tandai bagian yang belum ada atau dikerjakan tugas lain.
4. Walkthrough satu contoh konkret (mis. "satu request FIRMS → … → file di raw zone + baris manifest"):
   langkah bernomor sesuai urutan eksekusi, tiap langkah dengan `file:baris` dan nilai yang dibawa;
   lalu ringkasan jalur lain.
Perubahan kecil (satu file, sedikit baris): bagian 1–3 boleh digabung. Bila dokumen: struktur dan isi pokok tiap bagian.

### Kamus sintaks (bila perlu)
Bila banyak konstruksi bahasa yang perlu dijelaskan, kumpulkan di sini: tiap butir dengan `file:baris`,
potongan kode asli, dan artinya dengan bahasa biasa.

### Status kriteria penerimaan
| Kriteria (dari kartu) | Status: ✅ terbukti / ⚠ sebagian / ❌ belum / ❔ belum diverifikasi | Bukti (perintah + hasil persis, atau alasan) |

### Keputusan yang perlu kamu ambil
Hal yang tidak boleh diputuskan agen: pilihan desain dengan alternatif nyata, asumsi yang harus dikonfirmasi,
dan butir di daftar STATUS §2 butir 4 (lingkup, skema, partisi, kebijakan data, arsitektur, keamanan, …).
Untuk tiap butir: pertanyaannya → opsi → rekomendasi agen + alasan/bukti → siapa yang berwenang
(kamu sebagai pemilik tugas / pemilik kontrak / tim lewat HD-xx atau CR). Tidak ada → tulis "tidak ada".

### Yang perlu di-review dengan teliti
Daftar berprioritas `file:baris` + alasannya (logika rumit, kasus tepi, penyimpangan dari spesifikasi,
titik rawan dari langkah 6). Ini juga bahan untuk reviewer di `/review-task`.

### Asumsi & keterbatasan
Berlabel `ASSUMPTION` / `UNKNOWN` / `RECOMMENDATION` …, dengan sumbernya.

### Yang belum dikerjakan
Sisa langkah atau kriteria yang belum terpenuhi, dan perkiraan apa yang dibutuhkan.

### Dampak ke peran lain
Kontrak/serah-terima yang tersentuh, siapa yang perlu diberi tahu, dan perlu CR atau tidak.

### Siap dicentang?
- Semua kriteria ✅ dan tidak ada keputusan terbuka → "Siap. Lanjut `/update-tracker <ID>`, lalu `/submit-pr`."
- Ada ❌/❔ atau keputusan terbuka → "Belum. Selesaikan dulu: …" (lanjutkan `/implement <ID>` setelah keputusan diambil),
  atau centang sebagian lewat `/update-tracker <ID>` (tetap `[ ]`) bila mau membuka PR draft.
```

## Pertanyaan lanjutan

- Kelompokkan jawaban per file (`### base.py`, `### firms.py`, …), urut sesuai alur. Kutip baris yang ditanyakan beserta `file:baris`.
- Bila baris yang ditempel manusia tidak cocok dengan pertanyaannya, sebut baris yang dimaksud lalu jawab baris itu.
- Permintaan "jelaskan file X juga": pakai pola yang sama, yaitu peran file, kelompok fungsi menurut kapan dipakai, satu contoh yang melewati file itu, dan simulasi untuk bagian yang rumit. Jangan menyalin isi file.

Setelah menjawab, **STOP** dan tunggu manusia. Bila manusia mengambil keputusan di sesi ini, catat keputusannya (siapa, kapan) untuk deskripsi PR. Kalau keputusan itu menyentuh daftar STATUS §2 butir 4 atau kontrak, ingatkan bahwa keputusan tim dicatat koordinator (HD-xx) atau lewat CR.
