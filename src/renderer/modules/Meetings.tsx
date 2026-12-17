import React, { useEffect, useRef, useState } from 'react';
import { useStore, useAsync, go, bump, toast, toastError, setTitle, useDebounced, setState, getState } from '../store';
import { ws, rpc, J } from '../api';
import { Icon, Empty, Check, Modal, MenuButton, Seg, Toggle, confirmDialog } from '../ui';
import { fmtDate, fmtTime, relDay, fmtDur, toInputDateTime, fromInputDateTime, ago } from '../format';
import { FolioEditor } from '../editor/Editor';

export const MEETING_TEMPLATES: Record<string, { name: string; agenda: string; notes: string; duration: number }> = {
  standard: { name: 'Standard meeting', agenda: 'Goals\nUpdates\nDecisions needed', notes: '<h3>Notes</h3><p></p>', duration: 30 },
  oneonone: { name: 'One-on-one', agenda: 'Check-in\nWins and blockers\nFeedback\nNext steps', notes: '<h3>Talking points</h3><ul><li><p></p></li></ul>', duration: 30 },
  standup: { name: 'Daily stand-up', agenda: 'Yesterday\nToday\nBlockers', notes: '<p></p>', duration: 15 },
  interview: { name: 'Interview', agenda: 'Introductions\nExperience\nScenario questions\nCandidate questions', notes: '<h3>Strengths</h3><p></p><h3>Concerns</h3><p></p><h3>Recommendation</h3><p></p>', duration: 45 },
  lecture: { name: 'Lecture / class', agenda: 'Topic\nKey concepts\nQuestions', notes: '<h3>Key concepts</h3><ul><li><p></p></li></ul><h3>Questions</h3><p></p>', duration: 60 },
  client: { name: 'Client call', agenda: 'Context\nRequirements\nTimeline and budget\nNext steps', notes: '<p></p>', duration: 45 },
};

