import { parseISO, isBefore, isAfter, getDay, differenceInCalendarDays, isValid, format } from 'date-fns';
import type { ValidationResult, ValidationIssue, CaseData } from '../types';
import { createValidationResult } from '../types';
import { countBusinessDays } from '../dates/businessDays';
import { lastStepToBegin } from '../dates/filingWindow';
import { methodFirstDay, pwdStepLimit } from '../dates/pwdValidity';
import { calculateStepDeadlineUnderPwd } from '../calculators/recruitment';
import {
  JOB_ORDER_MIN_DAYS,
  NOTICE_MIN_BUSINESS_DAYS,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
} from '../constants';
import { adOnSunday, adWords, secondAdInJournal } from '../recruitment/adChoices';
import { DATE_RANGE_METHODS, SUB_ENTRY_METHODS } from '../recruitment/methodCategories';
import { inWords } from '../utils/validation';

/**
 * Input data for recruitment validation.
 * Derived from CaseData to prevent type drift.
 */
export type RecruitmentValidationInput = Pick<
  CaseData,
  | 'sunday_ad_first_date'
  | 'sunday_ad_second_date'
  | 'job_order_start_date'
  | 'job_order_end_date'
  | 'notice_of_filing_start_date'
  | 'notice_of_filing_end_date'
  | 'sunday_ad_second_in_journal'
  | 'no_sunday_paper'
> & {
  is_professional_occupation?: boolean;
  previous_job_order_end_date?: string | null; // For V-REC-12 extend-only validation
  previous_notice_of_filing_end_date?: string | null; // For V-REC-11 extend-only validation
};

/**
 * Validate recruitment dates according to PERM regulations.
 *
 * Rules enforced:
 * - V-REC-01: First newspaper ad must be on a Sunday, unless the area has no Sunday paper (adChoices.ts)
 * - V-REC-02: Second newspaper ad must be on a Sunday, unless that, or it's a professional journal ad
 * - V-REC-03: Second newspaper ad must be after first, unless it's a professional journal ad
 * - V-REC-04: Job order end must be after start
 * - V-REC-05: Job order must be at least 30 days
 * - V-REC-06: Notice end must be after start
 * - V-REC-07: Notice must be at least 10 business days
 * - V-REC-08: If notice start provided, notice end required
 * - V-REC-09: If notice end provided, notice start required
 * - V-REC-10: Warning if notice period less than 10 business days but > 0
 * - V-REC-11: Extend-only: Notice end can only extend
 * - V-REC-12: Extend-only: Job order end can only extend
 *
 * @param input - Recruitment dates to validate
 * @returns Validation result with errors and warnings
 */
