import React, { useEffect, useMemo, useState } from 'react';
import { useStore, useAsync, go, bump, toast, toastError, setTitle, Route } from '../store';
import { ws, rpc, J } from '../api';
import { Icon, Seg, Modal, Toggle, confirmDialog, Empty } from '../ui';
import { fmtTime, fmtDate, relDay, toInputDateTime, fromInputDateTime, toInputDate, fromInputDate, startOfDay } from '../format';

type Mode = 'month' | 'week' | 'day' | 'agenda';
const HOUR = 48;
const COLORS = ['#315DE4', '#2F8F5B', '#C2453D', '#C99A1A', '#7A4FC4', '#1F8FB3'];

export function CalendarView({ route }: { route: Route }) {
  const wk = useStore((s) => s.settings.general.weekStartsOn);
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('cal.mode') as Mode) || 'month'); const [cursor, setCursor] = useState(startOfDay());
  const [edit, setEdit] = useState<any>(route.sub === 'new' ? { starts_at: new Date().setHours(new Date().getHours() + 1, 0, 0, 0) } : null);
  setTitle('calendar:', { title: 'Calendar', icon: 'Calendar' });
  const range = useMemo(() => { const d = new Date(cursor); if (mode === 'month') { const f = new Date(d.getFullYear(), d.getMonth(), 1); f.setDate(1 - ((f.getDay() - wk + 7) % 7)); return [f.getTime(), f.getTime() + 42 * 864e5]; } if (mode === 'week') { const f = new Date(d); f.setDate(d.getDate() - ((d.getDay() - wk + 7) % 7)); return [f.getTime(), f.getTime() + 7 * 864e5]; } if (mode === 'day') return [cursor, cursor + 864e5]; return [cursor, cursor + 60 * 864e5]; }, [cursor, mode, wk]);
  const [items, , reload] = useAsync(() => ws.calendarRange(range[0], range[1]), [range[0], range[1]]);
  const step = (dir: number) => { const d = new Date(cursor); if (mode === 'month') d.setMonth(d.getMonth() + dir, 1); else if (mode === 'week') d.setDate(d.getDate() + 7 * dir); else if (mode === 'day') d.setDate(d.getDate() + dir); else d.setDate(d.getDate() + 30 * dir); setCursor(startOfDay(d.getTime())); };
  const title = mode === 'month' ? new Date(cursor).toLocaleDateString([], { month: 'long', year: 'numeric' }) : mode === 'day' ? new Date(cursor).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : mode === 'week' ? fmtDate(range[0]) + ' – ' + fmtDate(range[1] - 1, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Next 60 days';
  const open = async (it: any) => { if (it.kind === 'event') setEdit({ id: it.id }); else if (it.kind === 'meeting') go({ view: 'meeting', id: it.id }); else if (it.kind === 'task') go({ view: 'tasks', sub: 'task', id: it.id }); };
  const reschedule = async (it: any, newStart: number) => {
    try { if (it.kind === 'event') { if (it.recurring) { toast('Recurring events move as a series — open the event to change its start.'); return; } const dur = it.end - it.start; await ws.updateEvent(it.id, { starts_at: newStart, ends_at: newStart + dur }); } else if (it.kind === 'task') await ws.updateTask(it.id, { due_at: newStart }); else if (it.kind === 'meeting') await ws.updateMeeting(it.id, { starts_at: newStart }); reload(); bump(); toast('Moved to ' + fmtDate(newStart, { weekday: 'short', month: 'short', day: 'numeric' }) + (it.all_day ? '' : ', ' + fmtTime(newStart))); } catch (e) { toastError(e); }
  };
  return <div className="col" style={{ height: '100%' }}>
    <div className="toolbar" style={{ padding: '12px 24px', borderBottom: 0 }}>
      <h1 className="page-title" style={{ fontSize: 20, minWidth: 0 }}>{title}</h1><div className="grow" />
      <button className="icon-btn" aria-label="Previous" onClick={() => step(-1)}><Icon name="ChevronLeft" size={16} /></button><button className="btn sm" onClick={() => setCursor(startOfDay())}>Today</button><button className="icon-btn" aria-label="Next" onClick={() => step(1)}><Icon name="ChevronRight" size={16} /></button>
      <Seg value={mode} onChange={(m) => { setMode(m); localStorage.setItem('cal.mode', m); }} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'agenda', label: 'Agenda' }]} />
      <div className="vdiv" />
      <button className="icon-btn" title="Import .ics" aria-label="Import calendar file" onClick={() => rpc('import.ics').then((r: any) => { if (r) { toast('Imported ' + r.imported + ' event(s)' + (r.skipped ? ', ' + r.skipped + ' already present' : '')); reload(); } }).catch(toastError)}><Icon name="Import" size={16} /></button>
      <button className="icon-btn" title="Export .ics" aria-label="Export calendar file" onClick={() => rpc('export.ics').then((p) => p && toast('Calendar exported')).catch(toastError)}><Icon name="Share" size={16} /></button>
      <button className="btn primary" onClick={() => setEdit({ starts_at: Math.max(cursor, startOfDay()) + 10 * 36e5 })}><Icon name="Plus" size={14} />Event</button>
    </div>
    <div style={{ flex: 1, minHeight: 0, padding: '0 24px 20px', display: 'flex', flexDirection: 'column' }}>
      {mode === 'month' && <Month start={range[0]} cursor={cursor} items={items ?? []} onOpen={open} onNew={(d) => setEdit({ starts_at: d + 10 * 36e5 })} onDrop={(it, day) => { const o = new Date(it.start); const n = new Date(day); n.setHours(o.getHours(), o.getMinutes()); reschedule(it, n.getTime()); }} onDay={(d) => { setCursor(d); setMode('day'); }} />}
      {(mode === 'week' || mode === 'day') && <TimeGrid start={range[0]} days={mode === 'week' ? 7 : 1} items={items ?? []} onOpen={open} onNew={(t) => setEdit({ starts_at: t })} onDrop={reschedule} />}
      {mode === 'agenda' && <Agenda items={items ?? []} onOpen={open} />}
    </div>
    {edit && <EventModal ev={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); bump(); }} />}
  </div>;
}

