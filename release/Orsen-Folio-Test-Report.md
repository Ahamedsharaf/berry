# Orsen Folio 1.0.0 — Test Report

Generated 2026-12-17 (America/Ciudad_Juarez, UTC−7) on the Linux build machine. Every number below was measured by the scripts in this repository; raw outputs are in `test-results/`, `benchmark-results.json`, `benchmark-results-before-fix.json` and `visual-audit/`.

## 1. Environment

| Item | Value |
|---|---|
| Build/test OS | Linux x64 (Debian-based container), 8 vCPU "Intel(R) Xeon(R) Processor", 15.63 GB RAM |
| Node.js | v24.24.0 (benchmarks, Vitest) |
| Electron | 33.4.11 (Linux build for UI tests; Windows x64 build for packaging) |
| Test runner | Vitest 2.1.9 |
| Windows runtime | **Not tested on native Windows.** The Windows x64 installer and portable build were exercised under **Wine 10.0** (see §5). |

## 2. Unit and integration tests (Vitest)

Command: `npm test` → **65 passed, 0 failed, 65 total** (8 files). Full verbose log: `test-results/vitest-verbose.txt`; JSON: `test-results/vitest.json`.

| File | Tests | Covers |
|---|---|---|
| storage.test.ts | 6 | schema migrations, atomic persistence + reload, fallback to previous generation on corruption, transaction rollback, pre-migration backup, no temp files left |
| notes-search.test.ts | 6 | page CRUD, auto/manual icons, FTS5 ranking, snippets, prefix search, Tamil/Sinhala search, trash/restore/purge, versions, backlinks, cycle protection, FTS operator escaping, 28 templates |
| search-index.test.ts | 2 | (new) FTS rowid map: updates replace rows, unindex removes them, rebuild consistency; subtask counts with the new parent index |
| tasks-calendar.test.ts | 10 | natural-language quick add, recurring tasks, views, dependencies, meeting action items, recurrence rules, NL dates, ICS round-trip, ICS de-dupe, reminders |
| databases.test.ts | 4 | formulas, relations, rollups, unique IDs, view filter/sort, CSV round-trip with formula-injection guard, formula sandbox rejects code injection |
| vault.test.ts | 6 | setup/unlock/lock, ciphertext-only on disk, recovery key + password change, GCM tamper rejection + nonce uniqueness, vault never in search index, versions/expiry/blob deletion |
| backup.test.ts | 4 | verifiable snapshot, preview, restore into separate workspace, tamper/corruption detection, encrypted backups, non-empty-target refusal, retention |
| misc.test.ts | 27 | 20 auto-icon cases, settings persistence/validation, AI disabled by default (zero network calls), provider request building, Markdown round-trip, files import/link/dedupe/broken links, password strength |

**Electron smoke test** (`xvfb-run -a node scripts/smoke.mjs`, Linux): window title "Orsen Folio", renderer loaded, **0 console errors/warnings** (`test-results/smoke.txt`).

## 3. Scale benchmark

Command: `npm run bench` (`scripts/benchmark.mjs` bundles the real `src/core` modules with esbuild and runs them under Node). It seeds a temporary workspace with **10,000 notes, 5,000 tasks, 1,000 meetings and 10,000 database records** through the same service methods the app uses (search indexing included), then measures. SQLite engine: official SQLite WASM build with FTS5 (in-memory working copy, atomic file persistence).

### 3.1 Performance defect found and fixed

The first run exposed a real scalability bug: updating the FTS5 index deleted rows by the `UNINDEXED` `ref_id` column (a full scan per write, O(n²) overall), and task list views counted subtasks with an unindexed correlated sub-query.

Fix (schema migration 3, `src/core/schema.ts`; `Workspace.index/unindex`): a `search_ref(ref_id → FTS rowid)` map so index updates delete by rowid, plus `idx_tasks_parent`. Existing workspaces are migrated automatically (pre-migration backup is taken). Regression tests added in `tests/search-index.test.ts`.

| Measurement | Before fix | After fix |
|---|---:|---:|
| Insert 10,000 notes (incl. indexing) | 18.14 s | 4.01 s |
| Insert 5,000 tasks | 16.87 s | 0.80 s |
| Insert 1,000 meetings | 3.95 s | 0.16 s |
| Insert 10,000 database records | 51.47 s | 1.61 s |
| Full search-index rebuild (26,002 rows) | 85.05 s | 1.61 s |
| Task list "Today" p50 | 2404.1 ms | 43.39 ms |

### 3.2 Final results (after fix)

**Full-text search (FTS5, 200 mixed queries — single words, prefixes, two-word):** p50 **15.32 ms**, p95 **21.4 ms**, max 23.5 ms (top-50 ranked results with snippets).

| Query | p50 (ms) | p95 (ms) | rows |
|---|---:|---:|---:|
| listPages(limit 50) | 14.99 | 17.45 | 50 |
| pageTree (all notes) | 101.81 | 116.17 | 10000 |
| countPages | 0.35 | 0.42 | 0 |
| listTasks today | 43.39 | 55.51 | 2000 |
| listTasks upcoming | 40.17 | 44.29 | 2000 |
| listTasks project | 40.84 | 41.68 | 2000 |
| listMeetings | 13.94 | 16.97 | 1000 |
| calendarRange 1 month | 18.09 | 19.29 | 3238 |
| listDatabases | 0.59 | 0.63 | 1 |
| db rows count (SQL) | 0.58 | 0.6 | 1 |

| Operation | Time |
|---|---:|
| Atomic save of the whole database to disk (41.71 MB) | 159.66 ms |
| Backup, unencrypted (11.49 MB .ofbackup, verified) | 1884.89 ms |
| Backup, encrypted (scrypt N=2^17 + AES-256-GCM) | 2511.25 ms |
| Verify backup (SHA-256 of every entry) | 603.17 ms — result: OK |
| Cold open of the 41.71 MB database | 274.89 ms |
| PRAGMA integrity_check | 229.82 ms — result: ok |

