import { describe, it, expect } from 'vitest'; import * as fs from 'node:fs'; import * as path from 'node:path';
import { FolioDB, atomicWrite } from '../src/core/db'; import { MIGRATIONS } from '../src/core/schema'; import { tmpdir, makeWs } from './helpers';
describe('storage', () => {
  it('creates schema at latest version and passes integrity check', async () => { const { db } = await makeWs(); expect(db.userVersion).toBe(MIGRATIONS.length); expect(db.integrityCheck().ok).toBe(true); });
  it('persists to disk atomically and reloads', async () => {
    const dir = tmpdir(); const f = path.join(dir, 'a.sqlite'); const db = await FolioDB.open(f); db.run("INSERT INTO kv(k,v) VALUES('x','1')"); db.save();
    expect(fs.existsSync(f)).toBe(true); expect(fs.readdirSync(dir).some((n) => n.includes('.tmp-'))).toBe(false); db.close();
    const db2 = await FolioDB.open(f); expect(db2.get("SELECT v FROM kv WHERE k='x'")?.v).toBe('1');
  });
  it('falls back to previous generation when primary file is corrupted', async () => {
    const dir = tmpdir(); const f = path.join(dir, 'b.sqlite'); const db = await FolioDB.open(f); db.run("INSERT INTO kv(k,v) VALUES('a','1')"); db.save(); db.run("INSERT INTO kv(k,v) VALUES('b','2')"); db.save(); db.close();
    fs.writeFileSync(f, Buffer.from('garbage-not-sqlite'));
    const db2 = await FolioDB.open(f); expect(db2.get("SELECT v FROM kv WHERE k='a'")?.v).toBe('1');
  });
  it('rolls back failed transactions', async () => { const { db } = await makeWs(); expect(() => db.transaction(() => { db.run("INSERT INTO kv(k,v) VALUES('t','1')"); throw new Error('boom'); })).toThrow('boom'); expect(db.get("SELECT v FROM kv WHERE k='t'")).toBeUndefined(); });
  it('takes a pre-migration backup when upgrading an older schema', async () => {
    const dir = tmpdir(); const f = path.join(dir, 'm.sqlite'); const db = await FolioDB.open(f, { migrate: false }); db.migrations = MIGRATIONS.slice(0, 1); db.migrate(); db.save(); db.close();
    let backedUp = -1; const db2 = await FolioDB.open(f, { backupBeforeMigrate: (_b, from) => { backedUp = from; } }); expect(backedUp).toBe(1); expect(db2.userVersion).toBe(MIGRATIONS.length);
  });
  it('atomicWrite leaves no temp files', () => { const d = tmpdir(); atomicWrite(path.join(d, 'x.json'), '{}', true); atomicWrite(path.join(d, 'x.json'), '{"a":1}', true); expect(fs.readdirSync(d).sort()).toEqual(['x.json', 'x.json.prev']); });
});
