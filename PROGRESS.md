# Orsen Folio 1.0.0 — Project Progress

Last updated: 2026-12-17 (America/Ciudad_Juarez, UTC−7). Workspace: `/workspace/orsen-folio`.

| # | Phase | Status | Evidence |
|---|---|---|---|
| 1 | Environment inspection (Node 24, Wine 10, NSIS, Xvfb, ImageMagick, network for Electron downloads) | Done | Build Guide §1 |
| 2 | Architecture & stack decision (Electron 33 + React 18 + TS + SQLite WASM/FTS5 + NSIS) | Done | Orsen-Folio-Architecture.md |
| 3 | Project scaffold, tooling, TypeScript config | Done | package.json, tsconfig.json, vite/vitest configs |
| 4 | Brand identity & design system (mark, wordmark, icons, ICOs, tokens, light/dark/accents) | Done | assets/brand, src/renderer/styles/base.css |
| 5 | Core engine: storage, schema, migrations, search, services | Done | src/core/*.ts |
| 6 | Secure Vault & cryptography | Done | src/core/vault.ts, crypto.ts, Orsen-Folio-Security.md |
| 7 | Backup / restore, import / export (Markdown, CSV, ICS, PDF) | Done | src/core/backup.ts, ics.ts, csv.ts, markdown.ts |
| 8 | Electron main & preload (IPC allow-list, protocol, tray, shortcuts, timers, hardening) | Done | electron/ |
| 9 | Application shell (sidebar, tabs, right panel, palette, quick capture, onboarding, icon picker) | Done | src/renderer/shell |
| 10 | 13 modules (Home, Notes, Meetings, Tasks, Calendar, Databases, Vault, Files, Canvas, Templates, Settings, Trash, AI) | Done | src/renderer/modules |
| 11 | Unit & integration tests | Done — 65/65 pass | test-results/vitest-verbose.txt |
| 12 | Scale benchmark (10k notes / 5k tasks / 1k meetings / 10k records) | Done — O(n²) FTS update bug found & fixed (index rebuild 85.0 s → 1.6 s; task views 2.4 s → 43 ms) | benchmark-results*.json, Test Report §3 |
| 13 | Visual audit pass 1 (202 shots, light/dark × 1366/1440/1920/2560) | Done | visual-audit/pass-1 |
| 14 | Visual fixes (8 findings) + pass 2 (202 shots, 0 errors) | Done | visual-audit/pass-2, Test Report §4 |
| 15 | Windows x64 packaging (NSIS installer + portable ZIP) | Done — real PE files, unsigned | release/ |
| 16 | Windows runtime verification | Partial — Wine 10 silent install, launch, uninstall, portable launch OK; native Windows not tested | visual-audit/windows-wine, CI workflow |
| 17 | Documentation, notices, checksums, source archive, git commit | Done | release/*.md, release/*.pdf, SHA256SUMS.txt |

## Open items for the next release

1. Run `.github/workflows/build-windows.yml` (or `scripts/build-windows.ps1`) on real Windows 10/11 and test recording, notifications, tray, global shortcut, DPAPI, session-lock auto-lock and High-DPI.
2. Obtain a code-signing certificate and sign the installer and executable.
3. Commission an independent security review of the Vault and backup encryption.
4. Virtualize the Notes list and the sidebar tree for workspaces with tens of thousands of pages.
5. Windows Hello unlock, unlock rate-limiting, local transcription, more AI tools, UI translations (Tamil, Sinhala).
