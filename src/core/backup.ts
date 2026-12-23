// Versioned, verifiable backups. A backup is a consistent snapshot (never the live database file):
// ZIP { manifest.json, folio.sqlite, vault.sqlite, files/**, audio/** } optionally wrapped in AES-256-GCM (scrypt passphrase).
import * as fs from 'node:fs';
import * as path from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import { deriveKey, newKdf, seal, open, sha256, KdfParams } from './crypto';
import { atomicWrite, FolioDB } from './db';

export const BACKUP_EXT = '.ofbackup';
const MAGIC = Buffer.from('OFBKENC1');

export interface BackupManifest { app: 'Orsen Folio'; format: 1; appVersion: string; created_at: number; workspace: string; encrypted: boolean; files: Record<string, { size: number; sha256: string }>; schemaVersion: number }
export interface BackupInput { dbBytes: Uint8Array; vaultBytes?: Uint8Array | null; workspaceDir: string; workspaceName: string; schemaVersion: number; appVersion: string }

function walk(dir: string, base: string, out: Record<string, Uint8Array>, prefix: string) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out, prefix); else if (e.isFile() && !e.name.includes('.tmp-')) out[prefix + path.relative(base, p).split(path.sep).join('/')] = fs.readFileSync(p);
  }
}

export function backupFileName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return 'Orsen-Folio-Backup-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + BACKUP_EXT;
}

export function createBackup(input: BackupInput, destDir: string, opts: { passphrase?: string; retention?: number; kdf?: { N: number; r: number; p: number } } = {}) {
  const entries: Record<string, Uint8Array> = { 'folio.sqlite': input.dbBytes };
  if (input.vaultBytes) entries['vault.sqlite'] = input.vaultBytes;
  walk(path.join(input.workspaceDir, 'files'), input.workspaceDir, entries, '');
  walk(path.join(input.workspaceDir, 'audio'), input.workspaceDir, entries, '');
  walk(path.join(input.workspaceDir, 'vault', 'blobs'), input.workspaceDir, entries, '');
  const manifest: BackupManifest = { app: 'Orsen Folio', format: 1, appVersion: input.appVersion, created_at: Date.now(), workspace: input.workspaceName, encrypted: !!opts.passphrase, schemaVersion: input.schemaVersion, files: {} };
  for (const [k, v] of Object.entries(entries)) manifest.files[k] = { size: v.length, sha256: sha256(v) };
  entries['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2));
  let out: Buffer = Buffer.from(zipSync(entries, { level: 6 }));
  if (opts.passphrase) {
    const kdf = newKdf(opts.kdf); const key = deriveKey(opts.passphrase, kdf);
    const kdfJson = Buffer.from(JSON.stringify(kdf)); const len = Buffer.alloc(4); len.writeUInt32BE(kdfJson.length);
    out = Buffer.concat([MAGIC, len, kdfJson, seal(key, out, 'backup-v1')]); key.fill(0);
  }
  fs.mkdirSync(destDir, { recursive: true });
  const file = path.join(destDir, backupFileName(new Date(manifest.created_at)));
  atomicWrite(file, out);
  const hash = sha256(out);
  atomicWrite(file + '.sha256', hash + '  ' + path.basename(file) + '\n');
  const removed = opts.retention ? applyRetention(destDir, opts.retention) : [];
  return { file, size: out.length, sha256: hash, manifest, removed };
}

export function listBackups(dir: string) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(BACKUP_EXT)).map((f) => { const st = fs.statSync(path.join(dir, f)); return { file: path.join(dir, f), name: f, size: st.size, mtime: st.mtimeMs, encrypted: isEncrypted(path.join(dir, f)) }; }).sort((a, b) => b.name.localeCompare(a.name));
}

export function applyRetention(dir: string, keep: number): string[] {
  const all = listBackups(dir); const removed: string[] = [];
  for (const b of all.slice(Math.max(1, keep))) { fs.rmSync(b.file, { force: true }); fs.rmSync(b.file + '.sha256', { force: true }); removed.push(b.file); }
  return removed;
}

export function isEncrypted(file: string) { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0); fs.closeSync(fd); return b.equals(MAGIC); }

function decode(file: string, passphrase?: string): Record<string, Uint8Array> {
  let buf: Buffer = fs.readFileSync(file);
  if (buf.subarray(0, 8).equals(MAGIC)) {
    if (!passphrase) throw new Error('This backup is encrypted. Enter its backup password.');
    const len = buf.readUInt32BE(8); const kdf = JSON.parse(buf.subarray(12, 12 + len).toString()) as KdfParams;
    const key = deriveKey(passphrase, kdf);
    try { buf = open(key, buf.subarray(12 + len), 'backup-v1'); } catch { throw new Error('The backup password is incorrect, or the file is damaged.'); } finally { key.fill(0); }
  }
  try { return unzipSync(new Uint8Array(buf)); } catch { throw new Error('The backup file is damaged and cannot be read.'); }
}

