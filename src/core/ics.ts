// Minimal RFC 5545 import/export for VEVENT (SUMMARY, DTSTART, DTEND, LOCATION, DESCRIPTION, UID, RRULE basic).
export interface IcsEvent { uid: string; title: string; starts_at: number; ends_at: number; all_day: boolean; location: string; notes: string; recurrence: string | null }

const escText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const unesc = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const pad = (n: number) => String(n).padStart(2, '0');
const fmtUTC = (t: number) => { const d = new Date(t); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'; };
const fmtDate = (t: number) => { const d = new Date(t); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); };
function fold(line: string) { const out: string[] = []; let l = line; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); }

function parseIcsDate(v: string, params: string): { t: number; allDay: boolean } {
  if (/VALUE=DATE/.test(params) || /^\d{8}$/.test(v)) return { t: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)).getTime(), allDay: true };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) throw new Error('Unrecognized date ' + v);
  const parts = [+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]] as const;
  return { t: m[7] ? Date.UTC(...parts) : new Date(...parts).getTime(), allDay: false };
}

function rruleToJson(r: string): string | null {
  const kv = Object.fromEntries(r.split(';').map((p) => p.split('=')));
  const freq = ({ DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' } as Record<string, string>)[kv.FREQ];
  if (!freq) return null;
  const o: any = { freq }; if (kv.INTERVAL) o.interval = +kv.INTERVAL; if (kv.COUNT) o.count = +kv.COUNT;
  if (kv.BYDAY) o.byWeekday = kv.BYDAY.split(',').map((d: string) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d.slice(-2))).filter((x: number) => x >= 0);
  if (kv.UNTIL) { try { o.until = parseIcsDate(kv.UNTIL, '').t; } catch { /* ignore */ } }
  return JSON.stringify(o);
}
function jsonToRrule(j: string | null): string | null {
  if (!j) return null; let o: any; try { o = JSON.parse(j); } catch { return null; }
  const parts = ['FREQ=' + String(o.freq).toUpperCase()];
  if (o.interval > 1) parts.push('INTERVAL=' + o.interval); if (o.count) parts.push('COUNT=' + o.count);
  if (o.byWeekday?.length) parts.push('BYDAY=' + o.byWeekday.map((d: number) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(','));
  if (o.until) parts.push('UNTIL=' + fmtUTC(o.until));
  return parts.join(';');
}

export function parseICS(text: string): IcsEvent[] {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out: IcsEvent[] = []; let cur: Record<string, { v: string; p: string }> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT' && cur) {
      try {
        const s = parseIcsDate(cur.DTSTART.v, cur.DTSTART.p);
        const e = cur.DTEND ? parseIcsDate(cur.DTEND.v, cur.DTEND.p) : { t: s.t + (s.allDay ? 864e5 : 36e5) };
        out.push({ uid: cur.UID?.v || 'imp-' + s.t + '-' + out.length, title: unesc(cur.SUMMARY?.v || 'Untitled event'), starts_at: s.t, ends_at: e.t, all_day: s.allDay, location: unesc(cur.LOCATION?.v || ''), notes: unesc(cur.DESCRIPTION?.v || ''), recurrence: cur.RRULE ? rruleToJson(cur.RRULE.v) : null });
      } catch { /* skip malformed event */ }
      cur = null; continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const [name, ...params] = line.slice(0, i).split(';');
    cur[name.toUpperCase()] = { v: line.slice(i + 1), p: params.join(';') };
  }
  return out;
}

export function toICS(events: IcsEvent[], prodId = '-//Orsen Labs//Orsen Folio 1.0.0//EN'): string {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:' + prodId, 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    L.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + fmtUTC(Date.now()));
    if (e.all_day) { L.push('DTSTART;VALUE=DATE:' + fmtDate(e.starts_at), 'DTEND;VALUE=DATE:' + fmtDate(e.ends_at)); }
    else { L.push('DTSTART:' + fmtUTC(e.starts_at), 'DTEND:' + fmtUTC(e.ends_at)); }
    L.push('SUMMARY:' + escText(e.title));
    if (e.location) L.push('LOCATION:' + escText(e.location));
    if (e.notes) L.push('DESCRIPTION:' + escText(e.notes));
    const rr = jsonToRrule(e.recurrence); if (rr) L.push('RRULE:' + rr);
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
