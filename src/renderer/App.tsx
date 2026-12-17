import React, { useEffect, useState, Suspense } from 'react';
import { useStore, setState, getState, activeTab, go, back, forward, closeTab, newTab, saveSettings, restoreTabs, toast, bump, Route } from './store';
import { rpc, onEvent } from './api';
import { Icon, PageIcon, Tip, MenuHost, DialogHost, Kbd } from './ui';
import { Sidebar } from './shell/Sidebar';
import { RightPanel } from './shell/RightPanel';
import { CommandPalette } from './shell/CommandPalette';
import { QuickCapture } from './shell/QuickCapture';
import { Onboarding } from './shell/Onboarding';
import { ReminderCenter } from './shell/Reminders';
import { mod } from './format';
import { createAndOpen } from './actions';
import { Home } from './modules/Home';
import { NotesList, PageView } from './modules/Notes';
import { Meetings, MeetingView } from './modules/Meetings';
import { Tasks } from './modules/Tasks';
import { CalendarView } from './modules/Calendar';
import { VaultView } from './modules/Vault';
import { Databases, DatabaseView } from './modules/Databases';
import { CanvasView } from './modules/Canvas';
import { Files } from './modules/Files';
import { Templates } from './modules/Templates';
import { Trash, Archive } from './modules/Trash';
import { SettingsView } from './modules/Settings';
import { AiWorkspace } from './modules/Ai';

const VIEW_META: Record<string, { label: string; icon: string }> = {
  home: { label: 'Home', icon: 'House' }, notes: { label: 'Notes', icon: 'NotebookPen' }, page: { label: 'Page', icon: 'FileText' }, meetings: { label: 'Meetings', icon: 'Mic' }, meeting: { label: 'Meeting', icon: 'Mic' },
  tasks: { label: 'Tasks', icon: 'CircleCheck' }, calendar: { label: 'Calendar', icon: 'Calendar' }, vault: { label: 'Vault', icon: 'LockKeyhole' }, databases: { label: 'Databases', icon: 'Table2' }, database: { label: 'Database', icon: 'Table2' },
  canvas: { label: 'Canvas', icon: 'Shapes' }, files: { label: 'Files', icon: 'Folder' }, templates: { label: 'Templates', icon: 'LayoutTemplate' }, archive: { label: 'Archive', icon: 'Archive' }, trash: { label: 'Trash', icon: 'Trash2' },
  settings: { label: 'Settings', icon: 'Settings' }, ai: { label: 'AI assistant', icon: 'Sparkles' }, projects: { label: 'Projects', icon: 'Layers' },
};
export const routeKey = (r: Route) => r.view + ':' + (r.id ?? '');
export function routeTitle(r: Route) { const t = getState().titles[routeKey(r)]; return { title: t?.title || VIEW_META[r.view]?.label || r.view, icon: t?.icon ?? VIEW_META[r.view]?.icon, color: t?.color }; }

function applyTheme(s: any, sysDark: boolean) {
  const el = document.documentElement; const dark = s.appearance.theme === 'dark' || (s.appearance.theme === 'system' && sysDark);
  el.dataset.theme = dark ? 'dark' : 'light'; el.dataset.accent = s.appearance.accent; el.dataset.density = s.appearance.density;
  el.dataset.motion = s.accessibility.reducedMotion ? 'reduced' : 'full'; el.dataset.contrast = s.accessibility.highContrast ? 'high' : 'normal'; el.dataset.focusRings = s.accessibility.focusRings ? 'on' : 'off';
  el.style.setProperty('--doc-size', s.editor.fontSize + 'px'); el.style.setProperty('--doc-width', ({ narrow: '620px', normal: '720px', wide: '900px', full: '100%' } as any)[s.editor.docWidth]);
  el.style.setProperty('--sbw', s.appearance.sidebarWidth + 'px'); el.style.zoom = String(s.appearance.uiScale / 100);
  if (s.accessibility.largerTargets) el.style.setProperty('--row', '34px'); else el.style.removeProperty('--row');
  setState({ dark });
}

