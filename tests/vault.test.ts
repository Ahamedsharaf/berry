import { describe, it, expect } from 'vitest'; import * as fs from 'node:fs'; import * as path from 'node:path';
import { Vault, ACCOUNT_PASSWORDS, VAULT_CATEGORIES } from '../src/core/vault'; import { seal, open, generateRecoveryKey } from '../src/core/crypto'; import { tmpdir, makeWs } from './helpers'; import * as crypto from 'node:crypto';
const FAST = { N: 2 ** 14, r: 8, p: 1 };
async function mk() { const dir = tmpdir('vault'); const v = new Vault(dir); v.kdfParams = FAST; await v.init(path.join(dir, 'vault.sqlite')); return { v, dir }; }
describe('vault', () => {
  it('setup, unlock with correct password only, lock wipes access', async () => {
    const { v } = await mk(); const { recoveryKey } = v.setup('correct horse battery'); expect(recoveryKey).toMatch(/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/);
    v.save({ title: 'Passport', category: 'Passports', fields: [{ label: 'Number', value: 'N1234567', secret: true }] }); v.lock();
    expect(() => v.list()).toThrow('locked'); expect(v.unlock('wrong password')).toBe(false); expect(v.unlock('correct horse battery')).toBe(true); expect(v.list()[0].title).toBe('Passport');
  });
  it('stores only ciphertext on disk (no plaintext titles, fields or attachment bytes)', async () => {
    const { v, dir } = await mk(); v.setup('another strong pass'); const it = v.save({ title: 'SecretTitleXYZ', notes: 'PlainNoteABC', fields: [{ label: 'PIN', value: '987654' }] });
    v.addFile(it.id, 'scan.txt', 'text/plain', Buffer.from('ATTACHMENT-PLAINTEXT-777')); v.flush();
    const all = [fs.readFileSync(path.join(dir, 'vault.sqlite')), ...fs.readdirSync(path.join(dir, 'blobs')).map((f) => fs.readFileSync(path.join(dir, 'blobs', f)))].map((b) => b.toString('latin1')).join('');
    for (const s of ['SecretTitleXYZ', 'PlainNoteABC', '987654', 'ATTACHMENT-PLAINTEXT-777', 'another strong pass']) expect(all.includes(s)).toBe(false);
    expect(v.readFile(v.get(it.id)!.files[0].id).toString()).toBe('ATTACHMENT-PLAINTEXT-777');
  });
  it('recovery key resets password; old password stops working; change password works', async () => {
    const { v } = await mk(); const { recoveryKey } = v.setup('first password 1'); v.save({ title: 'Item' }); v.lock();
    expect(v.recover('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH', 'new password 22')).toBe(false);
    expect(v.recover(recoveryKey!.toLowerCase(), 'new password 22')).toBe(true); v.lock(); expect(v.unlock('first password 1')).toBe(false); expect(v.unlock('new password 22')).toBe(true); expect(v.list().length).toBe(1);
    expect(v.changePassword('new password 22', 'third password 333')).toBe(true); v.lock(); expect(v.unlock('third password 333')).toBe(true);
  });
  it('tampered ciphertext is rejected (GCM authentication); nonces are unique', () => {
    const k = crypto.randomBytes(32); const a = seal(k, Buffer.from('hello')); const b = seal(k, Buffer.from('hello')); expect(a.equals(b)).toBe(false);
    a[a.length - 1] ^= 1; expect(() => open(k, a)).toThrow(); expect(() => open(k, b, 'wrong-aad')).toThrow(); expect(open(k, b).toString()).toBe('hello');
    expect(new Set(Array.from({ length: 50 }, generateRecoveryKey)).size).toBe(50);
  });
  it('vault content never reaches the workspace search index', async () => {
    const { v } = await mk(); const { ws } = await makeWs(); v.setup('isolation test pw'); v.save({ title: 'Insurance policy ZEBRA' });
    ws.rebuildIndex(); expect(ws.search('ZEBRA').length).toBe(0); expect(v.search('zebra').length).toBe(1); v.lock(); expect(() => v.search('zebra')).toThrow();
  });
  it('account passwords are encrypted, masked, excluded from secret search and survive reopening', async () => {
    const { v, dir } = await mk(); v.setup('account vault master');
    expect(VAULT_CATEGORIES).toContain(ACCOUNT_PASSWORDS);
    const item = v.save({ title: 'Gmail', category: ACCOUNT_PASSWORDS, fields: [
      { label: 'Username / email', value: 'person@example.test' },
      { label: 'Password', value: 'unique-account-secret-123!', secret: false },
      { label: 'Recovery codes', value: 'recovery-secret-456' },
    ] });
    expect(item.fields.slice(1).every(f => f.secret)).toBe(true);
    expect(v.search('person@example.test')).toHaveLength(1);
    expect(v.search('unique-account-secret-123!')).toHaveLength(0);
    expect(v.search('recovery-secret-456')).toHaveLength(0);
    v.flush(); v.close();
    const raw = fs.readFileSync(path.join(dir, 'vault.sqlite')).toString('latin1');
    expect(raw).not.toContain('unique-account-secret-123!'); expect(raw).not.toContain('person@example.test');
    const reopened = new Vault(dir); reopened.kdfParams = FAST; await reopened.init(path.join(dir, 'vault.sqlite'));
    expect(() => reopened.list()).toThrow('locked'); expect(reopened.unlock('account vault master')).toBe(true);
    expect(reopened.get(item.id)?.fields[1].value).toBe('unique-account-secret-123!'); reopened.close();
  });
  it('versions, expiring soon and delete removes encrypted blobs', async () => {
    const { v, dir } = await mk(); v.setup('versions pw 123'); const it = v.save({ title: 'License v1', expires_at: Date.now() + 10 * 864e5 }); v.save({ ...it, title: 'License v2' });
    expect(v.versions(it.id)[0].title).toBe('License v1'); expect(v.expiringSoon(30).length).toBe(1); v.restoreVersion(it.id, v.versions(it.id)[0].id); expect(v.get(it.id)!.title).toBe('License v1');
    v.addFile(it.id, 'a.bin', 'application/octet-stream', Buffer.alloc(10)); v.delete(it.id); expect(fs.readdirSync(path.join(dir, 'blobs')).length).toBe(0);
  });
});
