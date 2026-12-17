// Launches the built app under Electron, records renderer errors and takes one screenshot. Usage: xvfb-run -a node scripts/smoke.mjs
import { _electron as electron } from 'playwright';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'of-smoke-'));
const app = await electron.launch({ args: ['.', '--no-sandbox'], cwd: process.cwd(), env: { ...process.env, ORSEN_USER_DATA: dir, ORSEN_NO_EXIT_BACKUP: '1', ORSEN_TEST_HOOKS: '1' } });
const errors = [];
app.process().stdout.on('data', (d) => process.stdout.write('[main] ' + d));
app.process().stderr.on('data', (d) => { const s = String(d); if (!/dbus|gpu|Fontconfig|libva|viz_main/i.test(s)) process.stdout.write('[main-err] ' + s); });
const win = await app.firstWindow();
win.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
win.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await win.waitForTimeout(2500);
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
await win.screenshot({ path: '/tmp/of-smoke-1.png' });
console.log('title:', await win.title());
console.log('hooks:', await win.evaluate(() => !!window.__folio));
console.log('errors:', JSON.stringify(errors, null, 1));
await app.close();
