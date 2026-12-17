// Renderer → main bridge. All data access goes through the audited RPC allowlist in electron/main.ts.
declare global { interface Window { folio: { rpc: (m: string, ...a: any[]) => Promise<any>; on: (ch: string, cb: (p: any) => void) => () => void; pathForFile: (f: File) => string; platform: string; testHooks?: boolean } } }
export const rpc = <T = any>(method: string, ...args: any[]): Promise<T> => window.folio.rpc(method, ...args);
export const ws: Record<string, (...a: any[]) => Promise<any>> = new Proxy({}, { get: (_t, k: string) => (...a: any[]) => rpc('ws.' + k, ...a) });
export const vaultApi: Record<string, (...a: any[]) => Promise<any>> = new Proxy({}, { get: (_t, k: string) => (...a: any[]) => rpc('vault.' + k, ...a) });
export const onEvent = (ch: string, cb: (p: any) => void) => window.folio.on(ch, cb);
export const J = <T = any>(s: any, d: T): T => { if (s === null || s === undefined || s === '') return d; if (typeof s !== 'string') return s; try { return JSON.parse(s); } catch { return d; } };
