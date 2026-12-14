import { describe, expect, it } from 'vitest';
import { n400TripsCheck } from './naturalizationTrips';

// USCIS Policy Manual, Volume 12, Part D, Chapters 3 and 4, and Part G, Chapter 3 (current as of Dec 9 2026).
describe('n400TripsCheck', () => {
  it('counts the day of leaving and the day of coming back as days in the US', () => {
    const r = n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: [{ left: '2026-03-01', returned: '2026-03-12' }] });
    expect(r.trips[0]).toMatchObject({ daysAbroad: 10, inPeriod: 10, verdict: 'fine' });
    expect(r.daysAbroad).toBe(10);
  });

  it('presumes a break past 180 days abroad, and breaks it at 365', () => {
    const at = (left: string, returned: string) =>
      n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: [{ left, returned }] }).trips[0]!.verdict;
    expect(at('2025-01-01', '2025-06-30')).toBe('fine'); // 179 days abroad
    expect(at('2025-01-01', '2025-07-01')).toBe('fine'); // 180
    expect(at('2025-01-01', '2025-07-02')).toBe('presumed'); // 181
    expect(at('2025-01-01', '2026-01-01')).toBe('presumed'); // 364
    expect(at('2025-01-01', '2026-01-02')).toBe('breaks'); // 365
  });

  it('holds presence against 913 days of five years and 548 of three', () => {
    const five = n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: [{ left: '2022-01-01', returned: '2022-06-30' }] });
    expect(five.needDays).toBe(913);
    expect(five.presenceMet).toBe(true);
    // Three trips of 179, 178 and 179 days abroad inside three years (Feb 29 2024 among them): 536 of 1,096, 560 present.
    const three = n400TripsCheck({
      path: 'three',
      filingOn: '2026-12-14',
      trips: [
        { left: '2024-01-01', returned: '2024-06-29' },
        { left: '2024-08-01', returned: '2025-01-27' },
        { left: '2025-03-01', returned: '2025-08-28' },
      ],
    });
    expect(three.needDays).toBe(548);
    expect(three.periodDays).toBe(1096);
    expect(three.daysAbroad).toBe(536);
    expect(three.presentDays).toBe(560);
    expect(three.presenceMet).toBe(true);
    // One more 13-day trip takes it to 547 present: a day short.
    const short = n400TripsCheck({
      path: 'three',
      filingOn: '2026-12-14',
      trips: [
        { left: '2024-01-01', returned: '2024-06-29' },
        { left: '2024-08-01', returned: '2025-01-27' },
        { left: '2025-03-01', returned: '2025-08-28' },
        { left: '2025-10-01', returned: '2025-10-15' },
      ],
    });
    expect(short.presentDays).toBe(547);
    expect(short.presenceMet).toBe(false);
  });

  it('counts only the part of a trip inside the period, and still names a long trip that reaches into it', () => {
    const r = n400TripsCheck({ path: 'three', filingOn: '2026-12-14', trips: [{ left: '2023-06-01', returned: '2024-01-04' }] });
    // The period starts 2023-12-14: abroad Dec 14 to Jan 3 inside it, 21 days.
    expect(r.trips[0]).toMatchObject({ inPeriod: 21, verdict: 'presumed' });
    // A trip wholly before the period plays no part.
    const before = n400TripsCheck({ path: 'three', filingOn: '2026-12-14', trips: [{ left: '2020-01-01', returned: '2021-06-01' }] });
    expect(before.trips[0]).toMatchObject({ inPeriod: 0, verdict: 'outside' });
  });

  it('refuses a trip that comes back before it left', () => {
    expect(() => n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: [{ left: '2026-03-12', returned: '2026-03-01' }] })).toThrow();
  });
});
