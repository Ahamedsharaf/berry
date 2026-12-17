// Visual audit: launches the real built app (Electron + Playwright) with a fresh data folder, seeds demo content
// through the app's own RPC API, and captures every major screen in Light and Dark at four window sizes.
// Usage: xvfb-run -a -s "-screen 0 2600x1500x24" node scripts/visual-audit.mjs <outDir> [--sizes=1440x900,...] [--screens=home,notes]
import { _electron as electron } from 'playwright';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execSync } from 'node:child_process';

const out = path.resolve(process.argv[2] || 'visual-audit/pass-1'); fs.mkdirSync(out, { recursive: true });
const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.split('=')[1];
const SIZES = (arg('sizes') || '1366x768,1440x900,1920x1080,2560x1440').split(',').map((s) => s.split('x').map(Number));
const THEMES = (arg('themes') || 'light,dark').split(',');
const ONLY = arg('screens')?.split(',');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'of-audit-'));
// sample files for the Files library (generated locally)
const sampleDir = path.join(dir, 'samples'); fs.mkdirSync(sampleDir);
execSync('convert -size 640x420 gradient:"#9BB7F0"-"#F3E3C3" -fill "#ffffff" -draw "circle 470,120 470,60" ' + JSON.stringify(path.join(sampleDir, 'Ella Rock sunrise.png')));
execSync('convert -size 640x420 gradient:"#CFE8D8"-"#2F7D5B" ' + JSON.stringify(path.join(sampleDir, 'Tea estate.png')));
execSync('convert -size 600x800 xc:white -fill "#1A1A1A" -pointsize 28 -annotate +40+80 "Invoice #2026-114" -pointsize 18 -annotate +40+130 "Orsen Labs - Design services" ' + JSON.stringify(path.join(sampleDir, 'Invoice 2026-114.pdf')));
fs.writeFileSync(path.join(sampleDir, 'Reading list.txt'), 'Atomic Habits\nDeep Work\nThe Design of Everyday Things\n');

const app = await electron.launch({ args: ['.', '--no-sandbox'], cwd: process.cwd(), env: { ...process.env, ORSEN_USER_DATA: dir, ORSEN_NO_EXIT_BACKUP: '1', ORSEN_TEST_HOOKS: '1' } });
const win = await app.firstWindow(); const errors = [];
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); win.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
// Poll with evaluate (CDP callFunctionOn) — waitForFunction needs eval, which the app's strict CSP correctly refuses.
for (let i = 0; ; i++) { if (await win.evaluate(() => !!window.__folio && !!window.__folio.getState().settings).catch(() => false)) break; if (i > 150) throw new Error('App did not become ready'); await win.waitForTimeout(200); }
const resize = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows()[0]; b.setMinimumSize(800, 500); b.setContentSize(w, h); b.center(); }, [w, h]);
const R = (m, ...a) => win.evaluate(([m, a]) => window.folio.rpc(m, ...a), [m, a]);
const setSettings = async (patch) => win.evaluate(async (p) => { const s = await window.folio.rpc('settings.set', p); window.__folio.setState({ settings: s }); }, patch);
const go = (route) => win.evaluate((r) => window.__folio.go(r, { replace: true }), route);
const settle = (ms = 700) => win.waitForTimeout(ms);

// ---------- onboarding screenshots (fresh install) ----------
const shots = [];
async function shoot(name) { const f = path.join(out, name + '.png'); await win.screenshot({ path: f }); shots.push(f); }

