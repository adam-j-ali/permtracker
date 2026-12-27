import { describe, expect, it } from 'vitest';
import { PWD_PASSED_AHEAD } from '../../expectedStage';
import {
  estimatePwdDay,
  estimatePwdDetermination,
  estimatePwdQueue,
  measurePwdClearance,
  measureWorkdayPace,
  monthInDolTable,
  type PwdBacklogMonth,
  type PwdDayQueue,
  type WorkdayPace,
} from './pwdQueue';
import { isBusinessDay } from '../dates/holidays';

/**
 * DOL's real published PERM prevailing-wage backlog as of 2026-06-30, taken
 * from the live snapshot. Total pending is 50,300.
 */
const BACKLOG: PwdBacklogMonth[] = [
  { receiptMonth: '2025-12', remainingRequests: 11 },
  { receiptMonth: '2026-01', remainingRequests: 63 },
  { receiptMonth: '2026-02', remainingRequests: 106 },
  { receiptMonth: '2026-03', remainingRequests: 627 },
  { receiptMonth: '2026-04', remainingRequests: 14_386 },
  { receiptMonth: '2026-05', remainingRequests: 18_310 },
  { receiptMonth: '2026-06', remainingRequests: 16_797 },
];

const BASE = { backlog: BACKLOG, frontierMonth: '2026-04', asOf: '2026-06-30' };

describe('estimatePwdQueue: counting the real queue', () => {
  it('counts only requests received in earlier months as ahead', () => {
    // Arrange / Act
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2026-05' });

    // Assert: 11 + 63 + 106 + 627 + 14,386.
    expect(result.requestsAhead).toBe(15_193);
    expect(result.requestsSameMonth).toBe(18_310);
    expect(result.totalPending).toBe(50_300);
  });

  it('counts nothing ahead for the oldest month in the backlog', () => {
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2025-12' });
    expect(result.requestsAhead).toBe(0);
    expect(result.requestsSameMonth).toBe(11);
  });

  it('counts the whole backlog as ahead for a month past its end', () => {
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2026-07' });
    expect(result.requestsAhead).toBe(50_300);
    expect(result.requestsSameMonth).toBe(0);
  });

  it('reports position against the frontier', () => {
    expect(estimatePwdQueue({ ...BASE, requestMonth: '2026-06' }).monthsBehindFrontier).toBe(2);
    expect(estimatePwdQueue({ ...BASE, requestMonth: '2026-04' }).monthsBehindFrontier).toBe(0);
    expect(estimatePwdQueue({ ...BASE, requestMonth: '2026-02' }).monthsBehindFrontier).toBe(-2);
  });

  it('rejects a malformed request month', () => {
    expect(() => estimatePwdQueue({ ...BASE, requestMonth: '2026-5' })).toThrow(/requestMonth/);
  });
});

