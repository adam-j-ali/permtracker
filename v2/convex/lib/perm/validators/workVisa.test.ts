import { describe, expect, it } from 'vitest';
import { validateWorkVisa } from './workVisa';

const ids = (dates: Record<string, string>, today = '2026-12-14') =>
  validateWorkVisa(dates, today).errors.map((e) => `${e.ruleId}:${e.field}`);

describe('validateWorkVisa', () => {
  it('refuses a day that is not on the calendar, and a decision dated after today', () => {
    expect(ids({ lcaFilingDate: '2026-02-30' })).toEqual(['V-WV-02:lcaFilingDate']);
    expect(ids({ h1bFilingDate: '2026-12-01', h1bApprovalDate: '2026-12-20' })).toEqual(['V-WV-03:h1bApprovalDate']);
    // A start or a date of need may lie ahead: those are planned.
    expect(ids({ h1bStartDate: '2027-10-01', h2DateOfNeed: '2027-04-01' })).toEqual([]);
  });

  it('keeps the LCA and the H-1B petition in order', () => {
    expect(ids({ lcaFilingDate: '2026-03-10', lcaCertificationDate: '2026-03-05' })).toEqual(['V-WV-04:lcaCertificationDate']);
    expect(ids({ lcaStartDate: '2026-10-01', lcaEndDate: '2026-09-30' })).toEqual(['V-WV-04:lcaEndDate']);
    // The petition is filed with a certified LCA (8 CFR 214.2(h)(4)(i)(B)(1)).
    expect(ids({ lcaCertificationDate: '2026-03-20', h1bFilingDate: '2026-03-15' })).toEqual(['V-WV-04:h1bFilingDate']);
    expect(ids({ h1bFilingDate: '2026-04-01', h1bApprovalDate: '2026-03-31' })).toEqual(['V-WV-04:h1bApprovalDate']);
    expect(ids({ h1bFilingDate: '2026-04-01', h1bDenialDate: '2026-03-31' })).toEqual(['V-WV-04:h1bDenialDate']);
    expect(ids({ h1bFilingDate: '2026-04-01', h1bDenialDate: '2026-04-01' })).toEqual([]);
    expect(ids({ h1bDenialDate: '2099-04-01' })).toEqual(['V-WV-03:h1bDenialDate']);
    expect(ids({ h1bStartDate: '2026-10-01', h1bEndDate: '2026-09-01' })).toEqual(['V-WV-04:h1bEndDate']);
    // The same day is allowed throughout.
    expect(
      ids({ lcaFilingDate: '2026-03-10', lcaCertificationDate: '2026-03-10', h1bFilingDate: '2026-03-10', h1bApprovalDate: '2026-03-10' }),
    ).toEqual([]);
  });

  it('keeps an H-2 case in order: job order, application, certification, petition, approval, and the season', () => {
    expect(ids({ h2ApplicationDate: '2026-01-10', h2JobOrderDate: '2026-01-15' })).toEqual(['V-WV-04:h2ApplicationDate']);
    expect(ids({ h2ApplicationDate: '2026-01-10', h2CertificationDate: '2026-01-05' })).toEqual(['V-WV-04:h2CertificationDate']);
    expect(ids({ h2CertificationDate: '2026-02-01', h2PetitionFilingDate: '2026-01-25' })).toEqual(['V-WV-04:h2PetitionFilingDate']);
    expect(ids({ h2PetitionFilingDate: '2026-02-05', h2PetitionApprovalDate: '2026-02-01' })).toEqual(['V-WV-04:h2PetitionApprovalDate']);
    expect(ids({ h2DateOfNeed: '2026-04-01', h2EndDate: '2026-03-01' })).toEqual(['V-WV-04:h2EndDate']);
    // A step left blank doesn't let a later date through: the certification still can't predate the job order.
    expect(ids({ h2JobOrderDate: '2026-01-10', h2CertificationDate: '2026-01-05' })).toEqual(['V-WV-04:h2CertificationDate']);
  });
});