function Chip({ it, onOpen, draggable = true }: { it: any; onOpen: (it: any) => void; draggable?: boolean }) {
  return <div className={'mg-ev ' + it.kind + (it.done ? ' done' : '')} style={it.kind === 'event' && it.color ? { ['--ev' as any]: it.color } : undefined} draggable={draggable} onDragStart={(e) => e.dataTransfer.setData('text/x-cal', JSON.stringify(it))} onClick={(e) => { e.stopPropagation(); onOpen(it); }} title={it.title}>
    {it.kind === 'task' ? <Icon name={it.done ? 'CircleCheck' : 'Circle'} size={10} /> : it.kind === 'meeting' ? <Icon name="Mic" size={10} /> : it.kind === 'reminder' ? <Icon name="Bell" size={10} /> : null}
    {!it.all_day && it.kind !== 'task' && <span className="tnum" style={{ opacity: .7 }}>{fmtTime(it.start)}</span>}<span className="ellipsis">{it.title}</span>{it.recurring && <Icon name="Repeat" size={9} />}</div>;
}
function Month({ start, cursor, items, onOpen, onNew, onDrop, onDay }: any) {
  const days = Array.from({ length: 42 }, (_, i) => start + i * 864e5).map((t) => startOfDay(t + 3 * 36e5)); const m = new Date(cursor).getMonth();
  const by = new Map<number, any[]>(); for (const it of items) { const k = startOfDay(it.start); if (!by.has(k)) by.set(k, []); by.get(k)!.push(it); }
  const [over, setOver] = useState<number | null>(null);
  return <div className="month-grid big">{days.slice(0, 7).map((d) => <div key={'h' + d} className="mg-h">{new Date(d).toLocaleDateString([], { weekday: 'short' })}</div>)}
    {days.map((d) => { const its = by.get(d) ?? []; return <div key={d} className={'mg-cell' + (new Date(d).getMonth() !== m ? ' out' : '') + (d === startOfDay() ? ' today' : '') + (over === d ? ' over' : '')} onDoubleClick={() => onNew(d)} onDragOver={(e) => { e.preventDefault(); setOver(d); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); const it = JSON.parse(e.dataTransfer.getData('text/x-cal') || 'null'); if (it) onDrop(it, d); }}>
      <button className="mg-d tnum" onClick={() => onDay(d)}>{new Date(d).getDate()}</button>
      {its.slice(0, 4).map((it, i) => <Chip key={i} it={it} onOpen={onOpen} />)}{its.length > 4 && <button className="mg-more" onClick={() => onDay(d)}>+{its.length - 4} more</button>}
    </div>; })}</div>;
}
function TimeGrid({ start, days, items, onOpen, onNew, onDrop }: any) {
  const cols = Array.from({ length: days }, (_, i) => startOfDay(start + i * 864e5 + 3 * 36e5));
  const ref = React.useRef<HTMLDivElement>(null); useEffect(() => { ref.current?.scrollTo({ top: HOUR * 7.5 }); }, []);
  const [now, setNow] = useState(Date.now()); useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const timeAt = (day: number, y: number) => day + Math.round((y / HOUR) * 4) * 15 * 60000;
  return <div className="col" style={{ flex: 1, minHeight: 0, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
    <div className="tg-head"><div className="tg-gutter" />{cols.map((d) => <div key={d} className={'tg-dh' + (d === startOfDay() ? ' today' : '')}><span>{new Date(d).toLocaleDateString([], { weekday: 'short' })}</span><b className="tnum">{new Date(d).getDate()}</b></div>)}</div>
    <div className="tg-allday"><div className="tg-gutter faint">all-day</div>{cols.map((d) => <div key={d} className="tg-adc">{items.filter((it: any) => it.all_day && startOfDay(it.start) === d).map((it: any, i: number) => <Chip key={i} it={it} onOpen={onOpen} />)}</div>)}</div>
    <div ref={ref} className="tg-body">
      <div className="tg-gutter">{Array.from({ length: 24 }, (_, h) => <div key={h} className="tg-hour faint tnum">{h ? fmtTime(new Date(2000, 0, 1, h).getTime()).replace(':00', '') : ''}</div>)}</div>
      {cols.map((d) => { const evs = items.filter((it: any) => !it.all_day && it.start < d + 864e5 && it.end > d); return <div key={d} className="tg-col" onDoubleClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onNew(timeAt(d, e.clientY - r.top)); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const it = JSON.parse(e.dataTransfer.getData('text/x-cal') || 'null'); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); if (it) onDrop(it, timeAt(d, e.clientY - r.top)); }}>
        {Array.from({ length: 24 }, (_, h) => <div key={h} className="tg-slot" />)}
        {evs.map((it: any, i: number) => { const s = Math.max(it.start, d); const e = Math.min(Math.max(it.end, it.start + 15 * 60000), d + 864e5); return <div key={i} className={'tg-ev ' + it.kind} draggable onDragStart={(ev) => ev.dataTransfer.setData('text/x-cal', JSON.stringify(it))} onClick={(ev) => { ev.stopPropagation(); onOpen(it); }} style={{ top: ((s - d) / 36e5) * HOUR, height: Math.max(20, ((e - s) / 36e5) * HOUR - 2), ['--ev' as any]: it.color || undefined }}><b className="ellipsis">{it.title}</b><span className="tnum">{fmtTime(it.start)}–{fmtTime(it.end)}</span></div>; })}
        {d === startOfDay() && <div className="tg-now" style={{ top: ((now - d) / 36e5) * HOUR }} />}
      </div>; })}
    </div></div>;
}
function Agenda({ items, onOpen }: any) {
  if (!items.length) return <Empty icon="CalendarDays" title="Nothing scheduled" text="Events, meetings and tasks with due dates in the next 60 days appear here." />;
  const g = new Map<number, any[]>(); for (const it of items) { const k = startOfDay(it.start); if (!g.has(k)) g.set(k, []); g.get(k)!.push(it); }
  return <div style={{ overflow: 'auto', maxWidth: 760 }}>{[...g.entries()].map(([d, its]) => <div key={d} className="row" style={{ alignItems: 'flex-start', padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
    <div style={{ width: 130, flex: 'none' }}><div style={{ fontWeight: 600 }}>{relDay(d)}</div><div className="faint" style={{ fontSize: 12 }}>{fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}</div></div>
    <div className="col grow" style={{ gap: 2 }}>{its.map((it: any, i: number) => <button key={i} className="list-row" style={{ minHeight: 32 }} onClick={() => onOpen(it)}><span className={'agenda-dot ' + it.kind} style={it.color ? { background: it.color } : undefined} /><span className="faint tnum" style={{ width: 64, fontSize: 12.5 }}>{it.all_day ? 'All day' : fmtTime(it.start)}</span><span className="grow ellipsis">{it.title}</span><span className="faint" style={{ fontSize: 12, textTransform: 'capitalize' }}>{it.kind}</span></button>)}</div></div>)}</div>;
}

function EventModal({ ev, onClose, onSaved }: { ev: any; onClose: () => void; onSaved: () => void }) {
  const [raw, setRaw] = useState<any>(null);
  useEffect(() => { if (ev?.id) ws.getEvent(ev.id).then(setRaw).catch(toastError); else setRaw({ title: '', starts_at: ev.starts_at, ends_at: ev.starts_at + 36e5, all_day: 0, location: '', notes: '', recurrence: null, remind_min: 10, color: null }); }, [ev?.id]);
  if (!raw) return null;
  const set = (p: any) => setRaw({ ...raw, ...p }); const rec = J(raw.recurrence, null as any);
  const save = async () => { try { if (raw.ends_at < raw.starts_at) throw new Error('The event ends before it starts.'); const data = { title: raw.title || 'Untitled event', starts_at: raw.starts_at, ends_at: raw.ends_at, all_day: raw.all_day ? 1 : 0, location: raw.location, notes: raw.notes, recurrence: raw.recurrence, remind_min: raw.remind_min, color: raw.color }; if (ev.id) await ws.updateEvent(ev.id, data); else await ws.createEvent(data); onSaved(); } catch (e) { toastError(e); } };
  return <Modal title={ev.id ? 'Edit event' : 'New event'} onClose={onClose} footer={<>{ev.id && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={async () => { if (await confirmDialog({ title: 'Delete this event?', text: raw.recurrence ? 'All occurrences of this repeating event will be deleted.' : undefined, confirm: 'Delete', danger: true })) { await ws.trashEvent(ev.id); onSaved(); } }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
    <input className="input" style={{ fontSize: 16, height: 38 }} autoFocus placeholder="Event title" value={raw.title} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
    <label className="row" style={{ fontSize: 13 }}><Toggle on={!!raw.all_day} onChange={(v) => set({ all_day: v ? 1 : 0, starts_at: v ? startOfDay(raw.starts_at) : raw.starts_at, ends_at: v ? startOfDay(raw.starts_at) + 864e5 : raw.ends_at })} label="All day" />All day</label>
    <div className="row" style={{ gap: 12 }}>
      <div className="field grow"><label>Starts</label>{raw.all_day ? <input className="input" type="date" value={toInputDate(raw.starts_at)} onChange={(e) => { const s = startOfDay(fromInputDate(e.target.value)!); set({ starts_at: s, ends_at: Math.max(raw.ends_at, s + 864e5) }); }} /> : <input className="input" type="datetime-local" value={toInputDateTime(raw.starts_at)} onChange={(e) => { const s = fromInputDateTime(e.target.value)!; set({ starts_at: s, ends_at: s + (raw.ends_at - raw.starts_at) }); }} />}</div>
      <div className="field grow"><label>Ends</label>{raw.all_day ? <input className="input" type="date" value={toInputDate(raw.ends_at - 1)} onChange={(e) => set({ ends_at: startOfDay(fromInputDate(e.target.value)!) + 864e5 })} /> : <input className="input" type="datetime-local" value={toInputDateTime(raw.ends_at)} onChange={(e) => set({ ends_at: fromInputDateTime(e.target.value) })} />}</div>
    </div>
    <div className="row" style={{ gap: 12 }}>
      <div className="field grow"><label>Repeat</label><select className="select" value={rec ? rec.freq : ''} onChange={(e) => set({ recurrence: e.target.value ? JSON.stringify({ freq: e.target.value }) : null })}><option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div>
      <div className="field grow"><label>Reminder</label><select className="select" value={raw.remind_min ?? ''} onChange={(e) => set({ remind_min: e.target.value === '' ? null : +e.target.value })}><option value="">None</option><option value="0">At start</option><option value="5">5 minutes before</option><option value="10">10 minutes before</option><option value="30">30 minutes before</option><option value="60">1 hour before</option><option value="1440">1 day before</option></select></div>
    </div>
    <div className="field"><label>Location</label><input className="input" value={raw.location} onChange={(e) => set({ location: e.target.value })} /></div>
    <div className="field"><label>Notes</label><textarea className="textarea" rows={3} value={raw.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
    <div className="row" style={{ gap: 6 }}>{[null, ...COLORS].map((c) => <button key={String(c)} aria-label={c ?? 'Default color'} onClick={() => set({ color: c })} style={{ width: 20, height: 20, borderRadius: 10, padding: 0, border: raw.color === c ? '2px solid var(--text)' : '1px solid var(--border)', background: c ?? 'var(--accent)' }} />)}</div>
  </Modal>;
}
