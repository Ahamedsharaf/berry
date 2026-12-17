// Natural-language date shortcuts: today, tomorrow, yesterday, next week, in 3 days, mon/monday, next friday, 2026-03-04, 4 mar, "at 5pm".
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseNaturalDate(input: string, now = new Date()): { date: Date; rest: string; hasTime: boolean } | null {
  let orig = ' ' + input + ' ';
  let s = orig.toLowerCase(); if (s.length !== orig.length) orig = s;
  let date: Date | null = null; let hasTime = false;
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0);
  const cut = (m: RegExpMatchArray) => { const i = s.indexOf(m[0]); s = s.slice(0, i) + ' ' + s.slice(i + m[0].length); orig = orig.slice(0, i) + ' ' + orig.slice(i + m[0].length); };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => Date | null) => { if (date) return; const m = s.match(re); if (m) { const d = fn(m); if (d) { date = d; cut(m); } } };
  take(/\s(today|tonight)\s/, (m) => { const d = new Date(base); if (m[1] === 'tonight') d.setHours(20); return d; });
  take(/\stomorrow\s/, () => { const d = new Date(base); d.setDate(d.getDate() + 1); return d; });
  take(/\syesterday\s/, () => { const d = new Date(base); d.setDate(d.getDate() - 1); return d; });
  take(/\sin (\d{1,3}) (day|days|week|weeks|month|months)\s/, (m) => { const d = new Date(base); const n = +m[1]; if (m[2].startsWith('day')) d.setDate(d.getDate() + n); else if (m[2].startsWith('week')) d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n); return d; });
  take(/\snext week\s/, () => { const d = new Date(base); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d; });
  take(/\snext month\s/, () => { const d = new Date(base); d.setMonth(d.getMonth() + 1, 1); return d; });
  take(/\s(\d{4})-(\d{2})-(\d{2})\s/, (m) => new Date(+m[1], +m[2] - 1, +m[3], 9));
  take(/\s(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s/, (m) => { const d = new Date(now.getFullYear(), MONTHS.indexOf(m[2]), +m[1], 9); if (d < base) d.setFullYear(d.getFullYear() + 1); return d; });
  take(/\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})\s/, (m) => { const d = new Date(now.getFullYear(), MONTHS.indexOf(m[1]), +m[2], 9); if (d < base) d.setFullYear(d.getFullYear() + 1); return d; });
  take(/\s(next |this |on )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(day|nesday|sday|urday)?\s/, (m) => {
    const idx = DAYS.findIndex((d) => d.startsWith(m[2].slice(0, 3))); const d = new Date(base);
    let diff = (idx - d.getDay() + 7) % 7; if (diff === 0 || m[1]?.trim() === 'next') diff = diff === 0 ? 7 : diff + (m[1]?.trim() === 'next' && diff < 7 ? 0 : 0);
    d.setDate(d.getDate() + diff); return d;
  });
  const tm = s.match(/\s(?:at )?(\d{1,2})(?::(\d{2}))?\s?(am|pm)\s/) || s.match(/\sat (\d{1,2}):(\d{2})\s/);
  if (tm) {
    let h = +tm[1]; const mi = tm[2] ? +tm[2] : 0;
    if (tm[3] === 'pm' && h < 12) h += 12; if (tm[3] === 'am' && h === 12) h = 0;
    if (h < 24 && mi < 60) { if (!date) { date = new Date(base); if (h * 60 + mi <= now.getHours() * 60 + now.getMinutes()) (date as Date).setDate((date as Date).getDate() + 1); } (date as Date).setHours(h, mi, 0, 0); hasTime = true; cut(tm); }
  }
  if (!date) return null;
  return { date, rest: orig.replace(/\s+/g, ' ').trim().replace(/\s(on|by|due)$/, ''), hasTime };
}
