import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { useEditor, EditorContent, BubbleMenu, Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Image from '@tiptap/extension-image';
import CharacterCount from '@tiptap/extension-character-count';
import TextAlign from '@tiptap/extension-text-align';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { common, createLowlight } from 'lowlight';
import { Callout, Toggle, MathInline, MathBlock, PageRef, DateRef, Bookmark, Attachment, Columns, Column, TableOfContents, LinkedDatabase, FindReplace, findKey, setEditorNavigator, setEditorPrompt } from './extensions';
import { Icon, promptDialog } from '../ui';
import { rpc, ws } from '../api';
import { go, toastError } from '../store';
import { parseNatural } from '../nl';

const lowlight = createLowlight(common);
setEditorNavigator((view, id) => go({ view: view as any, id }));
setEditorPrompt((title, value) => promptDialog({ title, input: value, confirm: 'Save' }));

export interface EditorHandle { editor: Editor | null; openFind: () => void }
type SlashItem = { key: string; label: string; icon: string; hint?: string; group: string; run: (e: Editor) => void | Promise<void> };

async function insertFiles(editor: Editor, files: File[], pageId?: string, pos?: number) {
  for (const f of files) {
    const buf = await f.arrayBuffer(); let b = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    const rec = await rpc('files.addData', f.name || 'pasted-' + Date.now() + '.png', btoa(b), pageId);
    const chain = editor.chain().focus(); if (pos !== undefined) chain.setTextSelection(pos);
    if (f.type.startsWith('image/')) chain.setImage({ src: 'folio://file/' + rec.id, alt: f.name }).run();
    else chain.insertContent({ type: 'attachment', attrs: { fileId: rec.id, name: rec.name, mime: rec.mime, size: rec.size } }).run();
  }
}
const pickFiles = (accept: string) => new Promise<File[]>((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = true; i.onchange = () => res([...(i.files ?? [])]); i.click(); });

const SLASH: SlashItem[] = [
  { key: 'text', label: 'Text', icon: 'Pilcrow', group: 'Basic', run: (e) => { e.chain().focus().setParagraph().run(); } },
  { key: 'h1', label: 'Heading 1', icon: 'Heading1', hint: '#', group: 'Basic', run: (e) => { e.chain().focus().toggleHeading({ level: 1 }).run(); } },
  { key: 'h2', label: 'Heading 2', icon: 'Heading2', hint: '##', group: 'Basic', run: (e) => { e.chain().focus().toggleHeading({ level: 2 }).run(); } },
  { key: 'h3', label: 'Heading 3', icon: 'Heading3', hint: '###', group: 'Basic', run: (e) => { e.chain().focus().toggleHeading({ level: 3 }).run(); } },
  { key: 'bullet', label: 'Bulleted list', icon: 'List', hint: '-', group: 'Basic', run: (e) => { e.chain().focus().toggleBulletList().run(); } },
  { key: 'number', label: 'Numbered list', icon: 'ListOrdered', hint: '1.', group: 'Basic', run: (e) => { e.chain().focus().toggleOrderedList().run(); } },
  { key: 'todo', label: 'Checklist', icon: 'ListChecks', hint: '[ ]', group: 'Basic', run: (e) => { e.chain().focus().toggleTaskList().run(); } },
  { key: 'toggle', label: 'Toggle', icon: 'ChevronRight', group: 'Basic', run: (e) => { e.chain().focus().insertContent({ type: 'toggle', attrs: { open: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Toggle' }] }, { type: 'paragraph' }] }).run(); } },
  { key: 'quote', label: 'Quote', icon: 'Quote', hint: '>', group: 'Basic', run: (e) => { e.chain().focus().toggleBlockquote().run(); } },
  { key: 'callout', label: 'Callout', icon: 'MessageSquareQuote', group: 'Basic', run: (e) => { e.chain().focus().wrapIn('callout').run(); } },
  { key: 'divider', label: 'Divider', icon: 'Minus', hint: '---', group: 'Basic', run: (e) => { e.chain().focus().setHorizontalRule().run(); } },
  { key: 'code', label: 'Code block', icon: 'SquareCode', hint: '```', group: 'Basic', run: (e) => { e.chain().focus().toggleCodeBlock().run(); } },
  { key: 'table', label: 'Table', icon: 'Table', group: 'Basic', run: (e) => { e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); } },
  { key: 'columns2', label: 'Two columns', icon: 'Columns2', group: 'Layout', run: (e) => { e.chain().focus().insertContent({ type: 'columns', content: [{ type: 'column', content: [{ type: 'paragraph' }] }, { type: 'column', content: [{ type: 'paragraph' }] }] }).run(); } },
  { key: 'columns3', label: 'Three columns', icon: 'Columns3', group: 'Layout', run: (e) => { e.chain().focus().insertContent({ type: 'columns', content: [0, 1, 2].map(() => ({ type: 'column', content: [{ type: 'paragraph' }] })) }).run(); } },
  { key: 'toc', label: 'Table of contents', icon: 'ListTree', group: 'Layout', run: (e) => { e.chain().focus().insertContent({ type: 'toc' }).run(); } },
  { key: 'image', label: 'Image', icon: 'Image', group: 'Media', run: async (e) => insertFiles(e, await pickFiles('image/*'), (e.storage as any).pageId) },
  { key: 'audio', label: 'Audio', icon: 'AudioLines', group: 'Media', run: async (e) => insertFiles(e, await pickFiles('audio/*'), (e.storage as any).pageId) },
  { key: 'video', label: 'Video', icon: 'Video', group: 'Media', run: async (e) => insertFiles(e, await pickFiles('video/*'), (e.storage as any).pageId) },
  { key: 'file', label: 'File attachment', icon: 'Paperclip', group: 'Media', run: async (e) => insertFiles(e, await pickFiles('*/*'), (e.storage as any).pageId) },
  { key: 'bookmark', label: 'Web bookmark', icon: 'Bookmark', group: 'Media', run: async (e) => { const u = await promptDialog({ title: 'Add a web bookmark', placeholder: 'https://', confirm: 'Add' }); if (u) { const url = /^https?:\/\//.test(u) ? u : 'https://' + u; e.chain().focus().insertContent({ type: 'bookmark', attrs: { url, title: '' } }).run(); } } },
  { key: 'math', label: 'Equation', icon: 'Sigma', group: 'Advanced', run: async (e) => { const v = await promptDialog({ title: 'Block equation (LaTeX)', input: 'E = mc^2', confirm: 'Insert' }); if (v) e.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: v } }).run(); } },
  { key: 'mathinline', label: 'Inline equation', icon: 'Radical', group: 'Advanced', run: async (e) => { const v = await promptDialog({ title: 'Inline equation (LaTeX)', input: 'a^2+b^2=c^2', confirm: 'Insert' }); if (v) e.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: v } }).run(); } },
  { key: 'page', label: 'Sub-page', icon: 'FilePlus', group: 'Advanced', run: async (e) => { const pid = (e.storage as any).pageId; const p = await ws.createPage({ title: 'Untitled', parent_id: pid }); e.chain().focus().insertContent({ type: 'pageRef', attrs: { id: p.id, title: 'Untitled' } }).insertContent(' ').run(); } },
  { key: 'mention', label: 'Link to page', icon: 'AtSign', hint: '@', group: 'Advanced', run: (e) => { e.chain().focus().insertContent('@').run(); } },
  { key: 'date', label: 'Date', icon: 'CalendarDays', group: 'Advanced', run: async (e) => { const v = await promptDialog({ title: 'Insert a date', input: 'today', placeholder: 'today, next friday, 2027-01-15…', confirm: 'Insert' }); if (v) { const r = parseNatural(v) ?? (Date.parse(v) ? { at: Date.parse(v) } : null); if (r) e.chain().focus().insertContent({ type: 'dateRef', attrs: { date: new Date(r.at).toISOString() } }).insertContent(' ').run(); } } },
  { key: 'database', label: 'Linked database', icon: 'Table2', group: 'Advanced', run: async (e) => { const dbs = await ws.listDatabases(); let id: string; if (!dbs.length) id = (await ws.createDatabase({ name: 'Untitled database' })).id; else { const n = await promptDialog({ title: 'Link a database', text: 'Type the name of a database: ' + dbs.slice(0, 8).map((d: any) => d.name).join(', '), input: dbs[0].name, confirm: 'Link' }); if (!n) return; id = (dbs.find((d: any) => d.name.toLowerCase() === n.toLowerCase()) ?? (await ws.createDatabase({ name: n }))).id; } e.chain().focus().insertContent({ type: 'linkedDb', attrs: { dbId: id } }).run(); } },
];

export const FolioEditor = forwardRef<EditorHandle, { content: string; onChange: (html: string, words: number) => void; pageId?: string; placeholder?: string; editable?: boolean; spellcheck?: boolean; onReady?: (e: Editor) => void }>(function FolioEditor(props, ref) {
  const [slash, setSlash] = useState<{ q: string; from: number; x: number; y: number; kind: 'slash' | 'mention' } | null>(null); const [sel, setSel] = useState(0); const [pages, setPages] = useState<any[]>([]);
  const [find, setFind] = useState<{ q: string; r: string } | null>(null);
  const slashRef = useRef(slash); slashRef.current = slash; const selRef = useRef(0); selRef.current = sel; const itemsRef = useRef<any[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null); const [handle, setHandle] = useState<{ top: number; pos: number } | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] }, dropcursor: { color: 'var(--accent)', width: 2 } }),
      Underline, Highlight.configure({ multicolor: false }), Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer' } }),
      Placeholder.configure({ placeholder: ({ node }) => node.type.name === 'heading' ? 'Heading' : props.placeholder ?? "Type '/' for commands", includeChildren: false }),
      TaskList, TaskItem.configure({ nested: true }), Table.configure({ resizable: true }), TableRow, TableHeader, TableCell, Image.configure({ inline: false, allowBase64: true }),
      CharacterCount, TextAlign.configure({ types: ['heading', 'paragraph'] }), CodeBlockLowlight.configure({ lowlight, defaultLanguage: null }),
      Callout, Toggle, MathInline, MathBlock, PageRef, DateRef, Bookmark, Attachment, Columns, Column, TableOfContents, LinkedDatabase, FindReplace,
    ],
    content: props.content, editable: props.editable !== false,
    editorProps: {
      attributes: { class: 'doc', spellcheck: String(props.spellcheck !== false), 'aria-label': 'Document' },
      handleKeyDown: (_v, e) => {
        const s = slashRef.current; if (!s) return false; const n = itemsRef.current.length;
        if (e.key === 'ArrowDown') { setSel((x) => (x + 1) % Math.max(1, n)); return true; } if (e.key === 'ArrowUp') { setSel((x) => (x - 1 + n) % Math.max(1, n)); return true; }
        if (e.key === 'Enter' || e.key === 'Tab') { const it = itemsRef.current[selRef.current]; if (it) choose(it); return true; } if (e.key === 'Escape') { setSlash(null); return true; }
        return false;
      },
      handlePaste: (view, e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length && editorRef.current) { e.preventDefault(); insertFiles(editorRef.current, files, props.pageId).catch(toastError); return true; } return false; },
      handleDrop: (view, e, _s, moved) => { if (moved) return false; const files = [...(e.dataTransfer?.files ?? [])]; if (files.length && editorRef.current) { e.preventDefault(); const pos = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos; insertFiles(editorRef.current, files, props.pageId, pos).catch(toastError); return true; } return false; },
      handleClickOn: (_v, _p, node, _np, e) => { if (node.type.name === 'image' && (e.ctrlKey || e.metaKey)) return true; return false; },
    },
    onUpdate: ({ editor }) => { props.onChange(editor.getHTML(), editor.storage.characterCount.words()); detectTrigger(editor); },
    onSelectionUpdate: ({ editor }) => detectTrigger(editor),
    onCreate: ({ editor }) => { (editor.storage as any).pageId = props.pageId; props.onReady?.(editor); },
  }, [props.pageId]);
  const editorRef = useRef<Editor | null>(null); editorRef.current = editor;

  function detectTrigger(e: Editor) {
    const { $from, empty } = e.state.selection; if (!empty) { setSlash(null); return; }
    const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 40), $from.parentOffset, undefined, '\ufffc');
    const m = before.match(/(?:^|\s)\/([\p{L}\d ]{0,20})$/u) ?? null; const mm = before.match(/(?:^|\s)@([\p{L}\d ]{0,30})$/u) ?? null;
    const hit = m ? { q: m[1], kind: 'slash' as const } : mm ? { q: mm[1], kind: 'mention' as const } : null;
    if (!hit || $from.parent.type.name === 'codeBlock' || (hit.kind === 'slash' && hit.q.endsWith('  '))) { if (slashRef.current) setSlash(null); return; }
    const from = $from.pos - hit.q.length - 1; const c = e.view.coordsAtPos($from.pos);
    if (!slashRef.current || slashRef.current.q !== hit.q || slashRef.current.kind !== hit.kind) setSel(0);
    setSlash({ q: hit.q, from, x: c.left, y: c.bottom + 6, kind: hit.kind });
  }
  useEffect(() => { if (slash?.kind === 'mention') { const t = setTimeout(async () => setPages(slash.q.trim() ? (await ws.search(slash.q, { kinds: ['page'], limit: 8 })).map((r: any) => ({ id: r.id, title: r.title })) : (await ws.listPages({ limit: 8 })).filter((p: any) => p.id !== props.pageId).map((p: any) => ({ id: p.id, title: p.title || 'Untitled', icon: p.icon }))), 60); return () => clearTimeout(t); } }, [slash?.q, slash?.kind]);

  const items: any[] = slash?.kind === 'slash' ? SLASH.filter((i) => !slash.q || (i.label + ' ' + i.key).toLowerCase().includes(slash.q.toLowerCase().trim())) : slash?.kind === 'mention' ? [...pages.map((p) => ({ key: p.id, label: p.title, icon: p.icon || 'FileText', page: p })), ...(slash.q.trim() ? [{ key: 'new', label: 'Create page “' + slash.q.trim() + '”', icon: 'FilePlus', create: slash.q.trim() }] : [])] : [];
  itemsRef.current = items;
  function choose(it: any) {
    const e = editorRef.current; const s = slashRef.current; if (!e || !s) return; setSlash(null);
    e.chain().focus().deleteRange({ from: s.from, to: e.state.selection.from }).run();
    if (s.kind === 'slash') Promise.resolve((it as SlashItem).run(e)).catch(toastError);
    else if (it.page) e.chain().focus().insertContent({ type: 'pageRef', attrs: { id: it.page.id, title: it.page.title } }).insertContent(' ').run();
    else if (it.create) ws.createPage({ title: it.create }).then((p: any) => e.chain().focus().insertContent({ type: 'pageRef', attrs: { id: p.id, title: p.title } }).insertContent(' ').run());
  }

  // Find & replace
  const setFindQuery = (q: string, current = 0) => { const e = editorRef.current; if (!e) return; e.view.dispatch(e.state.tr.setMeta(findKey, { query: q, current })); };
  const findStep = (d: number) => { const e = editorRef.current; if (!e) return; const st = findKey.getState(e.state)!; if (!st.matches.length) return; const c = (st.current + d + st.matches.length) % st.matches.length; e.view.dispatch(e.state.tr.setMeta(findKey, { query: st.query, current: c })); const m = st.matches[c]; e.commands.setTextSelection(m); (e.view.domAtPos(m.from).node as HTMLElement)?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const replace = (all: boolean) => { const e = editorRef.current; if (!e || !find) return; const st = findKey.getState(e.state)!; if (!st.matches.length) return; const list = all ? [...st.matches].reverse() : [st.matches[st.current]]; let tr = e.state.tr; for (const m of list) tr = find.r ? tr.insertText(find.r, m.from, m.to) : tr.delete(m.from, m.to); e.view.dispatch(tr); };
  useImperativeHandle(ref, () => ({ editor, openFind: () => setFind((f) => f ?? { q: '', r: '' }) }), [editor]);
  useEffect(() => { if (find) setFindQuery(find.q); else setFindQuery(''); }, [find?.q, !!find]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'h') && !e.shiftKey) { e.preventDefault(); setFind((f) => f ?? { q: editorRef.current?.state.doc.textBetween(editorRef.current.state.selection.from, editorRef.current.state.selection.to) ?? '', r: '' }); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  // Block drag handle
  const onMouseMove = (ev: React.MouseEvent) => {
    const e = editorRef.current; if (!e || !wrapRef.current || !e.isEditable) return;
    const pos = e.view.posAtCoords({ left: Math.max(ev.clientX, e.view.dom.getBoundingClientRect().left + 40), top: ev.clientY }); if (!pos) return;
    const $p = e.state.doc.resolve(pos.pos); if ($p.depth < 1) return; const start = $p.before(1);
    const dom = e.view.nodeDOM(start) as HTMLElement | null; if (!dom || !(dom instanceof HTMLElement)) return;
    const top = dom.getBoundingClientRect().top - wrapRef.current.getBoundingClientRect().top + (dom.tagName.match(/^H[1-3]$/) ? 6 : 1);
    if (!handle || handle.pos !== start || Math.abs(handle.top - top) > 1) setHandle({ top, pos: start });
  };
  const onHandleDragStart = (ev: React.DragEvent) => {
    const e = editorRef.current; if (!e || !handle) return; const sel = NodeSelection.create(e.state.doc, handle.pos); e.view.dispatch(e.state.tr.setSelection(sel));
    const slice = sel.content(); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/html', ''); const dom = e.view.nodeDOM(handle.pos) as HTMLElement; if (dom) ev.dataTransfer.setDragImage(dom, 0, 0);
    (e.view as any).dragging = { slice, move: true };
  };
  const onHandleClick = () => { const e = editorRef.current; if (!e || !handle) return; const node = e.state.doc.nodeAt(handle.pos); if (!node) return; e.chain().focus().setTextSelection(handle.pos + 1).run(); e.chain().insertContentAt(handle.pos + node.nodeSize, { type: 'paragraph' }).setTextSelection(handle.pos + node.nodeSize + 1).insertContent('/').run(); };

  let lastGroup = '';
  return <div className="editor-wrap" ref={wrapRef} onMouseMove={onMouseMove} onMouseLeave={() => setHandle(null)}>
    {find && <div className="find-bar" role="search">
      <Icon name="Search" size={14} className="faint" /><input className="input bare" autoFocus placeholder="Find" value={find.q} onChange={(e) => setFind({ ...find, q: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') findStep(e.shiftKey ? -1 : 1); if (e.key === 'Escape') setFind(null); }} />
      <span className="faint tnum" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{editor ? (() => { const s = findKey.getState(editor.state); return s?.matches.length ? (s.current + 1) + ' of ' + s.matches.length : find.q ? 'No results' : ''; })() : ''}</span>
      <button className="icon-btn sm" aria-label="Previous match" onClick={() => findStep(-1)}><Icon name="ChevronUp" size={14} /></button><button className="icon-btn sm" aria-label="Next match" onClick={() => findStep(1)}><Icon name="ChevronDown" size={14} /></button>
      <span className="vdiv" /><input className="input bare" placeholder="Replace with" value={find.r} onChange={(e) => setFind({ ...find, r: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') replace(false); if (e.key === 'Escape') setFind(null); }} />
      <button className="btn sm ghost" onClick={() => replace(false)}>Replace</button><button className="btn sm ghost" onClick={() => replace(true)}>All</button>
      <button className="icon-btn sm" aria-label="Close find" onClick={() => setFind(null)}><Icon name="X" size={14} /></button>
    </div>}
    {handle && editor?.isEditable && <div className="block-handle" style={{ top: handle.top }}>
      <button className="icon-btn sm" aria-label="Add block below" title="Add block below" onClick={onHandleClick}><Icon name="Plus" size={14} /></button>
      <div className="icon-btn sm drag" draggable onDragStart={onHandleDragStart} title="Drag to move" aria-label="Drag to move block"><Icon name="GripVertical" size={14} /></div>
    </div>}
    <div className="bubble-host">{editor && <BubbleMenu editor={editor} tippyOptions={{ duration: 120, maxWidth: 'none' }} shouldShow={({ editor, state }) => !state.selection.empty && !(state.selection instanceof NodeSelection) && !editor.isActive('codeBlock')}>
      <div className="bubble">
        <select className="bubble-sel" aria-label="Block type" value={editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p'} onChange={(e) => { const v = e.target.value; const c = editor.chain().focus(); if (v === 'p') c.setParagraph().run(); else c.toggleHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run(); }}>
          <option value="p">Text</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option></select>
        <span className="vdiv" />
        {([['bold', 'Bold', 'Ctrl+B'], ['italic', 'Italic', 'Ctrl+I'], ['underline', 'Underline', 'Ctrl+U'], ['strike', 'Strikethrough', 'Ctrl+Shift+S'], ['code', 'Code', 'Ctrl+E'], ['highlight', 'Highlight', 'Ctrl+Shift+H']] as const).map(([m, label]) =>
          <button key={m} className={'icon-btn sm' + (editor.isActive(m) ? ' on' : '')} aria-label={label} title={label} onClick={() => (editor.chain().focus() as any)['toggle' + m[0].toUpperCase() + m.slice(1)]().run()}><Icon name={{ bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', code: 'Code', highlight: 'Highlighter' }[m]} size={14} /></button>)}
        <span className="vdiv" />
        <button className={'icon-btn sm' + (editor.isActive('link') ? ' on' : '')} aria-label="Link" title="Link" onClick={async () => { if (editor.isActive('link')) { editor.chain().focus().unsetLink().run(); return; } const u = await promptDialog({ title: 'Add link', placeholder: 'https://', confirm: 'Apply' }); if (u) editor.chain().focus().setLink({ href: /^(https?:|mailto:)/.test(u) ? u : 'https://' + u }).run(); }}><Icon name="Link" size={14} /></button>
        <button className="icon-btn sm" aria-label="Turn into checklist" title="Checklist" onClick={() => editor.chain().focus().toggleTaskList().run()}><Icon name="ListChecks" size={14} /></button>
        <button className="icon-btn sm" aria-label="Turn into quote" title="Quote" onClick={() => editor.chain().focus().toggleBlockquote().run()}><Icon name="Quote" size={14} /></button>
        <button className="icon-btn sm" aria-label="Clear formatting" title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().run()}><Icon name="RemoveFormatting" size={14} /></button>
      </div>
    </BubbleMenu>}</div>
    {editor?.isActive('table') && <div className="table-tools">
      <button className="btn sm ghost" onClick={() => editor.chain().focus().addRowAfter().run()}><Icon name="Plus" size={13} />Row</button><button className="btn sm ghost" onClick={() => editor.chain().focus().addColumnAfter().run()}><Icon name="Plus" size={13} />Column</button>
      <button className="btn sm ghost" onClick={() => editor.chain().focus().deleteRow().run()}>Delete row</button><button className="btn sm ghost" onClick={() => editor.chain().focus().deleteColumn().run()}>Delete column</button>
      <button className="btn sm ghost" onClick={() => editor.chain().focus().toggleHeaderRow().run()}>Header row</button><button className="btn sm ghost danger" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</button>
    </div>}
    <EditorContent editor={editor} />
    {slash && items.length > 0 && <div className="pop slash" style={{ left: Math.min(slash.x, innerWidth - 300), top: slash.y + 280 > innerHeight ? slash.y - 300 : slash.y, width: 280, maxHeight: 290 }} role="listbox">
      {items.map((it, i) => { const head = slash.kind === 'slash' && it.group !== lastGroup ? (lastGroup = it.group) : null; return <React.Fragment key={it.key}>
        {head && <div className="menu-h">{head}</div>}
        <button className={'menu-item' + (i === sel ? ' sel' : '')} ref={(el) => { if (i === sel) el?.scrollIntoView({ block: 'nearest' }); }} onMouseDown={(e) => { e.preventDefault(); choose(it); }} onMouseMove={() => setSel(i)}>
          <span className="slash-ico"><Icon name={it.icon} size={15} /></span><span className="ellipsis">{it.label}</span>{it.hint && <span className="hint mono" style={{ fontSize: 11 }}>{it.hint}</span>}</button></React.Fragment>; })}
    </div>}
  </div>;
});
