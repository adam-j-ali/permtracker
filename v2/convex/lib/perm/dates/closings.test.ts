import { describe, expect, test } from 'vitest';

import { addBusinessDays } from './businessDays';
import { dolClosedName, dolClosedWords, federalOfficesOpen } from './closings';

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

  test('a PERM deadline still counts the ordered closing as a business day', () => {
    expect(addBusinessDays('2026-12-23', 1)).toBe('2026-12-24');
  });
});
