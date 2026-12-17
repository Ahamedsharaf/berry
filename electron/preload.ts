import { contextBridge, ipcRenderer, webUtils } from 'electron';
const listeners = new Map<string, Set<(p: any) => void>>();
ipcRenderer.on('event', (_e, ch: string, payload: any) => { listeners.get(ch)?.forEach((cb) => cb(payload)); });
contextBridge.exposeInMainWorld('folio', {
  rpc: async (method: string, ...args: any[]) => { const r = await ipcRenderer.invoke('rpc', method, args); if (r && 'error' in r) throw new Error(r.error); return r?.ok; },
  on: (ch: string, cb: (p: any) => void) => { if (!listeners.has(ch)) listeners.set(ch, new Set()); listeners.get(ch)!.add(cb); return () => listeners.get(ch)!.delete(cb); },
  pathForFile: (f: File) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  platform: process.platform,
  // True only when the app was started with ORSEN_TEST_HOOKS=1 (automated screenshot/visual-audit runs).
  testHooks: ipcRenderer.sendSync('test-hooks') === true,
});
