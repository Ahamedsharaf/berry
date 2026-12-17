import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useAsync, go, bump, toast, toastError, setTitle, Route, useDebounced } from '../store';
import { ws, J } from '../api';
import { Icon, PageIcon, Empty, Check, Seg, MenuButton, promptDialog, confirmDialog, useMenu } from '../ui';
import { relDay, fmtTime, toInputDate, fromInputDate, toInputDateTime, fromInputDateTime, startOfDay, fmtDate } from '../format';

const VIEWS = [{ k: 'inbox', l: 'Inbox', i: 'Inbox' }, { k: 'today', l: 'Today', i: 'Sun' }, { k: 'upcoming', l: 'Upcoming', i: 'CalendarRange' }, { k: 'overdue', l: 'Overdue', i: 'AlarmClock' }, { k: 'all', l: 'All tasks', i: 'ListTodo' }, { k: 'completed', l: 'Completed', i: 'CircleCheck' }];
const STATUSES = [{ k: 'todo', l: 'To do' }, { k: 'in_progress', l: 'In progress' }, { k: 'waiting', l: 'Waiting' }, { k: 'done', l: 'Done' }];
const PRI = ['None', 'Low', 'Medium', 'High'];
const priColor = (p: number) => ['var(--text-3)', '#1F8FB3', '#C99A1A', '#C2453D'][p] ?? 'var(--text-3)';