describe('estimatePwdQueue: refusing to guess the drain rate', () => {
  it('shows no wait at all when the clearance rate is unknown', () => {
    // The count of requests ahead is a fact; the wait it implies is not,
    // and a constant here would scale the whole answer.
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2026-05' });
    expect(result.estimatedMonthsRemaining).toBeNull();
    expect(result.estimatedMonth).toBeNull();
    expect(result.caveats.join(' ')).toMatch(/will not guess/i);
  });

  it('still reports the exact count when it cannot report a wait', () => {
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2026-05' });
    expect(result.requestsAhead).toBe(15_193);
  });

  it('computes a wait once a rate is supplied', () => {
    // 15,193 ahead + half of 18,310 same-month = 24,348 at 8,000/month.
    const result = estimatePwdQueue({
      ...BASE,
      requestMonth: '2026-05',
      clearancePerMonth: 8_000,
    });
    expect(result.estimatedMonthsRemaining).toBeCloseTo(3.0435, 3);
    // From DOL's as-of (June 30), not from the request month (May): June 30
    // plus 3.04 months is early October. Until Oct 3 2026 this test pinned
    // '2026-09', the request-month arithmetic.
    expect(result.estimatedMonth).toBe('2026-10');
  });

  it('never names a month before the counts it is built on', () => {
    // Sep 30 2026, as published: a June request with 1,810 effectively ahead
    // at 15,306 a month is days away, not "July 2026".
    const live = {
      asOf: '2026-09-30',
      frontierMonth: '2026-06',
      clearancePerMonth: 15_306,
      backlog: [
        { receiptMonth: '2026-04', remainingRequests: 8 },
        { receiptMonth: '2026-05', remainingRequests: 36 },
        { receiptMonth: '2026-06', remainingRequests: 3_532 },
        { receiptMonth: '2026-07', remainingRequests: 15_959 },
        { receiptMonth: '2026-08', remainingRequests: 14_980 },
        { receiptMonth: '2026-09', remainingRequests: 14_519 },
      ],
    };
    const month = (requestMonth: string) => estimatePwdQueue({ ...live, requestMonth }).estimatedMonth;
    expect(month('2026-06')).toBe('2026-10');
    expect(month('2026-07')).toBe('2026-10');
    expect(month('2026-08')).toBe('2026-11');
    expect(month('2026-09')).toBe('2026-12');
    for (const m of ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09']) {
      expect(month(m)! >= '2026-09').toBe(true);
    }
  });

  it('reads a mid-month as-of date as half the month gone', () => {
    // Sep 15 plus 0.4 months is late September; plus 0.6 is early October.
    const at = (clear: number) =>
      estimatePwdQueue({
        asOf: '2026-09-15',
        frontierMonth: '2026-06',
        requestMonth: '2026-06',
        clearancePerMonth: clear,
        backlog: [{ receiptMonth: '2026-06', remainingRequests: 2_000 }],
      }).estimatedMonth;
    expect(at(2_500)).toBe('2026-09'); // 1,000 effective / 2,500 = 0.4
    expect(at(1_666)).toBe('2026-10'); // 0.6
  });

  it.each([0, -5, null, undefined])('ignores a rate of %s', (rate) => {
    const result = estimatePwdQueue({
      ...BASE,
      requestMonth: '2026-05',
      clearancePerMonth: rate as number | null | undefined,
    });
    expect(result.estimatedMonth).toBeNull();
  });

  it('always says the PWD is only the first step', () => {
    const result = estimatePwdQueue({ ...BASE, requestMonth: '2026-05' });
    expect(result.caveats.join(' ')).toMatch(/first step of a PERM/i);
  });

  it('flags a request DOL has worked past with nothing left ahead of it', () => {
    const result = estimatePwdQueue({
      ...BASE,
      requestMonth: '2025-11',
      backlog: BACKLOG.filter((b) => b.receiptMonth >= '2026-01'),
    });
    expect(result.requestsAhead).toBe(0);
    expect(result.caveats.join(' ')).toMatch(/problem with the filing itself/i);
  });
});

describe('measurePwdClearance', () => {
  const EARLIER = {
    asOf: '2026-04-30',
    backlog: [
      { receiptMonth: '2026-01', remainingRequests: 5_000 },
      { receiptMonth: '2026-02', remainingRequests: 8_000 },
    ],
  };

  it('sums how far each shared month fell, per month elapsed', () => {
    // 5,000 -> 63 and 8,000 -> 106 across 2 months = 12,831 / 2.
    const rate = measurePwdClearance(EARLIER, {
      asOf: '2026-06-30',
      backlog: [
        { receiptMonth: '2026-01', remainingRequests: 63 },
        { receiptMonth: '2026-02', remainingRequests: 106 },
      ],
    });
    expect(rate).toBeCloseTo(6_415.5, 1);
  });

  it('ignores months that appear only in the later snapshot', () => {
    // A month absent from the earlier snapshot is new intake. Counting it
    // would subtract from clearance and understate what DOL processed.
    const rate = measurePwdClearance(EARLIER, {
      asOf: '2026-06-30',
      backlog: [
        { receiptMonth: '2026-01', remainingRequests: 63 },
        { receiptMonth: '2026-02', remainingRequests: 106 },
        { receiptMonth: '2026-06', remainingRequests: 16_797 },
      ],
    });
    expect(rate).toBeCloseTo(6_415.5, 1);
  });

  it('returns null when the snapshots are less than a month apart', () => {
    expect(
      measurePwdClearance(EARLIER, { asOf: '2026-05-10', backlog: EARLIER.backlog }),
    ).toBeNull();
  });

  it('returns null when nothing was cleared', () => {
    expect(
      measurePwdClearance(EARLIER, { asOf: '2026-06-30', backlog: EARLIER.backlog }),
    ).toBeNull();
  });

  it('returns null when the backlog grew', () => {
    expect(
      measurePwdClearance(EARLIER, {
        asOf: '2026-06-30',
        backlog: [
          { receiptMonth: '2026-01', remainingRequests: 9_000 },
          { receiptMonth: '2026-02', remainingRequests: 12_000 },
        ],
      }),
    ).toBeNull();
  });
});


