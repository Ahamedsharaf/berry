// Optional AI providers. Disabled by default. Every request is explicit, user-initiated and previewed in the UI first.
export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'xai' | 'openrouter' | 'ollama' | 'custom';
export const PROVIDERS: Record<ProviderId, { name: string; defaultModel: string; endpoint: string; needsKey: boolean }> = {
  openai: { name: 'OpenAI', defaultModel: 'gpt-4o-mini', endpoint: 'https://api.openai.com/v1/chat/completions', needsKey: true },
  anthropic: { name: 'Anthropic', defaultModel: 'claude-3-5-haiku-latest', endpoint: 'https://api.anthropic.com/v1/messages', needsKey: true },
  gemini: { name: 'Google Gemini', defaultModel: 'gemini-1.5-flash', endpoint: 'https://generativelanguage.googleapis.com/v1beta/models', needsKey: true },
  xai: { name: 'xAI', defaultModel: 'grok-2-latest', endpoint: 'https://api.x.ai/v1/chat/completions', needsKey: true },
  openrouter: { name: 'OpenRouter', defaultModel: 'openrouter/auto', endpoint: 'https://openrouter.ai/api/v1/chat/completions', needsKey: true },
  ollama: { name: 'Ollama (local)', defaultModel: 'llama3.1', endpoint: 'http://127.0.0.1:11434/api/chat', needsKey: false },
  custom: { name: 'Custom OpenAI-compatible', defaultModel: '', endpoint: '', needsKey: false },
};
export interface AiRequest { provider: ProviderId; model?: string; endpoint?: string; apiKey?: string; system?: string; prompt: string; timeoutMs?: number }
export class AiDisabledError extends Error { constructor() { super('AI features are turned off. Enable them in Settings → AI integrations.'); } }

export function buildRequest(r: AiRequest): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  const p = PROVIDERS[r.provider]; if (!p) throw new Error('Unknown AI provider');
  const model = r.model || p.defaultModel; const sys = r.system ?? 'You are a concise writing assistant inside a private notes app.';
  if (p.needsKey && !r.apiKey) throw new Error('Add an API key for ' + p.name + ' in Settings → AI integrations.');
  const H: Record<string, string> = { 'content-type': 'application/json' };
  if (r.provider === 'anthropic') { H['x-api-key'] = r.apiKey!; H['anthropic-version'] = '2023-06-01'; return { url: r.endpoint || p.endpoint, init: { method: 'POST', headers: H, body: JSON.stringify({ model, max_tokens: 1024, system: sys, messages: [{ role: 'user', content: r.prompt }] }) } }; }
  if (r.provider === 'gemini') { H['x-goog-api-key'] = r.apiKey!; return { url: (r.endpoint || p.endpoint) + '/' + encodeURIComponent(model) + ':generateContent', init: { method: 'POST', headers: H, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: r.prompt }] }] }) } }; }
  if (r.provider === 'ollama') return { url: r.endpoint || p.endpoint, init: { method: 'POST', headers: H, body: JSON.stringify({ model, stream: false, messages: [{ role: 'system', content: sys }, { role: 'user', content: r.prompt }] }) } };
  if (r.apiKey) H.authorization = 'Bearer ' + r.apiKey;
  const url = r.endpoint || p.endpoint; if (!url) throw new Error('Enter the endpoint URL for your custom provider.');
  return { url, init: { method: 'POST', headers: H, body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, { role: 'user', content: r.prompt }] }) } };
}

export function parseResponse(provider: ProviderId, j: any): string {
  if (provider === 'anthropic') return (j.content ?? []).map((c: any) => c.text ?? '').join('');
  if (provider === 'gemini') return (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
  if (provider === 'ollama') return j.message?.content ?? '';
  return j.choices?.[0]?.message?.content ?? '';
}

export async function complete(enabled: boolean, r: AiRequest, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!enabled) throw new AiDisabledError();
  const { url, init } = buildRequest(r);
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), r.timeoutMs ?? 60000);
  let res: Response;
  try { res = await fetchImpl(url, { ...init, signal: ctl.signal }); } catch (e) { throw new Error((e as Error).name === 'AbortError' ? 'The AI provider did not respond in time.' : 'Could not reach ' + PROVIDERS[r.provider].name + '. Check your internet connection or endpoint.'); } finally { clearTimeout(t); }
  const text = await res.text(); let j: any = null; try { j = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) throw new Error(PROVIDERS[r.provider].name + ' returned an error (' + res.status + '): ' + (j?.error?.message ?? j?.error ?? text.slice(0, 200)));
  const out = parseResponse(r.provider, j ?? {}); if (!out) throw new Error('The AI provider returned an empty response.');
  return out;
}
