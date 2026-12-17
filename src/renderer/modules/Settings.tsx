import React, { useEffect, useState } from 'react';
import { useStore, go, toast, toastError, saveSettings, setTitle, setState } from '../store';
import { rpc, ws } from '../api';
import { Icon, Toggle, Seg, Modal, confirmDialog, promptDialog, Kbd } from '../ui';
import { ago, fmtBytes, fmtDate } from '../format';
import { LogoMark } from '../shell/Logo';

const SECTIONS: [string, string, string][] = [['general', 'General', 'SlidersHorizontal'], ['appearance', 'Appearance', 'Palette'], ['workspace', 'Workspace', 'LayoutDashboard'], ['editor', 'Editor', 'PenLine'], ['navigation', 'Navigation', 'Compass'], ['shortcuts', 'Keyboard shortcuts', 'Keyboard'], ['meetings', 'Meetings', 'Mic'], ['audio', 'Audio', 'AudioLines'], ['notifications', 'Notifications', 'Bell'], ['vault', 'Vault security', 'LockKeyhole'], ['storage', 'Storage', 'HardDrive'], ['backup', 'Backup and recovery', 'DatabaseBackup'], ['ai', 'AI integrations', 'Sparkles'], ['importExport', 'Import and export', 'ArrowLeftRight'], ['accessibility', 'Accessibility', 'Accessibility'], ['advanced', 'Advanced', 'Wrench'], ['about', 'About', 'Info']];

