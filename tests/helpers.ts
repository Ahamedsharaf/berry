import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { FolioDB } from '../src/core/db'; import { Workspace } from '../src/core/services';
export function tmpdir(name = 'of') { return fs.mkdtempSync(path.join(os.tmpdir(), name + '-')); }
// Tests exercise dynamic row shapes, so the workspace is typed loosely here.
export async function makeWs(): Promise<{ dir: string; db: FolioDB; ws: any }> { const dir = tmpdir('ws'); const db = await FolioDB.open(path.join(dir, 'folio.sqlite')); db.saveDelayMs = 1e9; const ws = new Workspace(db, dir); ws.seedTemplates(); return { dir, db, ws }; }
