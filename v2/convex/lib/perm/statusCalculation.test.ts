import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { calculateAutoStatus, getWaitingPeriod, shownProgress, type StatusCalculationInput } from './statusCalculation';

describe('calculateAutoStatus', () => {
  // Mock date for consistent testing (needed for isEta9089WindowOpen)
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-06-15'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('default state', () => {
    it('returns pwd/working for empty input', () => {
      const result = calculateAutoStatus({});
      expect(result).toEqual({ caseStatus: 'pwd', progressStatus: 'working' });
    });
  });

  describe('PWD stage', () => {
    it('returns pwd/filed when only pwdFilingDate is set', () => {
      const result = calculateAutoStatus({
        pwdFilingDate: '2024-01-15',
      });
      expect(result).toEqual({ caseStatus: 'pwd', progressStatus: 'filed' });
    });

    it('returns recruitment/working when pwdDeterminationDate is set', () => {
      const result = calculateAutoStatus({
        pwdFilingDate: '2024-01-15',
        pwdDeterminationDate: '2024-02-15',
      });
      expect(result).toEqual({ caseStatus: 'recruitment', progressStatus: 'working' });
    });

    it('returns recruitment/working when only pwdDeterminationDate is set (no filing date)', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-02-15',
      });
      expect(result).toEqual({ caseStatus: 'recruitment', progressStatus: 'working' });
    });
  });

  describe('Recruitment stage', () => {
    const baseRecruitmentComplete: StatusCalculationInput = {
      pwdDeterminationDate: '2024-01-15',
      jobOrderStartDate: '2024-01-20',
      jobOrderEndDate: '2024-02-20',
      sundayAdFirstDate: '2024-01-21',
      sundayAdSecondDate: '2024-01-28',
      noticeOfFilingStartDate: '2024-01-20',
      noticeOfFilingEndDate: '2024-02-03',
    };

    // perm_flow.md: recruitment done "becomes Recruitment Waiting period", the 30 days before the ETA 9089 may be
    // filed. It read "Filed" until Dec 1 2026, which nothing had been.
    it('returns recruitment/waiting_period when recruitment complete but window not open yet', () => {
      // Set current time to before window opens (30 days after last recruitment)
      vi.setSystemTime(new Date('2024-02-25')); // Only 5 days after recruitment end

      const result = calculateAutoStatus(baseRecruitmentComplete);
      expect(result).toEqual({ caseStatus: 'recruitment', progressStatus: 'waiting_period' });
    });

    it('returns eta9089/working when recruitment complete and window is open', () => {
      // Set current time to after window opens
      vi.setSystemTime(new Date('2024-04-01')); // More than 30 days after recruitment end

      const result = calculateAutoStatus(baseRecruitmentComplete);
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'working' });
    });
  });

  describe('ETA 9089 stage', () => {
    it('returns eta9089/filed when eta9089FilingDate is set', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        eta9089FilingDate: '2024-03-15',
      });
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'filed' });
    });

    it('returns i140/working when eta9089CertificationDate is set', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        eta9089FilingDate: '2024-03-15',
        eta9089CertificationDate: '2024-05-15',
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'working' });
    });
  });

  describe('I-140 stage', () => {
    it('returns i140/filed when i140FilingDate is set', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'filed' });
    });

    it('returns i140/approved when i140ApprovalDate is set', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
        i140ApprovalDate: '2024-08-15',
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'approved' });
    });

    it('returns closed/approved when i140DenialDate is set', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
        i140DenialDate: '2024-08-15',
      });
      expect(result).toEqual({ caseStatus: 'closed', progressStatus: 'approved' });
    });
  });

  describe('RFI/RFE override', () => {
    it('returns eta9089/rfi_rfe when active RFI exists', () => {
      const result = calculateAutoStatus({
        eta9089FilingDate: '2024-03-15',
        rfiEntries: [
          { receivedDate: '2024-04-01' }, // Active RFI (no response submitted)
        ],
      });
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'rfi_rfe' });
    });

    it('returns eta9089/filed when RFI is responded', () => {
      const result = calculateAutoStatus({
        eta9089FilingDate: '2024-03-15',
        rfiEntries: [
          { receivedDate: '2024-04-01', responseSubmittedDate: '2024-04-15' },
        ],
      });
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'filed' });
    });

    it('returns i140/rfi_rfe when active RFE exists', () => {
      const result = calculateAutoStatus({
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
        rfeEntries: [
          { receivedDate: '2024-07-01' }, // Active RFE
        ],
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'rfi_rfe' });
    });

    it('returns i140/filed when RFE is responded', () => {
      const result = calculateAutoStatus({
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
        rfeEntries: [
          { receivedDate: '2024-07-01', responseSubmittedDate: '2024-07-15' },
        ],
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'filed' });
    });

    it('RFI/RFE override takes priority over approval date', () => {
      // Even if approval date exists, an active RFE should show rfi_rfe status
      const result = calculateAutoStatus({
        i140ApprovalDate: '2024-08-15',
        rfeEntries: [
          { receivedDate: '2024-09-01' }, // Active RFE received after approval (weird but possible)
        ],
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'rfi_rfe' });
    });
  });

  describe('Professional occupation', () => {
    it('includes professional recruitment methods in completion check', () => {
      vi.setSystemTime(new Date('2024-05-01'));

      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        jobOrderStartDate: '2024-01-20',
        jobOrderEndDate: '2024-02-20',
        sundayAdFirstDate: '2024-01-21',
        sundayAdSecondDate: '2024-01-28',
        noticeOfFilingStartDate: '2024-01-20',
        noticeOfFilingEndDate: '2024-02-03',
        isProfessionalOccupation: true,
        additionalRecruitmentMethods: [
          { method: 'Campus Placement', date: '2024-02-01' },
          { method: 'Job Fair', date: '2024-02-05' },
          { method: 'Trade Publication', date: '2024-02-10' },
        ],
      });
      // With 3 professional methods, recruitment should be complete
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'working' });
    });

    it('shows recruitment/working if professional occupation missing required methods', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-01-15',
        jobOrderStartDate: '2024-01-20',
        jobOrderEndDate: '2024-02-20',
        sundayAdFirstDate: '2024-01-21',
        sundayAdSecondDate: '2024-01-28',
        noticeOfFilingStartDate: '2024-01-20',
        noticeOfFilingEndDate: '2024-02-03',
        isProfessionalOccupation: true,
        additionalRecruitmentMethods: [
          { method: 'Campus Placement', date: '2024-02-01' },
          // Only 1 method, need 3 for professional occupation
        ],
      });
      // Incomplete professional recruitment
      expect(result).toEqual({ caseStatus: 'recruitment', progressStatus: 'working' });
    });
  });

  describe('priority order', () => {
    it('I-140 approval takes priority over all dates except RFE', () => {
      const result = calculateAutoStatus({
        pwdFilingDate: '2024-01-15',
        pwdDeterminationDate: '2024-02-15',
        eta9089FilingDate: '2024-03-15',
        eta9089CertificationDate: '2024-05-15',
        i140FilingDate: '2024-06-01',
        i140ApprovalDate: '2024-08-15',
      });
      expect(result).toEqual({ caseStatus: 'i140', progressStatus: 'approved' });
    });

    it('eta9089 filing takes priority over pwd determination', () => {
      const result = calculateAutoStatus({
        pwdDeterminationDate: '2024-02-15',
        eta9089FilingDate: '2024-03-15',
      });
      expect(result).toEqual({ caseStatus: 'eta9089', progressStatus: 'filed' });
    });

    it('pwd determination takes priority over pwd filing', () => {
      const result = calculateAutoStatus({
        pwdFilingDate: '2024-01-15',
        pwdDeterminationDate: '2024-02-15',
      });
      expect(result).toEqual({ caseStatus: 'recruitment', progressStatus: 'working' });
    });
  });

  describe('edge cases', () => {
    it('handles null values gracefully', () => {
      const result = calculateAutoStatus({
        pwdFilingDate: null,
        pwdDeterminationDate: null,
      });
      expect(result).toEqual({ caseStatus: 'pwd', progressStatus: 'working' });
    });

    it('handles empty arrays gracefully', () => {
      const result = calculateAutoStatus({
        rfiEntries: [],
        rfeEntries: [],
        additionalRecruitmentMethods: [],
      });
      expect(result).toEqual({ caseStatus: 'pwd', progressStatus: 'working' });
    });
  });
});