export function App() {
  const settings = useStore((s) => s.settings); const [sysDark, setSysDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    (async () => {
      const [s, info, v] = await Promise.all([rpc('settings.get'), rpc('app.info'), rpc('vault.status')]);
      setState({ settings: s, info, vault: v });
      if (s.navigation.restoreTabs && s.general.startPage === 'last') await restoreTabs();
      const h = location.hash.replace(/^#\/?/, ''); if (h) { const [view, id] = h.split('/'); go({ view: view as any, id }, { replace: true }); }
      setReady(true);
    })();
    const mq = matchMedia('(prefers-color-scheme: dark)'); const f = () => setSysDark(mq.matches); mq.addEventListener('change', f);
    const offs = [
      onEvent('vault', (p) => setState((s) => ({ vault: { ...s.vault, unlocked: !p.locked } }))),
      onEvent('quick-capture', () => setState({ quick: true })),
      onEvent('navigate', (r) => go(r)),
      onEvent('saved', (t) => setState({ savedAt: t, saveError: '' })),
      onEvent('save-error', (m) => { setState({ saveError: m }); toast(m, undefined, 'error'); }),
      onEvent('backup', async (r) => { setState({ settings: await rpc('settings.get') }); if (r.ok && r.reason === 'manual') toast('Backup complete and verified'); else if (!r.ok) toast(r.error, undefined, 'error'); }),
      onEvent('reminders', (items) => setState((s) => ({ reminders: [...s.reminders, ...items] }))),
      onEvent('integrity-warning', () => toast('The database integrity check reported a problem. Open Settings → Storage to review.', undefined, 'error')),
      onEvent('deep-link', (l: string) => { const m = l.match(/orsenfolio:\/\/(\w+)\/([\w-]+)/); if (m) go({ view: m[1] as any, id: m[2] }); }),
    ];
    return () => { mq.removeEventListener('change', f); offs.forEach((o) => o()); };
  }, []);
  useEffect(() => { if (settings) applyTheme(settings, sysDark); }, [settings, sysDark]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const m = e.ctrlKey || e.metaKey; const s = getState();
      if (m && e.key.toLowerCase() === 'k') { e.preventDefault(); setState({ palette: !s.palette }); }
      else if (m && e.shiftKey && e.code === 'Space') { e.preventDefault(); setState({ quick: true }); }
      else if (m && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); rpc('vault.lock'); toast('Vault locked'); }
      else if (m && !e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); createAndOpen('page'); }
      else if (m && e.key === '\\') { e.preventDefault(); saveSettings({ appearance: { sidebarCollapsed: !s.settings.appearance.sidebarCollapsed } }); }
      else if (m && e.key === '.') { e.preventDefault(); saveSettings({ appearance: { rightPanel: !s.settings.appearance.rightPanel } }); }
      else if (m && e.key.toLowerCase() === 't') { e.preventDefault(); newTab(); }
      else if (m && e.key.toLowerCase() === 'w') { e.preventDefault(); closeTab(s.active); }
      else if (m && e.key === ',') { e.preventDefault(); go({ view: 'settings' }); }
      else if (m && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setState({ focus: !s.focus }); }
      else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); }
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); forward(); }
      else if (m && e.key === 'Tab') { e.preventDefault(); const i = s.tabs.findIndex((t) => t.key === s.active); setState({ active: s.tabs[(i + (e.shiftKey ? -1 : 1) + s.tabs.length) % s.tabs.length].key }); }
      else if (e.key === 'Escape' && s.focus) setState({ focus: false });
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  if (!settings || !ready) return <div style={{ height: '100%', display: 'grid', placeItems: 'center' }} />;
  if (!settings.onboarding.completed) return <MenuHost><Onboarding /><DialogHost /></MenuHost>;
  return <MenuHost><Shell /><CommandPalette /><QuickCapture /><ReminderCenter /><Toasts /><DialogHost /></MenuHost>;
}

function Shell() {
  const tab = useStore((s) => activeTab(s)); const tabs = useStore((s) => s.tabs); const active = useStore((s) => s.active); const focus = useStore((s) => s.focus);
  const rp = useStore((s) => s.settings.appearance.rightPanel); useStore((s) => s.titles);
  const r = tab.route; const hasPanel = r.view === 'page' || r.view === 'meeting';
  return <div className="app">
    {!focus && <Sidebar />}
    <main className="main">
      {!focus && tabs.length > 1 && <div className="tabs" role="tablist">{tabs.map((t) => { const m = routeTitle(t.route); return <div key={t.key} role="tab" aria-selected={t.key === active} className={'tab' + (t.key === active ? ' active' : '')} onClick={() => setState({ active: t.key })} onAuxClick={(e) => { if (e.button === 1) closeTab(t.key); }}>
        <PageIcon icon={m.icon} color={m.color} size={13} /><span className="ellipsis">{m.title}</span><span className="x" role="button" aria-label="Close tab" onClick={(e) => { e.stopPropagation(); closeTab(t.key); }}><Icon name="X" size={12} /></span></div>; })}
        <Tip label="New tab" kbd={mod() + ' T'}><button className="icon-btn sm" style={{ marginBottom: 3 }} onClick={newTab}><Icon name="Plus" size={14} /></button></Tip></div>}
      <TopBar route={r} canBack={tab.back.length > 0} canFwd={tab.fwd.length > 0} hasPanel={hasPanel} />
      <div className="content-wrap">
        <div className="content" id="content" key={tab.key + routeKey(r)}><ViewBoundary><ViewSwitch route={r} /></ViewBoundary></div>
        {hasPanel && rp && !focus && <RightPanel route={r} />}
      </div>
    </main>
  </div>;
}

