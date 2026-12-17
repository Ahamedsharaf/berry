import { useEffect, useState } from 'react';
import { useStore, setState, toast, bump, go, toastError } from '../store';
import { ws, rpc } from '../api';
import { Icon, Seg, Modal, Kbd } from '../ui';
import { mod } from '../format';

type Kind = 'note' | 'task' | 'idea' | 'link' | 'reminder';
export function QuickCapture() {
  const open = useStore((s) => s.quick); const [kind, setKind] = useState<Kind>('note'); const [text, setText] = useState(''); const [img, setImg] = useState<string | null>(null);
  const close = () => { setState({ quick: false }); setText(''); setImg(null); };
  useEffect(() => { if (open) setKind((localStorage.getItem('qc.kind') as Kind) || 'note'); }, [open]);
  if (!open) return null;
  const save = async () => {
    const t = text.trim(); if (!t && !img) return;
    try {
      localStorage.setItem('qc.kind', kind);
      if (kind === 'task') { const task = await ws.quickAddTask(t); toast('Task added' + (task.due_at ? ' for ' + new Date(task.due_at).toLocaleDateString() : ''), { label: 'View', run: () => go({ view: 'tasks' }) }); }
      else if (kind === 'reminder') { const { parseNatural } = await import('../nl'); const r = parseNatural(t); if (!r) { toast('Add a time, e.g. “Call bank tomorrow 10am”', undefined, 'error'); return; } await ws.addReminder({ title: r.rest || t, at: r.at }); toast('Reminder set for ' + new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })); }
      else {
        const lines = t.split('\n'); const title = kind === 'link' ? (lines[0].replace(/^https?:\/\//, '').slice(0, 80)) : lines[0].slice(0, 120);
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        let body = kind === 'link' ? '<p><a href="' + esc(lines[0]) + '">' + esc(lines[0]) + '</a></p>' + lines.slice(1).map((l) => '<p>' + esc(l) + '</p>').join('') : lines.slice(1).map((l) => '<p>' + esc(l) + '</p>').join('');
        let pageTitle = title || (img ? 'Captured image' : 'Quick note');
        const p = await ws.createPage({ title: pageTitle, content: body, tags: JSON.stringify([kind === 'idea' ? 'idea' : kind === 'link' ? 'link' : 'inbox']) });
        if (img) { const f = await rpc('files.addData', 'capture-' + Date.now() + '.png', img.split(',')[1], p.id); await ws.updatePage(p.id, { content: body + '<img src="folio://file/' + f.id + '">' }); }
        toast((kind === 'idea' ? 'Idea' : kind === 'link' ? 'Link' : 'Note') + ' saved', { label: 'Open', run: () => go({ view: 'page', id: p.id }) });
      }
      bump(); close();
    } catch (e) { toastError(e); }
  };
  const paste = async () => { const im = await rpc('clipboard.readImage'); if (im) { setImg(im); return; } const t = await rpc('clipboard.readText'); if (t) { setText((x) => (x ? x + '\n' : '') + t); if (/^https?:\/\//.test(t.trim())) setKind('link'); } };
  const ph = { note: 'Write a note… first line becomes the title', task: 'Pay rent tomorrow 5pm #home !2', idea: 'What’s the idea?', link: 'Paste a link, add a note on the next line', reminder: 'Call the bank tomorrow at 10am' }[kind];
  return <Modal onClose={close} width={560} footer={<><span className="faint row" style={{ marginRight: 'auto', fontSize: 12, gap: 4 }}><Kbd k={mod() + ' ↵'} /> to save</span><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={save} disabled={!text.trim() && !img}>Save</button></>}>
    <div className="row"><Seg value={kind} onChange={setKind} options={[{ value: 'note', label: 'Note', icon: 'FileText' }, { value: 'task', label: 'Task', icon: 'CircleCheck' }, { value: 'idea', label: 'Idea', icon: 'Lightbulb' }, { value: 'link', label: 'Link', icon: 'Link' }, { value: 'reminder', label: 'Reminder', icon: 'Bell' }]} /></div>
    <textarea className="textarea" autoFocus rows={kind === 'task' || kind === 'reminder' ? 2 : 5} placeholder={ph} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); if (e.key === 'Enter' && !e.shiftKey && (kind === 'task' || kind === 'reminder')) { e.preventDefault(); save(); } }}
      onDrop={(e) => { const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) { e.preventDefault(); const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(f); } }} style={{ fontSize: 14.5 }} />
    {img && <div className="row"><img src={img} style={{ maxHeight: 120, borderRadius: 6, border: '1px solid var(--border)' }} alt="Captured" /><button className="btn sm ghost" onClick={() => setImg(null)}>Remove</button></div>}
    <div className="row"><button className="btn sm ghost" onClick={paste}><Icon name="ClipboardPaste" size={14} />Paste from clipboard</button><span className="faint" style={{ fontSize: 12 }}>Clipboard is only read when you click.</span></div>
  </Modal>;
}
