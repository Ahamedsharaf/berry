# Orsen Folio 1.0.0 — Build Guide

Reproducible instructions for building, testing and packaging Orsen Folio for Windows x64, from Linux (cross-build, how the 1.0.0 release was produced) or natively on Windows.

## 1. Toolchain (versions used for 1.0.0)

| Tool | Version | Notes |
|---|---|---|
| Node.js | 24.24.0 (20 LTS or newer works) | npm lockfile: `package-lock.json` |
| Electron | 33.4.11 | downloaded by npm / electron-builder |
| electron-builder | 25.1.8 | NSIS 3.0.4.1 + winCodeSign 2.6.0 are downloaded automatically |
| TypeScript / Vite / esbuild / Vitest | 5.6 / 5.4 / 0.28 / 2.1.9 | |
| Wine (Linux only) | 10.0 | electron-builder uses it to stamp icons/version info into the .exe |
| xvfb-run, ImageMagick | any | only for the Electron smoke test and visual audit on Linux |

## 2. Quick start

```bash
git clone <repo> orsen-folio && cd orsen-folio
npm ci
npm test               # 65 unit/integration tests
npm run build          # dist-electron/ + dist-renderer/
npm start              # run the app (Linux/macOS/Windows)
```

Development with hot reload: `npm run dev` (Vite) in one terminal and `VITE_DEV_SERVER_URL=http://localhost:5173 npx electron .` in another. The installed app never needs a dev server.

## 3. Linux → Windows x64 (cross-build)

```bash
sudo apt-get install -y wine xvfb imagemagick zip    # Debian/Ubuntu
scripts/build-all.sh            # install, typecheck, test, benchmark, build, smoke, visual audit, package, docs, checksums
# or just the packages:
npm run build && npx electron-builder --win nsis zip --x64 --publish never
```

Outputs in `release-build/`: `Orsen-Folio-Setup-1.0.0-x64.exe` (NSIS), `Orsen-Folio-Portable-1.0.0-x64.zip`, `win-unpacked/`. `build-all.sh` copies them to `release/`, regenerates `THIRD-PARTY-NOTICES.txt`, the User Guide PDF, the brand-asset ZIP, the source ZIP (`git archive` of the committed tree — commit first) and `SHA256SUMS.txt`.

Verify:
```bash
file release/Orsen-Folio-Setup-1.0.0-x64.exe          # PE32 ... Nullsoft Installer self-extracting archive
unzip -l release/Orsen-Folio-Portable-1.0.0-x64.zip | grep "Orsen Folio.exe"
cd release && sha256sum -c SHA256SUMS.txt
```

Optional Wine install test (what the 1.0.0 report used):
```bash
export WINEPREFIX=$PWD/../wine-test/prefix
xvfb-run -a wine release/Orsen-Folio-Setup-1.0.0-x64.exe /S
xvfb-run -a wine "$WINEPREFIX/drive_c/users/$USER/AppData/Local/Programs/Orsen Folio/Orsen Folio.exe" --no-sandbox --disable-gpu
```

## 4. Native Windows build

Requirements: Windows 10/11 x64, Node.js 20+ LTS, Git. No Visual Studio needed (no native modules — SQLite is WebAssembly).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1          # tests, build, package, 15 s smoke launch, checksums
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Sign    # with code signing (see §6)
```

## 5. Continuous integration

`.github/workflows/build-windows.yml` runs on `windows-latest`: `npm ci` → typecheck → Vitest → scale benchmark → build → package → native smoke launch → silent install/uninstall check → checksums → uploads the installer, portable ZIP and benchmark JSON as artifacts.

## 6. Code signing (not done for 1.0.0)

Set `CSC_LINK` (path or base64 of a .pfx) and `CSC_KEY_PASSWORD` before `electron-builder` (in CI: repository secrets `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`). electron-builder then signs `Orsen Folio.exe`, the uninstaller and the installer.

## 7. Other scripts

| Command | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` across core, electron and renderer |
| `npm run bench` | scale benchmark → `benchmark-results.json` |
| `npm run audit:visual -- visual-audit/pass-N` | 202 screenshots (light/dark × 4 sizes) of the real app |
| `xvfb-run -a node scripts/smoke.mjs` | launch the built app, report renderer errors |
| `node scripts/gen-notices.mjs` | third-party licence inventory |

## 8. Runtime options

| Variable / file | Effect |
|---|---|
| `OrsenFolioData\` folder next to `Orsen Folio.exe` | portable mode: all data is stored there instead of `%APPDATA%\Orsen Folio` (create the folder after unzipping the portable build) |
| `ORSEN_USER_DATA` | override the data folder (testing) |
| `ORSEN_NO_EXIT_BACKUP=1` | skip backup-on-exit (testing) |