function TopBar({ route, canBack, canFwd, hasPanel }: { route: Route; canBack: boolean; canFwd: boolean; hasPanel: boolean }) {
  const crumbs = useStore((s) => s.titles['crumbs:' + routeKey(route)] as any) as any; const focus = useStore((s) => s.focus); const rp = useStore((s) => s.settings.appearance.rightPanel);
  const savedAt = useStore((s) => s.savedAt); const saveError = useStore((s) => s.saveError);
  const m = routeTitle(route); const parentView = route.view === 'page' ? 'notes' : route.view === 'meeting' ? 'meetings' : route.view === 'database' ? 'databases' : null;
  const [, setTick] = useState(0); useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 1500); return () => clearInterval(i); }, []);
  const recentlySaved = savedAt && Date.now() - savedAt < 2500;
  return <div className="topbar">
    <Tip label="Back" kbd="Alt ←"><button className="icon-btn" disabled={!canBack} onClick={back}><Icon name="ArrowLeft" size={16} /></button></Tip>
    <Tip label="Forward" kbd="Alt →"><button className="icon-btn" disabled={!canFwd} onClick={forward}><Icon name="ArrowRight" size={16} /></button></Tip>
    <div className="crumbs" style={{ marginLeft: 4 }}>
      {parentView && <><button className="crumb" onClick={() => go({ view: parentView as any })}>{VIEW_META[parentView].label}</button><span className="crumb-sep">/</span></>}
      {(crumbs?.list ?? []).map((c: any) => <React.Fragment key={c.id}><button className="crumb" onClick={() => go({ view: 'page', id: c.id })}>{c.title || 'Untitled'}</button><span className="crumb-sep">/</span></React.Fragment>)}
      <span className="crumb last" aria-current="page"><PageIcon icon={m.icon} color={m.color} size={14} />{m.title}</span>
    </div>
    <div className="grow" />
    {saveError ? <span className="save-ind" style={{ color: 'var(--danger)' }}><Icon name="TriangleAlert" size={13} />Not saved</span> : recentlySaved ? <span className="save-ind"><Icon name="Check" size={13} />Saved</span> : null}
    <Tip label={focus ? 'Exit focus mode' : 'Focus mode'} kbd={mod() + ' ⇧ F'}><button className={'icon-btn' + (focus ? ' on' : '')} onClick={() => setState({ focus: !focus })}><Icon name={focus ? 'Minimize2' : 'Maximize2'} size={15} /></button></Tip>
    {hasPanel && !focus && <Tip label={rp ? 'Hide details' : 'Show details'} kbd={mod() + ' .'}><button className={'icon-btn' + (rp ? ' on' : '')} onClick={() => saveSettings({ appearance: { rightPanel: !rp } })}><Icon name="PanelRight" size={16} /></button></Tip>}
  </div>;
}

function ViewSwitch({ route }: { route: Route }) {
  switch (route.view) {
    case 'home': return <Home />; case 'notes': return <NotesList />; case 'page': return route.id ? <PageView id={route.id} isNew={route.sub === 'new'} /> : <NotesList />;
    case 'meetings': return <Meetings />; case 'meeting': return route.id ? <MeetingView id={route.id} /> : <Meetings />;
    case 'tasks': return <Tasks route={route} />; case 'projects': return <Tasks route={{ view: 'tasks' }} />; case 'calendar': return <CalendarView route={route} />; case 'vault': return <VaultView />;
    case 'databases': return <Databases />; case 'database': return route.id ? <DatabaseView id={route.id} /> : <Databases />;
    case 'canvas': return <CanvasView id={route.id} />; case 'files': return <Files />; case 'templates': return <Templates />;
    case 'archive': return <Archive />; case 'trash': return <Trash />; case 'settings': return <SettingsView section={route.sub} />; case 'ai': return <AiWorkspace />;
    default: return <Home />;
  }
}

function Toasts() { const t = useStore((s) => s.toasts); return <div className="toasts" role="status" aria-live="polite">{t.map((x) => <div key={x.id} className={'toast' + (x.kind === 'error' ? ' error' : '')}><span>{x.text}</span>{x.action && <button onClick={() => { x.action!.run(); setState((s) => ({ toasts: s.toasts.filter((y) => y.id !== x.id) })); }}>{x.action.label}</button>}</div>)}</div>; }

/** Keeps a crash on one screen from taking down the whole window; resets when the route changes (the parent is keyed by route). */
class ViewBoundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error('View error:', err); }
  render() {
    if (!this.state.err) return this.props.children;
    return <div style={{ padding: 48, maxWidth: 560, margin: '8vh auto' }}><h2 style={{ fontSize: 18, margin: '0 0 8px' }}>This screen hit a problem</h2>
      <p className="muted" style={{ fontSize: 13.5 }}>Your data is safe — it is stored separately and was not affected. Go back or open another screen to continue.</p>
      <pre className="faint" style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{this.state.err.message}</pre>
      <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => back()}>Go back</button><button className="btn primary" onClick={() => this.setState({ err: null })}>Try again</button></div></div>;
  }
}