export function Meetings() {
  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming'); const [q, setQ] = useState(''); const [newOpen, setNewOpen] = useState(false);
  const [list] = useAsync(() => q.trim() ? ws.listMeetings({ q }) : ws.listMeetings({}), [q]); const [rec] = useAsync(() => rpc('meetings.recoverable'), []);
  setTitle('meetings:', { title: 'Meetings', icon: 'Mic' });
  const now = Date.now(); const all = list ?? [];
  const upcoming = all.filter((m: any) => m.starts_at >= now - 36e5 && m.status !== 'done').sort((a: any, b: any) => a.starts_at - b.starts_at);
  const history = all.filter((m: any) => !(m.starts_at >= now - 36e5 && m.status !== 'done'));
  const shown = q.trim() ? all : tab === 'upcoming' ? upcoming : history;
  const groups = new Map<string, any[]>(); for (const m of shown) { const k = relDay(m.starts_at); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(m); }
  return <div className="page narrow">
    <div className="page-h"><div className="grow"><h1 className="page-title">Meetings</h1></div>
      <button className="btn" onClick={() => setNewOpen(true)}><Icon name="CalendarPlus" size={14} />Schedule</button>
      <button className="btn primary" onClick={async () => { const m = await ws.createMeeting({ title: 'Meeting ' + fmtDate(Date.now(), { month: 'short', day: 'numeric' }), status: 'in_progress', agenda: '', notes: '' }); bump(); go({ view: 'meeting', id: m.id }); }}><Icon name="Mic" size={14} />Start now</button></div>
    {(rec ?? []).length > 0 && <div className="banner warn" style={{ marginBottom: 16 }}><Icon name="LifeBuoy" size={15} />{rec.length} interrupted recording(s) can be recovered.<div className="grow" />{rec.map((r: any) => <button key={r.meetingId} className="btn sm" onClick={async () => { await rpc('meetings.restoreRecovery', r.meetingId); toast('Recording recovered'); bump(); go({ view: 'meeting', id: r.meetingId }); }}>Recover</button>)}</div>}
    <div className="row" style={{ marginBottom: 16 }}><Seg value={tab} onChange={setTab} options={[{ value: 'upcoming', label: 'Upcoming' + (upcoming.length ? ' · ' + upcoming.length : '') }, { value: 'history', label: 'History' }]} /><div className="grow" />
      <div className="row" style={{ position: 'relative', width: 260 }}><Icon name="Search" size={14} className="faint" style={{ position: 'absolute', left: 10 }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Search notes, people, decisions" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
    {!shown.length ? <Empty icon="Mic" title={q ? 'No meetings match' : tab === 'upcoming' ? 'No upcoming meetings' : 'No past meetings'} text={q ? undefined : 'Schedule a meeting or start one now to take notes, record audio and capture action items.'} action={!q && <button className="btn primary" onClick={() => setNewOpen(true)}>Schedule a meeting</button>} /> :
      [...groups.entries()].map(([g, ms]) => <div key={g} style={{ marginBottom: 20 }}><div className="section-title muted" style={{ fontWeight: 550, color: 'var(--text-2)' }}>{g}</div><div className="list">{ms.map((m: any) => <button key={m.id} className="list-row" onClick={() => go({ view: 'meeting', id: m.id })}>
        <span className="tnum faint" style={{ width: 64, fontSize: 12.5 }}>{fmtTime(m.starts_at)}</span><span className="grow ellipsis" style={{ fontWeight: 500 }}>{m.title}</span>
        {m.pinned ? <Icon name="Pin" size={13} className="faint" /> : null}{J(m.participants, []).length ? <span className="faint" style={{ fontSize: 12 }}><Icon name="Users" size={12} /> {J(m.participants, []).length}</span> : null}
        <span className="chip" style={{ minWidth: 0 }}>{m.status === 'done' ? 'Done' : m.status === 'in_progress' ? 'In progress' : m.duration_min + ' min'}</span></button>)}</div></div>)}
    {newOpen && <NewMeeting onClose={() => setNewOpen(false)} />}
  </div>;
}

function NewMeeting({ onClose }: { onClose: () => void }) {
  const def = useStore((s) => s.settings.meetings); const [title, setT] = useState(''); const [tpl, setTpl] = useState(def.defaultTemplate in MEETING_TEMPLATES ? def.defaultTemplate : 'standard');
  const t0 = new Date(); t0.setMinutes(t0.getMinutes() < 30 ? 30 : 60, 0, 0); const [when, setWhen] = useState(toInputDateTime(t0.getTime())); const [dur, setDur] = useState(MEETING_TEMPLATES[tpl].duration); const [people, setPeople] = useState('');
  const create = async () => { const T = MEETING_TEMPLATES[tpl]; const m = await ws.createMeeting({ title: title || T.name, starts_at: fromInputDateTime(when), duration_min: dur, participants: people.split(',').map((x) => x.trim()).filter(Boolean), agenda: T.agenda, notes: T.notes, template: tpl, status: 'scheduled' }); bump(); onClose(); go({ view: 'meeting', id: m.id }); };
  return <Modal title="Schedule a meeting" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={create}>Schedule</button></>}>
    <div className="field"><label>Title</label><input className="input" autoFocus value={title} placeholder={MEETING_TEMPLATES[tpl].name} onChange={(e) => setT(e.target.value)} /></div>
    <div className="row" style={{ gap: 12 }}><div className="field grow"><label>Starts</label><input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></div><div className="field" style={{ width: 120 }}><label>Duration (min)</label><input className="input" type="number" min={5} step={5} value={dur} onChange={(e) => setDur(+e.target.value)} /></div></div>
    <div className="field"><label>Participants</label><input className="input" placeholder="Names, separated by commas" value={people} onChange={(e) => setPeople(e.target.value)} /></div>
    <div className="field"><label>Template</label><div className="row wrap" style={{ gap: 6 }}>{Object.entries(MEETING_TEMPLATES).map(([k, v]) => <button key={k} className={'chip' + (tpl === k ? ' accent' : '')} onClick={() => { setTpl(k); setDur(v.duration); }}>{v.name}</button>)}</div></div>
  </Modal>;
}

