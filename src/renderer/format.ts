import { getState } from './store';
const h12 = () => getState().settings?.general?.timeFormat === '12h';
export const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: h12() });
export const fmtDate = (t: number, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Date(t).toLocaleDateString([], o);
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export function relDay(t: number) {
  const d = Math.round((startOfDay(t) - startOfDay()) / 864e5);
  if (d === 0) return 'Today'; if (d === 1) return 'Tomorrow'; if (d === -1) return 'Yesterday';
  if (d > 1 && d < 7) return new Date(t).toLocaleDateString([], { weekday: 'long' });
  return fmtDate(t, new Date(t).getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
export function ago(t: number) { const s = (Date.now() - t) / 1000; if (s < 45) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago'; if (s < 86400) return Math.round(s / 3600) + 'h ago'; if (s < 7 * 86400) return Math.round(s / 86400) + 'd ago'; return fmtDate(t); }
export const fmtBytes = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
export const fmtDur = (ms: number) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(ss).padStart(2, '0'); };
export const toInputDate = (t?: number | null) => { if (!t) return ''; const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const toInputDateTime = (t?: number | null) => { if (!t) return ''; const d = new Date(t); return toInputDate(t) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export const fromInputDate = (s: string) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 9).getTime(); };
export const fromInputDateTime = (s: string) => s ? new Date(s).getTime() : null;
export const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
export const isMac = () => window.folio?.platform === 'darwin';
export const mod = () => (isMac() ? '⌘' : 'Ctrl');
