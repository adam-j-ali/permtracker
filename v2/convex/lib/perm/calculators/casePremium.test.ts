import { describe, expect, it } from 'vitest';

import { i140PremiumClock, i140PremiumCounts } from './premiumClock';
import { casePremium, premiumFieldsOf, premiumKindOf, premiumReceiptField, type CasePremiumFacts } from './casePremium';

/**
 * Every expected day is counted by hand from 8 CFR 106.4 (eCFR, Dec 18 2026): (e)(2), (e)(3) and (e)(6) give an H-1B,
 * an H-2B and an O petition 15 business days, (e)(21) an I-765 30, (e)(22) leaves out weekends and federal holidays.
 * The holidays in reach: Thu Nov 26 2026, Fri Dec 25 2026, Fri Jan 1 2027.
 *   15 from Mon Nov 23 2026: Nov 24, 25, 27, 30, Dec 1-4, 7-11, 14, 15 -> Tue Dec 15 2026
 *   15 from Mon Dec 14 2026: Dec 15-18, 21-24, 28-31, Jan 4-6 -> Wed Jan 6 2027
 *   30 from Mon Nov 23 2026: the 15 to Dec 15, then Dec 16-18, 21-24, 28-31, Jan 4-7 -> Thu Jan 7 2027
 */
const h1b = (over: CasePremiumFacts = {}): CasePremiumFacts => ({ caseType: 'h1b', h1bFilingDate: '2026-11-02', premiumStartDate: '2026-11-23', ...over });
const o1 = (over: CasePremiumFacts = {}): CasePremiumFacts => ({ caseBasis: 'o1', o1Premium: 'yes', o1FilingDate: '2026-11-23', ...over });
const opt = (over: CasePremiumFacts = {}): CasePremiumFacts => ({ caseBasis: 'opt', optFilingDate: '2026-11-02', premiumStartDate: '2026-11-23', ...over });

describe('which cases can have premium processing (8 CFR 106.4(c))', () => {
  it('an I-140, an O-1, an H-1B, an H-2B and an OPT work permit', () => {
    expect(premiumKindOf({})).toBe('i140');
    expect(premiumKindOf({ caseBasis: 'o1' })).toBe('o1');
    expect(premiumKindOf({ caseType: 'h1b' })).toBe('h1b');
    expect(premiumKindOf({ caseType: 'h2b' })).toBe('h2b');
    expect(premiumKindOf({ caseBasis: 'opt' })).toBe('opt');
  });

  it("never an H-2A, which 106.4(c) doesn't list, nor any other kind the app keeps", () => {
    expect(premiumKindOf({ caseType: 'h2a' })).toBeNull();
    for (const caseBasis of ['family', 'asylum', 'tps', 'daca', 'n400', 'i751'] as const) expect(premiumKindOf({ caseBasis })).toBeNull();
    expect(casePremium({ caseType: 'h2a', premiumStartDate: '2026-11-23' }, '2026-12-01')).toBeNull();
  });

  it("never an EB-4's I-360 or an EB-5's I-526", () => {
    for (const ebCategory of ['EB-4', 'EB-5']) {
      expect(casePremium({ ebCategory, i140PremiumProcessing: true, i140FilingDate: '2026-11-23' }, '2026-12-01')).toBeNull();
      expect(i140PremiumClock({ ebCategory, i140PremiumProcessing: true, i140FilingDate: '2026-11-23' }, '2026-12-01')).toBeNull();
      expect(i140PremiumCounts({ ebCategory, i140PremiumProcessing: true })).toBe(false);
    }
    for (const ebCategory of ['EB-1A', 'EB-1C', 'EB-2-NIW', 'EB-3-other', undefined]) expect(i140PremiumCounts({ ebCategory, i140PremiumProcessing: true })).toBe(true);
    expect(i140PremiumCounts({ ebCategory: 'EB-2' })).toBe(false);
  });
});

