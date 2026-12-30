import { describe, expect, it } from 'vitest';
import { n400FirstFilingDay, n400RefileDay, n400TripsCheck, overlappingTrips } from './naturalizationTrips';

// USCIS Policy Manual, Volume 12, Part D, Chapters 3 and 4, and Part G, Chapter 3 (current as of Dec 18 2026), and
// 8 CFR 316.5(c)(1).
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

  it('counts and judges only the part of a trip inside the period', () => {
    const r = n400TripsCheck({ path: 'three', filingOn: '2026-12-14', trips: [{ left: '2023-06-01', returned: '2024-01-04' }] });
    // The period starts 2023-12-14: abroad Dec 14 to Jan 3 inside it, 21 days.
    expect(r.trips[0]).toMatchObject({ daysAbroad: 216, inPeriod: 21, verdict: 'fine' });
    // A trip wholly before the period plays no part.
    const before = n400TripsCheck({ path: 'three', filingOn: '2026-12-14', trips: [{ left: '2020-01-01', returned: '2021-06-01' }] });
    expect(before.trips[0]).toMatchObject({ inPeriod: 0, verdict: 'outside' });
  });

  it('refuses a trip that comes back before it left', () => {
    expect(() => n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: [{ left: '2026-03-12', returned: '2026-03-01' }] })).toThrow();
  });

  // Part D, Chapter 3: left January 1, 2010, back January 2, 2011, a year's absence of exactly 365 days.
  it('follows the Policy Manual example of a year abroad, filing day by filing day', () => {
    const trips = [{ left: '2010-01-01', returned: '2011-01-02' }];
    const at = (filingOn: string) => n400TripsCheck({ path: 'five', filingOn, trips }).trips[0]!.verdict;
    expect(at('2015-01-02')).toBe('breaks');
    expect(at('2015-01-03')).toBe('presumed');
    expect(at('2015-07-05')).toBe('presumed');
    expect(at('2015-07-06')).toBe('fine');
    expect(n400RefileDay('five', trips[0]!)).toBe('2015-01-03');
    expect(n400FirstFilingDay({ path: 'five', from: '2012-01-01', trips })).toBe('2015-01-03');
    expect(n400FirstFilingDay({ path: 'five', from: '2012-01-01', trips, unpresumed: true })).toBe('2015-07-06');
  });

  it('gives the refile day two years and one day after the return on the three-year path', () => {
    expect(n400RefileDay('three', { left: '2024-01-01', returned: '2025-03-01' })).toBe('2027-03-02');
  });

  it('gives the later refile day when a leap year leaves 365 days of the trip in the period', () => {
    // Four years and a day after January 2, 2025 is January 3, 2029; the period then starts January 3, 2024, a leap
    // year, with 365 days of the trip still inside it.
    const trip = { left: '2023-06-01', returned: '2025-01-02' };
    expect(n400RefileDay('five', trip)).toBe('2029-01-04');
  });

  it('counts a February 29 return on March 1 in a year without one', () => {
    expect(n400RefileDay('three', { left: '2022-01-01', returned: '2024-02-29' })).toBe('2026-03-02');
  });

  it('finds the first filing day the presence count is met', () => {
    const trips = [
      { left: '2024-01-01', returned: '2024-06-29' },
      { left: '2024-08-01', returned: '2025-01-27' },
      { left: '2025-03-01', returned: '2025-08-28' },
      { left: '2025-10-01', returned: '2025-10-15' },
    ];
    // A day short on December 14. The first day abroad, January 2, 2024, leaves the period for filing on January 3.
    expect(n400FirstFilingDay({ path: 'three', from: '2026-12-14', trips })).toBe('2027-01-03');
    expect(n400FirstFilingDay({ path: 'five', from: '2026-12-14', trips })).toBe('2026-12-14');
  });

  it('refuses trips whose days abroad overlap, and takes ones that meet on a day', () => {
    const over = [{ left: '2025-01-01', returned: '2025-02-01' }, { left: '2025-01-15', returned: '2025-03-01' }];
    expect(overlappingTrips(over)).toEqual([0, 1]);
    expect(() => n400TripsCheck({ path: 'five', filingOn: '2026-12-14', trips: over })).toThrow(/overlap/);
    expect(overlappingTrips([over[0]!, { left: '2025-02-01', returned: '2025-03-01' }])).toBeNull();
    expect(overlappingTrips([over[0]!, { left: '2025-01-10', returned: '2025-01-10' }])).toBeNull();
    // A long trip holding two short ones is caught against the second as well.
    expect(overlappingTrips([{ left: '2025-01-01', returned: '2025-06-01' }, { left: '2025-07-01', returned: '2025-07-05' }, { left: '2025-03-01', returned: '2025-03-05' }])).toEqual([0, 2]);
  });
});

// The search skips days it can prove fail. The plain walk, one day at a time, has to give the same day.
describe('n400FirstFilingDay against a walk of every day', () => {
  const addTo = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

  function walk(input: Parameters<typeof n400FirstFilingDay>[0]): string {
    for (let day = input.from; ; day = addTo(day, 1)) {
      const r = n400TripsCheck({ path: input.path, filingOn: day, trips: input.trips });
      if (r.presenceMet && r.trips.every((t) => t.verdict !== 'breaks' && !(input.unpresumed && t.verdict === 'presumed'))) return day;
    }
  }

  it('gives the same day for made-up trip lists, leap years included', () => {
    let seed = 20261229;
    const upTo = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 100; i++) {
      // Starts around Feb 29 2020, 2024 and 2028, so periods open and close on and beside them.
      const from = addTo(['2024-02-27', '2025-03-01', '2028-02-28', '2029-02-26'][upTo(4)]!, upTo(6));
      const trips = [];
      let day = addTo(from, -2000 + upTo(300));
      for (let n = upTo(6); n > 0; n--) {
        const returned = addTo(day, 1 + upTo(upTo(3) === 0 ? 900 : 250));
        trips.push({ left: day, returned });
        day = addTo(returned, upTo(200));
      }
      const input = { path: i % 2 ? ('three' as const) : ('five' as const), from, trips, unpresumed: i % 4 < 2 };
      expect(n400FirstFilingDay(input), JSON.stringify(input)).toBe(walk(input));
    }
  });
});