export function validateRecruitment(
  input: RecruitmentValidationInput
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const {
    sunday_ad_first_date,
    sunday_ad_second_date,
    job_order_start_date,
    job_order_end_date,
    notice_of_filing_start_date,
    notice_of_filing_end_date,
    previous_job_order_end_date,
    previous_notice_of_filing_end_date,
  } = input;

  const ads = {
    isProfessionalOccupation: input.is_professional_occupation,
    sundayAdSecondInJournal: input.sunday_ad_second_in_journal,
    noSundayPaper: input.no_sunday_paper,
  };
  const journal = secondAdInJournal(ads);

  // V-REC-01: First newspaper ad's day
  if (sunday_ad_first_date) {
    const date = parseISO(sunday_ad_first_date);
    if (!isValid(date)) {
      errors.push({
        ruleId: 'V-REC-01',
        severity: 'error',
        field: 'sunday_ad_first_date',
        message: `Invalid date format: ${sunday_ad_first_date}`,
      });
    } else if (adOnSunday('first', ads) && getDay(date) !== 0) {
      errors.push({
        ruleId: 'V-REC-01',
        severity: 'error',
        field: 'sunday_ad_first_date',
        message:
          'First Sunday newspaper ad must be on a Sunday (20 CFR § 656.17(e)(1)(i))',
        regulation: '20 CFR § 656.17(e)(1)(i)',
      });
    }
  }

  // V-REC-02: Second ad's day; a professional journal comes out on any day
  if (sunday_ad_second_date) {
    const date = parseISO(sunday_ad_second_date);
    if (!isValid(date)) {
      errors.push({
        ruleId: 'V-REC-02',
        severity: 'error',
        field: 'sunday_ad_second_date',
        message: `Invalid date format: ${sunday_ad_second_date}`,
      });
    } else if (adOnSunday('second', ads) && getDay(date) !== 0) {
      errors.push({
        ruleId: 'V-REC-02',
        severity: 'error',
        field: 'sunday_ad_second_date',
        message:
          'Second Sunday newspaper ad must be on a Sunday (20 CFR § 656.17(e)(1)(i))',
        regulation: '20 CFR § 656.17(e)(1)(i)',
      });
    }
  }

  // V-REC-03: Second Sunday ad must be after first; the rule sets no order for a journal ad
  if (!journal && sunday_ad_first_date && sunday_ad_second_date) {
    const first = parseISO(sunday_ad_first_date);
    const second = parseISO(sunday_ad_second_date);

    // Skip if dates are invalid (already caught above)
    if (isValid(first) && isValid(second) && !isAfter(second, first)) {
      errors.push({
        ruleId: 'V-REC-03',
        severity: 'error',
        field: 'sunday_ad_second_date',
        message: `${adWords('Second Sunday ad must be after first Sunday ad', ads)} (20 CFR § 656.17(e)(1)(i))`,
        regulation: '20 CFR § 656.17(e)(1)(i)',
      });
    }
  }

  // V-REC-04: Job order end must be after start
  if (job_order_start_date && job_order_end_date) {
    const start = parseISO(job_order_start_date);
    const end = parseISO(job_order_end_date);

    if (!isValid(start)) {
      errors.push({
        ruleId: 'V-REC-04',
        severity: 'error',
        field: 'job_order_start_date',
        message: `Invalid date format: ${job_order_start_date}`,
      });
    } else if (!isValid(end)) {
      errors.push({
        ruleId: 'V-REC-04',
        severity: 'error',
        field: 'job_order_end_date',
        message: `Invalid date format: ${job_order_end_date}`,
      });
    } else if (!isAfter(end, start)) {
      errors.push({
        ruleId: 'V-REC-04',
        severity: 'error',
        field: 'job_order_end_date',
        message:
          'Job order end date must be after start date (20 CFR § 656.17(e)(1)(i)(A))',
        regulation: '20 CFR § 656.17(e)(1)(i)(A)',
      });
    }
  }

  // V-REC-05: Job order must be at least 30 calendar days (inclusive — posting date = day 1)
  if (job_order_start_date && job_order_end_date) {
    const start = parseISO(job_order_start_date);
    const end = parseISO(job_order_end_date);

    // Skip if dates are invalid (already caught above)
    if (isValid(start) && isValid(end)) {
      // Use differenceInCalendarDays (DST-safe) + 1 for inclusive counting
      const inclusiveDays = differenceInCalendarDays(end, start) + 1;

      if (inclusiveDays < JOB_ORDER_MIN_DAYS) {
        errors.push({
          ruleId: 'V-REC-05',
          severity: 'error',
          field: 'job_order_end_date',
          message: `Job order must be at least ${JOB_ORDER_MIN_DAYS} calendar days. Current duration: ${inclusiveDays} days (20 CFR § 656.17(e)(1)(i)(A))`,
          regulation: '20 CFR § 656.17(e)(1)(i)(A)',
        });
      }
    }
  }

  // V-REC-06: Notice end must be after start
  if (notice_of_filing_start_date && notice_of_filing_end_date) {
    const start = parseISO(notice_of_filing_start_date);
    const end = parseISO(notice_of_filing_end_date);

    if (!isValid(start)) {
      errors.push({
        ruleId: 'V-REC-06',
        severity: 'error',
        field: 'notice_of_filing_start_date',
        message: `Invalid date format: ${notice_of_filing_start_date}`,
      });
    } else if (!isValid(end)) {
      errors.push({
        ruleId: 'V-REC-06',
        severity: 'error',
        field: 'notice_of_filing_end_date',
        message: `Invalid date format: ${notice_of_filing_end_date}`,
      });
    } else if (!isAfter(end, start)) {
      errors.push({
        ruleId: 'V-REC-06',
        severity: 'error',
        field: 'notice_of_filing_end_date',
        message:
          'Notice of filing end date must be after start date (20 CFR § 656.10(d))',
        regulation: '20 CFR § 656.10(d)',
      });
    }
  }

  // V-REC-07: Notice must be at least 10 business days
  if (notice_of_filing_start_date && notice_of_filing_end_date) {
    const businessDays = countBusinessDays(
      notice_of_filing_start_date,
      notice_of_filing_end_date
    );

    if (businessDays < NOTICE_MIN_BUSINESS_DAYS) {
      errors.push({
        ruleId: 'V-REC-07',
        severity: 'error',
        field: 'notice_of_filing_end_date',
        message: `Notice of filing must be posted for at least ${NOTICE_MIN_BUSINESS_DAYS} business days. Current: ${businessDays} business days (20 CFR § 656.10(d)(1)(ii))`,
        regulation: '20 CFR § 656.10(d)(1)(ii)',
      });
    }
  }

  // V-REC-08: If notice start provided, notice end required
  if (notice_of_filing_start_date && !notice_of_filing_end_date) {
    errors.push({
      ruleId: 'V-REC-08',
      severity: 'error',
      field: 'notice_of_filing_end_date',
      message:
        'The last day of the notice is required once the first day is in',
    });
  }

  // V-REC-09: If notice end provided, notice start required
  if (!notice_of_filing_start_date && notice_of_filing_end_date) {
    errors.push({
      ruleId: 'V-REC-09',
      severity: 'error',
      field: 'notice_of_filing_start_date',
      message:
        'The first day of the notice is required once the last day is in',
    });
  }

  // V-REC-10: Warning if notice period less than 10 business days but > 0
  if (notice_of_filing_start_date && notice_of_filing_end_date) {
    const businessDays = countBusinessDays(
      notice_of_filing_start_date,
      notice_of_filing_end_date
    );

    if (businessDays > 0 && businessDays < NOTICE_MIN_BUSINESS_DAYS) {
      warnings.push({
        ruleId: 'V-REC-10',
        severity: 'warning',
        field: 'notice_of_filing_end_date',
        message: `Notice of filing period is ${businessDays} business days. Minimum required: ${NOTICE_MIN_BUSINESS_DAYS} business days (20 CFR § 656.10(d)(1)(ii))`,
        regulation: '20 CFR § 656.10(d)(1)(ii)',
      });
    }
  }

  // V-REC-11: Extend-only: Notice end can only extend
  if (
    previous_notice_of_filing_end_date &&
    notice_of_filing_end_date &&
    previous_notice_of_filing_end_date !== notice_of_filing_end_date
  ) {
    const previous = parseISO(previous_notice_of_filing_end_date);
    const current = parseISO(notice_of_filing_end_date);

    if (isBefore(current, previous)) {
      errors.push({
        ruleId: 'V-REC-11',
        severity: 'error',
        field: 'notice_of_filing_end_date',
        message: `Notice of filing end date can only be extended, not shortened. Previous: ${inWords(previous_notice_of_filing_end_date)}, Current: ${inWords(notice_of_filing_end_date)}`,
      });
    }
  }

  // V-REC-12: Extend-only: Job order end can only extend
  if (
    previous_job_order_end_date &&
    job_order_end_date &&
    previous_job_order_end_date !== job_order_end_date
  ) {
    const previous = parseISO(previous_job_order_end_date);
    const current = parseISO(job_order_end_date);

    if (isBefore(current, previous)) {
      errors.push({
        ruleId: 'V-REC-12',
        severity: 'error',
        field: 'job_order_end_date',
        message: `Job order end date can only be extended, not shortened. Previous: ${inWords(previous_job_order_end_date)}, Current: ${inWords(job_order_end_date)}`,
      });
    }
  }

  return createValidationResult(errors, warnings);
}

