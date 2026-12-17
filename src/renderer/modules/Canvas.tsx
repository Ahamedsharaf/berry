import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAsync, go, bump, toast, toastError, setTitle, getState } from '../store';
import { ws, rpc } from '../api';
import { Icon, Empty, Tip, MenuButton, Popover, Menu, confirmDialog } from '../ui';
import { ago } from '../format';
import { createAndOpen } from '../actions';

type Item = { id: string; type: 'sticky' | 'text' | 'rect' | 'ellipse' | 'image' | 'note'; x: number; y: number; w: number; h: number; text?: string; color?: string; fileId?: string; pageId?: string; title?: string; group?: string | null };
type Edge = { id: string; from: string; to: string };
type Data = { items: Item[]; edges: Edge[]; view?: { x: number; y: number; z: number } };
const STICKY = ['#FFF3B0', '#D8F0DF', '#DCE8FF', '#F6DDE6', '#ECE3FF', '#F1EFEA'];
const uid = () => Math.random().toString(36).slice(2, 10);

export function CanvasList() {
  const [list] = useAsync(() => ws.listCanvases(), []);
  return <div className="page"><div className="page-h"><div className="grow"><h1 className="page-title">Canvas</h1><div className="page-sub">Infinite whiteboards for mind maps, planning and brainstorming.</div></div><button className="btn primary" onClick={() => createAndOpen('canvas')}><Icon name="Plus" size={14} />New canvas</button></div>
    {!(list ?? []).length ? <Empty icon="Shapes" title="No canvases yet" text="Sketch ideas with sticky notes, shapes, arrows, images and links to your notes." action={<button className="btn primary" onClick={() => createAndOpen('canvas')}>Create a canvas</button>} /> :
      <div className="grid-cards">{(list ?? []).map((c: any) => <button key={c.id} className="tile" onClick={() => go({ view: 'canvas', id: c.id })}><Icon name="Shapes" size={18} className="faint" /><span className="tile-t ellipsis">{c.name}</span><span className="tile-d">Edited {ago(c.updated_at)}</span></button>)}</div>}</div>;
}

export function CanvasView({ id }: { id?: string }) {
  if (!id) return <CanvasList />;
  return <CanvasBoard key={id} id={id} />;
}

