// Generates release/THIRD-PARTY-NOTICES.txt from package.json + the installed node_modules tree (real metadata, no guesses).
import fs from 'node:fs'; import path from 'node:path';
const root = process.cwd(); const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const out = process.argv[2] || 'release/THIRD-PARTY-NOTICES.txt';
const direct = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
// Packages whose code or assets ship inside the app (bundled into dist-renderer / dist-electron, or the Electron runtime itself).
const BUILD_ONLY = new Set(['@types/node', '@types/react', '@types/react-dom', '@types/turndown', '@vitejs/plugin-react', 'electron-builder', 'esbuild', 'playwright', 'png-to-ico', 'sharp', 'typescript', 'vite', 'vitest']);
const readPkg = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return null; } };
const licText = (dir) => { for (const f of fs.readdirSync(dir)) if (/^(licen[sc]e|copying|notice)(\.|$)/i.test(f)) return fs.readFileSync(path.join(dir, f), 'utf8').trim(); return ''; };
const licName = (p) => typeof p.license === 'string' ? p.license : p.license?.type ?? (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type).join(' OR ') : 'UNKNOWN');
// all installed packages
const all = new Map();
const walk = (nm) => { if (!fs.existsSync(nm)) return; for (const e of fs.readdirSync(nm)) { if (e.startsWith('.')) continue; const d = path.join(nm, e); if (e.startsWith('@')) { for (const s of fs.readdirSync(d)) visit(path.join(d, s)); } else visit(d); } };
const visit = (d) => { const p = readPkg(d); if (p?.name && !all.has(p.name + '@' + p.version)) all.set(p.name + '@' + p.version, { name: p.name, version: p.version, license: licName(p), dir: d }); walk(path.join(d, 'node_modules')); };
walk(path.join(root, 'node_modules'));
let s = 'ORSEN FOLIO 1.0.0 — THIRD-PARTY NOTICES\nCopyright (c) 2026 Orsen Labs\nGenerated ' + new Date().toISOString() + ' by scripts/gen-notices.mjs from package.json and node_modules.\n\n';
s += 'Orsen Folio includes or is built with the open-source software listed below. Each component is the property of its respective\nauthors and is distributed under its own licence, reproduced in this file. The Electron runtime ships its own LICENSE.electron.txt\nand LICENSES.chromium.html (Chromium and its dependencies) inside the installed application folder.\n\n';
s += '========================================================================\nPART 1 — COMPONENTS SHIPPED IN THE APPLICATION (direct dependencies)\n========================================================================\n\n';
const shipped = direct.filter((n) => !BUILD_ONLY.has(n)).sort();
for (const n of shipped) { const d = path.join(root, 'node_modules', n); const p = readPkg(d); if (!p) continue; s += '------------------------------------------------------------------------\n' + p.name + ' ' + p.version + '  —  ' + licName(p) + '\n' + (p.homepage ? p.homepage + '\n' : '') + '------------------------------------------------------------------------\n' + (licText(d) || '(No licence file in package; licence declared in package.json: ' + licName(p) + ')') + '\n\n'; }
s += '========================================================================\nPART 2 — BUILD AND TEST TOOLS (not shipped in the application)\n========================================================================\n\n';
for (const n of direct.filter((n) => BUILD_ONLY.has(n)).sort()) { const p = readPkg(path.join(root, 'node_modules', n)); if (p) s += p.name + ' ' + p.version + ' — ' + licName(p) + '\n'; }
const counts = {}; for (const v of all.values()) counts[v.license] = (counts[v.license] || 0) + 1;
s += '\n========================================================================\nPART 3 — COMPLETE INSTALLED PACKAGE INVENTORY (' + all.size + ' packages, including transitive)\n========================================================================\n\nLicence summary: ' + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ×' + v).join(', ') + '\n\n';
for (const v of [...all.values()].sort((a, b) => a.name.localeCompare(b.name))) s += v.name + '@' + v.version + '  ' + v.license + '\n';
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, s);
console.log(JSON.stringify({ out, shipped: shipped.length, installed: all.size, licences: counts }));