// ---------- seed realistic demo content ----------
const DAY = 864e5; const now = Date.now(); const at = (d, h, m = 0) => { const x = new Date(now + d * DAY); x.setHours(h, m, 0, 0); return x.getTime(); };
async function seed() {
  const ids = {};
  const travel = await R('ws.createPage', { title: 'Sri Lanka trip — March', content: '<p>Two weeks between the hill country and the east coast. Train from Kandy to Ella is booked; still need the Arugam Bay guesthouse.</p><h2>Itinerary</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>Book Kandy → Ella observation car</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Confirm Arugam Bay stay (Y5 Hut?)</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Renew travel insurance</p></div></li></ul><div data-callout="info"><p>Passport scan and insurance policy are in the Vault.</p></div><h2>Budget</h2><table><tbody><tr><th><p>Item</p></th><th><p>Estimate</p></th><th><p>Notes</p></th></tr><tr><td><p>Trains</p></td><td><p>LKR 12,000</p></td><td><p>2nd class reserved</p></td></tr><tr><td><p>Stays</p></td><td><p>LKR 140,000</p></td><td><p>11 nights</p></td></tr><tr><td><p>Food</p></td><td><p>LKR 60,000</p></td><td><p></p></td></tr></tbody></table><h3>Phrases</h3><p>ආයුබෝවන් — Ayubowan (Sinhala, “may you live long”)</p><p>வணக்கம் — Vanakkam (Tamil, “hello”)</p>' });
  ids.travel = travel.id; await R('ws.updatePage', travel.id, { favorite: 1, pinned: 1 });
  const lec = await R('ws.createPage', { title: 'Data Structures — Lecture 7: Hash tables', content: '<p>Hash tables map keys to buckets with a hash function. Average lookup is <code>O(1)</code>, worst case <code>O(n)</code>.</p><h2>Collision handling</h2><ol><li><p>Separate chaining — each bucket holds a list</p></li><li><p>Open addressing — linear / quadratic probing</p></li></ol><pre><code class="language-python">def put(self, key, value):\n    i = hash(key) % len(self.buckets)\n    for pair in self.buckets[i]:\n        if pair[0] == key:\n            pair[1] = value\n            return\n    self.buckets[i].append([key, value])</code></pre><blockquote><p>Load factor α = n / m. Resize when α &gt; 0.75.</p></blockquote>' });
  ids.lecture = lec.id;
  await R('ws.createPage', { title: 'Brand guidelines — Aftermagic', content: '<p>Voice: confident, warm, specific. Avoid hype words.</p><h2>Colors</h2><p>Primary ink #1A1A1A, accent electric blue.</p>' });
  await R('ws.createPage', { title: 'Monthly budget — December', content: '<p>Rent, utilities, subscriptions and savings goals.</p>' });
  await R('ws.createPage', { title: 'Weekly review', content: '<h2>Wins</h2><ul><li><p>Shipped the Orsen Folio beta</p></li></ul><h2>Next week</h2><ul><li><p>Client workshop prep</p></li></ul>' });
  await R('ws.createPage', { title: 'Book notes — Deep Work', content: '<p>Rule 1: Work deeply. Rule 2: Embrace boredom.</p>' });
  await R('ws.createPage', { title: 'Recipe — Kiribath', content: '<p>Milk rice for celebrations. 2 cups rice, 1 can coconut milk, salt.</p>' });
  await R('ws.createPage', { title: 'Startup ideas', content: '<p>AI UGC studio for local brands; offline-first school notes app.</p>' });
  const sub = await R('ws.createPage', { title: 'Packing list', parent_id: travel.id, content: '<ul><li><p>Rain jacket</p></li><li><p>Power bank</p></li></ul>' });
  const proj = await R('ws.createProject', { name: 'Website relaunch', description: 'New portfolio site and CMS' }); ids.project = proj.id;
  const proj2 = await R('ws.createProject', { name: 'Final year coursework' });
  const T = [['Draft homepage copy', 1, 'in_progress', proj.id, ['writing']], ['Review client feedback', 0, 'todo', proj.id, ['client']], ['Export brand assets', 2, 'todo', proj.id, []], ['Submit DSA assignment', 0, 'todo', proj2.id, ['uni']], ['Pay electricity bill', -2, 'todo', null, ['home']], ['Call the bank about card', 3, 'todo', null, []], ['Book dentist appointment', 5, 'todo', null, ['health']], ['Set up backups to OneDrive folder', 0, 'done', null, []], ['Plan Ella hike', 9, 'todo', null, ['travel']]];
  let i = 0; for (const [title, d, status, project_id, tags] of T) await R('ws.createTask', { title, due_at: at(d, 9 + (i++ % 8)), status, project_id, tags, priority: i % 4 });
  const m1 = await R('ws.createMeeting', { title: 'Client kickoff — Catalyst', starts_at: at(0, 15), duration_min: 45, participants: ['Ahamed', 'Nimal', 'Fathima'], agenda: '1. Goals and success metrics\n2. Timeline and milestones\n3. Budget', notes: '<p>Client wants launch before Ramadan campaign. Focus on short-form video ads.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Send proposal by Friday</p></div></li></ul>' });
  ids.meeting = m1.id;
  await R('ws.createMeeting', { title: 'Weekly team sync', starts_at: at(1, 10), duration_min: 30, participants: ['Team'] });
  await R('ws.createMeeting', { title: 'Lecture: Operating Systems', starts_at: at(-1, 8, 30), duration_min: 90, status: 'done' });
  await R('ws.createTask', { title: 'Send proposal by Friday', meeting_id: m1.id, due_at: at(2, 17) });
  await win.evaluate(async (mid) => { const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.08; o.frequency.value = 330; const dst = ctx.createMediaStreamDestination(); o.connect(g).connect(dst); o.start(); const rec = new MediaRecorder(dst.stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); const done = new Promise((r) => rec.onstop = r); rec.start(); await new Promise((r) => setTimeout(r, 2500)); rec.stop(); await done; o.stop(); const b = new Blob(chunks, { type: 'audio/webm' }); const buf = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); await window.folio.rpc('meetings.saveRecording', mid, btoa(s), 'audio/webm', 2500, [{ t: 1200, label: 'Budget agreed' }]); }, m1.id);
  await R('ws.createEvent', { title: 'Gym', starts_at: at(0, 7), ends_at: at(0, 8), color: '#2F8F5B', recurrence: { freq: 'weekly', byWeekday: [1, 3, 5] } });
  await R('ws.createEvent', { title: 'Dinner with family', starts_at: at(2, 19, 30), ends_at: at(2, 21), color: '#C2453D' });
  await R('ws.createEvent', { title: 'Design review', starts_at: at(1, 14), ends_at: at(1, 15, 30), color: '#7A4FC4', location: 'Studio' });
  await R('ws.createEvent', { title: 'Public holiday', starts_at: at(4, 0), ends_at: at(5, 0), all_day: true, color: '#C99A1A' });
  const db = await R('ws.createDatabase', { name: 'Reading list', schema: [{ id: 'name', name: 'Title', type: 'text' }, { id: 'author', name: 'Author', type: 'text' }, { id: 'status', name: 'Status', type: 'status', options: [{ id: 's0', name: 'To read', color: 'gray' }, { id: 's1', name: 'Reading', color: 'blue' }, { id: 's2', name: 'Finished', color: 'green' }] }, { id: 'rating', name: 'Rating', type: 'number' }, { id: 'pages', name: 'Pages', type: 'number' }, { id: 'done', name: 'Finished on', type: 'date' }, { id: 'score', name: 'Score', type: 'formula', formula: 'if(prop("Rating") >= 4, "★ Favourite", "—")' }, { id: 'uid', name: 'ID', type: 'unique_id', prefix: 'BK-' }] });
  ids.db = db.id;
  for (const [name, author, status, rating, pages, done] of [['Deep Work', 'Cal Newport', 's2', 5, 296, '2026-10-02'], ['Atomic Habits', 'James Clear', 's2', 4, 320, '2026-08-14'], ['The Design of Everyday Things', 'Don Norman', 's1', null, 368, null], ['Thinking, Fast and Slow', 'Daniel Kahneman', 's0', null, 499, null], ['Show Your Work!', 'Austin Kleon', 's2', 3, 224, '2026-11-20'], ['Steal Like an Artist', 'Austin Kleon', 's0', null, 160, null]]) await R('ws.addRow', db.id, { name, author, status, rating, pages, done });
  const cv = await R('ws.createCanvas', 'Campaign brainstorm'); ids.canvas = cv.id;
  await R('ws.saveCanvas', cv.id, { data: { items: [
    { id: 'a', type: 'ellipse', x: 420, y: 220, w: 200, h: 110, text: 'Ramadan campaign' },
    { id: 'b', type: 'sticky', x: 120, y: 60, w: 190, h: 140, text: 'UGC-style testimonials in Tamil and Sinhala', color: '#FFF3B0' },
    { id: 'c', type: 'sticky', x: 720, y: 70, w: 190, h: 140, text: 'Short-form motion ads (6s, 15s)', color: '#DCE8FF' },
    { id: 'd', type: 'sticky', x: 140, y: 400, w: 190, h: 140, text: 'Budget: LKR 450k', color: '#D8F0DF' },
    { id: 'e', type: 'rect', x: 720, y: 400, w: 220, h: 100, text: 'Launch: 2 weeks before Ramadan' },
    { id: 'f', type: 'text', x: 120, y: -10, w: 420, h: 36, text: 'Catalyst × Aftermagic' } ],
    edges: [{ id: 'e1', from: 'b', to: 'a' }, { id: 'e2', from: 'c', to: 'a' }, { id: 'e3', from: 'a', to: 'd' }, { id: 'e4', from: 'a', to: 'e' }], view: { x: 40, y: 60, z: 1 } } });
  const files = fs.readdirSync(sampleDir).map((f) => path.join(sampleDir, f)); await R('files.addPaths', files, 'import');
  await R('vault.setup', 'correct-horse-battery-9', true);
  for (const it of [{ title: 'Passport', category: 'Passports', fields: [{ label: 'Number', value: 'N1234567', secret: true }, { label: 'Country', value: 'Sri Lanka', secret: false }], expires_at: at(48, 0), notes: 'Renew 6 months before expiry.' }, { title: 'National identity card', category: 'Identity documents', fields: [{ label: 'NIC', value: '200012345678', secret: true }] }, { title: 'Adobe Creative Cloud', category: 'Software licenses', fields: [{ label: 'Account', value: 'studio@example.com', secret: false }, { label: 'Licence key', value: 'XXXX-YYYY-ZZZZ', secret: true }], expires_at: at(200, 0) }, { title: 'Travel insurance policy', category: 'Insurance documents', fields: [{ label: 'Policy', value: 'TI-88231', secret: false }], expires_at: at(20, 0) }, { title: 'Degree certificate', category: 'Certificates' }, { title: 'Emergency contacts', category: 'Emergency information', notes: 'Family doctor, blood group O+' }]) await R('vault.save', it);
  await R('ws.trashPage', (await R('ws.createPage', { title: 'Old draft — ideas', content: '<p>Scratch notes</p>' })).id);
  await R('vault.lock');
  return ids;
}

