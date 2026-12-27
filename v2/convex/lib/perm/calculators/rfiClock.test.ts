import { describe, expect, it } from 'vitest';
import { TEST_RFI_CLOCK as clock } from '../../../../test-utils/rfi-clock';
import { estimateRfiCase } from './rfiClock';

describe('estimateRfiCase', () => {
  it('dates a case from its own RFI day: the 30 days, then a few more', () => {
    const r = estimateRfiCase({ enteredOn: '2026-10-01', today: '2026-10-08', clock });
    expect(r).toEqual({ kind: 'estimate', date: '2026-11-05', earliest: '2026-11-03', latest: '2026-11-15', daysInRfi: 7 });
  });

  it('never dates it before today, and keeps the range open from today', () => {
    const r = estimateRfiCase({ enteredOn: '2026-09-01', today: '2026-10-08', clock });
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect(r.date).toBe('2026-10-08');
    expect(r.earliest).toBe('2026-10-08');
    expect(r.latest).toBe('2026-10-16');
  });

  it("says when the RFI has run past the window, instead of a date", () => {
    const r = estimateRfiCase({ enteredOn: '2026-08-28', today: '2026-10-20', clock });
    expect(r.kind).toBe('refused');
    expect(r.kind === 'refused' && r.reason).toBe('past-window');
  });

  it("won't count from a day it doesn't know: an RFI begun before our record", () => {
    expect(estimateRfiCase({ enteredOn: '2026-08-27', today: '2026-09-10', clock }).kind).toBe('refused');
    expect(estimateRfiCase({ enteredOn: null, today: '2026-09-10', clock }).kind).toBe('refused');
  });

  it('counts from a day saved on the case however old it is, and past the window asks for the day it was answered', () => {
    const saved = { enteredOn: '2026-08-27', from: 'case' as const, clock };
    expect(estimateRfiCase({ ...saved, today: '2026-09-10' })).toMatchObject({ kind: 'estimate', date: '2026-10-01' });
    const late = estimateRfiCase({ ...saved, today: '2026-10-20' });
    expect(late).toMatchObject({ kind: 'refused', reason: 'past-window', daysInRfi: 54 });
    expect(late.kind === 'refused' && late.detail).toContain('Once the day it was answered is saved');
  });

  it("uses the record's own slow end once measured", () => {
    const measured = { ...clock, afterLeaveDays: { ...clock.afterLeaveDays, p90: 9 }, slowEndDays: 9, slowEndFrom: 'measured' as const };
    const r = estimateRfiCase({ enteredOn: '2026-10-01', today: '2026-10-08', clock: measured });
    if (r.kind !== 'estimate') throw new Error('expected a date');
    expect(r.latest).toBe('2026-11-10');
  });
});
