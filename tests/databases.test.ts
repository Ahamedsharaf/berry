import { describe, it, expect } from 'vitest'; import { makeWs } from './helpers'; import { runFormula, parse } from '../src/core/formula'; import { parseCSV, toCSV } from '../src/core/csv';
describe('formula engine', () => {
  it('arithmetic, precedence, functions, props', () => {
    expect(runFormula('1 + 2 * 3 ^ 2', {}).value).toBe(19); expect(runFormula('round(prop("Price") * 1.15, 2)', { Price: 10 }).value).toBe(11.5);
    expect(runFormula('if(prop("Done"), "Yes", "No")', { Done: true }).value).toBe('Yes'); expect(runFormula('concat(upper("a"), "-", length("abc"))', {}).value).toBe('A-3');
    expect(runFormula('datebetween(date("2026-03-10"), date("2026-03-01"), "days")', {}).value).toBe(9);
  });
  it('rejects code injection and unknown identifiers', () => {
    for (const bad of ['constructor', 'process.exit()', 'this', 'globalThis', 'require("fs")', '__proto__', 'prop("x").constructor', 'Function("return 1")()', '1;2']) expect(runFormula(bad, {}).error).toBeTruthy();
    expect(runFormula('1/0', {}).error).toBe('Division by zero'); expect(runFormula('prop("constructor")', {}).value).toBeNull();
    expect(() => parse('('.repeat(100) + '1' + ')'.repeat(100))).toThrow();
  });
});
describe('databases', () => {
  it('rows with formulas, relations, rollups, unique id; views filter & sort', async () => {
    const { ws } = await makeWs();
    const proj = ws.createDatabase({ name: 'Projects', schema: [{ id: 'name', name: 'Name', type: 'text' }] });
    const tasks = ws.createDatabase({ name: 'Items', schema: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'hours', name: 'Hours', type: 'number' }, { id: 'rate', name: 'Rate', type: 'number' }, { id: 'cost', name: 'Cost', type: 'formula', formula: 'prop("Hours") * prop("Rate")' }, { id: 'uid', name: 'ID', type: 'unique_id', prefix: 'IT-' }] });
    const i1 = ws.addRow(tasks.id, { name: 'Design', hours: 3, rate: 50 }); const i2 = ws.addRow(tasks.id, { name: 'Build', hours: 10, rate: 40 });
    ws.updateDatabase(proj.id, { schema: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'items', name: 'Items', type: 'relation', target: tasks.id }, { id: 'total', name: 'Total hours', type: 'rollup', relation: 'items', targetProp: 'hours', fn: 'sum' }] });
    ws.addRow(proj.id, { name: 'Website', items: [i1.id, i2.id] });
    const pr = ws.rows(proj.id)[0]; expect(pr.data.total).toBe(13); expect(pr.data.items__titles).toEqual(['Design', 'Build']);
    const rows = ws.rows(tasks.id); expect(rows[0].data.cost).toBe(150); expect(rows[1].data.uid).toBe('IT-2');
    const v = ws.queryView(tasks.id, { filters: [{ prop: 'hours', op: 'gt', value: 5 }] }); expect(v.length).toBe(1);
    expect(ws.queryView(tasks.id, { sorts: [{ prop: 'cost', dir: 'desc' }] })[0].data.name).toBe('Build');
  });
  it('CSV import/export round trip with quoting and formula-injection guard', async () => {
    const { ws } = await makeWs(); const csv = 'Name,Amount,Date\n"Smith, J",12.5,2026-01-02\n"=HYPERLINK(""x"")",3,2026-02-03\n';
    const r = ws.importCSV('Ledger', csv); expect(r.rows).toBe(2); const d = ws.getDatabase(r.id)!; expect(d.schema.map((p: any) => p.type)).toEqual(['text', 'number', 'date']);
    const out = ws.exportCSV(r.id); expect(out).toContain('"Smith, J"'); expect(out).toContain("'=HYPERLINK"); expect(parseCSV(toCSV([['a\nb', 'c"d']]))).toEqual([['a\nb', 'c"d']]);
  });
});
