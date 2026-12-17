// Scale benchmark: bundles the real core modules with esbuild and seeds a temporary SQLite (WASM, FTS5) workspace with
// 10,000 notes, 5,000 tasks, 1,000 meetings and 10,000 database records. Usage: node scripts/benchmark.mjs [out.json]
import { build } from 'esbuild'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'of-bench-build-')), 'bench.mjs');
await build({ entryPoints: [path.resolve('scripts/benchmark-impl.ts')], bundle: true, platform: 'node', format: 'esm', outfile: outFile, external: ['@sqlite.org/sqlite-wasm'], logLevel: 'error', banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" } });
fs.symlinkSync(path.resolve('node_modules'), path.join(path.dirname(outFile), 'node_modules'));
const { run } = await import(pathToFileURL(outFile).href);
const res = await run();
const dest = process.argv[2] || 'benchmark-results.json';
fs.writeFileSync(dest, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
