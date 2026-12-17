import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, useAsync, go, bump, toast, toastError, setTitle, useDebounced, setState } from '../store';
import { ws, rpc, J } from '../api';
import { Icon, PageIcon, Empty, MenuButton, Modal, VirtualList, Seg, promptDialog, useMenu } from '../ui';
import { ago, fmtDate, fmtTime, mod } from '../format';
import { FolioEditor, EditorHandle } from '../editor/Editor';
import { IconPicker } from '../shell/IconPicker';
import { createAndOpen } from '../actions';

export function NotesList() {
  const [sort, setSort] = useState<'updated' | 'created' | 'title'>(() => (localStorage.getItem('notes.sort') as any) || 'updated'); const [q, setQ] = useState('');
  const [pages, loading] = useAsync(() => ws.listPages({ kind: 'note', limit: 20000 }), []);
  const [hits, setHits] = useState<any[] | null>(null);
  useEffect(() => { if (!q.trim()) { setHits(null); return; } const t = setTimeout(() => ws.search(q, { kinds: ['page'], limit: 500 }).then(setHits), 80); return () => clearTimeout(t); }, [q]);
  const menu = useMenu();
  const list = useMemo(() => { let l = [...(pages ?? [])]; if (hits) { const ids = new Map(hits.map((h, i) => [h.id, i])); l = l.filter((p) => ids.has(p.id)).sort((a, b) => ids.get(a.id)! - ids.get(b.id)!); } else if (sort === 'title') l.sort((a, b) => (a.title || 'Untitled').localeCompare(b.title || 'Untitled')); else if (sort === 'created') l.sort((a, b) => b.created_at - a.created_at); return l; }, [pages, sort, hits]);
  setTitle('notes:', { title: 'Notes', icon: 'NotebookPen' });
  return <div className="page" style={{ paddingBottom: 0, height: '100%', display: 'flex', flexDirection: 'column' }}>
    <div className="page-h"><div className="grow"><h1 className="page-title">Notes</h1><div className="page-sub tnum">{(pages ?? []).length.toLocaleString()} pages</div></div>
      <button className="btn" onClick={() => rpc('import.markdown').then((r: any[]) => { if (r.length) { bump(); toast('Imported ' + r.length + ' page(s)'); } }).catch(toastError)}><Icon name="FileDown" size={14} />Import Markdown</button>
      <button className="btn primary" onClick={() => createAndOpen('page')}><Icon name="Plus" size={14} />New page</button></div>
    <div className="row" style={{ marginBottom: 8 }}>
      <div className="row grow" style={{ maxWidth: 360, position: 'relative' }}><Icon name="Search" size={14} className="faint" style={{ position: 'absolute', left: 10 }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Filter pages" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="grow" /><Seg value={sort} onChange={(v) => { setSort(v); localStorage.setItem('notes.sort', v); }} options={[{ value: 'updated', label: 'Last edited' }, { value: 'created', label: 'Created' }, { value: 'title', label: 'Title' }]} />
    </div>
    {loading && !pages ? <div className="col" style={{ gap: 10, padding: 12 }}>{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ width: (90 - i * 12) + '%' }} />)}</div> :
      !list.length ? (q ? <Empty icon="SearchX" title="No pages match" text="Try a different word." /> : <Empty icon="NotebookPen" title="No pages yet" text="Pages hold your notes, documents and ideas." action={<button className="btn primary" onClick={() => createAndOpen('page')}>Create your first page</button>} />) :
      <VirtualList items={list} rowHeight={58} style={{ flex: 1, margin: '0 -10px', paddingBottom: 24 }} render={(p: any) =>
        <button className="list-row" style={{ height: 54, alignItems: 'flex-start', paddingTop: 9 }} onClick={(e) => go({ view: 'page', id: p.id }, { newTab: e.ctrlKey || e.metaKey })} onContextMenu={(e) => menu(e, [{ label: 'Open in new tab', icon: 'PanelTop', onClick: () => go({ view: 'page', id: p.id }, { newTab: true }) }, { label: p.favorite ? 'Remove from favorites' : 'Add to favorites', icon: 'Star', onClick: () => ws.updatePage(p.id, { favorite: p.favorite ? 0 : 1 }).then(bump) }, { label: 'Duplicate', icon: 'Copy', onClick: () => ws.duplicatePage(p.id).then(bump) }, { sep: true }, { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: () => ws.trashPage(p.id).then(() => { bump(); toast('Moved to Trash', { label: 'Undo', run: () => ws.restore('page', p.id).then(bump) }); }) }])}>
          <PageIcon icon={p.icon} color={p.icon_color} size={16} />
          <span className="col grow" style={{ minWidth: 0, gap: 2 }}><span className="ellipsis" style={{ fontWeight: 520 }}>{p.title || 'Untitled'}</span><span className="faint ellipsis" style={{ fontSize: 12.5 }}>{p.text?.replace(/\n/g, ' ') || 'Empty page'}</span></span>
          {p.favorite ? <Icon name="Star" size={13} className="faint" /> : null}<span className="faint tnum" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{ago(p.updated_at)}</span>
        </button>} />}
  </div>;
}

