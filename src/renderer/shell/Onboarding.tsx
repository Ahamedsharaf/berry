import { useState } from 'react';
import { saveSettings, setState, toastError } from '../store';
import { rpc, ws } from '../api';
import { Icon, Seg } from '../ui';
import { LogoMark } from './Logo';

const STARTERS = [{ id: '', name: 'Blank workspace', icon: 'File' }, { id: 'tpl-daily-journal', name: 'Daily journal', icon: 'BookOpen' }, { id: 'tpl-lecture-notes', name: 'Lecture notes', icon: 'GraduationCap' }, { id: 'tpl-project-tracker', name: 'Project tracker', icon: 'Layers' }, { id: 'tpl-meeting-minutes', name: 'Meeting minutes', icon: 'Mic' }, { id: 'tpl-software-requirements', name: 'Software requirements', icon: 'Code' }];
export function Onboarding() {
  const [step, setStep] = useState(0); const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('system'); const [name, setName] = useState('Personal'); const [starter, setStarter] = useState('');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [recovery, setRecovery] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [folder, setFolder] = useState<string | null>(null);
  const finish = async () => { await saveSettings({ onboarding: { completed: true } }); setState({ vault: await rpc('vault.status') }); };
  const next = async () => {
    try {
      if (step === 1) await saveSettings({ appearance: { theme } });
      if (step === 2) { await saveSettings({ workspace: { name: name || 'Personal' } }); const info = await rpc('app.info'); if (info.workspace) await rpc('workspace.rename', info.workspace.id, name || 'Personal'); if (starter) await ws.createPage({ templateId: starter }); setState({ info: await rpc('app.info') }); }
      if (step === 3) { if (pw && !recovery) { if (pw !== pw2) throw new Error('The passwords do not match.'); setBusy(true); const r = await rpc('vault.setup', pw, true); setBusy(false); setRecovery(r.recoveryKey); return; } return finish(); }
      setStep(step + 1);
    } catch (e) { setBusy(false); toastError(e); }
  };
  const Dots = () => <div className="row" style={{ gap: 6 }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: i === step ? 18 : 6, height: 6, borderRadius: 3, background: i === step ? 'var(--accent)' : 'var(--border-strong)', transition: 'width 160ms' }} />)}</div>;
  return <div style={{ height: '100%', display: 'grid', placeItems: 'center', background: 'var(--sidebar)' }}>
    <div style={{ width: 'min(520px, 92vw)', background: 'var(--bg)', borderRadius: 12, boxShadow: 'var(--shadow-pop)', padding: '36px 40px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {step === 0 && <><LogoMark size={44} /><div><h1 style={{ fontSize: 26, letterSpacing: '-.02em', margin: '4px 0 6px', fontWeight: 650 }}>Welcome to Berry</h1><p className="muted" style={{ margin: 0, fontSize: 15 }}>Your work. Your memories. Your private world.</p></div>
        <div className="col" style={{ gap: 10, fontSize: 13.5 }}>{[['HardDrive', 'Everything is stored on this computer. No account needed.'], ['LockKeyhole', 'A separate encrypted Vault for your most private documents.'], ['CloudUpload', 'Back up to any folder you choose, including a cloud-synced one.']].map(([i, t]) => <div key={i} className="row" style={{ gap: 10 }}><span className="faint"><Icon name={i} size={16} /></span><span>{t}</span></div>)}</div></>}
      {step === 1 && <><div><h2 style={{ fontSize: 20, margin: '0 0 4px', fontWeight: 650, letterSpacing: '-.01em' }}>Choose an appearance</h2><p className="muted" style={{ margin: 0 }}>You can change this any time in Settings.</p></div>
        <div className="row" style={{ gap: 10 }}>{(['light', 'dark', 'system'] as const).map((t) => <button key={t} onClick={() => { setTheme(t); saveSettings({ appearance: { theme: t } }); }} className="tile" style={{ flex: 1, alignItems: 'center', minHeight: 0, borderColor: theme === t ? 'var(--accent)' : undefined, boxShadow: theme === t ? '0 0 0 3px var(--accent-soft)' : undefined }}>
          <div style={{ width: '100%', height: 56, borderRadius: 6, background: t === 'dark' ? '#191A1C' : t === 'light' ? '#FFFFFF' : 'linear-gradient(90deg,#FFFFFF 50%,#191A1C 50%)', border: '1px solid var(--border)', display: 'flex', overflow: 'hidden' }}><div style={{ width: '30%', background: t === 'dark' ? '#161719' : '#F7F7F5' }} /></div>
          <span style={{ fontWeight: 550, textTransform: 'capitalize' }}>{t === 'system' ? 'Follow system' : t}</span></button>)}</div></>}
      {step === 2 && <><div><h2 style={{ fontSize: 20, margin: '0 0 4px', fontWeight: 650 }}>Create your workspace</h2><p className="muted" style={{ margin: 0 }}>Optionally start with a template.</p></div>
        <div className="field"><label>Workspace name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>{STARTERS.map((s) => <button key={s.id} className={'list-row' + (starter === s.id ? ' sel' : '')} onClick={() => setStarter(s.id)} style={{ border: '1px solid var(--border)', minHeight: 40 }}><Icon name={s.icon} size={15} className="faint" />{s.name}</button>)}</div></>}
      {step === 3 && <>{!recovery ? <><div><h2 style={{ fontSize: 20, margin: '0 0 4px', fontWeight: 650 }}>Secure Vault and backup</h2><p className="muted" style={{ margin: 0 }}>Both are optional and can be set up later.</p></div>
        <div className="field"><label>Vault master password</label><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" /></div>
        {pw && <div className="field"><label>Confirm password</label><input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>}
        <div className="banner" style={{ fontSize: 12.5 }}><Icon name="Info" size={15} />If you forget the master password, only your recovery key can unlock the Vault. Orsen Labs cannot recover it.</div>
        <div className="row"><button className="btn" onClick={async () => { const f = await rpc('backup.chooseFolder'); if (f) setFolder(f); }}><Icon name="FolderOpen" size={14} />{folder ? 'Change backup folder' : 'Choose backup folder'}</button><span className="faint ellipsis" style={{ fontSize: 12.5 }}>{folder ?? 'Default: Documents/Orsen Folio Backups (retained for compatibility)'}</span></div></> :
        <><div><h2 style={{ fontSize: 20, margin: '0 0 4px', fontWeight: 650 }}>Save your recovery key</h2><p className="muted" style={{ margin: 0 }}>Write it down or store it somewhere safe. It is shown only once.</p></div>
          <div className="mono" style={{ fontSize: 16, padding: '16px', background: 'var(--surface)', borderRadius: 8, textAlign: 'center', letterSpacing: '.04em', userSelect: 'all' }}>{recovery}</div>
          <button className="btn" onClick={() => rpc('vault.copy', recovery)}><Icon name="Copy" size={14} />Copy (clipboard clears automatically)</button></>}</>}
      <div className="row" style={{ marginTop: 6 }}><Dots /><div className="grow" />
        {!recovery && <button className="btn ghost" onClick={finish}>Skip setup</button>}
        <button className="btn primary" disabled={busy} onClick={next}>{busy ? 'Securing…' : step === 3 ? (recovery ? 'I saved it — finish' : pw ? 'Create Vault' : 'Finish') : step === 0 ? 'Get started' : 'Continue'}</button></div>
    </div>
  </div>;
}
