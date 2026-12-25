import { describe, expect, test } from 'vitest';

import { addBusinessDays } from './businessDays';
import { dolClosedName, dolClosedWords, federalOfficesOpen, isLcaWorkday } from './closings';

describe('the days federal offices are shut', () => {
  test('a day closed by executive order is shut, and says so without calling it a holiday', () => {
    expect(federalOfficesOpen('2026-12-24')).toBe(false);
    expect(dolClosedName('2026-12-24')).toBe('Day off by executive order');
    expect(dolClosedWords('2026-12-24')).toBe('a day off by executive order');
  });

  test('a federal holiday keeps its name', () => {
    expect(federalOfficesOpen('2026-12-25')).toBe(false);
    expect(dolClosedWords('2026-12-25')).toBe('Christmas Day, a federal holiday');
  });

  test('an ordinary day is open', () => {
    expect(federalOfficesOpen('2026-12-23')).toBe(true);
    expect(dolClosedName('2026-12-23')).toBeNull();
    expect(dolClosedWords('2026-12-26')).toBeNull();
  });

  test("DOL's file decides which closings stopped LCAs, and every federal holiday does", () => {
    for (const day of ['2019-12-24', '2025-12-24', '2025-12-26', '2026-12-24']) expect(isLcaWorkday(day), day).toBe(true);
    for (const day of ['2018-12-05', '2018-12-24', '2020-12-24', '2024-12-24', '2025-01-09']) expect(isLcaWorkday(day), day).toBe(false);
    for (const day of ['2025-12-25', '2025-11-27', '2026-07-03', '2026-12-26']) expect(isLcaWorkday(day), day).toBe(false);
    expect(isLcaWorkday('2025-11-28')).toBe(true);
  });

  test('a PERM deadline still counts the ordered closing as a business day', () => {
    expect(addBusinessDays('2026-12-23', 1)).toBe('2026-12-24');
  });
});