// The slash-menu shot types into the lecture page; restore its seeded content so later shots are not polluted.
let lectureHtml = null;
const resetLecture = async (ids) => { await go({ view: 'home' }); await settle(150); if (lectureHtml === null) lectureHtml = (await R('ws.getPage', ids.lecture)).content; else await R('ws.updatePage', ids.lecture, { content: lectureHtml }); };
const SCREENS = [
  ['01-home', async () => go({ view: 'home' })],
  ['02-notes', async () => go({ view: 'notes' })],
  ['03-page-editor', async (ids) => go({ view: 'page', id: ids.travel })],
  ['04-page-code', async (ids) => { await resetLecture(ids); await go({ view: 'page', id: ids.lecture }); }],
  ['05-slash-menu', async (ids) => { await resetLecture(ids); await go({ view: 'page', id: ids.lecture }); await settle(600); await win.click('.ProseMirror p >> nth=0'); await win.keyboard.press('End'); await win.keyboard.press('Enter'); await win.keyboard.type('/'); }],
  ['06-command-palette', async () => { await go({ view: 'home' }); await settle(300); await win.evaluate(() => window.__folio.setState({ palette: true })); await settle(200); await win.keyboard.type('trip'); }],
  ['07-meetings', async () => go({ view: 'meetings' })],
  ['08-meeting', async (ids) => go({ view: 'meeting', id: ids.meeting })],
  ['09-tasks-list', async () => { await win.evaluate(() => { localStorage.setItem('tasks.layout', 'list'); localStorage.setItem('tasks.view', 'all'); }); await go({ view: 'home' }); await settle(100); await go({ view: 'tasks' }); }],
  ['10-tasks-board', async (ids) => { await win.evaluate(() => localStorage.setItem('tasks.layout', 'board')); await go({ view: 'home' }); await settle(100); await go({ view: 'tasks', id: ids.project, sub: 'project' }); }],
  ['11-calendar-month', async () => { await win.evaluate(() => localStorage.setItem('cal.mode', 'month')); await go({ view: 'home' }); await settle(100); await go({ view: 'calendar' }); }],
  ['12-calendar-week', async () => { await win.evaluate(() => localStorage.setItem('cal.mode', 'week')); await go({ view: 'home' }); await settle(100); await go({ view: 'calendar' }); }],
  ['13-vault-locked', async () => { await R('vault.lock'); await win.evaluate(async () => window.__folio.setState({ vault: await window.folio.rpc('vault.status') })); await go({ view: 'vault' }); }],
  ['14-vault-unlocked', async () => { await R('vault.unlock', 'correct-horse-battery-9'); await win.evaluate(async () => window.__folio.setState({ vault: await window.folio.rpc('vault.status') })); await go({ view: 'home' }); await settle(100); await go({ view: 'vault' }); await settle(500); await win.click('.vault .list-row >> nth=0').catch(() => {}); }],
  ['15-database-table', async (ids) => go({ view: 'database', id: ids.db })],
  ['16-database-board', async (ids) => { await go({ view: 'database', id: ids.db }); await settle(400); await win.click('.view-tab >> nth=1'); }],
  ['17-canvas', async (ids) => go({ view: 'canvas', id: ids.canvas })],
  ['18-files', async () => go({ view: 'files' })],
  ['19-templates', async () => go({ view: 'templates' })],
  ['20-settings-appearance', async () => go({ view: 'settings', sub: 'appearance' })],
  ['21-settings-backup', async () => go({ view: 'settings', sub: 'backup' })],
  ['22-settings-ai', async () => go({ view: 'settings', sub: 'ai' })],
  ['23-trash', async () => go({ view: 'trash' })],
  ['24-quick-capture', async () => { await go({ view: 'home' }); await settle(300); await win.evaluate(() => window.__folio.setState({ quick: true })); }],
  ['25-databases', async () => go({ view: 'databases' })],
];