export function PageView({ id, isNew }: { id: string; isNew?: boolean }) {
  const settings = useStore((s) => s.settings); const [page, setPage] = useState<any>(null); const [missing, setMissing] = useState(false);
  const [words, setWords] = useState(0); const [iconAnchor, setIconAnchor] = useState<HTMLElement | null>(null); const [history, setHistory] = useState(false); const [draft, setDraft] = useState<string | null>(null);
  const edRef = useRef<EditorHandle>(null); const titleRef = useRef<HTMLTextAreaElement>(null); const pending = useRef<any>({});
  useEffect(() => { let ok = true; ws.getPage(id).then((p: any) => { if (!ok) return; if (!p || p.deleted_at) { setMissing(true); return; } setPage(p); setWords((p.text || '').split(/\s+/).filter(Boolean).length);
    const d = localStorage.getItem('draft:' + id); if (d) { try { const o = JSON.parse(d); if (o.at > p.updated_at + 1500 && o.html !== p.content) setDraft(o.html); else localStorage.removeItem('draft:' + id); } catch { localStorage.removeItem('draft:' + id); } }
    ws.pageTree().then((tree: any[]) => { const m = new Map(tree.map((x) => [x.id, x])); const chain: any[] = []; let cur = m.get(p.parent_id); while (cur && chain.length < 6) { chain.unshift({ id: cur.id, title: cur.title }); cur = m.get(cur.parent_id); } setTitle('crumbs:page:' + id, { title: '', list: chain } as any); }); }).catch(toastError); return () => { ok = false; }; }, [id]);
  useEffect(() => { if (page) setTitle('page:' + id, { title: page.title || 'Untitled', icon: page.icon, color: page.icon_color }); }, [page?.title, page?.icon]);
  useEffect(() => { if (page && isNew) setTimeout(() => titleRef.current?.focus(), 30); }, [!!page]);
  useEffect(() => { const t = titleRef.current; if (t) { t.style.height = '0'; t.style.height = t.scrollHeight + 'px'; } }, [page?.title]);
  const flush = useDebounced(async () => { const patch = pending.current; pending.current = {}; if (!Object.keys(patch).length) return; try { const p = await ws.updatePage(id, patch); localStorage.removeItem('draft:' + id); setPage((cur: any) => ({ ...cur, icon: p.icon, icon_color: p.icon_color, icon_manual: p.icon_manual, updated_at: p.updated_at })); if (patch.title !== undefined) bump(); } catch (e) { toastError(e); } }, 450);
  useEffect(() => () => { const patch = pending.current; if (Object.keys(patch).length) ws.updatePage(id, patch).catch(() => {}); }, [id]);
  if (missing) return <Empty icon="FileQuestion" title="This page isn’t available" text="It may have been moved to the Trash." action={<button className="btn" onClick={() => go({ view: 'trash' })}>Open Trash</button>} />;
  if (!page) return <div className="doc-page"><div className="skeleton" style={{ width: 280, height: 30, marginTop: 60 }} /><div className="skeleton" style={{ width: '70%', marginTop: 24 }} /><div className="skeleton" style={{ width: '60%', marginTop: 12 }} /></div>;
  const onContent = (html: string, w: number) => { pending.current.content = html; setWords(w); localStorage.setItem('draft:' + id, JSON.stringify({ at: Date.now(), html })); flush(); };
  const exp = (f: 'md' | 'html' | 'pdf') => { const patch = pending.current; pending.current = {}; Promise.resolve(Object.keys(patch).length ? ws.updatePage(id, patch) : null).then(() => rpc('export.page', id, f)).then((p) => p && toast('Exported to ' + p.split(/[\\/]/).pop())).catch(toastError); };
  return <div className="doc-page" data-width={settings.editor.docWidth}>
    {draft && <div className="banner warn" style={{ marginBottom: 16 }}><Icon name="LifeBuoy" size={15} />Unsaved changes from an interrupted session were found.<div className="grow" /><button className="btn sm" onClick={() => { edRef.current?.editor?.commands.setContent(draft, true); setDraft(null); }}>Restore</button><button className="btn sm ghost" onClick={() => { localStorage.removeItem('draft:' + id); setDraft(null); }}>Discard</button></div>}
    <div className="doc-head">
      <div className="row doc-tools">
        <button className="btn sm ghost" onClick={(e) => setIconAnchor(e.currentTarget)}>{page.icon ? <PageIcon icon={page.icon} color={page.icon_color} size={15} /> : <Icon name="SmilePlus" size={14} />}{page.icon ? 'Change icon' : 'Add icon'}</button>
        <div className="grow" />
        <MenuButton label="Page options" align="end" items={[
          { label: page.favorite ? 'Remove from favorites' : 'Add to favorites', icon: 'Star', onClick: () => ws.updatePage(id, { favorite: page.favorite ? 0 : 1 }).then((p: any) => { setPage(p); bump(); }) },
          { label: page.pinned ? 'Unpin from Home' : 'Pin to Home', icon: 'Pin', onClick: () => ws.updatePage(id, { pinned: page.pinned ? 0 : 1 }).then((p: any) => { setPage(p); bump(); }) },
          { label: 'Find and replace', icon: 'Search', hint: mod() + ' F', onClick: () => edRef.current?.openFind() },
          { label: 'Version history', icon: 'History', onClick: () => setHistory(true) },
          { sep: true }, { header: 'Export' },
          { label: 'Markdown (.md)', icon: 'FileCode', onClick: () => exp('md') }, { label: 'Web page (.html)', icon: 'Globe', onClick: () => exp('html') }, { label: 'PDF document', icon: 'FileText', onClick: () => exp('pdf') },
          { sep: true },
          { label: 'Copy page link', icon: 'Link', onClick: () => { rpc('clipboard.writeText', 'orsenfolio://page/' + id); toast('Link copied'); } },
          { label: 'Open in new window', icon: 'AppWindow', onClick: () => rpc('window.newWindow', 'page/' + id) },
          { label: 'Duplicate', icon: 'Copy', onClick: () => ws.duplicatePage(id).then((d: any) => { bump(); go({ view: 'page', id: d.id }); }) },
          { label: 'Save as template', icon: 'LayoutTemplate', onClick: async () => { const n = await promptDialog({ title: 'Save as template', input: page.title || 'My template', confirm: 'Save' }); if (n) { await ws.saveTemplate({ name: n, content: edRef.current?.editor?.getHTML() ?? page.content, icon: page.icon }); toast('Template saved'); } } },
          { label: 'Archive', icon: 'Archive', onClick: () => ws.updatePage(id, { archived: 1 }).then(() => { bump(); go({ view: 'notes' }); toast('Archived'); }) },
          { sep: true },
          { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: () => ws.trashPage(id).then(() => { bump(); go({ view: 'notes' }, { replace: true }); toast('Moved to Trash', { label: 'Undo', run: () => ws.restore('page', id).then(bump) }); }) },
        ]}><Icon name="Ellipsis" size={16} /></MenuButton>
      </div>
      <textarea ref={titleRef} className="doc-title" rows={1} placeholder="Untitled" value={page.title} aria-label="Page title" spellCheck={settings.editor.spellcheck}
        onChange={(e) => { setPage({ ...page, title: e.target.value }); pending.current.title = e.target.value; flush(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || (e.key === 'ArrowDown' && (e.currentTarget.selectionStart === e.currentTarget.value.length))) { e.preventDefault(); edRef.current?.editor?.commands.focus('start'); } }} />
    </div>
    <FolioEditor ref={edRef} key={id} pageId={id} content={page.content} onChange={onContent} spellcheck={settings.editor.spellcheck} />
    {settings.editor.showWordCount && <div className="doc-foot tnum">{words.toLocaleString()} words · {Math.max(1, Math.round(words / 230))} min read · Edited {ago(page.updated_at)}</div>}
    {iconAnchor && <IconPicker anchor={iconAnchor} current={page.icon} color={page.icon_color} onClose={() => setIconAnchor(null)} onPick={(icon, color) => ws.updatePage(id, { icon, icon_color: color, icon_manual: 1 }).then((p: any) => { setPage(p); bump(); })} onRemove={() => ws.updatePage(id, { icon: null, icon_color: null, icon_manual: 1 }).then((p: any) => { setPage(p); bump(); })} onReset={() => ws.resetIcon(id).then((p: any) => { setPage(p); bump(); })} />}
    {history && <VersionHistory id={id} onClose={() => setHistory(false)} onRestore={(p) => { setPage(p); edRef.current?.editor?.commands.setContent(p.content, false); bump(); }} />}
  </div>;
}

