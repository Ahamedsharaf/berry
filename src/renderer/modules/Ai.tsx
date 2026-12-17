import React, { useState } from 'react';
import { useStore, go, toast, toastError, setTitle, bump } from '../store';
import { rpc, ws } from '../api';
import { Icon, Empty, Modal, Popover, Menu } from '../ui';
import { createAndOpen } from '../actions';

const ACTIONS: { k: string; l: string; i: string; p: (t: string, extra?: string) => string }[] = [
  { k: 'summarize', l: 'Summarize', i: 'AlignLeft', p: (t) => 'Summarize the following in 5 concise bullet points.\n\n' + t },
  { k: 'improve', l: 'Improve writing', i: 'WandSparkles', p: (t) => 'Improve the clarity and flow of the following text. Keep the meaning and language. Return only the improved text.\n\n' + t },
  { k: 'actions', l: 'Extract action items', i: 'ListChecks', p: (t) => 'List the action items in the following text as a checklist. Include owners and dates when mentioned.\n\n' + t },
  { k: 'translate', l: 'Translate', i: 'Languages', p: (t, lang) => 'Translate the following text into ' + (lang ?? 'English') + '. Return only the translation.\n\n' + t },
  { k: 'ask', l: 'Ask a question', i: 'MessageCircleQuestion', p: (t, q) => 'Using only the context below, answer: ' + (q ?? '') + '\n\nContext:\n' + t },
];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const textToHtml = (s: string) => s.split(/\n{2,}/).map((para) => /^\s*[-*•] /m.test(para) ? '<ul>' + para.split('\n').filter(Boolean).map((l) => '<li><p>' + esc(l.replace(/^\s*[-*•]\s*(\[ \]\s*)?/, '')) + '</p></li>').join('') + '</ul>' : '<p>' + esc(para).replace(/\n/g, '<br>') + '</p>').join('');

function useAiConfig() { const s = useStore((x) => x.settings?.ai); return s; }
async function send(cfg: any, prompt: string) { return rpc<string>('ai.complete', { provider: cfg.provider, model: cfg.model || undefined, endpoint: cfg.endpoint || undefined, system: 'You are a helpful writing assistant inside Orsen Folio, a private notes app. Be concise.', prompt }); }

function AiOff() {
  return <div className="col" style={{ gap: 10, padding: 4 }}><div className="row" style={{ gap: 8 }}><Icon name="Sparkles" size={16} className="faint" /><b style={{ fontSize: 13.5 }}>AI is turned off</b></div>
    <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Orsen Folio works fully without AI. If you want help summarizing or rewriting, connect your own provider (OpenAI, Anthropic, Gemini, xAI, OpenRouter, a local Ollama model, or a compatible endpoint). Every request is previewed before it is sent.</p>
    <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => go({ view: 'settings', sub: 'ai' })}>Open AI settings</button></div>;
}

function Confirm({ cfg, prompt, onCancel, onSend }: any) {
  return <Modal title="Send to AI provider?" sub={'Provider: ' + cfg.provider + (cfg.model ? ' · ' + cfg.model : '')} onClose={onCancel} width={620} footer={<><button className="btn" onClick={onCancel}>Cancel</button><button className="btn primary" onClick={onSend}><Icon name="Send" size={14} />Send</button></>}>
    <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>This exact text will be sent to the provider over the internet ({prompt.length.toLocaleString()} characters). Vault content is never included.</p>
    <pre className="ai-preview">{prompt.length > 6000 ? prompt.slice(0, 6000) + '\n… (' + (prompt.length - 6000).toLocaleString() + ' more characters)' : prompt}</pre></Modal>;
}