export function MeetingView({ id }: { id: string }) {
  const [m, setM] = useState<any>(null); const pending = useRef<any>({});
  const [tasks, , reloadTasks] = useAsync(() => ws.meetingTasks(id), [id]); const [recs, , reloadRecs] = useAsync(() => ws.recordings(id), [id]);
  const [ai, setAi] = useState(''); const [dec, setDec] = useState(''); const [person, setPerson] = useState('');
  useEffect(() => { ws.getMeeting(id).then(setM).catch(toastError); }, [id]);
  useEffect(() => { if (m) setTitle('meeting:' + id, { title: m.title || 'Meeting', icon: 'Mic' }); }, [m?.title]);
  const flush = useDebounced(async () => { const p = pending.current; pending.current = {}; if (Object.keys(p).length) { try { await ws.updateMeeting(id, p); } catch (e) { toastError(e); } } }, 450);
  useEffect(() => () => { if (Object.keys(pending.current).length) ws.updateMeeting(id, pending.current); }, [id]);
  if (!m) return null;
  if (m.deleted_at) return <Empty icon="FileQuestion" title="This meeting is in the Trash" action={<button className="btn" onClick={() => ws.restore('meeting', id).then(() => ws.getMeeting(id).then(setM))}>Restore</button>} />;
  const set = (patch: any, immediate = false) => { setM({ ...m, ...patch }); Object.assign(pending.current, patch); if (immediate) { const p = pending.current; pending.current = {}; ws.updateMeeting(id, p).then(bump); } else flush(); };
  const people: string[] = J(m.participants, []); const decisions: string[] = J(m.decisions, []);
  const addTask = async () => { if (!ai.trim()) return; await ws.quickAddTask(ai.trim(), { meeting_id: id }); setAi(''); reloadTasks(); bump(); };
  return <div className="doc-page meeting-page">
    <div className="row doc-tools" style={{ marginBottom: 6 }}>
      <span className="chip">{m.status === 'done' ? 'Completed' : m.status === 'in_progress' ? 'In progress' : 'Scheduled'}</span>
      <div className="grow" />
      {m.status !== 'done' ? <button className="btn sm" onClick={() => set({ status: 'done' }, true)}><Icon name="Check" size={13} />Mark complete</button> : <button className="btn sm ghost" onClick={() => set({ status: 'scheduled' }, true)}>Reopen</button>}
      <MenuButton label="Meeting options" align="end" items={[{ label: m.pinned ? 'Unpin' : 'Pin meeting', icon: 'Pin', onClick: () => set({ pinned: m.pinned ? 0 : 1 }, true) }, { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: async () => { await ws.trashMeeting(id); bump(); go({ view: 'meetings' }, { replace: true }); toast('Meeting moved to Trash', { label: 'Undo', run: () => ws.restore('meeting', id).then(bump) }); } }]}><Icon name="Ellipsis" size={16} /></MenuButton>
    </div>
    <input className="doc-title" style={{ height: 'auto' }} value={m.title} placeholder="Untitled meeting" onChange={(e) => set({ title: e.target.value })} aria-label="Meeting title" />
    <div className="meeting-meta">
      <label className="mm"><Icon name="Calendar" size={14} /><input className="input bare" type="datetime-local" value={toInputDateTime(m.starts_at)} onChange={(e) => set({ starts_at: fromInputDateTime(e.target.value) })} aria-label="Start time" /></label>
      <label className="mm"><Icon name="Timer" size={14} /><input className="input bare tnum" style={{ width: 36 }} type="number" min={5} step={5} value={m.duration_min} onChange={(e) => set({ duration_min: +e.target.value })} aria-label="Duration in minutes" />min</label>
      <div className="mm" style={{ flexWrap: 'wrap' }}><Icon name="Users" size={14} />{people.map((p) => <span key={p} className="chip">{p}<button className="icon-btn sm" style={{ width: 14, height: 14 }} aria-label={'Remove ' + p} onClick={() => set({ participants: people.filter((x) => x !== p) }, true)}><Icon name="X" size={10} /></button></span>)}
        <input className="input bare" style={{ width: 120 }} placeholder="Add person…" value={person} onChange={(e) => setPerson(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && person.trim()) { set({ participants: [...people, person.trim()] }, true); setPerson(''); } }} /></div>
    </div>
    <Recorder meetingId={id} onSaved={reloadRecs} />
    {(recs ?? []).map((r: any) => <Playback key={r.id} rec={r} onDelete={async () => { if (await confirmDialog({ title: 'Delete this recording?', text: 'The audio file will be permanently removed from this computer.', confirm: 'Delete', danger: true })) { await ws.deleteRecording(r.id); reloadRecs(); } }} />)}
    <div className="m-sec"><div className="m-h">Agenda</div><textarea className="textarea agenda" rows={Math.max(3, (m.agenda || '').split('\n').length)} value={m.agenda} placeholder="One item per line" onChange={(e) => set({ agenda: e.target.value })} /></div>
    <div className="m-sec"><div className="m-h">Notes</div><FolioEditor key={id} content={m.notes} onChange={(html) => set({ notes: html })} placeholder="Take notes… type '/' for blocks" /></div>
    <div className="m-sec"><div className="m-h">Action items <span className="faint tnum" style={{ fontWeight: 450 }}>{(tasks ?? []).length ? (tasks ?? []).filter((t: any) => t.status === 'done').length + '/' + (tasks ?? []).length : ''}</span></div>
      <div className="list">{(tasks ?? []).map((t: any) => <div key={t.id} className="list-row"><Check round on={t.status === 'done'} onChange={(v) => ws.updateTask(t.id, { status: v ? 'done' : 'todo' }).then(reloadTasks)} label="Complete" /><span className="grow ellipsis" style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined, color: t.status === 'done' ? 'var(--text-3)' : undefined }}>{t.title}</span>{t.due_at ? <span className="faint tnum" style={{ fontSize: 12 }}>{relDay(t.due_at)}</span> : null}<button className="icon-btn sm" aria-label="Open task" onClick={() => go({ view: 'tasks', sub: 'task', id: t.id })}><Icon name="ArrowUpRight" size={13} /></button></div>)}</div>
      <div className="add-row"><Icon name="Plus" size={14} className="faint" /><input className="input bare" placeholder="Add an action item — becomes a task (e.g. “Send proposal friday #client”)" value={ai} onChange={(e) => setAi(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addTask(); }} /></div></div>
    <div className="m-sec"><div className="m-h">Decisions</div>
      {decisions.map((d, i) => <div key={i} className="list-row"><Icon name="Gavel" size={14} className="faint" /><span className="grow">{d}</span><button className="icon-btn sm" aria-label="Remove decision" onClick={() => set({ decisions: decisions.filter((_, j) => j !== i) }, true)}><Icon name="X" size={12} /></button></div>)}
      <div className="add-row"><Icon name="Plus" size={14} className="faint" /><input className="input bare" placeholder="Record a decision" value={dec} onChange={(e) => setDec(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && dec.trim()) { set({ decisions: [...decisions, dec.trim()] }, true); setDec(''); } }} /></div></div>
    <div className="m-sec"><div className="m-h">Follow-up</div><textarea className="textarea" rows={3} value={m.follow_up} placeholder="Summary or message to send after the meeting" onChange={(e) => set({ follow_up: e.target.value })} />
      {m.follow_up && <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => { rpc('clipboard.writeText', m.title + '\n\n' + m.follow_up + (decisions.length ? '\n\nDecisions:\n' + decisions.map((d) => '• ' + d).join('\n') : '') + ((tasks ?? []).length ? '\n\nAction items:\n' + (tasks ?? []).map((t: any) => '• ' + t.title).join('\n') : '')); toast('Follow-up copied'); }}><Icon name="Copy" size={13} />Copy summary</button>}</div>
  </div>;
}

