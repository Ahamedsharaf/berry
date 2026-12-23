// Berry — Electron main process (OS integration, IPC boundary, scheduling).
import { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Tray, Menu, globalShortcut, powerMonitor, clipboard, Notification, safeStorage, protocol, net, session, nativeImage } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FolioDB, atomicWrite } from '../src/core/db';
import { Workspace, mimeOf } from '../src/core/services';
import { Vault, VAULT_CATEGORIES } from '../src/core/vault';
import { SettingsStore } from '../src/core/settings';
import { createBackup, listBackups, verifyBackup, previewBackup, restoreBackup, quarantineRestoredLinks } from '../src/core/backup';
import { htmlToMarkdown, markdownToHtml, htmlDocument } from '../src/core/markdown';
import { complete, PROVIDERS, ProviderId } from '../src/core/ai';
import { passwordStrength, randomId } from '../src/core/crypto';

const APP_VERSION = '1.0.2';
protocol.registerSchemesAsPrivileged([{ scheme: 'folio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: false } }]);

// ---------- paths & portable mode ----------
const exeDir = path.dirname(app.getPath('exe'));
const portableDir = path.join(exeDir, 'OrsenFolioData');
// The old packaged user-data path is deliberately retained for a seamless upgrade.
// Existing notes, Vault data, settings and saved workspace paths are not migrated or copied.
const stableUserData = app.isPackaged ? path.join(app.getPath('appData'), 'Orsen Folio') : app.getPath('userData');
const USER_DATA = process.env.ORSEN_USER_DATA || (fs.existsSync(portableDir) && app.isPackaged ? portableDir : stableUserData);
app.setPath('userData', USER_DATA);
fs.mkdirSync(USER_DATA, { recursive: true });
const settings = new SettingsStore(path.join(USER_DATA, 'settings.json'));
if (!settings.get().advanced.hardwareAcceleration) app.disableHardwareAcceleration();
app.setAppUserModelId('com.orsenlabs.folio');

interface WsEntry { id: string; name: string; dir: string; lastOpened: number }
const REG = path.join(USER_DATA, 'workspaces.json');
const readReg = (): { current: string | null; list: WsEntry[] } => { try { return JSON.parse(fs.readFileSync(REG, 'utf8')); } catch { return { current: null, list: [] }; } };
const writeReg = (r: { current: string | null; list: WsEntry[] }) => atomicWrite(REG, JSON.stringify(r, null, 2));

let win: BrowserWindow | null = null; let tray: Tray | null = null;
let ws: Workspace | null = null; let vault: Vault | null = null; let current: WsEntry | null = null;
let vaultTimer: ReturnType<typeof setTimeout> | null = null; let clipTimer: ReturnType<typeof setTimeout> | null = null;
let quitting = false; let lastSaveError = '';

const send = (ch: string, payload?: any) => { if (win && !win.isDestroyed()) win.webContents.send('event', ch, payload); };
const assetPath = (...p: string[]) => app.isPackaged ? path.join(process.resourcesPath, 'app.asar', 'assets', ...p) : path.join(app.getAppPath(), 'assets', ...p);

// ---------- workspace lifecycle ----------
async function openWorkspace(entry: WsEntry) {
  closeWorkspace();
  fs.mkdirSync(entry.dir, { recursive: true });
  const db = await FolioDB.open(path.join(entry.dir, 'folio.sqlite'), {
    backupBeforeMigrate: (bytes, from) => atomicWrite(path.join(entry.dir, 'migration-backups', 'pre-migration-v' + from + '-' + Date.now() + '.sqlite'), bytes),
  });
  db.onSaveError = (e) => { lastSaveError = e.message; send('save-error', 'Changes could not be saved to disk: ' + e.message); };
  db.onSaved = () => { if (lastSaveError) { lastSaveError = ''; send('save-ok'); } send('saved', Date.now()); };
  ws = new Workspace(db, entry.dir); ws.autoIcons = settings.get().editor.autoIcons; ws.seedTemplates();
  const integrity = db.integrityCheck(); if (!integrity.ok) send('integrity-warning', integrity.details.slice(0, 5));
  if (Number(db.value('SELECT count(*) FROM search_idx')) === 0 && ws.countPages() > 0) ws.rebuildIndex();
  const purgeBefore = Date.now() - settings.get().storage.trashRetentionDays * 864e5;
  for (const t of ws.trash()) if (t.deleted_at < purgeBefore) { try { ws.purge(t.kind, t.id); } catch { /* keep */ } }
  vault = new Vault(path.join(entry.dir, 'vault')); await vault.init(path.join(entry.dir, 'vault', 'vault.sqlite'));
  vault.onLockChange = (locked) => send('vault', { locked });
  current = entry; const reg = readReg(); entry.lastOpened = Date.now(); reg.current = entry.id; reg.list = [entry, ...reg.list.filter((x) => x.id !== entry.id)]; writeReg(reg);
}
function closeWorkspace() { try { vault?.close(); } catch { /* ignore */ } try { ws?.db.close(); } catch { /* ignore */ } ws = null; vault = null; }
function W(): Workspace { if (!ws) throw new Error('No workspace is open.'); return ws; }
function V(): Vault { if (!vault) throw new Error('No workspace is open.'); touchVault(); return vault; }
function touchVault() {
  if (vaultTimer) clearTimeout(vaultTimer);
  const min = settings.get().vault.autoLockMinutes;
  if (vault?.isUnlocked && min > 0) vaultTimer = setTimeout(() => vault?.lock(), min * 60000);
}

// ---------- backup ----------
function backupFolder() { return settings.get().backup.folder || path.join(app.getPath('documents'), 'Orsen Folio Backups'); }
let backupPassphrase: string | null = null; // held in memory only for this session when encryption is enabled
async function runBackup(reason: string) {
  const s = settings.get().backup; const w = W();
  if (s.encrypt && !backupPassphrase) { const msg = 'Backup skipped: enter your backup password in Settings → Backup and recovery.'; settings.set({ backup: { lastError: msg } }); send('backup', { ok: false, error: msg }); return { ok: false, error: msg }; }
  try {
    w.db.save(); vault?.flush();
    const r = createBackup({ dbBytes: w.db.exportBytes(), vaultBytes: vault?.isConfigured ? vault.exportBytes() : null, workspaceDir: w.dir, workspaceName: current?.name ?? 'Workspace', schemaVersion: w.db.userVersion, appVersion: APP_VERSION }, backupFolder(), { passphrase: s.encrypt ? backupPassphrase! : undefined, retention: s.retention });
    const v = await verifyBackup(r.file, s.encrypt ? backupPassphrase! : undefined);
    if (!v.ok) throw new Error('Verification failed: ' + v.problems.join('; '));
    settings.set({ backup: { lastBackupAt: Date.now(), lastBackupFile: r.file, lastError: '' } });
    send('backup', { ok: true, file: r.file, size: r.size, reason });
    if (settings.get().notifications.backup && reason === 'scheduled' && Notification.isSupported() && settings.get().notifications.enabled) new Notification({ title: 'Backup complete', body: 'Your workspace was backed up and verified.', silent: !settings.get().notifications.sound }).show();
    return { ok: true, file: r.file, size: r.size, sha256: r.sha256 };
  } catch (e) { const msg = (e as Error).message; settings.set({ backup: { lastError: msg } }); send('backup', { ok: false, error: msg }); return { ok: false, error: msg }; }
}
function backupDue() {
  const s = settings.get().backup; const iv = { off: 0, hourly: 36e5, daily: 864e5, weekly: 6048e5 }[s.schedule];
  return iv > 0 && Date.now() - s.lastBackupAt >= iv;
}

// ---------- reminders ----------
const notified = new Set<string>();
function checkReminders() {
  if (!ws) return; const n = settings.get().notifications; const due = ws.dueReminders();
  const items = [...due.reminders.map((r: any) => ({ key: 'r' + r.id + (r.snoozed_until ?? ''), id: r.id, title: r.title, kind: 'reminder', ref_kind: r.ref_kind, ref_id: r.ref_id })), ...due.events.map((e: any) => ({ key: 'e' + e.id + e.starts_at, id: e.id, title: e.title, kind: 'event', at: e.starts_at }))].filter((x) => !notified.has(x.key));
  if (!items.length) return;
  for (const x of items) notified.add(x.key);
  send('reminders', items);
  if (n.enabled && n.reminders && Notification.isSupported()) {
    const body = items.length === 1 ? items[0].title : items.length + ' reminders: ' + items.slice(0, 3).map((i) => i.title).join(', ') + (items.length > 3 ? '…' : '');
    const notif = new Notification({ title: items.length === 1 ? (items[0].kind === 'event' ? 'Upcoming event' : 'Reminder') : 'Reminders', body, silent: !n.sound });
    notif.on('click', () => { showWindow(); send('navigate', { view: 'calendar' }); }); notif.show();
  }
}

// ---------- AI keys (OS-protected via safeStorage / DPAPI on Windows) ----------
const KEYS = path.join(USER_DATA, 'ai-keys.json');
function readKeys(): Record<string, string> { try { return JSON.parse(fs.readFileSync(KEYS, 'utf8')); } catch { return {}; } }
function setKey(provider: string, key: string | null) {
  const k = readKeys(); if (!key) delete k[provider]; else { if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure key storage is not available on this system, so the key was not saved.'); k[provider] = safeStorage.encryptString(key).toString('base64'); }
  atomicWrite(KEYS, JSON.stringify(k));
}
function getKey(provider: string): string | undefined { const k = readKeys()[provider]; if (!k) return undefined; try { return safeStorage.decryptString(Buffer.from(k, 'base64')); } catch { return undefined; } }

// ---------- export helpers ----------
async function htmlToPdf(html: string): Promise<Buffer> {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try { await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)); return await w.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } }); } finally { w.destroy(); }
}
async function saveDialog(defaultName: string, filters: Electron.FileFilter[]) { const r = await dialog.showSaveDialog(win!, { defaultPath: path.join(app.getPath('documents'), defaultName.replace(/[\\/:*?"<>|]+/g, '-')), filters }); return r.canceled ? null : r.filePath!; }
const safeName = (s: string) => (s || 'Untitled').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120);

// ---------- RPC surface (explicit allowlists) ----------
const WS_METHODS = ['search', 'listPages', 'pageTree', 'getPage', 'createPage', 'updatePage', 'resetIcon', 'backlinks', 'related', 'movePage', 'duplicatePage', 'trashPage', 'versions', 'getVersion', 'restoreVersion', 'snapshotPage', 'addComment', 'comments', 'deleteComment', 'activity', 'trash', 'restore', 'purge', 'emptyTrash',
  'listMeetings', 'getMeeting', 'createMeeting', 'updateMeeting', 'trashMeeting', 'meetingTasks', 'recordings', 'deleteRecording', 'updateRecordingMarks',
  'listProjects', 'createProject', 'updateProject', 'trashProject', 'quickAddTask', 'createTask', 'getTask', 'updateTask', 'trashTask', 'listTasks', 'isBlocked',
  'createEvent', 'getEvent', 'updateEvent', 'trashEvent', 'calendarRange', 'addReminder', 'snoozeReminder', 'dismissReminder', 'listReminders',
  'listDatabases', 'createDatabase', 'getDatabase', 'updateDatabase', 'trashDatabase', 'addRow', 'updateRow', 'deleteRow', 'rows', 'queryView',
  'listFiles', 'getFile', 'updateFile', 'trashFile', 'duplicateFiles', 'brokenLinks', 'storageBreakdown',
  'listTemplates', 'getTemplate', 'saveTemplate', 'duplicateTemplate', 'deleteTemplate', 'listCanvases', 'createCanvas', 'getCanvas', 'saveCanvas', 'trashCanvas', 'kvGet', 'kvSet', 'home', 'rebuildIndex'] as const;
const VAULT_METHODS = ['list', 'get', 'save', 'delete', 'versions', 'restoreVersion', 'search', 'expiringSoon', 'removeFile'] as const;

const handlers: Record<string, (...a: any[]) => any> = {
  'app.info': () => ({ version: APP_VERSION, platform: process.platform, userData: USER_DATA, workspace: current, workspaces: readReg().list, electron: process.versions.electron, packaged: app.isPackaged, backupFolder: backupFolder(), safeStorage: safeStorage.isEncryptionAvailable() }),
  'settings.get': () => settings.get(),
  'settings.set': (patch: any) => { const s = settings.set(patch); applySettings(); return s; },
  'settings.reset': () => { const s = settings.reset(); applySettings(); return s; },
  'workspace.create': async (name: string) => { const id = randomId(); const e = { id, name: name || 'Workspace', dir: path.join(USER_DATA, 'workspaces', id), lastOpened: Date.now() }; await openWorkspace(e); settings.set({ workspace: { name: e.name } }); return e; },
  'workspace.switch': async (id: string) => { const e = readReg().list.find((x) => x.id === id); if (!e) throw new Error('Workspace not found'); await openWorkspace(e); return e; },
  'workspace.rename': (id: string, name: string) => { const r = readReg(); const e = r.list.find((x) => x.id === id); if (e) { e.name = name; writeReg(r); if (current?.id === id) current.name = name; } return r.list; },
  'workspace.integrity': () => W().db.integrityCheck(),
  'workspace.flush': () => { W().db.save(); vault?.flush(); return true; },
  'vault.status': () => ({ ...(vault?.status() ?? { configured: false, unlocked: false, hasRecovery: false }), categories: VAULT_CATEGORIES }),
  'vault.setup': (pw: string, withRecovery: boolean) => { const r = V().setup(pw, withRecovery); touchVault(); return r; },
  'vault.unlock': (pw: string) => { const ok = V().unlock(pw); touchVault(); return ok; },
  'vault.lock': () => { vault?.lock(); return true; },
  'vault.recover': (key: string, pw: string) => V().recover(key, pw),
  'vault.changePassword': (a: string, b: string) => V().changePassword(a, b),
  'vault.strength': (pw: string) => passwordStrength(pw),
  'vault.copy': (text: string) => { clipboard.writeText(text); const sec = settings.get().vault.clipboardClearSeconds; if (clipTimer) clearTimeout(clipTimer); if (sec > 0) clipTimer = setTimeout(() => { if (clipboard.readText() === text) clipboard.clear(); }, sec * 1000); return sec; },
  'vault.addFiles': async (itemId: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] }); if (r.canceled) return null; let it: any = null; for (const f of r.filePaths) it = V().addFile(itemId, path.basename(f), mimeLookup(f), fs.readFileSync(f)); return it; },
  'vault.previewFile': (fileId: string, mime: string) => { const b = V().readFile(fileId); return 'data:' + mime + ';base64,' + b.toString('base64'); },
  'vault.exportFile': async (fileId: string, name: string) => { const p = await saveDialog(name, []); if (!p) return null; fs.writeFileSync(p, V().readFile(fileId)); return p; },
  'backup.run': () => runBackup('manual'),
  'backup.list': () => listBackups(backupFolder()),
  'backup.chooseFolder': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null; settings.set({ backup: { folder: r.filePaths[0] } }); return r.filePaths[0]; },
  'backup.setPassphrase': (p: string | null) => { backupPassphrase = p || null; return !!backupPassphrase; },
  'backup.verify': (file: string, pass?: string) => verifyBackup(file, pass || backupPassphrase || undefined),
  'backup.preview': (file: string, pass?: string) => previewBackup(file, pass || backupPassphrase || undefined),
  'backup.pickFile': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Berry backup', extensions: ['ofbackup'] }] }); return r.canceled ? null : r.filePaths[0]; },
  'backup.restore': async (file: string, name: string, pass?: string) => { const id = randomId(); const dir = path.join(USER_DATA, 'workspaces', id); restoreBackup(file, dir, pass || undefined); await quarantineRestoredLinks(dir); const e = { id, name: name || 'Restored workspace', dir, lastOpened: Date.now() }; const reg = readReg(); reg.list.push(e); writeReg(reg); return e; },
  'backup.reveal': (file: string) => shell.showItemInFolder(file),
  'files.pick': async (mode: 'import' | 'link') => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] }); if (r.canceled) return []; return r.filePaths.map((f) => W().addFile(f, mode)); },
  'files.addPaths': (paths: string[], mode: 'import' | 'link') => paths.map((f) => W().addFile(f, mode)),
  'files.addData': (name: string, b64: string, pageId?: string) => W().addFileData(name, Buffer.from(b64, 'base64'), { page_id: pageId }),
  'files.reveal': (id: string) => { const f = W().getFile(id); const p = W().filePath(f); if (p) shell.showItemInFolder(p); },
  'files.open': (id: string) => { const f = W().getFile(id); const p = W().filePath(f); if (p) return shell.openPath(p); },
  'files.exportOriginal': async (id: string) => { const f = W().getFile(id); const src = W().filePath(f); if (!f || !src) return null; const p = await saveDialog(f.name, []); if (!p) return null; fs.copyFileSync(src, p); return p; },
  'files.relink': async (id: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'] }); if (r.canceled) return null; W().db.run('UPDATE files SET path=? WHERE id=?', [r.filePaths[0], id]); return W().getFile(id); },
  'meetings.saveRecording': (meetingId: string, b64: string, mime: string, durationMs: number, marks: any[]) => W().addRecording(meetingId, Buffer.from(b64, 'base64'), mime, durationMs, marks),
  'meetings.saveRecoveryChunk': (meetingId: string, b64: string, reset: boolean) => { const p = path.join(W().dir, 'audio', 'recovery-' + meetingId + '.part'); if (reset) fs.writeFileSync(p, Buffer.alloc(0)); fs.appendFileSync(p, Buffer.from(b64, 'base64')); return true; },
  'meetings.clearRecovery': (meetingId: string) => { fs.rmSync(path.join(W().dir, 'audio', 'recovery-' + meetingId + '.part'), { force: true }); return true; },
  'meetings.recoverable': () => { const d = path.join(W().dir, 'audio'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.startsWith('recovery-')).map((f) => ({ meetingId: f.slice(9, -5), size: fs.statSync(path.join(d, f)).size })) : []; },
  'meetings.restoreRecovery': (meetingId: string) => { const p = path.join(W().dir, 'audio', 'recovery-' + meetingId + '.part'); const r = W().addRecording(meetingId, fs.readFileSync(p), 'audio/webm', 0, [{ t: 0, text: 'Recovered after an interrupted recording' }]); fs.rmSync(p, { force: true }); return r; },
  'meetings.exportAudio': async (recId: string) => { const r = W().db.get('SELECT * FROM recordings WHERE id=?', [recId]); if (!r) return null; const p = await saveDialog('Recording' + path.extname(r.file), []); if (!p) return null; fs.copyFileSync(path.join(W().dir, r.file), p); return p; },
  'export.page': async (id: string, format: 'md' | 'html' | 'pdf') => {
    const p = W().getPage(id)!; const title = p.title || 'Untitled';
    const out = await saveDialog(safeName(title) + '.' + format, [{ name: format.toUpperCase(), extensions: [format] }]); if (!out) return null;
    if (format === 'md') fs.writeFileSync(out, htmlToMarkdown(p.content, title)); else if (format === 'html') fs.writeFileSync(out, htmlDocument(title, p.content)); else fs.writeFileSync(out, await htmlToPdf(htmlDocument(title, p.content)));
    return out;
  },
  'export.pageHtmlToPdfBuffer': async (html: string) => (await htmlToPdf(html)).toString('base64'),
  'import.markdown': async (parentId?: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }] }); if (r.canceled) return []; return r.filePaths.map((f) => { const { title, html } = markdownToHtml(fs.readFileSync(f, 'utf8')); return W().createPage({ title: title ?? path.basename(f).replace(/\.(md|markdown|txt)$/i, ''), content: html, parent_id: parentId ?? null }); }); },
  'import.ics': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Calendar', extensions: ['ics'] }] }); if (r.canceled) return null; return W().importICS(fs.readFileSync(r.filePaths[0], 'utf8')); },
  'export.ics': async () => { const p = await saveDialog('Berry Calendar.ics', [{ name: 'iCalendar', extensions: ['ics'] }]); if (!p) return null; fs.writeFileSync(p, W().exportICS()); return p; },
  'import.csv': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] }); if (r.canceled) return null; return W().importCSV(path.basename(r.filePaths[0], '.csv'), fs.readFileSync(r.filePaths[0], 'utf8')); },
  'export.csv': async (dbId: string) => { const d = W().getDatabase(dbId)!; const p = await saveDialog(safeName(d.name) + '.csv', [{ name: 'CSV', extensions: ['csv'] }]); if (!p) return null; fs.writeFileSync(p, '\uFEFF' + W().exportCSV(dbId)); return p; },
  'export.dataUrl': async (name: string, dataUrl: string, ext: string) => { const p = await saveDialog(name, [{ name: ext.toUpperCase(), extensions: [ext] }]); if (!p) return null; const b64 = dataUrl.split(',')[1]; if (ext === 'pdf') { const html = '<html><body style="margin:0"><img src="' + dataUrl + '" style="width:100%"></body></html>'; fs.writeFileSync(p, await htmlToPdf(html)); } else fs.writeFileSync(p, Buffer.from(b64, 'base64')); return p; },
  'ai.providers': () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, ...p, hasKey: !!readKeys()[id] })),
  'ai.setKey': (provider: string, key: string | null) => { setKey(provider, key); return true; },
  'ai.complete': async (req: { provider: ProviderId; model?: string; endpoint?: string; system?: string; prompt: string }) => { const s = settings.get().ai; return complete(s.enabled, { ...req, apiKey: getKey(req.provider) }); },
  'shell.openExternal': (url: string) => { if (/^https?:\/\//i.test(url)) return shell.openExternal(url); throw new Error('Only web links can be opened.'); },
  'window.newWindow': (route: string) => createWindow(route),
  'window.toggleFullscreen': () => { win?.setFullScreen(!win.isFullScreen()); return win?.isFullScreen(); },
  'clipboard.readText': () => clipboard.readText(),
  'clipboard.readImage': () => { const img = clipboard.readImage(); return img.isEmpty() ? null : img.toDataURL(); },
  'clipboard.writeText': (t: string) => { clipboard.writeText(t); return true; },
  'theme.shouldUseDark': () => nativeTheme.shouldUseDarkColors,
};
for (const m of WS_METHODS) handlers['ws.' + m] = (...a: any[]) => (W() as any)[m](...a);
for (const m of VAULT_METHODS) handlers['vault.' + m] = (...a: any[]) => (V() as any)[m](...a);

function mimeLookup(f: string) { return ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.webp': 'image/webp', '.gif': 'image/gif', '.txt': 'text/plain' } as Record<string, string>)[path.extname(f).toLowerCase()] ?? 'application/octet-stream'; }
function folioResponseHeaders(res: Response, file: string, req: Request) {
  const h = new Headers(res.headers); const mime = mimeOf(file);
  const passive = mime === 'application/pdf' || mime.startsWith('image/') || mime.startsWith('audio/') || mime.startsWith('video/');
  h.set('Content-Type', mime); h.set('X-Content-Type-Options', 'nosniff'); h.set('Content-Disposition', passive ? 'inline' : 'attachment');
  h.set('Content-Security-Policy', "sandbox; default-src 'none'; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
  h.delete('Access-Control-Allow-Origin'); h.delete('Access-Control-Allow-Credentials');
  const origin = req.headers.get('Origin'); const devOrigin = process.env.VITE_DEV_SERVER_URL ? new URL(process.env.VITE_DEV_SERVER_URL).origin : null;
  const trustedRenderer = devOrigin ? origin === devOrigin : origin === 'null' || origin === 'file://';
  if (mime.startsWith('image/') && req.headers.get('Sec-Fetch-Dest') === 'image' && origin && trustedRenderer) { h.set('Access-Control-Allow-Origin', origin); h.set('Vary', 'Origin'); }
  return h;
}

ipcMain.on('test-hooks', (e) => { e.returnValue = process.env.ORSEN_TEST_HOOKS === '1'; });
ipcMain.handle('rpc', async (_e, method: string, args: any[]) => {
  const h = handlers[method]; if (!h) return { error: 'Unknown action: ' + method };
  try { return { ok: await h(...(args ?? [])) }; } catch (e) { return { error: (e as Error).message || 'Something went wrong.' }; }
});

function applySettings() {
  const s = settings.get(); nativeTheme.themeSource = s.appearance.theme;
  if (ws) ws.autoIcons = s.editor.autoIcons;
  try { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.general.openAtLogin }); } catch { /* unsupported */ }
  registerShortcuts(); touchVault();
}
function registerShortcuts() {
  globalShortcut.unregisterAll(); const s = settings.get().shortcuts;
  if (s.globalQuickCapture && s.quickCapture) { try { globalShortcut.register(s.quickCapture, () => { showWindow(); send('quick-capture'); }); } catch { /* invalid accelerator */ } }
}
function showWindow() { if (!win || win.isDestroyed()) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }

function createWindow(route?: string) {
  const s = settings.get();
  const w = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, show: false, title: 'Berry',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#191A1C' : '#FFFFFF', icon: assetPath('brand', 'png', 'icon-256.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: s.editor.spellcheck, devTools: !app.isPackaged || s.advanced.devTools },
  });
  w.setMenuBarVisibility(false);
  const q = route ? '#' + route : '';
  if (process.env.VITE_DEV_SERVER_URL) w.loadURL(process.env.VITE_DEV_SERVER_URL + q); else w.loadFile(path.join(__dirname, '..', 'dist-renderer', 'index.html'), { hash: route });
  w.once('ready-to-show', () => { if (!process.env.ORSEN_HEADLESS) w.show(); });
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? '##')) e.preventDefault(); });
  w.on('close', (e) => { if (!quitting && w === win && settings.get().general.minimizeToTray && tray) { e.preventDefault(); w.hide(); } });
  w.on('minimize', () => { if (settings.get().vault.lockOnMinimize) vault?.lock(); });
  if (!win || win.isDestroyed()) win = w;
  return true;
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(assetPath('brand', 'png', 'tray-32.png')); tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img); tray.setToolTip('Berry');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Berry', click: showWindow }, { label: 'Quick capture', click: () => { showWindow(); send('quick-capture'); } }, { label: 'Lock Vault', click: () => vault?.lock() }, { type: 'separator' }, { label: 'Back up now', click: () => runBackup('manual') }, { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
    tray.on('click', showWindow);
  } catch { tray = null; }
}