function CanvasBoard({ id }: { id: string }) {
  const [c] = useAsync(() => ws.getCanvas(id), [id]);
  const [name, setName] = useState(''); const [data, setData] = useState<Data>({ items: [], edges: [] });
  const [view, setView] = useState({ x: 0, y: 0, z: 1 }); const [sel, setSel] = useState<string[]>([]); const [tool, setTool] = useState<'select' | 'sticky' | 'text' | 'rect' | 'ellipse' | 'arrow' | 'hand'>('select');
  const [editing, setEditing] = useState<string | null>(null); const [guides, setGuides] = useState<{ x?: number; y?: number }>({}); const [arrowFrom, setArrowFrom] = useState<string | null>(null); const [noteMenu, setNoteMenu] = useState<{ x: number; y: number; list: any[] } | null>(null);
  const hist = useRef<{ past: Data[]; fut: Data[] }>({ past: [], fut: [] }); const root = useRef<HTMLDivElement>(null); const saveT = useRef<any>(); const loaded = useRef(false);
  useEffect(() => { if (c && !loaded.current) { loaded.current = true; setName(c.name); setData({ items: c.data.items ?? [], edges: c.data.edges ?? [] }); if (c.data.view) setView(c.data.view); setTitle('canvas:' + id, { title: c.name, icon: 'Shapes' }); } }, [c]);
  const persist = (d: Data, v = view) => { clearTimeout(saveT.current); saveT.current = setTimeout(() => ws.saveCanvas(id, { data: { ...d, view: v } }).catch(toastError), 500); };
  const commit = (d: Data) => { hist.current.past.push(data); if (hist.current.past.length > 200) hist.current.past.shift(); hist.current.fut = []; setData(d); persist(d); };
  const undo = () => { const p = hist.current.past.pop(); if (!p) return; hist.current.fut.push(data); setData(p); persist(p); };
  const redo = () => { const f = hist.current.fut.pop(); if (!f) return; hist.current.past.push(data); setData(f); persist(f); };
  useEffect(() => () => { clearTimeout(saveT.current); }, []);

  const toWorld = (cx: number, cy: number) => { const r = root.current!.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z }; };
  const addItem = (it: Partial<Item>) => { const n: Item = { id: uid(), type: 'sticky', x: 0, y: 0, w: 180, h: 140, text: '', ...it } as Item; commit({ ...data, items: [...data.items, n] }); setSel([n.id]); return n; };
  const groupOf = (ids: string[]) => { const gs = new Set(data.items.filter((i) => ids.includes(i.id) && i.group).map((i) => i.group)); return data.items.filter((i) => ids.includes(i.id) || (i.group && gs.has(i.group))).map((i) => i.id); };

  // keyboard
  useEffect(() => { const h = (e: KeyboardEvent) => { if (editing || (e.target as HTMLElement).closest('input,textarea,[contenteditable="true"]')) return; const mod = e.ctrlKey || e.metaKey;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) { e.preventDefault(); const ids = groupOf(sel); commit({ items: data.items.filter((i) => !ids.includes(i.id)), edges: data.edges.filter((x) => !ids.includes(x.from) && !ids.includes(x.to) && !sel.includes(x.id)) }); setSel([]); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 'd' && sel.length) { e.preventDefault(); const copies = data.items.filter((i) => sel.includes(i.id)).map((i) => ({ ...i, id: uid(), x: i.x + 24, y: i.y + 24, group: null })); commit({ ...data, items: [...data.items, ...copies] }); setSel(copies.map((x) => x.id)); }
    else if (mod && e.key.toLowerCase() === 'g' && sel.length > 1) { e.preventDefault(); const g = e.shiftKey ? null : uid(); commit({ ...data, items: data.items.map((i) => sel.includes(i.id) ? { ...i, group: g } : i) }); toast(g ? 'Grouped' : 'Ungrouped'); }
    else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(data.items.map((i) => i.id)); }
    else if (!mod && !e.altKey) { const k = ({ v: 'select', n: 'sticky', t: 'text', r: 'rect', o: 'ellipse', a: 'arrow', h: 'hand' } as any)[e.key.toLowerCase()]; if (k) setTool(k); if (e.key === 'Escape') { setSel([]); setArrowFrom(null); setTool('select'); } } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); });

  // background interactions: pan, marquee, create
  const onBgDown = (e: React.PointerEvent) => {
    if (e.button === 1 || tool === 'hand' || (e.button === 0 && e.altKey)) { const sx = e.clientX, sy = e.clientY, v0 = view; const mv = (ev: PointerEvent) => setView({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy }); const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setView((v) => { persist(data, v); return v; }); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); return; }
    if (e.button !== 0) return; const w = toWorld(e.clientX, e.clientY);
    if (tool === 'sticky') { const n = addItem({ type: 'sticky', x: w.x - 90, y: w.y - 70, color: STICKY[data.items.length % STICKY.length] }); setEditing(n.id); setTool('select'); return; }
    if (tool === 'text') { const n = addItem({ type: 'text', x: w.x, y: w.y - 14, w: 220, h: 36 }); setEditing(n.id); setTool('select'); return; }
    if (tool === 'rect' || tool === 'ellipse') { addItem({ type: tool, x: w.x - 80, y: w.y - 50, w: 160, h: 100 }); setTool('select'); return; }
    setEditing(null); setArrowFrom(null);
    const start = w; const mq = document.createElement('div'); mq.className = 'cv-marquee'; root.current!.appendChild(mq); const r0 = root.current!.getBoundingClientRect();
    const mv = (ev: PointerEvent) => { const x1 = Math.min(e.clientX, ev.clientX) - r0.left, y1 = Math.min(e.clientY, ev.clientY) - r0.top; Object.assign(mq.style, { left: x1 + 'px', top: y1 + 'px', width: Math.abs(ev.clientX - e.clientX) + 'px', height: Math.abs(ev.clientY - e.clientY) + 'px' }); };
    const up = (ev: PointerEvent) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); mq.remove(); const end = toWorld(ev.clientX, ev.clientY); const x0 = Math.min(start.x, end.x), x1 = Math.max(start.x, end.x), y0 = Math.min(start.y, end.y), y1 = Math.max(start.y, end.y);
      if (x1 - x0 < 3 && y1 - y0 < 3) { setSel([]); return; } setSel(data.items.filter((i) => i.x >= x0 && i.x + i.w <= x1 && i.y >= y0 && i.y + i.h <= y1).map((i) => i.id)); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const onWheel = (e: React.WheelEvent) => { if (e.ctrlKey || e.metaKey) { const r = root.current!.getBoundingClientRect(); const z = Math.min(4, Math.max(0.15, view.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); const mx = e.clientX - r.left, my = e.clientY - r.top; const nv = { z, x: mx - ((mx - view.x) / view.z) * z, y: my - ((my - view.y) / view.z) * z }; setView(nv); persist(data, nv); } else { const nv = { ...view, x: view.x - e.deltaX, y: view.y - e.deltaY }; setView(nv); persist(data, nv); } };

  const onItemDown = (e: React.PointerEvent, it: Item) => {
    e.stopPropagation(); if (e.button !== 0 || editing === it.id) return;
    if (tool === 'arrow') { if (!arrowFrom) { setArrowFrom(it.id); return; } if (arrowFrom !== it.id) commit({ ...data, edges: [...data.edges, { id: uid(), from: arrowFrom, to: it.id }] }); setArrowFrom(null); setTool('select'); return; }
    let ids = e.shiftKey ? (sel.includes(it.id) ? sel.filter((x) => x !== it.id) : [...sel, it.id]) : sel.includes(it.id) ? sel : [it.id]; ids = groupOf(ids); setSel(ids);
    const sx = e.clientX, sy = e.clientY; const orig = new Map(data.items.filter((i) => ids.includes(i.id)).map((i) => [i.id, { x: i.x, y: i.y }])); const others = data.items.filter((i) => !ids.includes(i.id)); let moved = false; const before = data;
    const mv = (ev: PointerEvent) => { let dx = (ev.clientX - sx) / view.z, dy = (ev.clientY - sy) / view.z; if (Math.abs(dx) + Math.abs(dy) > 2) moved = true; const o = orig.get(it.id)!; const g: { x?: number; y?: number } = {};
      for (const ot of others) { for (const [a, b] of [[o.x + dx, ot.x], [o.x + dx + it.w / 2, ot.x + ot.w / 2], [o.x + dx + it.w, ot.x + ot.w]]) if (Math.abs(a - b) < 6 / view.z) { dx += b - a; g.x = b; break; } for (const [a, b] of [[o.y + dy, ot.y], [o.y + dy + it.h / 2, ot.y + ot.h / 2], [o.y + dy + it.h, ot.y + ot.h]]) if (Math.abs(a - b) < 6 / view.z) { dy += b - a; g.y = b; break; } }
      setGuides(g); setData((d) => ({ ...d, items: d.items.map((i) => orig.has(i.id) ? { ...i, x: Math.round(orig.get(i.id)!.x + dx), y: Math.round(orig.get(i.id)!.y + dy) } : i) })); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setGuides({}); if (moved) { hist.current.past.push(before); hist.current.fut = []; setData((d) => { persist(d); return d; }); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const onResize = (e: React.PointerEvent, it: Item) => { e.stopPropagation(); const sx = e.clientX, sy = e.clientY, w0 = it.w, h0 = it.h; const before = data;
    const mv = (ev: PointerEvent) => setData((d) => ({ ...d, items: d.items.map((i) => i.id === it.id ? { ...i, w: Math.max(60, Math.round(w0 + (ev.clientX - sx) / view.z)), h: Math.max(30, Math.round(h0 + (ev.clientY - sy) / view.z)) } : i) }));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); hist.current.past.push(before); setData((d) => { persist(d); return d; }); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); };
  const setText = (it: Item, text: string) => { if (text !== it.text) commit({ ...data, items: data.items.map((i) => i.id === it.id ? { ...i, text } : i) }); };
  const patchSel = (p: Partial<Item>) => commit({ ...data, items: data.items.map((i) => sel.includes(i.id) ? { ...i, ...p } : i) });
  const align = (k: 'left' | 'top' | 'hcenter' | 'vcenter') => { const its = data.items.filter((i) => sel.includes(i.id)); if (its.length < 2) return; const minX = Math.min(...its.map((i) => i.x)), minY = Math.min(...its.map((i) => i.y)), cx = its.reduce((a, i) => a + i.x + i.w / 2, 0) / its.length, cy = its.reduce((a, i) => a + i.y + i.h / 2, 0) / its.length;
    commit({ ...data, items: data.items.map((i) => !sel.includes(i.id) ? i : k === 'left' ? { ...i, x: minX } : k === 'top' ? { ...i, y: minY } : k === 'hcenter' ? { ...i, x: Math.round(cx - i.w / 2) } : { ...i, y: Math.round(cy - i.h / 2) }) }); };
  const center = () => { const r = root.current!.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); };
  const addImage = async () => { const r = await rpc('files.pick', 'import'); const f = r?.[0]?.file; if (f && f.mime.startsWith('image/')) { const p = center(); addItem({ type: 'image', x: p.x - 140, y: p.y - 100, w: 280, h: 200, fileId: f.id }); } else if (f) toast('Choose an image file.', undefined, 'error'); };
  const addNote = async (ev: React.MouseEvent) => { const list = await ws.listPages({ limit: 30 }); setNoteMenu({ x: ev.clientX, y: ev.clientY, list }); };
  const fit = () => { if (!data.items.length) { setView({ x: 0, y: 0, z: 1 }); return; } const r = root.current!.getBoundingClientRect(); const x0 = Math.min(...data.items.map((i) => i.x)) - 40, y0 = Math.min(...data.items.map((i) => i.y)) - 40, x1 = Math.max(...data.items.map((i) => i.x + i.w)) + 40, y1 = Math.max(...data.items.map((i) => i.y + i.h)) + 40; const z = Math.min(2, Math.max(0.15, Math.min(r.width / (x1 - x0), r.height / (y1 - y0)))); const nv = { z, x: -x0 * z + (r.width - (x1 - x0) * z) / 2, y: -y0 * z + (r.height - (y1 - y0) * z) / 2 }; setView(nv); persist(data, nv); };

  const exportAs = async (ext: 'png' | 'pdf') => { try { const url = await renderPNG(data, getState().dark); if (!url) { toast('The canvas is empty.'); return; } const p = await rpc('export.dataUrl', (name || 'Canvas'), url, ext); if (p) toast('Exported ' + ext.toUpperCase()); } catch (e) { toastError(e); } };
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const one = sel.length === 1 ? byId.get(sel[0]) : null;
  if (!c) return null;
  return <div className="col" style={{ height: '100%' }}>
    <div className="toolbar cv-toolbar">
      <input className="input bare" style={{ fontWeight: 600, fontSize: 15, width: 240 }} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { ws.saveCanvas(id, { name: name || 'Untitled canvas' }); setTitle('canvas:' + id, { title: name, icon: 'Shapes' }); bump(); }} aria-label="Canvas name" />
      <div className="grow" />
      <div className="seg tools" role="toolbar" aria-label="Canvas tools">{([['select', 'MousePointer2', 'Select (V)'], ['hand', 'Hand', 'Pan (H)'], ['sticky', 'StickyNote', 'Sticky note (N)'], ['text', 'Type', 'Text (T)'], ['rect', 'Square', 'Rectangle (R)'], ['ellipse', 'Circle', 'Ellipse (O)'], ['arrow', 'MoveUpRight', 'Arrow (A) — click two items']] as const).map(([k, i, l]) => <Tip key={k} label={l}><button className={tool === k ? 'on' : ''} aria-label={l} aria-pressed={tool === k} onClick={() => setTool(k)}><Icon name={i} size={15} /></button></Tip>)}
        <Tip label="Image"><button aria-label="Insert image" onClick={addImage}><Icon name="Image" size={15} /></button></Tip><Tip label="Link a note"><button aria-label="Link a note" onClick={addNote}><Icon name="FileText" size={15} /></button></Tip></div>
      <div className="grow" />
      <Tip label="Undo" kbd="Ctrl Z"><button className="icon-btn" aria-label="Undo" onClick={undo}><Icon name="Undo2" size={15} /></button></Tip><Tip label="Redo" kbd="Ctrl Y"><button className="icon-btn" aria-label="Redo" onClick={redo}><Icon name="Redo2" size={15} /></button></Tip>
      <div className="row zoom"><button className="icon-btn sm" aria-label="Zoom out" onClick={() => setView({ ...view, z: Math.max(0.15, view.z / 1.2) })}><Icon name="Minus" size={13} /></button><button className="btn sm ghost tnum" style={{ width: 56 }} onClick={fit} title="Fit to content">{Math.round(view.z * 100)}%</button><button className="icon-btn sm" aria-label="Zoom in" onClick={() => setView({ ...view, z: Math.min(4, view.z * 1.2) })}><Icon name="Plus" size={13} /></button></div>
      <MenuButton label="Canvas options" align="end" items={[{ label: 'Export PNG', icon: 'FileImage', onClick: () => exportAs('png') }, { label: 'Export PDF', icon: 'FileDown', onClick: () => exportAs('pdf') }, { label: 'Fit to content', icon: 'Maximize', onClick: fit }, { sep: true }, { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: async () => { await ws.trashCanvas(id); bump(); go({ view: 'canvas' }, { replace: true }); toast('Canvas moved to Trash', { label: 'Undo', run: () => ws.restore('canvas', id).then(bump) }); } }]}><Icon name="Ellipsis" size={16} /></MenuButton>
    </div>
    <div ref={root} className={'cv-root tool-' + tool} onPointerDown={onBgDown} onWheel={onWheel} onDragOver={(e) => e.preventDefault()} onDrop={async (e) => { e.preventDefault(); const paths = [...e.dataTransfer.files].map((f) => window.folio.pathForFile(f)).filter(Boolean); if (!paths.length) return; const r = await rpc('files.addPaths', paths, 'import'); const w = toWorld(e.clientX, e.clientY); let dx = 0; const add = r.filter((x: any) => x.file.mime.startsWith('image/')).map((x: any) => ({ id: uid(), type: 'image' as const, x: w.x + (dx += 20), y: w.y + dx, w: 280, h: 200, fileId: x.file.id })); if (add.length) commit({ ...data, items: [...data.items, ...add] }); }} style={{ backgroundPosition: view.x + 'px ' + view.y + 'px', backgroundSize: 24 * view.z + 'px ' + 24 * view.z + 'px' }}>
      <div className="cv-layer" style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')' }}>
        <svg className="cv-edges" style={{ overflow: 'visible' }}><defs><marker id="cvarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--text-2)" /></marker></defs>
          {data.edges.map((ed) => { const a = byId.get(ed.from), b = byId.get(ed.to); if (!a || !b) return null; const [x1, y1, x2, y2] = edgePts(a, b); return <g key={ed.id} onPointerDown={(e) => { e.stopPropagation(); setSel([ed.id]); }}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} style={{ pointerEvents: 'stroke', cursor: 'pointer' }} /><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={sel.includes(ed.id) ? 'var(--accent)' : 'var(--text-2)'} strokeWidth={1.6} markerEnd="url(#cvarrow)" /></g>; })}
          {guides.x !== undefined && <line x1={guides.x} x2={guides.x} y1={-1e5} y2={1e5} stroke="var(--accent)" strokeDasharray="4 4" strokeWidth={1 / view.z} />}{guides.y !== undefined && <line y1={guides.y} y2={guides.y} x1={-1e5} x2={1e5} stroke="var(--accent)" strokeDasharray="4 4" strokeWidth={1 / view.z} />}</svg>
        {data.items.map((it) => <div key={it.id} className={'cv-item cv-' + it.type + (sel.includes(it.id) ? ' sel' : '') + (arrowFrom === it.id ? ' arrow-src' : '')} style={{ left: it.x, top: it.y, width: it.w, height: it.h, background: it.type === 'sticky' ? it.color : undefined }} onPointerDown={(e) => onItemDown(e, it)} onDoubleClick={(e) => { e.stopPropagation(); if (it.type === 'note' && it.pageId) go({ view: 'page', id: it.pageId }); else if (it.type !== 'image') setEditing(it.id); }}>
          {it.type === 'image' ? <img src={'folio://file/' + it.fileId} alt="" draggable={false} /> : it.type === 'note' ? <div className="cv-note"><Icon name="FileText" size={14} /><span className="ellipsis">{it.title}</span><span className="faint" style={{ fontSize: 11 }}>Double-click to open</span></div> :
            editing === it.id ? <textarea className="cv-edit" autoFocus defaultValue={it.text} onPointerDown={(e) => e.stopPropagation()} onBlur={(e) => { setText(it, e.target.value); setEditing(null); }} onKeyDown={(e) => { if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur(); }} /> : <div className="cv-text">{it.text || (it.type === 'sticky' ? <span className="faint">Double-click to write</span> : '')}</div>}
          {sel.length === 1 && sel[0] === it.id && <span className="cv-resize" onPointerDown={(e) => onResize(e, it)} />}
        </div>)}
      </div>
      {!data.items.length && <div className="cv-hint"><Icon name="StickyNote" size={18} />Press <b>N</b> and click to add a sticky note · <b>Ctrl + scroll</b> to zoom · <b>Alt + drag</b> to pan</div>}
      {sel.length > 0 && !editing && <div className="cv-sel-bar">
        {one?.type === 'sticky' && STICKY.map((col) => <button key={col} className="swatch" style={{ background: col }} aria-label={'Color ' + col} onClick={() => patchSel({ color: col })} />)}
        {sel.length > 1 && <><Tip label="Align left"><button className="icon-btn sm" aria-label="Align left" onClick={() => align('left')}><Icon name="AlignStartVertical" size={14} /></button></Tip><Tip label="Align top"><button className="icon-btn sm" aria-label="Align top" onClick={() => align('top')}><Icon name="AlignStartHorizontal" size={14} /></button></Tip><Tip label="Center horizontally"><button className="icon-btn sm" aria-label="Center horizontally" onClick={() => align('hcenter')}><Icon name="AlignCenterVertical" size={14} /></button></Tip><Tip label="Center vertically"><button className="icon-btn sm" aria-label="Center vertically" onClick={() => align('vcenter')}><Icon name="AlignCenterHorizontal" size={14} /></button></Tip>
          <Tip label="Group" kbd="Ctrl G"><button className="icon-btn sm" aria-label="Group" onClick={() => { const g = uid(); patchSel({ group: g }); }}><Icon name="Group" size={14} /></button></Tip></>}
        <Tip label="Duplicate" kbd="Ctrl D"><button className="icon-btn sm" aria-label="Duplicate" onClick={() => { const copies = data.items.filter((i) => sel.includes(i.id)).map((i) => ({ ...i, id: uid(), x: i.x + 24, y: i.y + 24, group: null })); commit({ ...data, items: [...data.items, ...copies] }); setSel(copies.map((x) => x.id)); }}><Icon name="Copy" size={14} /></button></Tip>
        <Tip label="Delete" kbd="Del"><button className="icon-btn sm" aria-label="Delete" onClick={() => { const ids = groupOf(sel); commit({ items: data.items.filter((i) => !ids.includes(i.id)), edges: data.edges.filter((x) => !ids.includes(x.from) && !ids.includes(x.to) && !sel.includes(x.id)) }); setSel([]); }}><Icon name="Trash2" size={14} /></button></Tip>
      </div>}
    </div>
    {noteMenu && <Popover anchor={{ x: noteMenu.x, y: noteMenu.y }} onClose={() => setNoteMenu(null)} width={260}><Menu onClose={() => setNoteMenu(null)} items={noteMenu.list.length ? noteMenu.list.map((p: any) => ({ label: p.title || 'Untitled', icon: p.icon || 'FileText', onClick: () => { const pt = center(); addItem({ type: 'note', x: pt.x - 110, y: pt.y - 30, w: 220, h: 64, pageId: p.id, title: p.title || 'Untitled' }); } })) : [{ label: 'No notes yet', disabled: true }]} /></Popover>}
  </div>;
}