/**
 * Input for professional method-level date validation (Feature 006).
 */
export interface ProfessionalMethodsInput {
  pwdDeterminationDate?: string | null;
  pwdExpirationDate?: string | null;
  firstRecruitmentDate?: string | null;
  /**
   * The first 20 CFR 656.17(e) step, the Notice of Filing left out
   * (getFirstRecruitmentStepForPwd). Missing, firstRecruitmentDate stands in,
   * the stricter reading.
   */
  firstPwdStep?: string | null;
  methods: Array<{
    method: string;
    date: string;
    startDate?: string;
    endDate?: string;
    subEntries?: Array<{ date: string; description?: string }>;
  }>;
}

/**
 * Validate professional recruitment method-level dates (V-PROF rules).
 *
 * Per 20 CFR 656.17(e)(1)(ii), one additional method, the last to begin (lastStepToBegin), may fall wholly inside the
 * 30 days before filing: first+180 is its only limit. Every other one has to begin by first+150, and may still run to
 * first+180. The PWD caps both only while it still limits the case (dates/pwdValidity.ts): pwd-30 to begin by and pwd
 * to end by, or the expiry itself before recruitment begins.
 *
 * Rules enforced:
 * - V-PROF-01: Date range start must be after PWD determination date
 * - V-PROF-02: Date range start cannot be after end date
 * - V-PROF-03: Date range start and end must be within the days each has
 * - V-PROF-04: Date range end cannot be before start (same as V-PROF-02)
 * - V-PROF-05: Sub-entries' first date and the rest must be within the days each has
 *
 * @param input - Professional methods with dates to validate
 * @returns Validation result with errors and warnings
 */
