// Secure Vault: isolated store. Every item (title, category, fields, notes, tags, dates) is encrypted as one AES-256-GCM blob.
// Key hierarchy: master password --scrypt--> KEK --wraps--> DEK (random 256-bit). Recovery key --scrypt--> RKEK --wraps--> same DEK.
import * as fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import * as path from 'node:path';
import { FolioDB } from './db';
import { deriveKey, newKdf, seal, open, generateRecoveryKey, normalizeRecoveryKey, randomId, wipe, sha256, KdfParams, DEFAULT_KDF } from './crypto';

export const VAULT_MIGRATIONS = [
  'CREATE TABLE vault_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL); CREATE TABLE vault_items (id TEXT PRIMARY KEY, blob BLOB NOT NULL, updated_at INTEGER NOT NULL); CREATE TABLE vault_files (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, file TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL);',
  'CREATE TABLE vault_versions (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, blob BLOB NOT NULL, created_at INTEGER NOT NULL);',
];

export const ACCOUNT_PASSWORDS = 'Account Passwords';
export const VAULT_CATEGORIES = [ACCOUNT_PASSWORDS, 'Important documents', 'Identity documents', 'Passports', 'Certificates', 'Academic records', 'Insurance documents', 'Software licenses', 'Private notes', 'Financial records', 'Personal photographs', 'Contracts', 'Receipts', 'Warranty documents', 'Emergency information', 'Recovery information', 'Credentials'];

export interface VaultItem {
  id: string; title: string; category: string; collection?: string; tags: string[]; favorite: boolean;
  fields: { label: string; value: string; secret?: boolean }[]; notes: string; expires_at?: number | null; remind_days?: number | null;
  files: { id: string; name: string; mime: string; size: number }[]; created_at: number; updated_at: number;
}

export class Vault {
  private db!: FolioDB;
  private dek: Buffer | null = null;
  private cache: Map<string, VaultItem> | null = null;
  readonly dir: string;
  kdfParams = DEFAULT_KDF;
  onLockChange?: (locked: boolean) => void;

  constructor(dir: string) { this.dir = dir; }

