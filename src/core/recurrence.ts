// Recurrence rules: { freq: 'daily'|'weekly'|'monthly'|'yearly', interval?: n, byWeekday?: number[] (0=Sun), until?: ms, count?: n }
export interface Recurrence { freq: 'daily' | 'weekly' | 'monthly' | 'yearly'; interval?: number; byWeekday?: number[]; until?: number; count?: number }

export function parseRecurrence(s: string | null | undefined): Recurrence | null {
  if (!s) return null;
  try { const r = JSON.parse(s); return r && ['daily', 'weekly', 'monthly', 'yearly'].includes(r.freq) ? r : null; } catch { return null; }
}

function addMonthsClamped(d: Date, n: number, anchorDay: number) {
  const r = new Date(d); r.setDate(1); r.setMonth(r.getMonth() + n);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(anchorDay, last)); return r;
}

/** Next occurrence strictly after 'from' for a series anchored at 'start'. */
export function nextOccurrence(rule: Recurrence, start: number, from: number = start): number | null {
  const interval = Math.max(1, rule.interval ?? 1);
  const s = new Date(start);
  let cur = new Date(start); let n = 0;
  for (let guard = 0; guard < 100000; guard++) {
    if (rule.freq === 'daily') cur = new Date(s.getFullYear(), s.getMonth(), s.getDate() + interval * (++n), s.getHours(), s.getMinutes());
    else if (rule.freq === 'weekly') {
      if (rule.byWeekday && rule.byWeekday.length) {
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1, s.getHours(), s.getMinutes());
        const weeksSince = Math.floor((startOfWeek(cur).getTime() - startOfWeek(s).getTime()) / 6048e5 + 0.5);
        if (weeksSince % interval !== 0 || !rule.byWeekday.includes(cur.getDay())) continue;
        n++;
      } else cur = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7 * interval * (++n), s.getHours(), s.getMinutes());
    } else if (rule.freq === 'monthly') cur = addMonthsClamped(s, interval * (++n), s.getDate());
    else cur = addMonthsClamped(s, 12 * interval * (++n), s.getDate());
    if (rule.count && n >= rule.count) return null;
    if (rule.until && cur.getTime() > rule.until) return null;
    if (cur.getTime() > from) return cur.getTime();
  }
  return null;
}

function startOfWeek(d: Date) { const r = new Date(d.getFullYear(), d.getMonth(), d.getDate()); r.setDate(r.getDate() - r.getDay()); return r; }

/** Expand occurrences within [rangeStart, rangeEnd). */
export function occurrencesBetween(rule: Recurrence, start: number, rangeStart: number, rangeEnd: number, limit = 500): number[] {
  const out: number[] = [];
  if (start >= rangeStart && start < rangeEnd) out.push(start);
  let t: number | null = start;
  while (out.length < limit) {
    t = nextOccurrence(rule, start, t!);
    if (t === null || t >= rangeEnd) break;
    if (t >= rangeStart) out.push(t);
  }
  return out;
}

export function describeRecurrence(r: Recurrence | null): string {
  if (!r) return 'Does not repeat';
  const i = r.interval && r.interval > 1 ? r.interval : 0;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq];
  let s = i ? 'Every ' + i + ' ' + unit + 's' : 'Every ' + unit;
  if (r.byWeekday?.length) s += ' on ' + r.byWeekday.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ');
  return s;
}
