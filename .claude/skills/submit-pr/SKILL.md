---
name: submit-pr
description: "Commit dan push pekerjaan tugas, lalu buka (atau perbarui) PR ke main dengan template PR yang terisi bukti nyata. Skill memastikan check pr-meta hijau dan menulis nomor PR ke bukti: tracker. TIDAK PERNAH melakukan merge. Dijalankan di worktree tugas setelah /implement."
argument-hint: "[TASK-ID] [--draft]"
disable-model-invocation: true
---

# /submit-pr: buka PR tugas tanpa merge

Argumen: `$ARGUMENTS` (opsional: task ID bila tidak terbaca dari nama branch; `--draft` untuk pekerjaan sebagian). Mengetik `/submit-pr` = permintaan eksplisit manusia untuk commit + push + PR (AGENTS.md §5).

`T` = `python -I docs/10-execution-plan/tools/task.py`

## Aturan mutlak
- **DILARANG merge** (`gh pr merge`, tombol merge, push ke `main`). PR di-merge manusia **setelah** `disetujui:` terisi di PR itu (AGENTS.md §5a alur 3), memakai **Merge commit** (bukan squash).
- DILARANG rebase/force push branch yang sudah punya PR. Sinkronisasi pakai `git merge origin/main`.
- DILARANG ikut meng-commit `.env`, isi `data/`, atau secret.

## Langkah
1. **Identifikasi.** `git branch --show-current` harus cocok dengan `^[abcdx]/<ID>-[a-z0-9-]+$` (tugas WBS) atau `^chore/p[1-8]-[a-z0-9-]+$` (di luar WBS). Di `main` → STOP. ID diambil dari nama branch.
2. **Sinkron dengan main.** `git fetch origin`. Bila `origin/main` punya commit yang belum ada di branch: `git merge origin/main`. Konflik di `13-progress-tracker.md` → pertahankan kedua sisi. Konflik di file hasil generator (`02`–`05`, `04-dependency-graph.mmd`) → jalankan ulang `build_plan.py`, jangan diselesaikan manual.
3. **Pemeriksaan sebelum PR** (simpan output persisnya):
   - `T scope <ID>` → exit 0 (tugas WBS).
   - `python -I docs/10-execution-plan/tools/build_plan.py` → `ISSUES: 0`.
   - Perintah **Verifikasi** dari kartu `T check <ID>` dijalankan ulang.
   - Baris tracker `<ID>`: `[x]` + `bukti:` terisi (atau `[ ]` + keadaan sebagian → PR wajib `--draft`). `disetujui:` harus `—`. Belum diisi → jalankan alur `/update-tracker <ID>` dulu.
   - `git diff --name-only origin/main...HEAD` dan `git status --short` tidak memuat `.env`, `data/`, atau file di luar area.
   Ada yang gagal → STOP, laporkan, jangan buka PR.
4. **Commit.** Stage file satu per satu sesuai output `scope` (jangan `git add -A` secara buta). Pesan commit dalam bahasa Inggris, bentuk perintah: `<type>(<ID>): <ringkasan>` dengan `<type>` ∈ `docs, feat, fix, test, chore, refactor, ci`. Commit kecil, satu tujuan.
5. **Push.** `git push -u origin <branch>`.
6. **PR.** Cek dulu: `gh pr view <branch> --json number,url,state`.
   - Sudah ada PR terbuka → cukup push, lalu perbarui deskripsi bila bukti berubah (`gh pr edit <N> --body-file …`).
   - Belum ada → tulis body ke file sementara (`BODY="$(mktemp)"`, jangan di dalam repo). Ikuti struktur `.github/pull_request_template.md`, lalu:
     ```bash
     gh pr create --base main --head <branch> --title "<type>(<ID>): <ringkasan>" --body-file <file> [--draft]
     ```
   Body WAJIB memuat: Task ID; ringkasan 1–3 kalimat; file yang diubah (+ alasan untuk file di luar File tugas); **output persis** `scope`, `build_plan`, dan verifikasi; test yang dijalankan; dampak kontrak (CR bila ada); asumsi berlabel; izin manusia bila tugas sebenarnya terblokir (siapa, kapan); checklist DoD dari template.
7. **Tulis nomor PR ke tracker.** Bila `bukti:` masih `branch …`, ganti dengan `PR #<N>: …` (alur `/update-tracker`), jalankan `build_plan.py`, lalu commit `docs(<ID>): reference PR #<N> in tracker` dan push.
8. **Check `pr-meta`.** `gh pr checks <N> --watch` (atau periksa ulang setelah beberapa saat).
   - Merah karena judul → perbaiki dengan `gh pr edit <N> --title "…"`.
   - Merah karena nama branch → **STOP dan tanya manusia** (rename branch menutup PR, AGENTS.md §5a alur 6).
   - CI lain merah → perbaiki di branch yang sama, push lagi.
9. **Lapor dan STOP.** Beri link PR, status checks, dan pesan untuk tim:
   > PR ini **belum boleh di-merge**. Minta satu anggota tim me-review (bisa dengan `/review-task <N>`) dan menyatakan persetujuan. Setelah itu catat dengan `/approve-and-update <ID> <siapa> <kapan> <di mana>`, lalu merge memakai **Merge commit**.