**Memory (Node process RSS):** 61.61 MB at start → 174.69 MB after seeding all data → 619.58 MB at the end. The end figure includes two backup buffers, the decrypted verification copy and a second database instance opened for the cold-open test in the same process (external memory 251.28 MB); it is not the steady-state footprint of the app.

**Interpretation / limits.** Search and list queries stay interactive at this scale. `pageTree` returns all 10,000 notes in ~102 ms; the sidebar renders at most 200 root pages and the Notes list is not virtualized, so very large flat lists are the main remaining UI-scale risk. Because the database is held in memory (SQLite WASM) and written atomically as a whole file, save time grows linearly with database size (~159.66 ms at 41.71 MB); large attachments are stored as separate files and do not count toward this. Startup time on Windows hardware was not measured.

## 4. Visual audit (Pass 1 → fixes → Pass 2)

`scripts/visual-audit.mjs` launches the real built app under Electron (Playwright), seeds demo content through the app's own RPC API and captures 25 screens + 2 onboarding screens in **Light and Dark at 1366×768, 1440×900, 1920×1080 and 2560×1440** — **202 screenshots per pass, 0 renderer errors** in both passes.

| Pass | Folder | Screenshots |
|---|---|---:|
| Pass 0 (preliminary, light 1440 only) | `visual-audit/pass-0-preliminary-1440-light/` | 27 |
| Pass 1 (before fixes) | `visual-audit/pass-1/` | 202 |
| Pass 2 (after fixes) | `visual-audit/pass-2/` | 202 |

Findings from inspecting Pass 1 and the fixes verified in Pass 2:

| # | Finding (Pass 1) | Fix | Verified in Pass 2 |
|---|---|---|---|
| V1 | On any Settings page the sidebar highlighted **both** "Set up backup" and "Settings". | `Sidebar.tsx`: NavBtn takes a `sub`; the backup shortcut is active only on Settings → Backup, Settings on every other section. | `21-settings-backup-*`, `22-settings-ai-*` |
| V2 | Settings section list sometimes showed two highlighted rows (hover state left by the automated pointer looked like selection). | Audit parks the pointer away from controls before each shot; real selection logic confirmed single. | `20/21/22-settings-*` |
| V3 | The sticky word-count footer in the editor overlapped body text at 1366×768. | `.doc-foot` gets a background fade so text scrolls beneath it cleanly. | `03-page-editor-dark-1366x768.png` |
| V4 | Month calendar used only ~half the height at 2560×1440, leaving a large empty band. | `.month-grid.big` rows now flex to fill the viewport (min 104 px per week). | `11-calendar-month-*-2560x1440.png` |
| V5 | Dark mode: canvas sticky notes were glaringly bright. | Dark-theme sticky filter (brightness .8, saturation .85). | `17-canvas-dark-*` |
| V6 | Templates gallery: 28 solid blue "Use" buttons — visual noise. | "Use" is now a neutral secondary button; accent is reserved for primary actions. | `19-templates-*` |
| V7 | Audit artefact: the slash-menu shot typed "/" into the lecture note, polluting later code-block screenshots. | Audit restores the seeded page content before those shots. | `04-page-code-*` |
| V8 | Audit could not start: Playwright `waitForFunction` relies on eval, which the app's strict CSP (`script-src 'self'`) blocks. | Audit polls with `evaluate` instead; the CSP was kept unchanged. | pass 2 ran to completion |

Checked and acceptable in both passes: typography hierarchy, alignment of list rows and tables, dark-mode contrast of text and controls, no clipped labels at 1366×768 (long sidebar titles ellipsize), no horizontal overflow, restrained colour use.

## 5. Windows packaging and runtime checks

| Check | Result |
|---|---|
| `file Orsen-Folio-Setup-1.0.0-x64.exe` | PE32 executable (GUI) Intel i386, **Nullsoft Installer self-extracting archive** (NSIS stub is 32-bit by design; it installs the x64 app) |
| `file "Orsen Folio.exe"` (inside portable ZIP / win-unpacked) | **PE32+ executable (GUI) x86-64** |
| Portable ZIP contents | 74 entries: `Orsen Folio.exe`, Electron 33.4.11 runtime (ffmpeg.dll, icudtl.dat, resources.pak, …), `resources/app.asar` |
| app.asar contents match the audited build | yes — same hashed renderer bundle as `dist-renderer/` |
| Silent install under Wine 10.0 (`/S`) | exit 0; installed to `%LOCALAPPDATA%\Programs\Orsen Folio`; Start-menu and Desktop shortcuts created |
| Launch installed app under Wine | window rendered the onboarding screen; workspace `folio.sqlite` created in `%APPDATA%\Orsen Folio\workspaces\…` (`visual-audit/windows-wine/wine-installed-launch-1440x900.png`) |
| Silent uninstall under Wine | exit 0; program files and shortcuts removed; user data preserved (by design) |
| Launch portable build under Wine | onboarding rendered (`visual-audit/windows-wine/wine-portable-launch-1440x900.png`) |

**Not yet verified (requires a real Windows 10/11 machine):** native rendering (under Wine the bundled Inter web font fell back to a system font), SmartScreen behaviour of the unsigned binaries, DPAPI-backed key storage, Windows notifications, global shortcut, tray, session-lock auto-lock, microphone/system-audio recording, High-DPI scaling at 125–200 %, cold-start time, and the installer UI in interactive mode. The GitHub Actions workflow `.github/workflows/build-windows.yml` builds and tests on `windows-latest` and is the recommended next verification step.
