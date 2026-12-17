import React, { useState } from 'react';
import { useStore, useAsync, go, bump, toast, toastError, saveSettings, setTitle, setState } from '../store';
import { ws } from '../api';
import { Icon, PageIcon, Check, MenuButton } from '../ui';
import { greeting, fmtTime, relDay, ago } from '../format';
import { createAndOpen } from '../actions';

const SECTIONS: Record<string, string> = { capture: 'Quick capture', today: 'Today', meetings: 'Upcoming meetings', recent: 'Continue working', pinned: 'Pinned', deadlines: 'Deadlines' };
export function Home() {
  const s = useStore((st) => st.settings); const [d, , reload] = useAsync(() => ws.home(), []); const [cap, setCap] = useState('');
  setTitle('home:', { title: 'Home', icon: 'House' });
  const order: string[] = s.workspace.homeSections.filter((k: string) => SECTIONS[k]); const hidden: string[] = s.workspace.hiddenSections;
  const visible = order.filter((k) => !hidden.includes(k));
  const move = (k: string, dir: number) => { const o = [...order]; const i = o.indexOf(k); const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; saveSettings({ workspace: { homeSections: o } }); };
  const hide = (k: string) => saveSettings({ workspace: { hiddenSections: [...hidden, k] } });
  const now = new Date();
  const capture = async () => { const t = cap.trim(); if (!t) return; try { if (/^(todo|task)[: ]/i.test(t) || /(tomorrow|today|next |#|!\d)/i.test(t)) { await ws.quickAddTask(t.replace(/^(todo|task)[: ]\s*/i, '')); toast('Task added'); } else { const p = await ws.createPage({ title: t.slice(0, 120), tags: '["inbox"]' }); toast('Note saved', { label: 'Open', run: () => go({ view: 'page', id: p.id }) }); } setCap(''); bump(); } catch (e) { toastError(e); } };
  const sectionMenu = (k: string) => [{ label: 'Move up', icon: 'ArrowUp', onClick: () => move(k, -1) }, { label: 'Move down', icon: 'ArrowDown', onClick: () => move(k, 1) }, { label: 'Hide section', icon: 'EyeOff', onClick: () => hide(k) }];
  const Head = ({ k, extra }: { k: string; extra?: React.ReactNode }) => <div className="section-title home-sec-h">{SECTIONS[k]}{extra}<div className="grow" /><span className="sec-menu"><MenuButton className="icon-btn sm" label={'Options for ' + SECTIONS[k]} items={sectionMenu(k)}><Icon name="Ellipsis" size={14} /></MenuButton></span></div>;
  const blocks: Record<string, () => React.ReactNode> = {
    capture: () => <section key="capture" className="home-sec"><div className="capture"><Icon name="Plus" size={16} className="faint" /><input className="input bare" placeholder="Capture a thought or task… try “Call Sam tomorrow 3pm”" value={cap} onChange={(e) => setCap(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') capture(); }} aria-label="Quick capture" />{cap && <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>↵ to save</span>}</div></section>,
    today: () => <section key="today" className="home-sec"><Head k="today" extra={<span className="muted tnum">{d?.today?.length ? d.today.length : ''}</span>} />
      {d?.today?.length ? <div className="list">{d.today.map((t: any) => <div key={t.id} className="list-row" onClick={() => go({ view: 'tasks', sub: 'task', id: t.id })}><Check round on={t.status === 'done'} label="Complete task" onChange={async () => { await ws.updateTask(t.id, { status: 'done' }); toast('Completed', { label: 'Undo', run: () => ws.updateTask(t.id, { status: 'todo' }).then(reload) }); reload(); }} /><span className="grow ellipsis">{t.title}</span>{t.due_at < new Date().setHours(0, 0, 0, 0) ? <span className="danger" style={{ fontSize: 12 }}>Overdue</span> : <span className="faint tnum" style={{ fontSize: 12 }}>{new Date(t.due_at).getHours() !== 9 || new Date(t.due_at).getMinutes() ? fmtTime(t.due_at) : ''}</span>}</div>)}</div> : <div className="home-empty">Nothing due today.{' '}<button className="link-btn" onClick={() => setState({ quick: true })}>Add a task</button></div>}
      {d?.events?.length ? <div className="list" style={{ marginTop: 6 }}>{d.events.map((e: any, i: number) => <div key={i} className="list-row" onClick={() => go({ view: 'calendar' })}><span className="ev-bar" /><span className="grow ellipsis">{e.title}</span><span className="faint tnum" style={{ fontSize: 12 }}>{e.all_day ? 'All day' : fmtTime(e.start)}</span></div>)}</div> : null}
    </section>,
    meetings: () => <section key="meetings" className="home-sec"><Head k="meetings" />
      {d?.upcomingMeetings?.length ? <div className="list">{d.upcomingMeetings.map((m: any) => <div key={m.id} className="list-row" onClick={() => go({ view: 'meeting', id: m.id })}><Icon name="Mic" size={15} className="faint" /><span className="grow ellipsis">{m.title}</span><span className="faint tnum" style={{ fontSize: 12 }}>{relDay(m.starts_at)}, {fmtTime(m.starts_at)}</span></div>)}</div> : <div className="home-empty">No upcoming meetings. <button className="link-btn" onClick={() => createAndOpen('meeting')}>Start one now</button></div>}
    </section>,
    recent: () => <section key="recent" className="home-sec"><Head k="recent" />
      {d?.recent?.length ? <div className="recent-grid">{d.recent.slice(0, 6).map((p: any) => <button key={p.id} className="recent-card" onClick={() => go({ view: 'page', id: p.id })}><PageIcon icon={p.icon} color={p.icon_color} size={16} /><span className="rc-title ellipsis">{p.title || 'Untitled'}</span><span className="rc-text">{p.text?.replace(/\n/g, ' ') || 'Empty page'}</span><span className="rc-meta tnum">{ago(p.updated_at)}</span></button>)}</div> : <div className="home-empty">Pages you edit will appear here. <button className="link-btn" onClick={() => createAndOpen('page')}>Create a page</button></div>}
    </section>,
    pinned: () => d?.pinned?.length ? <section key="pinned" className="home-sec"><Head k="pinned" /><div className="row wrap" style={{ gap: 6 }}>{d.pinned.map((p: any) => <button key={p.id} className="pin-chip" onClick={() => go({ view: 'page', id: p.id })}><PageIcon icon={p.icon} color={p.icon_color} size={14} /><span className="ellipsis">{p.title || 'Untitled'}</span></button>)}</div></section> : null,
    deadlines: () => d?.deadlines?.length ? <section key="deadlines" className="home-sec"><Head k="deadlines" /><div className="list">{d.deadlines.map((t: any) => <div key={t.id} className="list-row" onClick={() => go({ view: 'tasks', sub: 'task', id: t.id })}><Icon name="Flag" size={14} className="faint" /><span className="grow ellipsis">{t.title}</span>{t.project_name && <span className="chip">{t.project_name}</span>}<span className="faint tnum" style={{ fontSize: 12, minWidth: 70, textAlign: 'right' }}>{relDay(t.due_at)}</span></div>)}</div></section> : null,
  };
  const bs = s.backup; const needBackup = bs.schedule !== 'off' && (!bs.lastBackupAt || Date.now() - bs.lastBackupAt > 3 * 864e5) && (d?.counts?.pages ?? 0) > 3;
  return <div className="page narrow home">
    <header className="home-head">
      {s.workspace.showGreeting && <h1 className="home-greet">{greeting()}</h1>}
      <div className="muted home-date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
    </header>
    {needBackup && <div className="banner warn" style={{ marginBottom: 20 }}><Icon name="CloudAlert" size={15} />{bs.lastBackupAt ? 'Your last backup was ' + ago(bs.lastBackupAt) + '.' : 'Your workspace has not been backed up yet.'}<div className="grow" /><button className="btn sm" onClick={() => go({ view: 'settings', sub: 'backup' })}>Set up backup</button></div>}
    <div className="col" style={{ gap: 30 }}>{visible.map((k) => blocks[k]?.())}</div>
    {hidden.length > 0 && <div style={{ marginTop: 32 }}><MenuButton className="btn sm ghost" label="Show hidden sections" items={hidden.map((k) => ({ label: 'Show ' + SECTIONS[k], icon: 'Eye', onClick: () => saveSettings({ workspace: { hiddenSections: hidden.filter((x) => x !== k) } }) }))}><Icon name="Eye" size={13} />{hidden.length} hidden section{hidden.length > 1 ? 's' : ''}</MenuButton></div>}
  </div>;
}
