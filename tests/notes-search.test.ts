import { describe, it, expect } from 'vitest'; import { makeWs } from './helpers'; import { ftsQuery, htmlToText } from '../src/core/services';
describe('pages and search', () => {
  it('CRUD, auto icon, manual icon preserved', async () => {
    const { ws } = await makeWs(); const p = ws.createPage({ title: 'University lecture notes', content: '<p>Linear algebra</p>' });
    expect(p.icon).toBe('GraduationCap');
    ws.updatePage(p.id, { icon: 'Star' }); const u = ws.updatePage(p.id, { title: 'Finance budget' }); expect(u.icon).toBe('Star'); expect(u.icon_manual).toBe(1);
    const r = ws.resetIcon(p.id)!; expect(r.icon).toBe('Wallet');
  });
  it('FTS5 search finds pages, ranks title matches, highlights snippets, supports prefix and Unicode (Tamil/Sinhala)', async () => {
    const { ws } = await makeWs();
    ws.createPage({ title: 'Quarterly roadmap', content: '<p>Ship the vault feature</p>' }); ws.createPage({ title: 'Groceries', content: '<p>roadmap mention in body</p>' });
    ws.createPage({ title: 'தமிழ் குறிப்புகள்', content: '<p>வணக்கம் உலகம்</p>' }); ws.createPage({ title: 'සිංහල සටහන්', content: '<p>ආයුබෝවන්</p>' });
    const r = ws.search('roadm'); expect(r.length).toBe(2); expect(r[0].title).toBe('Quarterly roadmap');
    expect(ws.search('vault')[0].snippet).toContain('\u0002vault\u0003');
    expect(ws.search('வணக்கம்').length).toBe(1); expect(ws.search('ආයුබෝවන්').length).toBe(1);
  });
  it('trash removes from search; restore re-indexes; purge deletes children', async () => {
    const { ws } = await makeWs(); const a = ws.createPage({ title: 'Parent alpha' }); const b = ws.createPage({ title: 'Child alpha', parent_id: a.id });
    ws.trashPage(a.id); expect(ws.search('alpha').length).toBe(0); expect(ws.trash().length).toBe(1);
    ws.restore('page', a.id); expect(ws.search('alpha').length).toBe(2);
    ws.trashPage(a.id); ws.purge('page', a.id); expect(ws.getPage(b.id)).toBeNull();
  });
  it('versions, backlinks and cycle protection', async () => {
    const { ws, db } = await makeWs(); const a = ws.createPage({ title: 'A', content: '<p>v1</p>' }); const b = ws.createPage({ title: 'B' });
    db.run('UPDATE page_versions SET created_at=0'); ws.updatePage(a.id, { content: '<p>v2 <span data-page-ref="' + b.id + '">@B</span></p>' });
    expect(ws.versions(a.id).length).toBe(1); expect(ws.backlinks(b.id).map((x: any) => x.id)).toEqual([a.id]);
    const v = ws.versions(a.id)[0]; ws.restoreVersion(a.id, v.id); expect(ws.getPage(a.id)!.content).toBe('<p>v1</p>');
    const c = ws.createPage({ title: 'C', parent_id: a.id }); expect(() => ws.movePage(a.id, c.id)).toThrow();
  });
  it('fts query escapes operators safely', () => { expect(ftsQuery('a "b" OR c*')).toBe('"a"* AND "b"* AND "OR"* AND "c"*'); expect(ftsQuery('  ')).toBeNull(); expect(htmlToText('<h1>T</h1><p>a &amp; b</p>')).toBe('T\na & b'); });
  it('templates: 28 built-ins, apply creates page and linked database', async () => {
    const { ws } = await makeWs(); expect(ws.listTemplates().length).toBe(28);
    const p = ws.createPage({ templateId: 'tpl-sales-pipeline' }); expect(p.title).toBe('Sales pipeline'); expect(JSON.parse(p.props).linkedDb).toBeTruthy();
    const dup = ws.duplicateTemplate('tpl-bug-tracker')!; expect(dup.builtin).toBe(0); expect(() => ws.deleteTemplate('tpl-bug-tracker')).toThrow();
  });
});
