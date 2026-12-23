import { describe, it, expect, vi } from 'vitest'; import * as path from 'node:path'; import * as fs from 'node:fs';
import { suggestIcon, resolveIcon } from '../src/core/icons'; import { SettingsStore, DEFAULT_SETTINGS } from '../src/core/settings'; import { complete, AiDisabledError, buildRequest } from '../src/core/ai';
import { htmlToMarkdown, markdownToHtml } from '../src/core/markdown'; import { makeWs, tmpdir } from './helpers'; import { passwordStrength } from '../src/core/crypto';
describe('auto icons', () => {
  const cases: [string, string][] = [['Finance 2026', 'Wallet'], ['University notes', 'GraduationCap'], ['Software Development', 'Code'], ['Travel to Japan', 'Plane'], ['Documents', 'FileText'], ['Meeting notes', 'Mic'], ['Personal', 'User'], ['Business plan', 'Briefcase'], ['Ideas', 'Lightbulb'], ['Passwords', 'KeyRound'], ['Photography', 'Camera'], ['Shopping list', 'ShoppingBag'], ['Health', 'Heart'], ['Research', 'Microscope'], ['Marketing', 'Megaphone'], ['Design system', 'PenTool'], ['Family', 'Users'], ['Calendar', 'CalendarDays'], ['Projects', 'Layers']];
  it.each(cases)('%s -> %s', (t, i) => expect(suggestIcon(t)?.icon).toBe(i));
  it('no suggestion for neutral titles; manual never overwritten', () => { expect(suggestIcon('Untitled')).toBeNull(); expect(resolveIcon({ icon: 'Star', icon_manual: 1 }, 'Finance')).toBe('Star'); expect(resolveIcon({ icon: null, icon_manual: 0 }, 'Finance', '', false)).toBeNull(); });
});
describe('settings', () => {
  it('persists across restarts and ignores invalid types/unknown keys', () => {
    const f = path.join(tmpdir(), 'settings.json'); const s = new SettingsStore(f); s.set({ appearance: { theme: 'dark', density: 'compact' } as any, editor: { fontSize: 'huge', bogus: 1 } as any });
    const s2 = new SettingsStore(f); expect(s2.get().appearance.theme).toBe('dark'); expect(s2.get().appearance.density).toBe('compact'); expect(s2.get().editor.fontSize).toBe(16); expect((s2.get().editor as any).bogus).toBeUndefined();
  });
  it('AI is disabled by default', () => expect(DEFAULT_SETTINGS.ai.enabled).toBe(false));
});
describe('AI providers', () => {
  it('disabled => throws and performs zero network calls', async () => { const f = vi.fn(); await expect(complete(false, { provider: 'openai', prompt: 'x', apiKey: 'k' }, f as any)).rejects.toBeInstanceOf(AiDisabledError); expect(f).not.toHaveBeenCalled(); });
  it('builds provider-specific requests and parses responses', async () => {
    expect(buildRequest({ provider: 'anthropic', prompt: 'hi', apiKey: 'k' }).init.headers['x-api-key']).toBe('k'); expect(buildRequest({ provider: 'gemini', prompt: 'hi', apiKey: 'k' }).url).toContain(':generateContent');
    expect(() => buildRequest({ provider: 'openai', prompt: 'hi' })).toThrow(/API key/);
    const f = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'Summary' } }] }), { status: 200 })); expect(await complete(true, { provider: 'xai', prompt: 'x', apiKey: 'k' }, f as any)).toBe('Summary');
    const e = vi.fn(async () => new Response('{"error":{"message":"bad key"}}', { status: 401 })); await expect(complete(true, { provider: 'openai', prompt: 'x', apiKey: 'k' }, e as any)).rejects.toThrow(/401.*bad key/);
    const off = vi.fn(async () => { throw new TypeError('fetch failed'); }); await expect(complete(true, { provider: 'ollama', prompt: 'x' }, off as any)).rejects.toThrow(/Could not reach/);
  });
});
describe('markdown import/export', () => {
  it('round-trips headings, lists, task lists, code, tables', () => {
    const md = htmlToMarkdown('<h2>Plan</h2><p><strong>Bold</strong> and <em>it</em></p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Done</p></li></ul><pre><code class="language-js">let a=1</code></pre><table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table>', 'Doc');
    expect(md).toContain('# Doc'); expect(md).toContain('## Plan'); expect(md).toContain('- [x] Done'); expect(md).toContain('```js'); expect(md).toContain('| A | B |');
    const r = markdownToHtml('# Title\n\n- [ ] todo\n- [x] done\n\nSee [[Other page]]'); expect(r.title).toBe('Title'); expect(r.html).toContain('data-type="taskList"'); expect(r.html).toContain('data-page-title="Other page"');
  });
});
describe('files', () => {
  it('import vs link, SHA-256 duplicate detection, broken link finder, storage breakdown', async () => {
    const { ws } = await makeWs(); const d = tmpdir(); const a = path.join(d, 'a.pdf'); const b = path.join(d, 'b.pdf'); fs.writeFileSync(a, 'same'); fs.writeFileSync(b, 'same');
    ws.addFile(a, 'import'); const r = ws.addFile(b, 'link'); expect(r.duplicates.length).toBe(1); expect(ws.duplicateFiles().length).toBe(1);
    fs.rmSync(b); expect(ws.brokenLinks().map((f: any) => f.name)).toEqual(['b.pdf']); expect(ws.storageBreakdown().byType.PDF).toBe(8);
  });
  it('derives preview MIME and contains workspace paths', async () => {
    const { ws, db, dir } = await makeWs(); const external = path.join(tmpdir(), 'frame.html'); fs.writeFileSync(external, '<script>attack()</script>');
    const linked = ws.addFile(external, 'link').file; db.run("UPDATE files SET mime='application/pdf' WHERE id=?", [linked.id]);
    expect(ws.getFile(linked.id).mime).toBe('application/octet-stream'); expect(ws.filePath(ws.getFile(linked.id))).toBe(path.normalize(external));
    expect(ws.filePath({ mode: 'import', path: '../secret.txt' })).toBeNull(); expect(ws.filePath({ mode: 'link', path: 'relative.txt' })).toBeNull();
    expect(ws.workspacePath('audio/recording.webm')).toBe(path.join(dir, 'audio', 'recording.webm'));
    const pdf = path.join(tmpdir(), 'document.pdf'); fs.writeFileSync(pdf, 'pdf'); expect(ws.addFile(pdf, 'import').file.mime).toBe('application/pdf');
  });
});
describe('password strength', () => { it('scores', () => { expect(passwordStrength('abc').score).toBe(0); expect(passwordStrength('Correct-Horse-Battery-9').score).toBeGreaterThanOrEqual(3); }); });
