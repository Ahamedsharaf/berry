import React, { useEffect, useMemo, useState } from 'react';
import { useAsync, go, bump, toast, toastError, setTitle, useDebounced } from '../store';
import { ws, rpc } from '../api';
import { Icon, PageIcon, Empty, Modal, MenuButton, Popover, Menu, promptDialog, confirmDialog, Check, useMenu } from '../ui';
import { fmtDate, startOfDay, toInputDate, fromInputDate, ago } from '../format';
import { createAndOpen } from '../actions';

export const PROP_TYPES: { k: string; l: string; i: string }[] = [
  { k: 'text', l: 'Text', i: 'Type' }, { k: 'number', l: 'Number', i: 'Hash' }, { k: 'currency', l: 'Currency', i: 'DollarSign' }, { k: 'date', l: 'Date', i: 'Calendar' }, { k: 'checkbox', l: 'Checkbox', i: 'SquareCheck' },
  { k: 'select', l: 'Select', i: 'CircleChevronDown' }, { k: 'multi_select', l: 'Multi-select', i: 'Tags' }, { k: 'status', l: 'Status', i: 'CircleDot' }, { k: 'url', l: 'URL', i: 'Link' }, { k: 'email', l: 'Email', i: 'AtSign' },
  { k: 'phone', l: 'Phone', i: 'Phone' }, { k: 'file', l: 'File', i: 'Paperclip' }, { k: 'image', l: 'Image', i: 'Image' }, { k: 'relation', l: 'Relation', i: 'ArrowUpRight' }, { k: 'rollup', l: 'Rollup', i: 'Sigma' },
  { k: 'formula', l: 'Formula', i: 'SquareFunction' }, { k: 'created_time', l: 'Created time', i: 'Clock' }, { k: 'edited_time', l: 'Edited time', i: 'History' }, { k: 'unique_id', l: 'Unique ID', i: 'Fingerprint' },
];
const tIcon = (k: string) => PROP_TYPES.find((p) => p.k === k)?.i ?? 'Type';
const COLORS = ['gray', 'blue', 'green', 'yellow', 'red', 'purple'];
const READONLY = ['formula', 'rollup', 'created_time', 'edited_time', 'unique_id'];
const VIEW_TYPES = [{ k: 'table', l: 'Table', i: 'Table' }, { k: 'board', l: 'Board', i: 'Kanban' }, { k: 'gallery', l: 'Gallery', i: 'LayoutGrid' }, { k: 'list', l: 'List', i: 'List' }, { k: 'calendar', l: 'Calendar', i: 'Calendar' }, { k: 'timeline', l: 'Timeline', i: 'ChartGantt' }];

export function Databases() {
  const [dbs] = useAsync(() => ws.listDatabases(), []); setTitle('databases:', { title: 'Databases', icon: 'Table2' });
  return <div className="page">
    <div className="page-h"><div className="grow"><h1 className="page-title">Databases</h1><div className="page-sub">Structured collections with tables, boards, calendars and formulas.</div></div>
      <button className="btn" onClick={() => rpc('import.csv').then((r: any) => { if (r) { bump(); toast('Imported ' + r.rows + ' records'); go({ view: 'database', id: r.id }); } }).catch(toastError)}><Icon name="FileSpreadsheet" size={14} />Import CSV</button>
      <button className="btn primary" onClick={() => createAndOpen('database')}><Icon name="Plus" size={14} />New database</button></div>
    {!(dbs ?? []).length ? <Empty icon="Table2" title="No databases yet" text="Track anything — reading lists, clients, assignments, invoices. Start blank, from a template, or import a CSV." action={<button className="btn primary" onClick={() => createAndOpen('database')}>Create a database</button>} /> :
      <div className="grid-cards">{(dbs ?? []).map((d: any) => <button key={d.id} className="tile" onClick={() => go({ view: 'database', id: d.id })}><PageIcon icon={d.icon} size={18} fallback="Table2" /><span className="tile-t ellipsis">{d.name}</span><span className="tile-d tnum">{d.rows} records · edited {ago(d.updated_at)}</span></button>)}</div>}
  </div>;
}

