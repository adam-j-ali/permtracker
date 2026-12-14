import { describe, expect, it } from 'vitest';
import { affidavitMinimum } from './affidavitOfSupport';

// Figures from USCIS's Form I-864P (effective Mar 1 2026) and HHS's 2026 poverty guidelines, read Dec 14 2026.
describe('affidavitMinimum', () => {
  it('asks 125% of the poverty guideline in the 48 states, Alaska and Hawaii', () => {
    expect(affidavitMinimum({ householdSize: 2, region: 'contiguous', activeDuty: false })).toMatchObject({ minimum: 27050, percent: 125 });
    expect(affidavitMinimum({ householdSize: 4, region: 'alaska', activeDuty: false })).toMatchObject({ minimum: 51563, percent: 125 });
    expect(affidavitMinimum({ householdSize: 8, region: 'hawaii', activeDuty: false })).toMatchObject({ minimum: 80088, percent: 125 });
  });

  it('asks 100% of a sponsor on active duty petitioning for a spouse or child', () => {
    expect(affidavitMinimum({ householdSize: 3, region: 'contiguous', activeDuty: true })).toMatchObject({ minimum: 27320, percent: 100 });
  });

  it('adds the per-person amount past 8, and counts at least the sponsor and the immigrant', () => {
    expect(affidavitMinimum({ householdSize: 10, region: 'contiguous', activeDuty: false }).minimum).toBe(69650 + 2 * 7100);
    expect(affidavitMinimum({ householdSize: 9, region: 'alaska', activeDuty: true }).minimum).toBe(69650 + 7100);
    expect(affidavitMinimum({ householdSize: 1, region: 'contiguous', activeDuty: false }).minimum).toBe(27050);
  });
});