describe('the clock each form counts', () => {
  it('an H-1B petition: 15 business days from the I-907', () => {
    expect(casePremium(h1b(), '2026-12-01')).toMatchObject({
      kind: 'h1b', form: 'I-129', from: 'i907',
      clock: { phase: 'running', days: 15, deadline: '2026-12-15' },
    });
  });

  it('an H-2B petition the same', () => {
    expect(casePremium({ caseType: 'h2b', premiumStartDate: '2026-11-23' }, '2026-12-01')).toMatchObject({
      kind: 'h2b', form: 'I-129', clock: { deadline: '2026-12-15' },
    });
  });

  it("an O-1 from its filing, or from the I-907 when premium was asked for later", () => {
    expect(casePremium(o1(), '2026-12-01')).toMatchObject({ kind: 'o1', form: 'I-129', from: 'filing', clock: { deadline: '2026-12-15' } });
    expect(casePremium(o1({ premiumStartDate: '2026-12-14' }), '2026-12-20')).toMatchObject({ from: 'i907', clock: { deadline: '2027-01-07' } });
  });

  it("an OPT work permit: 30 business days from the day USCIS's clock started, across the year's end", () => {
    expect(casePremium(opt(), '2026-12-16')).toMatchObject({ kind: 'opt', form: 'I-765', from: 'clock', clock: { phase: 'running', days: 30, deadline: '2027-01-08' } });
  });

  it("the I-140's as it was", () => {
    expect(casePremium({ i140PremiumProcessing: true, i140ReceiptDate: '2026-11-23' }, '2026-12-01')).toMatchObject({
      kind: 'i140', form: 'I-140', from: 'receipt', clock: { deadline: '2026-12-15' },
    });
    expect(casePremium({ i140PremiumProcessing: true, i140FilingDate: '2026-11-23' }, '2026-12-01')?.from).toBe('filing');
    expect(casePremium({ i140PremiumProcessing: true, i140ReceiptDate: '2026-11-02', i140I907ReceivedDate: '2026-11-23' }, '2026-12-01')).toMatchObject({
      from: 'i907', clock: { deadline: '2026-12-15' },
    });
    // A national interest waiver: 45 (106.4(e)(18)).
    expect(casePremium({ ebCategory: 'EB-2-NIW', i140PremiumProcessing: true, i140ReceiptDate: '2026-11-23' }, '2026-12-01')?.clock.days).toBe(45);
  });
});

describe("no clock on a guess", () => {
  it("none without the day premium began on an H-1B, an H-2B or an OPT: the filing day doesn't start it", () => {
    expect(casePremium(h1b({ premiumStartDate: undefined }), '2026-12-01')).toBeNull();
    expect(casePremium(h1b({ premiumStartDate: '' }), '2026-12-01')).toBeNull();
    expect(casePremium({ caseType: 'h2b', h2PetitionFilingDate: '2026-11-23' }, '2026-12-01')).toBeNull();
    expect(casePremium(opt({ premiumStartDate: undefined }), '2026-12-01')).toBeNull();
  });

  it("none on an O-1 that didn't ask for premium, or that holds no day", () => {
    expect(casePremium(o1({ o1Premium: 'no' }), '2026-12-01')).toBeNull();
    expect(casePremium(o1({ o1Premium: undefined, premiumStartDate: '2026-11-23' }), '2026-12-01')).toBeNull();
    expect(casePremium(o1({ o1FilingDate: undefined }), '2026-12-01')).toBeNull();
  });

  it("none once the case holds something only an approval gives, with no approval day to end the clock on", () => {
    expect(casePremium(o1({ o1ValidUntilDate: '2029-12-01' }), '2027-02-01')).toBeNull();
    expect(casePremium(o1({ o1VisaIssuedDate: '2026-12-20' }), '2027-02-01')).toBeNull();
    expect(casePremium(opt({ optCardReceivedDate: '2026-12-20' }), '2027-02-01')).toBeNull();
    expect(casePremium(opt({ optStartDate: '2027-01-10' }), '2027-02-01')).toBeNull();
    // With the day, the decision ends the clock as it always does.
    expect(casePremium(o1({ o1ValidUntilDate: '2029-12-01', o1ApprovalDate: '2026-12-10' }), '2027-02-01')?.clock).toMatchObject({ phase: 'decided', late: false });
  });
});