function edgePts(a: Item, b: Item): [number, number, number, number] {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const clip = (it: Item, c: { x: number; y: number }, t: { x: number; y: number }) => { const dx = t.x - c.x, dy = t.y - c.y; const sx = dx ? (it.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (it.h / 2) / Math.abs(dy) : Infinity; const s = Math.min(sx, sy, 1); return { x: c.x + dx * s, y: c.y + dy * s }; };
  const p = clip(a, ca, cb), q = clip(b, cb, ca); return [p.x, p.y, q.x, q.y];
}

/** Renders the canvas content to a PNG data URL with a 2D context (no screenshots of UI chrome). */
async function renderPNG(d: Data, dark: boolean): Promise<string | null> {
  if (!d.items.length) return null; const pad = 40; const scale = 2;
  const x0 = Math.min(...d.items.map((i) => i.x)) - pad, y0 = Math.min(...d.items.map((i) => i.y)) - pad, x1 = Math.max(...d.items.map((i) => i.x + i.w)) + pad, y1 = Math.max(...d.items.map((i) => i.y + i.h)) + pad;
  const W = Math.min(8000, (x1 - x0) * scale), H = Math.min(8000, (y1 - y0) * scale); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
  const cs = getComputedStyle(document.documentElement); const bg = cs.getPropertyValue('--bg').trim() || (dark ? '#111214' : '#FAFAF8'); const fg = cs.getPropertyValue('--text').trim() || (dark ? '#EDEDED' : '#1A1A1A'); const bd = cs.getPropertyValue('--border').trim() || '#E5E3DD'; const sf = cs.getPropertyValue('--surface').trim() || '#fff';
  g.scale(scale, scale); g.translate(-x0, -y0); g.fillStyle = bg; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  const byId = new Map(d.items.map((i) => [i.id, i])); g.strokeStyle = fg; g.fillStyle = fg; g.lineWidth = 1.6;
  for (const e of d.edges) { const a = byId.get(e.from), b = byId.get(e.to); if (!a || !b) continue; const [ax, ay, bx, by] = edgePts(a, b); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); const ang = Math.atan2(by - ay, bx - ax); g.beginPath(); g.moveTo(bx, by); g.lineTo(bx - 9 * Math.cos(ang - 0.4), by - 9 * Math.sin(ang - 0.4)); g.lineTo(bx - 9 * Math.cos(ang + 0.4), by - 9 * Math.sin(ang + 0.4)); g.closePath(); g.fill(); }
  const wrap = (t: string, x: number, y: number, w: number, lh: number, maxY: number) => { for (const para of t.split('\n')) { let line = ''; for (const word of para.split(' ')) { const test = line ? line + ' ' + word : word; if (g.measureText(test).width > w && line) { g.fillText(line, x, y); y += lh; line = word; if (y > maxY) return; } else line = test; } g.fillText(line, x, y); y += lh; if (y > maxY) return; } };
  for (const it of d.items) {
    g.save(); const r = (rr: number) => { g.beginPath(); (g as any).roundRect(it.x, it.y, it.w, it.h, rr); };
    if (it.type === 'sticky') { r(6); g.fillStyle = it.color || STICKY[0]; g.fill(); g.fillStyle = '#1A1A1A'; g.font = '14px Inter Variable, Segoe UI, sans-serif'; wrap(it.text ?? '', it.x + 12, it.y + 24, it.w - 24, 19, it.y + it.h - 8); }
    else if (it.type === 'rect' || it.type === 'note') { r(8); g.fillStyle = sf; g.fill(); g.strokeStyle = bd; g.lineWidth = 1.2; g.stroke(); g.fillStyle = fg; g.font = (it.type === 'note' ? '600 ' : '') + '14px Inter Variable, Segoe UI, sans-serif'; wrap(it.type === 'note' ? (it.title ?? '') : (it.text ?? ''), it.x + 12, it.y + 24, it.w - 24, 19, it.y + it.h - 8); }
    else if (it.type === 'ellipse') { g.beginPath(); g.ellipse(it.x + it.w / 2, it.y + it.h / 2, it.w / 2, it.h / 2, 0, 0, Math.PI * 2); g.fillStyle = sf; g.fill(); g.strokeStyle = bd; g.stroke(); g.fillStyle = fg; g.font = '14px Inter Variable, Segoe UI, sans-serif'; g.textAlign = 'center'; wrap(it.text ?? '', it.x + it.w / 2, it.y + it.h / 2, it.w - 30, 19, it.y + it.h); }
    else if (it.type === 'text') { g.fillStyle = fg; g.font = '16px Inter Variable, Segoe UI, sans-serif'; wrap(it.text ?? '', it.x, it.y + 20, it.w, 22, it.y + it.h + 400); }
    else if (it.type === 'image' && it.fileId) { await new Promise<void>((res) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { g.drawImage(im, it.x, it.y, it.w, it.h); res(); }; im.onerror = () => res(); im.src = 'folio://file/' + it.fileId; }); }
    g.restore();
  }
  return cv.toDataURL('image/png');
}