// fresh-install onboarding first (light, 1440x900)
await resize(1440, 900); await settle(900);
await shoot('00-onboarding-1-light-1440x900');
await win.click('text=Get started'); await settle(400); await shoot('00-onboarding-2-light-1440x900');
await setSettings({ onboarding: { completed: true }, navigation: { restoreTabs: false } });
const ids = await seed(); await settle(500);
await win.evaluate(() => window.__folio.setState({ rev: Date.now() }));

for (const theme of THEMES) {
  await setSettings({ appearance: { theme } }); await settle(300);
  for (const [w, h] of SIZES) {
    await resize(w, h); await settle(500);
    for (const [name, fn] of SCREENS) {
      if (ONLY && !ONLY.some((o) => name.includes(o))) continue;
      await win.keyboard.press('Escape').catch(() => {}); await win.evaluate(() => window.__folio.setState({ palette: false, quick: false }));
      try { await fn(ids); } catch (e) { errors.push(name + ': ' + e.message); }
      await settle(name.includes('canvas') || name.includes('meeting') ? 1000 : 700);
      await win.mouse.move(w - 2, h - 2).catch(() => {});
      await shoot(name + '-' + theme + '-' + w + 'x' + h);
    }
  }
}
fs.writeFileSync(path.join(out, 'errors.json'), JSON.stringify(errors, null, 2));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ created: new Date().toISOString(), electron: await app.evaluate(() => process.versions.electron), screenshots: shots.map((s) => path.basename(s)), sizes: SIZES, themes: THEMES }, null, 2));
console.log('screenshots:', shots.length, 'errors:', errors.length); if (errors.length) console.log(errors.slice(0, 30).join('\n'));
await app.close();
