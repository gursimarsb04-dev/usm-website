import { assertEquals } from 'jsr:@std/assert@1';
import { addDays, bucketTasks, endOfWeek, isMonth, isYmd, monthGrid, shiftMonth, todayET } from '../../src/lib/work.ts';

Deno.test('week math (Monday to Sunday)', () => {
  assertEquals(endOfWeek('2026-12-21'), '2026-12-27'); // Monday
  assertEquals(endOfWeek('2026-12-27'), '2026-12-27'); // Sunday
  assertEquals(addDays('2026-12-31', 1), '2027-01-01');
  assertEquals(todayET(new Date('2026-12-22T03:00:00Z')), '2026-12-21'); // still the 21st in New York
});

Deno.test('tasks bucket into overdue, this week, next two weeks, later, undated', () => {
  const t = (id: string, due: string | null, status = 'todo', priority = 'normal') => ({ id, due_date: due, status, priority });
  const b = bucketTasks([
    t('a', '2026-12-20'), t('b', '2026-12-23'), t('c', '2026-12-27', 'todo', 'low'), t('c2', '2026-12-27', 'todo', 'urgent'),
    t('d', '2027-01-05'), t('e', '2027-02-01'), t('f', null), t('g', '2026-12-01', 'done'),
  ], '2026-12-22');
  assertEquals(b.overdue.map((x) => x.id), ['a']);
  assertEquals(b.thisWeek.map((x) => x.id), ['b', 'c2', 'c']);
  assertEquals(b.next.map((x) => x.id), ['d']);
  assertEquals(b.later.map((x) => x.id), ['e']);
  assertEquals(b.undated.map((x) => x.id), ['f']);
});

Deno.test('month grid starts on Monday and covers the month', () => {
  const g = monthGrid('2027-02'); // Feb 2027 starts on a Monday, 28 days
  assertEquals(g.length, 4);
  assertEquals(g[0][0], '2027-02-01');
  assertEquals(g[3][6], '2027-02-28');
  const d = monthGrid('2026-12'); // starts on a Tuesday
  assertEquals(d[0][0], '2026-11-30');
  assertEquals(d.flat().includes('2026-12-31'), true);
  assertEquals(shiftMonth('2026-12', 1), '2027-01');
  assertEquals(shiftMonth('2027-01', -1), '2026-12');
});

Deno.test('input guards', () => {
  assertEquals(isMonth('2026-13'), false);
  assertEquals(isMonth('2026-07'), true);
  assertEquals(isYmd('2026-02-30'), false);
  assertEquals(isYmd('2026-02-28'), true);
  assertEquals(isYmd('next week'), false);
});