export function Tasks({ route }: { route: Route }) {
  const projectId = route.sub === 'project' ? route.id : undefined; const openTask = route.sub === 'task' ? route.id : undefined;
  const [view, setView] = useState<string>(() => projectId ? 'all' : localStorage.getItem('tasks.view') || 'today');
  const [layout, setLayout] = useState<'list' | 'board' | 'calendar' | 'timeline'>(() => (localStorage.getItem('tasks.layout') as any) || 'list');
  const [sel, setSel] = useState<string | undefined>(openTask); const [add, setAdd] = useState('');
  useEffect(() => setSel(openTask), [openTask]);
  const [projects] = useAsync(() => ws.listProjects(), []); const project = (projects ?? []).find((p: any) => p.id === projectId);
  const effView = projectId ? 'all' : layout === 'list' ? view : 'all';
  const [tasks, , reload] = useAsync(() => ws.listTasks(effView, { project_id: projectId }), [effView, projectId]);
  setTitle('tasks:' + (route.id ?? ''), { title: project ? project.name : 'Tasks', icon: project ? project.icon : 'CircleCheck', color: project?.color });
  const quick = async () => { const t = add.trim(); if (!t) return; try { await ws.quickAddTask(t, { project_id: projectId ?? null, ...(view === 'today' && !projectId && !/\b(today|tomorrow|next|in \d)/i.test(t) ? { due_at: new Date().setHours(17, 0, 0, 0) } : {}) }); setAdd(''); reload(); bump(); } catch (e) { toastError(e); } };
  const complete = async (t: any, v: boolean) => { const r = await ws.updateTask(t.id, { status: v ? 'done' : 'todo' }); reload(); bump(); if (v) toast(r.spawned ? 'Completed — next occurrence ' + relDay(r.spawned.due_at) : 'Completed', { label: 'Undo', run: () => ws.updateTask(t.id, { status: 'todo' }).then(() => { if (r.spawned) ws.trashTask(r.spawned.id); reload(); }) }); };
  const list = tasks ?? [];
  return <div className="split">
    <div className="grow col" style={{ minWidth: 0 }}>
      <div className="page" style={{ width: '100%', maxWidth: layout === 'list' ? 920 : 'none', paddingBottom: 16, flex: 'none' }}>
        <div className="page-h"><div className="grow">{project ? <div className="row"><PageIcon icon={project.icon} color={project.color} size={20} /><h1 className="page-title">{project.name}</h1></div> : <h1 className="page-title">Tasks</h1>}
          {project && <div className="row" style={{ marginTop: 8, gap: 10 }}><div className="prog" style={{ width: 160 }}><i style={{ width: (project.total ? Math.round(project.done / project.total * 100) : 0) + '%' }} /></div><span className="faint tnum" style={{ fontSize: 12.5 }}>{project.done}/{project.total} done</span></div>}</div>
          <Seg value={layout} onChange={(v) => { setLayout(v); localStorage.setItem('tasks.layout', v); }} options={[{ value: 'list', label: 'List', icon: 'List' }, { value: 'board', label: 'Board', icon: 'Kanban' }, { value: 'calendar', label: 'Calendar', icon: 'Calendar' }, { value: 'timeline', label: 'Timeline', icon: 'ChartGantt' }]} />
          {project && <MenuButton label="Project options" align="end" items={[{ label: 'Rename project', icon: 'PenLine', onClick: async () => { const n = await promptDialog({ title: 'Rename project', input: project.name, confirm: 'Rename' }); if (n) { await ws.updateProject(project.id, { name: n }); bump(); } } }, { label: project.status === 'done' ? 'Reopen project' : 'Mark project complete', icon: 'CircleCheck', onClick: () => ws.updateProject(project.id, { status: project.status === 'done' ? 'active' : 'done' }).then(bump) }, { sep: true }, { label: 'Delete project', icon: 'Trash2', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Delete project?', text: 'The project moves to the Trash. Its tasks stay in your task list.', confirm: 'Delete', danger: true })) { await ws.trashProject(project.id); bump(); go({ view: 'tasks' }); } } }]}><Icon name="Ellipsis" size={16} /></MenuButton>}
        </div>
        {!projectId && layout === 'list' && <div className="row wrap" style={{ gap: 4, marginBottom: 14 }}>{VIEWS.map((v) => <button key={v.k} className={'chip' + (view === v.k ? ' accent' : '')} style={{ height: 28, padding: '0 10px', gap: 6 }} onClick={() => { setView(v.k); localStorage.setItem('tasks.view', v.k); }}><Icon name={v.i} size={13} />{v.l}</button>)}</div>}
        <div className="add-row big"><Icon name="Plus" size={16} className="faint" /><input className="input bare" placeholder={'Add a task' + (project ? ' to ' + project.name : '') + ' — try “Submit report friday 4pm #work !3”'} value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') quick(); }} aria-label="Add task" /></div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: layout === 'list' ? '0 48px 48px' : '0 24px 24px' }}>
        <div style={{ maxWidth: layout === 'list' ? 824 : 'none', margin: '0 auto', height: layout === 'list' ? undefined : '100%' }}>
          {layout === 'list' && <TaskList tasks={list} sel={sel} onSel={setSel} onComplete={complete} reload={reload} empty={view} />}
          {layout === 'board' && <Board tasks={list.filter((t: any) => true)} onSel={setSel} reload={reload} />}
          {layout === 'calendar' && <TaskCalendar tasks={list} onSel={setSel} reload={reload} />}
          {layout === 'timeline' && <Timeline tasks={list} onSel={setSel} />}
        </div>
      </div>
    </div>
    {sel && <TaskDetail id={sel} projects={projects ?? []} onClose={() => setSel(undefined)} onChange={() => { reload(); bump(); }} />}
  </div>;
}

function TaskRow({ t, sel, onSel, onComplete }: any) {
  const tags: string[] = J(t.tags, []); const overdue = t.due_at && t.status !== 'done' && t.due_at < startOfDay(); const menu = useMenu();
  return <div className={'list-row task-row' + (sel ? ' sel' : '')} onClick={() => onSel(t.id)} onContextMenu={(e) => menu(e, [{ label: 'Open', icon: 'PanelRight', onClick: () => onSel(t.id) }, { label: 'Due today', icon: 'Sun', onClick: () => ws.updateTask(t.id, { due_at: new Date().setHours(17, 0, 0, 0) }).then(bump) }, { label: 'Due tomorrow', icon: 'Sunrise', onClick: () => ws.updateTask(t.id, { due_at: new Date(Date.now() + 864e5).setHours(9, 0, 0, 0) }).then(bump) }, { sep: true }, { label: 'Delete', icon: 'Trash2', danger: true, onClick: () => ws.trashTask(t.id).then(() => { bump(); toast('Task deleted', { label: 'Undo', run: () => ws.restore('task', t.id).then(bump) }); }) }])}>
    <Check round on={t.status === 'done'} onChange={(v) => onComplete(t, v)} label={'Complete ' + t.title} />
    <span className="col grow" style={{ minWidth: 0 }}><span className="ellipsis" style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined, color: t.status === 'done' ? 'var(--text-3)' : undefined }}>{t.title}</span>
      {(t.subtasks > 0 || tags.length > 0 || t.recurrence || t.meeting_id || t.notes) && <span className="row faint" style={{ fontSize: 12, gap: 8 }}>{t.subtasks > 0 && <span className="row" style={{ gap: 3 }}><Icon name="ListTree" size={11} />{t.subtasks_done}/{t.subtasks}</span>}{t.recurrence && <Icon name="Repeat" size={11} />}{t.meeting_id && <Icon name="Mic" size={11} />}{t.notes && <Icon name="AlignLeft" size={11} />}{tags.map((x) => <span key={x}>#{x}</span>)}</span>}</span>
    {t.priority > 0 && <Icon name="Flag" size={13} style={{ color: priColor(t.priority) }} aria-label={PRI[t.priority] + ' priority'} />}
    {t.project_name && <span className="chip" style={{ gap: 5 }}><span style={{ width: 7, height: 7, borderRadius: 2, background: t.project_color || 'var(--text-3)' }} />{t.project_name}</span>}
    {t.due_at ? <span className={'tnum ' + (overdue ? 'danger' : 'faint')} style={{ fontSize: 12, minWidth: 74, textAlign: 'right' }}>{relDay(t.due_at)}{new Date(t.due_at).getHours() !== 9 && new Date(t.due_at).getHours() !== 17 ? ' ' + fmtTime(t.due_at) : ''}</span> : <span style={{ minWidth: 74 }} />}
  </div>;
}
function TaskList({ tasks, sel, onSel, onComplete, empty }: any) {
  if (!tasks.length) { const m: any = { inbox: ['Inbox', 'Inbox zero', 'Tasks without a project land here.'], today: ['Sun', 'Nothing due today', 'Enjoy the space — or add something above.'], upcoming: ['CalendarRange', 'Nothing upcoming', 'Tasks with future due dates appear here.'], overdue: ['CircleCheck', 'Nothing overdue', 'You are all caught up.'], completed: ['CircleCheck', 'No completed tasks yet', ''], all: ['ListTodo', 'No tasks yet', 'Add your first task above.'] }[empty] ?? ['ListTodo', 'No tasks', '']; return <Empty icon={m[0]} title={m[1]} text={m[2]} />; }
  const groups = new Map<string, any[]>(); const g = (t: any) => empty === 'upcoming' ? relDay(t.due_at) : empty === 'completed' ? (t.completed_at ? relDay(t.completed_at) : 'Earlier') : '';
  for (const t of tasks) { const k = g(t); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(t); }
  return <>{[...groups.entries()].map(([k, ts]) => <div key={k} style={{ marginBottom: k ? 16 : 0 }}>{k && <div className="section-title" style={{ color: 'var(--text-2)', fontWeight: 550 }}>{k}</div>}<div className="list lined">{ts.map((t) => <TaskRow key={t.id} t={t} sel={sel === t.id} onSel={onSel} onComplete={onComplete} />)}</div></div>)}</>;
}

function Board({ tasks, onSel, reload }: any) {
  const [over, setOver] = useState<string | null>(null);
  const drop = async (e: React.DragEvent, status: string) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/x-task'); if (id) { await ws.updateTask(id, { status }); reload(); bump(); } };
  return <div className="board">{STATUSES.map((s) => { const col = tasks.filter((t: any) => t.status === s.k); return <div key={s.k} className={'board-col' + (over === s.k ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(s.k); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, s.k)}>
    <div className="board-h"><span>{s.l}</span><span className="faint tnum">{col.length}</span></div>
    <div className="col" style={{ gap: 6 }}>{col.map((t: any) => <div key={t.id} className="board-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-task', t.id)} onClick={() => onSel(t.id)}>
      <div style={{ fontSize: 13.5, fontWeight: 500, textDecoration: t.status === 'done' ? 'line-through' : undefined }}>{t.title}</div>
      <div className="row faint" style={{ fontSize: 12, marginTop: 6, gap: 8 }}>{t.priority > 0 && <Icon name="Flag" size={12} style={{ color: priColor(t.priority) }} />}{t.due_at && <span className={t.due_at < startOfDay() && t.status !== 'done' ? 'danger' : ''}>{relDay(t.due_at)}</span>}{t.project_name && <span className="ellipsis">{t.project_name}</span>}{t.subtasks > 0 && <span>{t.subtasks_done}/{t.subtasks}</span>}</div>
    </div>)}{!col.length && <div className="board-empty">Drop tasks here</div>}</div>
  </div>; })}</div>;
}

function TaskCalendar({ tasks, onSel, reload }: any) {
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); });
  const wk = useStore((s) => s.settings.general.weekStartsOn);
  const m = new Date(month); const first = new Date(m); first.setDate(1 - ((m.getDay() - wk + 7) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  const byDay = new Map<string, any[]>(); for (const t of tasks) if (t.due_at) { const k = new Date(t.due_at).toDateString(); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k)!.push(t); }
  const drop = async (e: React.DragEvent, d: Date) => { e.preventDefault(); const id = e.dataTransfer.getData('text/x-task'); if (!id) return; const t = tasks.find((x: any) => x.id === id); const old = t?.due_at ? new Date(t.due_at) : null; const nd = new Date(d); nd.setHours(old?.getHours() ?? 9, old?.getMinutes() ?? 0); await ws.updateTask(id, { due_at: nd.getTime() }); reload(); bump(); };
  return <div className="col" style={{ height: '100%' }}><div className="row" style={{ marginBottom: 10 }}><h3 style={{ margin: 0, fontSize: 15 }}>{m.toLocaleDateString([], { month: 'long', year: 'numeric' })}</h3><div className="grow" /><button className="icon-btn" aria-label="Previous month" onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() - 1); setMonth(d.getTime()); }}><Icon name="ChevronLeft" size={16} /></button><button className="btn sm" onClick={() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); setMonth(d.getTime()); }}>Today</button><button className="icon-btn" aria-label="Next month" onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() + 1); setMonth(d.getTime()); }}><Icon name="ChevronRight" size={16} /></button></div>
    <div className="month-grid">{days.slice(0, 7).map((d, i) => <div key={'h' + i} className="mg-h">{d.toLocaleDateString([], { weekday: 'short' })}</div>)}
      {days.map((d) => { const items = byDay.get(d.toDateString()) ?? []; const today = d.toDateString() === new Date().toDateString(); return <div key={d.toISOString()} className={'mg-cell' + (d.getMonth() !== m.getMonth() ? ' out' : '') + (today ? ' today' : '')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, d)}><div className="mg-d tnum">{d.getDate()}</div>{items.slice(0, 4).map((t) => <div key={t.id} className={'mg-ev task' + (t.status === 'done' ? ' done' : '')} draggable onDragStart={(e) => e.dataTransfer.setData('text/x-task', t.id)} onClick={() => onSel(t.id)}>{t.title}</div>)}{items.length > 4 && <div className="faint" style={{ fontSize: 11 }}>+{items.length - 4} more</div>}</div>; })}</div></div>;
}