function Recorder({ meetingId, onSaved }: { meetingId: string; onSaved: () => void }) {
  const audio = useStore((s) => s.settings.audio); const consent = useStore((s) => s.settings.meetings.consentReminder);
  const [state, setRec] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle'); const [ms, setMs] = useState(0); const [level, setLevel] = useState(0); const [ask, setAsk] = useState(false); const [sys, setSys] = useState(audio.captureSystemAudio); const [note, setNote] = useState('');
  const r = useRef<{ mr?: MediaRecorder; chunks: Blob[]; streams: MediaStream[]; ctx?: AudioContext; raf?: number; start: number; acc: number; marks: { t: number; text: string }[]; first: boolean }>({ chunks: [], streams: [], start: 0, acc: 0, marks: [], first: true });
  const elapsed = () => r.current.acc + (state === 'recording' ? Date.now() - r.current.start : 0);
  useEffect(() => { if (state !== 'recording') return; const i = setInterval(() => setMs(r.current.acc + Date.now() - r.current.start), 250); return () => clearInterval(i); }, [state]);
  useEffect(() => () => { stopAll(); }, []);
  const stopAll = () => { cancelAnimationFrame(r.current.raf!); r.current.streams.forEach((s) => s.getTracks().forEach((t) => t.stop())); r.current.ctx?.close().catch(() => {}); setState({ recording: null } as any); };
  const start = async () => {
    setAsk(false);
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: audio.inputDeviceId !== 'default' ? { exact: audio.inputDeviceId } : undefined, noiseSuppression: audio.noiseSuppression, echoCancellation: audio.echoCancellation } });
      const streams = [mic]; if (sys) { try { const d = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }); d.getVideoTracks().forEach((t) => t.stop()); if (d.getAudioTracks().length) streams.push(d); else toast('System audio is not available on this computer; recording microphone only.'); } catch { toast('System audio was not captured; recording microphone only.'); } }
      const ctx = new AudioContext(); const dest = ctx.createMediaStreamDestination(); const an = ctx.createAnalyser(); an.fftSize = 512;
      for (const s of streams) { const src = ctx.createMediaStreamSource(s); src.connect(dest); src.connect(an); }
      const buf = new Uint8Array(an.fftSize); const tick = () => { an.getByteTimeDomainData(buf); let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128)); setLevel(Math.min(1, peak / 90)); r.current.raf = requestAnimationFrame(tick); }; tick();
      const mime = MediaRecorder.isTypeSupported(audio.format) ? audio.format : 'audio/webm';
      const mr = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: audio.bitrate });
      Object.assign(r.current, { mr, chunks: [], streams, ctx, start: Date.now(), acc: 0, marks: [], first: true });
      mr.ondataavailable = async (e) => { if (!e.data.size) return; r.current.chunks.push(e.data); const b = await blobToB64(e.data); rpc('meetings.saveRecoveryChunk', meetingId, b, r.current.first).catch(() => {}); r.current.first = false; };
      mr.onstop = async () => { setRec('saving'); const blob = new Blob(r.current.chunks, { type: mime }); try { await rpc('meetings.saveRecording', meetingId, await blobToB64(blob), mime, r.current.acc, r.current.marks); await rpc('meetings.clearRecovery', meetingId); toast('Recording saved on this computer'); onSaved(); } catch (e) { toastError(e); } setRec('idle'); setMs(0); };
      mr.start(5000); setRec('recording'); setState({ recording: { meetingId, startedAt: Date.now() } } as any);
    } catch (e: any) { toast(e?.name === 'NotAllowedError' ? 'Microphone access was denied. Allow it in Windows Settings → Privacy → Microphone.' : e?.name === 'NotFoundError' ? 'No microphone was found.' : 'Recording could not start: ' + (e?.message ?? e), undefined, 'error'); stopAll(); }
  };
  const pause = () => { const mr = r.current.mr!; if (mr.state === 'recording') { mr.pause(); r.current.acc += Date.now() - r.current.start; setRec('paused'); } else { mr.resume(); r.current.start = Date.now(); setRec('recording'); } };
  const stop = () => { const mr = r.current.mr!; if (mr.state === 'recording') r.current.acc += Date.now() - r.current.start; mr.stop(); stopAll(); };
  const mark = () => { if (!note.trim()) return; r.current.marks.push({ t: elapsed(), text: note.trim() }); setNote(''); toast('Timestamped note added at ' + fmtDur(elapsed())); };
  if (state === 'idle') return <div className="rec-bar idle">
    <button className="btn" onClick={() => (consent ? setAsk(true) : start())}><span className="rec-dot" />Record audio</button>
    <label className="row faint" style={{ fontSize: 12.5, gap: 6 }}><Toggle on={sys} onChange={setSys} label="Include system audio" />Include system audio</label>
    {ask && <Modal title="Before you record" onClose={() => setAsk(false)} width={460} footer={<><button className="btn" onClick={() => setAsk(false)}>Cancel</button><button className="btn primary" onClick={start}>Everyone agreed — start</button></>}>
      <div className="muted" style={{ fontSize: 13.5 }}>Recording laws differ by country. Make sure everyone in the conversation knows and agrees to being recorded. Audio is stored only on this computer.</div></Modal>}
  </div>;
  return <div className="rec-bar live" role="status" aria-live="polite">
    <span className={'rec-dot' + (state === 'recording' ? ' pulse' : '')} /><span className="tnum" style={{ fontWeight: 600, minWidth: 52 }}>{fmtDur(ms)}</span>
    <span className="meter" aria-label="Input level"><i style={{ width: Math.round(level * 100) + '%' }} /></span>
    <span className="faint" style={{ fontSize: 12.5 }}>{state === 'paused' ? 'Paused' : state === 'saving' ? 'Saving…' : 'Recording'}</span>
    <input className="input" style={{ height: 28, maxWidth: 260 }} placeholder="Timestamped note…" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') mark(); }} />
    <div className="grow" /><button className="btn sm" onClick={pause} disabled={state === 'saving'}><Icon name={state === 'paused' ? 'Play' : 'Pause'} size={13} />{state === 'paused' ? 'Resume' : 'Pause'}</button><button className="btn sm danger solid" onClick={stop} disabled={state === 'saving'}><Icon name="Square" size={12} />Stop</button>
  </div>;
}
function blobToB64(b: Blob): Promise<string> { return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL(b); }); }

