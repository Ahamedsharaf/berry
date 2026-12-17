# Orsen Folio 1.0.0 — Architecture

## 1. Technology choice

Electron 33 + React 18 + TypeScript, SQLite (official WASM build with FTS5), NSIS installer via electron-builder. The specification preferred C#/WPF but allowed Electron when it gives a better result; Electron was chosen because (1) the block editor, canvas, calendar and database views need a rich, consistently rendered document surface (a WebView2-hosted editor would have been required in WPF anyway), (2) the whole business layer is plain TypeScript that runs and is unit-tested under Node without Electron, keeping a future macOS build cheap, and (3) packaging and cross-building for Windows x64 is reliable and reproducible from Linux CI.

SQLite runs as **WebAssembly** (`@sqlite.org/sqlite-wasm`) rather than a native module: no native rebuilds per Electron/OS, identical behaviour on every platform, FTS5 included. The working database is held in memory and persisted atomically (temp file + fsync + rename, previous generation kept). Trade-off: save cost is linear in database size (≈160 ms at 42 MB, see Test Report); attachments and audio are separate files.

## 2. Process and module layout

```
electron/main.ts        Main process: window, tray, global shortcuts, protocol, IPC allow-list, timers (backups, reminders, auto-lock)
electron/preload.ts     contextBridge: window.folio.rpc / on / pathForFile (only bridge to the renderer)
src/core/               Business logic — pure Node, no Electron imports, unit-tested
  db.ts                 FolioDB: SQLite WASM wrapper, migrations, transactions, atomic persistence, integrity check
  schema.ts             append-only migrations (3): pages, versions, links, comments, activity, meetings, recordings,
                        projects, tasks, events, reminders, dbs/db_rows, files, templates, canvases, kv, FTS5 search_idx + search_ref
  services.ts           Workspace: pages, search, meetings, tasks, projects, calendar, reminders, databases, files, canvas, trash
  vault.ts, crypto.ts   Secure Vault (separate DB) and crypto primitives (scrypt, AES-256-GCM, recovery key)
  backup.ts             .ofbackup create / verify / preview / restore / retention (+ optional encryption)
  formula.ts            sandboxed formula parser/evaluator for database properties (no eval)
  recurrence.ts nldate.ts  recurrence rules and natural-language dates
  ics.ts csv.ts markdown.ts  import/export formats
  icons.ts templates.ts settings.ts ai.ts  auto-icons, 28 templates, typed settings with validation, AI provider adapters
src/renderer/           React UI
  App.tsx store.ts api.ts actions.ts  routing/tabs, state store, typed RPC client
  shell/                Sidebar, RightPanel, CommandPalette, QuickCapture, Onboarding, IconPicker, Reminders, Logo
  editor/               TipTap/ProseMirror block editor + extensions (slash menu, page links, callouts, math, code)
  modules/              Home, Notes, Meetings, Tasks, Calendar, Databases, Vault, Files, Canvas, Templates, Settings, Trash, Ai
  styles/               base.css (design tokens: colour, type, spacing, radius, motion; light/dark/accent), modules.css
assets/brand/           SVG/PNG/ICO identity; assets/build/ installer resources
scripts/                build-main, benchmark, visual-audit, smoke, gen-notices, html-to-pdf, build-all.sh, build-windows.ps1
tests/                  Vitest suites (65 tests)
```

Layer separation required by the specification: Presentation (`src/renderer`), Business logic (`services.ts`), Storage (`db.ts`, `schema.ts`), Encryption (`crypto.ts`, `vault.ts`), Search (FTS5 in `services.ts`), Backup (`backup.ts`), Media (recordings in `services.ts` + `folio:` protocol), AI providers (`ai.ts`), OS integration and background jobs (`electron/main.ts`), Settings (`settings.ts`), Testing (`tests/`, `scripts/`).

## 3. Data flow

Renderer → `window.folio.rpc(method, ...args)` → `ipcMain.handle('rpc')` → allow-listed handler → `Workspace` / `Vault` / backup functions → FolioDB (in-memory SQLite) → debounced atomic save (700 ms) to `folio.sqlite`. Main process pushes events (reminders, backup status, vault lock) to the renderer via `webContents.send('event')`.

## 4. On-disk layout (Windows)

```
%APPDATA%\Orsen Folio\
  settings.json, workspaces.json, ai-keys.json (DPAPI-encrypted values)
  workspaces\<uuid>\folio.sqlite (+ .prev)   files\   audio\   vault\vault.sqlite  vault\blobs\*.enc
<chosen backup folder>\Orsen Folio Backups\*.ofbackup (+ .sha256)
```

## 5. Search

FTS5 table `search_idx(kind, ref_id, title, body)` with `unicode61 remove_diacritics 2` (works for Tamil and Sinhala), bm25 ranking with title weight 8, snippets with highlight markers, prefix queries, operator-safe query escaping. `search_ref` maps item ids to FTS rowids so updates are O(log n) (added in migration 3 after the scale benchmark).

## 6. Build and packaging

`npm run build` = esbuild (main/preload → `dist-electron/`, copies `sqlite3.wasm`) + Vite (renderer → `dist-renderer/`). `electron-builder --win nsis zip --x64` packs `dist-*` and icons into `app.asar`, producing the per-user NSIS installer (custom install directory, Start-menu + desktop shortcuts, uninstaller that keeps user data) and the portable ZIP.

## 7. Extending

Add a schema change as a new entry in `MIGRATIONS` (never edit shipped ones). Add an RPC by implementing it in `src/core` and registering it in the main-process allow-list. A macOS build needs only electron-builder `mac` targets and platform checks for tray/shortcuts.