// The 30-day quiet period after the last recruitment step (20 CFR 656.17(e)): the day filing opens and the days left.
describe('getWaitingPeriod', () => {
  // The last step is the job order's end, Feb 20 2024, so filing opens Mar 21 2024.
  const done: StatusCalculationInput = {
    pwdDeterminationDate: '2024-01-15',
    jobOrderStartDate: '2024-01-20',
    jobOrderEndDate: '2024-02-20',
    sundayAdFirstDate: '2024-01-21',
    sundayAdSecondDate: '2024-01-28',
    noticeOfFilingStartDate: '2024-01-20',
    noticeOfFilingEndDate: '2024-02-03',
  };

  it('counts the days left until filing opens', () => {
    expect(getWaitingPeriod(done, '2024-02-25')).toEqual({ opensOn: '2024-03-21', daysLeft: 25 });
    expect(getWaitingPeriod(done, '2024-03-20')).toEqual({ opensOn: '2024-03-21', daysLeft: 1 });
  });

  it('is over on the day filing opens', () => {
    expect(getWaitingPeriod(done, '2024-03-21')).toBeNull();
    expect(getWaitingPeriod(done, '2024-04-01')).toBeNull();
  });

  it('has not begun while a step is missing, and is over once the ETA 9089 is filed', () => {
    expect(getWaitingPeriod({ ...done, sundayAdSecondDate: undefined }, '2024-02-25')).toBeNull();
    expect(getWaitingPeriod({ ...done, eta9089FilingDate: '2024-02-24' }, '2024-02-25')).toBeNull();
  });

  it('agrees with the stage on the day it ends', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-03-21T12:00:00Z'));
    try {
      expect(calculateAutoStatus(done)).toEqual({ caseStatus: 'eta9089', progressStatus: 'working' });
      vi.setSystemTime(new Date('2024-03-20T12:00:00Z'));
      expect(calculateAutoStatus(done)).toEqual({ caseStatus: 'recruitment', progressStatus: 'waiting_period' });
    } finally {
      vi.useRealTimers();
    }
  });
});