describe('estimatePwdDay', () => {
  const pace: WorkdayPace = { perWorkday: 500, fast: 800, slow: 300, workdaysUsed: 20 };
  // Counted the morning of Thu Oct 8 2026: the queue as DOL left it Wednesday.
  // 1,000 filed Jul 1, 2,000 on Jul 2, 500 on Jul 3.
  const queue: PwdDayQueue = {
    asOf: '2026-10-08',
    byDay: [['2026-07-02', 2000], ['2026-07-01', 1000], ['2026-07-03', 500]],
    pace,
  };
  const ask = (filingDate: string, over: Partial<Parameters<typeof estimatePwdDay>[0]> = {}) =>
    estimatePwdDay({ filingDate, today: '2026-10-08', queue, ...over });

  it('counts every earlier filing day and half its own, in the days DOL works', () => {
    const r = ask('2026-07-02');
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect(r.requestsAhead).toBe(2000); // 1,000 + 2,000 / 2
    expect(r.workdays).toBe(4);
    // Thu 8, Fri 9, Columbus Day Monday skipped, Tue 13, Wed 14.
    expect(r.date).toBe('2026-10-14');
    expect(r.pace).toBe(500);
  });

  it('uses the measured range, in working days, at a measured distance', () => {
    const r = ask('2026-07-02', { measuredRange: [{ fromDays: 0, toDays: 10, earlyDays: -1, lateDays: 1 }] });
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect([r.earliest, r.date, r.latest]).toEqual(['2026-10-13', '2026-10-14', '2026-10-15']);
    expect(r.rangeFrom).toBe('measured');
  });

  it("falls back to DOL's fastest and slowest recent week elsewhere", () => {
    const r = ask('2026-07-03');
    if (r.kind !== 'estimate') throw new Error('expected a date');
    // 3,250 ahead: 6.5 rounds to 7 working days; 3,250 / 800 is 4, 3,250 / 300 is 11.
    expect([r.earliest, r.date, r.latest]).toEqual(['2026-10-14', '2026-10-19', '2026-10-23']);
    expect(r.rangeFrom).toBe('pace');
  });

  it('says DOL has passed a request once almost nothing filed before it is left', () => {
    const left = (byDay: PwdDayQueue['byDay']) => {
      const r = ask('2026-07-02', { queue: { asOf: '2026-10-08', byDay, pace } });
      return r.kind === 'estimate' && r.passed;
    };
    expect(left([['2026-07-01', PWD_PASSED_AHEAD]])).toBe(true);
    expect(left([['2026-07-01', PWD_PASSED_AHEAD + 1]])).toBe(false);
  });

  it('never dates a request on a day DOL does not work', () => {
    for (const fd of ['2026-06-01', '2026-07-01', '2026-07-02', '2026-07-03', '2026-08-01']) {
      const r = ask(fd);
      if (r.kind !== 'estimate') throw new Error('expected a date');
      expect(isBusinessDay(r.date), `${fd} -> ${r.date}`).toBe(true);
    }
  });

  it('walks past a day federal offices are closed by order, as past a holiday', () => {
    // Counted Thu Dec 24 2026, the queue as DOL left it Wednesday: 750 ahead at 500 a day is 2 working days. The 24th is
    // closed by order and the 25th is Christmas, so Mon 28 and Tue 29.
    const r = estimatePwdDay({ filingDate: '2026-07-02', today: '2026-12-24', queue: { asOf: '2026-12-24', byDay: [['2026-07-01', 750]], pace } });
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect([r.workdays, r.date]).toEqual([2, '2026-12-29']);
  });

  it('never dates a request before today: a passed date is the next day DOL works', () => {
    // Counted Thursday; read on Saturday: Wednesday's queue's first case is due "any day now".
    const r = ask('2026-06-30', { today: '2026-10-10' });
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect(r.date).toBe('2026-10-13');
    expect(r.earliest >= '2026-10-13').toBe(true);
  });

  it('refuses a count more than three days old', () => {
    expect(ask('2026-07-02', { today: '2026-10-12' }).kind).toBe('refused');
    expect(ask('2026-07-02', { today: '2026-10-11' }).kind).toBe('estimate');
  });
});