describe('what stops it, starts it again and ends it', () => {
  it("a request for evidence stops an H-1B's clock and the answer starts a new whole period (106.4(f)(3))", () => {
    const asked = { form: 'I-129', receivedDate: '2026-12-07' };
    expect(casePremium(h1b({ rfeEntries: [asked] }), '2026-12-20')?.clock).toMatchObject({ phase: 'stopped', stoppedOn: '2026-12-07' });
    expect(casePremium(h1b({ rfeEntries: [{ ...asked, responseSubmittedDate: '2026-12-14' }] }), '2026-12-20')).toMatchObject({
      from: 'answer', clock: { phase: 'running', deadline: '2027-01-07', restarts: 1 },
    });
  });

  it("the O-1's own request does the same", () => {
    expect(casePremium(o1({ o1RfeIssuedDate: '2026-12-07' }), '2026-12-20')?.clock.phase).toBe('stopped');
    expect(casePremium(o1({ o1RfeIssuedDate: '2026-12-07', o1RfeResponseDate: '2026-12-14' }), '2026-12-20')).toMatchObject({ from: 'answer', clock: { deadline: '2027-01-07' } });
  });

  it("a request on another form never touches it", () => {
    const other = { form: 'I-140', receivedDate: '2026-12-07' };
    expect(casePremium(h1b({ rfeEntries: [other] }), '2026-12-08')?.clock.phase).toBe('running');
    expect(casePremium(opt({ rfeEntries: [{ ...other, form: 'I-131' }] }), '2026-12-08')?.clock.phase).toBe('running');
  });

  it("a request answered before premium began was regular processing's; one still open then holds the clock", () => {
    const before = { form: 'I-129', receivedDate: '2026-11-05' };
    expect(casePremium(h1b({ rfeEntries: [{ ...before, responseSubmittedDate: '2026-11-20' }] }), '2026-12-01')?.clock).toMatchObject({ phase: 'running', deadline: '2026-12-15', restarts: 0 });
    expect(casePremium(h1b({ rfeEntries: [before] }), '2026-12-01')?.clock.phase).toBe('stopped');
    expect(casePremium(o1({ premiumStartDate: '2026-12-14', o1RfeIssuedDate: '2026-12-01', o1RfeResponseDate: '2026-12-10' }), '2026-12-20')).toMatchObject({
      from: 'i907', clock: { deadline: '2027-01-07', restarts: 0 },
    });
  });

  it('the fee is owed the day after the last day, and never once USCIS decided in time', () => {
    expect(casePremium(h1b(), '2026-12-15')?.clock).toMatchObject({ phase: 'running', daysLeft: 0 });
    expect(casePremium(h1b(), '2026-12-16')?.clock.phase).toBe('owed');
    expect(casePremium(h1b({ h1bDenialDate: '2026-12-15' }), '2027-01-20')?.clock).toMatchObject({ phase: 'decided' });
    expect(casePremium(h1b({ h1bApprovalDate: '2026-12-15' }), '2027-01-20')?.clock).toMatchObject({ phase: 'decided', late: false });
    expect(casePremium(h1b({ h1bApprovalDate: '2026-12-16' }), '2027-01-20')?.clock).toMatchObject({ phase: 'decided', late: true });
    expect(casePremium(opt({ optDenialDate: '2027-01-04' }), '2027-01-20')?.clock).toMatchObject({ phase: 'decided', late: false });
  });
});

describe('what a list carries for it', () => {
  it("each kind's receipt is its own form's", () => {
    expect((['i140', 'o1', 'h1b', 'h2b', 'opt'] as const).map(premiumReceiptField)).toEqual([
      'i140ReceiptNumber', 'o1ReceiptNumber', 'h1bReceiptNumber', 'h2ReceiptNumber', 'optReceiptNumber',
    ]);
  });

  it("only the fields of the case's own kind that hold a value", () => {
    expect(premiumFieldsOf({ ...o1({ o1RfeIssuedDate: '' }), optApprovalDate: '2026-01-01' })).toEqual({ o1Premium: 'yes', o1FilingDate: '2026-11-23' });
    expect(premiumFieldsOf(h1b())).toEqual({ premiumStartDate: '2026-11-23' });
    expect(premiumFieldsOf({ caseType: 'h2a', premiumStartDate: '2026-11-23' })).toEqual({});
    expect(premiumFieldsOf({ i140PremiumProcessing: true, premiumStartDate: '2026-11-23' })).toEqual({});
  });
});
