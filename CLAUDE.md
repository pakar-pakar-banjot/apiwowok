# CLAUDE.md

Protokol wajib untuk semua agen ada di AGENTS.md (diimpor di bawah). Ikuti §1 langkah 1–9 di setiap sesi.

@AGENTS.md

## Khusus Claude Code (tambahan; tidak menggantikan AGENTS.md)

- Langkah 1–4 protokol harus selesai sebelum memakai Edit/Write pada file repo.
- Cari ID di dokumen besar dengan Grep. Pakai Read dengan `offset`/`limit` untuk satu bagian. **DILARANG** me-Read file di daftar "DILARANG dibaca utuh" (AGENTS.md §2).
- **DILARANG** memakai subagent untuk "membaca semua dokumen". Subagent hanya dipakai bila manusia memintanya.
- Satu worktree per tugas, dengan perintah dari `task.py check`. Worktree **HANYA** di `<root apiwowok>/.claude/worktrees/` (AGENTS.md §3 aturan 7); **DILARANG** di luar direktori repo. Jangan menjalankan `git checkout`/`switch` di working directory utama bila ada proses atau agen lain yang memakainya.
- Branch, judul PR, dan base PR **WAJIB** mengikuti AGENTS.md §5a: `<peran>/<ID>-<slug>` dari `origin/main`, PR `<type>(<ID>): <ringkasan>` ke `main`. Pakai perintah yang dicetak `task.py check`. **DILARANG** push langsung ke `main` atau membuat branch fase. Setelah membuka PR, pastikan check `pr-meta` hijau.
- Sebelum melapor, jalankan perintah verifikasi di AGENTS.md §8 untuk file yang kamu ubah dan tempel output persisnya. **DILARANG** menulis "lulus" dari ingatan. Perintah yang tidak bisa dijalankan dilaporkan apa adanya.
- **DILARANG** membuka `.env` dengan alat apa pun (Read, Grep, `cat`, dan sejenisnya). Untuk nama variabel, pakai `.env.example`.
- Kamu implementer; review independen oleh Codex (AGENTS.md §9). Jangan me-review pekerjaanmu sendiri sebagai pengganti review itu, dan jangan menyatakan tugas "Done" atau mengisi `disetujui:` kecuali mencatat persetujuan yang dinyatakan langsung oleh manusia (AGENTS.md §3 aturan 3).
- Auto-memory bukan sumber kebenaran. Verifikasi dengan `docs/STATUS.md` dan `task.py` sebelum bertindak.
- **Skill alur kerja tim** ([.claude/skills/README.md](.claude/skills/README.md)): `/next-task`, `/task-explain <ID>`, `/implement <ID>`, `/explain-implementation <ID>`, `/update-tracker <ID>`, `/submit-pr`, `/review-task <PR#>`, `/approve-and-update <ID> …`. Bila manusia meminta salah satu langkah itu dengan kata-kata biasa, ikuti `SKILL.md` yang sesuai. `/submit-pr` dan `/review-task` **tidak pernah** merge; `/approve-and-update` merge hanya dengan `--merge`.