export function AiPanel({ context }: { context: { kind: 'page' | 'meeting'; id: string; title: string; text: string } }) {
  const cfg = useAiConfig(); const [pending, setPending] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [out, setOut] = useState<{ label: string; text: string } | null>(null); const [err, setErr] = useState(''); const [q, setQ] = useState(''); const [lang, setLang] = useState<HTMLElement | null>(null); const [label, setLabel] = useState('');
  if (!cfg?.enabled) return <AiOff />;
  const src = (context.title ? context.title + '\n\n' : '') + (context.text ?? '').slice(0, 24000);
  const start = (a: typeof ACTIONS[number], extra?: string) => { if (!src.trim()) { toast('This ' + context.kind + ' is empty.'); return; } const p = a.p(src, extra); setLabel(a.l + (extra && a.k === 'translate' ? ' → ' + extra : '')); if (cfg.confirmBeforeSend) setPending(p); else run(p); };
  const run = async (p: string) => { setPending(null); setBusy(true); setErr(''); setOut(null); try { setOut({ label, text: await send(cfg, p) }); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const append = async () => { if (!out || context.kind !== 'page') return; const page = await ws.getPage(context.id); const before = page.content; await ws.updatePage(context.id, { content: before + '<h3>' + esc(out.label) + '</h3>' + textToHtml(out.text) }); bump(); toast('Added to the end of the page', { label: 'Undo', run: () => ws.updatePage(context.id, { content: before }).then(bump) }); };
  return <div className="col" style={{ gap: 8 }}>
    <div className="col" style={{ gap: 2 }}>{ACTIONS.filter((a) => a.k !== 'ask').map((a) => a.k === 'translate' ? <button key={a.k} className="nav-item" disabled={busy} onClick={(e) => setLang(e.currentTarget)}><span className="ico"><Icon name={a.i} size={15} /></span>{a.l}…</button> : <button key={a.k} className="nav-item" disabled={busy} onClick={() => start(a)}><span className="ico"><Icon name={a.i} size={15} /></span>{a.l}</button>)}</div>
    <div className="row" style={{ gap: 6 }}><input className="input" placeholder={'Ask about this ' + context.kind + '…'} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && q.trim()) start(ACTIONS[4], q); }} /><button className="icon-btn" aria-label="Ask" disabled={!q.trim() || busy} onClick={() => start(ACTIONS[4], q)}><Icon name="ArrowUp" size={15} /></button></div>
    {busy && <div className="row faint" style={{ fontSize: 12.5 }}><span className="spinner" />Waiting for {cfg.provider}…</div>}
    {err && <div className="banner err" role="alert"><Icon name="CircleAlert" size={15} /><span style={{ fontSize: 12.5 }}>{err}</span></div>}
    {out && <div className="ai-out"><div className="faint" style={{ fontSize: 11.5, marginBottom: 6 }}>{out.label} · AI-generated — review before using</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 13, userSelect: 'text' }}>{out.text}</div>
      <div className="row wrap" style={{ gap: 6, marginTop: 8 }}><button className="btn sm" onClick={() => rpc('clipboard.writeText', out.text).then(() => toast('Copied'))}><Icon name="Copy" size={13} />Copy</button>{context.kind === 'page' && <button className="btn sm" onClick={append}><Icon name="TextCursorInput" size={13} />Add to page</button>}<button className="btn sm ghost" onClick={() => createAndOpen('page', { title: out.label + ' — ' + (context.title || 'Untitled'), content: textToHtml(out.text) })}><Icon name="FilePlus" size={13} />New page</button><button className="btn sm ghost" onClick={() => setOut(null)}>Discard</button></div></div>}
    {lang && <Popover anchor={lang} onClose={() => setLang(null)} width={180}><Menu onClose={() => setLang(null)} items={['English', 'Tamil', 'Sinhala', 'Arabic', 'French', 'Spanish'].map((l) => ({ label: l, onClick: () => start(ACTIONS[3], l) }))} /></Popover>}
    {pending && <Confirm cfg={cfg} prompt={pending} onCancel={() => setPending(null)} onSend={() => run(pending)} />}
  </div>;
}