export function fmtCell(p: any, v: any, data?: any): string {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'error' in v) return '#ERROR';
  if (v === null || v === undefined || v === '') return '';
  switch (p.type) {
    case 'date': return fmtDate(typeof v === 'number' ? v : Date.parse(v), { month: 'short', day: 'numeric', year: 'numeric' });
    case 'created_time': case 'edited_time': return fmtDate(v, { month: 'short', day: 'numeric', year: 'numeric' });
    case 'currency': return new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency || 'USD' }).format(Number(v));
    case 'number': return typeof v === 'number' ? v.toLocaleString() : String(v);
    case 'checkbox': return v ? 'Yes' : 'No';
    case 'select': case 'status': return p.options?.find((o: any) => o.id === v)?.name ?? String(v);
    case 'multi_select': return (v as string[]).map((x) => p.options?.find((o: any) => o.id === x)?.name ?? x).join(', ');
    case 'relation': return (data?.[p.id + '__titles'] ?? []).join(', ');
    case 'rollup': return typeof v === 'number' ? (Math.round(v * 100) / 100).toLocaleString() : String(v);
    case 'formula': return typeof v === 'number' ? (Math.round(v * 1000) / 1000).toLocaleString() : typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
    default: return String(v);
  }
}
const Tag = ({ o }: { o: any }) => o ? <span className={'chip tag-' + (o.color || 'gray')}>{o.name}</span> : null;