function Timeline({ tasks, onSel }: any) {
  const items = tasks.filter((t: any) => t.due_at).map((t: any) => ({ ...t, s: t.start_at ?? t.due_at - 864e5, e: t.due_at })).sort((a: any, b: any) => a.s - b.s);
  if (!items.length) return <Empty icon="ChartGantt" title="Nothing to show on the timeline" text="Give tasks a start and due date to see them here." />;
  const min = startOfDay(Math.min(...items.map((i: any) => i.s), Date.now() - 2 * 864e5)); const max = startOfDay(Math.max(...items.map((i: any) => i.e), Date.now() + 7 * 864e5)) + 864e5; const days = Math.round((max - min) / 864e5); const W = 36;
  return <div className="timeline" style={{ overflow: 'auto' }}><div style={{ width: 240 + days * W, position: 'relative' }}>
    <div className="row tl-head" style={{ paddingLeft: 240 }}>{Array.from({ length: days }, (_, i) => { const d = new Date(min + i * 864e5); return <div key={i} className={'tl-day' + (d.toDateString() === new Date().toDateString() ? ' today' : '')} style={{ width: W }}>{d.getDate() === 1 || i === 0 ? <b>{d.toLocaleDateString([], { month: 'short' })} </b> : null}{d.getDate()}</div>; })}</div>
    {items.map((t: any) => <div key={t.id} className="tl-row"><div className="tl-label ellipsis" onClick={() => onSel(t.id)}>{t.title}</div><div className="tl-bar" onClick={() => onSel(t.id)} style={{ left: 240 + ((startOfDay(t.s) - min) / 864e5) * W, width: Math.max(W - 6, ((startOfDay(t.e) - startOfDay(t.s)) / 864e5 + 1) * W - 6), background: t.status === 'done' ? 'var(--surface-2)' : (t.project_color || 'var(--accent)') }} title={fmtDate(t.s) + ' → ' + fmtDate(t.e)} /></div>)}
    <div className="tl-now" style={{ left: 240 + ((Date.now() - min) / 864e5) * W }} />
  </div></div>;
}

