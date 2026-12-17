import { useEffect, useMemo, useState } from 'react';
import { useStore, useAsync, go, bump, toastError, saveSettings, Route } from '../store';
import { ws, J } from '../api';
import { Icon, PageIcon, Empty } from '../ui';
import { ago, fmtDate, fmtTime } from '../format';
import { AiPanel } from '../modules/Ai';

export function RightPanel({ route }: { route: Route }) {
  const aiOn = useStore((s) => s.settings.ai.enabled); const width = 300;
  const tabs = route.view === 'page' ? ['Properties', 'Outline', 'Backlinks', 'Comments', 'Activity', 'Related', ...(aiOn ? ['AI'] : [])] : ['Details', 'Related', ...(aiOn ? ['AI'] : [])];
  const [tab, setTab] = useState(() => localStorage.getItem('rp.tab.' + route.view) || tabs[0]);
  const cur = tabs.includes(tab) ? tab : tabs[0];
  const pick = (t: string) => { setTab(t); localStorage.setItem('rp.tab.' + route.view, t); };
  return <aside className="right-panel" style={{ ['--rpw' as any]: width + 'px' }} aria-label="Details panel">
    <div className="rp-tabs" role="tablist">{tabs.map((t) => <button key={t} role="tab" aria-selected={cur === t} className={'btn sm ' + (cur === t ? '' : 'ghost')} style={cur === t ? { background: 'var(--surface)', boxShadow: 'none', borderColor: 'transparent' } : { padding: '0 8px' }} onClick={() => pick(t)}>{t === 'AI' ? <Icon name="Sparkles" size={13} /> : null}{t}</button>)}</div>
    <div className="rp-body">
      {route.view === 'page' && route.id && <PagePanel id={route.id} tab={cur} />}
      {route.view === 'meeting' && route.id && <MeetingPanel id={route.id} tab={cur} />}
    </div>
  </aside>;
}

function PagePanel({ id, tab }: { id: string; tab: string }) {
  const [p] = useAsync(() => ws.getPage(id), [id]);
  if (!p) return null;
  if (tab === 'Properties') return <Props p={p} />;
  if (tab === 'Outline') return <Outline html={p.content} />;
  if (tab === 'Backlinks') return <Backlinks id={id} />;
  if (tab === 'Comments') return <Comments id={id} />;
  if (tab === 'Activity') return <Activity id={id} p={p} />;
  if (tab === 'Related') return <Related id={id} />;
  if (tab === 'AI') return <AiPanel context={{ kind: 'page', id, title: p.title, text: p.text }} />;
  return null;
}

