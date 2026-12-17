import { useEffect, useMemo, useState } from 'react';
import { icons } from 'lucide-react';
import { Icon, Popover } from '../ui';
import { ws } from '../api';
const ALL = Object.keys(icons);
const COLORS = [null, '#315DE4', '#2F8F5B', '#C2453D', '#C99A1A', '#7A4FC4', '#1F8FB3', '#C46A1F', '#B8527A', '#66686C'];
export function IconPicker({ anchor, onClose, onPick, onRemove, onReset, current, color }: { anchor: HTMLElement; onClose: () => void; onPick: (icon: string, color: string | null) => void; onRemove: () => void; onReset?: () => void; current?: string | null; color?: string | null }) {
  const [q, setQ] = useState(''); const [col, setCol] = useState<string | null>(color ?? null); const [recent, setRecent] = useState<string[]>([]); const [fav, setFav] = useState<string[]>([]); const [custom, setCustom] = useState<{ id: string; name: string; data: string }[]>([]);
  useEffect(() => { ws.kvGet('icons.recent', []).then(setRecent); ws.kvGet('icons.favorites', []).then(setFav); ws.kvGet('icons.custom', []).then(setCustom); }, []);
  const list = useMemo(() => { const t = q.trim().toLowerCase().replace(/\s+/g, ''); return (t ? ALL.filter((n) => n.toLowerCase().includes(t)) : ALL).slice(0, 320); }, [q]);
  const pick = (n: string) => { const r = [n, ...recent.filter((x) => x !== n)].slice(0, 16); ws.kvSet('icons.recent', r); onPick(n, col); onClose(); };
  const toggleFav = (n: string) => { const f = fav.includes(n) ? fav.filter((x) => x !== n) : [n, ...fav].slice(0, 24); setFav(f); ws.kvSet('icons.favorites', f); };
  const upload = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/svg+xml,image/webp'; i.onchange = () => { const f = i.files?.[0]; if (!f || f.size > 512 * 1024) return; const r = new FileReader(); r.onload = () => { const c = [{ id: String(Date.now()), name: f.name, data: String(r.result) }, ...custom].slice(0, 30); setCustom(c); ws.kvSet('icons.custom', c); }; r.readAsDataURL(f); }; i.click(); };
  const Grid = ({ names }: { names: string[] }) => <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 2 }}>{names.map((n) => <button key={n} className={'icon-btn' + (n === current ? ' on' : '')} title={n.replace(/([a-z])([A-Z])/g, '$1 $2') + ' — right-click to favorite'} onClick={() => pick(n)} onContextMenu={(e) => { e.preventDefault(); toggleFav(n); }} style={{ color: col ?? undefined }}><Icon name={n} size={17} /></button>)}</div>;
  return <Popover anchor={anchor} onClose={onClose} width={348}>
    <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="row"><input className="input" autoFocus placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} />
        {onReset && <button className="btn sm ghost" onClick={() => { onReset(); onClose(); }} title="Let Orsen Folio choose automatically">Auto</button>}
        <button className="btn sm ghost" onClick={() => { onRemove(); onClose(); }}>Remove</button></div>
      <div className="row" style={{ gap: 4 }}>{COLORS.map((c) => <button key={String(c)} onClick={() => setCol(c)} aria-label={c ?? 'Default color'} style={{ width: 18, height: 18, borderRadius: 9, border: col === c ? '2px solid var(--text)' : '1px solid var(--border)', background: c ?? 'var(--text-2)', padding: 0 }} />)}</div>
      {!q && fav.length > 0 && <><div className="menu-h" style={{ padding: '2px 2px' }}>Favorites</div><Grid names={fav} /></>}
      {!q && recent.length > 0 && <><div className="menu-h" style={{ padding: '2px 2px' }}>Recent</div><Grid names={recent.slice(0, 10)} /></>}
      {!q && <><div className="menu-h row" style={{ padding: '2px 2px' }}>Custom<button className="btn sm ghost" style={{ marginLeft: 'auto', height: 22 }} onClick={upload}>Upload…</button></div>
        {custom.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 2 }}>{custom.map((c) => <button key={c.id} className="icon-btn" title={c.name} onClick={() => { onPick(c.data, null); onClose(); }}><img src={c.data} width={17} height={17} style={{ borderRadius: 3, objectFit: 'cover' }} alt="" /></button>)}</div>}</>}
      <div className="menu-h" style={{ padding: '2px 2px' }}>{q ? list.length + ' results' : 'All icons'}</div>
      <div style={{ maxHeight: 220, overflow: 'auto' }}><Grid names={list} /></div>
    </div>
  </Popover>;
}
