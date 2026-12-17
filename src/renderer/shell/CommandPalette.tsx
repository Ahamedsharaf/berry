import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, setState, go, saveSettings, toast, bump, getState } from '../store';
import { ws, rpc } from '../api';
import { Icon, Kbd } from '../ui';
import { createAndOpen } from '../actions';
import { mod } from '../format';

type Item = { id: string; group: string; title: string; icon: string; sub?: string; snippet?: string; run: () => void; hint?: string };
const FILTERS = [{ k: 'all', l: 'All' }, { k: 'page', l: 'Pages' }, { k: 'meeting', l: 'Meetings' }, { k: 'task', l: 'Tasks' }, { k: 'event', l: 'Calendar' }, { k: 'database', l: 'Databases' }, { k: 'record', l: 'Records' }, { k: 'file', l: 'Files' }, { k: 'project', l: 'Projects' }];

function fuzzy(q: string, s: string) { q = q.toLowerCase(); s = s.toLowerCase(); if (s.includes(q)) return 100 - s.indexOf(q); let i = 0, score = 0; for (const c of s) { if (c === q[i]) { i++; score++; } } return i === q.length ? score : -1; }

export function CommandPalette() {
  const open = useStore((s) => s.palette); const [q, setQ] = useState(''); const [f, setF] = useState('all'); const [res, setRes] = useState<any[]>([]); const [sel, setSel] = useState(0); const [recent, setRecent] = useState<any[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => { setState({ palette: false }); setQ(''); setF('all'); };
  useEffect(() => { if (open) { ws.listPages({ limit: 6 }).then(setRecent); } }, [open]);
  useEffect(() => { if (!open) return; const t = setTimeout(async () => { if (!q.trim()) { setRes([]); return; } try { setRes(await ws.search(q, { kinds: f === 'all' ? undefined : [f], limit: 40 })); } catch { setRes([]); } }, 60); return () => clearTimeout(t); }, [q, f, open]);
  const commands: Item[] = useMemo(() => [
    { id: 'c-page', group: 'Actions', title: 'New page', icon: 'FilePlus', hint: mod() + ' N', run: () => createAndOpen('page') },
    { id: 'c-meet', group: 'Actions', title: 'Start a meeting', icon: 'Mic', run: () => createAndOpen('meeting') },
    { id: 'c-task', group: 'Actions', title: 'Quick capture', icon: 'Zap', hint: mod() + ' ⇧ Space', run: () => setState({ quick: true }) },
    { id: 'c-db', group: 'Actions', title: 'New database', icon: 'Table2', run: () => createAndOpen('database') },
    { id: 'c-canvas', group: 'Actions', title: 'New canvas', icon: 'Shapes', run: () => createAndOpen('canvas') },
    { id: 'c-lock', group: 'Actions', title: 'Lock Vault', icon: 'Lock', hint: mod() + ' ⇧ L', run: () => { rpc('vault.lock'); toast('Vault locked'); } },
    { id: 'c-backup', group: 'Actions', title: 'Back up now', icon: 'CloudUpload', run: () => rpc('backup.run') },
    { id: 'c-import', group: 'Actions', title: 'Import Markdown files…', icon: 'FileDown', run: () => rpc('import.markdown').then((r: any[]) => { bump(); if (r.length) toast('Imported ' + r.length + ' page(s)'); }) },
    { id: 'c-theme', group: 'Actions', title: 'Toggle dark mode', icon: 'Moon', run: () => saveSettings({ appearance: { theme: getState().dark ? 'light' : 'dark' } }) },
    { id: 'c-focus', group: 'Actions', title: 'Toggle focus mode', icon: 'Maximize2', hint: mod() + ' ⇧ F', run: () => setState({ focus: !getState().focus }) },
    ...([['home', 'Home', 'House'], ['notes', 'Notes', 'NotebookPen'], ['meetings', 'Meetings', 'Mic'], ['tasks', 'Tasks', 'CircleCheck'], ['calendar', 'Calendar', 'Calendar'], ['vault', 'Vault', 'LockKeyhole'], ['databases', 'Databases', 'Table2'], ['canvas', 'Canvas', 'Shapes'], ['files', 'Files', 'Folder'], ['templates', 'Templates', 'LayoutTemplate'], ['archive', 'Archive', 'Archive'], ['trash', 'Trash', 'Trash2'], ['settings', 'Settings', 'Settings']] as const).map(([v, l, i]) => ({ id: 'g-' + v, group: 'Go to', title: l, icon: i, run: () => go({ view: v as any }) })),
  ], []);
  const viewOf = (k: string) => ({ page: 'page', note: 'page', meeting: 'meeting', task: 'tasks', event: 'calendar', database: 'database', record: 'databases', file: 'files', project: 'tasks' } as any)[k] ?? 'page';
  const iconOf = (k: string) => ({ page: 'FileText', meeting: 'Mic', task: 'CircleCheck', event: 'Calendar', database: 'Table2', record: 'Rows3', file: 'File', project: 'Layers' } as any)[k] ?? 'FileText';
  const items: Item[] = useMemo(() => {
    const t = q.trim();
    if (!t) return [...recent.map((p: any) => ({ id: p.id, group: 'Recent', title: p.title || 'Untitled', icon: p.icon || 'FileText', run: () => go({ view: 'page', id: p.id }) })), ...commands.filter((c) => c.group === 'Actions').slice(0, 6)];
    const cmd = f === 'all' ? commands.map((c) => ({ c, s: fuzzy(t, c.title) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.c) : [];
    const found: Item[] = res.map((r: any) => ({ id: r.kind + r.id, group: 'Results', title: r.title, icon: iconOf(r.kind), sub: r.kind, snippet: r.snippet, run: () => r.kind === 'task' ? go({ view: 'tasks', sub: 'task', id: r.id }) : r.kind === 'event' ? go({ view: 'calendar' }) : r.kind === 'project' ? go({ view: 'tasks', sub: 'project', id: r.id }) : go({ view: viewOf(r.kind), id: r.kind === 'record' || r.kind === 'file' ? undefined : r.id }) }));
    return [...found, ...cmd, { id: 'create', group: 'Create', title: 'Create page “' + t + '”', icon: 'FilePlus', run: () => createAndOpen('page', { title: t }) }];
  }, [q, res, recent, f]);
  useEffect(() => setSel(0), [q, f]);
  useEffect(() => { listRef.current?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  if (!open) return null;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = items[sel]; if (it) { close(); it.run(); } } else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') { e.preventDefault(); const i = FILTERS.findIndex((x) => x.k === f); setF(FILTERS[(i + (e.shiftKey ? -1 : 1) + FILTERS.length) % FILTERS.length].k); }
  };
  let lastGroup = '';
  const hl = (s: string) => s.split(/(\u0002[^\u0003]*\u0003)/).map((p, i) => p.startsWith('\u0002') ? <mark key={i} style={{ background: 'var(--mark)', color: 'inherit', borderRadius: 2 }}>{p.slice(1, -1)}</mark> : <React.Fragment key={i}>{p}</React.Fragment>);
  return <div className="modal-back" style={{ paddingTop: '10vh' }} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div className="modal" style={{ width: 'min(640px, 94vw)', maxHeight: '64vh' }} role="dialog" aria-label="Search and commands">
      <div className="row" style={{ padding: '14px 16px 10px', gap: 10 }}><Icon name="Search" size={17} className="faint" />
        <input className="input bare" style={{ fontSize: 15.5 }} autoFocus placeholder="Search pages, meetings, tasks, or type a command" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} aria-label="Search" /></div>
      <div className="row" style={{ padding: '0 14px 10px', gap: 4, borderBottom: '1px solid var(--border)', overflowX: 'auto' }}>{FILTERS.map((x) => <button key={x.k} className={'chip' + (f === x.k ? ' accent' : '')} style={{ border: 0 }} onClick={() => setF(x.k)}>{x.l}</button>)}</div>
      <div ref={listRef} style={{ overflow: 'auto', padding: 6, flex: 1 }} role="listbox">
        {items.map((it, i) => { const head = it.group !== lastGroup ? (lastGroup = it.group) : null; return <React.Fragment key={it.id + i}>
          {head && <div className="menu-h">{head}</div>}
          <button role="option" aria-selected={i === sel} className={'menu-item' + (i === sel ? ' sel' : '')} style={{ height: it.snippet ? 'auto' : 34, padding: it.snippet ? '7px 8px' : undefined, alignItems: it.snippet ? 'flex-start' : 'center' }} onMouseMove={() => setSel(i)} onClick={() => { close(); it.run(); }}>
            <span className="ico" style={{ marginTop: it.snippet ? 1 : 0 }}><Icon name={it.icon} size={15} /></span>
            <span className="col grow" style={{ minWidth: 0 }}><span className="ellipsis">{it.title}</span>{it.snippet && <span className="faint ellipsis" style={{ fontSize: 12.5, marginTop: 2 }}>{hl(it.snippet)}</span>}</span>
            {it.sub && <span className="hint" style={{ textTransform: 'capitalize' }}>{it.sub}</span>}{it.hint && <span className="hint">{it.hint}</span>}
          </button></React.Fragment>; })}
        {q.trim() && !res.length && <div className="faint" style={{ padding: '10px 10px 4px', fontSize: 12.5 }}>No matching content. The Vault is never included in search.</div>}
      </div>
      <div className="row faint" style={{ padding: '8px 14px', borderTop: '1px solid var(--border)', fontSize: 12, gap: 14 }}><span className="row" style={{ gap: 4 }}><Kbd k="↑↓" />navigate</span><span className="row" style={{ gap: 4 }}><Kbd k="↵" />open</span><span className="row" style={{ gap: 4 }}><Kbd k="Tab" />filter</span><span className="row" style={{ gap: 4 }}><Kbd k="Esc" />close</span></div>
    </div>
  </div>;
}