function Props({ p }: { p: any }) {
  const words = (p.text || '').split(/\s+/).filter(Boolean).length; const tags: string[] = J(p.tags, []); const [t, setT] = useState('');
  const save = async (patch: any) => { try { await ws.updatePage(p.id, patch); bump(); } catch (e) { toastError(e); } };
  return <div className="col" style={{ gap: 2 }}>
    <div className="prop-grid">
      <div className="k"><Icon name="Clock" size={14} />Created</div><div className="tnum">{fmtDate(p.created_at, { dateStyle: 'medium' } as any)}</div>
      <div className="k"><Icon name="History" size={14} />Edited</div><div className="tnum">{ago(p.updated_at)}</div>
      <div className="k"><Icon name="Type" size={14} />Words</div><div className="tnum">{words.toLocaleString()} · {Math.max(1, Math.round(words / 230))} min read</div>
      <div className="k"><Icon name="Star" size={14} />Favorite</div><div><button className="btn sm ghost" style={{ paddingLeft: 0 }} onClick={() => save({ favorite: p.favorite ? 0 : 1 })}>{p.favorite ? 'Yes' : 'No'}</button></div>
      <div className="k"><Icon name="Pin" size={14} />Pinned to Home</div><div><button className="btn sm ghost" style={{ paddingLeft: 0 }} onClick={() => save({ pinned: p.pinned ? 0 : 1 })}>{p.pinned ? 'Yes' : 'No'}</button></div>
      <div className="k"><Icon name="Sparkle" size={14} />Icon</div><div className="muted">{p.icon_manual ? 'Chosen manually' : p.icon ? 'Automatic' : 'None'}</div>
    </div>
    <div className="rp-h">Tags</div>
    <div className="row wrap" style={{ gap: 4 }}>{tags.map((x) => <span key={x} className="chip">#{x}<button className="icon-btn sm" style={{ width: 14, height: 14 }} aria-label={'Remove tag ' + x} onClick={() => save({ tags: JSON.stringify(tags.filter((y) => y !== x)) })}><Icon name="X" size={10} /></button></span>)}
      <input className="input bare" style={{ width: 100, fontSize: 12.5 }} placeholder="Add tag…" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && t.trim()) { save({ tags: JSON.stringify([...new Set([...tags, t.trim().replace(/^#/, '')])]) }); setT(''); } }} /></div>
  </div>;
}

function Outline({ html }: { html: string }) {
  const hs = useMemo(() => { const d = new DOMParser().parseFromString(html, 'text/html'); return [...d.querySelectorAll('h1,h2,h3')].map((h, i) => ({ i, level: +h.tagName[1], text: h.textContent || '' })); }, [html]);
  if (!hs.length) return <Empty icon="ListTree" title="No headings yet" text="Add headings to see an outline of this page." />;
  return <div className="col">{hs.map((h) => <button key={h.i} className="nav-item" style={{ paddingLeft: 8 + (h.level - 1) * 14, height: 28 }} onClick={() => { const el = document.querySelectorAll('.ProseMirror h1, .ProseMirror h2, .ProseMirror h3')[h.i] as HTMLElement; el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span className="ellipsis">{h.text || 'Untitled heading'}</span></button>)}</div>;
}
function Backlinks({ id }: { id: string }) {
  const [b] = useAsync(() => ws.backlinks(id), [id]);
  if (!b) return null; if (!b.length) return <Empty icon="Link2" title="No backlinks" text="Pages that mention this page with @ will appear here." />;
  return <div className="col">{b.map((x: any) => <button key={x.id} className="nav-item" onClick={() => go({ view: 'page', id: x.id })}><PageIcon icon={x.icon} size={15} /><span className="ellipsis">{x.title || 'Untitled'}</span></button>)}</div>;
}
function Comments({ id }: { id: string }) {
  const [c, , reload] = useAsync(() => ws.comments(id), [id]); const [v, setV] = useState('');
  const add = async () => { if (!v.trim()) return; await ws.addComment(id, v.trim()); setV(''); reload(); };
  return <div className="col" style={{ gap: 10 }}>
    {(c ?? []).map((x: any) => <div key={x.id} className="card" style={{ padding: '10px 12px' }}><div className="row"><span className="faint" style={{ fontSize: 12 }}>{ago(x.created_at)}</span><div className="grow" /><button className="icon-btn sm" aria-label="Delete comment" onClick={() => ws.deleteComment(x.id).then(reload)}><Icon name="Trash2" size={12} /></button></div><div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{x.body}</div></div>)}
    {!(c ?? []).length && <div className="faint" style={{ fontSize: 13 }}>Notes to yourself about this page. Comments stay on this device.</div>}
    <textarea className="textarea" placeholder="Write a comment…" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }} />
    <div className="row"><div className="grow" /><button className="btn sm primary" disabled={!v.trim()} onClick={add}>Comment</button></div>
  </div>;
}
function Activity({ id, p }: { id: string; p: any }) {
  const [a] = useAsync(() => ws.activity(id), [id]); const [v] = useAsync(() => ws.versions(id), [id]);
  return <div className="col">
    <div className="rp-h">Versions</div>
    {(v ?? []).length ? (v ?? []).slice(0, 12).map((x: any) => <div key={x.id} className="row" style={{ height: 30, fontSize: 13 }}><Icon name="History" size={13} className="faint" /><span className="tnum">{fmtDate(x.created_at)} {fmtTime(x.created_at)}</span><div className="grow" /><button className="btn sm ghost" onClick={async () => { await ws.restoreVersion(id, x.id); bump(); }}>Restore</button></div>) : <div className="faint" style={{ fontSize: 13 }}>Versions are saved automatically as you edit.</div>}
    <div className="rp-h">Activity</div>
    {[...(a ?? [])].map((x: any, i: number) => <div key={i} className="row" style={{ height: 26, fontSize: 13 }}><span className="dot" /><span className="grow">{x.action[0].toUpperCase() + x.action.slice(1)}</span><span className="faint tnum">{ago(x.at)}</span></div>)}
    <div className="row" style={{ height: 26, fontSize: 13 }}><span className="dot" /><span className="grow">Last edited</span><span className="faint tnum">{ago(p.updated_at)}</span></div>
  </div>;
}
function Related({ id }: { id: string }) {
  const [r] = useAsync(() => ws.related(id), [id]);
  if (!r) return null; if (!r.length) return <Empty icon="Network" title="Nothing related yet" text="Pages, meetings and tasks with similar titles will appear here." />;
  const view = (k: string) => k === 'meeting' ? 'meeting' : k === 'task' ? 'tasks' : k === 'database' ? 'database' : 'page';
  return <div className="col">{r.map((x: any) => <button key={x.id} className="nav-item" onClick={() => go({ view: view(x.kind) as any, id: x.id })}><Icon name={x.kind === 'meeting' ? 'Mic' : x.kind === 'task' ? 'CircleCheck' : 'FileText'} size={15} className="ico" /><span className="ellipsis grow">{x.title || 'Untitled'}</span><span className="faint" style={{ fontSize: 11.5 }}>{x.kind}</span></button>)}</div>;
}
function MeetingPanel({ id, tab }: { id: string; tab: string }) {
  const [m] = useAsync(() => ws.getMeeting(id), [id]); const [t] = useAsync(() => ws.meetingTasks(id), [id]); const [r] = useAsync(() => ws.recordings(id), [id]);
  if (!m) return null;
  if (tab === 'AI') return <AiPanel context={{ kind: 'meeting', id, title: m.title, text: m.agenda + '\n' + m.notes_text }} />;
  if (tab === 'Related') return <div className="faint" style={{ fontSize: 13 }}>{(t ?? []).length} linked task(s). Open them from the action items list.</div>;
  return <div className="prop-grid">
    <div className="k"><Icon name="Calendar" size={14} />When</div><div className="tnum">{fmtDate(m.starts_at, { weekday: 'short', month: 'short', day: 'numeric' })}, {fmtTime(m.starts_at)}</div>
    <div className="k"><Icon name="Timer" size={14} />Duration</div><div>{m.duration_min} min</div>
    <div className="k"><Icon name="Users" size={14} />People</div><div>{J(m.participants, []).length || '—'}</div>
    <div className="k"><Icon name="CircleCheck" size={14} />Action items</div><div>{(t ?? []).filter((x: any) => x.status === 'done').length}/{(t ?? []).length} done</div>
    <div className="k"><Icon name="AudioLines" size={14} />Recordings</div><div>{(r ?? []).length}</div>
    <div className="k"><Icon name="Gavel" size={14} />Decisions</div><div>{J(m.decisions, []).length}</div>
  </div>;
}
