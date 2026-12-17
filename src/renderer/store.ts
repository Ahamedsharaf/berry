import { useSyncExternalStore, useEffect, useState, useCallback, useRef } from 'react';
import { rpc } from './api';

export type View = 'home' | 'notes' | 'page' | 'meetings' | 'meeting' | 'tasks' | 'calendar' | 'vault' | 'databases' | 'database' | 'canvas' | 'files' | 'templates' | 'archive' | 'trash' | 'settings' | 'ai' | 'projects';
export interface Route { view: View; id?: string; sub?: string }
export interface Tab { key: string; route: Route; back: Route[]; fwd: Route[] }
interface Toast { id: number; text: string; action?: { label: string; run: () => void }; kind?: 'error' }

export interface State {
  tabs: Tab[]; active: string; settings: any; info: any; vault: { configured: boolean; unlocked: boolean; hasRecovery: boolean; categories: string[] };
  toasts: Toast[]; palette: boolean; quick: boolean; titles: Record<string, { title: string; icon?: string | null; color?: string | null }>;
  rev: number; recording: { meetingId: string; startedAt: number } | null; savedAt: number; saveError: string; focus: boolean; reminders: any[]; dark: boolean;
}
const key = () => Math.random().toString(36).slice(2, 9);
let state: State = { tabs: [{ key: 't0', route: { view: 'home' }, back: [], fwd: [] }], active: 't0', settings: null, info: null, vault: { configured: false, unlocked: false, hasRecovery: false, categories: [] }, toasts: [], palette: false, quick: false, titles: {}, rev: 0, recording: null, savedAt: 0, saveError: '', focus: false, reminders: [], dark: false };
const subs = new Set<() => void>();
export const getState = () => state;
export function setState(p: Partial<State> | ((s: State) => Partial<State>)) { state = { ...state, ...(typeof p === 'function' ? p(state) : p) }; subs.forEach((f) => f()); }
export function useStore<T>(sel: (s: State) => T): T { return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => sel(state)); }

export const activeTab = (s = state) => s.tabs.find((t) => t.key === s.active) ?? s.tabs[0];
export function go(route: Route, opts: { newTab?: boolean; replace?: boolean } = {}) {
  setState((s) => {
    if (opts.newTab || (s.settings?.navigation?.openInNewTab && route.id && route.view !== activeTab(s).route.view)) { const t: Tab = { key: key(), route, back: [], fwd: [] }; return { tabs: [...s.tabs, t].slice(-12), active: t.key }; }
    return { tabs: s.tabs.map((t) => t.key === s.active ? { ...t, route, back: opts.replace ? t.back : [...t.back, t.route].slice(-50), fwd: [] } : t) };
  });
  persistTabs();
}
export function back() { setState((s) => ({ tabs: s.tabs.map((t) => t.key === s.active && t.back.length ? { ...t, route: t.back[t.back.length - 1], back: t.back.slice(0, -1), fwd: [t.route, ...t.fwd] } : t) })); persistTabs(); }
export function forward() { setState((s) => ({ tabs: s.tabs.map((t) => t.key === s.active && t.fwd.length ? { ...t, route: t.fwd[0], fwd: t.fwd.slice(1), back: [...t.back, t.route] } : t) })); persistTabs(); }
export function closeTab(k: string) { setState((s) => { if (s.tabs.length === 1) return { tabs: [{ ...s.tabs[0], route: { view: 'home' }, back: [], fwd: [] }] }; const i = s.tabs.findIndex((t) => t.key === k); const tabs = s.tabs.filter((t) => t.key !== k); return { tabs, active: s.active === k ? tabs[Math.max(0, i - 1)].key : s.active }; }); persistTabs(); }
export function newTab() { const t: Tab = { key: key(), route: { view: 'home' }, back: [], fwd: [] }; setState((s) => ({ tabs: [...s.tabs, t], active: t.key })); persistTabs(); }
let tabTimer: any; function persistTabs() { clearTimeout(tabTimer); tabTimer = setTimeout(() => { if (state.settings?.navigation?.restoreTabs) rpc('ws.kvSet', 'ui.tabs', { tabs: state.tabs.map((t) => ({ key: t.key, route: t.route })), active: state.active }).catch(() => {}); }, 600); }
export async function restoreTabs() { try { const t = await rpc('ws.kvGet', 'ui.tabs', null); if (t?.tabs?.length) setState({ tabs: t.tabs.map((x: any) => ({ ...x, back: [], fwd: [] })), active: t.active ?? t.tabs[0].key }); } catch { /* ignore */ } }

let tid = 1;
export function toast(text: string, action?: Toast['action'], kind?: 'error') { const id = tid++; setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action, kind }] })); setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), action ? 6500 : kind === 'error' ? 6000 : 3200); }
export function toastError(e: any) { toast(String(e?.message ?? e).replace(/^Error: /, ''), undefined, 'error'); }
export const bump = () => setState((s) => ({ rev: s.rev + 1 }));
export function setTitle(k: string, v: { title: string; icon?: string | null; color?: string | null }) { const c = state.titles[k]; if (c && c.title === v.title && c.icon === v.icon) return; setState((s) => ({ titles: { ...s.titles, [k]: v } })); }

export async function saveSettings(patch: any) { const s = await rpc('settings.set', patch); setState({ settings: s }); return s; }

/** Load async data, re-running when deps or global revision change. */
export function useAsync<T>(fn: () => Promise<T>, deps: any[], init?: T): [T | undefined, boolean, () => void, (v: T) => void] {
  const rev = useStore((s) => s.rev); const [v, setV] = useState<T | undefined>(init); const [loading, setL] = useState(true); const [n, setN] = useState(0);
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { let ok = true; setL(true); fn().then((r) => { if (ok && alive.current) { setV(r); setL(false); } }).catch((e) => { if (ok) { setL(false); toastError(e); } }); return () => { ok = false; }; }, [...deps, rev, n]);
  return [v, loading, useCallback(() => setN((x) => x + 1), []), setV as any];
}
export function useDebounced<T extends (...a: any[]) => void>(fn: T, ms: number) { const r = useRef<any>(); const f = useRef(fn); f.current = fn; useEffect(() => () => clearTimeout(r.current), []); return useCallback((...a: any[]) => { clearTimeout(r.current); r.current = setTimeout(() => f.current(...a), ms); }, [ms]) as T; }
