// Ordered, append-only schema migrations. Never edit a shipped migration; add a new one.
export const MIGRATIONS: string[] = [
`
CREATE TABLE pages (
  id TEXT PRIMARY KEY, parent_id TEXT, kind TEXT NOT NULL DEFAULT 'note',
  title TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
  icon TEXT, icon_color TEXT, icon_manual INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0, deleted_at INTEGER, sort REAL NOT NULL DEFAULT 0,
  props TEXT NOT NULL DEFAULT '{}', tags TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX idx_pages_parent ON pages(parent_id, sort);
CREATE INDEX idx_pages_kind ON pages(kind, deleted_at, updated_at);
CREATE TABLE page_versions (id TEXT PRIMARY KEY, page_id TEXT NOT NULL, title TEXT, content TEXT, created_at INTEGER NOT NULL);
CREATE INDEX idx_versions_page ON page_versions(page_id, created_at);
CREATE TABLE links (src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY(src,dst));
CREATE INDEX idx_links_dst ON links(dst);
CREATE TABLE comments (id TEXT PRIMARY KEY, page_id TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE activity (id INTEGER PRIMARY KEY AUTOINCREMENT, page_id TEXT, action TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX idx_activity_page ON activity(page_id, at);

CREATE TABLE meetings (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, starts_at INTEGER, duration_min INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'scheduled', participants TEXT NOT NULL DEFAULT '[]', agenda TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', notes_text TEXT NOT NULL DEFAULT '', decisions TEXT NOT NULL DEFAULT '[]',
  follow_up TEXT NOT NULL DEFAULT '', template TEXT, pinned INTEGER NOT NULL DEFAULT 0, deleted_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX idx_meetings_start ON meetings(starts_at);
CREATE TABLE recordings (id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, file TEXT NOT NULL, mime TEXT NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, marks TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL);

CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, color TEXT, status TEXT NOT NULL DEFAULT 'active', description TEXT NOT NULL DEFAULT '', due_at INTEGER, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', project_id TEXT, parent_id TEXT,
  status TEXT NOT NULL DEFAULT 'todo', priority INTEGER NOT NULL DEFAULT 0, start_at INTEGER, due_at INTEGER,
  remind_at INTEGER, recurrence TEXT, tags TEXT NOT NULL DEFAULT '[]', checklist TEXT NOT NULL DEFAULT '[]',
  depends_on TEXT NOT NULL DEFAULT '[]', page_id TEXT, meeting_id TEXT, completed_at INTEGER, sort REAL NOT NULL DEFAULT 0,
  deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX idx_tasks_due ON tasks(deleted_at, status, due_at);
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_tasks_meeting ON tasks(meeting_id);

CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, all_day INTEGER NOT NULL DEFAULT 0, location TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', recurrence TEXT, remind_min INTEGER, color TEXT, uid TEXT, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX idx_events_start ON events(starts_at);
CREATE TABLE reminders (id TEXT PRIMARY KEY, title TEXT NOT NULL, at INTEGER NOT NULL, ref_kind TEXT, ref_id TEXT, done INTEGER NOT NULL DEFAULT 0, snoozed_until INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX idx_reminders_at ON reminders(done, at);

CREATE TABLE dbs (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, icon_manual INTEGER NOT NULL DEFAULT 0, schema TEXT NOT NULL DEFAULT '[]', views TEXT NOT NULL DEFAULT '[]', next_uid INTEGER NOT NULL DEFAULT 1, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE db_rows (id TEXT PRIMARY KEY, db_id TEXT NOT NULL, uid INTEGER NOT NULL, data TEXT NOT NULL DEFAULT '{}', sort REAL NOT NULL DEFAULT 0, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX idx_rows_db ON db_rows(db_id, deleted_at, sort);

CREATE TABLE files (id TEXT PRIMARY KEY, name TEXT NOT NULL, mode TEXT NOT NULL, path TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0, sha256 TEXT, tags TEXT NOT NULL DEFAULT '[]', collection TEXT, page_id TEXT, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX idx_files_sha ON files(sha256);

CREATE TABLE templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', icon TEXT, content TEXT NOT NULL, builtin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE canvases (id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{"items":[],"edges":[]}', deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);

CREATE VIRTUAL TABLE search_idx USING fts5(kind UNINDEXED, ref_id UNINDEXED, title, body, tokenize='unicode61 remove_diacritics 2');
`,
`
CREATE TABLE icon_usage (icon TEXT PRIMARY KEY, used_at INTEGER NOT NULL, favorite INTEGER NOT NULL DEFAULT 0);
CREATE TABLE custom_icons (id TEXT PRIMARY KEY, name TEXT NOT NULL, data_url TEXT NOT NULL, created_at INTEGER NOT NULL);
`,
`
-- 1.0.0 performance: rowid map for O(log n) FTS updates and an index for subtask counts.
CREATE TABLE search_ref (ref_id TEXT PRIMARY KEY, rid INTEGER NOT NULL);
INSERT OR REPLACE INTO search_ref(ref_id, rid) SELECT ref_id, max(rowid) FROM search_idx GROUP BY ref_id;
CREATE INDEX idx_tasks_parent ON tasks(parent_id, deleted_at);
`,
];