function Row({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="col grow" style={{ minWidth: 0 }}><span className="set-l">{label}</span>{hint && <span className="set-h">{hint}</span>}</div><div className="set-c">{children}</div></div>;
}
export function SettingsView({ section }: { section?: string }) {
  const s = useStore((x) => x.settings); const sec = SECTIONS.find((x) => x[0] === section) ? section! : 'general'; setTitle('settings:', { title: 'Settings', icon: 'Settings' });
  const set = (sect: string, patch: any) => saveSettings({ [sect]: patch }).catch(toastError);
  if (!s) return null;
  return <div className="split settings">
    <nav className="set-nav" aria-label="Settings sections"><div className="sb-label" style={{ padding: '18px 12px 8px' }}>Settings</div>{SECTIONS.map(([k, l, i]) => <button key={k} className={'nav-item' + (sec === k ? ' active' : '')} onClick={() => go({ view: 'settings', sub: k }, { replace: true })}><span className="ico"><Icon name={i} size={15} /></span><span className="ellipsis">{l}</span></button>)}</nav>
    <div className="set-body"><div className="set-inner">
      <h1 className="page-title" style={{ fontSize: 22, marginBottom: 18 }}>{SECTIONS.find((x) => x[0] === sec)![1]}</h1>
      {sec === 'general' && <>
        <Row label="Language" hint="Interface language. Tamil and Sinhala content are fully supported in documents."><select className="select" value={s.general.language} onChange={(e) => set('general', { language: e.target.value })}><option value="en">English</option></select></Row>
        <Row label="On startup, open"><Seg value={s.general.startPage} onChange={(v) => set('general', { startPage: v })} options={[{ value: 'home', label: 'Home' }, { value: 'last', label: 'Last session' }]} /></Row>
        <Row label="Open at login" hint="Applies to the installed Windows app."><Toggle on={s.general.openAtLogin} onChange={(v) => set('general', { openAtLogin: v })} label="Open at login" /></Row>
        <Row label="Keep running in the tray when closed"><Toggle on={s.general.minimizeToTray} onChange={(v) => set('general', { minimizeToTray: v })} label="Minimize to tray" /></Row>
        <Row label="Ask before moving items to Trash"><Toggle on={s.general.confirmDelete} onChange={(v) => set('general', { confirmDelete: v })} label="Confirm delete" /></Row>
        <Row label="Week starts on"><Seg value={String(s.general.weekStartsOn)} onChange={(v) => set('general', { weekStartsOn: Number(v) })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} /></Row>
        <Row label="Time format"><Seg value={s.general.timeFormat} onChange={(v) => set('general', { timeFormat: v })} options={[{ value: '24h', label: '24-hour' }, { value: '12h', label: '12-hour' }]} /></Row>
      </>}
      {sec === 'appearance' && <>
        <Row label="Theme"><Seg value={s.appearance.theme} onChange={(v) => set('appearance', { theme: v })} options={[{ value: 'light', label: 'Light', icon: 'Sun' }, { value: 'dark', label: 'Dark', icon: 'Moon' }, { value: 'system', label: 'System', icon: 'Monitor' }]} /></Row>
        <Row label="Accent color"><div className="row" style={{ gap: 8 }}>{[['blue', '#2F6FEB'], ['green', '#2F8F5B'], ['violet', '#7357D6'], ['graphite', '#55595F'], ['amber', '#B7791F']].map(([k, c]) => <button key={k} className={'swatch lg' + (s.appearance.accent === k ? ' on' : '')} style={{ background: c }} aria-label={k} title={k} onClick={() => set('appearance', { accent: k })} />)}</div></Row>
        <Row label="Density"><Seg value={s.appearance.density} onChange={(v) => set('appearance', { density: v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} /></Row>
        <Row label="Interface scale" hint={s.appearance.uiScale + '%'}><input type="range" min={80} max={150} step={10} value={s.appearance.uiScale} onChange={(e) => set('appearance', { uiScale: Number(e.target.value) })} aria-label="Interface scale" /></Row>
        <Row label="Show right panel by default"><Toggle on={s.appearance.rightPanel} onChange={(v) => set('appearance', { rightPanel: v })} label="Right panel" /></Row>
      </>}
      {sec === 'workspace' && <WorkspaceSection s={s} set={set} />}
      {sec === 'editor' && <>
        <Row label="Font size" hint={s.editor.fontSize + ' px'}><input type="range" min={13} max={22} value={s.editor.fontSize} onChange={(e) => set('editor', { fontSize: Number(e.target.value) })} aria-label="Editor font size" /></Row>
        <Row label="Page width"><Seg value={s.editor.docWidth} onChange={(v) => set('editor', { docWidth: v })} options={[{ value: 'narrow', label: 'Narrow' }, { value: 'normal', label: 'Normal' }, { value: 'wide', label: 'Wide' }, { value: 'full', label: 'Full' }]} /></Row>
        <Row label="Spellcheck"><Toggle on={s.editor.spellcheck} onChange={(v) => set('editor', { spellcheck: v })} label="Spellcheck" /></Row>
        <Row label="Automatic page icons" hint="Suggest an icon from the page title and content. Your manual choice always wins."><Toggle on={s.editor.autoIcons} onChange={(v) => set('editor', { autoIcons: v })} label="Automatic icons" /></Row>
        <Row label="Smart typography" hint="Curly quotes, em dashes and arrows as you type."><Toggle on={s.editor.smartTypography} onChange={(v) => set('editor', { smartTypography: v })} label="Smart typography" /></Row>
        <Row label="Show word count"><Toggle on={s.editor.showWordCount} onChange={(v) => set('editor', { showWordCount: v })} label="Word count" /></Row>
        <Row label="Save a version every" hint="While you edit, a restorable snapshot is saved at most this often."><select className="select" value={s.editor.versionIntervalMin} onChange={(e) => set('editor', { versionIntervalMin: Number(e.target.value) })}>{[1, 5, 10, 30].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Row>
      </>}
      {sec === 'navigation' && <>
        <Row label="Restore tabs on launch"><Toggle on={s.navigation.restoreTabs} onChange={(v) => set('navigation', { restoreTabs: v })} label="Restore tabs" /></Row>
        <Row label="Open items in a new tab"><Toggle on={s.navigation.openInNewTab} onChange={(v) => set('navigation', { openInNewTab: v })} label="Open in new tab" /></Row>
        <Row label="Show breadcrumbs"><Toggle on={s.navigation.showBreadcrumbs} onChange={(v) => set('navigation', { showBreadcrumbs: v })} label="Breadcrumbs" /></Row>
      </>}
      {sec === 'shortcuts' && <>
        <Row label="Global quick capture" hint="Ctrl + Shift + Space opens Quick Capture even when Orsen Folio is in the background."><Toggle on={s.shortcuts.globalQuickCapture} onChange={(v) => set('shortcuts', { globalQuickCapture: v })} label="Global quick capture" /></Row>
        <div className="card" style={{ marginTop: 12 }}>{[['Search and commands', 'Ctrl K'], ['Quick capture', 'Ctrl ⇧ Space'], ['New page', 'Ctrl N'], ['Lock Vault', 'Ctrl ⇧ L'], ['Find in page', 'Ctrl F'], ['Find and replace', 'Ctrl H'], ['Toggle sidebar', 'Ctrl \\'], ['Toggle right panel', 'Ctrl .'], ['Focus mode', 'Ctrl ⇧ F'], ['New tab / close tab', 'Ctrl T / Ctrl W'], ['Next tab', 'Ctrl Tab'], ['Back / forward', 'Alt ← / Alt →'], ['Settings', 'Ctrl ,'], ['Slash commands (in editor)', '/'], ['Mention a page', '@ or [['], ['Undo / redo', 'Ctrl Z / Ctrl Y'], ['Bold / italic / underline', 'Ctrl B / I / U'], ['Inline code', 'Ctrl E'], ['Link', 'Ctrl K (with selection)']].map(([l, k]) => <div key={l} className="row" style={{ minHeight: 34, fontSize: 13.5, borderBottom: '1px solid var(--border)' }}><span className="grow">{l}</span><span className="row" style={{ gap: 4 }}>{k.split(' / ').map((x, i) => <React.Fragment key={i}>{i > 0 && <span className="faint">/</span>}{x.split(' ').map((y) => <Kbd key={y} k={y} />)}</React.Fragment>)}</span></div>)}</div>
        <p className="faint" style={{ fontSize: 12.5 }}>Custom shortcut remapping is not available in version 1.0.</p>
      </>}
      {sec === 'meetings' && <>
        <Row label="Default duration"><select className="select" value={s.meetings.defaultDuration} onChange={(e) => set('meetings', { defaultDuration: Number(e.target.value) })}>{[15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Row>
        <Row label="Recording consent reminder" hint="Show a reminder to get everyone’s consent before recording."><Toggle on={s.meetings.consentReminder} onChange={(v) => set('meetings', { consentReminder: v })} label="Consent reminder" /></Row>
        <Row label="Create tasks from action items automatically" hint="When you check off a meeting, unchecked action items become tasks."><Toggle on={s.meetings.autoCreateTasks} onChange={(v) => set('meetings', { autoCreateTasks: v })} label="Auto-create tasks" /></Row>
        <p className="faint" style={{ fontSize: 12.5 }}>Automatic transcription is not included in version 1.0. Recordings stay on this device.</p>
      </>}
      {sec === 'audio' && <AudioSection s={s} set={set} />}
      {sec === 'notifications' && <>
        <Row label="Desktop notifications"><Toggle on={s.notifications.enabled} onChange={(v) => set('notifications', { enabled: v })} label="Notifications" /></Row>
        <Row label="Reminders"><Toggle on={s.notifications.reminders} onChange={(v) => set('notifications', { reminders: v })} label="Reminder notifications" /></Row>
        <Row label="Upcoming meetings"><Toggle on={s.notifications.meetings} onChange={(v) => set('notifications', { meetings: v })} label="Meeting notifications" /></Row>
        <Row label="Backup results"><Toggle on={s.notifications.backup} onChange={(v) => set('notifications', { backup: v })} label="Backup notifications" /></Row>
        <Row label="Default snooze"><select className="select" value={s.notifications.snoozeMinutes} onChange={(e) => set('notifications', { snoozeMinutes: Number(e.target.value) })}>{[5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Row>
        <p className="faint" style={{ fontSize: 12.5 }}>Vault contents never appear in notifications.</p>
      </>}
      {sec === 'vault' && <VaultSection s={s} set={set} />}
      {sec === 'storage' && <StorageSection s={s} set={set} />}
      {sec === 'backup' && <BackupSection s={s} set={set} />}
      {sec === 'ai' && <AiSection s={s} set={set} />}
      {sec === 'importExport' && <>
        <Row label="Default export format"><Seg value={s.importExport.defaultExportFormat} onChange={(v) => set('importExport', { defaultExportFormat: v })} options={[{ value: 'md', label: 'Markdown' }, { value: 'html', label: 'HTML' }, { value: 'pdf', label: 'PDF' }]} /></Row>
        <Row label="Import Markdown files" hint="Each file becomes a page. Tables, task lists and [[links]] are converted."><button className="btn" onClick={() => rpc('import.markdown').then((r: any[]) => r?.length && toast('Imported ' + r.length + ' page(s)')).catch(toastError)}><Icon name="FileUp" size={14} />Choose files…</button></Row>
        <Row label="Import calendar (.ics)"><button className="btn" onClick={() => rpc('import.ics').then((n: any) => n && toast('Imported ' + n + ' event(s)')).catch(toastError)}><Icon name="CalendarPlus" size={14} />Choose file…</button></Row>
        <Row label="Export calendar (.ics)"><button className="btn" onClick={() => rpc('export.ics').then((p: any) => p && toast('Calendar exported')).catch(toastError)}><Icon name="CalendarArrowUp" size={14} />Export…</button></Row>
        <Row label="Import CSV as a database"><button className="btn" onClick={() => rpc('import.csv').then((r: any) => r && go({ view: 'database', id: r.id })).catch(toastError)}><Icon name="FileSpreadsheet" size={14} />Choose file…</button></Row>
      </>}
      {sec === 'accessibility' && <>
        <Row label="Reduce motion"><Toggle on={s.accessibility.reducedMotion} onChange={(v) => set('accessibility', { reducedMotion: v })} label="Reduce motion" /></Row>
        <Row label="High contrast"><Toggle on={s.accessibility.highContrast} onChange={(v) => set('accessibility', { highContrast: v })} label="High contrast" /></Row>
        <Row label="Always show focus rings"><Toggle on={s.accessibility.focusRings} onChange={(v) => set('accessibility', { focusRings: v })} label="Focus rings" /></Row>
        <Row label="Larger click targets"><Toggle on={s.accessibility.largerTargets} onChange={(v) => set('accessibility', { largerTargets: v })} label="Larger targets" /></Row>
      </>}
      {sec === 'advanced' && <AdvancedSection s={s} set={set} />}
      {sec === 'about' && <AboutSection />}
    </div></div>
  </div>;
}

function WorkspaceSection({ s, set }: any) {
  const info = useStore((x) => x.info); const [name, setName] = useState(s.workspace.name);
  const SECTS = [['capture', 'Quick capture'], ['today', 'Today'], ['meetings', 'Upcoming meetings'], ['recent', 'Recently edited'], ['pinned', 'Pinned'], ['deadlines', 'Deadlines']];
  return <>
    <Row label="Workspace name"><input className="input" style={{ width: 240 }} value={name} onChange={(e) => setName(e.target.value)} onBlur={async () => { await set('workspace', { name }); if (info?.workspace) await rpc('workspace.rename', info.workspace.id, name); setState({ info: await rpc('app.info') }); }} /></Row>
    <Row label="Greeting on Home"><Toggle on={s.workspace.showGreeting} onChange={(v) => set('workspace', { showGreeting: v })} label="Greeting" /></Row>
    <div className="set-l" style={{ margin: '18px 0 6px' }}>Home sections</div>
    {SECTS.map(([k, l]) => <Row key={k} label={l}><Toggle on={!s.workspace.hiddenSections.includes(k)} onChange={(v) => set('workspace', { hiddenSections: v ? s.workspace.hiddenSections.filter((x: string) => x !== k) : [...s.workspace.hiddenSections, k] })} label={l} /></Row>)}
    <div className="set-l" style={{ margin: '18px 0 6px' }}>Workspaces on this device</div>
    <div className="card">{(info?.workspaces ?? []).map((w: any) => <div key={w.id} className="row" style={{ minHeight: 40, fontSize: 13.5 }}><Icon name="Briefcase" size={14} className="faint" /><span className="grow">{w.name}{info.workspace?.id === w.id && <span className="chip" style={{ marginLeft: 8 }}>Current</span>}</span><span className="faint" style={{ fontSize: 12 }}>Opened {ago(w.lastOpened)}</span>{info.workspace?.id !== w.id && <button className="btn sm" onClick={async () => { await rpc('workspace.switch', w.id); location.reload(); }}>Open</button>}</div>)}
      <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={async () => { const n = await promptDialog({ title: 'New workspace', text: 'A workspace is a separate database with its own pages, files and backups.', input: '', placeholder: 'Workspace name', confirm: 'Create' }); if (n) { await rpc('workspace.create', n); location.reload(); } }}><Icon name="Plus" size={13} />New workspace</button></div>
  </>;
}
function AudioSection({ s, set }: any) {
  const [devs, setDevs] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => { navigator.mediaDevices?.enumerateDevices().then((d) => setDevs(d.filter((x) => x.kind === 'audioinput'))).catch(() => {}); }, []);
  return <>
    <Row label="Microphone" hint={devs.length && !devs[0].label ? 'Device names appear after you allow microphone access once.' : undefined}><select className="select" style={{ width: 260 }} value={s.audio.inputDeviceId} onChange={(e) => set('audio', { inputDeviceId: e.target.value })}><option value="default">System default</option>{devs.filter((d) => d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone ' + (i + 1)}</option>)}</select></Row>
    <Row label="Also capture system audio" hint="Windows only. Records what you hear (for example, the other side of a call) together with your microphone."><Toggle on={s.audio.captureSystemAudio} onChange={(v) => set('audio', { captureSystemAudio: v })} label="System audio" /></Row>
    <Row label="Quality"><select className="select" value={s.audio.bitrate} onChange={(e) => set('audio', { bitrate: Number(e.target.value) })}><option value={64000}>Standard (64 kbps)</option><option value={96000}>High (96 kbps)</option><option value={160000}>Very high (160 kbps)</option></select></Row>
    <Row label="Noise suppression"><Toggle on={s.audio.noiseSuppression} onChange={(v) => set('audio', { noiseSuppression: v })} label="Noise suppression" /></Row>
    <Row label="Echo cancellation"><Toggle on={s.audio.echoCancellation} onChange={(v) => set('audio', { echoCancellation: v })} label="Echo cancellation" /></Row>
  </>;
}
function VaultSection({ s, set }: any) {
  const v = useStore((x) => x.vault);
  return <>
    <div className="banner" style={{ marginBottom: 12 }}><Icon name="ShieldCheck" size={15} />{v.configured ? (v.unlocked ? 'Vault is set up and currently unlocked.' : 'Vault is set up and locked.') : 'Vault is not set up yet.'}<div className="grow" /><button className="btn sm" onClick={() => go({ view: 'vault' })}>Open Vault</button></div>
    <Row label="Lock automatically after" hint="Minutes without activity in the Vault."><select className="select" value={s.vault.autoLockMinutes} onChange={(e) => set('vault', { autoLockMinutes: Number(e.target.value) })}>{[1, 2, 5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} min</option>)}<option value={0}>Never</option></select></Row>
    <Row label="Lock when Windows locks or sleeps"><Toggle on={s.vault.lockOnSessionLock} onChange={(v2) => set('vault', { lockOnSessionLock: v2 })} label="Lock on session lock" /></Row>
    <Row label="Lock when the window is minimized"><Toggle on={s.vault.lockOnMinimize} onChange={(v2) => set('vault', { lockOnMinimize: v2 })} label="Lock on minimize" /></Row>
    <Row label="Clear copied secrets after"><select className="select" value={s.vault.clipboardClearSeconds} onChange={(e) => set('vault', { clipboardClearSeconds: Number(e.target.value) })}>{[10, 20, 30, 60, 120].map((n) => <option key={n} value={n}>{n} seconds</option>)}<option value={0}>Never</option></select></Row>
    <Row label="Hide sensitive fields by default"><Toggle on={s.vault.hideFieldsByDefault} onChange={(v2) => set('vault', { hideFieldsByDefault: v2 })} label="Hide sensitive fields" /></Row>
    <Row label="Warn about expiry within"><select className="select" value={s.vault.showExpiryDays} onChange={(e) => set('vault', { showExpiryDays: Number(e.target.value) })}>{[30, 60, 90, 180].map((n) => <option key={n} value={n}>{n} days</option>)}</select></Row>
    <p className="faint" style={{ fontSize: 12.5 }}>Encryption: AES-256-GCM. Key derivation: scrypt (N = 2¹⁷, r = 8, p = 1). Vault items are excluded from search, notifications, logs and AI.</p>
  </>;
}
function StorageSection({ s, set }: any) {
  const info = useStore((x) => x.info); const [st] = useState(() => ws.storageBreakdown()); const [b, setB] = useState<any>(null); const [chk, setChk] = useState<string | null>(null);
  useEffect(() => { st.then(setB); }, []);
  return <>
    <Row label="Data folder" hint={<span className="mono" style={{ fontSize: 11.5 }}>{info?.workspace?.dir}</span>}><button className="btn" onClick={() => rpc('shell.openExternal', 'file://' + info?.workspace?.dir)}><Icon name="FolderOpen" size={14} />Open</button></Row>
    {b && <Row label="Space used" hint={'Database ' + fmtBytes(b.database) + ' · files ' + fmtBytes(b.imported) + ' · recordings ' + fmtBytes(b.recordings)}><b className="tnum">{fmtBytes(b.database + b.imported + b.recordings)}</b></Row>}
    <Row label="Empty Trash automatically after"><select className="select" value={s.storage.trashRetentionDays} onChange={(e) => set('storage', { trashRetentionDays: Number(e.target.value) })}>{[7, 14, 30, 60, 90].map((n) => <option key={n} value={n}>{n} days</option>)}<option value={0}>Never</option></select></Row>
    <Row label="Check database integrity" hint={chk ?? 'Runs SQLite’s integrity check on this workspace.'}><button className="btn" onClick={async () => { const r = await rpc('workspace.integrity'); setChk(r === 'ok' || r?.ok ? 'Result: no problems found (' + fmtDate(Date.now()) + ')' : 'Result: ' + JSON.stringify(r)); }}><Icon name="Stethoscope" size={14} />Check now</button></Row>
    <Row label="Rebuild search index" hint="Use if search results look out of date."><button className="btn" onClick={() => ws.rebuildIndex().then(() => toast('Search index rebuilt'))}><Icon name="RefreshCw" size={14} />Rebuild</button></Row>
  </>;
}
function BackupSection({ s, set }: any) {
  const info = useStore((x) => x.info); const [list, setList] = useState<any[]>([]); const [busy, setBusy] = useState(false); const [pass, setPass] = useState(''); const [passSet, setPassSet] = useState(false); const [restore, setRestore] = useState<{ file: string; preview?: any; error?: string; pass: string } | null>(null);
  const load = () => rpc('backup.list').then(setList).catch(toastError); useEffect(() => { load(); }, []);
  const run = async () => { setBusy(true); try { const r = await rpc('backup.run'); if (r.ok) toast('Backup created and verified'); else toast(r.error, undefined, 'error'); load(); } catch (e) { toastError(e); } setBusy(false); };
  const startRestore = async (file?: string) => { const f = file ?? await rpc('backup.pickFile'); if (!f) return; setRestore({ file: f, pass: '' }); try { const p = await rpc('backup.preview', f); setRestore({ file: f, preview: p, pass: '' }); } catch (e: any) { setRestore({ file: f, error: e.message, pass: '' }); } };
  return <>
    <div className={'banner ' + (s.backup.lastError ? 'err' : s.backup.lastBackupAt && Date.now() - s.backup.lastBackupAt < 7 * 864e5 ? 'ok' : 'warn')} style={{ marginBottom: 12 }}><Icon name={s.backup.lastError ? 'CircleAlert' : 'DatabaseBackup'} size={15} /><span className="grow">{s.backup.lastError ? s.backup.lastError : s.backup.lastBackupAt ? 'Last verified backup ' + ago(s.backup.lastBackupAt) + '.' : 'No backup yet. Create one now — it takes a few seconds.'}</span><button className="btn sm primary" disabled={busy} onClick={run}>{busy ? 'Backing up…' : 'Back up now'}</button></div>
    <Row label="Backup folder" hint={<span className="mono" style={{ fontSize: 11.5 }}>{info?.backupFolder}</span>}><button className="btn" onClick={async () => { const f = await rpc('backup.chooseFolder'); if (f) { setState({ info: await rpc('app.info') }); load(); } }}><Icon name="FolderCog" size={14} />Change…</button></Row>
    <Row label="Automatic backups"><Seg value={s.backup.schedule} onChange={(v) => set('backup', { schedule: v })} options={[{ value: 'off', label: 'Off' }, { value: 'hourly', label: 'Hourly' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }]} /></Row>
    <Row label="Back up when closing the app"><Toggle on={s.backup.onExit} onChange={(v) => set('backup', { onExit: v })} label="Back up on exit" /></Row>
    <Row label="Keep the most recent"><select className="select" value={s.backup.retention} onChange={(e) => set('backup', { retention: Number(e.target.value) })}>{[5, 7, 14, 30, 60].map((n) => <option key={n} value={n}>{n} backups</option>)}</select></Row>
    <Row label="Encrypt backups" hint="AES-256-GCM with a key derived from a backup password. The password is kept in memory only for this session — you will be asked again after restarting."><Toggle on={s.backup.encrypt} onChange={(v) => set('backup', { encrypt: v })} label="Encrypt backups" /></Row>
    {s.backup.encrypt && <Row label="Backup password" hint={passSet ? 'Set for this session.' : 'Required before an encrypted backup can run.'}><div className="row" style={{ gap: 6 }}><input className="input" type="password" style={{ width: 200 }} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Backup password" /><button className="btn" disabled={pass.length < 8} onClick={async () => { await rpc('backup.setPassphrase', pass); setPassSet(true); setPass(''); toast('Backup password set for this session'); }}>Set</button></div></Row>}
    <div className="row" style={{ margin: '22px 0 8px' }}><span className="set-l grow">Backups in this folder</span><button className="btn sm" onClick={() => startRestore()}><Icon name="ArchiveRestore" size={13} />Restore from file…</button></div>
    <div className="card">{!list.length ? <div className="faint" style={{ fontSize: 13 }}>No backups found in the backup folder.</div> : list.map((b: any) => <div key={b.file} className="row" style={{ minHeight: 40, fontSize: 13, borderBottom: '1px solid var(--border)' }}><Icon name={b.encrypted ? 'FileLock' : 'FileArchive'} size={14} className="faint" /><span className="grow ellipsis mono" style={{ fontSize: 12 }}>{b.name}</span><span className="faint tnum" style={{ width: 70, textAlign: 'right' }}>{fmtBytes(b.size)}</span><span className="faint" style={{ width: 90, textAlign: 'right' }}>{ago(b.mtime)}</span>
      <button className="btn sm ghost" onClick={async () => { try { const v = await rpc('backup.verify', b.file); v.ok ? toast('Verified: all ' + Object.keys(v.manifest?.files ?? {}).length + ' checksums match') : toast('Problems: ' + v.problems.join('; '), undefined, 'error'); } catch (e) { toastError(e); } }}>Verify</button><button className="btn sm ghost" onClick={() => startRestore(b.file)}>Restore…</button><button className="icon-btn sm" aria-label="Show in folder" onClick={() => rpc('backup.reveal', b.file)}><Icon name="FolderOpen" size={13} /></button></div>)}</div>
    {restore && <RestoreModal r={restore} setR={setRestore} />}
  </>;
}
function RestoreModal({ r, setR }: any) {
  const [name, setName] = useState('Restored workspace'); const [busy, setBusy] = useState(false); const enc = r.error && /password|encrypt/i.test(r.error);
  const preview = async () => { try { const p = await rpc('backup.preview', r.file, r.pass); setR({ ...r, preview: p, error: undefined }); } catch (e: any) { setR({ ...r, error: e.message }); } };
  const doRestore = async () => { setBusy(true); try { const v = await rpc('backup.verify', r.file, r.pass || undefined); if (!v.ok) throw new Error('This backup failed verification: ' + v.problems.join('; ')); const e = await rpc('backup.restore', r.file, name, r.pass || undefined); setR(null); if (await confirmDialog({ title: 'Restore complete', text: 'The backup was restored into a new workspace, “' + e.name + '”. Your current workspace was not changed. Open the restored workspace now?', confirm: 'Open it', cancel: 'Later' })) { await rpc('workspace.switch', e.id); location.reload(); } } catch (e) { toastError(e); } setBusy(false); };
  return <Modal title="Restore backup" sub={<span className="mono" style={{ fontSize: 11.5 }}>{r.file}</span>} onClose={() => setR(null)} width={520} footer={<><button className="btn" onClick={() => setR(null)}>Cancel</button><button className="btn primary" disabled={!r.preview || busy} onClick={doRestore}>{busy ? 'Restoring…' : 'Restore to new workspace'}</button></>}>
    {r.error && !enc && <div className="banner err"><Icon name="CircleAlert" size={15} />{r.error}</div>}
    {enc && <div className="field"><label>This backup is encrypted. Enter its password.</label><div className="row" style={{ gap: 6 }}><input className="input grow" type="password" autoFocus value={r.pass} onChange={(e) => setR({ ...r, pass: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') preview(); }} /><button className="btn" onClick={preview}>Unlock</button></div></div>}
    {r.preview && <><div className="prop-grid"><div className="k">Workspace</div><div>{r.preview.manifest.workspace}</div><div className="k">Created</div><div>{fmtDate(r.preview.manifest.created_at)}</div><div className="k">App version</div><div>{r.preview.manifest.appVersion}</div><div className="k">Contents</div><div>{['pages', 'meetings', 'tasks', 'events', 'databases', 'files'].map((k) => (r.preview.counts?.[k] ?? 0) + ' ' + k).join(' · ')}{r.preview.hasVault ? ' · encrypted Vault' : ''}</div>{r.preview.recent?.length > 0 && <><div className="k">Recent pages</div><div className="ellipsis">{r.preview.recent.join(', ')}</div></>}<div className="k">Encrypted</div><div>{r.preview.manifest.encrypted ? 'Yes' : 'No'}</div></div>
      <div className="field" style={{ marginTop: 12 }}><label>Name for the restored workspace</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <p className="faint" style={{ fontSize: 12.5 }}>Restoring never overwrites your current workspace. The backup is restored into a separate, new workspace you can open and compare.</p></>}
    {!r.preview && !r.error && <div className="faint">Reading backup…</div>}
  </Modal>;
}
function AiSection({ s, set }: any) {
  const [provs, setProvs] = useState<any[]>([]); const [key, setKey] = useState(''); const info = useStore((x) => x.info);
  const load = () => rpc('ai.providers').then(setProvs); useEffect(() => { load(); }, []);
  const p = provs.find((x) => x.id === s.ai.provider);
  return <>
    <div className="banner" style={{ marginBottom: 12 }}><Icon name="ShieldCheck" size={15} />AI is optional and off by default. Nothing is sent anywhere unless you turn it on, choose a provider, and confirm each request. Vault items are never sent.</div>
    <Row label="Enable AI features"><Toggle on={s.ai.enabled} onChange={(v) => set('ai', { enabled: v })} label="Enable AI" /></Row>
    {s.ai.enabled && <>
      <Row label="Provider"><select className="select" style={{ width: 240 }} value={s.ai.provider} onChange={(e) => set('ai', { provider: e.target.value, model: '', endpoint: '' })}>{provs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Row>
      <Row label="Model" hint={p?.defaultModel ? 'Default: ' + p.defaultModel : 'Required for this provider.'}><input className="input" style={{ width: 240 }} value={s.ai.model} placeholder={p?.defaultModel} onChange={(e) => set('ai', { model: e.target.value })} /></Row>
      {(s.ai.provider === 'custom' || s.ai.provider === 'ollama') && <Row label="Endpoint" hint="Full URL of an OpenAI-compatible chat completions endpoint."><input className="input" style={{ width: 300 }} value={s.ai.endpoint} placeholder={p?.endpoint || 'http://localhost:1234/v1/chat/completions'} onChange={(e) => set('ai', { endpoint: e.target.value })} /></Row>}
      {p && (p.needsKey || s.ai.provider === 'custom') && <Row label="API key" hint={(p.hasKey ? 'A key is saved. ' : 'No key saved. ') + (info?.safeStorage ? 'Keys are encrypted with Windows DPAPI (Electron safeStorage).' : 'Secure key storage is not available on this system, so keys cannot be saved.')}><div className="row" style={{ gap: 6 }}><input className="input" type="password" style={{ width: 220 }} value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? '••••••••' : 'Paste key'} /><button className="btn" disabled={!key || !info?.safeStorage} onClick={async () => { await rpc('ai.setKey', p.id, key); setKey(''); load(); toast('Key saved securely'); }}>Save</button>{p.hasKey && <button className="btn ghost" onClick={async () => { await rpc('ai.setKey', p.id, null); load(); toast('Key removed'); }}>Remove</button>}</div></Row>}
      <Row label="Preview and confirm before sending" hint="Shows exactly what will be sent. Recommended."><Toggle on={s.ai.confirmBeforeSend} onChange={(v) => set('ai', { confirmBeforeSend: v })} label="Confirm before sending" /></Row>
    </>}
  </>;
}
function AdvancedSection({ s, set }: any) {
  return <>
    <Row label="Hardware acceleration" hint="Takes effect after restarting the app."><Toggle on={s.advanced.hardwareAcceleration} onChange={(v) => set('advanced', { hardwareAcceleration: v })} label="Hardware acceleration" /></Row>
    <Row label="Developer tools"><Toggle on={s.advanced.devTools} onChange={(v) => set('advanced', { devTools: v })} label="Developer tools" /></Row>
    <Row label="Local diagnostics log" hint="Writes errors to a log file in the data folder. Never uploaded. Never contains Vault data."><Toggle on={s.advanced.diagnostics} onChange={(v) => set('advanced', { diagnostics: v })} label="Diagnostics" /></Row>
    <Row label="Reset all settings" hint="Your notes, files and Vault are not affected."><button className="btn danger" onClick={async () => { if (await confirmDialog({ title: 'Reset all settings?', text: 'Settings go back to their defaults. Your content is not changed.', confirm: 'Reset', danger: true })) { const n = await rpc('settings.reset'); setState({ settings: n }); toast('Settings reset'); } }}>Reset…</button></Row>
  </>;
}
function AboutSection() {
  const info = useStore((x) => x.info);
  return <div className="col" style={{ gap: 14 }}>
    <div className="row" style={{ gap: 14 }}><LogoMark size={56} /><div><div style={{ fontSize: 20, fontWeight: 650, letterSpacing: '-.01em' }}>Orsen Folio</div><div className="muted">Your work. Your memories. Your private world.</div></div></div>
    <div className="prop-grid" style={{ maxWidth: 520 }}><div className="k">Version</div><div className="tnum">{info?.version}</div><div className="k">Developer</div><div>Orsen Labs</div><div className="k">Electron</div><div className="tnum">{info?.electron}</div><div className="k">Platform</div><div>{info?.platform}</div><div className="k">Data folder</div><div className="mono ellipsis" style={{ fontSize: 11.5 }}>{info?.userData}</div></div>
    <div className="card" style={{ fontSize: 13, lineHeight: 1.6 }}>Orsen Folio works offline. It has no accounts, no telemetry and no cloud sync. Your data stays in the folder above unless you export it, back it up somewhere else, or explicitly send a request to an AI provider you configured.</div>
    <div className="faint" style={{ fontSize: 12 }}>© 2026 Orsen Labs. Open-source components are listed in THIRD-PARTY-NOTICES.txt. Inter and JetBrains Mono are used under the SIL Open Font License 1.1.</div>
  </div>;
}