export function DatabaseView({ id }: { id: string }) {
  const [d, , reloadDb, setD] = useAsync(() => ws.getDatabase(id), [id]); const [viewId, setViewId] = useState<string | null>(null); const [search, setSearch] = useState(''); const [propEdit, setPropEdit] = useState<any>(null); const [rowOpen, setRowOpen] = useState<string | null>(null);
  const view = d?.views.find((v: any) => v.id === viewId) ?? d?.views[0];
  const [rows, , reloadRows] = useAsync(() => d && view ? ws.queryView(id, { filters: view.filters, sorts: view.sorts, search }) : Promise.resolve([]), [id, d?.updated_at, view?.id, JSON.stringify(view?.filters), JSON.stringify(view?.sorts), search]);
  const [allDbs] = useAsync(() => ws.listDatabases(), []);
  useEffect(() => { if (d) setTitle('database:' + id, { title: d.name, icon: d.icon || 'Table2' }); }, [d?.name, d?.icon]);
  if (!d) return null;
  if (d.deleted_at) return <Empty icon="Trash2" title="This database is in the Trash" action={<button className="btn" onClick={() => ws.restore('database', id).then(reloadDb)}>Restore</button>} />;
  const saveDb = async (patch: any) => { const n = await ws.updateDatabase(id, patch); setD(n); bump(); };
  const saveView = (patch: any) => saveDb({ views: d.views.map((v: any) => v.id === view.id ? { ...v, ...patch } : v) });
  const addRow = async (data: any = {}) => { const r = await ws.addRow(id, data); reloadRows(); return r; };
  const setCell = async (rowId: string, propId: string, value: any) => { await ws.updateRow(rowId, { [propId]: value }); reloadRows(); };
  const schema: any[] = d.schema;
  return <div className="col" style={{ height: '100%' }}>
    <div style={{ padding: '24px 32px 0' }}>
      <div className="row" style={{ marginBottom: 12 }}><PageIcon icon={d.icon} size={22} fallback="Table2" /><input className="input bare page-title" style={{ fontSize: 24 }} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} onBlur={(e) => saveDb({ name: e.target.value || 'Untitled database' })} aria-label="Database name" />
        <MenuButton label="Database options" align="end" items={[{ label: 'Export CSV', icon: 'FileDown', onClick: () => rpc('export.csv', id).then((p) => p && toast('Exported CSV')) }, { label: 'Import CSV as new database', icon: 'FileUp', onClick: () => rpc('import.csv').then((r: any) => r && go({ view: 'database', id: r.id })) }, { sep: true }, { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: async () => { await ws.trashDatabase(id); bump(); go({ view: 'databases' }, { replace: true }); toast('Database moved to Trash', { label: 'Undo', run: () => ws.restore('database', id).then(bump) }); } }]}><Icon name="Ellipsis" size={16} /></MenuButton></div>
      <div className="row view-tabs">{d.views.map((v: any) => <button key={v.id} className={'view-tab' + (v.id === view.id ? ' on' : '')} onClick={() => setViewId(v.id)} onDoubleClick={async () => { const n = await promptDialog({ title: 'Rename view', input: v.name, confirm: 'Rename' }); if (n) saveDb({ views: d.views.map((x: any) => x.id === v.id ? { ...x, name: n } : x) }); }}><Icon name={VIEW_TYPES.find((t) => t.k === v.type)?.i ?? 'Table'} size={14} />{v.name}</button>)}
        <MenuButton className="icon-btn sm" label="Add view" items={VIEW_TYPES.map((t) => ({ label: t.l, icon: t.i, onClick: () => { const nv = { id: 'v' + Date.now(), name: t.l, type: t.k, sorts: [], filters: [], groupBy: schema.find((p) => p.type === 'status' || p.type === 'select')?.id ?? null, dateProp: schema.find((p) => p.type === 'date')?.id ?? null }; saveDb({ views: [...d.views, nv] }).then(() => setViewId(nv.id)); } }))}><Icon name="Plus" size={14} /></MenuButton>
        <div className="grow" />
        <div className="row" style={{ position: 'relative', width: 200 }}><Icon name="Search" size={13} className="faint" style={{ position: 'absolute', left: 9 }} /><input className="input" style={{ paddingLeft: 28, height: 28, fontSize: 13 }} placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <FilterButton schema={schema} view={view} onChange={saveView} /><SortButton schema={schema} view={view} onChange={saveView} />
        {(view.type === 'board') && <MenuButton className="btn sm ghost" label="Group by" items={schema.filter((p) => ['select', 'status', 'checkbox'].includes(p.type)).map((p) => ({ label: p.name, icon: tIcon(p.type), checked: view.groupBy === p.id, onClick: () => saveView({ groupBy: p.id }) }))}><Icon name="Group" size={13} />Group</MenuButton>}
        {(view.type === 'calendar' || view.type === 'timeline') && <MenuButton className="btn sm ghost" label="Date property" items={schema.filter((p) => ['date', 'created_time', 'edited_time'].includes(p.type)).map((p) => ({ label: p.name, icon: 'Calendar', checked: view.dateProp === p.id, onClick: () => saveView({ dateProp: p.id }) }))}><Icon name="Calendar" size={13} />Date</MenuButton>}
        <MenuButton className="icon-btn sm" label="View options" align="end" items={[{ label: 'Rename view', icon: 'PenLine', onClick: async () => { const n = await promptDialog({ title: 'Rename view', input: view.name, confirm: 'Rename' }); if (n) saveView({ name: n }); } }, { label: 'Duplicate view', icon: 'Copy', onClick: () => saveDb({ views: [...d.views, { ...view, id: 'v' + Date.now(), name: view.name + ' copy' }] }) }, { label: 'Delete view', icon: 'Trash2', danger: true, disabled: d.views.length < 2, onClick: () => { saveDb({ views: d.views.filter((v: any) => v.id !== view.id) }); setViewId(null); } }]}><Icon name="Settings2" size={14} /></MenuButton>
        <button className="btn sm primary" onClick={() => addRow().then((r: any) => view.type !== 'table' && setRowOpen(r.id))}><Icon name="Plus" size={13} />New</button>
      </div>
    </div>
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 32px 32px' }}>
      {view.type === 'table' && <TableView schema={schema} rows={rows ?? []} onCell={setCell} onAddRow={() => addRow()} onProp={(p: any) => setPropEdit(p)} onDelete={(rid: string) => ws.deleteRow(rid).then(reloadRows)} onOpen={setRowOpen} />}
      {view.type === 'board' && <BoardView schema={schema} rows={rows ?? []} groupBy={view.groupBy} onCell={setCell} onOpen={setRowOpen} onAdd={(v: any) => addRow(view.groupBy ? { [view.groupBy]: v } : {})} />}
      {view.type === 'gallery' && <div className="grid-cards" style={{ marginTop: 8 }}>{(rows ?? []).map((r: any) => { const img = schema.find((p) => p.type === 'image'); return <button key={r.id} className="tile" style={{ padding: 0, overflow: 'hidden' }} onClick={() => setRowOpen(r.id)}>{img && r.data[img.id] ? <img src={'folio://file/' + r.data[img.id]} style={{ width: '100%', height: 120, objectFit: 'cover' }} alt="" /> : <div style={{ height: 64, background: 'var(--surface)' }} />}<div style={{ padding: '10px 12px' }} className="col"><span className="tile-t ellipsis">{fmtCell(schema[0], r.data[schema[0]?.id]) || 'Untitled'}</span>{schema.slice(1, 4).map((p) => { const v = fmtCell(p, r.data[p.id], r.data); return v ? <span key={p.id} className="tile-d ellipsis">{p.name}: {v}</span> : null; })}</div></button>; })}</div>}
      {view.type === 'list' && <div className="list lined" style={{ marginTop: 8 }}>{(rows ?? []).map((r: any) => <button key={r.id} className="list-row" onClick={() => setRowOpen(r.id)}><Icon name="FileText" size={14} className="faint" /><span className="grow ellipsis">{fmtCell(schema[0], r.data[schema[0]?.id]) || 'Untitled'}</span>{schema.slice(1, 4).map((p) => <span key={p.id} className="faint ellipsis" style={{ fontSize: 12.5, maxWidth: 160 }}>{['select', 'status'].includes(p.type) ? <Tag o={p.options?.find((o: any) => o.id === r.data[p.id])} /> : fmtCell(p, r.data[p.id], r.data)}</span>)}</button>)}</div>}
      {view.type === 'calendar' && <DbCalendar schema={schema} rows={rows ?? []} dateProp={view.dateProp} onOpen={setRowOpen} onCell={setCell} />}
      {view.type === 'timeline' && <DbTimeline schema={schema} rows={rows ?? []} dateProp={view.dateProp} onOpen={setRowOpen} />}
      {!(rows ?? []).length && view.type !== 'table' && <Empty icon="Rows3" title={search || view.filters?.length ? 'No records match' : 'No records yet'} action={<button className="btn" onClick={() => addRow()}>Add a record</button>} />}
    </div>
    {propEdit && <PropEditor prop={propEdit} schema={schema} dbs={(allDbs ?? []).filter((x: any) => true)} dbId={id} onClose={() => setPropEdit(null)} onSave={(p: any) => { const exists = schema.some((x) => x.id === p.id); saveDb({ schema: exists ? schema.map((x) => x.id === p.id ? p : x) : [...schema, p] }); setPropEdit(null); }} onDelete={(pid: string) => { saveDb({ schema: schema.filter((x) => x.id !== pid) }); setPropEdit(null); }} />}
    {rowOpen && <RowModal schema={schema} rowId={rowOpen} rows={rows ?? []} onCell={setCell} onClose={() => setRowOpen(null)} onDelete={() => ws.deleteRow(rowOpen).then(() => { setRowOpen(null); reloadRows(); })} />}
  </div>;
}