export interface VerifyResult { ok: boolean; problems: string[]; manifest?: BackupManifest; fileHashOk: boolean | null }

export async function verifyBackup(file: string, passphrase?: string): Promise<VerifyResult> {
  const problems: string[] = []; let fileHashOk: boolean | null = null;
  if (fs.existsSync(file + '.sha256')) { const expect = fs.readFileSync(file + '.sha256', 'utf8').split(/\s+/)[0]; fileHashOk = expect === sha256(fs.readFileSync(file)); if (!fileHashOk) problems.push('Checksum does not match — the file was modified or damaged.'); }
  let entries: Record<string, Uint8Array>;
  try { entries = decode(file, passphrase); } catch (e) { return { ok: false, problems: [...problems, (e as Error).message], fileHashOk }; }
  const m = entries['manifest.json'] ? JSON.parse(Buffer.from(entries['manifest.json']).toString()) as BackupManifest : undefined;
  if (!m) return { ok: false, problems: [...problems, 'Missing manifest'], fileHashOk };
  for (const [k, info] of Object.entries(m.files)) { const v = entries[k]; if (!v) problems.push('Missing: ' + k); else if (sha256(v) !== info.sha256) problems.push('Corrupted: ' + k); }
  try { const db = await FolioDB.open(null, { migrate: false }); if (!db.loadBytes(entries['folio.sqlite'])) problems.push('Database failed its integrity check'); db.close(); } catch { problems.push('Database could not be opened'); }
  return { ok: problems.length === 0, problems, manifest: m, fileHashOk };
}

export async function previewBackup(file: string, passphrase?: string) {
  const entries = decode(file, passphrase);
  const manifest = JSON.parse(Buffer.from(entries['manifest.json']).toString()) as BackupManifest;
  const db = await FolioDB.open(null, { migrate: false });
  const counts: Record<string, number> = {};
  if (db.loadBytes(entries['folio.sqlite'])) {
    const q = (sql: string) => { try { return Number(db.value(sql)); } catch { return 0; } };
    counts.pages = q("SELECT count(*) FROM pages WHERE deleted_at IS NULL"); counts.meetings = q('SELECT count(*) FROM meetings WHERE deleted_at IS NULL');
    counts.tasks = q('SELECT count(*) FROM tasks WHERE deleted_at IS NULL'); counts.events = q('SELECT count(*) FROM events WHERE deleted_at IS NULL');
    counts.databases = q('SELECT count(*) FROM dbs WHERE deleted_at IS NULL'); counts.files = q('SELECT count(*) FROM files WHERE deleted_at IS NULL');
    counts.recentTitles = 0;
  }
  const recent = db.all<{ title: string }>("SELECT title FROM pages WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5").map((r) => r.title);
  db.close();
  return { manifest, counts, recent, hasVault: !!entries['vault.sqlite'], attachmentCount: Object.keys(entries).filter((k) => k.startsWith('files/') || k.startsWith('audio/')).length };
}

/** Restore into a NEW directory (never over the live workspace). */
export function restoreBackup(file: string, targetDir: string, passphrase?: string) {
  if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length) throw new Error('Restore target must be an empty folder.');
  const entries = decode(file, passphrase);
  for (const [k, v] of Object.entries(entries)) {
    if (k === 'manifest.json') continue;
    const norm = path.normalize(k); if (norm.startsWith('..') || path.isAbsolute(norm)) throw new Error('Unsafe path in backup: ' + k);
    const dest = k === 'vault.sqlite' ? path.join(targetDir, 'vault', 'vault.sqlite') : path.join(targetDir, norm);
    atomicWrite(dest, v);
  }
  return { targetDir, manifest: JSON.parse(Buffer.from(entries['manifest.json']).toString()) as BackupManifest };
}

/** A restored backup cannot carry authorization to read files outside its new workspace. */
export async function quarantineRestoredLinks(targetDir: string) {
  const dbFile = path.join(targetDir, 'folio.sqlite'); const db = await FolioDB.open(dbFile);
  try {
    const changed = db.run("UPDATE files SET path='' WHERE mode='link' AND path<>''");
    db.save();
    return changed;
  } finally { try { db.close(); } finally { fs.rmSync(dbFile + '.prev', { force: true }); } }
}
