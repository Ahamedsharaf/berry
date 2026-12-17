// Renderer copy of natural-language date parsing (same algorithm as core/nldate.ts).
import { parseNaturalDate } from '../core/nldate';
export function parseNatural(s: string) { const r = parseNaturalDate(s); return r ? { at: r.date.getTime(), rest: r.rest, hasTime: r.hasTime } : null; }