export function validateProfessionalMethods(
  input: ProfessionalMethodsInput
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const { pwdDeterminationDate, pwdExpirationDate, firstRecruitmentDate, methods } = input;

  const limit = pwdStepLimit({
    pwdDeterminationDate,
    pwdExpirationDate,
    firstPwdStep: input.firstPwdStep ?? firstRecruitmentDate,
  });
  const first = firstRecruitmentDate || undefined;
  const asDate = (d: string | undefined) => (d && isValid(parseISO(d)) ? parseISO(d) : null);

  // Normal max: first+150, held 30 days before the PWD while it limits the case
  const normalMaxDate = asDate(
    calculateStepDeadlineUnderPwd(first, limit, {
      daysFromRecruitment: RECRUITMENT_WINDOW_DAYS,
      daysBeforePwd: PWD_RECRUITMENT_BUFFER_DAYS,
      isSunday: false,
    }).date,
  );

  // Special max: first+180, held to the PWD itself while it limits the case
  const specialMaxDate = asDate(
    calculateStepDeadlineUnderPwd(first, limit, {
      daysFromRecruitment: FILING_WINDOW_CLOSE_DAYS,
      daysBeforePwd: 0,
      isSunday: false,
    }).date,
  );

  const lastToBegin = lastStepToBegin(methods);
  const pwdDetDate = pwdDeterminationDate ? parseISO(pwdDeterminationDate) : null;

  // Validate each method
  methods.forEach((method, index) => {
    // The day this one has to begin by; any of them may run to specialMaxDate.
    const beginBy = index === lastToBegin ? specialMaxDate : normalMaxDate;
    const tooLate = (date: string, begins: boolean): string | null => {
      const day = parseISO(date);
      if (!isValid(day)) return null;
      if (specialMaxDate && isAfter(day, specialMaxDate)) return `on or before ${inWords(format(specialMaxDate, 'yyyy-MM-dd'))} (extended deadline)`;
      return begins && beginBy && isAfter(day, beginBy) ? `on or before ${inWords(format(beginBy, 'yyyy-MM-dd'))} (recruitment window closes)` : null;
    };

    // Only validate date-range and sub-entry methods
    const isDateRange = (DATE_RANGE_METHODS as readonly string[]).includes(method.method);
    const isSubEntry = (SUB_ENTRY_METHODS as readonly string[]).includes(method.method);

    if (!isDateRange && !isSubEntry) {
      return; // Single-date methods are validated by existing validators
    }

    // DATE-RANGE METHOD VALIDATION
    if (isDateRange) {
      const { startDate, endDate } = method;

      // V-PROF-01: startDate must be after PWDDD
      if (startDate && pwdDetDate && isValid(pwdDetDate)) {
        const start = parseISO(startDate);
        if (isValid(start) && !isAfter(start, pwdDetDate)) {
          errors.push({
            ruleId: 'V-PROF-01',
            severity: 'error',
            field: `additionalRecruitmentMethods.${index}.startDate`,
            message: `Method start date must be after PWD determination date (${inWords(pwdDeterminationDate)})`,
          });
        }
      }

      // V-PROF-02: startDate must not be after endDate (covers V-PROF-04 from endDate perspective)
      if (startDate && endDate) {
        const start = parseISO(startDate);
        const end = parseISO(endDate);
        if (isValid(start) && isValid(end) && isAfter(start, end)) {
          errors.push({
            ruleId: 'V-PROF-02',
            severity: 'error',
            field: `additionalRecruitmentMethods.${index}.endDate`,
            message: 'Method end date must be on or after start date',
          });
        }
      }

      // V-PROF-03: the first day must be within the days to begin, and the last within the days to end
      for (const [part, date] of [['startDate', startDate], ['endDate', endDate]] as const) {
        // An end with no start stands for the whole step.
        const late = date ? tooLate(date, part === 'startDate' || !startDate) : null;
        if (late) {
          errors.push({
            ruleId: 'V-PROF-03',
            severity: 'error',
            field: `additionalRecruitmentMethods.${index}.${part}`,
            message: `Method ${part === 'startDate' ? 'start' : 'end'} date must be ${late}`,
          });
        }
      }
    }

    // SUB-ENTRY METHOD VALIDATION
    if (isSubEntry && method.subEntries) {
      const firstDay = methodFirstDay(method);
      method.subEntries.forEach((entry, subIndex) => {
        const entryDate = parseISO(entry.date);
        if (!isValid(entryDate)) return;

        // V-PROF-05: sub-entry date must be after PWDDD
        if (pwdDetDate && isValid(pwdDetDate) && !isAfter(entryDate, pwdDetDate)) {
          errors.push({
            ruleId: 'V-PROF-05',
            severity: 'error',
            field: `additionalRecruitmentMethods.${index}.subEntries.${subIndex}.date`,
            message: `Entry date must be after PWD determination date (${inWords(pwdDeterminationDate)})`,
          });
        }

        // V-PROF-05: the first of them must be within the days to begin, and the rest within the days to end
        const late = tooLate(entry.date, entry.date === firstDay);
        if (late) {
          errors.push({
            ruleId: 'V-PROF-05',
            severity: 'error',
            field: `additionalRecruitmentMethods.${index}.subEntries.${subIndex}.date`,
            message: `Entry date must be ${late}`,
          });
        }
      });
    }
  });

  return createValidationResult(errors, warnings);
}
