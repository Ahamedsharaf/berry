// Markdown <-> editor HTML conversion (Markdown import, Markdown/HTML export).
import TurndownService from 'turndown';
import { marked } from 'marked';

let td: TurndownService | null = null;
function turndown() {
  if (td) return td;
  td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  td.addRule('taskItem', { filter: (n: any) => n.nodeName === 'LI' && n.getAttribute && n.getAttribute('data-type') === 'taskItem', replacement: (content: string, n: any) => '- [' + (n.getAttribute('data-checked') === 'true' ? 'x' : ' ') + '] ' + content.replace(/^\s+|\s+$/g, '').replace(/\n+/g, ' ') + '\n' });
  td.addRule('callout', { filter: (n: any) => n.nodeName === 'DIV' && n.getAttribute && n.getAttribute('data-callout') !== null, replacement: (c: string) => '\n> **Note:** ' + c.trim().replace(/\n/g, '\n> ') + '\n\n' });
  td.addRule('math', { filter: (n: any) => n.getAttribute && n.getAttribute('data-math') !== null, replacement: (_c: string, n: any) => (n.getAttribute('data-display') === 'block' ? '\n$$' + n.getAttribute('data-math') + '$$\n' : '$' + n.getAttribute('data-math') + '$') });
  td.addRule('pageRef', { filter: (n: any) => n.getAttribute && n.getAttribute('data-page-ref') !== null, replacement: (c: string) => '[[' + c.replace(/^@/, '') + ']]' });
  td.addRule('strike', { filter: ['del', 's'] as any, replacement: (c: string) => '~~' + c + '~~' });
  td.addRule('tableCell', { filter: ['th', 'td'], replacement: (c: string) => ' ' + c.trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|') + ' |' });
  td.addRule('tableRow', { filter: 'tr', replacement: (c: string, n: any) => { let s = '|' + c + '\n'; const parent = n.parentNode; if (parent && (parent.firstChild === n || parent.firstElementChild === n) && (parent.nodeName === 'THEAD' || (parent.nodeName === 'TBODY' && !parent.parentNode?.querySelector?.('thead')))) { s += '|' + Array.from(n.childNodes).filter((x: any) => x.nodeType === 1).map(() => ' --- |').join('') + '\n'; } return s; } });
  td.addRule('table', { filter: 'table', replacement: (c: string) => '\n\n' + c.replace(/\n\n+/g, '\n') + '\n\n' });
  td.addRule('tbody', { filter: ['thead', 'tbody'] as any, replacement: (c: string) => c });
  return td;
}

export function htmlToMarkdown(html: string, title?: string): string {
  const body = turndown().turndown(html || '');
  return (title ? '# ' + title + '\n\n' : '') + body.trim() + '\n';
}

export function markdownToHtml(md: string): { title: string | null; html: string } {
  let title: string | null = null; let src = md.replace(/^\uFEFF/, '');
  const m = src.match(/^#\s+(.+)\n/); if (m) { title = m[1].trim(); src = src.slice(m[0].length); }
  let html = marked.parse(src, { async: false, gfm: true }) as string;
  html = html.replace(/<li>\s*(?:<p>)?\s*<input ([^>]*)type="checkbox"([^>]*)>\s*([\s\S]*?)(?:<\/p>)?\s*<\/li>/g, (_s, a, b, t) => '<li data-type="taskItem" data-checked="' + (/checked/.test(a + b) ? 'true' : 'false') + '"><p>' + t.trim() + '</p></li>');
  html = html.replace(/<li>\s*(?:<p>)?\[( |x|X)\]\s*([\s\S]*?)(?:<\/p>)?\s*<\/li>/g, (_s, c, t) => '<li data-type="taskItem" data-checked="' + (c.trim() ? 'true' : 'false') + '"><p>' + t + '</p></li>');
  html = html.replace(/<ul>(\s*<li data-type="taskItem")/g, '<ul data-type="taskList">$1');
  html = html.replace(/\[\[([^\]]+)\]\]/g, (_s, t) => '<span data-page-title="' + t.replace(/"/g, '&quot;') + '">' + t + '</span>');
  return { title, html };
}

const DOC_CSS = 'body{font-family:Inter,"Segoe UI Variable","Segoe UI",system-ui,sans-serif;color:#202124;max-width:720px;margin:48px auto;padding:0 24px;line-height:1.65;font-size:16px}h1{font-size:32px;letter-spacing:-.02em;margin:0 0 24px}h2{font-size:20px;margin:32px 0 8px}h3{font-size:17px;margin:24px 0 6px}pre{background:#F3F3F1;padding:12px 16px;border-radius:6px;overflow:auto;font-family:"JetBrains Mono",Consolas,monospace;font-size:13px}code{font-family:"JetBrains Mono",Consolas,monospace}blockquote{border-left:3px solid #E8E8E6;margin:0;padding-left:16px;color:#66686C}table{border-collapse:collapse;width:100%;margin:16px 0}td,th{border:1px solid #E8E8E6;padding:6px 10px;text-align:left;vertical-align:top}th{background:#F7F7F5}[data-callout]{background:#F3F3F1;border-radius:6px;padding:12px 16px;margin:12px 0}ul[data-type=taskList]{list-style:none;padding-left:4px}img{max-width:100%}hr{border:0;border-top:1px solid #E8E8E6;margin:24px 0}';

export function htmlDocument(title: string, html: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title><meta name="generator" content="Orsen Folio 1.0.0"><style>' + DOC_CSS + '</style></head><body><h1>' + esc(title) + '</h1>' + html + '</body></html>';
}
