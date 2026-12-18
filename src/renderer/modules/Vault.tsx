import React, { useEffect, useMemo, useState } from 'react';
import { useStore, setState, toast, toastError, setTitle, bump } from '../store';
import { vaultApi, rpc } from '../api';
import { Icon, Empty, Modal, Seg, MenuButton, confirmDialog, Toggle } from '../ui';
import { fmtDate, relDay, toInputDate, fromInputDate, ago } from '../format';

const ACCOUNT_PASSWORDS = 'Account Passwords';
const CAT_ICON: Record<string, string> = { 'Important documents': 'FileText', 'Identity documents': 'IdCard', Passports: 'BookUser', Certificates: 'Award', 'Academic records': 'GraduationCap', 'Insurance documents': 'Umbrella', 'Software licenses': 'KeyRound', 'Private notes': 'NotebookPen', 'Financial records': 'Landmark', 'Personal photographs': 'Image', Contracts: 'FilePen', Receipts: 'Receipt', 'Warranty documents': 'ShieldCheck', 'Emergency information': 'Siren', 'Recovery information': 'LifeBuoy', Credentials: 'Key', [ACCOUNT_PASSWORDS]: 'KeyRound' };

function VaultSymbol({ size = 64 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="6" width="52" height="52" rx="14" fill="var(--surface)" stroke="var(--border)" />
    <rect x="18" y="16" width="28" height="34" rx="5" fill="none" stroke="var(--text-2)" strokeWidth="2" /><path d="M24 16v-1a8 8 0 0 1 16 0v1" fill="none" stroke="var(--text-2)" strokeWidth="2" />
    <circle cx="32" cy="31" r="5" fill="none" stroke="var(--accent)" strokeWidth="2.2" /><path d="M32 36v6" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" /></svg>;
}

export function VaultView() {
  const v = useStore((s) => s.vault); setTitle('vault:', { title: 'Vault', icon: 'LockKeyhole' });
  useEffect(() => { rpc('vault.status').then((st) => setState({ vault: st })); }, []);
  if (!v.configured) return <VaultSetup />;
  if (!v.unlocked) return <LockScreen />;
  return <VaultWorkspace categories={v.categories} />;
}

function VaultSetup() {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [rec, setRec] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [st, setSt] = useState<{ score: number; label: string } | null>(null);
  useEffect(() => { if (pw) rpc('vault.strength', pw).then(setSt); else setSt(null); }, [pw]);
  const create = async () => { if (pw !== pw2) { toast('The passwords do not match.', undefined, 'error'); return; } setBusy(true); try { const r = await rpc('vault.setup', pw, true); setRec(r.recoveryKey); } catch (e) { toastError(e); } setBusy(false); };
  if (rec) return <div className="lock-wrap"><div className="lock-card" style={{ width: 460 }}><VaultSymbol /><h2>Save your recovery key</h2><p className="muted">This key can reset your master password. It is shown only once and is not stored anywhere by Berry.</p>
    <div className="mono recovery">{rec}</div><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => rpc('vault.copy', rec).then((s: number) => toast('Copied. Clipboard clears in ' + s + ' seconds.'))}><Icon name="Copy" size={14} />Copy</button><button className="btn primary" onClick={async () => setState({ vault: await rpc('vault.status') })}>I have saved it</button></div></div></div>;
  return <div className="lock-wrap"><div className="lock-card"><VaultSymbol /><h2>Set up your Vault</h2><p className="muted">An encrypted space for account passwords, passports, certificates, contracts and private notes. Everything is encrypted with AES-256-GCM using a key derived from your master password.</p>
    <input className="input lg" type="password" placeholder="Master password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus aria-label="Master password" />
    {st && <div className="row" style={{ gap: 8 }}><div className="prog grow"><i style={{ width: (st.score + 1) * 20 + '%', background: ['#C2453D', '#C46A1F', '#C99A1A', '#2F8F5B', '#2F8F5B'][st.score] }} /></div><span className="faint" style={{ fontSize: 12, width: 72 }}>{st.label}</span></div>}
    <input className="input lg" type="password" placeholder="Confirm password" value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') create(); }} aria-label="Confirm password" />
    <button className="btn primary lg" disabled={busy || pw.length < 8 || !pw2} onClick={create}>{busy ? 'Deriving keys…' : 'Create Vault'}</button>
    <p className="faint" style={{ fontSize: 12 }}>There is no “forgot password” without your recovery key. Orsen Labs cannot access or recover your Vault.</p></div></div>;
}