function FilterButton({ schema, view, onChange }: any) {
  const [a, setA] = useState<HTMLElement | null>(null); const f = view.filters ?? [];
  const OPS: Record<string, [string, string][]> = { text: [['contains', 'contains'], ['equals', 'is'], ['empty', 'is empty'], ['not_empty', 'is not empty']], number: [['gt', '>'], ['lt', '<'], ['equals', '='], ['empty', 'is empty']], checkbox: [['checked', 'is checked'], ['unchecked', 'is unchecked']], date: [['before', 'before'], ['after', 'after'], ['empty', 'is empty'], ['not_empty', 'is not empty']], select: [['equals', 'is'], ['not_equals', 'is not'], ['empty', 'is empty']] };
  const opsFor = (p: any) => OPS[['number', 'currency', 'rollup', 'formula', 'unique_id'].includes(p?.type) ? 'number' : ['date', 'created_time', 'edited_time'].includes(p?.type) ? 'date' : ['select', 'status'].includes(p?.type) ? 'select' : p?.type === 'checkbox' ? 'checkbox' : 'text'];
  return <><button className={'btn sm ' + (f.length ? '' : 'ghost')} onClick={(e) => setA(e.currentTarget)}><Icon name="ListFilter" size={13} />Filter{f.length ? ' · ' + f.length : ''}</button>
    {a && <Popover anchor={a} onClose={() => setA(null)} width={460}><div style={{ padding: 8 }} className="col">
      {f.map((x: any, i: number) => { const p = schema.find((s: any) => s.id === x.prop); return <div key={i} className="row" style={{ gap: 6, marginBottom: 6 }}>
        <select className="select" style={{ width: 140 }} value={x.prop} onChange={(e) => onChange({ filters: f.map((y: any, j: number) => j === i ? { ...y, prop: e.target.value, op: opsFor(schema.find((s: any) => s.id === e.target.value))[0][0] } : y) })}>{schema.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select className="select" style={{ width: 120 }} value={x.op} onChange={(e) => onChange({ filters: f.map((y: any, j: number) => j === i ? { ...y, op: e.target.value } : y) })}>{opsFor(p).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {!['empty', 'not_empty', 'checked', 'unchecked'].includes(x.op) && (['select', 'status'].includes(p?.type) ? <select className="select grow" value={x.value ?? ''} onChange={(e) => onChange({ filters: f.map((y: any, j: number) => j === i ? { ...y, value: e.target.value } : y) })}><option value="">—</option>{p.options?.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select> : <input className="input grow" type={['date', 'created_time'].includes(p?.type) ? 'date' : 'text'} value={x.value ?? ''} onChange={(e) => onChange({ filters: f.map((y: any, j: number) => j === i ? { ...y, value: e.target.value } : y) })} />)}
        <button className="icon-btn" aria-label="Remove filter" onClick={() => onChange({ filters: f.filter((_: any, j: number) => j !== i) })}><Icon name="X" size={14} /></button></div>; })}
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ filters: [...f, { prop: schema[0].id, op: opsFor(schema[0])[0][0], value: '' }] })}><Icon name="Plus" size={13} />Add filter</button>
    </div></Popover>}</>;
}
function SortButton({ schema, view, onChange }: any) {
  const [a, setA] = useState<HTMLElement | null>(null); const s = view.sorts ?? [];
  return <><button className={'btn sm ' + (s.length ? '' : 'ghost')} onClick={(e) => setA(e.currentTarget)}><Icon name="ArrowUpDown" size={13} />Sort{s.length ? ' · ' + s.length : ''}</button>
    {a && <Popover anchor={a} onClose={() => setA(null)} width={340}><div style={{ padding: 8 }} className="col">
      {s.map((x: any, i: number) => <div key={i} className="row" style={{ gap: 6, marginBottom: 6 }}><select className="select grow" value={x.prop} onChange={(e) => onChange({ sorts: s.map((y: any, j: number) => j === i ? { ...y, prop: e.target.value } : y) })}>{schema.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><select className="select" style={{ width: 120 }} value={x.dir} onChange={(e) => onChange({ sorts: s.map((y: any, j: number) => j === i ? { ...y, dir: e.target.value } : y) })}><option value="asc">Ascending</option><option value="desc">Descending</option></select><button className="icon-btn" aria-label="Remove sort" onClick={() => onChange({ sorts: s.filter((_: any, j: number) => j !== i) })}><Icon name="X" size={14} /></button></div>)}
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ sorts: [...s, { prop: schema[0].id, dir: 'asc' }] })}><Icon name="Plus" size={13} />Add sort</button></div></Popover>}</>;
}

