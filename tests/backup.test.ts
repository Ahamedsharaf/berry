import { describe, it, expect } from 'vitest'; import * as fs from 'node:fs'; import * as path from 'node:path';
import { createBackup, verifyBackup, previewBackup, restoreBackup, quarantineRestoredLinks, listBackups } from '../src/core/backup'; import { FolioDB } from '../src/core/db'; import { Workspace } from '../src/core/services'; import { makeWs, tmpdir } from './helpers';
const KDF = { N: 2 ** 14, r: 8, p: 1 };
describe('backup & restore', () => {
  it('creates verifiable snapshot, previews, restores into separate workspace', async () => {
    const { ws, db, dir } = await makeWs(); ws.createPage({ title: 'Backed up page', content: '<p>hello</p>' }); ws.createTask({ title: 'T1' });
    const src = path.join(tmpdir(), 'photo.png'); fs.writeFileSync(src, Buffer.from([137, 80, 78, 71, 1, 2, 3])); ws.addFile(src, 'import');
    const dest = tmpdir('bk'); const b = createBackup({ dbBytes: db.exportBytes(), workspaceDir: dir, workspaceName: 'Personal', schemaVersion: db.userVersion, appVersion: '1.0.0' }, dest);
    expect(fs.existsSync(b.file + '.sha256')).toBe(true); const v = await verifyBackup(b.file); expect(v.ok).toBe(true); expect(v.fileHashOk).toBe(true);
    const pv = await previewBackup(b.file); expect(pv.counts.pages).toBe(1); expect(pv.counts.tasks).toBe(1); expect(pv.attachmentCount).toBe(1);
    const target = path.join(tmpdir('rs'), 'restored'); restoreBackup(b.file, target);
    const db2 = await FolioDB.open(path.join(target, 'folio.sqlite')); const ws2 = new Workspace(db2, target); expect(ws2.search('backed')[0].title).toBe('Backed up page');
    const f = ws2.listFiles()[0]; expect(fs.readFileSync(ws2.filePath(f)!)).toEqual(fs.readFileSync(src));
  });
  it('detects tampering and corruption', async () => {
    const { db, dir } = await makeWs(); const dest = tmpdir('bk'); const b = createBackup({ dbBytes: db.exportBytes(), workspaceDir: dir, workspaceName: 'P', schemaVersion: 2, appVersion: '1.0.0' }, dest);
    const buf = fs.readFileSync(b.file); buf[Math.floor(buf.length / 2)] ^= 0xff; fs.writeFileSync(b.file, buf); const v = await verifyBackup(b.file); expect(v.ok).toBe(false); expect(v.fileHashOk).toBe(false);
  });
  it('quarantines restored links until the user locates them again', async () => {
    const { ws, db, dir } = await makeWs(); const linked = path.join(tmpdir(), 'linked.pdf'); fs.writeFileSync(linked, 'pdf'); ws.addFile(linked, 'link');
    const dest = tmpdir('bk'); const b = createBackup({ dbBytes: db.exportBytes(), workspaceDir: dir, workspaceName: 'P', schemaVersion: db.userVersion, appVersion: '1.0.0' }, dest);
    const target = path.join(tmpdir('rs'), 'restored'); restoreBackup(b.file, target); expect(await quarantineRestoredLinks(target)).toBe(1); expect(fs.existsSync(path.join(target, 'folio.sqlite.prev'))).toBe(false);
    const db2 = await FolioDB.open(path.join(target, 'folio.sqlite')); const ws2 = new Workspace(db2, target); const restored = ws2.listFiles()[0]; expect(restored.path).toBe(''); expect(ws2.filePath(restored)).toBeNull();
  });
  it('encrypted backups require the password and hide content', async () => {
    const { ws, db, dir } = await makeWs(); ws.createPage({ title: 'TOPSECRETPAGE' }); const dest = tmpdir('bk');
    const b = createBackup({ dbBytes: db.exportBytes(), workspaceDir: dir, workspaceName: 'P', schemaVersion: 2, appVersion: '1.0.0' }, dest, { passphrase: 'backup pass 1', kdf: KDF });
    expect(fs.readFileSync(b.file).toString('latin1').includes('TOPSECRETPAGE')).toBe(false); expect((await verifyBackup(b.file)).ok).toBe(false);
    expect((await verifyBackup(b.file, 'wrong')).problems.join()).toMatch(/incorrect/); expect((await verifyBackup(b.file, 'backup pass 1')).ok).toBe(true);
  });
  it('restore refuses non-empty target and retention prunes old backups', async () => {
    const { db, dir } = await makeWs(); const dest = tmpdir('bk'); const mk = () => createBackup({ dbBytes: db.exportBytes(), workspaceDir: dir, workspaceName: 'P', schemaVersion: 2, appVersion: '1.0.0' }, dest, { retention: 2 });
    const b1 = mk(); await new Promise((r) => setTimeout(r, 1100)); mk(); await new Promise((r) => setTimeout(r, 1100)); mk();
    expect(listBackups(dest).length).toBe(2); expect(fs.existsSync(b1.file)).toBe(false);
    const t = tmpdir('nonempty'); fs.writeFileSync(path.join(t, 'x'), '1'); expect(() => restoreBackup(listBackups(dest)[0].file, t)).toThrow(/empty/);
  });
});
