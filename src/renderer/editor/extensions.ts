// Custom TipTap nodes for Orsen Folio documents.
import { Node, mergeAttributes, Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import katex from 'katex';
import { rpc } from '../api';

const icon = (paths: string, size = 15) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
let navigateTo: (view: string, id: string) => void = () => {};
export const setEditorNavigator = (f: typeof navigateTo) => { navigateTo = f; };
let promptFn: (title: string, value: string) => Promise<string | null> = async (_t, v) => v;
export const setEditorPrompt = (f: typeof promptFn) => { promptFn = f; };

export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'block+', defining: true,
  addAttributes() { return { kind: { default: 'note', parseHTML: (el) => el.getAttribute('data-callout') || 'note', renderHTML: (a) => ({ 'data-callout': a.kind }) } }; },
  parseHTML() { return [{ tag: 'div[data-callout]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { class: 'callout' }), 0]; },
  addNodeView() { return ({ node, getPos, editor }) => {
    const dom = document.createElement('div'); dom.className = 'callout'; dom.dataset.callout = node.attrs.kind;
    const ic = document.createElement('button'); ic.className = 'callout-ico'; ic.contentEditable = 'false'; ic.title = 'Change callout style';
    const kinds: Record<string, string> = { note: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>', tip: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>', warning: '<path d="m10.3 3.9-8.2 14a2 2 0 0 0 1.7 3h16.4a2 2 0 0 0 1.7-3l-8.2-14a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>', success: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>' };
    const set = (k: string) => { ic.innerHTML = icon(kinds[k] ?? kinds.note, 16); dom.dataset.callout = k; };
    set(node.attrs.kind);
    ic.onclick = () => { const order = Object.keys(kinds); const k = order[(order.indexOf(node.attrs.kind) + 1) % order.length]; if (typeof getPos === 'function') editor.chain().command(({ tr }) => { tr.setNodeMarkup(getPos(), undefined, { kind: k }); return true; }).run(); };
    const content = document.createElement('div'); content.className = 'callout-body'; dom.append(ic, content);
    return { dom, contentDOM: content, update: (n) => { if (n.type.name !== 'callout') return false; node = n; set(n.attrs.kind); return true; } };
  }; },
  addCommands() { return { setCallout: () => ({ commands }: any) => commands.wrapIn(this.name) } as any; },
});

export const Toggle = Node.create({
  name: 'toggle', group: 'block', content: 'paragraph block*', defining: true,
  addAttributes() { return { open: { default: true, parseHTML: (el) => el.getAttribute('data-open') !== 'false', renderHTML: (a) => ({ 'data-open': a.open ? 'true' : 'false' }) } }; },
  parseHTML() { return [{ tag: 'div[data-toggle]' }, { tag: 'details' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-toggle': '', class: 'toggle-block' }), 0]; },
  addNodeView() { return ({ node, getPos, editor }) => {
    const dom = document.createElement('div'); dom.className = 'toggle-block'; dom.dataset.open = String(node.attrs.open);
    const btn = document.createElement('button'); btn.className = 'toggle-btn'; btn.contentEditable = 'false'; btn.innerHTML = icon('<path d="m9 6 6 6-6 6"/>', 14); btn.setAttribute('aria-label', 'Expand or collapse');
    btn.onclick = () => { if (typeof getPos === 'function') editor.chain().command(({ tr }) => { tr.setNodeMarkup(getPos(), undefined, { open: !node.attrs.open }); return true; }).run(); };
    const content = document.createElement('div'); content.className = 'toggle-content'; dom.append(btn, content);
    return { dom, contentDOM: content, update: (n) => { if (n.type.name !== 'toggle') return false; node = n; dom.dataset.open = String(n.attrs.open); return true; } };
  }; },
});

function mathView(display: boolean) {
  return ({ node, getPos, editor }: any) => {
    const dom = document.createElement(display ? 'div' : 'span'); dom.className = display ? 'math-block' : 'math-inline'; dom.contentEditable = 'false';
    const render = (latex: string) => { try { katex.render(latex || '\\text{Empty equation}', dom, { displayMode: display, throwOnError: false, output: 'html' }); } catch { dom.textContent = latex; } };
    render(node.attrs.latex);
    dom.ondblclick = dom.onclick = async () => { if (!editor.isEditable) return; const v = await promptFn('Edit equation (LaTeX)', node.attrs.latex); if (v !== null && typeof getPos === 'function') editor.chain().command(({ tr }: any) => { tr.setNodeMarkup(getPos(), undefined, { latex: v }); return true; }).run(); };
    return { dom, update: (n: any) => { if (n.type !== node.type) return false; node = n; render(n.attrs.latex); return true; }, ignoreMutation: () => true };
  };
}
export const MathInline = Node.create({
  name: 'mathInline', group: 'inline', inline: true, atom: true,
  addAttributes() { return { latex: { default: '', parseHTML: (el) => el.getAttribute('data-math') ?? '', renderHTML: (a) => ({ 'data-math': a.latex }) } }; },
  parseHTML() { return [{ tag: 'span[data-math]' }]; }, renderHTML({ HTMLAttributes, node }) { return ['span', mergeAttributes(HTMLAttributes, { 'data-display': 'inline' }), node.attrs.latex]; },
  addNodeView() { return mathView(false); },
});
export const MathBlock = Node.create({
  name: 'mathBlock', group: 'block', atom: true,
  addAttributes() { return { latex: { default: '', parseHTML: (el) => el.getAttribute('data-math') ?? '', renderHTML: (a) => ({ 'data-math': a.latex }) } }; },
  parseHTML() { return [{ tag: 'div[data-math]' }]; }, renderHTML({ HTMLAttributes, node }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-display': 'block' }), node.attrs.latex]; },
  addNodeView() { return mathView(true); },
});

export const PageRef = Node.create({
  name: 'pageRef', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes() { return { id: { default: null, parseHTML: (el) => el.getAttribute('data-page-ref'), renderHTML: (a) => ({ 'data-page-ref': a.id }) }, title: { default: '', parseHTML: (el) => (el.textContent || '').replace(/^@/, ''), renderHTML: () => ({}) } }; },
  parseHTML() { return [{ tag: 'span[data-page-ref]' }]; },
  renderHTML({ HTMLAttributes, node }) { return ['span', mergeAttributes(HTMLAttributes, { class: 'page-ref' }), '@' + (node.attrs.title || 'Untitled')]; },
  addNodeView() { return ({ node }) => { const dom = document.createElement('span'); dom.className = 'page-ref'; dom.dataset.pageRef = node.attrs.id; dom.textContent = node.attrs.title || 'Untitled'; dom.title = 'Open page'; dom.onclick = () => navigateTo('page', node.attrs.id); return { dom }; }; },
});
export const DateRef = Node.create({
  name: 'dateRef', group: 'inline', inline: true, atom: true,
  addAttributes() { return { date: { default: null, parseHTML: (el) => el.getAttribute('data-date'), renderHTML: (a) => ({ 'data-date': a.date }) } }; },
  parseHTML() { return [{ tag: 'span[data-date]' }]; },
  renderHTML({ HTMLAttributes, node }) { return ['span', mergeAttributes(HTMLAttributes, { class: 'date-ref' }), new Date(node.attrs.date).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })]; },
});

export const Bookmark = Node.create({
  name: 'bookmark', group: 'block', atom: true, draggable: true,
  addAttributes() { return { url: { default: '', parseHTML: (el) => el.getAttribute('data-bookmark'), renderHTML: (a) => ({ 'data-bookmark': a.url }) }, title: { default: '', parseHTML: (el) => el.getAttribute('data-title') ?? '', renderHTML: (a) => ({ 'data-title': a.title }) } }; },
  parseHTML() { return [{ tag: 'div[data-bookmark]' }]; },
  renderHTML({ HTMLAttributes, node }) { return ['div', mergeAttributes(HTMLAttributes, { class: 'bookmark' }), ['a', { href: node.attrs.url }, node.attrs.title || node.attrs.url]]; },
  addNodeView() { return ({ node }) => { const dom = document.createElement('div'); dom.className = 'bookmark'; dom.contentEditable = 'false'; let host = ''; try { host = new URL(node.attrs.url).hostname; } catch { host = node.attrs.url; }
    dom.innerHTML = '<span class="bm-ico">' + icon('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>', 16) + '</span><span class="bm-text"><span class="bm-title"></span><span class="bm-url"></span></span>';
    (dom.querySelector('.bm-title') as HTMLElement).textContent = node.attrs.title || host; (dom.querySelector('.bm-url') as HTMLElement).textContent = node.attrs.url;
    dom.onclick = () => rpc('shell.openExternal', node.attrs.url).catch(() => {}); dom.title = 'Open ' + node.attrs.url + ' in your browser'; return { dom }; }; },
});

export const Attachment = Node.create({
  name: 'attachment', group: 'block', atom: true, draggable: true,
  addAttributes() { return { fileId: { default: null, parseHTML: (el) => el.getAttribute('data-file'), renderHTML: (a) => ({ 'data-file': a.fileId }) }, name: { default: '', parseHTML: (el) => el.getAttribute('data-name') ?? '', renderHTML: (a) => ({ 'data-name': a.name }) }, mime: { default: '', parseHTML: (el) => el.getAttribute('data-mime') ?? '', renderHTML: (a) => ({ 'data-mime': a.mime }) }, size: { default: 0, parseHTML: (el) => Number(el.getAttribute('data-size') ?? 0), renderHTML: (a) => ({ 'data-size': a.size }) } }; },
  parseHTML() { return [{ tag: 'div[data-file]' }]; },
  renderHTML({ HTMLAttributes, node }) { return ['div', mergeAttributes(HTMLAttributes, { class: 'attachment' }), node.attrs.name]; },
  addNodeView() { return ({ node }) => {
    const dom = document.createElement('div'); dom.className = 'attachment'; dom.contentEditable = 'false'; const src = 'folio://file/' + node.attrs.fileId; const m: string = node.attrs.mime || '';
    if (m.startsWith('audio/')) { const a = document.createElement('audio'); a.controls = true; a.src = src; a.preload = 'metadata'; dom.append(a); }
    else if (m.startsWith('video/')) { const v = document.createElement('video'); v.controls = true; v.src = src; v.preload = 'metadata'; v.style.maxWidth = '100%'; v.style.borderRadius = '6px'; dom.append(v); }
    const row = document.createElement('div'); row.className = 'att-row';
    row.innerHTML = '<span class="bm-ico">' + icon('<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/>', 16) + '</span><span class="att-name"></span><span class="att-size"></span><button class="att-open">Open</button><button class="att-reveal">Show in folder</button>';
    (row.querySelector('.att-name') as HTMLElement).textContent = node.attrs.name; (row.querySelector('.att-size') as HTMLElement).textContent = node.attrs.size ? (node.attrs.size / 1048576 >= 1 ? (node.attrs.size / 1048576).toFixed(1) + ' MB' : Math.ceil(node.attrs.size / 1024) + ' KB') : '';
    (row.querySelector('.att-open') as HTMLElement).onclick = () => rpc('files.open', node.attrs.fileId); (row.querySelector('.att-reveal') as HTMLElement).onclick = () => rpc('files.reveal', node.attrs.fileId);
    dom.append(row); return { dom };
  }; },
});

export const Columns = Node.create({ name: 'columns', group: 'block', content: 'column{2,3}', defining: true, isolating: true,
  parseHTML() { return [{ tag: 'div[data-columns]' }]; }, renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-columns': '', class: 'columns' }), 0]; } });
export const Column = Node.create({ name: 'column', content: 'block+', isolating: true,
  parseHTML() { return [{ tag: 'div[data-column]' }]; }, renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-column': '', class: 'column' }), 0]; } });

export const TableOfContents = Node.create({
  name: 'toc', group: 'block', atom: true,
  parseHTML() { return [{ tag: 'div[data-toc]' }]; }, renderHTML() { return ['div', { 'data-toc': '', class: 'toc' }]; },
  addNodeView() { return ({ editor }) => {
    const dom = document.createElement('div'); dom.className = 'toc'; dom.contentEditable = 'false';
    const render = () => { const hs: { level: number; text: string; pos: number }[] = []; editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading') hs.push({ level: n.attrs.level, text: n.textContent, pos }); });
      dom.innerHTML = '<div class="toc-h">Contents</div>' + (hs.length ? '' : '<div class="toc-empty">Add headings to build the table of contents.</div>');
      hs.forEach((h, i) => { const a = document.createElement('button'); a.className = 'toc-item l' + h.level; a.textContent = h.text || 'Untitled heading'; a.onclick = () => { const el = editor.view.dom.querySelectorAll('h1,h2,h3')[i] as HTMLElement; el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; dom.append(a); }); };
    render(); editor.on('update', render);
    return { dom, destroy: () => editor.off('update', render), ignoreMutation: () => true };
  }; },
});

export const LinkedDatabase = Node.create({
  name: 'linkedDb', group: 'block', atom: true, draggable: true,
  addAttributes() { return { dbId: { default: null, parseHTML: (el) => el.getAttribute('data-linked-db'), renderHTML: (a) => ({ 'data-linked-db': a.dbId }) } }; },
  parseHTML() { return [{ tag: 'div[data-linked-db]' }]; }, renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { class: 'linked-db' })]; },
  addNodeView() { return ({ node }) => {
    const dom = document.createElement('div'); dom.className = 'linked-db'; dom.contentEditable = 'false'; dom.innerHTML = '<div class="ldb-h"></div><div class="ldb-body">Loading…</div>';
    (async () => { try {
      const d = await rpc('ws.getDatabase', node.attrs.dbId); if (!d) { dom.querySelector('.ldb-body')!.textContent = 'This database was deleted.'; return; }
      const rows = await rpc('ws.rows', node.attrs.dbId); const h = dom.querySelector('.ldb-h') as HTMLElement; h.innerHTML = icon('<path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18"/>', 15) + '<span></span><button>Open</button>';
      (h.querySelector('span') as HTMLElement).textContent = d.name + ' · ' + rows.length + ' records'; (h.querySelector('button') as HTMLElement).onclick = () => navigateTo('database', d.id);
      const cols = d.schema.slice(0, 5); const t = document.createElement('table');
      const tr = document.createElement('tr'); cols.forEach((c: any) => { const th = document.createElement('th'); th.textContent = c.name; tr.append(th); }); t.append(tr);
      rows.slice(0, 8).forEach((r: any) => { const row = document.createElement('tr'); cols.forEach((c: any) => { const td = document.createElement('td'); let v = r.data[c.id]; if (c.options) v = Array.isArray(v) ? v.map((x: string) => c.options.find((o: any) => o.id === x)?.name ?? x).join(', ') : c.options.find((o: any) => o.id === v)?.name ?? v; if (c.type === 'checkbox') v = v ? '✓' : ''; if (v && typeof v === 'object') v = v.error ? '#ERROR' : JSON.stringify(v); td.textContent = v ?? ''; row.append(td); }); t.append(row); });
      const body = dom.querySelector('.ldb-body') as HTMLElement; body.textContent = ''; if (rows.length) body.append(t); else body.textContent = 'No records yet — open the database to add some.';
    } catch { dom.querySelector('.ldb-body')!.textContent = 'Could not load this database.'; } })();
    return { dom, ignoreMutation: () => true };
  }; },
});

// Find & replace decorations
export const findKey = new PluginKey<{ query: string; current: number; matches: { from: number; to: number }[] }>('find');
export const FindReplace = Extension.create({
  name: 'findReplace',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: findKey,
      state: {
        init: () => ({ query: '', current: 0, matches: [] as { from: number; to: number }[] }),
        apply(tr, prev) {
          const meta = tr.getMeta(findKey); const query = meta?.query ?? prev.query; const current = meta?.current ?? prev.current;
          if (!meta && !tr.docChanged) return prev;
          const matches: { from: number; to: number }[] = [];
          if (query) { const q = query.toLowerCase(); tr.doc.descendants((n, pos) => { if (n.isText && n.text) { const t = n.text.toLowerCase(); let i = t.indexOf(q); while (i >= 0) { matches.push({ from: pos + i, to: pos + i + q.length }); i = t.indexOf(q, i + q.length); } } }); }
          return { query, current: Math.min(current, Math.max(0, matches.length - 1)), matches };
        },
      },
      props: { decorations(state) { const s = findKey.getState(state)!; if (!s.query) return null; return DecorationSet.create(state.doc, s.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === s.current ? 'find-hit current' : 'find-hit' }))); } },
    })];
  },
});