function Playback({ rec, onDelete }: { rec: any; onDelete: () => void }) {
  const a = useRef<HTMLAudioElement>(null); const [rate, setRate] = useState(1); const marks: { t: number; text: string }[] = J(rec.marks, []);
  return <div className="playback">
    <div className="row"><Icon name="AudioLines" size={15} className="faint" /><span style={{ fontSize: 13, fontWeight: 500 }}>Recording · {fmtDate(rec.created_at)} {fmtTime(rec.created_at)}</span><span className="faint tnum" style={{ fontSize: 12 }}>{rec.duration_ms ? fmtDur(rec.duration_ms) : ''} · {(rec.size / 1048576).toFixed(1)} MB</span><div className="grow" />
      <select className="select" style={{ width: 76, height: 26, fontSize: 12 }} value={rate} onChange={(e) => { const v = +e.target.value; setRate(v); if (a.current) a.current.playbackRate = v; }} aria-label="Playback speed">{[0.75, 1, 1.25, 1.5, 2].map((x) => <option key={x} value={x}>{x}×</option>)}</select>
      <button className="icon-btn sm" title="Export audio" aria-label="Export audio" onClick={() => rpc('meetings.exportAudio', rec.id).then((p) => p && toast('Audio exported'))}><Icon name="Download" size={14} /></button>
      <button className="icon-btn sm" title="Delete recording" aria-label="Delete recording" onClick={onDelete}><Icon name="Trash2" size={14} /></button></div>
    <audio ref={a} controls preload="metadata" src={'folio://audio/' + rec.id} style={{ width: '100%', marginTop: 8, height: 36 }} />
    {marks.length > 0 && <div className="col" style={{ marginTop: 6 }}>{marks.map((m, i) => <button key={i} className="list-row" style={{ minHeight: 28 }} onClick={() => { if (a.current) { a.current.currentTime = m.t / 1000; a.current.play(); } }}><span className="mono accent-text">{fmtDur(m.t)}</span><span className="grow ellipsis">{m.text}</span></button>)}</div>}
  </div>;
}
