import { describe, expect, it } from 'vitest';
import { computeGoals, computeTotals, periodRanges, totalsByTask } from './periods';
import type { CurrentTimer, TimeEntry } from './types';

const TZ = 'America/Sao_Paulo';
const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-10T15:00:00-03:00'); // quinta-feira

const entry = (id: string, start: string, end: string, taskId = 'a'): TimeEntry => ({
  id,
  taskId,
  start: at(start),
  end: at(end),
  duration: at(end) - at(start),
});

const ENTRIES: TimeEntry[] = [
  entry('e1', '2026-12-10T09:00:00-03:00', '2026-12-10T10:00:00-03:00'), // hoje 1h
  entry('e2', '2026-12-07T10:00:00-03:00', '2026-12-07T12:00:00-03:00'), // segunda 2h
  entry('e3', '2026-12-09T23:30:00-03:00', '2026-12-10T00:30:00-03:00'), // cruza meia-noite
  entry('e4', '2026-12-02T10:00:00-03:00', '2026-12-02T11:00:00-03:00'), // semana anterior
  entry('e5', '2026-11-30T10:00:00-03:00', '2026-11-30T11:00:00-03:00'), // mês anterior
];

const CURRENT: CurrentTimer = {
  entryId: 'run',
  taskId: 'b',
  taskName: 'B',
  start: at('2026-12-10T14:30:00-03:00'),
};

describe('periodRanges', () => {
  it('usa o fuso do usuário e semana começando na segunda', () => {
    const r = periodRanges(NOW, TZ);
    expect(r.today.start).toBe(at('2026-12-10T00:00:00-03:00'));
    expect(r.today.end).toBe(at('2026-12-11T00:00:00-03:00'));
    expect(r.week.start).toBe(at('2026-12-07T00:00:00-03:00'));
    expect(r.week.end).toBe(at('2026-12-14T00:00:00-03:00'));
    expect(r.month.start).toBe(at('2026-12-01T00:00:00-03:00'));
    expect(r.month.end).toBe(at('2027-01-01T00:00:00-03:00'));
  });

  it('domingo ainda pertence à semana iniciada na segunda', () => {
    const sunday = at('2026-12-13T20:00:00-03:00');
    expect(periodRanges(sunday, TZ).week.start).toBe(at('2026-12-07T00:00:00-03:00'));
  });
});

describe('computeTotals', () => {
  it('soma hoje, semana e mês recortando entradas que cruzam a meia-noite', () => {
    expect(computeTotals(ENTRIES, CURRENT, NOW, TZ)).toEqual({
      today: 7200, // e1 3600 + e3 1800 + timer 1800
      week: 16200, // e1 + e2 7200 + e3 3600 + timer
      month: 19800, // semana + e4
    });
  });

  it('não conta duas vezes o timer que já veio na lista de entries', () => {
    const running: TimeEntry = { id: 'run', taskId: 'b', start: CURRENT.start, end: null, duration: -1 };
    expect(computeTotals([running], CURRENT, NOW, TZ).today).toBe(1800);
  });

  it('o "hoje" depende do fuso', () => {
    const late = [entry('x', '2026-12-10T01:00:00Z', '2026-12-10T02:00:00Z')]; // 22h do dia 9 em SP
    expect(computeTotals(late, null, NOW, TZ).today).toBe(0);
    expect(computeTotals(late, null, NOW, 'UTC').today).toBe(3600);
  });
});

describe('totalsByTask', () => {
  it('agrupa por tarefa dentro do intervalo e ignora entries sem tarefa', () => {
    const today = periodRanges(NOW, TZ).today;
    const withoutTask: TimeEntry = { ...ENTRIES[0], id: 'nt', taskId: null };
    expect(totalsByTask([...ENTRIES, withoutTask], CURRENT, today, NOW)).toEqual({ a: 5400, b: 1800 });
  });
});

describe('computeGoals', () => {
  it('meta diária = semanal ÷ dias úteis; mensal = diária × dias úteis do mês', () => {
    // dezembro/2026: 23 dias de segunda a sexta
    expect(computeGoals(40, [1, 2, 3, 4, 5], NOW, TZ)).toEqual({ daily: 8, weekly: 40, monthly: 184 });
  });

  it('conta sábados quando são dias úteis', () => {
    // + 4 sábados (5, 12, 19, 26) = 27 dias; 36h / 6 dias = 6h/dia
    expect(computeGoals(36, [1, 2, 3, 4, 5, 6], NOW, TZ).monthly).toBe(162);
  });
});
