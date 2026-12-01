# AGENTS.md — Protokol Wajib Agen AI

> Berlaku untuk **SEMUA** agen AI di repo ini (Claude Code, OpenAI Codex, dan agen apa pun), di **setiap sesi**, tanpa kecuali.
> Kata **WAJIB** dan **DILARANG** bersifat mutlak. Jika sebuah aturan tidak bisa dipatuhi: **STOP dan tanya manusia**. Jangan mencari jalan pintas.
> Standar teknis per bahasa ada di §7, perintah verifikasi dan Definition of Done di §8, protokol Claude Code dan Codex di §9.

## 1. Protokol sesi (WAJIB, berurutan, tidak boleh dilompati)

`T` = `python -I docs/10-execution-plan/tools/task.py` (read-only, tanpa API, membaca graf dependensi + tracker).

| # | Langkah | Perintah / bacaan | Lanjut hanya bila |
|---|---|---|---|
| 1 | Orientasi | Baca file ini dan [`docs/STATUS.md`](docs/STATUS.md). Jalankan `git status` dan `git branch --show-current`. | Working tree bersih atau perubahannya jelas milik tugasmu |
| 2 | Brief | `T brief --role <A\|B\|C\|D>`, yaitu peran manusia yang kamu bantu. Tanya bila belum tahu. | — |
| 3 | Pilih tugas | Manusia menyebut task ID → pakai itu. Tidak menyebut → usulkan **satu** tugas dari baris `USULAN`/`SIAP` di brief, lalu **tunggu konfirmasi**. **DILARANG** memilih sendiri lalu langsung bekerja. | Manusia mengonfirmasi task ID |
| 4 | Cek kesiapan (DoR) | `T check <ID>`: kartu tugas + status setiap dependensi dari graf | Exit `0` |
| 5 | Isolasi | `git worktree add .claude/worktrees/<ID> -b <peran>/<ID>-<slug> origin/main` (§5a), dijalankan dari checkout utama; worktree **WAJIB** di dalam repo (§3 aturan 7). Perintahnya dicetak oleh `check`. | Bekerja hanya di worktree itu |
| 6 | Kerjakan | Hanya **File tugas** di kartu. Kriteria penerimaan tidak boleh dilonggarkan. | — |
| 7 | Cek lingkup | `T scope <ID>` (default base `origin/main`) | Exit `0` |
| 8 | Catat progres | Di [13-progress-tracker.md](docs/10-execution-plan/13-progress-tracker.md), baris `<ID>` saja: `[x]` + `bukti:` bila semua kriteria terpenuhi. Bila belum, tetap `[ ]` dan tulis keadaannya di `bukti:`. Lalu `python -I docs/10-execution-plan/tools/build_plan.py`. | `ISSUES: 0` |
| 9 | Lapor & STOP | Format laporan di prompt peran. Commit/push/PR hanya bila diminta. PR **langsung ke `main`** dengan nama branch dan judul sesuai §5a; check `pr-meta` wajib hijau. **DILARANG** push langsung ke `main` dan membuat branch fase. | Tunggu manusia |

**Exit code `task.py`:** `0` lanjut · `1` **STOP** (terblokir, file di luar area, atau tugas sudah punya branch lain); laporkan ke manusia apa adanya · `2` **jangan dikerjakan** (selesai, menunggu persetujuan, atau tugas manusia saja) · `3` rencana tidak sinkron; jalankan `build_plan.py` lalu ulangi.

**Status di graf dan tracker:** ✅ selesai · ⏳ menunggu persetujuan · 🔧 berjalan · ▶ siap · ⛔ terblokir. **Selesai (✅) = seorang manusia, anggota tim mana pun, mengisi `disetujui:` di tracker.** Tidak ada review atau persetujuan wajib dari peran lain. Dependensi **Hard / Interface / Human approval** wajib ✅ sebelum mulai; **Soft** tidak memblokir (catat asumsinya di PR). Tugas terblokir hanya boleh dimulai bila manusia mengizinkan secara eksplisit; kutip izinnya (siapa, kapan) di PR.