function CellEditor({ p, row, onCell }: { p: any; row: any; onCell: (rid: string, pid: string, v: any) => void }) {
  const v = row.data[p.id]; const [a, setA] = useState<HTMLElement | null>(null); const [txt, setTxt] = useState(v ?? '');
  useEffect(() => setTxt(v ?? ''), [v]);
  if (READONLY.includes(p.type)) { const err = v && typeof v === 'object' && 'error' in v; return <div className={'cell ro' + (err ? ' danger' : '')} title={err ? v.error : undefined}>{fmtCell(p, v, row.data)}</div>; }
  if (p.type === 'checkbox') return <div className="cell"><Check on={!!v} onChange={(x) => onCell(row.id, p.id, x)} /></div>;
  if (p.type === 'date') return <input className={'cell-input' + (v ? '' : ' empty-date')} type="date" value={v ? toInputDate(typeof v === 'number' ? v : Date.parse(v)) : ''} onChange={(e) => onCell(row.id, p.id, e.target.value || null)} />;
  if (['select', 'status', 'multi_select'].includes(p.type)) { const multi = p.type === 'multi_select'; const vals: string[] = multi ? (v ?? []) : v ? [v] : [];
    return <><div className="cell" onClick={(e) => setA(e.currentTarget)}>{vals.map((x) => <Tag key={x} o={p.options?.find((o: any) => o.id === x)} />)}</div>
      {a && <Popover anchor={a} onClose={() => setA(null)} width={220}><Menu onClose={() => setA(null)} items={[...(p.options ?? []).map((o: any) => ({ label: o.name, checked: vals.includes(o.id), onClick: () => onCell(row.id, p.id, multi ? (vals.includes(o.id) ? vals.filter((y) => y !== o.id) : [...vals, o.id]) : (v === o.id ? null : o.id)) })), { sep: true }, { label: 'Clear', icon: 'X', onClick: () => onCell(row.id, p.id, multi ? [] : null) }]} /></Popover>}</>; }
  if (p.type === 'relation') return <RelationCell p={p} row={row} onCell={onCell} />;
  if (p.type === 'file' || p.type === 'image') return <div className="cell" onClick={async () => { const r = await rpc('files.pick', 'import'); if (r?.[0]) onCell(row.id, p.id, r[0].file.id); }}>{v ? (p.type === 'image' ? <img src={'folio://file/' + v} style={{ height: 24, borderRadius: 3 }} alt="" /> : <span className="chip"><Icon name="Paperclip" size={11} />File</span>) : <span className="faint" style={{ fontSize: 12 }}>Add…</span>}</div>;
  const num = ['number', 'currency'].includes(p.type);
  return <input className={'cell-input' + (num ? ' tnum num' : '')} value={txt} type={num ? 'number' : p.type === 'email' ? 'email' : p.type === 'url' ? 'url' : 'text'} onChange={(e) => setTxt(e.target.value)} onBlur={() => { const nv = num ? (txt === '' ? null : Number(txt)) : txt; if (nv !== (v ?? (num ? null : ''))) onCell(row.id, p.id, nv); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}
function RelationCell({ p, row, onCell }: any) {
  const [a, setA] = useState<HTMLElement | null>(null); const [opts, setOpts] = useState<any[]>([]); const vals: string[] = row.data[p.id] ?? [];
  const open = async (el: HTMLElement) => { setA(el); const td = await ws.getDatabase(p.target); const rs = await ws.rows(p.target); setOpts(rs.map((r: any) => ({ id: r.id, title: String(r.data[td?.schema[0]?.id] ?? 'Untitled') }))); };
  return <><div className="cell" onClick={(e) => open(e.currentTarget)}>{(row.data[p.id + '__titles'] ?? []).map((t: string, i: number) => <span key={i} className="chip"><Icon name="ArrowUpRight" size={10} />{t}</span>)}</div>
    {a && <Popover anchor={a} onClose={() => setA(null)} width={240}>{!p.target ? <div className="faint" style={{ padding: 8, fontSize: 12.5 }}>Choose a related database in the property settings.</div> : <Menu onClose={() => {}} items={opts.map((o) => ({ label: o.title, checked: vals.includes(o.id), onClick: () => onCell(row.id, p.id, vals.includes(o.id) ? vals.filter((x) => x !== o.id) : [...vals, o.id]) }))} />}</Popover>}</>;
}

function TableView({ schema, rows, onCell, onAddRow, onProp, onDelete, onOpen }: any) {
  const menu = useMenu();
  return <div className="dbt-wrap"><table className="dbt"><thead><tr><th className="rn" />{schema.map((p: any) => <th key={p.id} style={{ minWidth: p.type === 'checkbox' ? 80 : 150 }}><button className="th-btn" onClick={() => onProp(p)}><Icon name={tIcon(p.type)} size={13} />{p.name}</button></th>)}<th style={{ width: 44 }}><button className="icon-btn sm" aria-label="Add property" title="Add property" onClick={() => onProp({ id: 'p' + Date.now().toString(36), name: 'Property', type: 'text', _new: true })}><Icon name="Plus" size={14} /></button></th></tr></thead>
    <tbody>{rows.map((r: any, i: number) => <tr key={r.id} onContextMenu={(e) => menu(e, [{ label: 'Open record', icon: 'Maximize2', onClick: () => onOpen(r.id) }, { label: 'Delete record', icon: 'Trash2', danger: true, onClick: () => onDelete(r.id) }])}><td className="rn"><button className="icon-btn sm rn-open" aria-label="Open record" onClick={() => onOpen(r.id)}><Icon name="Maximize2" size={12} /></button><span className="faint tnum rn-n">{i + 1}</span></td>{schema.map((p: any) => <td key={p.id}><CellEditor p={p} row={r} onCell={onCell} /></td>)}<td /></tr>)}
      <tr><td colSpan={schema.length + 2}><button className="btn sm ghost" onClick={onAddRow}><Icon name="Plus" size={13} />New record</button></td></tr></tbody></table></div>;
}
function BoardView({ schema, rows, groupBy, onCell, onOpen, onAdd }: any) {
  const p = schema.find((x: any) => x.id === groupBy); if (!p) return <Empty icon="Kanban" title="Choose a property to group by" text="Add a Select or Status property, then pick it in Group." />;
  const groups = p.type === 'checkbox' ? [{ id: true, name: 'Checked' }, { id: false, name: 'Unchecked' }] : [...(p.options ?? []), { id: null, name: 'No ' + p.name }];
  const [over, setOver] = useState<any>(undefined);
  return <div className="board" style={{ marginTop: 8 }}>{groups.map((g: any) => { const col = rows.filter((r: any) => p.type === 'checkbox' ? !!r.data[p.id] === g.id : (r.data[p.id] ?? null) === g.id); return <div key={String(g.id)} className={'board-col' + (over === g.id ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(g.id); }} onDragLeave={() => setOver(undefined)} onDrop={(e) => { e.preventDefault(); setOver(undefined); const rid = e.dataTransfer.getData('text/x-row'); if (rid) onCell(rid, p.id, g.id); }}>
    <div className="board-h">{g.color ? <Tag o={g} /> : <span>{g.name}</span>}<span className="faint tnum">{col.length}</span></div>
    <div className="col" style={{ gap: 6 }}>{col.map((r: any) => <div key={r.id} className="board-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-row', r.id)} onClick={() => onOpen(r.id)}><div style={{ fontWeight: 500, fontSize: 13.5 }}>{fmtCell(schema[0], r.data[schema[0].id]) || 'Untitled'}</div>{schema.slice(1).filter((x: any) => x.id !== p.id).slice(0, 3).map((x: any) => { const v = fmtCell(x, r.data[x.id], r.data); return v ? <div key={x.id} className="faint ellipsis" style={{ fontSize: 12, marginTop: 3 }}>{v}</div> : null; })}</div>)}
      <button className="btn sm ghost" style={{ justifyContent: 'flex-start' }} onClick={() => onAdd(g.id)}><Icon name="Plus" size={13} />New</button></div></div>; })}</div>;
}
function DbCalendar({ schema, rows, dateProp, onOpen, onCell }: any) {
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return startOfDay(d.getTime()); }); const p = schema.find((x: any) => x.id === dateProp);
  if (!p) return <Empty icon="Calendar" title="Add a date property" text="Calendar views need a Date property." />;
  const m = new Date(month); const first = new Date(m); first.setDate(1 - m.getDay()); const days = Array.from({ length: 42 }, (_, i) => startOfDay(first.getTime() + i * 864e5 + 3 * 36e5));
  const at = (r: any) => { const v = r.data[p.id]; return v ? startOfDay(typeof v === 'number' ? v : Date.parse(v) + new Date().getTimezoneOffset() * 60000) : null; };
  return <div style={{ marginTop: 8 }}><div className="row" style={{ marginBottom: 8 }}><b>{m.toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><div className="grow" /><button className="icon-btn" aria-label="Previous month" onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() - 1); setMonth(d.getTime()); }}><Icon name="ChevronLeft" size={16} /></button><button className="icon-btn" aria-label="Next month" onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() + 1); setMonth(d.getTime()); }}><Icon name="ChevronRight" size={16} /></button></div>
    <div className="month-grid">{days.slice(0, 7).map((d) => <div key={'h' + d} className="mg-h">{new Date(d).toLocaleDateString([], { weekday: 'short' })}</div>)}{days.map((d) => <div key={d} className={'mg-cell' + (new Date(d).getMonth() !== m.getMonth() ? ' out' : '') + (d === startOfDay() ? ' today' : '')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const rid = e.dataTransfer.getData('text/x-row'); if (rid && p.type === 'date') onCell(rid, p.id, toInputDate(d)); }}><div className="mg-d tnum">{new Date(d).getDate()}</div>{rows.filter((r: any) => at(r) === d).map((r: any) => <div key={r.id} className="mg-ev event" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-row', r.id)} onClick={() => onOpen(r.id)}>{fmtCell(schema[0], r.data[schema[0].id]) || 'Untitled'}</div>)}</div>)}</div></div>;
}
function DbTimeline({ schema, rows, dateProp, onOpen }: any) {
  const p = schema.find((x: any) => x.id === dateProp); if (!p) return <Empty icon="ChartGantt" title="Add a date property" />;
  const its = rows.map((r: any) => { const v = r.data[p.id]; const t = v ? (typeof v === 'number' ? v : Date.parse(v)) : null; return t ? { r, t: startOfDay(t + new Date().getTimezoneOffset() * 60000) } : null; }).filter(Boolean).sort((a: any, b: any) => a.t - b.t) as any[];
  if (!its.length) return <Empty icon="ChartGantt" title="No dated records" />;
  const min = its[0].t - 3 * 864e5; const max = its[its.length - 1].t + 7 * 864e5; const W = 30; const n = Math.round((max - min) / 864e5);
  return <div className="timeline" style={{ marginTop: 8 }}><div style={{ width: 240 + n * W, position: 'relative' }}><div className="row tl-head" style={{ paddingLeft: 240 }}>{Array.from({ length: n }, (_, i) => <div key={i} className="tl-day" style={{ width: W }}>{new Date(min + i * 864e5).getDate()}</div>)}</div>{its.map(({ r, t }) => <div key={r.id} className="tl-row"><div className="tl-label ellipsis" onClick={() => onOpen(r.id)}>{fmtCell(schema[0], r.data[schema[0].id]) || 'Untitled'}</div><div className="tl-bar" style={{ left: 240 + ((t - min) / 864e5) * W, width: W * 2 - 6 }} onClick={() => onOpen(r.id)} /></div>)}</div></div>;
}

function RowModal({ schema, rowId, rows, onCell, onClose, onDelete }: any) {
  const r = rows.find((x: any) => x.id === rowId); if (!r) return null;
  return <Modal title={fmtCell(schema[0], r.data[schema[0].id]) || 'Untitled'} onClose={onClose} width={600} footer={<><button className="btn danger" style={{ marginRight: 'auto' }} onClick={onDelete}>Delete record</button><button className="btn primary" onClick={onClose}>Done</button></>}>
    <div className="prop-grid" style={{ gridTemplateColumns: '160px 1fr' }}>{schema.map((p: any) => <React.Fragment key={p.id}><div className="k"><Icon name={tIcon(p.type)} size={14} />{p.name}</div><div className="row-cell"><CellEditor p={p} row={r} onCell={onCell} /></div></React.Fragment>)}</div>
  </Modal>;
}

function PropEditor({ prop, schema, dbs, dbId, onClose, onSave, onDelete }: any) {
  const [p, setP] = useState<any>({ ...prop }); const set = (x: any) => setP({ ...p, ...x }); const [preview, setPreview] = useState('');
  const targetSchema = useAsync(() => p.type === 'rollup' && p.relation ? ws.getDatabase(schema.find((s: any) => s.id === p.relation)?.target) : Promise.resolve(null), [p.type, p.relation])[0];
  return <Modal title={prop._new ? 'New property' : 'Edit property'} onClose={onClose} width={500} footer={<>{!prop._new && schema.length > 1 && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={async () => { if (await confirmDialog({ title: 'Delete property “' + p.name + '”?', text: 'Values in this column are hidden; records are kept.', confirm: 'Delete', danger: true })) onDelete(p.id); }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { const { _new, ...rest } = p; onSave(rest); }}>Save</button></>}>
    <div className="row" style={{ gap: 12 }}><div className="field grow"><label>Name</label><input className="input" autoFocus value={p.name} onChange={(e) => set({ name: e.target.value })} /></div>
      <div className="field" style={{ width: 170 }}><label>Type</label><select className="select" value={p.type} onChange={(e) => set({ type: e.target.value, options: ['select', 'multi_select', 'status'].includes(e.target.value) ? (p.options ?? [{ id: 'o0', name: 'Option 1', color: 'gray' }]) : p.options })}>{PROP_TYPES.map((t) => <option key={t.k} value={t.k}>{t.l}</option>)}</select></div></div>
    {['select', 'multi_select', 'status'].includes(p.type) && <div className="field"><label>Options</label>{(p.options ?? []).map((o: any, i: number) => <div key={o.id} className="row" style={{ gap: 6 }}><select className="select" style={{ width: 96 }} value={o.color} onChange={(e) => set({ options: p.options.map((x: any, j: number) => j === i ? { ...x, color: e.target.value } : x) })}>{COLORS.map((c) => <option key={c}>{c}</option>)}</select><input className="input grow" value={o.name} onChange={(e) => set({ options: p.options.map((x: any, j: number) => j === i ? { ...x, name: e.target.value } : x) })} /><button className="icon-btn" aria-label="Remove option" onClick={() => set({ options: p.options.filter((_: any, j: number) => j !== i) })}><Icon name="X" size={14} /></button></div>)}<button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => set({ options: [...(p.options ?? []), { id: 'o' + Date.now().toString(36), name: 'Option ' + ((p.options?.length ?? 0) + 1), color: COLORS[(p.options?.length ?? 0) % COLORS.length] }] })}><Icon name="Plus" size={13} />Add option</button></div>}
    {p.type === 'currency' && <div className="field"><label>Currency</label><select className="select" value={p.currency ?? 'USD'} onChange={(e) => set({ currency: e.target.value })}>{['USD', 'EUR', 'GBP', 'LKR', 'INR', 'AED', 'JPY', 'AUD', 'CAD'].map((c) => <option key={c}>{c}</option>)}</select></div>}
    {p.type === 'unique_id' && <div className="field"><label>Prefix</label><input className="input" value={p.prefix ?? ''} onChange={(e) => set({ prefix: e.target.value })} placeholder="e.g. BUG-" /></div>}
    {p.type === 'relation' && <div className="field"><label>Related database</label><select className="select" value={p.target ?? ''} onChange={(e) => set({ target: e.target.value })}><option value="">Choose…</option>{dbs.map((d: any) => <option key={d.id} value={d.id}>{d.name}{d.id === dbId ? ' (this database)' : ''}</option>)}</select></div>}
    {p.type === 'rollup' && <><div className="field"><label>Relation property</label><select className="select" value={p.relation ?? ''} onChange={(e) => set({ relation: e.target.value })}><option value="">Choose…</option>{schema.filter((s: any) => s.type === 'relation').map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="row" style={{ gap: 12 }}><div className="field grow"><label>Property to roll up</label><select className="select" value={p.targetProp ?? ''} onChange={(e) => set({ targetProp: e.target.value })}><option value="">Choose…</option>{(targetSchema?.schema ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div><div className="field" style={{ width: 140 }}><label>Calculate</label><select className="select" value={p.fn ?? 'count'} onChange={(e) => set({ fn: e.target.value })}>{[['count', 'Count'], ['sum', 'Sum'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['show', 'Show values']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div></div></>}
    {p.type === 'formula' && <div className="field"><label>Formula</label><textarea className="textarea mono" rows={3} value={p.formula ?? ''} onChange={(e) => set({ formula: e.target.value })} placeholder={'prop("Price") * prop("Quantity")'} />
      <div className="faint" style={{ fontSize: 12 }}>Use prop("Name") to read a property. Functions: if, round, sum, min, max, concat, contains, length, upper, lower, now, today, dateAdd, dateBetween, formatDate, and, or, not, empty. Formulas run in a restricted evaluator — no code execution.</div></div>}
  </Modal>;
}
