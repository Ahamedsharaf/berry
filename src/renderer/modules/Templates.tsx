import React, { useMemo, useState } from 'react';
import { useAsync, go, bump, toast, toastError, setTitle } from '../store';
import { ws } from '../api';
import { Icon, PageIcon, Empty, Modal, Seg, confirmDialog, MenuButton } from '../ui';
import { createAndOpen } from '../actions';

const CATS = ['All', 'Personal', 'Education', 'Business', 'Technology', 'My templates'];
export function Templates() {
  const [list, , reload] = useAsync(() => ws.listTemplates(), []); const [cat, setCat] = useState('All'); const [q, setQ] = useState(''); const [prev, setPrev] = useState<any>(null);
  setTitle('templates:', { title: 'Templates', icon: 'LayoutTemplate' });
  const shown = (list ?? []).filter((t: any) => (cat === 'All' || t.category === cat) && (!q || (t.name + ' ' + t.description).toLowerCase().includes(q.toLowerCase())));
  const use = async (t: any) => { try { await createAndOpen('page', { templateId: t.id, title: t.name }); toast('Created from “' + t.name + '”'); } catch (e) { toastError(e); } };
  return <div className="page">
    <div className="page-h"><div className="grow"><h1 className="page-title">Templates</h1><div className="page-sub">{(list ?? []).filter((t: any) => t.builtin).length} built-in templates. Duplicate one to make it your own.</div></div>
      <div className="row" style={{ position: 'relative', width: 240 }}><Icon name="Search" size={14} className="faint" style={{ position: 'absolute', left: 10 }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Search templates" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
    <div className="row wrap" style={{ gap: 6, marginBottom: 16 }}>{CATS.map((c) => <button key={c} className={'chip lg' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}<span className="faint tnum">{c === 'All' ? (list ?? []).length : (list ?? []).filter((t: any) => t.category === c).length}</span></button>)}</div>
    {!shown.length ? <Empty icon="LayoutTemplate" title={cat === 'My templates' ? 'No custom templates yet' : 'No templates match'} text={cat === 'My templates' ? 'Open any page and choose ••• → Save as template.' : undefined} /> :
      <div className="grid-cards">{shown.map((t: any) => <div key={t.id} className="tile tpl" role="button" tabIndex={0} onClick={() => setPrev(t)} onKeyDown={(e) => { if (e.key === 'Enter') setPrev(t); }}>
        <div className="row"><span className="tpl-ico"><PageIcon icon={t.icon} size={17} fallback="LayoutTemplate" /></span><div className="grow" />{!t.builtin && <span className="chip">Custom</span>}</div>
        <span className="tile-t">{t.name}</span><span className="tile-d" style={{ minHeight: 34 }}>{t.description}</span>
        <div className="row" style={{ gap: 6, marginTop: 4 }}><button className="btn sm" onClick={(e) => { e.stopPropagation(); use(t); }}>Use</button><button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); setPrev(t); }}>Preview</button><div className="grow" />
          <MenuButton className="icon-btn sm" label="Template options" align="end" items={[{ label: 'Duplicate', icon: 'Copy', onClick: () => ws.duplicateTemplate(t.id).then(() => { reload(); toast('Duplicated to My templates'); }) }, ...(t.builtin ? [] : [{ label: 'Delete', icon: 'Trash2', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Delete template “' + t.name + '”?', confirm: 'Delete', danger: true })) { await ws.deleteTemplate(t.id); reload(); } } }])]}><Icon name="Ellipsis" size={14} /></MenuButton></div>
      </div>)}</div>}
    {prev && <TemplatePreview t={prev} onClose={() => setPrev(null)} onUse={() => { setPrev(null); use(prev); }} />}
  </div>;
}
function TemplatePreview({ t, onClose, onUse }: any) {
  const [full] = useAsync(() => ws.getTemplate(t.id), [t.id]);
  return <Modal title={t.name} sub={t.category + (t.builtin ? ' · Built-in' : ' · Custom')} onClose={onClose} width={720} footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" onClick={onUse}>Use template</button></>}>
    <div className="tpl-preview doc-body ProseMirror" dangerouslySetInnerHTML={{ __html: (full?.content ?? '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/ on\w+="[^"]*"/gi, '') }} />
  </Modal>;
}