function LockScreen() {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [recover, setRecover] = useState(false); const [key, setKey] = useState(''); const [npw, setNpw] = useState('');
  const unlock = async () => { setBusy(true); setErr(''); try { const ok = await rpc('vault.unlock', pw); if (!ok) { setErr('That password is not correct.'); setPw(''); } else setState((s) => ({ vault: { ...s.vault, unlocked: true } })); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const doRecover = async () => { setBusy(true); try { const ok = await rpc('vault.recover', key, npw); if (!ok) setErr('That recovery key is not correct.'); else { toast('Master password changed'); setState((s) => ({ vault: { ...s.vault, unlocked: true } })); } } catch (e: any) { setErr(e.message); } setBusy(false); };
  return <div className="lock-wrap"><div className="lock-card"><VaultSymbol />
    <h2>{recover ? 'Reset with recovery key' : 'Vault is locked'}</h2>
    {!recover ? <><p className="muted">Enter your master password to unlock.</p>
      <input className="input lg" type="password" placeholder="Master password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pw) unlock(); }} autoFocus aria-label="Master password" aria-invalid={!!err} />
      {err && <div className="danger" style={{ fontSize: 13 }} role="alert">{err}</div>}
      <button className="btn primary lg" disabled={!pw || busy} onClick={unlock}>{busy ? 'Unlocking…' : 'Unlock'}</button>
      <button className="link-btn" onClick={() => { setRecover(true); setErr(''); }}>Forgot password? Use recovery key</button>
      <p className="faint" style={{ fontSize: 12 }}>Windows Hello sign-in is not available in this version.</p></> :
      <><input className="input lg mono" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={key} onChange={(e) => setKey(e.target.value)} autoFocus aria-label="Recovery key" />
        <input className="input lg" type="password" placeholder="New master password" value={npw} onChange={(e) => setNpw(e.target.value)} aria-label="New master password" />
        {err && <div className="danger" style={{ fontSize: 13 }} role="alert">{err}</div>}
        <button className="btn primary lg" disabled={!key || npw.length < 8 || busy} onClick={doRecover}>{busy ? 'Checking…' : 'Reset password and unlock'}</button>
        <button className="link-btn" onClick={() => { setRecover(false); setErr(''); }}>Back to password</button></>}
  </div></div>;
}

function VaultWorkspace({ categories }: { categories: string[] }) {
  const vs = useStore((s) => s.settings.vault); const [items, setItems] = useState<any[]>([]); const [cat, setCat] = useState<string>('all'); const [q, setQ] = useState(''); const [layout, setLayout] = useState<'list' | 'grid'>('list'); const [sel, setSel] = useState<string | null>(null); const [edit, setEdit] = useState<any>(null); const [chpw, setChpw] = useState(false);
  const load = () => (q ? vaultApi.search(q) : vaultApi.list()).then(setItems).catch(toastError);
  useEffect(() => { load(); }, [q]);
  const expiring = items.filter((i) => i.expires_at && i.expires_at < Date.now() + vs.showExpiryDays * 864e5).sort((a, b) => a.expires_at - b.expires_at);
  const shown = items.filter((i) => cat === 'all' || (cat === 'favorites' ? i.favorite : cat === 'expiring' ? expiring.includes(i) : i.category === cat));
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const i of items) c[i.category] = (c[i.category] ?? 0) + 1; return c; }, [items]);
  const item = items.find((i) => i.id === sel);
  const createItem = (category: string) => setEdit({ title: '', category, fields: [], tags: [], notes: '' });
  const currentCategory = ['all', 'favorites', 'expiring'].includes(cat) ? 'Important documents' : cat;
  return <div className="split vault">
    <div className="vault-nav">
      <div className="row" style={{ padding: '14px 12px 8px' }}><Icon name="LockOpen" size={15} className="faint" /><span style={{ fontWeight: 600, fontSize: 13.5 }}>Vault</span><div className="grow" />
        <MenuButton className="icon-btn sm" label="Vault options" items={[{ label: 'Lock now', icon: 'Lock', hint: 'Ctrl ⇧ L', onClick: () => rpc('vault.lock') }, { label: 'Change master password', icon: 'KeyRound', onClick: () => setChpw(true) }]}><Icon name="Ellipsis" size={14} /></MenuButton></div>
      <div className="col" style={{ padding: '0 8px', gap: 1, overflow: 'auto', flex: 1 }}>
        {[['all', 'All items', 'Layers', items.length], ['favorites', 'Favorites', 'Star', items.filter((i) => i.favorite).length], ['expiring', 'Expiring soon', 'CalendarClock', expiring.length]].map(([k, l, i, n]: any) => <button key={k} className={'nav-item' + (cat === k ? ' active' : '')} onClick={() => setCat(k)}><span className="ico"><Icon name={i} size={15} /></span><span className="grow ellipsis">{l}</span><span className="count">{n || ''}</span></button>)}
        <div className="sb-label" style={{ marginTop: 12 }}>Categories</div>
        {categories.map((c) => <button key={c} className={'nav-item' + (cat === c ? ' active' : '')} onClick={() => setCat(c)}><span className="ico"><Icon name={CAT_ICON[c] ?? 'Folder'} size={15} /></span><span className="grow ellipsis">{c}</span><span className="count">{counts[c] || ''}</span></button>)}
      </div>
      <div style={{ padding: 10, borderTop: '1px solid var(--border)' }}><button className="btn" style={{ width: '100%' }} onClick={() => rpc('vault.lock')}><Icon name="Lock" size={14} />Lock Vault</button><div className="faint" style={{ fontSize: 11.5, textAlign: 'center', marginTop: 6 }}>{vs.autoLockMinutes ? 'Locks automatically after ' + vs.autoLockMinutes + ' min idle' : 'Auto-lock is off'}</div></div>
    </div>
    <div className="grow col" style={{ minWidth: 0 }}>
      <div className="toolbar"><div className="row grow" style={{ position: 'relative', maxWidth: 380 }}><Icon name="Search" size={14} className="faint" style={{ position: 'absolute', left: 10 }} /><input className="input" style={{ paddingLeft: 30, flex: 1 }} placeholder="Search unlocked Vault" value={q} onChange={(e) => setQ(e.target.value)} /></div><div className="grow" />
        <Seg value={layout} onChange={setLayout} options={[{ value: 'list', label: '', icon: 'List' }, { value: 'grid', label: '', icon: 'LayoutGrid' }]} />
        {cat !== ACCOUNT_PASSWORDS && <button className="btn" onClick={() => createItem(ACCOUNT_PASSWORDS)}><Icon name="KeyRound" size={14} />Add account</button>}
        <button className="btn primary" onClick={() => createItem(currentCategory)}><Icon name="Plus" size={14} />{cat === ACCOUNT_PASSWORDS ? 'Add account' : 'Add item'}</button></div>
      <div style={{ overflow: 'auto', flex: 1, padding: 16 }}>
        {cat === 'all' && !q && expiring.length > 0 && <div className="banner warn" style={{ marginBottom: 14 }}><Icon name="CalendarClock" size={15} /><span className="grow">{expiring.length === 1 ? '1 item expires' : expiring.length + ' items expire'} within {vs.showExpiryDays} days. Next: <b>{expiring[0].title}</b>, {fmtDate(expiring[0].expires_at, { month: 'short', day: 'numeric', year: 'numeric' })}.</span><button className="btn sm" onClick={() => setCat('expiring')}>Review</button></div>}
        {!shown.length ? <Empty icon="LockKeyhole" title={q ? 'Nothing matches' : 'No items here yet'} text={q ? undefined : cat === ACCOUNT_PASSWORDS ? 'Save Gmail, social media and other account logins in your encrypted Vault.' : 'Add documents, licenses, certificates or private notes. Attachments are encrypted before they are stored.'} action={!q && <button className="btn primary" onClick={() => createItem(currentCategory)}>{cat === ACCOUNT_PASSWORDS ? 'Add your first account' : 'Add your first item'}</button>} /> :
          layout === 'list' ? <div className="list lined">{shown.map((i) => <button key={i.id} className={'list-row' + (sel === i.id ? ' sel' : '')} onClick={() => setSel(i.id)}><span className="vault-ico"><Icon name={CAT_ICON[i.category] ?? 'FileText'} size={15} /></span><span className="col grow" style={{ minWidth: 0 }}><span className="ellipsis" style={{ fontWeight: 500 }}>{i.title}</span><span className="faint ellipsis" style={{ fontSize: 12 }}>{i.category}{i.files.length ? ' · ' + i.files.length + ' file(s)' : ''}</span></span>{i.favorite && <Icon name="Star" size={13} className="faint" />}{i.expires_at && <span className={'tnum ' + (i.expires_at < Date.now() ? 'danger' : 'faint')} style={{ fontSize: 12 }}>{i.expires_at < Date.now() ? 'Expired' : 'Expires ' + relDay(i.expires_at)}</span>}</button>)}</div> :
            <div className="grid-cards">{shown.map((i) => <button key={i.id} className={'tile' + (sel === i.id ? ' sel' : '')} onClick={() => setSel(i.id)}><span className="vault-ico lg"><Icon name={CAT_ICON[i.category] ?? 'FileText'} size={18} /></span><span className="tile-t ellipsis">{i.title}</span><span className="tile-d">{i.category}</span>{i.expires_at && <span className="faint" style={{ fontSize: 12 }}>Expires {fmtDate(i.expires_at, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}</button>)}</div>}
      </div>
    </div>
    {item && <VaultDetail item={item} onClose={() => setSel(null)} onEdit={() => setEdit(item)} onChange={load} />}
    {edit && (edit.category === ACCOUNT_PASSWORDS ? <AccountEditor item={edit} onClose={() => setEdit(null)} onSaved={(it: any) => { setEdit(null); setCat(ACCOUNT_PASSWORDS); setQ(''); load(); setSel(it.id); }} /> : <VaultEditor item={edit} categories={categories.filter(c => c !== ACCOUNT_PASSWORDS)} onClose={() => setEdit(null)} onSaved={(it: any) => { setEdit(null); load(); setSel(it.id); }} />)}
    {chpw && <ChangePassword onClose={() => setChpw(false)} />}
  </div>;
}

function VaultDetail({ item, onClose, onEdit, onChange }: any) {
  const hide = useStore((s) => s.settings.vault.hideFieldsByDefault); const [shown, setShown] = useState<Record<number, boolean>>({}); const [preview, setPreview] = useState<{ url: string; name: string; mime: string } | null>(null); const [vers, setVers] = useState<any[] | null>(null);
  useEffect(() => { setShown({}); setPreview(null); setVers(null); }, [item.id]);
  const copy = (v: string) => rpc('vault.copy', v).then((s: number) => toast(s ? 'Copied — clipboard clears in ' + s + ' s' : 'Copied'));
  return <aside className="detail-panel" aria-label="Vault item">
    <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}><span className="faint" style={{ fontSize: 12.5 }}>{item.category}</span><div className="grow" />
      <button className="icon-btn" aria-label={item.favorite ? 'Unfavorite' : 'Favorite'} onClick={() => vaultApi.save({ ...item, favorite: !item.favorite }).then(onChange)}><Icon name="Star" size={15} fill={item.favorite ? 'currentColor' : 'none'} /></button>
      <button className="icon-btn" aria-label="Edit" onClick={onEdit}><Icon name="PenLine" size={15} /></button>
      <MenuButton label="More" align="end" items={[{ label: 'Version history', icon: 'History', onClick: () => vaultApi.versions(item.id).then(setVers) }, { sep: true }, { label: 'Delete item', icon: 'Trash2', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Delete “' + item.title + '”?', text: 'This permanently deletes the item and its encrypted attachments. It cannot be undone.', confirm: 'Delete permanently', danger: true })) { await vaultApi.delete(item.id); onClose(); onChange(); } } }]}><Icon name="Ellipsis" size={16} /></MenuButton>
      <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="X" size={16} /></button></div>
    <div style={{ padding: '16px 18px 32px', overflow: 'auto', flex: 1 }}>
      <h2 style={{ fontSize: 18, margin: '0 0 4px', letterSpacing: '-.01em' }}>{item.title}</h2>
      <div className="faint" style={{ fontSize: 12 }}>Updated {ago(item.updated_at)}{item.collection ? ' · ' + item.collection : ''}</div>
      {item.expires_at && <div className={'banner ' + (item.expires_at < Date.now() ? 'err' : item.expires_at < Date.now() + 60 * 864e5 ? 'warn' : '')} style={{ marginTop: 12 }}><Icon name="CalendarClock" size={15} />{item.expires_at < Date.now() ? 'Expired ' : 'Expires '}{fmtDate(item.expires_at, { month: 'long', day: 'numeric', year: 'numeric' })}</div>}
      {item.fields.length > 0 && <><div className="rp-h" style={{ marginTop: 18 }}>Details</div><div className="col" style={{ gap: 6 }}>{item.fields.map((f: any, i: number) => { const masked = f.secret && (item.category === ACCOUNT_PASSWORDS || hide) && !shown[i]; return <div key={i} className="vfield"><span className="faint" style={{ fontSize: 12 }}>{f.label}</span><div className="row"><span className={'grow ellipsis' + (f.secret ? ' mono' : '')} style={{ fontSize: 13.5 }}>{masked ? '••••••••••' : f.value}</span>{f.secret && <button className="icon-btn sm" aria-label={masked ? 'Reveal' : 'Hide'} onClick={() => setShown({ ...shown, [i]: !shown[i] })}><Icon name={masked ? 'Eye' : 'EyeOff'} size={13} /></button>}<button className="icon-btn sm" aria-label={'Copy ' + f.label} onClick={() => copy(f.value)}><Icon name="Copy" size={13} /></button></div></div>; })}</div></>}
      {item.notes && <><div className="rp-h">Notes</div><div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', userSelect: 'text' }}>{item.notes}</div></>}
      <div className="rp-h row">Attachments<div className="grow" /><button className="btn sm ghost" onClick={async () => { const r = await rpc('vault.addFiles', item.id); if (r) { onChange(); toast('Encrypted and added'); } }}><Icon name="Paperclip" size={13} />Add</button></div>
      {item.files.length ? item.files.map((f: any) => <div key={f.id} className="row" style={{ minHeight: 32, fontSize: 13 }}><Icon name={f.mime.startsWith('image/') ? 'Image' : f.mime === 'application/pdf' ? 'FileText' : 'File'} size={14} className="faint" /><span className="grow ellipsis">{f.name}</span><span className="faint tnum" style={{ fontSize: 11.5 }}>{Math.ceil(f.size / 1024)} KB</span>
        {(f.mime.startsWith('image/') || f.mime === 'application/pdf' || f.mime === 'text/plain') && <button className="icon-btn sm" aria-label="Preview" onClick={async () => setPreview({ url: await rpc('vault.previewFile', f.id, f.mime), name: f.name, mime: f.mime })}><Icon name="Eye" size={13} /></button>}
        <button className="icon-btn sm" aria-label="Export decrypted copy" title="Export a decrypted copy" onClick={() => rpc('vault.exportFile', f.id, f.name).then((p) => p && toast('Decrypted copy saved'))}><Icon name="Download" size={13} /></button>
        <button className="icon-btn sm" aria-label="Remove attachment" onClick={async () => { if (await confirmDialog({ title: 'Remove attachment?', confirm: 'Remove', danger: true })) { await vaultApi.removeFile(item.id, f.id); onChange(); } }}><Icon name="X" size={13} /></button></div>) : <div className="faint" style={{ fontSize: 12.5 }}>Files are encrypted before being stored. No unencrypted copy is kept.</div>}
      {item.tags.length > 0 && <><div className="rp-h">Tags</div><div className="row wrap" style={{ gap: 4 }}>{item.tags.map((t: string) => <span key={t} className="chip">#{t}</span>)}</div></>}
      {vers && <><div className="rp-h">Previous versions</div>{vers.length ? vers.map((v) => <div key={v.id} className="row" style={{ minHeight: 30, fontSize: 13 }}><span className="grow tnum">{fmtDate(v.created_at)} · {v.title}</span><button className="btn sm ghost" onClick={() => vaultApi.restoreVersion(item.id, v.id).then(() => { onChange(); toast('Version restored'); })}>Restore</button></div>) : <div className="faint" style={{ fontSize: 12.5 }}>No previous versions.</div>}</>}
    </div>
    {preview && <Modal title={preview.name} onClose={() => setPreview(null)} width={820}>{preview.mime.startsWith('image/') ? <img src={preview.url} style={{ maxWidth: '100%', borderRadius: 6 }} alt={preview.name} /> : preview.mime === 'text/plain' ? <pre style={{ whiteSpace: 'pre-wrap' }}>{atob(preview.url.split(',')[1])}</pre> : <iframe title={preview.name} src={preview.url} style={{ width: '100%', height: '60vh', border: 0 }} />}</Modal>}
  </aside>;
}

function VaultEditor({ item, categories, onClose, onSaved }: any) {
  const [it, setIt] = useState<any>({ ...item, fields: item.fields?.length ? item.fields : [{ label: 'Number', value: '', secret: false }] }); const set = (p: any) => setIt({ ...it, ...p });
  const save = async () => { if (!it.title.trim()) { toast('Give the item a title.', undefined, 'error'); return; } try { onSaved(await vaultApi.save({ ...it, fields: it.fields.filter((f: any) => f.label || f.value) })); } catch (e) { toastError(e); } };
  return <Modal title={item.id ? 'Edit Vault item' : 'New Vault item'} onClose={onClose} width={560} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save encrypted</button></>}>
    <div className="field"><label>Title</label><input className="input" autoFocus value={it.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Passport" /></div>
    <div className="row" style={{ gap: 12 }}><div className="field grow"><label>Category</label><select className="select" value={it.category} onChange={(e) => set({ category: e.target.value })}>{categories.map((c: string) => <option key={c}>{c}</option>)}</select></div><div className="field grow"><label>Collection (optional)</label><input className="input" value={it.collection ?? ''} onChange={(e) => set({ collection: e.target.value })} placeholder="e.g. Family" /></div></div>
    <div className="field"><label>Fields</label>{it.fields.map((f: any, i: number) => <div key={i} className="row" style={{ gap: 6 }}><input className="input" style={{ width: 150 }} placeholder="Label" value={f.label} onChange={(e) => set({ fields: it.fields.map((x: any, j: number) => j === i ? { ...x, label: e.target.value } : x) })} /><input className="input grow" type={f.secret ? 'password' : 'text'} placeholder="Value" value={f.value} onChange={(e) => set({ fields: it.fields.map((x: any, j: number) => j === i ? { ...x, value: e.target.value } : x) })} /><button className={'icon-btn' + (f.secret ? ' on' : '')} title="Mark as sensitive (hidden by default)" aria-label="Sensitive" onClick={() => set({ fields: it.fields.map((x: any, j: number) => j === i ? { ...x, secret: !x.secret } : x) })}><Icon name={f.secret ? 'EyeOff' : 'Eye'} size={14} /></button><button className="icon-btn" aria-label="Remove field" onClick={() => set({ fields: it.fields.filter((_: any, j: number) => j !== i) })}><Icon name="X" size={14} /></button></div>)}
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => set({ fields: [...it.fields, { label: '', value: '', secret: false }] })}><Icon name="Plus" size={13} />Add field</button></div>
    <div className="row" style={{ gap: 12 }}><div className="field grow"><label>Expires</label><input className="input" type="date" value={toInputDate(it.expires_at)} onChange={(e) => set({ expires_at: fromInputDate(e.target.value) })} /></div><div className="field grow"><label>Remind me (days before)</label><input className="input" type="number" min={0} value={it.remind_days ?? 30} onChange={(e) => set({ remind_days: +e.target.value })} /></div></div>
    <div className="field"><label>Tags</label><input className="input" value={(it.tags ?? []).join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="travel, family" /></div>
    <div className="field"><label>Private notes</label><textarea className="textarea" rows={4} value={it.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
    <div className="faint" style={{ fontSize: 12 }}>Add attachments after saving. All fields, notes and metadata are encrypted together.</div>
  </Modal>;
}
// Account logins are stored as encrypted Vault fields, not in a separate password store.
function AccountEditor({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: (item: any) => void }) {
  const value = (label: string) => item.fields?.find((f: any) => f.label === label)?.value ?? '';
  const [title, setTitleValue] = useState(item.title ?? '');
  const [website, setWebsite] = useState(value('Website'));
  const [username, setUsername] = useState(value('Username / email'));
  const [password, setPassword] = useState(value('Password'));
  const [recovery, setRecovery] = useState(value('Recovery codes'));
  const [notes, setNotes] = useState(item.notes ?? '');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const generate = () => {
    // 64 symbols; 6 unbiased random bits per character.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    setPassword(Array.from(crypto.getRandomValues(new Uint8Array(24)), n => alphabet[n & 63]).join(''));
    setReveal(false);
  };
  const save = async () => {
    if (!title.trim() || !password) return;
    setBusy(true);
    const fields = [
      { label: 'Website', value: website.trim(), secret: false },
      { label: 'Username / email', value: username, secret: false },
      { label: 'Password', value: password, secret: true },
      { label: 'Recovery codes', value: recovery, secret: true },
    ];
    const labels = new Set(fields.map(f => f.label));
    try {
      const result = await vaultApi.save({ ...item, category: ACCOUNT_PASSWORDS, title: title.trim(), fields: [...fields.filter(f => f.value), ...(item.fields ?? []).filter((f: any) => !labels.has(f.label))], notes });
      onSaved(result);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return <Modal title={item.id ? 'Edit account' : 'New account password'} sub="Stored locally in your encrypted Vault" onClose={onClose} width={540} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !title.trim() || !password} onClick={save}><Icon name="Lock" size={14} />{busy ? 'Saving…' : 'Save encrypted'}</button></>}>
    <div className="field"><label htmlFor="account-title">Account name</label><input id="account-title" className="input" autoFocus value={title} onChange={e => setTitleValue(e.target.value)} placeholder="Gmail, Instagram, Facebook…" autoComplete="off" /></div>
    <div className="field"><label htmlFor="account-site">Website (optional)</label><input id="account-site" className="input" value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://example.com" autoComplete="off" spellCheck={false} /></div>
    <div className="field"><label htmlFor="account-user">Username or email</label><input id="account-user" className="input" value={username} onChange={e => setUsername(e.target.value)} placeholder="you@example.com" autoComplete="off" spellCheck={false} /></div>
    <div className="field"><label htmlFor="account-password">Password</label><div className="row" style={{gap: 6}}><input id="account-password" className="input grow mono" type={reveal ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" spellCheck={false} /><button className="icon-btn" type="button" aria-label={reveal ? 'Hide password' : 'Reveal password'} onClick={() => setReveal(!reveal)}><Icon name={reveal ? 'EyeOff' : 'Eye'} size={15} /></button><button className="btn" type="button" onClick={generate} title="Generate a random 24-character password">Generate</button></div></div>
    <div className="field"><label htmlFor="account-recovery">Recovery codes (optional)</label><input id="account-recovery" className="input mono" type="password" value={recovery} onChange={e => setRecovery(e.target.value)} autoComplete="off" spellCheck={false} /></div>
    <div className="field"><label htmlFor="account-notes">Private notes</label><textarea id="account-notes" className="textarea" rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></div>
    <div className="faint" style={{fontSize: 12}}><Icon name="Lock" size={12} /> Passwords and recovery codes are masked and encrypted with your Vault.</div>
  </Modal>;
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [c, setC] = useState('');
  return <Modal title="Change master password" onClose={onClose} width={420} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!a || b.length < 8 || b !== c} onClick={async () => { try { if (await rpc('vault.changePassword', a, b)) { toast('Master password changed'); onClose(); } else toast('Current password is not correct.', undefined, 'error'); } catch (e) { toastError(e); } }}>Change password</button></>}>
    <input className="input" type="password" placeholder="Current password" value={a} onChange={(e) => setA(e.target.value)} autoFocus /><input className="input" type="password" placeholder="New password (8+ characters)" value={b} onChange={(e) => setB(e.target.value)} /><input className="input" type="password" placeholder="Confirm new password" value={c} onChange={(e) => setC(e.target.value)} />
    <div className="faint" style={{ fontSize: 12 }}>Your existing recovery key keeps working.</div></Modal>;
}
