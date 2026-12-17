import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, PageIcon, Tip, useMenu, MenuButton, promptDialog, confirmDialog } from '../ui';
import { useStore, go, activeTab, setState, saveSettings, useAsync, toast, toastError, bump, Route } from '../store';
import { rpc, ws } from '../api';
import { ago, mod } from '../format';
import { LogoMark } from './Logo';
import { createAndOpen } from '../actions';

const PRIMARY: { view: Route['view']; label: string; icon: string; kbd?: string }[] = [
  { view: 'home', label: 'Home', icon: 'House' }, { view: 'notes', label: 'Notes', icon: 'NotebookPen' }, { view: 'meetings', label: 'Meetings', icon: 'Mic' },
  { view: 'tasks', label: 'Tasks', icon: 'CircleCheck' }, { view: 'calendar', label: 'Calendar', icon: 'Calendar' }, { view: 'vault', label: 'Vault', icon: 'LockKeyhole' },
];
const TOOLS: { view: Route['view']; label: string; icon: string }[] = [
  { view: 'databases', label: 'Databases', icon: 'Table2' }, { view: 'canvas', label: 'Canvas', icon: 'Shapes' }, { view: 'files', label: 'Files', icon: 'Folder' },
  { view: 'templates', label: 'Templates', icon: 'LayoutTemplate' }, { view: 'archive', label: 'Archive', icon: 'Archive' },
];

