import React, { useState } from 'react';
import { useAsync, go, bump, toast, toastError, setTitle } from '../store';
import { ws } from '../api';
import { Icon, PageIcon, Empty, confirmDialog } from '../ui';
import { ago } from '../format';

const KIND_ICON: Record<string, string> = { page: 'FileText', meeting: 'Mic', task: 'CircleCheck', event: 'Calendar', database: 'Table2', canvas: 'Shapes', file: 'File', project: 'FolderKanban' };
export function Trash() {
  const [items, , reload] = useAsync(() => ws.trash(), []); setTitle('trash:', { title: 'Trash', icon: 'Trash2' });
  const days = 30;
  return <div className="page">
    <div className="page-h"><div className="grow"><h1 className="page-title">Trash</h1><div className="page-sub">Items are permanently deleted after the retention period set in Settings → Storage.</div></div>
      <button className="btn danger" disabled={!(items ?? []).length} onClick={async () => { if (await confirmDialog({ title: 'Empty Trash?', text: (items ?? []).length + ' item(s) will be permanently deleted, including imported files and recordings. This cannot be undone.', confirm: 'Empty Trash', danger: true })) { await ws.emptyTrash(); reload(); bump(); toast('Trash emptied'); } }}><Icon name="Trash2" size={14} />Empty Trash</button></div>
    {!(items ?? []).length ? <Empty icon="Trash2" title="Trash is empty" text="Deleted pages, meetings, tasks, databases and files appear here so you can restore them." /> :
      <div className="list lined">{(items ?? []).map((i: any) => <div key={i.kind + i.id} className="list-row static"><Icon name={KIND_ICON[i.kind] ?? 'File'} size={15} className="faint" /><span className="grow ellipsis">{i.title || 'Untitled'}</span><span className="chip">{i.kind}</span><span className="faint tnum" style={{ fontSize: 12, width: 110, textAlign: 'right' }}>Deleted {ago(i.deleted_at)}</span>
        <button className="btn sm" onClick={async () => { try { await ws.restore(i.kind, i.id); reload(); bump(); toast('Restored “' + (i.title || 'Untitled') + '”'); } catch (e) { toastError(e); } }}><Icon name="Undo2" size={13} />Restore</button>
        <button className="btn sm ghost danger" onClick={async () => { if (await confirmDialog({ title: 'Delete permanently?', text: '“' + (i.title || 'Untitled') + '” will be removed forever.', confirm: 'Delete forever', danger: true })) { await ws.purge(i.kind, i.id); reload(); } }}>Delete forever</button></div>)}</div>}
  </div>;
}
export function Archive() {
  const [items, , reload] = useAsync(() => ws.listPages({ archived: true, limit: 1000 }), []); setTitle('archive:', { title: 'Archive', icon: 'Archive' });
  return <div className="page">
    <div className="page-h"><div className="grow"><h1 className="page-title">Archive</h1><div className="page-sub">Archived pages stay searchable but are hidden from the sidebar and Home.</div></div></div>
    {!(items ?? []).length ? <Empty icon="Archive" title="Nothing archived" text="Archive finished projects or old notes from the page menu to keep your sidebar tidy." /> :
      <div className="list lined">{(items ?? []).map((p: any) => <div key={p.id} className="list-row static"><PageIcon icon={p.icon} color={p.icon_color} size={15} /><button className="link-btn grow ellipsis" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={() => go({ view: 'page', id: p.id })}>{p.title || 'Untitled'}</button><span className="faint tnum" style={{ fontSize: 12 }}>Edited {ago(p.updated_at)}</span>
        <button className="btn sm" onClick={() => ws.updatePage(p.id, { archived: 0 }).then(() => { reload(); bump(); toast('Unarchived'); })}><Icon name="ArchiveRestore" size={13} />Unarchive</button></div>)}</div>}
  </div>;
}