**Playbook per langkah.** Protokol ini dijabarkan langkah demi langkah di [`.claude/skills/`](.claude/skills/README.md): `next-task` (1–3), `task-explain`, `implement` (1–7, 9), `explain-implementation` (penjelasan hasil sebelum langkah 8), `update-tracker` (8), `submit-pr` (9), `review-task`, `approve-and-update` (mencatat `disetujui:`). Claude Code memakainya sebagai slash command. Agen lain membaca `SKILL.md`-nya dan menjalankan langkahnya. Bila playbook dan file ini berbeda, file ini yang berlaku.

**Sesi tanpa tugas.** Pertanyaan, penjelasan, dan pemeriksaan read-only cukup langkah 1. Perintah git/administratif yang diminta manusia secara eksplisit (merge, push, branch) dijalankan persis seperti diminta. **Setiap perubahan file WAJIB punya task ID yang lolos langkah 4**, kecuali manusia secara eksplisit menyebut file yang harus diubah. Dalam hal itu, tulis di laporan bahwa perubahannya di luar WBS.

## 2. Anggaran baca (WAJIB hemat)

Baca **hanya** yang dibutuhkan langkah saat ini. `task.py` menggantikan pembacaan file rencana yang besar.

| Kapan | Baca | Jangan |
|---|---|---|
| Setiap sesi | `AGENTS.md`, `docs/STATUS.md`, output `brief` | — |
| Setelah tugas dipilih | Output `check <ID>`; prompt perannya di [`11-role-prompts/`](docs/10-execution-plan/11-role-prompts/) (sekali per sesi); file di kolom **Input** dan **Spesifikasi** kartu | Dokumen lain "untuk jaga-jaga" |
| Butuh satu fakta/keputusan (`OQ-xx`, `A-xx`, `R-xx`, `HD-xx`, `CR-xx`) | Cari ID-nya (grep) dan baca bagian itu saja | Membaca register utuh |
| Butuh kontrak | Bagian peran terkait di [`06-interface-contracts.md`](docs/10-execution-plan/06-interface-contracts.md) | Seluruh folder `docs/10-execution-plan/` |

**DILARANG dibaca utuh** (pakai `task.py`, atau grep task ID): `02-work-breakdown-structure.md` (±151 KB), `02-work-breakdown-structure.csv` (±186 KB), `03-dependency-matrix.md`, `04-dependency-graph.mmd`, `05-project-schedule.md`. **DILARANG** memuat isi `data/` (data mentah) atau `.env` ke konteks. `docs/00-discovery/` hanya lewat pencarian ID.
Jika STATUS.md dan kartu tugas tidak cukup untuk memutuskan, **tanya manusia**, jangan membaca lebih banyak secara acak.

## 3. Aturan file (DILARANG mengubah file sembarangan)