export function Sidebar() {
  const settings = useStore((s) => s.settings); const info = useStore((s) => s.info); const route = useStore((s) => activeTab(s).route); const vault = useStore((s) => s.vault);
  const collapsed = settings.appearance.sidebarCollapsed; const width = settings.appearance.sidebarWidth;
  const [tree] = useAsync(() => ws.pageTree(), []); const [projects] = useAsync(() => ws.listProjects(), []); const [dbs] = useAsync(() => ws.listDatabases(), []);
  const [open, setOpen] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('sb.open') || '{}'); } catch { return {}; } });
  const toggle = (k: string, def = true) => setOpen((o) => { const n = { ...o, [k]: !(o[k] ?? def) }; localStorage.setItem('sb.open', JSON.stringify(n)); return n; });
  const isOpen = (k: string, def = true) => open[k] ?? def;
  const menu = useMenu();
  const notes = (tree ?? []).filter((p: any) => p.kind === 'note');
  const children = useMemo(() => { const m = new Map<string | null, any[]>(); for (const p of notes) { const k = p.parent_id ?? null; if (!m.has(k)) m.set(k, []); m.get(k)!.push(p); } return m; }, [tree]);
  const favs = notes.filter((p: any) => p.favorite);
  const [dragW, setDragW] = useState(false);

  const startResize = (e: React.MouseEvent) => { e.preventDefault(); setDragW(true); const x0 = e.clientX; const w0 = width; let w = w0;
    const mv = (ev: MouseEvent) => { w = Math.min(380, Math.max(200, w0 + ev.clientX - x0)); document.documentElement.style.setProperty('--sbw', w + 'px'); };
    const up = () => { setDragW(false); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); saveSettings({ appearance: { sidebarWidth: Math.round(w) } }); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };

  const pageMenu = (e: React.MouseEvent, p: any) => menu(e, [
    { label: 'Open in new tab', icon: 'PanelTop', onClick: () => go({ view: 'page', id: p.id }, { newTab: true }) },
    { label: 'Open in new window', icon: 'AppWindow', onClick: () => rpc('window.newWindow', 'page/' + p.id) },
    { sep: true },
    { label: 'Add sub-page', icon: 'Plus', onClick: () => createAndOpen('page', { parent_id: p.id }) },
    { label: p.favorite ? 'Remove from favorites' : 'Add to favorites', icon: 'Star', onClick: () => ws.updatePage(p.id, { favorite: p.favorite ? 0 : 1 }).then(bump) },
    { label: 'Rename', icon: 'PenLine', onClick: async () => { const t = await promptDialog({ title: 'Rename page', input: p.title, confirm: 'Rename' }); if (t !== null) { await ws.updatePage(p.id, { title: t }); bump(); } } },
    { label: 'Duplicate', icon: 'Copy', onClick: () => ws.duplicatePage(p.id).then((d: any) => { bump(); go({ view: 'page', id: d.id }); }) },
    { label: 'Copy link', icon: 'Link', onClick: () => { rpc('clipboard.writeText', 'orsenfolio://page/' + p.id); toast('Link copied'); } },
    { label: 'Move to root', icon: 'CornerLeftUp', disabled: !p.parent_id, onClick: () => ws.movePage(p.id, null).then(bump) },
    { label: 'Archive', icon: 'Archive', onClick: () => ws.updatePage(p.id, { archived: 1 }).then(() => { bump(); toast('Archived', { label: 'Undo', run: () => ws.updatePage(p.id, { archived: 0 }).then(bump) }); }) },
    { sep: true },
    { label: 'Move to Trash', icon: 'Trash2', danger: true, onClick: () => ws.trashPage(p.id).then(() => { bump(); toast('Moved to Trash', { label: 'Undo', run: () => ws.restore('page', p.id).then(bump) }); }) },
  ]);

  const onDrop = async (e: React.DragEvent, parent: string | null) => { e.preventDefault(); e.stopPropagation(); const id = e.dataTransfer.getData('text/x-folio-page'); (e.currentTarget as HTMLElement).style.boxShadow = ''; if (!id || id === parent) return; try { await ws.movePage(id, parent); bump(); } catch (err) { toastError(err); } };
  const dragOver = (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/x-folio-page')) { e.preventDefault(); (e.currentTarget as HTMLElement).style.boxShadow = 'inset 0 0 0 1.5px var(--accent)'; } };
  const dragLeave = (e: React.DragEvent) => { (e.currentTarget as HTMLElement).style.boxShadow = ''; };

  const Node = ({ p, depth }: { p: any; depth: number }): React.ReactElement => {
    const kids = children.get(p.id) ?? []; const exp = isOpen('p:' + p.id, false); const active = route.view === 'page' && route.id === p.id;
    return <>
      <div className={'nav-item' + (active ? ' active' : '')} style={{ paddingLeft: 8 + depth * 14 }} draggable onDragStart={(e) => { e.dataTransfer.setData('text/x-folio-page', p.id); e.dataTransfer.effectAllowed = 'move'; }}
        onDragOver={dragOver} onDragLeave={dragLeave} onDrop={(e) => onDrop(e, p.id)} onClick={(e) => go({ view: 'page', id: p.id }, { newTab: e.ctrlKey || e.metaKey })} onContextMenu={(e) => pageMenu(e, p)} role="treeitem" aria-expanded={kids.length ? exp : undefined} tabIndex={0} title={p.title || 'Untitled'}>
        <span className="tree-toggle" onClick={(e) => { e.stopPropagation(); toggle('p:' + p.id, false); }} style={{ visibility: kids.length ? 'visible' : 'hidden' }}><Icon name={exp ? 'ChevronDown' : 'ChevronRight'} size={12} /></span>
        <PageIcon icon={p.icon} color={p.icon_color} size={15} />
        <span className="ellipsis grow">{p.title || 'Untitled'}</span>
        <span className="act"><span className="icon-btn sm" role="button" aria-label="Add sub-page" onClick={(e) => { e.stopPropagation(); createAndOpen('page', { parent_id: p.id }); setOpen((o) => ({ ...o, ['p:' + p.id]: true })); }}><Icon name="Plus" size={13} /></span></span>
      </div>
      {exp && kids.map((k) => <Node key={k.id} p={k} depth={depth + 1} />)}
    </>;
  };

  const Section = ({ k, label, children: c, action, def = true }: { k: string; label: string; children: React.ReactNode; action?: React.ReactNode; def?: boolean }) => <div className="sb-section hide-c">
    <div className="row" style={{ gap: 0 }}><button className="sb-label" onClick={() => toggle(k, def)} aria-expanded={isOpen(k, def)}>{label}<span className="chev"><Icon name={isOpen(k, def) ? 'ChevronDown' : 'ChevronRight'} size={12} /></span></button>{action}</div>
    {isOpen(k, def) && c}
  </div>;

  const bs = settings.backup; const backupOverdue = bs.schedule !== 'off' && (!bs.lastBackupAt || Date.now() - bs.lastBackupAt > ({ hourly: 36e5, daily: 864e5, weekly: 6048e5 } as any)[bs.schedule] * 2);
  const NavBtn = ({ view, label, icon, extra, sub }: { view: Route['view']; label: string; icon: string; extra?: React.ReactNode; sub?: string }) => {
    // Exactly one sidebar item is active: the backup shortcut owns Settings → Backup, the Settings item owns every other section.
    const act = view === 'settings' ? route.view === 'settings' && (sub ? (route as any).sub === sub : (route as any).sub !== 'backup') :
      route.view === view || (view === 'notes' && route.view === 'page') || (view === 'meetings' && route.view === 'meeting') || (view === 'databases' && route.view === 'database');
    const b = <button className={'nav-item' + (act ? ' active' : '')} onClick={(e) => go(sub ? ({ view, sub } as any) : { view }, { newTab: e.ctrlKey || e.metaKey })} aria-current={act ? 'page' : undefined}><span className="ico"><Icon name={icon} size={16} /></span><span className="hide-c grow ellipsis">{label}</span>{extra}</button>;
    return collapsed ? <Tip label={label} side="right">{b}</Tip> : b;
  };

  return <nav className={'sidebar' + (collapsed ? ' collapsed' : '')} style={{ ['--sbw' as any]: width + 'px' }} aria-label="Sidebar">
    <div className="sb-top">
      <div className="row" style={{ gap: 2 }}>
        <MenuButton className="ws-switch" label="Switch workspace" items={() => [
          { header: 'Workspaces' }, ...(info?.workspaces ?? []).map((w: any) => ({ label: w.name, icon: 'Box', checked: w.id === info?.workspace?.id, onClick: () => rpc('workspace.switch', w.id).then(() => location.reload()) })),
          { sep: true }, { label: 'New workspace…', icon: 'Plus', onClick: async () => { const n = await promptDialog({ title: 'New workspace', placeholder: 'Workspace name', confirm: 'Create' }); if (n) { await rpc('workspace.create', n); location.reload(); } } },
          { label: 'Rename workspace…', icon: 'PenLine', onClick: async () => { const n = await promptDialog({ title: 'Rename workspace', input: info?.workspace?.name, confirm: 'Rename' }); if (n) { await rpc('workspace.rename', info.workspace.id, n); location.reload(); } } },
        ]}>
          <LogoMark size={22} /><span className="ws-name ellipsis grow hide-c">{info?.workspace?.name ?? 'Workspace'}</span><span className="hide-c faint"><Icon name="ChevronsUpDown" size={14} /></span>
        </MenuButton>
        {!collapsed && <Tip label="Collapse sidebar" kbd={mod() + ' \\'}><button className="icon-btn" onClick={() => saveSettings({ appearance: { sidebarCollapsed: true } })}><Icon name="PanelLeftClose" size={16} /></button></Tip>}
      </div>
      {collapsed ? <Tip label="Expand sidebar" side="right"><button className="nav-item" onClick={() => saveSettings({ appearance: { sidebarCollapsed: false } })}><span className="ico"><Icon name="PanelLeftOpen" size={16} /></span></button></Tip> : null}
      {collapsed ? <Tip label="Search" kbd={mod() + ' K'} side="right"><button className="nav-item" onClick={() => setState({ palette: true })}><span className="ico"><Icon name="Search" size={16} /></span></button></Tip> :
        <button className="search-btn" onClick={() => setState({ palette: true })}><Icon name="Search" size={16} className="ico" /><span className="grow" style={{ textAlign: 'left' }}>Search</span><span className="kbd">{mod()} K</span></button>}
      {collapsed ? <Tip label="New" side="right"><button className="nav-item" onClick={() => createAndOpen('page')}><span className="ico"><Icon name="SquarePen" size={16} /></span></button></Tip> :
        <MenuButton className="search-btn" label="Create new" items={[
          { label: 'Page', icon: 'FileText', hint: mod() + ' N', onClick: () => createAndOpen('page') }, { label: 'Meeting', icon: 'Mic', onClick: () => createAndOpen('meeting') },
          { label: 'Task', icon: 'CircleCheck', onClick: () => setState({ quick: true }) }, { label: 'Event', icon: 'CalendarPlus', onClick: () => go({ view: 'calendar', sub: 'new' }) },
          { label: 'Database', icon: 'Table2', onClick: () => createAndOpen('database') }, { label: 'Canvas', icon: 'Shapes', onClick: () => createAndOpen('canvas') },
          { label: 'From template…', icon: 'LayoutTemplate', onClick: () => go({ view: 'templates' }) }, { sep: true }, { label: 'Quick capture', icon: 'Zap', hint: mod() + ' ⇧ Space', onClick: () => setState({ quick: true }) },
        ]}><Icon name="SquarePen" size={16} /><span className="grow" style={{ textAlign: 'left' }}>New</span></MenuButton>}
    </div>
    <div className="sb-scroll" role="tree">
      <div className="col" style={{ gap: 1 }}>{PRIMARY.map((n) => <NavBtn key={n.view} {...n} extra={n.view === 'vault' && vault.configured ? <span className="hide-c faint" style={{ marginLeft: 'auto' }}><Icon name={vault.unlocked ? 'LockOpen' : 'Lock'} size={13} /></span> : undefined} />)}</div>
      {favs.length > 0 && <Section k="favorites" label="Favorites">{favs.map((p: any) => <div key={'f' + p.id} className={'nav-item' + (route.view === 'page' && route.id === p.id ? ' active' : '')} onClick={() => go({ view: 'page', id: p.id })} onContextMenu={(e) => pageMenu(e, p)}><PageIcon icon={p.icon} color={p.icon_color} size={15} /><span className="ellipsis grow">{p.title || 'Untitled'}</span></div>)}</Section>}
      <Section k="pages" label="Pages" action={!collapsed ? <Tip label="New page"><button className="icon-btn sm" onClick={() => createAndOpen('page')}><Icon name="Plus" size={14} /></button></Tip> : undefined}>
        <div onDragOver={dragOver} onDragLeave={dragLeave} onDrop={(e) => onDrop(e, null)} style={{ borderRadius: 6, minHeight: 8 }}>
          {(children.get(null) ?? []).slice(0, 200).map((p) => <Node key={p.id} p={p} depth={0} />)}
          {!(children.get(null) ?? []).length && <button className="nav-item faint" onClick={() => createAndOpen('page')}><span className="ico"><Icon name="Plus" size={15} /></span>Add a page</button>}
          {(children.get(null) ?? []).length > 200 && <button className="nav-item faint" onClick={() => go({ view: 'notes' })}>All {(children.get(null) ?? []).length} pages…</button>}
        </div>
      </Section>
      <Section k="projects" label="Projects" def={true} action={!collapsed ? <Tip label="New project"><button className="icon-btn sm" onClick={async () => { const n = await promptDialog({ title: 'New project', placeholder: 'Project name', confirm: 'Create' }); if (n) { const p = await ws.createProject({ name: n }); bump(); go({ view: 'tasks', sub: 'project', id: p.id }); } }}><Icon name="Plus" size={14} /></button></Tip> : undefined}>
        {(projects ?? []).map((p: any) => <button key={p.id} className={'nav-item' + (route.view === 'tasks' && route.id === p.id ? ' active' : '')} onClick={() => go({ view: 'tasks', sub: 'project', id: p.id })}><PageIcon icon={p.icon} color={p.color} size={15} /><span className="ellipsis grow">{p.name}</span><span className="count">{p.total - p.done || ''}</span></button>)}
        {!(projects ?? []).length && <div className="faint" style={{ fontSize: 12.5, padding: '4px 8px' }}>No projects yet</div>}
      </Section>
      {(dbs ?? []).length > 0 && <Section k="collections" label="Collections">{(dbs ?? []).slice(0, 12).map((d: any) => <button key={d.id} className={'nav-item' + (route.view === 'database' && route.id === d.id ? ' active' : '')} onClick={() => go({ view: 'database', id: d.id })}><PageIcon icon={d.icon} size={15} fallback="Table2" /><span className="ellipsis grow">{d.name}</span><span className="count">{d.rows}</span></button>)}</Section>}
      <Section k="tools" label="Tools" def={false}>{TOOLS.map((t) => <NavBtn key={t.view} {...t} />)}</Section>
      {collapsed && <div className="col" style={{ gap: 1, marginTop: 12 }}>{TOOLS.map((t) => <NavBtn key={t.view} {...t} />)}</div>}
    </div>
    <div className="sb-bottom">
      {backupOverdue || bs.lastError ? <NavBtn view="settings" sub="backup" label={bs.lastError ? 'Backup failed' : bs.lastBackupAt ? 'Backup overdue' : 'Set up backup'} icon="CloudAlert" extra={<span className="dot hide-c" style={{ background: 'var(--warning)', marginLeft: 'auto' }} />} /> :
        <button className="nav-item" onClick={() => go({ view: 'settings', sub: 'backup' })} title={bs.lastBackupFile}><span className="ico"><Icon name="Cloud" size={16} /></span><span className="hide-c grow ellipsis">Backed up {bs.lastBackupAt ? ago(bs.lastBackupAt) : ''}</span></button>}
      <NavBtn view="settings" label="Settings" icon="Settings" />
      <NavBtn view="trash" label="Trash" icon="Trash2" />
    </div>
    {!collapsed && <div className={'resizer' + (dragW ? ' dragging' : '')} onMouseDown={startResize} onDoubleClick={() => saveSettings({ appearance: { sidebarWidth: 248 } })} role="separator" aria-orientation="vertical" aria-label="Resize sidebar" />}
  </nav>;
}
