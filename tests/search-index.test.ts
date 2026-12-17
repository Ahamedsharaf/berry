import { describe, it, expect } from 'vitest'; import { makeWs } from './helpers';
describe('search index rowid map', () => {
  it('updates replace (not duplicate) index rows and unindex removes them', async () => {
    const { ws, db } = await makeWs(); const p = ws.createPage({ title: 'Mango harvest' });
    for (let i = 0; i < 5; i++) ws.updatePage(p.id, { title: 'Mango harvest ' + i });
    expect(ws.search('mango').length).toBe(1);
    expect(Number(db.value('SELECT count(*) FROM search_idx'))).toBe(Number(db.value('SELECT count(*) FROM search_ref')));
    ws.trashPage(p.id); expect(ws.search('mango').length).toBe(0);
    ws.rebuildIndex(); expect(Number(db.value('SELECT count(*) FROM search_idx'))).toBe(Number(db.value('SELECT count(*) FROM search_ref')));
  });
  it('subtask counts stay correct with the parent index', async () => {
    const { ws } = await makeWs(); const t = ws.createTask({ title: 'Parent' }); ws.createTask({ title: 'Child 1', parent_id: t.id }); const c2 = ws.createTask({ title: 'Child 2', parent_id: t.id }); ws.updateTask(c2.id, { status: 'done' });
    const row = ws.listTasks('all').find((x: any) => x.id === t.id); expect(row.subtasks).toBe(2); expect(row.subtasks_done).toBe(1);
  });
});
