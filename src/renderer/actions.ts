import { ws, rpc } from './api';
import { go, bump, toastError } from './store';
export async function createAndOpen(kind: 'page' | 'meeting' | 'database' | 'canvas', extra: any = {}) {
  try {
    if (kind === 'page') { const p = await ws.createPage({ title: '', ...extra }); bump(); go({ view: 'page', id: p.id, sub: 'new' }); return p; }
    if (kind === 'meeting') { const m = await ws.createMeeting({ title: extra.title ?? 'New meeting', starts_at: extra.starts_at ?? Date.now(), ...extra }); bump(); go({ view: 'meeting', id: m.id }); return m; }
    if (kind === 'database') { const d = await ws.createDatabase({ name: extra.name ?? 'Untitled database' }); bump(); go({ view: 'database', id: d.id }); return d; }
    if (kind === 'canvas') { const c = await ws.createCanvas('Untitled canvas'); bump(); go({ view: 'canvas', id: c.id }); return c; }
  } catch (e) { toastError(e); }
}
export const openExternal = (url: string) => rpc('shell.openExternal', url).catch(toastError);