export function AiWorkspace() {
  const cfg = useAiConfig(); setTitle('ai:', { title: 'AI', icon: 'Sparkles' }); const [msgs, setMsgs] = useState<{ role: 'you' | 'ai' | 'error'; text: string }[]>([]); const [q, setQ] = useState(''); const [ctx, setCtx] = useState<any[]>([]); const [pick, setPick] = useState<{ el: HTMLElement; list: any[] } | null>(null); const [pending, setPending] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const build = async () => { let c = ''; for (const p of ctx) { const full = await ws.getPage(p.id); c += '\n\n## ' + (full.title || 'Untitled') + '\n' + (full.text ?? '').slice(0, 12000); } return (c ? 'Context from my notes:' + c + '\n\n' : '') + q; };
  const go2 = async () => { if (!q.trim()) return; const p = await build(); if (cfg.confirmBeforeSend) setPending(p); else run(p); };
  const run = async (p: string) => { setPending(null); setMsgs((m) => [...m, { role: 'you', text: q }]); setQ(''); setBusy(true); try { const r = await send(cfg, p); setMsgs((m) => [...m, { role: 'ai', text: r }]); } catch (e: any) { setMsgs((m) => [...m, { role: 'error', text: e.message }]); } setBusy(false); };
  if (!cfg?.enabled) return <div className="page"><div className="page-h"><div className="grow"><h1 className="page-title">AI</h1><div className="page-sub">Optional assistant using your own provider.</div></div></div><div className="card" style={{ maxWidth: 560 }}><AiOff /></div></div>;
  return <div className="col" style={{ height: '100%' }}>
    <div className="page" style={{ flex: 1, overflow: 'auto', width: '100%' }}><div className="page-h"><div className="grow"><h1 className="page-title">AI</h1><div className="page-sub">Using {cfg.provider}{cfg.model ? ' · ' + cfg.model : ''}. Conversations are not saved.</div></div>{msgs.length > 0 && <button className="btn ghost" onClick={() => setMsgs([])}>Clear</button>}</div>
      {!msgs.length ? <Empty icon="Sparkles" title="Ask anything" text="Add pages as context to ask questions about your own notes. You will see exactly what is sent before it leaves your device." /> :
        <div className="col" style={{ gap: 12, maxWidth: 760 }}>{msgs.map((m, i) => <div key={i} className={'ai-msg ' + m.role}><div className="faint" style={{ fontSize: 11.5, marginBottom: 4 }}>{m.role === 'you' ? 'You' : m.role === 'ai' ? 'AI · review before relying on it' : 'Error'}</div><div style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>{m.text}</div>{m.role === 'ai' && <div className="row" style={{ gap: 6, marginTop: 6 }}><button className="btn sm ghost" onClick={() => rpc('clipboard.writeText', m.text).then(() => toast('Copied'))}><Icon name="Copy" size={13} />Copy</button><button className="btn sm ghost" onClick={() => createAndOpen('page', { title: 'AI answer', content: textToHtml(m.text) })}><Icon name="FilePlus" size={13} />Save as page</button></div>}</div>)}{busy && <div className="row faint"><span className="spinner" />Thinking…</div>}</div>}
    </div>
    <div className="ai-compose"><div className="row wrap" style={{ gap: 4, marginBottom: 6 }}>{ctx.map((p) => <span key={p.id} className="chip"><Icon name="FileText" size={11} />{p.title || 'Untitled'}<button className="chip-x" aria-label="Remove" onClick={() => setCtx(ctx.filter((x) => x.id !== p.id))}><Icon name="X" size={10} /></button></span>)}
      <button className="btn sm ghost" onClick={async (e) => { const el = e.currentTarget; setPick({ el, list: await ws.listPages({ limit: 40 }) }); }}><Icon name="Plus" size={13} />Add page as context</button></div>
      <div className="row" style={{ gap: 6 }}><textarea className="textarea grow" rows={2} placeholder="Ask a question…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go2(); } }} /><button className="btn primary" disabled={!q.trim() || busy} onClick={go2}><Icon name="Send" size={14} />Send</button></div></div>
    {pick && <Popover anchor={pick.el} onClose={() => setPick(null)} width={280}><Menu onClose={() => setPick(null)} items={pick.list.length ? pick.list.map((p: any) => ({ label: p.title || 'Untitled', icon: p.icon || 'FileText', onClick: () => !ctx.some((x) => x.id === p.id) && setCtx([...ctx, p]) })) : [{ label: 'No pages yet', disabled: true }]} /></Popover>}
    {pending && <Confirm cfg={cfg} prompt={pending} onCancel={() => setPending(null)} onSend={() => run(pending)} />}
  </div>;
}
