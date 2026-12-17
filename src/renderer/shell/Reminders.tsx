import { useStore, setState, go } from '../store';
import { ws } from '../api';
import { Icon } from '../ui';
export function ReminderCenter() {
  const items = useStore((s) => s.reminders); const snooze = useStore((s) => s.settings.notifications.snoozeMinutes);
  if (!items.length) return null;
  const remove = (key: string) => setState((s) => ({ reminders: s.reminders.filter((x) => x.key !== key) }));
  return <div style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 950, display: 'flex', flexDirection: 'column', gap: 8, width: 320 }} role="region" aria-label="Reminders">
    {items.length > 1 && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => { items.forEach((x) => x.kind === 'reminder' && ws.dismissReminder(x.id)); setState({ reminders: [] }); }}>Dismiss all ({items.length})</button></div>}
    {items.slice(-4).map((x) => <div key={x.key} className="card" style={{ padding: 12, boxShadow: 'var(--shadow-pop)', border: 0 }}>
      <div className="row"><Icon name={x.kind === 'event' ? 'Calendar' : 'Bell'} size={15} className="faint" /><span className="faint" style={{ fontSize: 12 }}>{x.kind === 'event' ? 'Upcoming event' : 'Reminder'}</span></div>
      <div style={{ fontWeight: 550, margin: '6px 0 10px' }}>{x.title}</div>
      <div className="row" style={{ gap: 6 }}>
        {x.kind === 'reminder' && <button className="btn sm" onClick={() => { ws.snoozeReminder(x.id, snooze); remove(x.key); }}>Snooze {snooze} min</button>}
        {x.ref_kind === 'task' && <button className="btn sm" onClick={() => { go({ view: 'tasks', sub: 'task', id: x.ref_id }); }}>Open task</button>}
        <div className="grow" /><button className="btn sm ghost" onClick={() => { if (x.kind === 'reminder') ws.dismissReminder(x.id); remove(x.key); }}>Dismiss</button>
      </div></div>)}
  </div>;
}