1. Ubah hanya **File tugas** dari kartu `check`. File lain di area peran hanya bila perlu, dengan alasan di PR. File di luar area peran **DILARANG**: ajukan CR ([10 §5](docs/10-execution-plan/10-phase-gates.md#5-change-management)) atau minta pemiliknya ([07](docs/10-execution-plan/07-file-ownership-matrix.md)). `T scope` menegakkan aturan ini.
2. `docs/00-discovery/` beku; perubahan hanya lewat CR. File hasil generator (`02`, `03`, `04`, `05` di `docs/10-execution-plan/`) **DILARANG** diedit manual. Ubah `TASKS` di `tools/build_plan.py` (koordinator), lalu jalankan ulang.
3. Di `13-progress-tracker.md`, ubah hanya baris task ID-mu. **DILARANG** mengisi `disetujui:`, kecuali untuk mencatat persetujuan yang dinyatakan langsung oleh manusia (siapa, kapan, di mana). **DILARANG** mencentang tugas *manusia saja*.
4. Satu tugas = satu branch = satu implementer. Jika `check` melaporkan branch lain untuk tugas itu: STOP. **DILARANG** menulis di worktree agen lain atau mengganti branch di working directory yang sedang dipakai orang/agen lain.
5. Konflik merge di `13-progress-tracker.md`: pertahankan kedua sisi (setiap baris milik satu tugas). Konflik di `04-dependency-graph.mmd`: jangan diselesaikan manual; jalankan ulang `build_plan.py`.
6. Lihat isi file sebelum menghapus atau menimpanya. Operasi destruktif (hapus data, reset, force push, menghentikan proses orang lain) wajib persetujuan eksplisit.
7. **Lokasi worktree.** Setiap worktree **WAJIB** dibuat di `<root repo apiwowok>/.claude/worktrees/<nama>` (folder ini diabaikan Git). **DILARANG** membuat worktree di luar direktori repo (mis. `../apiwowok-<ID>`, `D:\...\apiwowok-<ID>`). Bila `git worktree list` menunjukkan worktree di luar `.claude/worktrees/`, jangan dipakai untuk tugas baru; laporkan ke manusia. Claude Code: pakai `EnterWorktree` dengan `name` (otomatis ke folder itu); `path` hanya untuk worktree yang sudah ada di folder itu.

## 4. Data, rahasia, integritas

- **DILARANG** membaca ke output, mencetak, men-commit, atau menyalin isi `.env` (berisi `FIRMS_MAP_KEY`) ke dokumen, log, URL, atau pesan.
- **DILARANG** mengarang data, statistik, kapabilitas API, atau hasil test/benchmark. Setiap angka harus berasal dari perintah yang benar-benar dijalankan. Beri label sesuai [legenda](docs/00-discovery/README.md#label-status-informasi) (`VERIFIED` / `ASSUMPTION` / `UNKNOWN` / …).
- Hotspot ≠ kebakaran terkonfirmasi. Jangan membandingkan jumlah deteksi antar sensor.
- API FIRMS hanya dipanggil bila tugas memintanya dan manusia mengizinkan; tidak pernah dari test atau CI.

## 5. Keputusan & git

- Kerjakan hanya fase/tugas yang diminta. Di akhir tugas atau fase: STOP dan tunggu persetujuan.
- Keputusan di daftar [STATUS §2 butir 4](docs/STATUS.md#2-aturan-kerja-wajib) (lingkup, produk, periode, kualitas data, skema, partisi, arsitektur, keamanan, …) hanya diambil manusia. Agen menyusun opsi → rekomendasi → bukti, lalu menunggu.
- Keputusan yang sudah disetujui hanya berubah lewat CR.
- Commit/push/PR/merge hanya bila diminta. Nama branch dan PR mengikuti §5a. Commit kecil, satu tujuan, pesan bahasa Inggris (`docs:`, `feat:`, `fix:`, …). **DILARANG** commit `.env` atau `data/`.
- `docs/STATUS.md` diperbarui (oleh koordinator) setiap kali gerbang dilewati atau ada keputusan baru.
- Dokumentasi berbahasa Indonesia; identifier kode, path API, dan konvensi teknis berbahasa Inggris.

## 5a. Branch, PR, dan milestone (WAJIB)

**Aturan:** setiap tugas = satu branch pendek = satu PR **langsung ke `main`**. Pengelompokan per fase memakai **GitHub Milestone**, bukan branch fase. Fase sebuah tugas = kode `P<N>` di task ID-nya (C-P4-001 → Fase 4), bukan fase yang sedang aktif. Gerbang tetap dijaga oleh tracker (`disetujui:`) dan `task.py check`.

| Jenis | Nama branch | Base PR | Judul PR | Milestone |
|---|---|---|---|---|
| **Tugas WBS** | `<peran>/<ID>-<slug>`; peran huruf kecil `a`/`b`/`c`/`d`/`x` (`x` = tugas koordinator `X-`) | `main` | `<type>(<ID>): <ringkasan>` | `P<N>` dari ID (otomatis) |
| **Di luar WBS** (diminta manusia, tanpa task ID) | `chore/p<N>-<slug>` | `main` | `<type>(P<N>): <ringkasan>` | `P<N>` (otomatis) |

Milestone (dibuat 2026-11-26; tenggat = target gerbang di [05-project-schedule](docs/10-execution-plan/05-project-schedule.md)):

| Milestone | Tenggat |
|---|---|
| `P1 · Dataset Feasibility (G1)` | ditutup (G1 disetujui 2026-11-22) |
| `P2 · Requirements Engineering (G2)` | D7, 2026-11-25 |
| `P3 · Architecture & Technical Specs (G3)` | D8, 2026-11-26 |
| `P4 · Development Harness (G4)` | D8, 2026-11-26 |
| `P5 · ETL & Cassandra Implementation (G5)` | D14, 2026-12-02 |
| `P6 · Backend & Frontend Implementation (G6)` | D14, 2026-12-02 |
| `P7 · Integration, Testing & Experiments (G7)` | D18, 2026-12-06 |
| `P8 · Documentation & Final Delivery (G8)` | D20, 2026-12-08 |

Format nama:
- `<slug>`: bahasa Inggris, huruf kecil, kebab-case, 2–5 kata (mis. `functional-requirements`). Tanpa spasi, garis bawah, atau huruf besar.
- `<type>`: `docs`, `feat`, `fix`, `test`, `chore`, `refactor`, `ci`. Ringkasan PR dan pesan commit dalam bahasa Inggris, bentuk perintah (`add …`, `record …`).
- Contoh: branch `d/D-P2-002-acceptance-criteria`, PR `docs(D-P2-002): add acceptance criteria`, base `main`.

Alur:
1. Buat branch dari `origin/main` terbaru (perintahnya dicetak `task.py check`). Branch berumur pendek: buka PR segera, merge secepatnya.
2. **Otomatis** (workflow [`pr-meta.yml`](.github/workflows/pr-meta.yml)): saat PR dibuka atau diubah, milestone `P<N>` dan label peran (`role:A`…`role:D`, `role:X`) dipasang dari task ID, dan check **`pr-meta`** gagal bila nama branch atau judul PR tidak sesuai format di atas.
3. PR di-merge ke `main` **oleh manusia** setelah tugasnya ✅ (`disetujui:` terisi), atau lebih awal bila manusia memintanya. Pakai merge commit; jangan squash.
4. **Sinkronisasi:** bila `main` berubah, merge `main` ke branch tugas (`git merge origin/main`). **DILARANG** rebase atau force push pada branch yang sudah punya PR. Konflik di file hasil generator diselesaikan dengan menjalankan ulang `build_plan.py` (§3 aturan 5).
5. **Otomatis** (workflow [`gate-tag.yml`](.github/workflows/gate-tag.yml)): setiap push ke `main`, gerbang yang tercantum di baris `Gerbang disetujui:` tracker diberi tag `g<N>-approved` (snapshot resmi fase), dan milestone fasenya ditutup.
6. **Rename branch:** GitHub **menutup** PR yang head branch-nya di-rename, dan head PR tidak bisa diganti. Rename branch yang punya PR terbuka hanya dengan izin manusia; setelahnya buka PR baru dan tautkan dari PR lama.

## 6. STOP dan tanya manusia bila

- `check` atau `scope` keluar dengan kode ≠ 0 dan tidak bisa diperbaiki di area sendiri.
- Check `pr-meta` merah dan perbaikannya butuh rename branch (rename menutup PR, §5a alur 6).
- Permintaan tidak cocok dengan task ID mana pun, atau cocok dengan beberapa task ID.
- Butuh keputusan kebijakan, perubahan kontrak, file di luar area, dependensi baru, atau operasi destruktif.
- Dokumen saling bertentangan. Dokumen sumber yang dirujuk mengalahkan `STATUS.md`, dan keduanya mengalahkan ingatan agen. Laporkan konfliknya.
- Ada perubahan asing di working tree, atau branch berganti tanpa sepengetahuanmu.
- Butuh dependensi atau alat baru, mematikan atau melewati hook/CI (`--no-verify`), atau melonggarkan aturan lint.
- Tidak bisa menjalankan perintah verifikasi di §8. Jangan menulis "lulus" tanpa output yang benar-benar dijalankan.

## 7. Standar teknis per bahasa

Aturan umum: kode dan test deterministik; tidak ada jaringan, API FIRMS, atau secret di test; satu perubahan = satu tujuan; **DILARANG** menambah dependensi tanpa alasan tertulis di PR. Versi stack mengikuti [ADR-001](docs/03-specs/architecture/00-toolchain-and-cloud-options.md) (`RECOMMENDATION` sampai disetujui G3) dan nilai yang sudah dikunci di `.github/workflows/ci.yml`.

| Area | Standar |
|---|---|
| **Python** (`pipeline/`, `api/`, `db/`, `deploy/scripts/`) | Python 3.13. Format dan lint hanya lewat `ruff` (`ruff.toml`: lebar 100, aturan `E W F I B UP`) yang dijalankan hook pre-commit; **DILARANG** menambah atau mematikan aturan di luar PR pemilik `ruff.toml` (Role A). Dependensi dikelola `uv`; `pyproject.toml` dan `uv.lock` di-commit (NFR-30). Test dengan `pytest` di `<komponen>/tests/`; skrip tanpa `pyproject.toml` memakai `unittest` (seperti CI). Sintaks modern: `str \| None`, `list[int]`. `mypy` belum diwajibkan. Gaya dan cara memperbaiki kegagalan hook: [`pipeline/README.md`](pipeline/README.md) §4–5. |
| **CQL / Cassandra** (`db/`) | Migrasi bernomor dan idempoten (`IF NOT EXISTS`). Tanpa `ALLOW FILTERING` (CI memeriksanya), tanpa full scan di jalur aplikasi, tanpa counter untuk agregat. Prepared statements; batch hanya untuk satu partisi. Tanpa `DROP`/`TRUNCATE`/hapus data otomatis. Tabel hanya untuk query Q-xx yang disetujui. |
| **TypeScript / React** (`web/`) | Node 24 LTS, `npm ci`. ESLint + Prettier (`singleQuote`, `semi`, `trailingComma: all`, lebar 100; jangan diatur manual, jalankan `npm run format`). `tsc -b` bagian dari build. Test dengan Vitest + Testing Library; E2E Playwright menyusul (D-P7-001). Data hanya dari field `openapi.yaml`; **DILARANG** menambah atau menebak field (butuh data baru → CR ke Role C). Mock di `web/src/mocks/` hanya berisi contoh dari `openapi.yaml`, dengan flag env untuk mematikannya. Teks UI Indonesia, selalu "deteksi hotspot", tidak pernah "kebakaran". Kunci API tidak pernah ada di kode frontend. |
| **Docker Compose / env** (`deploy/`, `docker-compose*.yml`, `.env.example`) | Setiap service punya healthcheck. Konfigurasi lewat environment; `.env.example` hanya berisi placeholder. Validasi dengan `deploy/scripts/check_env.py` yang tidak mencetak nilai variabel. |
| **Dokumen** (`docs/`) | Bahasa Indonesia; identifier, path API, dan istilah teknis bahasa Inggris. Fakta diberi label `VERIFIED` / `ASSUMPTION` / `UNKNOWN` / `RECOMMENDATION`. Angka hanya dari sumber yang disebut. File hasil generator tidak diedit manual (§3 aturan 2). |
| **Commit** | Bahasa Inggris, bentuk perintah, satu tujuan: `docs:`, `feat:`, `fix:`, `test:`, `chore:`, `refactor:`, `ci:` (§5, §5a). |

## 8. Verifikasi sebelum melapor, dan Definition of Done

Jalankan perintah yang sesuai dengan file yang kamu ubah, dan tempel **output persisnya** di deskripsi PR (bagian "Kriteria penerimaan & bukti").

| Yang berubah | Perintah (dari root repo kecuali disebut) |
|---|---|
| Semua tugas | `python -I docs/10-execution-plan/tools/task.py scope <ID>` (exit 0); `python -I docs/10-execution-plan/tools/build_plan.py` bila tracker berubah (`ISSUES: 0`) |
| Berkas apa pun | `pre-commit run --all-files` (ruff, ruff-format, gitleaks, larangan `.env`/`data/`/MAP_KEY); bila belum terpasang, katakan di laporan |
| `pipeline/`, `api/`, `db/`, `deploy/` (Python) | di folder komponen: `uv sync --locked` lalu `uv run --locked pytest` |
| `web/` | di `web/`: `npm ci`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build` |
| `docker-compose*.yml`, `.env.example`, `deploy/` | `python -I deploy/scripts/check_env.py --env-file .env.example`. Job CI `compose` menjalankan `docker compose config`. **DILARANG** menimpa `.env` lokal. |

Daftar ini sama dengan yang dijalankan [`ci.yml`](.github/workflows/ci.yml). Check `ci-ok` adalah satu-satunya yang menjadi syarat merge.

**Definition of Done** (sumber: [10-phase-gates §3](docs/10-execution-plan/10-phase-gates.md#3-definition-of-ready--definition-of-done); checklist yang sama ada di `.github/pull_request_template.md`). Tugas Done hanya saat seorang manusia mengisi `disetujui:`. **DILARANG** menyatakan "Done" karena file sudah dibuat atau baris sudah dicentang.

## 9. Protokol Claude Code dan Codex

| | Claude Code (implementer) | Codex (reviewer independen) |
|---|---|---|
| Peran | Mengerjakan tugas di worktree-nya, mengikuti §1 dan prompt peran di [`11-role-prompts/`](docs/10-execution-plan/11-role-prompts/) | Me-review satu PR dengan [`codex-independent-reviewer.md`](docs/10-execution-plan/11-role-prompts/codex-independent-reviewer.md). Bukan implementer tugas yang sama |
| Akses | Menulis hanya di area tugas (`task.py scope`) | Hanya-baca: tidak mengubah file, tidak commit, tidak push (HD-17, `RECOMMENDATION`: CLI lokal di worktree terpisah) |
| Keluaran | Perubahan + laporan akhir (format di prompt peran) | Verdict + temuan `[BLOCKER\|MAJOR\|MINOR\|NIT] file:baris`, ditempel di bagian "Review agen (Codex)" PR |
| Keputusan | Tidak memutuskan merge atau `disetujui:` | Hanya masukan; merge dan `disetujui:` tetap oleh manusia |

- Satu tugas = satu implementer (manusia + satu agen). Claude Code dan Codex **DILARANG** menulis di working directory yang sama secara bersamaan; setiap agen memakai worktree sendiri di `.claude/worktrees/` (§3 aturan 7).
- Agen memperbaiki temuan reviewer hanya bila manusia memintanya, di branch tugas yang sama. Temuan yang butuh file di luar area atau perubahan kontrak menjadi CR (§6), bukan perbaikan diam-diam.
- Agen **DILARANG** menyetujui pekerjaannya sendiri, mengisi `disetujui:` atas nama siapa pun, atau melewati hook/CI.
- Perubahan `AGENTS.md` dan `CLAUDE.md` hanya lewat PR Role D yang disetujui seorang manusia, dan tidak boleh bertentangan dengan keputusan Fase 0 atau prompt peran. Bila bertentangan, STOP dan laporkan (§6).
