import { describe, it, expect } from 'vitest'; import { makeWs } from './helpers';
import { nextOccurrence, occurrencesBetween } from '../src/core/recurrence'; import { parseNaturalDate } from '../src/core/nldate'; import { parseICS, toICS } from '../src/core/ics';
describe('tasks', () => {
  it('quick add parses date, priority and tags', async () => {
    const { ws } = await makeWs(); const t = ws.quickAddTask('Pay rent tomorrow 5pm #home !3');
    expect(t.title).toBe('Pay rent'); expect(t.priority).toBe(3); expect(JSON.parse(t.tags)).toEqual(['home']);
    const d = new Date(t.due_at); const tm = new Date(); tm.setDate(tm.getDate() + 1); expect(d.getDate()).toBe(tm.getDate()); expect(d.getHours()).toBe(17);
  });
  it('completing a recurring task spawns the next occurrence', async () => {
    const { ws } = await makeWs(); const due = new Date(); due.setHours(9, 0, 0, 0);
    const t = ws.createTask({ title: 'Water plants', due_at: due.getTime(), recurrence: { freq: 'weekly' } });
    const { spawned } = ws.updateTask(t.id, { status: 'done' }); expect(spawned).toBeTruthy(); expect(spawned.due_at - due.getTime()).toBe(7 * 864e5);
  });
  it('views: today, overdue, upcoming, completed, inbox; dependencies block', async () => {
    const { ws } = await makeWs(); const n = Date.now();
    const a = ws.createTask({ title: 'old', due_at: n - 3 * 864e5 }); ws.createTask({ title: 'later', due_at: n + 5 * 864e5 }); const c = ws.createTask({ title: 'dep', depends_on: [a.id] });
    expect(ws.listTasks('overdue').length).toBe(1); expect(ws.listTasks('upcoming').length).toBe(1); expect(ws.listTasks('today').length).toBe(1);
    expect(ws.isBlocked(c)).toBe(true); ws.updateTask(a.id, { status: 'done' }); expect(ws.isBlocked(ws.getTask(c.id))).toBe(false); expect(ws.listTasks('completed').length).toBe(1);
  });
  it('meeting action items link to tasks', async () => { const { ws } = await makeWs(); const m = ws.createMeeting({ title: 'Weekly sync' }); ws.createTask({ title: 'Send notes', meeting_id: m.id }); expect(ws.meetingTasks(m.id).length).toBe(1); });
});
describe('recurrence & dates', () => {
  it('monthly clamps to end of month', () => { const s = new Date(2026, 0, 31, 9).getTime(); const n = new Date(nextOccurrence({ freq: 'monthly' }, s)!); expect(n.getMonth()).toBe(1); expect(n.getDate()).toBe(28); });
  it('weekly by weekday and count', () => { const s = new Date(2026, 5, 1, 9).getTime(); const occ = occurrencesBetween({ freq: 'weekly', byWeekday: [1, 3] }, s, s, s + 14 * 864e5); expect(occ.length).toBe(4); expect(nextOccurrence({ freq: 'daily', count: 2 }, s, s + 864e5)).toBeNull(); });
  it('natural language dates', () => { const now = new Date(2026, 11, 17, 10); expect(parseNaturalDate('call mom in 3 days', now)!.date.getDate()).toBe(20); expect(parseNaturalDate('review next friday', now)!.date.getDay()).toBe(5); expect(parseNaturalDate('2027-01-05 exam', now)!.rest).toBe('exam'); expect(parseNaturalDate('nothing here', now)).toBeNull(); });
});
describe('calendar & ICS', () => {
  it('ICS round trip with escaping, all-day and RRULE', () => {
    const ev = [{ uid: 'u1', title: 'Review, plan; ship', starts_at: Date.UTC(2026, 11, 20, 14), ends_at: Date.UTC(2026, 11, 20, 15), all_day: false, location: 'Room 1', notes: 'line1\nline2', recurrence: JSON.stringify({ freq: 'weekly', interval: 2, byWeekday: [1] }) }];
    const back = parseICS(toICS(ev)); expect(back[0].title).toBe('Review, plan; ship'); expect(back[0].notes).toBe('line1\nline2'); expect(back[0].starts_at).toBe(ev[0].starts_at); expect(JSON.parse(back[0].recurrence!)).toEqual({ freq: 'weekly', interval: 2, byWeekday: [1] });
    expect(parseICS('BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261225\nSUMMARY:Holiday\nEND:VEVENT\nEND:VCALENDAR')[0].all_day).toBe(true);
  });
  it('import dedupes by UID and range expands recurring events', async () => {
    const { ws } = await makeWs(); const s = new Date(); s.setHours(10, 0, 0, 0);
    ws.createEvent({ title: 'Standup', starts_at: s.getTime(), ends_at: s.getTime() + 9e5, recurrence: { freq: 'daily' } });
    expect(ws.calendarRange(s.getTime() - 1, s.getTime() + 7 * 864e5).filter((e) => e.title === 'Standup').length).toBe(7);
    const ics = ws.exportICS(); const { ws: ws2 } = await makeWs(); expect(ws2.importICS(ics).imported).toBe(1); expect(ws2.importICS(ics).imported).toBe(0);
  });
  it('reminders: due, snooze, dismiss', async () => { const { ws } = await makeWs(); const id = ws.addReminder({ title: 'x', at: Date.now() - 1000 }); expect(ws.dueReminders().reminders.length).toBe(1); ws.snoozeReminder(id, 10); expect(ws.dueReminders().reminders.length).toBe(0); ws.dismissReminder(id); expect(ws.listReminders().length).toBe(0); });
});