function TaskDetail({ id, projects, onClose, onChange }: { id: string; projects: any[]; onClose: () => void; onChange: () => void }) {
  const [t, setT] = useState<any>(null); const [subs, , reloadSubs] = useAsync(() => ws.listTasks('subtasks', { project_id: id }), [id]); const [sub, setSub] = useState(''); const [ck, setCk] = useState(''); const [allTasks] = useAsync(() => ws.listTasks('all', { limit: 300 }), []);
  useEffect(() => { ws.getTask(id).then(setT); }, [id]);
  const save = async (patch: any) => { setT({ ...t, ...patch }); try { await ws.updateTask(id, patch); onChange(); } catch (e) { toastError(e); } };
  const saveText = useDebounced((patch: any) => ws.updateTask(id, patch).then(onChange), 500);
  if (!t) return <aside className="detail-panel" />;
  const rec = J(t.recurrence, null as any); const checklist: { text: string; done: boolean }[] = J(t.checklist, []); const tags: string[] = J(t.tags, []); const deps: string[] = J(t.depends_on, []);
  return <aside className="detail-panel" aria-label="Task details">
    <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}><Check round on={t.status === 'done'} onChange={(v) => save({ status: v ? 'done' : 'todo' })} label="Complete" /><span className="faint" style={{ fontSize: 12.5 }}>{t.status === 'done' ? 'Completed' : 'Task'}</span><div className="grow" />
      <button className="icon-btn" aria-label="Delete task" title="Delete" onClick={async () => { await ws.trashTask(id); onChange(); onClose(); toast('Task deleted', { label: 'Undo', run: () => ws.restore('task', id).then(onChange) }); }}><Icon name="Trash2" size={15} /></button><button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="X" size={16} /></button></div>
    <div style={{ padding: '14px 18px 32px', overflow: 'auto', flex: 1 }} className="col">
      <textarea className="input bare" style={{ fontSize: 18, fontWeight: 600, resize: 'none', lineHeight: 1.3, marginBottom: 12 }} rows={2} value={t.title} onChange={(e) => { setT({ ...t, title: e.target.value }); saveText({ title: e.target.value }); }} aria-label="Task title" />
      <div className="prop-grid" style={{ gridTemplateColumns: '100px 1fr' }}>
        <div className="k"><Icon name="CircleDot" size={14} />Status</div><select className="select" value={t.status} onChange={(e) => save({ status: e.target.value })}>{STATUSES.map((s) => <option key={s.k} value={s.k}>{s.l}</option>)}</select>
        <div className="k"><Icon name="Flag" size={14} />Priority</div><select className="select" value={t.priority} onChange={(e) => save({ priority: +e.target.value })}>{PRI.map((p, i) => <option key={i} value={i}>{p}</option>)}</select>
        <div className="k"><Icon name="Layers" size={14} />Project</div><select className="select" value={t.project_id ?? ''} onChange={(e) => save({ project_id: e.target.value || null })}><option value="">No project (Inbox)</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="k"><Icon name="CalendarArrowUp" size={14} />Start</div><input className="input" type="date" value={toInputDate(t.start_at)} onChange={(e) => save({ start_at: fromInputDate(e.target.value) })} />
        <div className="k"><Icon name="CalendarCheck" size={14} />Due</div><input className="input" type="datetime-local" value={toInputDateTime(t.due_at)} onChange={(e) => save({ due_at: fromInputDateTime(e.target.value) })} />
        <div className="k"><Icon name="Bell" size={14} />Remind</div><input className="input" type="datetime-local" value={toInputDateTime(t.remind_at)} onChange={(e) => save({ remind_at: fromInputDateTime(e.target.value) })} />
        <div className="k"><Icon name="Repeat" size={14} />Repeat</div><select className="select" value={rec ? rec.freq + ':' + (rec.interval ?? 1) : ''} onChange={(e) => { const [f, n] = e.target.value.split(':'); save({ recurrence: f ? JSON.stringify({ freq: f, interval: +n }) : null }); }}><option value="">Does not repeat</option><option value="daily:1">Every day</option><option value="weekly:1">Every week</option><option value="weekly:2">Every 2 weeks</option><option value="monthly:1">Every month</option><option value="yearly:1">Every year</option></select>
        <div className="k"><Icon name="Hash" size={14} />Tags</div><input className="input" defaultValue={tags.join(', ')} placeholder="work, home" onBlur={(e) => save({ tags: e.target.value.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean) })} />
      </div>
      {t.meeting_id && <button className="banner" style={{ marginTop: 12, border: 0, textAlign: 'left' }} onClick={() => go({ view: 'meeting', id: t.meeting_id })}><Icon name="Mic" size={14} />From a meeting — open meeting notes<Icon name="ArrowUpRight" size={13} /></button>}
      <div className="rp-h" style={{ marginTop: 20 }}>Notes</div>
      <textarea className="textarea" rows={4} value={t.notes} placeholder="Add details…" onChange={(e) => { setT({ ...t, notes: e.target.value }); saveText({ notes: e.target.value }); }} />
      <div className="rp-h">Checklist {checklist.length ? <span className="tnum">· {checklist.filter((c) => c.done).length}/{checklist.length}</span> : null}</div>
      {checklist.map((c, i) => <div key={i} className="row" style={{ minHeight: 28 }}><Check on={c.done} onChange={(v) => save({ checklist: checklist.map((x, j) => j === i ? { ...x, done: v } : x) })} /><span className="grow" style={{ fontSize: 13.5, textDecoration: c.done ? 'line-through' : undefined, color: c.done ? 'var(--text-3)' : undefined }}>{c.text}</span><button className="icon-btn sm" aria-label="Remove item" onClick={() => save({ checklist: checklist.filter((_, j) => j !== i) })}><Icon name="X" size={12} /></button></div>)}
      <div className="add-row"><Icon name="Plus" size={13} className="faint" /><input className="input bare" placeholder="Add checklist item" value={ck} onChange={(e) => setCk(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ck.trim()) { save({ checklist: [...checklist, { text: ck.trim(), done: false }] }); setCk(''); } }} /></div>
      <div className="rp-h">Subtasks</div>
      {(subs ?? []).map((s: any) => <div key={s.id} className="row" style={{ minHeight: 28 }}><Check round on={s.status === 'done'} onChange={(v) => ws.updateTask(s.id, { status: v ? 'done' : 'todo' }).then(() => { reloadSubs(); onChange(); })} /><span className="grow" style={{ fontSize: 13.5 }}>{s.title}</span></div>)}
      <div className="add-row"><Icon name="Plus" size={13} className="faint" /><input className="input bare" placeholder="Add subtask" value={sub} onChange={(e) => setSub(e.target.value)} onKeyDown={async (e) => { if (e.key === 'Enter' && sub.trim()) { await ws.createTask({ title: sub.trim(), parent_id: id, project_id: t.project_id }); setSub(''); reloadSubs(); onChange(); } }} /></div>
      <div className="rp-h">Blocked by</div>
      {deps.map((d) => { const x = (allTasks ?? []).find((y: any) => y.id === d); return <div key={d} className="row" style={{ minHeight: 28, fontSize: 13.5 }}><Icon name={x?.status === 'done' ? 'CircleCheck' : 'Circle'} size={14} className="faint" /><span className="grow ellipsis">{x?.title ?? 'Task'}</span><button className="icon-btn sm" aria-label="Remove dependency" onClick={() => save({ depends_on: deps.filter((y) => y !== d) })}><Icon name="X" size={12} /></button></div>; })}
      <select className="select" value="" onChange={(e) => e.target.value && save({ depends_on: [...deps, e.target.value] })} aria-label="Add dependency"><option value="">Add a task this depends on…</option>{(allTasks ?? []).filter((x: any) => x.id !== id && !deps.includes(x.id) && x.status !== 'done').slice(0, 200).map((x: any) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
    </div>
  </aside>;
}
