---
name: approve-and-update
description: "Mencatat persetujuan manusia untuk satu tugas di 13-progress-tracker.md. Persetujuan bisa disampaikan offline, lewat grup WA, rapat, atau GitHub. Skill mengisi disetujui: dengan format baku (siapa, kapan, di mana), menjalankan build_plan.py, lalu commit dan push ke PR tugas. Bila PR sudah ter-merge, dibuat PR <peran>/<ID>-approval. Merge hanya bila diminta eksplisit dengan --merge."
argument-hint: "<TASK-ID> <penyetuju> [YYYY-MM-DD|hari ini] [offline|WA|rapat|GitHub PR #N] [--merge]"
disable-model-invocation: true
---

# /approve-and-update: catat persetujuan manusia

Contoh:
- `/approve-and-update A-P4-001 "Zita, Abi Funn" hari ini offline`
- `/approve-and-update C-P4-005 Lanang 2026-11-30 "approve PR #35 di GitHub" --merge`

Argumen: `$ARGUMENTS`.

## Dasar aturan
- Tugas **Done** saat seorang manusia (anggota tim mana pun) menyetujui dan `disetujui:` terisi (HD-06, DoD 5). Agen **tidak pernah** menyetujui sendiri. Skill ini hanya **mencatat** persetujuan yang dinyatakan langsung oleh manusia, dengan menyebut siapa, kapan, dan di mana (AGENTS.md §3 aturan 3).
- Manusia yang mengetik perintah ini adalah **pencatat**. Penyetuju boleh orang lain (mis. persetujuan offline dari Zita dan Abi Funn yang disampaikan Lanang).

## 1. Kumpulkan data (WAJIB lengkap; tanya yang kurang dalam satu pertanyaan)
| Data | Sumber | Bila kosong |
|---|---|---|
| Task ID | argumen | tanya |
| Penyetuju | argumen; cocokkan dengan baris "Tim" di `docs/STATUS.md` §1 (nama + Rn) | tanya. Nama di luar tim → **STOP** |
| Tanggal | argumen; `hari ini` = `date +%F` | tanya (tawarkan hari ini) |
| Kanal | `offline`, `grup WA tim`, `rapat`, `approve PR #N di GitHub`, `sesi Claude Code` | tanya |
| Pencatat | `git config user.name` + konfirmasi nama tim | tanya |
| Catatan persetujuan | mis. "dengan perubahan: …" | opsional |

**Format baku `disetujui:`** (satu baris, tanpa karakter `·`):
```
disetujui: <Nama> (<Rn>)[ & <Nama> (<Rn>)], <YYYY-MM-DD>, <kanal>; dicatat <Pencatat> (<Rn>)[; <catatan>]
```
Contoh: `disetujui: Zita (R3) & Abi Funn (R2), 2026-12-01, offline; dicatat Lanang (R1)`

Tampilkan baris final ke manusia dan minta konfirmasi **satu kali** sebelum menulis.

## 2. Tentukan keadaan tugas
`T` = `python -I docs/10-execution-plan/tools/task.py`. `ROOT` = `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`.

```bash
git fetch origin
git show origin/main:docs/10-execution-plan/13-progress-tracker.md | grep -F "**<ID>**"
gh pr list --state open --search "<ID> in:title" --json number,title,headRefName,url,author
```

| Keadaan | Tindakan |
|---|---|
| Baris `GATE-*` | **STOP.** Persetujuan gerbang dicatat koordinator lewat tugas `X-P<N>-901` (sekalian memperbarui STATUS.md) |
| Ada PR tugas **terbuka** (`<peran>/<ID>-<slug>`) | **Kasus A**: catat di PR itu |
| Tidak ada PR terbuka, baris di `origin/main` `[x]` + `disetujui: —` | **Kasus B**: PR persetujuan terpisah |
| `disetujui:` sudah terisi | **STOP.** Tampilkan isinya. Mengubahnya hanya atas permintaan manusia yang eksplisit |
| Baris `[ ]` di branch PR maupun di `main` | **STOP.** Implementer belum menyatakan selesai. Minta `/update-tracker <ID>` di branch tugas dulu. Persetujuan tidak boleh mendahului centang |
| `T check <ID>` = "TUGAS MANUSIA SAJA" dan baris masih `[ ]` | **STOP.** Agen DILARANG mencentang tugas manusia saja (AGENTS.md §3 aturan 3). Manusia mengisi `[x]` + `bukti:` sendiri. Setelah itu skill ini boleh mencatat `disetujui:` |

