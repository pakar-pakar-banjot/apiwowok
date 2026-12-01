---
name: update-tracker
description: "Implementer mencentang baris tugasnya di 13-progress-tracker.md dan mengisi bukti:, atau mencatat progres sebagian, atau membuka kembali tugas yang ditolak. Setelah itu build_plan.py dijalankan sampai ISSUES 0. Skill ini tidak pernah mengisi disetujui:. Untuk persetujuan, pakai /approve-and-update."
argument-hint: "<TASK-ID> [catatan bukti, mis. \"PR #40\"]"
disable-model-invocation: true
---

# /update-tracker: centang dan bukti oleh implementer

Argumen: `$ARGUMENTS` = `<TASK-ID>` lalu catatan opsional (mis. nomor PR, ringkasan bukti, atau `buka-kembali: <alasan>`).

File: `docs/10-execution-plan/13-progress-tracker.md`. Bentuk baris:
```
- [ ] **<ID>** <judul> · <Rn> · bukti: <…> · disetujui: <…>
```

## Aturan (dari tracker "Cara memakai" + AGENTS.md §3 aturan 3)
- Ubah **hanya baris `<ID>`**: tanda centang dan isi `bukti:`. Judul, ID, urutan, baris lain, dan blok Ringkasan tidak disentuh (Ringkasan diperbarui oleh `build_plan.py`).
- `disetujui:` **DILARANG** diisi di sini. Biarkan `—`.
- Jangan mencentang tugas *manusia saja* (`T check` exit 2 "TUGAS MANUSIA SAJA").
- Teks tetap satu baris. Jangan memakai karakter `·` di dalam isi `bukti:` (itu pemisah kolom yang dibaca `plan_status.py`).

## Langkah

`T` = `python -I docs/10-execution-plan/tools/task.py`

1. **Pastikan di branch tugas.** `git branch --show-current` harus `<peran>/<ID>-<slug>` (atau `<peran>/<ID>-approval` hanya untuk koreksi bukti setelah merge). Di `main` atau branch tugas lain → STOP. Pakai `/implement <ID>` untuk masuk worktree yang benar.
2. **Kartu.** `T check <ID>`. Ambil daftar **Kriteria penerimaan** dan **Bukti wajib**.
3. **Tentukan status centang**, satu per satu kriteria:
   | Keadaan | Tanda | Isi `bukti:` |
   |---|---|---|
   | Semua kriteria punya bukti nyata (output perintah di sesi ini atau di PR) | `[x]` | `PR #<N>: <artefak/path utama>; <kriteria → bukti singkat>; <YYYY-MM-DD>` |
   | Belum ada PR | `[x]` boleh | `branch <branch>: <artefak>; <bukti singkat>; <YYYY-MM-DD>` (ganti ke `PR #<N>` lewat `/submit-pr`) |
   | Sebagian | `[ ]` | `sebagian, <YYYY-MM-DD>: selesai <…>; belum <…>` |
   | PR ditolak / dibuka kembali | `[ ]` | `dibuka kembali <YYYY-MM-DD>: <alasan>; sebelumnya <bukti lama>` |
   Ragu apakah sebuah kriteria terpenuhi → anggap **belum**, tulis di laporan, dan tanya manusia.
4. **Edit baris** dengan Edit tool: `old_string` = seluruh baris lama persis, `new_string` = baris baru. Tanggal dari `date +%F`.
5. **Sinkronkan rencana.** `python -I docs/10-execution-plan/tools/build_plan.py` harus mencetak `ISSUES: 0`. Perubahan di `04-dependency-graph.mmd` dan blok Ringkasan tracker adalah hasil generator dan memang diharapkan. Jangan diedit manual.
6. **Tunjukkan hasil.** `git diff --stat` dan diff baris tracker. Status tugas sekarang menurut `T check <ID>`: `[x]` + `disetujui:` kosong = ⏳ menunggu persetujuan.
7. **Jangan commit** kecuali diminta. Langkah berikutnya: `/submit-pr` (belum ada PR) atau commit + push ke PR yang ada bila manusia meminta.
