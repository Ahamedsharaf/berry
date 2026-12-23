// Business logic for one workspace. Pure Node (no Electron), so it is fully unit-testable.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { FolioDB } from './db';
import { randomId, sha256 } from './crypto';
import { suggestIcon } from './icons';
import { parseRecurrence, nextOccurrence, occurrencesBetween } from './recurrence';
import { parseNaturalDate } from './nldate';
import { runFormula, Value } from './formula';
import { parseCSV, toCSV } from './csv';
import { parseICS, toICS } from './ics';
import { BUILTIN_TEMPLATES } from './templates';

const now = () => Date.now();
const J = (s: string | null | undefined, d: any) => { if (!s) return d; try { return JSON.parse(s); } catch { return d; } };
export function htmlToText(html: string): string {
  return html.replace(/<(br|\/p|\/h[1-6]|\/li|\/tr|\/blockquote|\/pre)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n+/g, '\n').trim();
}
export function ftsQuery(q: string): string | null {
  const toks = q.normalize('NFKC').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean).slice(0, 12);
  if (!toks.length) return null;
  return toks.map((t) => '"' + t.replace(/"/g, '') + '"*').join(' AND ');
}

export interface Page { id: string; parent_id: string | null; kind: string; title: string; content: string; text: string; icon: string | null; icon_color: string | null; icon_manual: number; favorite: number; pinned: number; archived: number; deleted_at: number | null; sort: number; props: string; tags: string; created_at: number; updated_at: number }

export class Workspace {
  readonly db: FolioDB; readonly dir: string; autoIcons = true;
  constructor(db: FolioDB, dir: string) { this.db = db; this.dir = dir; fs.mkdirSync(path.join(dir, 'files'), { recursive: true }); fs.mkdirSync(path.join(dir, 'audio'), { recursive: true }); }

  // ---------- search index ----------
  // search_ref maps each item id to its FTS5 rowid so updates delete by rowid (O(log n)) instead of scanning the
  // UNINDEXED ref_id column (O(n)), which made bulk inserts and index rebuilds quadratic at 10k+ items.
  index(kind: string, id: string, title: string, body: string) {
    this.unindex(id);
    this.db.run('INSERT INTO search_idx(kind, ref_id, title, body) VALUES (?,?,?,?)', [kind, id, title, body.slice(0, 200000)]);
    this.db.run('INSERT OR REPLACE INTO search_ref(ref_id, rid) VALUES (?, last_insert_rowid())', [id]);
  }
  unindex(id: string) {
    const rid = this.db.value('SELECT rid FROM search_ref WHERE ref_id=?', [id]);
    if (rid === undefined || rid === null) return;
    this.db.run('DELETE FROM search_idx WHERE rowid=?', [rid]);
    this.db.run('DELETE FROM search_ref WHERE ref_id=?', [id]);
  }
  rebuildIndex() {
    this.db.transaction(() => {
      this.db.run('DELETE FROM search_idx'); this.db.run('DELETE FROM search_ref');
      for (const p of this.db.all<Page>('SELECT id,kind,title,text,tags FROM pages WHERE deleted_at IS NULL')) this.index(p.kind === 'note' ? 'page' : p.kind, p.id, p.title, p.text + ' ' + J(p.tags, []).join(' '));
      for (const m of this.db.all('SELECT id,title,notes_text,agenda,participants FROM meetings WHERE deleted_at IS NULL')) this.index('meeting', m.id, m.title, m.agenda + ' ' + m.notes_text + ' ' + J(m.participants, []).join(' '));
      for (const t of this.db.all('SELECT id,title,notes,tags FROM tasks WHERE deleted_at IS NULL')) this.index('task', t.id, t.title, t.notes + ' ' + J(t.tags, []).join(' '));
      for (const e of this.db.all('SELECT id,title,notes,location FROM events WHERE deleted_at IS NULL')) this.index('event', e.id, e.title, e.notes + ' ' + e.location);
      for (const p of this.db.all('SELECT id,name,description FROM projects WHERE deleted_at IS NULL')) this.index('project', p.id, p.name, p.description);
      for (const d of this.db.all('SELECT id,name FROM dbs WHERE deleted_at IS NULL')) this.index('database', d.id, d.name, '');
      for (const r of this.db.all('SELECT r.id, r.data, d.name FROM db_rows r JOIN dbs d ON d.id=r.db_id WHERE r.deleted_at IS NULL AND d.deleted_at IS NULL')) this.indexRow(r.id, r.data, r.name);
      for (const f of this.db.all('SELECT id,name,tags FROM files WHERE deleted_at IS NULL')) this.index('file', f.id, f.name, J(f.tags, []).join(' '));
    });
  }
  private indexRow(id: string, data: string, dbName: string) {
    const d = J(data, {}); const vals = Object.values(d).filter((v) => typeof v === 'string' || typeof v === 'number').map(String);
    this.index('record', id, vals[0] ?? 'Untitled', dbName + ' ' + vals.slice(1).join(' '));
  }

  search(q: string, opts: { kinds?: string[]; limit?: number } = {}) {
    const fq = ftsQuery(q); if (!fq) return [];
    const kinds = opts.kinds?.length ? ' AND kind IN (' + opts.kinds.map(() => '?').join(',') + ')' : '';
    const rows = this.db.all<{ kind: string; ref_id: string; title: string; snip: string; rank: number }>(
      "SELECT kind, ref_id, title, snippet(search_idx, 3, '\u0002', '\u0003', '…', 14) AS snip, bm25(search_idx, 0, 0, 8.0, 1.0) AS rank FROM search_idx WHERE search_idx MATCH ?" + kinds + ' ORDER BY rank LIMIT ?',
      [fq, ...(opts.kinds ?? []), opts.limit ?? 50]);
    return rows.map((r) => ({ kind: r.kind, id: r.ref_id, title: r.title || 'Untitled', snippet: r.snip }));
  }

  // ---------- pages ----------
  listPages(opts: { kind?: string; parent_id?: string | null; favorites?: boolean; archived?: boolean; limit?: number; offset?: number } = {}) {
    const w: string[] = ['deleted_at IS NULL']; const b: any[] = [];
    w.push('archived=?'); b.push(opts.archived ? 1 : 0);
    if (opts.kind) { w.push('kind=?'); b.push(opts.kind); }
    if (opts.parent_id !== undefined) { if (opts.parent_id === null) w.push('parent_id IS NULL'); else { w.push('parent_id=?'); b.push(opts.parent_id); } }
    if (opts.favorites) w.push('favorite=1');
    return this.db.all<Page>('SELECT id,parent_id,kind,title,icon,icon_color,icon_manual,favorite,pinned,archived,sort,tags,props,created_at,updated_at, substr(text,1,180) AS text FROM pages WHERE ' + w.join(' AND ') + ' ORDER BY ' + (opts.parent_id !== undefined ? 'sort, created_at' : 'updated_at DESC') + ' LIMIT ? OFFSET ?', [...b, opts.limit ?? 500, opts.offset ?? 0]);
  }
  pageTree() { return this.db.all<Page>('SELECT id,parent_id,kind,title,icon,icon_color,favorite,pinned,sort,updated_at FROM pages WHERE deleted_at IS NULL AND archived=0 ORDER BY sort, created_at'); }
  countPages() { return Number(this.db.value('SELECT count(*) FROM pages WHERE deleted_at IS NULL')); }
  getPage(id: string) { return this.db.get<Page>('SELECT * FROM pages WHERE id=?', [id]) ?? null; }

  createPage(input: Partial<Page> & { templateId?: string } = {}) {
    const id = input.id ?? randomId(); const t = now();
    let content = input.content ?? ''; let title = input.title ?? '';
    if (input.templateId) { const tpl = this.getTemplate(input.templateId); if (tpl) { content = tpl.content; title = title || tpl.name; } }
    const sug = this.autoIcons && !input.icon ? suggestIcon(title, htmlToText(content)) : null;
    const sort = Number(this.db.value('SELECT coalesce(max(sort),0)+1 FROM pages WHERE ' + (input.parent_id ? 'parent_id=?' : 'parent_id IS NULL'), input.parent_id ? [input.parent_id] : []));
    const text = htmlToText(content);
    this.db.transaction(() => {
      this.db.run('INSERT INTO pages(id,parent_id,kind,title,content,text,icon,icon_color,icon_manual,props,tags,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [id, input.parent_id ?? null, input.kind ?? 'note', title, content, text, input.icon ?? sug?.icon ?? null, input.icon_color ?? sug?.color ?? null, input.icon ? 1 : 0, input.props ?? '{}', input.tags ?? '[]', sort, t, t]);
      this.index(input.kind && input.kind !== 'note' ? input.kind : 'page', id, title, text);
      this.logActivity(id, 'created');
      if (input.templateId) { const tpl = BUILTIN_TEMPLATES.find((x) => x.id === input.templateId); if (tpl?.db) { const dbId = this.createDatabase({ name: tpl.db.name, schema: tpl.db.schema, icon: tpl.icon }).id; this.db.run("UPDATE pages SET props=json_set(props,'$.linkedDb',?) WHERE id=?", [dbId, id]); } }
    });
    return this.getPage(id)!;
  }

  updatePage(id: string, patch: Partial<Page>) {
    const cur = this.getPage(id); if (!cur) throw new Error('This page no longer exists.');
    const next = { ...cur, ...patch, updated_at: now() };
    if (patch.content !== undefined) next.text = htmlToText(patch.content);
    if (patch.icon !== undefined && patch.icon_manual === undefined) next.icon_manual = patch.icon ? 1 : 0;
    if ((patch.title !== undefined || patch.content !== undefined) && !next.icon_manual && this.autoIcons) { const s = suggestIcon(next.title, next.text.slice(0, 3000)); if (s) { next.icon = s.icon; next.icon_color = s.color ?? next.icon_color; } }
    this.db.transaction(() => {
      if (patch.content !== undefined && patch.content !== cur.content) {
        const last = Number(this.db.value('SELECT coalesce(max(created_at),0) FROM page_versions WHERE page_id=?', [id]));
        if (now() - last > 5 * 60_000 && cur.content) this.db.run('INSERT INTO page_versions(id,page_id,title,content,created_at) VALUES (?,?,?,?,?)', [randomId(), id, cur.title, cur.content, now()]);
        this.updateLinks(id, patch.content);
      }
      this.db.run('UPDATE pages SET parent_id=?,kind=?,title=?,content=?,text=?,icon=?,icon_color=?,icon_manual=?,favorite=?,pinned=?,archived=?,sort=?,props=?,tags=?,updated_at=? WHERE id=?',
        [next.parent_id, next.kind, next.title, next.content, next.text, next.icon, next.icon_color, next.icon_manual, next.favorite, next.pinned, next.archived, next.sort, next.props, next.tags, next.updated_at, id]);
      if (patch.title !== undefined || patch.content !== undefined || patch.tags !== undefined) this.index(next.kind === 'note' ? 'page' : next.kind, id, next.title, next.text + ' ' + J(next.tags, []).join(' '));
    });
    return this.getPage(id)!;
  }
  snapshotPage(id: string) { const p = this.getPage(id); if (p) this.db.run('INSERT INTO page_versions(id,page_id,title,content,created_at) VALUES (?,?,?,?,?)', [randomId(), id, p.title, p.content, now()]); }
  resetIcon(id: string) { this.db.run('UPDATE pages SET icon_manual=0, icon=NULL WHERE id=?', [id]); const p = this.getPage(id)!; const s = suggestIcon(p.title, p.text); this.db.run('UPDATE pages SET icon=?, icon_color=? WHERE id=?', [s?.icon ?? null, s?.color ?? null, id]); return this.getPage(id); }
  private updateLinks(id: string, html: string) {
    this.db.run('DELETE FROM links WHERE src=?', [id]);
    const re = /data-page-ref="([^"]+)"/g; let m: RegExpExecArray | null; const seen = new Set<string>();
    while ((m = re.exec(html))) if (!seen.has(m[1]) && m[1] !== id) { seen.add(m[1]); this.db.run('INSERT OR IGNORE INTO links(src,dst) VALUES (?,?)', [id, m[1]]); }
  }
  backlinks(id: string) { return this.db.all('SELECT p.id,p.title,p.icon,p.kind FROM links l JOIN pages p ON p.id=l.src WHERE l.dst=? AND p.deleted_at IS NULL', [id]); }
  related(id: string) {
    const p = this.getPage(id); if (!p) return [];
    const words = p.title.split(/\s+/).filter((w) => w.length > 3).slice(0, 4); if (!words.length) return [];
    const fq = words.map((w) => '"' + w.replace(/"/g, '') + '"').join(' OR ');
    try { return this.db.all("SELECT ref_id AS id, kind, title FROM search_idx WHERE search_idx MATCH ? AND ref_id<>? ORDER BY bm25(search_idx) LIMIT 6", [fq, id]); } catch { return []; }
  }
  movePage(id: string, parent_id: string | null, sort?: number) {
    let p: string | null = parent_id; while (p) { if (p === id) throw new Error('A page cannot be moved inside itself.'); p = this.getPage(p)?.parent_id ?? null; }
    this.db.run('UPDATE pages SET parent_id=?, sort=coalesce(?,sort), updated_at=? WHERE id=?', [parent_id, sort ?? null, now(), id]);
  }
  duplicatePage(id: string) { const p = this.getPage(id)!; return this.createPage({ ...p, id: undefined, title: p.title + ' (copy)', icon: p.icon_manual ? p.icon : undefined, favorite: 0 } as any); }
  trashPage(id: string) {
    const ids = [id, ...this.descendants(id)];
    this.db.transaction(() => { for (const x of ids) { this.db.run('UPDATE pages SET deleted_at=? WHERE id=?', [now(), x]); this.unindex(x); } this.logActivity(id, 'moved to trash'); });
  }
  descendants(id: string): string[] { const kids = this.db.all<{ id: string }>('SELECT id FROM pages WHERE parent_id=?', [id]).map((r) => r.id); return kids.flatMap((k) => [k, ...this.descendants(k)]); }
  versions(id: string) { return this.db.all('SELECT id,title,created_at,length(content) AS size FROM page_versions WHERE page_id=? ORDER BY created_at DESC LIMIT 100', [id]); }
  getVersion(vid: string) { return this.db.get('SELECT * FROM page_versions WHERE id=?', [vid]); }
  restoreVersion(pageId: string, vid: string) { const v = this.getVersion(vid); if (!v) throw new Error('Version not found'); this.snapshotPage(pageId); return this.updatePage(pageId, { title: v.title, content: v.content }); }
  addComment(page_id: string, body: string) { const id = randomId(); this.db.run('INSERT INTO comments(id,page_id,body,created_at) VALUES (?,?,?,?)', [id, page_id, body, now()]); return id; }
  comments(page_id: string) { return this.db.all('SELECT * FROM comments WHERE page_id=? ORDER BY created_at', [page_id]); }
  deleteComment(id: string) { this.db.run('DELETE FROM comments WHERE id=?', [id]); }
  logActivity(page_id: string | null, action: string) { this.db.run('INSERT INTO activity(page_id,action,at) VALUES (?,?,?)', [page_id, action, now()]); }
  activity(page_id: string) { return this.db.all('SELECT action, at FROM activity WHERE page_id=? ORDER BY at DESC LIMIT 50', [page_id]); }

  // ---------- trash ----------
  trash() {
    return [
      ...this.db.all("SELECT id, title, 'page' AS kind, deleted_at FROM pages WHERE deleted_at IS NOT NULL AND (parent_id IS NULL OR parent_id NOT IN (SELECT id FROM pages WHERE deleted_at IS NOT NULL))"),
      ...this.db.all("SELECT id, title, 'meeting' AS kind, deleted_at FROM meetings WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, title, 'task' AS kind, deleted_at FROM tasks WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, title, 'event' AS kind, deleted_at FROM events WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, name AS title, 'database' AS kind, deleted_at FROM dbs WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, name AS title, 'canvas' AS kind, deleted_at FROM canvases WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, name AS title, 'file' AS kind, deleted_at FROM files WHERE deleted_at IS NOT NULL"),
      ...this.db.all("SELECT id, name AS title, 'project' AS kind, deleted_at FROM projects WHERE deleted_at IS NOT NULL"),
    ].sort((a, b) => b.deleted_at - a.deleted_at);
  }
  private table(kind: string) { return ({ page: 'pages', meeting: 'meetings', task: 'tasks', event: 'events', database: 'dbs', canvas: 'canvases', file: 'files', project: 'projects' } as Record<string, string>)[kind]; }
  restore(kind: string, id: string) {
    const t = this.table(kind); if (!t) throw new Error('Unknown item');
    const ids = kind === 'page' ? [id, ...this.descendants(id)] : [id];
    this.db.transaction(() => { for (const x of ids) this.db.run('UPDATE ' + t + ' SET deleted_at=NULL WHERE id=?', [x]); });
    this.rebuildIndex();
  }
  purge(kind: string, id: string) {
    const t = this.table(kind); if (!t) throw new Error('Unknown item');
    this.db.transaction(() => {
      if (kind === 'page') for (const x of [id, ...this.descendants(id)]) { this.db.run('DELETE FROM pages WHERE id=?', [x]); this.db.run('DELETE FROM page_versions WHERE page_id=?', [x]); this.db.run('DELETE FROM links WHERE src=? OR dst=?', [x, x]); this.db.run('DELETE FROM comments WHERE page_id=?', [x]); }
      else if (kind === 'file') { const f = this.db.get('SELECT * FROM files WHERE id=?', [id]); if (f?.mode === 'import') fs.rmSync(path.join(this.dir, f.path), { force: true }); this.db.run('DELETE FROM files WHERE id=?', [id]); }
      else if (kind === 'meeting') { for (const r of this.recordings(id)) fs.rmSync(path.join(this.dir, r.file), { force: true }); this.db.run('DELETE FROM recordings WHERE meeting_id=?', [id]); this.db.run('DELETE FROM meetings WHERE id=?', [id]); }
      else if (kind === 'database') { this.db.run('DELETE FROM db_rows WHERE db_id=?', [id]); this.db.run('DELETE FROM dbs WHERE id=?', [id]); }
      else this.db.run('DELETE FROM ' + t + ' WHERE id=?', [id]);
      this.unindex(id);
    });
  }
  emptyTrash() { for (const it of this.trash()) this.purge(it.kind, it.id); }

  // ---------- meetings ----------
  listMeetings(opts: { q?: string; upcoming?: boolean; limit?: number } = {}) {
    if (opts.q) { const ids = this.search(opts.q, { kinds: ['meeting'], limit: 200 }).map((r) => r.id); if (!ids.length) return []; return this.db.all('SELECT * FROM meetings WHERE deleted_at IS NULL AND id IN (' + ids.map(() => '?').join(',') + ') ORDER BY starts_at DESC', ids); }
    if (opts.upcoming) return this.db.all("SELECT * FROM meetings WHERE deleted_at IS NULL AND starts_at >= ? AND status<>'done' ORDER BY starts_at LIMIT ?", [now() - 36e5, opts.limit ?? 20]);
    return this.db.all('SELECT * FROM meetings WHERE deleted_at IS NULL ORDER BY pinned DESC, starts_at DESC LIMIT ?', [opts.limit ?? 1000]);
  }
  getMeeting(id: string) { return this.db.get('SELECT * FROM meetings WHERE id=?', [id]) ?? null; }
  createMeeting(input: any = {}) {
    const id = randomId(); const t = now();
    this.db.run('INSERT INTO meetings(id,title,starts_at,duration_min,status,participants,agenda,notes,notes_text,template,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, input.title || 'Untitled meeting', input.starts_at ?? t, input.duration_min ?? 30, input.status ?? (input.starts_at && input.starts_at > t ? 'scheduled' : 'in_progress'), JSON.stringify(input.participants ?? []), input.agenda ?? '', input.notes ?? '', htmlToText(input.notes ?? ''), input.template ?? null, t, t]);
    this.index('meeting', id, input.title || 'Untitled meeting', (input.agenda ?? '') + ' ' + (input.participants ?? []).join(' '));
    return this.getMeeting(id);
  }
  updateMeeting(id: string, patch: any) {
    const cur = this.getMeeting(id); if (!cur) throw new Error('This meeting no longer exists.');
    const n = { ...cur, ...patch, updated_at: now() };
    for (const k of ['participants', 'decisions']) if (Array.isArray(n[k])) n[k] = JSON.stringify(n[k]);
    if (patch.notes !== undefined) n.notes_text = htmlToText(patch.notes);
    this.db.run('UPDATE meetings SET title=?,starts_at=?,duration_min=?,status=?,participants=?,agenda=?,notes=?,notes_text=?,decisions=?,follow_up=?,pinned=?,updated_at=? WHERE id=?',
      [n.title, n.starts_at, n.duration_min, n.status, n.participants, n.agenda, n.notes, n.notes_text, n.decisions, n.follow_up, n.pinned, n.updated_at, id]);
    this.index('meeting', id, n.title, n.agenda + ' ' + n.notes_text + ' ' + J(n.participants, []).join(' ') + ' ' + J(n.decisions, []).join(' '));
    return this.getMeeting(id);
  }
  trashMeeting(id: string) { this.db.run('UPDATE meetings SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }
  meetingTasks(id: string) { return this.db.all('SELECT * FROM tasks WHERE meeting_id=? AND deleted_at IS NULL ORDER BY created_at', [id]); }
  addRecording(meeting_id: string, data: Buffer, mime: string, duration_ms: number, marks: any[] = []) {
    const id = randomId(); const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm'; const rel = 'audio/' + id + '.' + ext;
    const tmp = path.join(this.dir, rel + '.part'); fs.writeFileSync(tmp, data); fs.renameSync(tmp, path.join(this.dir, rel));
    this.db.run('INSERT INTO recordings(id,meeting_id,file,mime,duration_ms,size,marks,created_at) VALUES (?,?,?,?,?,?,?,?)', [id, meeting_id, rel, mime, duration_ms, data.length, JSON.stringify(marks), now()]);
    return this.db.get('SELECT * FROM recordings WHERE id=?', [id]);
  }
  recordings(meeting_id: string) { return this.db.all('SELECT * FROM recordings WHERE meeting_id=? ORDER BY created_at', [meeting_id]); }
  deleteRecording(id: string) { const r = this.db.get('SELECT * FROM recordings WHERE id=?', [id]); if (r) { fs.rmSync(path.join(this.dir, r.file), { force: true }); this.db.run('DELETE FROM recordings WHERE id=?', [id]); } }
  updateRecordingMarks(id: string, marks: any[]) { this.db.run('UPDATE recordings SET marks=? WHERE id=?', [JSON.stringify(marks), id]); }

  // ---------- projects & tasks ----------
  listProjects() { return this.db.all("SELECT p.*, (SELECT count(*) FROM tasks t WHERE t.project_id=p.id AND t.deleted_at IS NULL AND t.parent_id IS NULL) AS total, (SELECT count(*) FROM tasks t WHERE t.project_id=p.id AND t.deleted_at IS NULL AND t.parent_id IS NULL AND t.status='done') AS done FROM projects p WHERE deleted_at IS NULL ORDER BY created_at"); }
  createProject(input: { name: string; color?: string; description?: string; due_at?: number | null }) {
    const id = randomId(); const t = now(); const s = suggestIcon(input.name);
    this.db.run('INSERT INTO projects(id,name,icon,color,description,due_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [id, input.name, s?.icon ?? 'Layers', input.color ?? s?.color ?? '#315DE4', input.description ?? '', input.due_at ?? null, t, t]);
    this.index('project', id, input.name, input.description ?? ''); return this.db.get('SELECT * FROM projects WHERE id=?', [id]);
  }
  updateProject(id: string, patch: any) { const c = this.db.get('SELECT * FROM projects WHERE id=?', [id]); const n = { ...c, ...patch }; this.db.run('UPDATE projects SET name=?,icon=?,color=?,status=?,description=?,due_at=?,updated_at=? WHERE id=?', [n.name, n.icon, n.color, n.status, n.description, n.due_at, now(), id]); this.index('project', id, n.name, n.description); return n; }
  trashProject(id: string) { this.db.run('UPDATE projects SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }

  /** Quick add with natural-language parsing, e.g. "Pay rent tomorrow 5pm #home !2". */
  quickAddTask(input: string, extra: any = {}) {
    let title = input; let due: number | null = null; let priority = 0; const tags: string[] = [];
    title = title.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_, sp, t) => { tags.push(t); return sp; });
    title = title.replace(/(^|\s)!([1-3])(?=\s|$)/, (_, sp, p) => { priority = +p; return sp; });
    const nd = parseNaturalDate(title); if (nd) { due = nd.date.getTime(); title = nd.rest; }
    return this.createTask({ title: title.trim() || input.trim(), due_at: due, priority, tags, ...extra });
  }
  createTask(input: any) {
    const id = randomId(); const t = now();
    this.db.run('INSERT INTO tasks(id,title,notes,project_id,parent_id,status,priority,start_at,due_at,remind_at,recurrence,tags,checklist,depends_on,page_id,meeting_id,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, input.title || 'Untitled task', input.notes ?? '', input.project_id ?? null, input.parent_id ?? null, input.status ?? 'todo', input.priority ?? 0, input.start_at ?? null, input.due_at ?? null, input.remind_at ?? null, input.recurrence ? (typeof input.recurrence === 'string' ? input.recurrence : JSON.stringify(input.recurrence)) : null, JSON.stringify(input.tags ?? []), JSON.stringify(input.checklist ?? []), JSON.stringify(input.depends_on ?? []), input.page_id ?? null, input.meeting_id ?? null, t, t, t]);
    this.index('task', id, input.title || 'Untitled task', (input.notes ?? '') + ' ' + (input.tags ?? []).join(' '));
    if (input.remind_at) this.addReminder({ title: input.title, at: input.remind_at, ref_kind: 'task', ref_id: id });
    return this.getTask(id);
  }
  getTask(id: string) { return this.db.get('SELECT * FROM tasks WHERE id=?', [id]) ?? null; }
  updateTask(id: string, patch: any) {
    const c = this.getTask(id); if (!c) throw new Error('This task no longer exists.');
    const n = { ...c, ...patch, updated_at: now() };
    for (const k of ['tags', 'checklist', 'depends_on']) if (Array.isArray(n[k])) n[k] = JSON.stringify(n[k]);
    if (n.recurrence && typeof n.recurrence === 'object') n.recurrence = JSON.stringify(n.recurrence);
    let spawned: any = null;
    this.db.transaction(() => {
      if (patch.status === 'done' && c.status !== 'done') {
        n.completed_at = now();
        const rule = parseRecurrence(n.recurrence);
        if (rule) { const anchor = c.due_at ?? c.created_at; const nx = nextOccurrence(rule, anchor, Math.max(anchor, now() - 864e5)); if (nx) { spawned = this.createTask({ ...c, id: undefined, status: 'todo', due_at: nx, start_at: c.start_at ? nx - ((c.due_at ?? nx) - c.start_at) : null, tags: J(c.tags, []), checklist: J(c.checklist, []).map((x: any) => ({ ...x, done: false })), depends_on: [], recurrence: c.recurrence, remind_at: c.remind_at && c.due_at ? nx - (c.due_at - c.remind_at) : null }); n.recurrence = null; } }
      } else if (patch.status && patch.status !== 'done') n.completed_at = null;
      this.db.run('UPDATE tasks SET title=?,notes=?,project_id=?,parent_id=?,status=?,priority=?,start_at=?,due_at=?,remind_at=?,recurrence=?,tags=?,checklist=?,depends_on=?,page_id=?,meeting_id=?,completed_at=?,sort=?,updated_at=? WHERE id=?',
        [n.title, n.notes, n.project_id, n.parent_id, n.status, n.priority, n.start_at, n.due_at, n.remind_at, n.recurrence, n.tags, n.checklist, n.depends_on, n.page_id, n.meeting_id, n.completed_at, n.sort, n.updated_at, id]);
      if (patch.remind_at !== undefined) { this.db.run("DELETE FROM reminders WHERE ref_kind='task' AND ref_id=? AND done=0", [id]); if (n.remind_at) this.addReminder({ title: n.title, at: n.remind_at, ref_kind: 'task', ref_id: id }); }
      this.index('task', id, n.title, n.notes + ' ' + J(n.tags, []).join(' '));
    });
    return { task: this.getTask(id), spawned };
  }
  trashTask(id: string) { this.db.run('UPDATE tasks SET deleted_at=? WHERE id=? OR parent_id=?', [now(), id, id]); this.unindex(id); }
  listTasks(view: string, opts: { project_id?: string; limit?: number } = {}) {
    const d = new Date(); d.setHours(0, 0, 0, 0); const sod = d.getTime(); const eod = sod + 864e5;
    const base = 'SELECT t.*, p.name AS project_name, p.color AS project_color, (SELECT count(*) FROM tasks s WHERE s.parent_id=t.id AND s.deleted_at IS NULL) AS subtasks, (SELECT count(*) FROM tasks s WHERE s.parent_id=t.id AND s.deleted_at IS NULL AND s.status=\'done\') AS subtasks_done FROM tasks t LEFT JOIN projects p ON p.id=t.project_id WHERE t.deleted_at IS NULL';
    const lim = ' LIMIT ' + (opts.limit ?? 2000);
    const proj = opts.project_id ? ' AND t.project_id=' + "'" + opts.project_id.replace(/'/g, '') + "'" : '';
    switch (view) {
      case 'inbox': return this.db.all(base + " AND t.project_id IS NULL AND t.parent_id IS NULL AND t.status<>'done' ORDER BY t.priority DESC, t.due_at IS NULL, t.due_at, t.sort" + lim);
      case 'today': return this.db.all(base + " AND t.status<>'done' AND t.due_at < ? ORDER BY t.due_at, t.priority DESC" + lim, [eod]);
      case 'upcoming': return this.db.all(base + " AND t.status<>'done' AND t.due_at >= ? ORDER BY t.due_at" + lim, [eod]);
      case 'overdue': return this.db.all(base + " AND t.status<>'done' AND t.due_at < ? ORDER BY t.due_at" + lim, [sod]);
      case 'completed': return this.db.all(base + " AND t.status='done' ORDER BY t.completed_at DESC" + lim);
      case 'subtasks': return this.db.all(base + ' AND t.parent_id=? ORDER BY t.sort', [opts.project_id]);
      default: return this.db.all(base + ' AND t.parent_id IS NULL' + proj + ' ORDER BY t.status=\'done\', t.sort' + lim);
    }
  }
  /** Tasks blocked by an incomplete dependency. */
  isBlocked(task: any) { const deps: string[] = J(task.depends_on, []); if (!deps.length) return false; return Number(this.db.value("SELECT count(*) FROM tasks WHERE id IN (" + deps.map(() => '?').join(',') + ") AND status<>'done' AND deleted_at IS NULL", deps)) > 0; }

  // ---------- calendar ----------
  createEvent(input: any) {
    const id = randomId(); const t = now();
    this.db.run('INSERT INTO events(id,title,starts_at,ends_at,all_day,location,notes,recurrence,remind_min,color,uid,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, input.title || 'Untitled event', input.starts_at, input.ends_at ?? input.starts_at + 36e5, input.all_day ? 1 : 0, input.location ?? '', input.notes ?? '', input.recurrence ? (typeof input.recurrence === 'string' ? input.recurrence : JSON.stringify(input.recurrence)) : null, input.remind_min ?? null, input.color ?? null, input.uid ?? id + '@orsenfolio', t, t]);
    this.index('event', id, input.title || 'Untitled event', (input.notes ?? '') + ' ' + (input.location ?? ''));
    return this.db.get('SELECT * FROM events WHERE id=?', [id]);
  }
  updateEvent(id: string, patch: any) {
    const c = this.db.get('SELECT * FROM events WHERE id=?', [id]); if (!c) throw new Error('This event no longer exists.');
    const n = { ...c, ...patch }; if (n.recurrence && typeof n.recurrence === 'object') n.recurrence = JSON.stringify(n.recurrence);
    this.db.run('UPDATE events SET title=?,starts_at=?,ends_at=?,all_day=?,location=?,notes=?,recurrence=?,remind_min=?,color=?,updated_at=? WHERE id=?', [n.title, n.starts_at, n.ends_at, n.all_day ? 1 : 0, n.location, n.notes, n.recurrence, n.remind_min, n.color, now(), id]);
    this.index('event', id, n.title, n.notes + ' ' + n.location); return n;
  }
  getEvent(id: string) { return this.db.get('SELECT * FROM events WHERE id=?', [id]) ?? null; }
  trashEvent(id: string) { this.db.run('UPDATE events SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }
  /** All calendar items in a range: events (recurrences expanded), meetings, tasks with due dates, reminders. */
  calendarRange(start: number, end: number) {
    const out: any[] = [];
    for (const e of this.db.all('SELECT * FROM events WHERE deleted_at IS NULL AND (recurrence IS NOT NULL OR (starts_at < ? AND ends_at > ?))', [end, start])) {
      const rule = parseRecurrence(e.recurrence); const dur = e.ends_at - e.starts_at;
      const starts = rule ? occurrencesBetween(rule, e.starts_at, start - dur, end) : [e.starts_at];
      for (const s of starts) out.push({ kind: 'event', id: e.id, title: e.title, start: s, end: s + dur, all_day: !!e.all_day, color: e.color, recurring: !!rule, location: e.location });
    }
    for (const m of this.db.all('SELECT id,title,starts_at,duration_min,status FROM meetings WHERE deleted_at IS NULL AND starts_at >= ? AND starts_at < ?', [start - 864e5, end])) out.push({ kind: 'meeting', id: m.id, title: m.title, start: m.starts_at, end: m.starts_at + m.duration_min * 60000, all_day: false });
    for (const t of this.db.all('SELECT id,title,due_at,status,priority FROM tasks WHERE deleted_at IS NULL AND due_at >= ? AND due_at < ?', [start, end])) out.push({ kind: 'task', id: t.id, title: t.title, start: t.due_at, end: t.due_at, all_day: true, done: t.status === 'done', priority: t.priority });
    for (const r of this.db.all('SELECT * FROM reminders WHERE done=0 AND at >= ? AND at < ? AND ref_kind IS NULL', [start, end])) out.push({ kind: 'reminder', id: r.id, title: r.title, start: r.at, end: r.at, all_day: false });
    return out.sort((a, b) => a.start - b.start);
  }
  importICS(text: string) { const evs = parseICS(text); let n = 0; this.db.transaction(() => { for (const e of evs) { if (this.db.get('SELECT id FROM events WHERE uid=? AND deleted_at IS NULL', [e.uid])) continue; this.createEvent({ ...e }); n++; } }); return { imported: n, skipped: evs.length - n }; }
  exportICS() { return toICS(this.db.all('SELECT * FROM events WHERE deleted_at IS NULL').map((e) => ({ uid: e.uid || e.id, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, all_day: !!e.all_day, location: e.location, notes: e.notes, recurrence: e.recurrence }))); }

  // ---------- reminders ----------
  addReminder(input: { title: string; at: number; ref_kind?: string; ref_id?: string }) { const id = randomId(); this.db.run('INSERT INTO reminders(id,title,at,ref_kind,ref_id,created_at) VALUES (?,?,?,?,?,?)', [id, input.title, input.at, input.ref_kind ?? null, input.ref_id ?? null, now()]); return id; }
  dueReminders(at = now()) {
    const rem = this.db.all('SELECT * FROM reminders WHERE done=0 AND coalesce(snoozed_until, at) <= ?', [at]);
    const evs = this.db.all('SELECT id,title,starts_at,remind_min FROM events WHERE deleted_at IS NULL AND remind_min IS NOT NULL AND starts_at - remind_min*60000 <= ? AND starts_at > ? ', [at, at - 36e5]);
    return { reminders: rem, events: evs };
  }
  snoozeReminder(id: string, minutes: number) { this.db.run('UPDATE reminders SET snoozed_until=? WHERE id=?', [now() + minutes * 60000, id]); }
  dismissReminder(id: string) { this.db.run('UPDATE reminders SET done=1 WHERE id=?', [id]); }
  listReminders() { return this.db.all('SELECT * FROM reminders WHERE done=0 ORDER BY at'); }

  // ---------- databases ----------
  listDatabases() { return this.db.all('SELECT d.id,d.name,d.icon,d.updated_at,(SELECT count(*) FROM db_rows r WHERE r.db_id=d.id AND r.deleted_at IS NULL) AS rows FROM dbs d WHERE deleted_at IS NULL ORDER BY d.updated_at DESC'); }
  createDatabase(input: { name: string; schema?: any[]; icon?: string }) {
    const id = randomId(); const t = now(); const s = input.icon ? null : suggestIcon(input.name);
    const schema = input.schema?.length ? input.schema : [{ id: 'name', name: 'Name', type: 'text' }, { id: 'status', name: 'Status', type: 'status', options: [{ id: 'o0', name: 'Not started', color: 'gray' }, { id: 'o1', name: 'In progress', color: 'blue' }, { id: 'o2', name: 'Done', color: 'green' }] }, { id: 'date', name: 'Date', type: 'date' }];
    const views = [{ id: 'v1', name: 'Table', type: 'table', sorts: [], filters: [] }, { id: 'v2', name: 'Board', type: 'board', groupBy: schema.find((p: any) => p.type === 'status' || p.type === 'select')?.id ?? null, sorts: [], filters: [] }];
    this.db.run('INSERT INTO dbs(id,name,icon,schema,views,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', [id, input.name, input.icon ?? s?.icon ?? 'Table2', JSON.stringify(schema), JSON.stringify(views), t, t]);
    this.index('database', id, input.name, ''); return this.getDatabase(id)!;
  }
  getDatabase(id: string): any { const d = this.db.get<any>('SELECT * FROM dbs WHERE id=?', [id]); if (!d) return null; return { ...d, schema: J(d.schema, []), views: J(d.views, []) }; }
  updateDatabase(id: string, patch: { name?: string; schema?: any[]; views?: any[]; icon?: string }) {
    const d = this.getDatabase(id)!; const n = { ...d, ...patch };
    this.db.run('UPDATE dbs SET name=?, icon=?, schema=?, views=?, updated_at=? WHERE id=?', [n.name, n.icon, JSON.stringify(n.schema), JSON.stringify(n.views), now(), id]);
    if (patch.name) this.index('database', id, n.name, ''); return this.getDatabase(id);
  }
  trashDatabase(id: string) { this.db.run('UPDATE dbs SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }
  addRow(db_id: string, data: Record<string, any> = {}) {
    const id = randomId(); const t = now();
    return this.db.transaction(() => {
      const uidN = Number(this.db.value('SELECT next_uid FROM dbs WHERE id=?', [db_id])); this.db.run('UPDATE dbs SET next_uid=next_uid+1, updated_at=? WHERE id=?', [t, db_id]);
      this.db.run('INSERT INTO db_rows(id,db_id,uid,data,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', [id, db_id, uidN, JSON.stringify(data), uidN, t, t]);
      this.indexRow(id, JSON.stringify(data), String(this.db.value('SELECT name FROM dbs WHERE id=?', [db_id])));
      return this.db.get('SELECT * FROM db_rows WHERE id=?', [id]);
    });
  }
  updateRow(id: string, patch: Record<string, any>) {
    const r = this.db.get('SELECT * FROM db_rows WHERE id=?', [id]); if (!r) throw new Error('Record not found');
    const data = { ...J(r.data, {}), ...patch }; this.db.run('UPDATE db_rows SET data=?, updated_at=? WHERE id=?', [JSON.stringify(data), now(), id]);
    this.indexRow(id, JSON.stringify(data), String(this.db.value('SELECT name FROM dbs WHERE id=?', [r.db_id]))); return { ...r, data };
  }
  deleteRow(id: string) { this.db.run('UPDATE db_rows SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }
  rowsRaw(db_id: string): any[] { return this.db.all('SELECT * FROM db_rows WHERE db_id=? AND deleted_at IS NULL ORDER BY sort', [db_id]).map((r) => ({ ...r, data: J(r.data, {}) })); }
  /** Rows with computed properties (formula, rollup, relation titles, created/edited time, unique id). */
  rows(db_id: string) {
    const d = this.getDatabase(db_id); if (!d) return [];
    const rows = this.rowsRaw(db_id); const schema: any[] = d.schema;
    const relCache = new Map<string, Map<string, any>>();
    const relRows = (target: string) => { if (!relCache.has(target)) { const td = this.getDatabase(target); relCache.set(target, new Map(this.rowsRaw(target).map((r) => [r.id, { ...r, title: td ? String(r.data[td.schema[0]?.id] ?? 'Untitled') : 'Untitled' }]))); } return relCache.get(target)!; };
    return rows.map((r) => {
      const c: Record<string, any> = { ...r.data };
      const byName: Record<string, Value> = {};
      for (const p of schema) {
        if (p.type === 'created_time') c[p.id] = r.created_at; else if (p.type === 'edited_time') c[p.id] = r.updated_at; else if (p.type === 'unique_id') c[p.id] = (p.prefix ?? '') + r.uid;
        if (p.type === 'relation' && p.target) { const m = relRows(p.target); c[p.id + '__titles'] = (c[p.id] ?? []).map((x: string) => m.get(x)?.title).filter(Boolean); }
        if (p.type === 'rollup' && p.relation && p.targetProp) {
          const rp = schema.find((x) => x.id === p.relation); const m = rp?.target ? relRows(rp.target) : new Map();
          const vals = (r.data[p.relation] ?? []).map((x: string) => m.get(x)?.data[p.targetProp]).filter((v: any) => v !== undefined && v !== null && v !== '');
          const nums = vals.map(Number).filter((n: number) => !Number.isNaN(n));
          c[p.id] = p.fn === 'sum' ? nums.reduce((a: number, b: number) => a + b, 0) : p.fn === 'avg' ? (nums.length ? nums.reduce((a: number, b: number) => a + b, 0) / nums.length : 0) : p.fn === 'min' ? (nums.length ? Math.min(...nums) : null) : p.fn === 'max' ? (nums.length ? Math.max(...nums) : null) : p.fn === 'show' ? vals.join(', ') : vals.length;
        }
        const v = c[p.id]; byName[p.name] = (p.type === 'date' && v) ? new Date(v) : (v === undefined ? null : v);
      }
      for (const p of schema) if (p.type === 'formula' && p.formula) { const res = runFormula(p.formula, byName); c[p.id] = res.error ? { error: res.error } : res.value instanceof Date ? res.value.toISOString().slice(0, 10) : res.value; byName[p.name] = res.value ?? null; }
      return { id: r.id, uid: r.uid, created_at: r.created_at, updated_at: r.updated_at, data: c };
    });
  }
  /** Apply a view (filters, sorts) to computed rows. */
  queryView(db_id: string, view: { filters?: any[]; sorts?: any[]; search?: string }) {
    let rows = this.rows(db_id);
    for (const f of view.filters ?? []) rows = rows.filter((r) => {
      const v = r.data[f.prop]; const s = Array.isArray(v) ? v.join(' ') : v === undefined || v === null ? '' : String(v);
      switch (f.op) { case 'contains': return s.toLowerCase().includes(String(f.value ?? '').toLowerCase()); case 'equals': return s === String(f.value ?? ''); case 'not_equals': return s !== String(f.value ?? ''); case 'empty': return s === ''; case 'not_empty': return s !== ''; case 'gt': return Number(v) > Number(f.value); case 'lt': return Number(v) < Number(f.value); case 'checked': return !!v; case 'unchecked': return !v; case 'before': return v && Number(new Date(v)) < Number(new Date(f.value)); case 'after': return v && Number(new Date(v)) > Number(new Date(f.value)); default: return true; }
    });
    if (view.search) { const q = view.search.toLowerCase(); rows = rows.filter((r) => JSON.stringify(r.data).toLowerCase().includes(q)); }
    for (const s of [...(view.sorts ?? [])].reverse()) rows = [...rows].sort((a, b) => { const x = a.data[s.prop], y = b.data[s.prop]; const cmp = (x === undefined || x === null || x === '') ? 1 : (y === undefined || y === null || y === '') ? -1 : (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return s.dir === 'desc' ? -cmp : cmp; });
    return rows;
  }
  importCSV(name: string, text: string) {
    const rows = parseCSV(text); if (!rows.length) throw new Error('The CSV file is empty.');
    const head = rows[0].map((h, i) => h.trim() || 'Column ' + (i + 1));
    const schema = head.map((h, i) => { const col = rows.slice(1, 200).map((r) => r[i] ?? '').filter(Boolean); const isNum = col.length > 0 && col.every((v) => /^-?\d+(\.\d+)?$/.test(v.trim())); const isDate = !isNum && col.length > 0 && col.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v.trim())); return { id: 'c' + i, name: h, type: i === 0 ? 'text' : isNum ? 'number' : isDate ? 'date' : 'text' }; });
    const d = this.createDatabase({ name, schema });
    this.db.transaction(() => { for (const r of rows.slice(1)) { const data: any = {}; schema.forEach((p, i) => { const v = r[i] ?? ''; data[p.id] = p.type === 'number' ? (v === '' ? null : Number(v)) : v; }); this.addRow(d.id, data); } });
    return { id: d.id, rows: rows.length - 1 };
  }
  exportCSV(db_id: string) {
    const d = this.getDatabase(db_id)!; const rows = this.rows(db_id);
    const fmt = (p: any, v: any) => { if (v && typeof v === 'object' && 'error' in v) return '#ERROR'; if (p.type === 'relation') return rows && (v ?? []).length; if (p.type === 'created_time' || p.type === 'edited_time') return new Date(v).toISOString(); if (p.type === 'select' || p.type === 'status') return p.options?.find((o: any) => o.id === v)?.name ?? v ?? ''; if (p.type === 'multi_select') return (v ?? []).map((x: string) => p.options?.find((o: any) => o.id === x)?.name ?? x); return v; };
    return toCSV([d.schema.map((p: any) => p.name), ...rows.map((r) => d.schema.map((p: any) => fmt(p, r.data[p.id])))]);
  }

  // ---------- files ----------
  addFile(src: string, mode: 'import' | 'link', meta: { tags?: string[]; collection?: string; page_id?: string } = {}) {
    if (!fs.existsSync(src)) throw new Error('The file could not be found: ' + src);
    const st = fs.statSync(src); const data = fs.readFileSync(src); const hash = sha256(data); const id = randomId(); const name = path.basename(src);
    let stored = src;
    if (mode === 'import') { const rel = 'files/' + id.slice(0, 2) + '/' + id + path.extname(name).toLowerCase(); fs.mkdirSync(path.join(this.dir, path.dirname(rel)), { recursive: true }); fs.copyFileSync(src, path.join(this.dir, rel)); stored = rel; }
    const t = now();
    this.db.run('INSERT INTO files(id,name,mode,path,mime,size,sha256,tags,collection,page_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [id, name, mode, stored, mimeOf(name), st.size, hash, JSON.stringify(meta.tags ?? []), meta.collection ?? null, meta.page_id ?? null, t, t]);
    this.index('file', id, name, (meta.tags ?? []).join(' ') + ' ' + (meta.collection ?? ''));
    const dup = this.db.all('SELECT id,name FROM files WHERE sha256=? AND id<>? AND deleted_at IS NULL', [hash, id]);
    return { file: this.getFile(id), duplicates: dup };
  }
  addFileData(name: string, data: Buffer, meta: { page_id?: string } = {}) {
    const id = randomId(); const rel = 'files/' + id.slice(0, 2) + '/' + id + path.extname(name).toLowerCase(); fs.mkdirSync(path.join(this.dir, path.dirname(rel)), { recursive: true }); fs.writeFileSync(path.join(this.dir, rel), data); const t = now();
    this.db.run('INSERT INTO files(id,name,mode,path,mime,size,sha256,tags,page_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [id, name, 'import', rel, mimeOf(name), data.length, sha256(data), '[]', meta.page_id ?? null, t, t]);
    this.index('file', id, name, ''); return this.getFile(id);
  }
  private fileRecord(f: any) { return f ? { ...f, mime: mimeOf(f.path) } : null; }
  getFile(id: string) { return this.fileRecord(this.db.get('SELECT * FROM files WHERE id=?', [id])); }
  workspacePath(storedPath: unknown): string | null {
    if (typeof storedPath !== 'string' || !storedPath || path.isAbsolute(storedPath)) return null;
    const root = path.resolve(this.dir); const candidate = path.resolve(root, storedPath);
    const inside = (base: string, target: string) => { const rel = path.relative(base, target); return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)); };
    if (!inside(root, candidate)) return null;
    if (!fs.existsSync(candidate)) return candidate;
    try { const realRoot = fs.realpathSync(root); const realCandidate = fs.realpathSync(candidate); return inside(realRoot, realCandidate) ? realCandidate : null; } catch { return null; }
  }
  filePath(f: any): string | null {
    if (!f || typeof f.path !== 'string') return null;
    if (f.mode === 'import') return this.workspacePath(f.path);
    return f.mode === 'link' && path.isAbsolute(f.path) ? path.normalize(f.path) : null;
  }
  listFiles(opts: { collection?: string; q?: string } = {}) {
    if (opts.q) { const ids = this.search(opts.q, { kinds: ['file'], limit: 500 }).map((r) => r.id); if (!ids.length) return []; return this.db.all('SELECT * FROM files WHERE deleted_at IS NULL AND id IN (' + ids.map(() => '?').join(',') + ')', ids).map((f) => this.fileRecord(f)); }
    return this.db.all('SELECT * FROM files WHERE deleted_at IS NULL' + (opts.collection ? ' AND collection=?' : '') + ' ORDER BY created_at DESC', opts.collection ? [opts.collection] : []).map((f) => this.fileRecord(f));
  }
  updateFile(id: string, patch: { name?: string; tags?: string[]; collection?: string | null }) { const f: any = this.getFile(id)!; const n = { ...f, ...patch }; this.db.run('UPDATE files SET name=?, tags=?, collection=?, updated_at=? WHERE id=?', [n.name, Array.isArray(n.tags) ? JSON.stringify(n.tags) : n.tags, n.collection, now(), id]); this.index('file', id, n.name, J(typeof n.tags === 'string' ? n.tags : JSON.stringify(n.tags), []).join(' ')); return this.getFile(id); }
  trashFile(id: string) { this.db.run('UPDATE files SET deleted_at=? WHERE id=?', [now(), id]); this.unindex(id); }
  duplicateFiles() { return this.db.all('SELECT sha256, group_concat(id) AS ids, group_concat(name, \' | \') AS names, count(*) AS n, max(size) AS size FROM files WHERE deleted_at IS NULL AND sha256 IS NOT NULL GROUP BY sha256 HAVING n > 1'); }
  brokenLinks() { return this.db.all("SELECT * FROM files WHERE deleted_at IS NULL").filter((f) => { const p = this.filePath(f); return !p || !fs.existsSync(p); }); }
  storageBreakdown() {
    const rows = this.db.all("SELECT mode, mime, size FROM files WHERE deleted_at IS NULL");
    const by: Record<string, number> = {}; let imported = 0, linked = 0;
    for (const r of rows) { const k = r.mime.startsWith('image/') ? 'Images' : r.mime.startsWith('audio/') ? 'Audio' : r.mime.startsWith('video/') ? 'Video' : r.mime === 'application/pdf' ? 'PDF' : 'Other'; by[k] = (by[k] ?? 0) + r.size; if (r.mode === 'import') imported += r.size; else linked += r.size; }
    const audio = Number(this.db.value('SELECT coalesce(sum(size),0) FROM recordings'));
    let dbSize = 0; try { dbSize = this.db.file ? fs.statSync(this.db.file).size : 0; } catch { /* new */ }
    return { byType: by, imported, linked, recordings: audio, database: dbSize };
  }

  // ---------- templates ----------
  seedTemplates() {
    const t = now();
    this.db.transaction(() => { for (const tp of BUILTIN_TEMPLATES) this.db.run('INSERT OR IGNORE INTO templates(id,name,category,description,icon,content,builtin,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)', [tp.id, tp.name, tp.category, tp.description, tp.icon, tp.content, t, t]); });
  }
  listTemplates() { return this.db.all('SELECT id,name,category,description,icon,builtin,updated_at FROM templates ORDER BY builtin DESC, category, name'); }
  getTemplate(id: string) { return this.db.get('SELECT * FROM templates WHERE id=?', [id]) ?? null; }
  saveTemplate(input: { id?: string; name: string; category?: string; description?: string; icon?: string; content: string }) {
    const t = now(); if (input.id) { const c = this.getTemplate(input.id); if (c?.builtin) throw new Error('Built-in templates are read-only. Duplicate it to make your own version.'); }
    const id = input.id ?? randomId();
    this.db.run('INSERT INTO templates(id,name,category,description,icon,content,builtin,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, description=excluded.description, icon=excluded.icon, content=excluded.content, updated_at=excluded.updated_at', [id, input.name, input.category ?? 'My templates', input.description ?? '', input.icon ?? null, input.content, t, t]);
    return this.getTemplate(id);
  }
  duplicateTemplate(id: string) { const t = this.getTemplate(id)!; return this.saveTemplate({ name: t.name + ' (my copy)', category: 'My templates', description: t.description, icon: t.icon, content: t.content }); }
  deleteTemplate(id: string) { const t = this.getTemplate(id); if (t?.builtin) throw new Error('Built-in templates cannot be deleted.'); this.db.run('DELETE FROM templates WHERE id=?', [id]); }

  // ---------- canvas ----------
  listCanvases() { return this.db.all('SELECT id,name,updated_at FROM canvases WHERE deleted_at IS NULL ORDER BY updated_at DESC'); }
  createCanvas(name = 'Untitled canvas') { const id = randomId(); const t = now(); this.db.run('INSERT INTO canvases(id,name,created_at,updated_at) VALUES (?,?,?,?)', [id, name, t, t]); return this.getCanvas(id); }
  getCanvas(id: string): any { const c = this.db.get<any>('SELECT * FROM canvases WHERE id=?', [id]); return c ? { ...c, data: J(c.data, { items: [], edges: [] }) } : null; }
  saveCanvas(id: string, patch: { name?: string; data?: any }) { const c = this.getCanvas(id)!; this.db.run('UPDATE canvases SET name=?, data=?, updated_at=? WHERE id=?', [patch.name ?? c.name, JSON.stringify(patch.data ?? c.data), now(), id]); }
  trashCanvas(id: string) { this.db.run('UPDATE canvases SET deleted_at=? WHERE id=?', [now(), id]); }

  // ---------- kv / home ----------
  kvGet(k: string, d: any = null) { const r = this.db.get<{ v: string }>('SELECT v FROM kv WHERE k=?', [k]); return r ? J(r.v, d) : d; }
  kvSet(k: string, v: any) { this.db.run('INSERT INTO kv(k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, JSON.stringify(v)]); }
  home() {
    const d = new Date(); d.setHours(0, 0, 0, 0); const sod = d.getTime();
    return {
      recent: this.db.all("SELECT id,title,icon,icon_color,kind,updated_at, substr(text,1,140) AS text FROM pages WHERE deleted_at IS NULL AND archived=0 ORDER BY updated_at DESC LIMIT 8"),
      pinned: this.db.all("SELECT id,title,icon,icon_color,kind FROM pages WHERE deleted_at IS NULL AND (pinned=1 OR favorite=1) ORDER BY pinned DESC, updated_at DESC LIMIT 8"),
      today: this.listTasks('today').slice(0, 8),
      upcomingMeetings: this.listMeetings({ upcoming: true, limit: 5 }),
      deadlines: this.db.all("SELECT t.id,t.title,t.due_at,p.name AS project_name FROM tasks t LEFT JOIN projects p ON p.id=t.project_id WHERE t.deleted_at IS NULL AND t.status<>'done' AND t.due_at >= ? AND t.due_at < ? ORDER BY t.due_at LIMIT 6", [sod + 864e5, sod + 14 * 864e5]),
      events: this.calendarRange(sod, sod + 864e5).filter((e) => e.kind === 'event'),
      counts: { pages: this.countPages() },
    };
  }
}

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.webm': 'audio/webm', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.zip': 'application/zip' };
export function mimeOf(name: string) { return MIME[path.extname(name).toLowerCase()] ?? 'application/octet-stream'; }