Kolom **Persetujuan manusia: Ya** di kartu berarti tugas ini juga membawa keputusan tim. Ingatkan bahwa koordinator mencatatnya di `12-human-decision-register.md` (HD-xx). Skill ini tidak menulis register itu.

## 3a. Kasus A: PR tugas masih terbuka (alur yang dianjurkan)
1. Cari worktree branch itu di `git worktree list`.
   - Ada di `$ROOT/.claude/worktrees/…` → pakai. Ada perubahan yang belum di-commit → **STOP**.
   - Tidak ada → `git -C "$ROOT" worktree add .claude/worktrees/<ID> <branch>`.
   - Branch dipakai di worktree di luar `.claude/worktrees/` → **STOP** dan laporkan.
   Masuk (`EnterWorktree path` / `cd`). Lalu `git merge --ff-only origin/<branch>`. Gagal fast-forward → STOP.
2. Pastikan baris `<ID>` di branch ini `[x]` dan `bukti:` terisi. Bila PR milik orang lain, beri tahu manusia bahwa commit akan didorong ke branch milik `<author>`, dan pemiliknya perlu `git pull` sebelum lanjut.
3. Edit **hanya** bagian `disetujui: —` di baris `<ID>` → baris baku dari langkah 1.
4. `python -I docs/10-execution-plan/tools/build_plan.py` → `ISSUES: 0`. Lalu `T check <ID>` → "SUDAH SELESAI".
5. Commit hanya `13-progress-tracker.md` dan file hasil generator yang berubah:
   `docs(<ID>): record approval (<Nama>, <YYYY-MM-DD>)` → `git push`.
6. Tambahkan komentar di PR: `gh pr comment <N> --body "Persetujuan dicatat: <baris disetujui>"`.

## 3b. Kasus B: PR tugas sudah ter-merge sebelum disetujui
1. `git -C "$ROOT" worktree add .claude/worktrees/<ID>-approval -b <peran>/<ID>-approval origin/main`, lalu masuk.
2. Langkah 3–4 dari Kasus A.
3. Commit `docs(<ID>): record approval (<Nama>, <YYYY-MM-DD>)`, push, lalu buka PR ke `main`:
   judul `docs(<ID>): record approval (<Nama>, <YYYY-MM-DD>)`. Isi body (struktur `.github/pull_request_template.md`): Task ID; ringkasan (siapa menyetujui, kapan, di mana, PR implementasi `#…`); file yang diubah (baris `<ID>` kolom `disetujui:` + hasil `build_plan.py`); output persis `build_plan.py` dan `T check <ID>`; dampak kontrak: tidak ada.
4. Pastikan `pr-meta` hijau (`gh pr checks <N>`). Untuk tim: lain kali catat persetujuan **sebelum** merge (Kasus A).

## 4. Merge (hanya bila argumen memuat `--merge` atau manusia memintanya eksplisit di sesi ini)
- Syarat: `gh pr checks <N>` hijau semua (termasuk `pr-meta`), PR tidak draft, `disetujui:` sudah ada di branch PR.
- `gh pr merge <N> --merge` (**merge commit**, bukan squash/rebase; tanpa `--admin`).
- Setelah merge: `git fetch origin`, lalu `T brief --role <peran>`. Sebutkan tugas siapa yang sekarang terbuka blokirnya.
- Tanpa `--merge`: **jangan merge**. Katakan PR siap di-merge oleh manusia (Merge commit).

## 5. Laporan
- Baris `disetujui:` yang ditulis, branch, commit, link PR, status checks.
- Status baru tugas (✅) dan tugas dependen yang terbuka blokirnya.
- Pernyataan bahwa ini **persetujuan manusia yang dicatat** atas pernyataan pencatat, bukan persetujuan agen.