function VersionHistory({ id, onClose, onRestore }: { id: string; onClose: () => void; onRestore: (p: any) => void }) {
  const [list] = useAsync(() => ws.versions(id), [id]); const [sel, setSel] = useState<string | null>(null); const [v] = useAsync(() => sel ? ws.getVersion(sel) : Promise.resolve(null), [sel]);
  return <Modal title="Version history" sub="Versions are kept automatically while you edit." onClose={onClose} width={860} footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" disabled={!sel} onClick={async () => { const p = await ws.restoreVersion(id, sel); onRestore(p); toast('Version restored. The previous state was saved as a version too.'); onClose(); }}>Restore this version</button></>}>
    <div className="row" style={{ alignItems: 'stretch', gap: 16, minHeight: 360 }}>
      <div className="col" style={{ width: 220, flex: 'none', overflow: 'auto', maxHeight: '52vh' }}>
        {!list?.length && <div className="faint" style={{ fontSize: 13 }}>No earlier versions yet. A version is saved when you keep editing after a pause of a few minutes.</div>}
        {(list ?? []).map((x: any) => <button key={x.id} className={'list-row' + (sel === x.id ? ' sel' : '')} onClick={() => setSel(x.id)}><span className="col"><span className="tnum">{fmtDate(x.created_at, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span className="faint tnum" style={{ fontSize: 12 }}>{fmtTime(x.created_at)}</span></span></button>)}
      </div>
      <div className="grow card" style={{ padding: '16px 24px', overflow: 'auto', maxHeight: '52vh' }}>{v ? <div className="doc-preview"><h1 style={{ fontSize: 24 }}>{v.title || 'Untitled'}</h1><div dangerouslySetInnerHTML={{ __html: sanitize(v.content) }} /></div> : <div className="faint" style={{ fontSize: 13 }}>Select a version to preview it.</div>}</div>
    </div>
  </Modal>;
}
export function sanitize(html: string) { const d = new DOMParser().parseFromString(html, 'text/html'); d.querySelectorAll('script,iframe,object,embed,style,link,meta').forEach((n) => n.remove()); d.querySelectorAll('*').forEach((el) => { for (const a of [...el.attributes]) if (a.name.startsWith('on') || (a.name === 'href' && /^\s*javascript:/i.test(a.value)) || (a.name === 'src' && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name); }); return d.body.innerHTML; }
