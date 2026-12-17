# Orsen Folio 1.0.0 — Feature Status

Legend — **Implemented**: built and wired into the UI. **Tested**: covered by automated Vitest tests (T), the Electron visual audit/smoke test on Linux (V), and/or the Wine install/launch test (W). **Partial**: works with stated limits. **Not in 1.0.0**: not built; the UI does not pretend otherwise. **Windows-only runtime**: depends on Windows behaviour not verified on native Windows for this release.

## P0 — Essential

| Feature | Status | Tested | Notes |
|---|---|---|---|
| Application shell (sidebar, tabs, right panel, breadcrumbs, back/forward) | Implemented | V | |
| Onboarding (welcome, appearance) | Implemented | V, W | |
| Notes & block editor (slash menu, headings, lists, checklists, toggles, callouts, tables, code + highlighting, KaTeX math, images, page links/backlinks, nesting, versions, comments, word count, find in page) | Implemented | T, V | |
| Automatic icons (with manual override) | Implemented | T, V | |
| Secure Vault (setup, master password, recovery key, AES-256-GCM, scrypt, categories, fields, secret masking, attachments, expiry/renewal, versions, auto-lock, clipboard clearing) | Implemented | T, V | |
| Vault: lock on Windows session lock | Implemented | — | Windows-only runtime (powerMonitor) |
| Vault: Windows Hello | **Not in 1.0.0** | — | UI states it is unavailable |
| Local storage (SQLite WASM, atomic writes, previous generation, migrations, integrity check) | Implemented | T | |
| Global search (FTS5, ranking, snippets, prefix, Tamil/Sinhala) + command palette | Implemented | T, V | p95 21 ms at 26k indexed items |
| Backup & restore (manual, scheduled, on exit, encrypted, verify, preview, restore to new workspace, retention) | Implemented | T, V | Cloud = user's synced folder; no upload by the app |
| Settings (17 sections, validated, persisted) | Implemented | T, V | |
| Multiple workspaces | Implemented | V | |
| Windows installer (NSIS, per-user, custom dir, shortcuts, uninstaller keeps data) + portable ZIP | Implemented | W | Unsigned |
| Data reliability (crash-safe save, corrupt-file fallback, pre-migration backup) | Implemented | T | |

## P1 — Important

| Feature | Status | Tested | Notes |
|---|---|---|---|
| Meetings (start/schedule, participants, agenda, notes, action items → tasks, decisions, follow-ups, history, search, templates) | Implemented | T, V | |
| Meeting recording (mic, device choice, level meter, pause/resume, timer, timestamp marks, playback speed, export, delete, crash recovery) | Implemented | V (synthetic audio saved & played back) | Real microphone capture: Windows-only runtime, not verified natively |
| System-audio capture | Partial | — | Uses Chromium loopback via getDisplayMedia; Windows-only runtime, unverified |
| Transcription / AI meeting summary | Transcription **not in 1.0.0**; summary via optional AI "Summarize" | T (request building) | |
| Tasks & projects (quick add NL, inbox/today/upcoming/overdue/completed, list/board/calendar/timeline, subtasks, checklists, dependencies, recurrence, reminders) | Implemented | T, V | |
| Calendar (day/week/month/agenda, recurring events, drag to reschedule, ICS import/export, reminders + snooze) | Implemented | T, V | |
| Windows notifications for reminders | Implemented | — | Windows-only runtime |
| Databases (typed properties, formulas, relations, rollups, unique IDs, table/board/calendar/gallery/timeline, filter/sort/group, CSV import/export) | Implemented | T, V | |
| Files (import or link, previews, tags, filters, SHA-256 duplicate detection, broken-link finder, storage breakdown) | Implemented | T, V | |
| Templates (28 built-in, custom templates) | Implemented | T, V | |
| Quick capture (in-app + global shortcut) | Implemented | V | Global shortcut: Windows-only runtime |
| Tray icon | Implemented | — | Windows-only runtime |
| Export page to Markdown / HTML / PDF; Markdown import | Implemented | T (Markdown) | |

## P2 — Advanced

| Feature | Status | Tested | Notes |
|---|---|---|---|
| Visual canvas (stickies, shapes, text, connectors, pan/zoom) | Implemented | V | |
| Optional AI (OpenAI, Anthropic, Gemini, xAI, OpenRouter, Ollama, custom; DPAPI-protected keys; preview before send; vault excluded) | Implemented | T | Actions: Summarize, Improve writing, Extract action items, Translate, Ask a question. Live provider calls not exercised (no keys used) |
| Other AI tools in the spec (flashcards, outlines, text→table, compare documents, tag suggestions…) | **Not in 1.0.0** | — | |
| Advanced database functions | Partial | T | formula functions, relations and rollups; no charts |
| Live multi-device sync | **Not in 1.0.0** | — | Backups to a synced folder only, clearly labelled |

## Cross-cutting

| Item | Status | Notes |
|---|---|---|
| Light / Dark / System themes, 5 accents, density, interface scale | Implemented, V | |
| Accessibility (keyboard navigation, focus rings, reduced motion, high contrast, larger targets, ARIA labels) | Partial | Settings exist and are applied; no screen-reader audit performed |
| High-DPI 125–200 % | Partial | Electron handles DPI; not verified on Windows displays |
| Localization (English/Tamil/Sinhala) | Partial | Tamil/Sinhala content, fonts and search work; UI is English only (no fake translations) |
| Large lists | Partial | 10k notes measured in core; Notes list not virtualized, sidebar shows first 200 root pages |
| Code signing | **Not done** | needs a certificate |
| Independent security audit | **Not done** | |
| Native Windows runtime testing | **Not done** | Wine 10 install/launch/uninstall only; CI workflow provided |
