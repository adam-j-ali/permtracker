import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { addBusinessDays } from '../dates/businessDays';
import {
  CLOSED_BY_ORDER_LINE,
  I140_PREMIUM_BUSINESS_DAYS,
  PREMIUM_BUSINESS_DAYS,
  businessDaysLeft,
  i140PremiumClassOf,
  i140PremiumClock,
  premiumActionDeadline,
  premiumClock,
  premiumDeadline,
  premiumEventKind,
  premiumEventsFromStatuses,
  type PremiumEvent,
  type PremiumForm,
} from './premiumClock';

/**
 * The day USCIS must act on a premium I-140 by (USCIS, "How Do I Request Premium Processing?", last reviewed
 * Nov 10 2026): 15 business days for most classifications, 45 for E13 multinational executives and managers and E21
 * national interest waivers, from the day USCIS receives the I-907, or the answer to its request for evidence or
 * notice of intent to deny, which starts a new period. Expected days counted by hand on a calendar.
 */
describe('premiumActionDeadline', () => {
  it("leaves out a day an executive order closed the government, which PERM's own counts keep", () => {
    // Received Thu Dec 3 2026: day 15 would be Thu Dec 24 (Executive Order 14444), so it's Mon Dec 28.
    expect(premiumActionDeadline('2026-12-03', 'standard')).toBe('2026-12-28');
    expect(addBusinessDays('2026-12-03', 15)).toBe('2026-12-24');
    expect(businessDaysLeft('2026-12-23', '2026-12-28')).toBe(1);
    expect(CLOSED_BY_ORDER_LINE).toMatch(/^Under Executive Order \d{5}, .+ (?:doesn't|don't) count either\.$/);
  });

  it('holds the periods USCIS publishes', () => {
    expect(I140_PREMIUM_BUSINESS_DAYS).toEqual({ standard: 15, e13OrNiw: 45 });
  });

  it('counts 15 business days from the day after receipt, over Thanksgiving', () => {
    // Received Mon Nov 23 2026; Thu Nov 26 is Thanksgiving. Day 15 is Tue Dec 15.
    expect(premiumActionDeadline('2026-11-23', 'standard')).toBe('2026-12-15');
  });

  it('counts 45 for E13 and E21, over a closing by order, Christmas, New Year and Martin Luther King Day', () => {
    // From Nov 23 2026: Dec 24 2026 is closed by Executive Order 14444, Dec 25 2026 and Jan 1 2027 are Fridays, Jan 18
    // 2027 is MLK Day. Day 45 is Mon Feb 1 2027.
    expect(premiumActionDeadline('2026-11-23', 'e13OrNiw')).toBe('2027-02-01');
  });

  it('counts from the next business day after a Friday or weekend receipt', () => {
    // Received Fri Nov 20 or Sat Nov 21 2026: day 1 is Mon Nov 23, Thanksgiving skipped, day 15 is Mon Dec 14.
    expect(premiumActionDeadline('2026-11-21', 'standard')).toBe('2026-12-14');
    expect(premiumActionDeadline('2026-11-20', 'standard')).toBe('2026-12-14');
  });

  it('refuses a day that is not a date', () => {
    expect(() => premiumActionDeadline('2026-13-40', 'standard')).toThrow();
    expect(() => premiumActionDeadline('next week', 'standard')).toThrow();
  });
});

/** scripts/fixtures/premium_clock.json: the answers scripts/lib_premium_clock.py is held to as well. */
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), 'scripts/fixtures/premium_clock.json'), 'utf8')) as {
  days: Record<string, number>;
  i140_longer: number;
  deadlines: { start: string; days: number; deadline: string; why: string }[];
  kinds: { form: PremiumForm; status: string; grp: string; kind: string | null }[];
  clocks: {
    why: string;
    days: number;
    today: string;
    events: PremiumEvent[];
    phase: string;
    deadline: string | null;
    daysLeft: number | null;
    late: boolean;
    restarts: number;
  }[];
};

describe('the premium clock (scripts/fixtures/premium_clock.json)', () => {
  it("holds each form's period from 8 CFR 106.4(e)", () => {
    expect(PREMIUM_BUSINESS_DAYS).toEqual(fixture.days);
    expect(I140_PREMIUM_BUSINESS_DAYS.e13OrNiw).toBe(fixture.i140_longer);
  });

  it.each(fixture.deadlines)('$start plus $days business days is $deadline ($why)', ({ start, days, deadline }) => {
    expect(premiumDeadline(start, days)).toBe(deadline);
  });

  it.each(fixture.kinds)('$form "$status" is $kind', ({ form, status, grp, kind }) => {
    expect(premiumEventKind(form, status, grp)).toBe(kind);
  });

  it.each(fixture.clocks)('$why', ({ events, days, today, ...want }) => {
    const got = premiumClock(events, days, today);
    expect({ phase: got.phase, deadline: got.deadline, daysLeft: got.daysLeft, late: got.late, restarts: got.restarts }).toEqual({
      phase: want.phase,
      deadline: want.deadline,
      daysLeft: want.daysLeft,
      late: want.late,
      restarts: want.restarts,
    });
  });
});