  async init(file: string | null) {
    this.db = await (FolioDB as any).open(file, { migrations: VAULT_MIGRATIONS });
    fs.mkdirSync(path.join(this.dir, 'blobs'), { recursive: true });
  }
  private meta(k: string): string | undefined { return this.db.get<{ v: string }>('SELECT v FROM vault_meta WHERE k=?', [k])?.v; }
  private setMeta(k: string, v: string) { this.db.run('INSERT INTO vault_meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, v]); }

  get isConfigured() { return !!this.meta('wrapped_dek'); }
  get isUnlocked() { return !!this.dek; }
  status() { return { configured: this.isConfigured, unlocked: this.isUnlocked, hasRecovery: !!this.meta('wrapped_dek_recovery') }; }

  /** Create the vault. Returns the one-time recovery key (shown to the user once, never stored). */
  setup(password: string, withRecovery = true): { recoveryKey: string | null } {
    if (this.isConfigured) throw new Error('The Vault is already set up.');
    if (password.length < 8) throw new Error('Use a master password with at least 8 characters.');
    const dek = randomBytes(32);
    const kdf = newKdf(this.kdfParams); const kek = deriveKey(password, kdf);
    this.setMeta('kdf', JSON.stringify(kdf)); this.setMeta('wrapped_dek', seal(kek, dek, 'dek-v1').toString('base64')); wipe(kek);
    let recoveryKey: string | null = null;
    if (withRecovery) {
      recoveryKey = generateRecoveryKey(); const rk = newKdf(this.kdfParams); const rkek = deriveKey(normalizeRecoveryKey(recoveryKey), rk);
      this.setMeta('kdf_recovery', JSON.stringify(rk)); this.setMeta('wrapped_dek_recovery', seal(rkek, dek, 'dek-rec-v1').toString('base64')); wipe(rkek);
    }
    this.setMeta('check', seal(dek, Buffer.from('orsen-vault-ok'), 'check').toString('base64'));
    this.db.save();
    this.dek = dek; this.cache = null; this.onLockChange?.(false);
    return { recoveryKey };
  }

  unlock(password: string): boolean {
    if (!this.isConfigured) throw new Error('The Vault has not been set up yet.');
    const kdf = JSON.parse(this.meta('kdf')!) as KdfParams; const kek = deriveKey(password, kdf);
    try { this.dek = open(kek, Buffer.from(this.meta('wrapped_dek')!, 'base64'), 'dek-v1'); } catch { return false; } finally { wipe(kek); }
    this.cache = null; this.onLockChange?.(false); return true;
  }

  /** Reset the master password using the recovery key. */
  recover(recoveryKey: string, newPassword: string): boolean {
    const r = this.meta('wrapped_dek_recovery'); if (!r) throw new Error('No recovery key was created for this Vault.');
    if (newPassword.length < 8) throw new Error('Use a master password with at least 8 characters.');
    const rkek = deriveKey(normalizeRecoveryKey(recoveryKey), JSON.parse(this.meta('kdf_recovery')!));
    let dek: Buffer; try { dek = open(rkek, Buffer.from(r, 'base64'), 'dek-rec-v1'); } catch { return false; } finally { wipe(rkek); }
    const kdf = newKdf(this.kdfParams); const kek = deriveKey(newPassword, kdf);
    this.setMeta('kdf', JSON.stringify(kdf)); this.setMeta('wrapped_dek', seal(kek, dek, 'dek-v1').toString('base64')); wipe(kek); this.db.save();
    this.dek = dek; this.cache = null; this.onLockChange?.(false); return true;
  }

  changePassword(current: string, next: string): boolean {
    if (next.length < 8) throw new Error('Use a master password with at least 8 characters.');
    const kdf0 = JSON.parse(this.meta('kdf')!) as KdfParams; const k0 = deriveKey(current, kdf0);
    let dek: Buffer; try { dek = open(k0, Buffer.from(this.meta('wrapped_dek')!, 'base64'), 'dek-v1'); } catch { return false; } finally { wipe(k0); }
    const kdf = newKdf(this.kdfParams); const kek = deriveKey(next, kdf);
    this.setMeta('kdf', JSON.stringify(kdf)); this.setMeta('wrapped_dek', seal(kek, dek, 'dek-v1').toString('base64')); wipe(kek); wipe(dek); this.db.save(); return true;
  }

  lock() { wipe(this.dek); this.dek = null; if (this.cache) this.cache.clear(); this.cache = null; this.onLockChange?.(true); }

  private need(): Buffer { if (!this.dek) throw new Error('The Vault is locked.'); return this.dek; }

  private load(): Map<string, VaultItem> {
    const dek = this.need(); if (this.cache) return this.cache;
    const m = new Map<string, VaultItem>();
    for (const r of this.db.all<{ id: string; blob: Uint8Array }>('SELECT id, blob FROM vault_items')) m.set(r.id, JSON.parse(open(dek, r.blob, 'item:' + r.id).toString('utf8')));
    this.cache = m; return m;
  }

  list(): VaultItem[] { return [...this.load().values()].sort((a, b) => b.updated_at - a.updated_at); }
  get(id: string): VaultItem | null { return this.load().get(id) ?? null; }

  save(input: Partial<VaultItem> & { title: string }): VaultItem {
    const dek = this.need(); const m = this.load(); const now = Date.now();
    const prev = input.id ? m.get(input.id) : undefined;
    const category = input.category ?? prev?.category ?? 'Important documents';
    const fields = (input.fields ?? prev?.fields ?? []).map((field) => category === ACCOUNT_PASSWORDS && /^(password|recovery codes?)$/i.test(field.label.trim()) ? { ...field, secret: true } : field);
    const item: VaultItem = { id: input.id ?? randomId(), title: input.title, category, collection: input.collection ?? prev?.collection, tags: input.tags ?? prev?.tags ?? [], favorite: input.favorite ?? prev?.favorite ?? false, fields, notes: input.notes ?? prev?.notes ?? '', expires_at: input.expires_at !== undefined ? input.expires_at : prev?.expires_at ?? null, remind_days: input.remind_days !== undefined ? input.remind_days : prev?.remind_days ?? 30, files: input.files ?? prev?.files ?? [], created_at: prev?.created_at ?? now, updated_at: now };
    this.db.transaction(() => {
      if (prev) this.db.run('INSERT INTO vault_versions(id,item_id,blob,created_at) SELECT ?, id, blob, ? FROM vault_items WHERE id=?', [randomId(), now, item.id]);
      this.db.run('INSERT INTO vault_items(id,blob,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET blob=excluded.blob, updated_at=excluded.updated_at', [item.id, seal(dek, Buffer.from(JSON.stringify(item)), 'item:' + item.id), now]);
    });
    m.set(item.id, item); return item;
  }

  versions(id: string): { id: string; created_at: number; title: string }[] {
    const dek = this.need();
    return this.db.all<{ id: string; blob: Uint8Array; created_at: number }>('SELECT id, blob, created_at FROM vault_versions WHERE item_id=? ORDER BY created_at DESC LIMIT 50', [id])
      .map((v) => ({ id: v.id, created_at: v.created_at, title: (JSON.parse(open(dek, v.blob, 'item:' + id).toString()) as VaultItem).title }));
  }
  restoreVersion(itemId: string, versionId: string) {
    const dek = this.need(); const v = this.db.get<{ blob: Uint8Array }>('SELECT blob FROM vault_versions WHERE id=? AND item_id=?', [versionId, itemId]);
    if (!v) throw new Error('Version not found'); const old = JSON.parse(open(dek, v.blob, 'item:' + itemId).toString()) as VaultItem;
    return this.save({ ...old, id: itemId });
  }

  delete(id: string) {
    this.need(); const it = this.get(id);
    this.db.transaction(() => { this.db.run('DELETE FROM vault_items WHERE id=?', [id]); this.db.run('DELETE FROM vault_versions WHERE item_id=?', [id]); });
    for (const f of it?.files ?? []) { try { fs.rmSync(path.join(this.dir, 'blobs', f.id + '.enc'), { force: true }); } catch { /* ignore */ } }
    this.cache?.delete(id);
  }

  /** Encrypt an attachment into the vault. The plaintext source is never copied unencrypted. */
  addFile(itemId: string, name: string, mime: string, data: Buffer): VaultItem {
    const dek = this.need(); const it = this.get(itemId); if (!it) throw new Error('Item not found');
    const id = randomId(); fs.writeFileSync(path.join(this.dir, 'blobs', id + '.enc'), seal(dek, data, 'file:' + id));
    this.db.run('INSERT INTO vault_files(id,item_id,file,size,created_at) VALUES(?,?,?,?,?)', [id, itemId, id + '.enc', data.length, Date.now()]);
    return this.save({ ...it, files: [...it.files, { id, name, mime, size: data.length }] });
  }
  readFile(fileId: string): Buffer { const dek = this.need(); return open(dek, fs.readFileSync(path.join(this.dir, 'blobs', fileId + '.enc')), 'file:' + fileId); }
  removeFile(itemId: string, fileId: string) {
    const it = this.get(itemId); if (!it) return; fs.rmSync(path.join(this.dir, 'blobs', fileId + '.enc'), { force: true });
    this.db.run('DELETE FROM vault_files WHERE id=?', [fileId]); this.save({ ...it, files: it.files.filter((f) => f.id !== fileId) });
  }

  /** Search only in decrypted memory, only while unlocked. Nothing is written to any index. */
  search(q: string): VaultItem[] {
    const t = q.trim().toLowerCase(); if (!t) return this.list();
    return this.list().filter((i) => [i.title, i.category, i.collection ?? '', i.notes, ...i.tags, ...i.fields.filter((f) => !f.secret).map((f) => f.label + ' ' + f.value)].join(' ').toLowerCase().includes(t));
  }

  expiringSoon(days = 60): VaultItem[] {
    const lim = Date.now() + days * 864e5; return this.list().filter((i) => i.expires_at && i.expires_at < lim).sort((a, b) => a.expires_at! - b.expires_at!);
  }

  flush() { this.db.save(); }
  exportBytes() { return this.db.exportBytes(); }
  fingerprint() { return sha256(this.meta('wrapped_dek') ?? '').slice(0, 12); }
  close() { this.lock(); this.db.close(); }
}
