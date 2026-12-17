// Orsen Folio storage layer: official SQLite WASM (FTS5 enabled) with atomic on-disk persistence.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MIGRATIONS } from './schema';

type Sqlite3 = any;
let sqlitePromise: Promise<Sqlite3> | null = null;

export function locateWasm(): string {
  const candidates = [
    process.env.ORSEN_SQLITE_WASM || '',
    typeof __dirname !== 'undefined' ? path.join(__dirname, 'sqlite3.wasm') : '',
    path.join(process.cwd(), 'node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm'),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('SQLite engine file (sqlite3.wasm) is missing. Please reinstall Orsen Folio.');
}

export function loadSqlite(): Promise<Sqlite3> {
  if (!sqlitePromise) {
    const wasmBinary = fs.readFileSync(locateWasm());
    sqlitePromise = (sqlite3InitModule as any)({ wasmBinary, print: () => {}, printErr: () => {} });
  }
  return sqlitePromise!;
}

export type Row = Record<string, any>;
const nb = (b: any) => (Array.isArray(b) ? (b.length ? b : undefined) : b && Object.keys(b).length ? b : undefined);

/** Atomic write: temp file + fsync + rename, keeping one previous generation (.prev). */
export function atomicWrite(file: string, data: Uint8Array | string, keepPrev = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  if (keepPrev && fs.existsSync(file)) {
    try { fs.copyFileSync(file, file + '.prev'); } catch { /* best effort */ }
  }
  fs.renameSync(tmp, file);
}

export class FolioDB {
  private s: Sqlite3;
  private db: any;
  readonly file: string | null;
  private dirty = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  saveDelayMs = 700;
  onSaved?: () => void;
  onSaveError?: (e: Error) => void;
  private inTx = 0;
  migrations: string[] = MIGRATIONS;

  private constructor(s: Sqlite3, db: any, file: string | null) { this.s = s; this.db = db; this.file = file; }

  static async open(file: string | null, opts: { migrate?: boolean; migrations?: string[]; backupBeforeMigrate?: (bytes: Uint8Array, from: number) => void } = {}): Promise<FolioDB> {
    const s = await loadSqlite();
    const db = new s.oo1.DB(':memory:', 'c');
    const inst = new FolioDB(s, db, file);
    if (file && fs.existsSync(file)) {
      let bytes = fs.readFileSync(file);
      if (!inst.loadBytes(bytes)) {
        if (!fs.existsSync(file + '.prev')) throw new Error('The workspace database is damaged and could not be opened. Restore a backup from Settings → Backup.');
        // primary copy unreadable — fall back to previous generation
        bytes = fs.readFileSync(file + '.prev');
        if (!inst.loadBytes(bytes)) throw new Error('The workspace database could not be opened. A backup can be restored from Settings → Backup.');
      }
    }
    inst.db.exec('PRAGMA foreign_keys=ON;');
    if (opts.migrations) inst.migrations = opts.migrations;
    if (opts.migrate !== false) inst.migrate(opts.backupBeforeMigrate);
    return inst;
  }

  /** Replace in-memory content with serialized database bytes. Returns false if invalid. */
  loadBytes(bytes: Uint8Array): boolean {
    const { capi, wasm } = this.s;
    try {
      try { this.db.close(); } catch { /* ignore */ }
      this.db = new this.s.oo1.DB(':memory:', 'c');
      const copy = new Uint8Array(bytes.byteLength); copy.set(bytes);
      const p = wasm.allocFromTypedArray(copy);
      const rc = capi.sqlite3_deserialize(this.db.pointer, 'main', p, bytes.length, bytes.length,
        capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE);
      if (rc !== 0) return false;
      const r = this.get('PRAGMA quick_check');
      return !!r && Object.values(r)[0] === 'ok';
    } catch { return false; }
  }

  exportBytes(): Uint8Array { return this.s.capi.sqlite3_js_db_export(this.db.pointer); }

  get userVersion(): number { return Number(this.get('PRAGMA user_version')?.user_version ?? 0); }

  migrate(backupBeforeMigrate?: (bytes: Uint8Array, from: number) => void) {
    const from = this.userVersion;
    if (from >= this.migrations.length) return;
    if (from > 0 && backupBeforeMigrate) backupBeforeMigrate(this.exportBytes(), from);
    for (let v = from; v < this.migrations.length; v++) {
      this.transaction(() => {
        this.db.exec(this.migrations[v]);
        this.db.exec('PRAGMA user_version=' + (v + 1));
      });
    }
    this.markDirty();
  }

  exec(sql: string) { this.db.exec(sql); this.markDirty(); }

  all<T = Row>(sql: string, bind: any[] | Record<string, any> = []): T[] {
    return this.db.selectObjects(sql, nb(bind)) as T[];
  }
  get<T = Row>(sql: string, bind: any[] | Record<string, any> = []): T | undefined {
    const r = this.db.selectObjects(sql, nb(bind));
    return r[0] as T | undefined;
  }
  value(sql: string, bind: any[] = []): any { return this.db.selectValue(sql, nb(bind)); }
  run(sql: string, bind: any[] | Record<string, any> = []): number {
    this.db.exec({ sql, bind: nb(bind) });
    this.markDirty();
    return this.db.changes();
  }

  transaction<T>(fn: () => T): T {
    if (this.inTx > 0) { this.inTx++; try { return fn(); } finally { this.inTx--; } }
    this.db.exec('BEGIN');
    this.inTx = 1;
    try {
      const r = fn();
      this.db.exec('COMMIT');
      this.markDirty();
      return r;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    } finally { this.inTx = 0; }
  }

  integrityCheck(): { ok: boolean; details: string[] } {
    const rows = this.all('PRAGMA integrity_check');
    const details = rows.map((r) => String(Object.values(r)[0]));
    return { ok: details.length === 1 && details[0] === 'ok', details };
  }

  markDirty() {
    this.dirty = true;
    if (!this.file || this.inTx) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { try { this.save(); } catch (e) { this.onSaveError?.(e as Error); } }, this.saveDelayMs);
  }

  get isDirty() { return this.dirty; }

  save() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    if (!this.file || !this.dirty) return;
    atomicWrite(this.file, this.exportBytes(), true);
    this.dirty = false;
    this.onSaved?.();
  }

  close() { try { this.save(); } finally { this.db.close(); } }
}
