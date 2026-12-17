// Scale benchmark implementation (bundled + run by scripts/benchmark.mjs). All numbers are measured, never estimated.
import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { FolioDB } from '../src/core/db'; import { Workspace } from '../src/core/services'; import { createBackup, verifyBackup } from '../src/core/backup';

const N = { notes: 10000, tasks: 5000, meetings: 1000, records: 10000 };
const WORDS = 'project budget meeting design research travel invoice lecture roadmap campaign client vault recipe garden reading finance health family launch review sprint brand video story ocean mountain coffee tea market strategy'.split(' ');
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = () => WORDS[Math.floor(rnd() * WORDS.length)];
const sentence = (n) => Array.from({ length: n }, pick).join(' ');
const t = () => performance.now();
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const r2 = (x) => Math.round(x * 100) / 100;
const mem = () => { const m = process.memoryUsage(); return { rssMB: r2(m.rss / 1048576), heapUsedMB: r2(m.heapUsed / 1048576), externalMB: r2(m.external / 1048576), arrayBuffersMB: r2(m.arrayBuffers / 1048576) }; };

export async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'of-bench-'));
  const res: any = { started: new Date().toISOString(), node: process.version, platform: process.platform + ' ' + process.arch, cpu: os.cpus()[0]?.model, cpus: os.cpus().length, totalMemGB: r2(os.totalmem() / 1073741824), counts: N, timingsMs: {}, memory: { start: mem() } };
  const db = await FolioDB.open(path.join(dir, 'folio.sqlite')); db.saveDelayMs = 1e9; const ws = new Workspace(db, dir);
  let a = t();
  db.transaction(() => { for (let i = 0; i < N.notes; i++) ws.createPage({ title: sentence(3) + ' ' + i, content: '<p>' + sentence(60) + '</p><p>' + sentence(40) + '</p>' }); });
  res.timingsMs.insertNotes = r2(t() - a);
  a = t(); const proj = ws.createProject({ name: 'Bench project' });
  db.transaction(() => { for (let i = 0; i < N.tasks; i++) ws.createTask({ title: sentence(4) + ' ' + i, project_id: i % 2 ? proj.id : null, due_at: Date.now() + (i % 60 - 30) * 86400000, priority: i % 4 }); });
  res.timingsMs.insertTasks = r2(t() - a);
  a = t();
  db.transaction(() => { for (let i = 0; i < N.meetings; i++) ws.createMeeting({ title: sentence(3) + ' sync ' + i, starts_at: Date.now() + (i - 500) * 3600000, agenda: sentence(20) }); });
  res.timingsMs.insertMeetings = r2(t() - a);
  a = t(); const d = ws.createDatabase({ name: 'Bench records', schema: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'n', name: 'Amount', type: 'number' }, { id: 'st', name: 'Status', type: 'status', options: [{ id: 's0', name: 'Open', color: 'gray' }, { id: 's1', name: 'Done', color: 'green' }] }] });
  db.transaction(() => { for (let i = 0; i < N.records; i++) ws.addRow(d.id, { name: sentence(3) + ' ' + i, n: Math.round(rnd() * 10000), st: i % 3 ? 's0' : 's1' }); });
  res.timingsMs.insertRecords = r2(t() - a);
  res.memory.afterSeed = mem();
  a = t(); ws.rebuildIndex(); res.timingsMs.rebuildFtsIndex = r2(t() - a);
  res.searchIndexRows = Number(db.value('SELECT count(*) FROM search_idx'));
  // FTS5 search latency
  const queries = Array.from({ length: 200 }, (_, i) => (i % 4 === 0 ? pick().slice(0, 4) : i % 4 === 1 ? pick() + ' ' + pick() : pick()));
  for (const q of queries.slice(0, 10)) ws.search(q); // warm-up
  const lat: number[] = []; let hits = 0;
  for (const q of queries) { const s = t(); hits += ws.search(q).length; lat.push(t() - s); }
  res.search = { queries: queries.length, p50Ms: r2(pct(lat, 50)), p95Ms: r2(pct(lat, 95)), maxMs: r2(Math.max(...lat)), avgResults: r2(hits / queries.length) };
  // Query latency for common list views
  const q = (name: string, fn: () => any, n = 30) => { fn(); const l: number[] = []; let rows = 0; for (let i = 0; i < n; i++) { const s = t(); const r = fn(); rows = Array.isArray(r) ? r.length : (r?.rows?.length ?? 0); l.push(t() - s); } return { name, p50Ms: r2(pct(l, 50)), p95Ms: r2(pct(l, 95)), rows }; };
  res.queries = [
    q('listPages(limit 50)', () => ws.listPages({ limit: 50 })),
    q('pageTree (all notes)', () => ws.pageTree(), 10),
    q('countPages', () => ws.countPages()),
    q('listTasks today', () => ws.listTasks('today')),
    q('listTasks upcoming', () => ws.listTasks('upcoming')),
    q('listTasks project', () => ws.listTasks('project', { project_id: proj.id })),
    q('listMeetings', () => ws.listMeetings({})),
    q('calendarRange 1 month', () => ws.calendarRange(Date.now() - 15 * 86400000, Date.now() + 15 * 86400000)),
    q('listDatabases', () => ws.listDatabases()),
    q('db rows count (SQL)', () => db.all('SELECT count(*) c FROM db_rows WHERE db_id=? AND deleted_at IS NULL', [d.id])),
  ];
  // Persistence + backup
  a = t(); db.save(); res.timingsMs.atomicSaveToDisk = r2(t() - a);
  res.dbFileMB = r2(fs.statSync(path.join(dir, 'folio.sqlite')).size / 1048576);
  a = t(); const bytes = db.exportBytes(); const bk = createBackup({ dbBytes: bytes, workspaceDir: dir, workspaceName: 'Bench', schemaVersion: 1, appVersion: '1.0.0' }, path.join(dir, 'backups')); res.timingsMs.backupPlain = r2(t() - a); res.backupPlainMB = r2(bk.size / 1048576);
  a = t(); const bke = createBackup({ dbBytes: bytes, workspaceDir: dir, workspaceName: 'Bench', schemaVersion: 1, appVersion: '1.0.0' }, path.join(dir, 'backups-enc'), { passphrase: 'bench-passphrase-123' }); res.timingsMs.backupEncrypted = r2(t() - a); res.backupEncryptedMB = r2(bke.size / 1048576);
  a = t(); const v = await verifyBackup(bk.file); res.timingsMs.verifyBackup = r2(t() - a); res.backupVerified = v.ok;
  db.close();
  a = t(); const db2 = await FolioDB.open(path.join(dir, 'folio.sqlite')); res.timingsMs.coldOpenDb = r2(t() - a);
  a = t(); res.integrityOk = db2.integrityCheck().ok; res.timingsMs.integrityCheck = r2(t() - a); db2.close();
  res.memory.end = mem();
  res.finished = new Date().toISOString();
  fs.rmSync(dir, { recursive: true, force: true });
  return res;
}