describe("a case's own I-140 clock", () => {
  it('reads 45 business days for EB-1C and a waiver, 15 otherwise', () => {
    expect(i140PremiumClassOf({ ebCategory: 'EB-1C' })).toBe('e13OrNiw');
    expect(i140PremiumClassOf({ ebCategory: 'EB-2-NIW' })).toBe('e13OrNiw');
    expect(i140PremiumClassOf({ i140Category: 'EB-2-NIW' })).toBe('e13OrNiw');
    expect(i140PremiumClassOf({ ebCategory: 'EB-1A' })).toBe('standard');
    expect(i140PremiumClassOf({})).toBe('standard');
  });

  it('runs only when premium is marked', () => {
    expect(i140PremiumClock({ i140ReceiptDate: '2026-11-23' }, '2026-12-01')).toBeNull();
  });

  it('stops at an I-140 evidence request and restarts from the answer, ignoring an I-485 request', () => {
    const got = i140PremiumClock(
      {
        i140PremiumProcessing: true,
        i140FilingDate: '2026-11-20',
        i140ReceiptDate: '2026-11-23',
        rfeEntries: [
          { receivedDate: '2026-12-04', responseSubmittedDate: '2026-12-14' },
          { receivedDate: '2026-12-20', form: 'I-485' },
        ],
      },
      '2026-12-20',
    );
    expect(got).toMatchObject({ phase: 'running', periodStart: '2026-12-14', deadline: '2027-01-07', restarts: 1, late: false });
  });

  it('counts from the day USCIS received the I-907 when premium was asked for after filing', () => {
    const got = i140PremiumClock(
      { i140PremiumProcessing: true, i140FilingDate: '2026-11-20', i140ReceiptDate: '2026-11-23', i140I907ReceivedDate: '2026-12-01' },
      '2026-12-02',
    );
    expect(got).toMatchObject({ phase: 'running', periodStart: '2026-12-01', deadline: premiumActionDeadline('2026-12-01', 'standard'), restarts: 0 });
    expect(got!.deadline).not.toBe(premiumActionDeadline('2026-11-23', 'standard'));
  });

  it('leaves an evidence request answered before the I-907 out, and holds the clock for one still open until its answer', () => {
    const base = { i140PremiumProcessing: true, i140ReceiptDate: '2026-09-01', i140I907ReceivedDate: '2026-12-01' };
    // Answered in October, under regular processing: the I-907's period runs as if it never happened.
    const answered = i140PremiumClock({ ...base, rfeEntries: [{ receivedDate: '2026-10-01', responseSubmittedDate: '2026-10-20' }] }, '2026-12-02');
    expect(answered).toMatchObject({ phase: 'running', periodStart: '2026-12-01', restarts: 0 });
    // Still open when the I-907 arrived: no clock runs until the answer goes back, then a whole period from it.
    const open = i140PremiumClock({ ...base, rfeEntries: [{ receivedDate: '2026-11-25' }] }, '2026-12-10');
    expect(open).toMatchObject({ phase: 'stopped' });
    const answeredLater = i140PremiumClock({ ...base, rfeEntries: [{ receivedDate: '2026-11-25', responseSubmittedDate: '2026-12-07' }] }, '2026-12-10');
    expect(answeredLater).toMatchObject({ phase: 'running', periodStart: '2026-12-07', restarts: 1, late: false });
  });

  it('says the fee is owed once the last day passes with no decision', () => {
    const got = i140PremiumClock({ i140PremiumProcessing: true, i140ReceiptDate: '2026-11-23' }, '2026-12-16');
    expect(got).toMatchObject({ phase: 'owed', deadline: '2026-12-15', late: true });
  });
});

describe("a receipt's statuses", () => {
  it("dates a start USCIS's words don't date by the page's first showing, and says so", () => {
    const got = premiumEventsFromStatuses('I-129', [
      { status: 'USCIS Is currently Processing the Case', grp: 'waiting', firstSeen: '2026-11-25', uscOn: null },
      { status: 'Case Was Changed To A Premium Processing Case', grp: 'waiting', firstSeen: '2026-12-01', uscOn: null },
    ]);
    expect(got).toEqual({ events: [{ kind: 'start', on: '2026-12-01' }], fromFirstLook: true });
  });

  it("keeps USCIS's own day for a restart", () => {
    const got = premiumEventsFromStatuses('I-129', [
      { status: 'Premium Processing Clock Was Stopped For My Case', grp: 'waiting', firstSeen: '2026-11-30', uscOn: '2026-11-27' },
      { status: 'Response Was Received And My Premium Processing Clock Was Restarted', grp: 'waiting', firstSeen: '2026-12-09', uscOn: '2026-12-08' },
    ]);
    expect(got.fromFirstLook).toBe(false);
    expect(premiumClock(got.events, 15, '2026-12-14')).toMatchObject({ phase: 'running', deadline: '2026-12-31' });
  });
});