// What a case shows for its progress today: the waiting period with its days left, even for a case that stored "filed"
// there before Dec 1 2026; anything else as stored.
describe('shownProgress', () => {
  const done: StatusCalculationInput = {
    pwdDeterminationDate: '2024-01-15',
    jobOrderStartDate: '2024-01-20',
    jobOrderEndDate: '2024-02-20',
    sundayAdFirstDate: '2024-01-21',
    sundayAdSecondDate: '2024-01-28',
    noticeOfFilingStartDate: '2024-01-20',
    noticeOfFilingEndDate: '2024-02-03',
  };

  it('shows the waiting period and its days left at recruitment, stored as waiting or as the old filed', () => {
    for (const progressStatus of ['waiting_period', 'filed'] as const) {
      expect(shownProgress({ ...done, caseStatus: 'recruitment', progressStatus }, '2024-02-25')).toEqual({
        progressStatus: 'waiting_period',
        waitingDaysLeft: 25,
      });
    }
  });

  it('shows the stored progress anywhere else', () => {
    expect(shownProgress({ ...done, caseStatus: 'recruitment', progressStatus: 'working' }, '2024-02-25')).toEqual({ progressStatus: 'working' });
    expect(shownProgress({ ...done, caseStatus: 'eta9089', progressStatus: 'filed' }, '2024-02-25')).toEqual({ progressStatus: 'filed' });
    expect(shownProgress({ ...done, caseStatus: 'recruitment', progressStatus: 'filed' }, '2024-04-01')).toEqual({ progressStatus: 'filed' });
  });
});
