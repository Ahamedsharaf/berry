#!/usr/bin/env bash
# Berry — full reproducible build on Linux: install, typecheck, test, benchmark, build, visual audit, Windows x64 packaging, release files.
# Requirements: Node 20+ (tested 24.24), npm, wine (for rcedit/NSIS on Linux), xvfb-run, ImageMagick (visual-audit sample files), zip, sha256sum.
# Usage: scripts/build-all.sh [--skip-audit] [--skip-bench]
set -euo pipefail
cd "$(dirname "$0")/.."
SKIP_AUDIT=0; SKIP_BENCH=0
for a in "$@"; do case "$a" in --skip-audit) SKIP_AUDIT=1;; --skip-bench) SKIP_BENCH=1;; esac; done
VERSION=$(node -p "require('./package.json').version")
echo "==> Berry $VERSION"
npm ci
npm run typecheck
mkdir -p test-results
npx vitest run --reporter=verbose | tee test-results/vitest-verbose.txt
[ "$SKIP_BENCH" = 1 ] || node scripts/benchmark.mjs benchmark-results.json > test-results/benchmark.log
npm run build
xvfb-run -a node scripts/smoke.mjs | tee test-results/smoke.txt
[ "$SKIP_AUDIT" = 1 ] || xvfb-run -a -s "-screen 0 2600x1500x24" node scripts/visual-audit.mjs visual-audit/pass-2
rm -rf release-build
npx electron-builder --win nsis zip --x64 --publish never
mkdir -p release
cp "release-build/Berry-Setup-$VERSION-x64.exe" "release-build/Berry-Portable-$VERSION-x64.zip" release/
file "release/Berry-Setup-$VERSION-x64.exe" | grep -q "Nullsoft Installer" || { echo "installer is not an NSIS PE executable"; exit 1; }
unzip -l "release/Berry-Portable-$VERSION-x64.zip" | grep -q "Berry.exe" || { echo "portable zip lacks Berry.exe"; exit 1; }
node scripts/gen-notices.mjs release/THIRD-PARTY-NOTICES.txt
xvfb-run -a npx electron scripts/html-to-pdf.cjs --no-sandbox docs/user-guide/user-guide.html release/Berry-User-Guide.pdf
# brand assets
rm -f release/Berry-Brand-Assets.zip
TMP=$(mktemp -d); mkdir -p "$TMP/Berry-Brand-Assets/font-licenses"
cp -r assets/brand/svg assets/brand/png assets/brand/ico "$TMP/Berry-Brand-Assets/"
cp node_modules/@fontsource-variable/inter/LICENSE "$TMP/Berry-Brand-Assets/font-licenses/Inter-OFL-1.1.txt"
cp node_modules/@fontsource-variable/jetbrains-mono/LICENSE "$TMP/Berry-Brand-Assets/font-licenses/JetBrains-Mono-OFL-1.1.txt"
cp node_modules/@fontsource/noto-sans-tamil/LICENSE "$TMP/Berry-Brand-Assets/font-licenses/Noto-Sans-Tamil-OFL-1.1.txt"
cp node_modules/@fontsource/noto-sans-sinhala/LICENSE "$TMP/Berry-Brand-Assets/font-licenses/Noto-Sans-Sinhala-OFL-1.1.txt"
cp node_modules/katex/LICENSE "$TMP/Berry-Brand-Assets/font-licenses/KaTeX-fonts-MIT.txt"
cp docs/brand/README.md "$TMP/Berry-Brand-Assets/README.md"
(cd "$TMP" && zip -qr "$OLDPWD/release/Berry-Brand-Assets.zip" Berry-Brand-Assets); rm -rf "$TMP"
# clean source archive from the committed tree (excludes node_modules, release, dist-*, .git by construction)
git archive --format=zip --prefix=berry-$VERSION/ -o release/Berry-Source.zip HEAD -- . ':(exclude)release' ':(exclude)visual-audit/pass-0-preliminary-1440-light' ':(exclude)visual-audit/pass-1'
(cd release && rm -f SHA256SUMS.txt && sha256sum $(ls | grep -v '^SHA256SUMS.txt$' | sort) > SHA256SUMS.txt)
ls -lh release