describe('measureWorkdayPace', () => {
  const run = (from: string, counts: number[]) =>
    counts.map((n, i) => ({ date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), n }));

  it('needs ten working days', () => {
    expect(measureWorkdayPace(run('2026-09-28', Array(9).fill(800)))).toBeNull();
  });

  it('leaves out a week of dead working days rather than averaging it in', () => {
    // Four weeks from Mon Sep 28: 800 every working day but Oct 5 to 9; Columbus Day the 12th.
    const days = run('2026-09-28', Array(28).fill(0)).map((d) => ({
      ...d,
      n: isBusinessDay(d.date) && !(d.date >= '2026-10-05' && d.date <= '2026-10-09') ? 800 : 0,
    }));
    const p = measureWorkdayPace(days);
    expect(p?.perWorkday).toBe(800);
    expect(p?.workdaysUsed).toBe(14);
  });

  it('leaves a day closed by order out of the days, and keeps its few decisions in the pace', () => {
    // Four weeks to Thu Dec 24 2026, DOL's offices closed by order: 4 requests left the line that day.
    const days = run('2026-11-27', Array(28).fill(0)).map((d) => ({ ...d, n: d.date === '2026-12-24' ? 4 : isBusinessDay(d.date) ? 600 : 0 }));
    const p = measureWorkdayPace(days);
    expect(p?.workdaysUsed).toBe(19);
    expect(p?.perWorkday).toBeCloseTo(600 + 4 / 19, 9);
  });

  it('refuses a window with no decisions', () => {
    expect(measureWorkdayPace(run('2026-09-28', Array(28).fill(0)))).toBeNull();
  });
});

describe("monthInDolTable", () => {
  it("knows a month up to DOL's as-of month, and not after it", () => {
    expect(monthInDolTable("2026-09", "2026-09-30")).toBe(true);
    expect(monthInDolTable("2026-06", "2026-09-30")).toBe(true);
    expect(monthInDolTable("2026-10", "2026-09-30")).toBe(false);
    expect(monthInDolTable("2026-10", null)).toBe(true);
  });
});

describe('estimatePwdDetermination: one rule for dating a wage request (D6)', () => {
  const pace: WorkdayPace = { perWorkday: 500, fast: 800, slow: 300, workdaysUsed: 20 };
  const queue: PwdDayQueue = {
    asOf: '2026-10-08',
    byDay: [['2026-07-02', 2000], ['2026-07-01', 1000], ['2026-07-03', 500]],
    pace,
  };
  // DOL's month table as of Jun 30, clearing 15,000 a month.
  const table = { ...BASE, clearancePerMonth: 15_000 };
  const ask = (over: Partial<Parameters<typeof estimatePwdDetermination>[0]> = {}) =>
    estimatePwdDetermination({ filingDate: '2026-07-02', today: '2026-10-08', day: { queue }, table, ...over });

  it('dates the request by the day rule when our count is fresh, with no month beside it', () => {
    const r = ask();
    expect(r.day).toEqual(estimatePwdDay({ filingDate: '2026-07-02', today: '2026-10-08', queue }));
    expect(r.day?.date).toBe('2026-10-14');
    expect(r.fallbackMonth).toBeNull();
  });

  it("keeps DOL's month table for its own counts, read for the request's filing month", () => {
    const r = ask({ filingDate: '2026-05-20' });
    expect(r.table).toEqual(estimatePwdQueue({ ...table, requestMonth: '2026-05' }));
    expect(r.table?.requestsAhead).toBe(15_193);
  });

  it("falls back to the month table's month when our count is stale or missing", () => {
    const month = estimatePwdQueue({ ...table, requestMonth: '2026-07' }).estimatedMonth;
    expect(month).not.toBeNull();
    const stale = ask({ today: '2026-10-12' });
    expect(stale.day).toBeNull();
    expect(stale.fallbackMonth).toBe(month);
    const missing = ask({ day: null });
    expect(missing.day).toBeNull();
    expect(missing.fallbackMonth).toBe(month);
  });

  it('gives nothing without either source, and no month without a clearance rate', () => {
    expect(ask({ day: null, table: null })).toEqual({ day: null, table: null, fallbackMonth: null });
    expect(ask({ day: null, table: { ...table, backlog: [] } })).toEqual({ day: null, table: null, fallbackMonth: null });
    const noRate = ask({ day: null, table: { ...table, clearancePerMonth: null } });
    expect(noRate.table?.requestsAhead).toBeGreaterThan(0);
    expect(noRate.fallbackMonth).toBeNull();
  });

  it('passes the measured range to the day rule', () => {
    const measuredRange = [{ fromDays: 0, toDays: 10, earlyDays: -1, lateDays: 1 }];
    const r = ask({ day: { queue, measuredRange } });
    expect(r.day?.rangeFrom).toBe('measured');
    expect([r.day?.earliest, r.day?.latest]).toEqual(['2026-10-13', '2026-10-15']);
  });
});