if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  app.on('second-instance', (_e, argv) => { showWindow(); const link = argv.find((a) => a.startsWith('orsenfolio://')); if (link) send('deep-link', link); });
  app.setAsDefaultProtocolClient('orsenfolio');
  app.whenReady().then(async () => {
    protocol.handle('folio', async (req) => {
      const u = new URL(req.url); const id = decodeURIComponent(u.pathname.replace(/^\//, ''));
      if (!ws) return new Response('Not found', { status: 404 });
      let p: string | null = null;
      if (u.hostname === 'file') { const f = ws.getFile(id); if (f) p = ws.filePath(f); }
      else if (u.hostname === 'audio') { const r = ws.db.get('SELECT file FROM recordings WHERE id=?', [id]); if (r) p = ws.workspacePath(r.file); }
      if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) return new Response('Not found', { status: 404 });
      const res = await net.fetch(pathToFileURL(p).toString(), { headers: req.headers }); return new Response(res.body, { status: res.status, headers: folioResponseHeaders(res, p, req) });
    });
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media' || perm === 'clipboard-sanitized-write' || perm === 'notifications'));
    session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => { cb({ audio: process.platform === 'win32' ? 'loopback' : undefined } as any); }, { useSystemPicker: false });
    const reg = readReg(); let entry = reg.list.find((x) => x.id === reg.current) ?? reg.list[0];
    if (!entry) { const id = randomId(); entry = { id, name: settings.get().workspace.name || 'Personal', dir: path.join(USER_DATA, 'workspaces', id), lastOpened: Date.now() }; }
    try { await openWorkspace(entry); } catch (e) { dialog.showErrorBox('Berry could not open your workspace', (e as Error).message + '\n\nYour data has not been deleted. Data folder: ' + entry.dir); }
    applySettings(); createWindow(); createTray();
    powerMonitor.on('lock-screen', () => { if (settings.get().vault.lockOnSessionLock) vault?.lock(); });
    powerMonitor.on('suspend', () => { vault?.lock(); ws?.db.save(); });
    setInterval(checkReminders, 30000); setTimeout(checkReminders, 5000);
    setInterval(() => { if (ws && backupDue()) runBackup('scheduled'); }, 5 * 60000);
  });
  app.on('before-quit', async (e) => {
    quitting = true;
    if (ws && settings.get().backup.onExit && !(app as any).__backedUp && !process.env.ORSEN_NO_EXIT_BACKUP) { e.preventDefault(); (app as any).__backedUp = true; try { await runBackup('exit'); } finally { app.quit(); } return; }
    closeWorkspace();
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
