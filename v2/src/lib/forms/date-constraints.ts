/**
 * Date Constraints for PERM Case Forms
 *
 * Calculates min/max date constraints for form fields based on PERM workflow rules.
 * Used to grey out invalid dates in date pickers.
 *
 * Rules are derived from perm_flow.md and 20 CFR § 656.40.
 *
 * KEY DEADLINES (accounting for 30-day waiting period before ETA 9089):
 * - Notice of Filing: 10 business days before day 150 after first recruitment
 * - Job Order START: 120 days after first recruitment
 * - 1st Sunday Ad: Last Sunday <= 143 days after first recruitment
 * - 2nd Sunday Ad: Last Sunday <= 150 days after first recruitment
 * - Additional Recruitment: 150 days after first recruitment
 *
 * The PWD (20 CFR 656.40(c), convex/lib/perm/dates/pwdValidity.ts): before
 * recruitment begins, the step that begins it must start by the expiry. Once it
 * has begun inside the PWD's validity the expiry caps nothing. Begun before the
 * determination (or with no determination date) the old buffers hold:
 * 60 days before the expiry for the job order, 37 for the first ad, 30 for the rest (the notice of filing ends by then).
 */

import { easternDay } from "@convex/lib/time";
import { auditLetterDue } from "@convex/lib/perm/deadlines/auditAnswer";
import { LATER_DECISION_FIELDS, laterDecisionFrom } from "@convex/lib/laterDecisions";
import { GREEN_CARD_DATE_FIELDS, I130_DATE_FIELDS, validatorFieldName } from "@convex/lib/perm/greenCard";
import { latestDayFor } from "@convex/lib/perm/validators/dates";
import { earliestGreenCardDays, type GreenCardValidationInput } from "@convex/lib/perm/validators/greenCard";
import { addDays, subDays, format, parseISO } from "date-fns";
import type { CaseFormData } from "./case-form-schema";
import {
  needsLaborCertification,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  getMethodLatestDate,
  isRecruitmentComplete,
  calculateStepDeadlineUnderPwd,
  stepDeadlineConfigFor,
  secondAdInJournal,
  type SecondAdChoice,
  pwdStepLimitFromCase,
  pwdFilingLimitFromCase,
  type PwdStepLimit,
  STEP_DEADLINE_CONFIGS,
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  NOTICE_MIN_BUSINESS_DAYS,
  JOB_ORDER_MIN_DAYS,
  SUNDAY_ADS_MIN_GAP_DAYS,
  calculateJobOrderEnd,
  subtractBusinessDays,
  calculateI140FilingDeadline,
  calculateDenialReviewDeadline,
  calculateBalcaRequestDeadline,
} from "../perm";

// Re-export for consumers that import from here
export { isRecruitmentComplete };

// ============================================================================
// Date Utilities
// ============================================================================

/** Get today's date as ISO string (YYYY-MM-DD) */
function today(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** Safely parse an ISO date string, returning null on failure */
function safeParseISO(dateStr: string | undefined | null): Date | null {
  if (!dateStr) return null;
  const parsed = parseISO(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/** Format a date string for display (e.g., "Jan 15, 2025") */
export function formatDateForDisplay(dateStr: string): string {
  const parsed = safeParseISO(dateStr);
  return parsed ? format(parsed, "MMM d, yyyy") : dateStr;
}

/** Add days to a date string and return ISO format */
function addDaysToDateStr(dateStr: string, days: number): string {
  return format(addDays(new Date(dateStr + "T00:00:00"), days), "yyyy-MM-dd");
}

/** Subtract days from a date string and return ISO format */
function subDaysFromDateStr(dateStr: string, days: number): string {
  return format(subDays(new Date(dateStr + "T00:00:00"), days), "yyyy-MM-dd");
}

/**
 * Calculate the FIRST recruitment start date (earliest of any recruitment step)
 * Used throughout for 180-day filing window and recruitment deadline calculations
 *
 * Wraps canonical getFirstRecruitmentDate() from lib/perm.
 */
export function getFirstRecruitmentStartDate(values: Partial<CaseFormData>): string | undefined {
  return getFirstRecruitmentDate(values);
}

/**
 * Get the last Sunday on or before a given date string
 * Used for Sunday ad deadline calculations
 */

type LimitedBy = 'recruitment' | 'pwd' | 'pwd-begin' | undefined;

/** The hint every step shares when recruitment hasn't begun yet. */
const BEGIN_BY_PWD = 'recruitment has to begin by the PWD expiration';

/** The last day a rule leaves for a step, and which rule it is. */
interface StepDeadline {
  maxDate: string | undefined;
  limitingFactor: LimitedBy;
  hint: string;
}

type OwnWhy = Record<NonNullable<LimitedBy>, string>;

const STEP_WHY: OwnWhy = {
  recruitment: `so the steps and the ${FILING_WINDOW_WAIT_DAYS}-day wait still fit in the ${FILING_WINDOW_CLOSE_DAYS} days from the first step`,
  pwd: `so the steps and the ${FILING_WINDOW_WAIT_DAYS}-day wait still fit before your wage determination ends`,
  'pwd-begin': 'so the first step begins before your wage determination ends',
};

/** Why a step's last day is the last, in the words of a person's own case: a case manager's are each deadline's `hint`. */
const OWN_WHY: Record<'step' | 'notice' | 'lastExtraStep', OwnWhy> = {
  step: STEP_WHY,
  notice: { ...STEP_WHY, 'pwd-begin': `so its ${NOTICE_MIN_BUSINESS_DAYS} business days fit before your wage determination ends` },
  // One extra step may still run while the wait does (20 CFR 656.17(e)(1)(ii)).
  lastExtraStep: {
    ...STEP_WHY,
    recruitment: 'the last day to file: one extra step can run into the wait',
    pwd: 'when your wage determination ends: one extra step can run into the wait',
  },
};

/** A step's last day as its box's own limit, with the reason a person reads beside it. */
function lastDay({ maxDate, limitingFactor }: StepDeadline, of: keyof typeof OWN_WHY = 'step'): Pick<DateConstraint, 'max' | 'why'> {
  return { max: maxDate, why: limitingFactor && OWN_WHY[of][limitingFactor] };
}

/**
 * Calculate recruitment field deadline based on perm_flow.md rules
 *
 * @param field - The recruitment field name
 * @param firstRecruitmentDate - Earliest recruitment start date
 * @param pwdLimit - What the PWD holds steps to (pwdStepLimitFromCase)
 * @returns { maxDate, limitingFactor } - The calculated max date and which constraint is limiting
 */
export function getRecruitmentFieldDeadline(
  field: string,
  firstRecruitmentDate: string | undefined,
  pwdLimit: PwdStepLimit,
  ads: SecondAdChoice = {}
): StepDeadline {
  // Map form field names to step config from central STEP_DEADLINE_CONFIGS
  // [0]=job_order, [1]=notice_of_filing, [2]=first_sunday_ad, [3]=second_sunday_ad
  const fieldToConfig: Record<string, { daysFromRecruitment: number; daysBeforePwd: number; isSunday: boolean }> = {
    jobOrderStartDate: STEP_DEADLINE_CONFIGS[0]!,
    sundayAdFirstDate: stepDeadlineConfigFor(STEP_DEADLINE_CONFIGS[2]!, ads),
    sundayAdSecondDate: stepDeadlineConfigFor(STEP_DEADLINE_CONFIGS[3]!, ads),
    // Additional recruitment uses same window as NOF (first+150 / pwd-30)
    additionalRecruitmentStartDate: STEP_DEADLINE_CONFIGS[1]!,
    additionalRecruitmentEndDate: STEP_DEADLINE_CONFIGS[1]!,
  };

  const config = fieldToConfig[field];
  if (!config) {
    return { maxDate: undefined, limitingFactor: undefined, hint: '' };
  }

  const { date: maxDate, limitedBy: limitingFactor } = calculateStepDeadlineUnderPwd(
    firstRecruitmentDate,
    pwdLimit,
    config,
  );

  // Field-specific reasons explaining WHY the deadline is what it is
  const fieldReasons: Record<string, { recruitment: string; pwd: string }> = {
    jobOrderStartDate: {
      recruitment: 'must be posted 30 days before the recruitment deadline',
      pwd: `so its ${JOB_ORDER_MIN_DAYS} days and the ${FILING_WINDOW_WAIT_DAYS}-day quiet period both end before the PWD expires`,
    },
    sundayAdFirstDate: {
      recruitment: `so the second ad, ${SUNDAY_ADS_MIN_GAP_DAYS} days later, still makes the recruitment deadline`,
      pwd: `so the second ad, ${SUNDAY_ADS_MIN_GAP_DAYS} days later, and the ${FILING_WINDOW_WAIT_DAYS}-day quiet period both end before the PWD expires`,
    },
    sundayAdSecondDate: {
      recruitment: 'the recruitment deadline',
      pwd: '30 days before the PWD expires',
    },
    additionalRecruitmentStartDate: {
      recruitment: 'the recruitment deadline',
      pwd: '30 days before the PWD expires',
    },
    additionalRecruitmentEndDate: {
      recruitment: 'the recruitment deadline',
      pwd: '30 days before the PWD expires',
    },
  };

  let hint = '';
  if (maxDate) {
    const sundayNote = config.isSunday ? ' (Sunday)' : '';
    // With a journal ad, the Sunday ad has no second ad to leave a week for: the same reason as any last step's.
    const reasons = fieldReasons[field === 'sundayAdFirstDate' && secondAdInJournal(ads) ? 'sundayAdSecondDate' : field];
    if (limitingFactor === 'recruitment' && reasons) {
      hint = `By ${formatDateForDisplay(maxDate)}${sundayNote}, ${reasons.recruitment}`;
    } else if (limitingFactor === 'pwd' && reasons) {
      hint = `By ${formatDateForDisplay(maxDate)}${sundayNote}, ${reasons.pwd}`;
    } else if (limitingFactor === 'pwd-begin') {
      hint = `By ${formatDateForDisplay(maxDate)}${sundayNote}, ${BEGIN_BY_PWD}`;
    }
  }

  return { maxDate, limitingFactor, hint };
}

/**
 * Calculate date constraints for PWD Section fields
 *
 * Per perm_flow.md:
 * - Filing date cannot be in the future
 * - Determination date must be STRICTLY AFTER filing (not same day) and cannot be in the future
 *
 * IMPORTANT: All "after" constraints use +1 day to exclude the boundary date itself.
 * This prevents entering the same date for dependent fields.
 */
export function getPWDDateConstraints(values: Partial<CaseFormData>) {
  const todayStr = today();
  const { pwdFilingDate, pwdDeterminationDate } = values;

  // Max filing: day BEFORE determination or today (whichever is earlier)
  const maxFiling = pwdDeterminationDate ? subDaysFromDateStr(pwdDeterminationDate, 1) : todayStr;
  const effectiveMaxFiling = maxFiling > todayStr ? todayStr : maxFiling;

  // Min determination: day AFTER filing
  const minDetermination = pwdFilingDate ? addDaysToDateStr(pwdFilingDate, 1) : undefined;

  return {
    pwdFilingDate: {
      max: effectiveMaxFiling,
      happened: true as const,
      hint: pwdDeterminationDate
        ? `Must be before determination (${formatDateForDisplay(pwdDeterminationDate)})`
        : "Date PWD application was filed",
    },
    pwdDeterminationDate: {
      min: minDetermination,
      max: todayStr,
      happened: true as const,
      hint: pwdFilingDate
        ? `Must be after filing (${formatDateForDisplay(pwdFilingDate)}). The expiration date fills in from it.`
        : "Enter filing date first. The expiration date fills in from this one.",
    },
    pwdExpirationDate: { min: pwdDeterminationDate ? addDaysToDateStr(pwdDeterminationDate, 1) : undefined },
  };
}

/**
 * Compute Notice of Filing START deadline.
 *
 * NOF must be posted 10 business days before the recruitment window closes.
 * Uses calculateStepDeadlineUnderPwd for the window close date (single source of truth),
 * then subtracts 10 business days.
 */
function getNofStartDeadline(
  firstRecruitmentDate: string | undefined,
  pwdLimit: PwdStepLimit
): StepDeadline {
  // NOF deadline config = notice_of_filing_deadline (same as recruitment window close)
  const nofConfig = STEP_DEADLINE_CONFIGS[1]!; // notice_of_filing_deadline

  try {
    const { date: windowClose, limitedBy: limitingFactor } = calculateStepDeadlineUnderPwd(
      firstRecruitmentDate,
      pwdLimit,
      nofConfig,
    );
    if (!windowClose) return { maxDate: undefined, limitingFactor: undefined, hint: '' };

    const maxDate = subtractBusinessDays(windowClose, NOTICE_MIN_BUSINESS_DAYS);

    const hint =
      limitingFactor === 'recruitment'
        ? `By ${formatDateForDisplay(maxDate)}, must be posted 10 business days before the recruitment deadline`
        : limitingFactor === 'pwd-begin'
          ? `By ${formatDateForDisplay(maxDate)}, 10 business days before the PWD expiration, the day recruitment has to begin by`
          : `By ${formatDateForDisplay(maxDate)}, so its ${NOTICE_MIN_BUSINESS_DAYS} business days and the ${FILING_WINDOW_WAIT_DAYS}-day quiet period both end before the PWD expires`;

    return { maxDate, limitingFactor, hint };
  } catch (error) {
    console.warn("[getNofStartDeadline] Failed to compute deadline:", error);
    return { maxDate: undefined, limitingFactor: undefined, hint: '' };
  }
}

/**
 * Determine which additional recruitment method is the "special" (latest-dated) one.
 * Per 20 CFR 656.17(e)(1)(ii), the latest-dated additional method may complete
 * within the quiet period, so it gets a relaxed deadline: min(first+180, pwd).
 *
 * @returns Index of the special method, or -1 if no methods have dates
 */
function getSpecialMethodIndex(
  methods: Array<{ method?: string; date?: string; startDate?: string; endDate?: string; subEntries?: Array<{ date?: string; description?: string }> }> | undefined
): number {
  if (!methods || methods.length === 0) return -1;

  let latestDate: string | undefined;
  let latestIndex = -1;

  methods.forEach((method, index) => {
    const methodDate = getMethodLatestDate(method);
    if (methodDate && (!latestDate || methodDate > latestDate)) {
      latestDate = methodDate;
      latestIndex = index;
    }
  });

  return latestIndex;
}

/**
 * Calculate date constraints for Recruitment Section fields
 *
 * Per perm_flow.md, recruitment fields have BOTH min and max constraints:
 * - Min: STRICTLY AFTER PWD determination date (not same day)
 * - Max: Based on field-specific deadlines (see getRecruitmentFieldDeadline)
 *
 * IMPORTANT: All "after" constraints use +1 day to exclude the boundary date itself.
 */
export function getRecruitmentDateConstraints(values: Partial<CaseFormData>) {
  const firstRecruitmentDate = getFirstRecruitmentStartDate(values);
  const { pwdDeterminationDate: pwdDet, sundayAdFirstDate, jobOrderStartDate } = values;
  const pwdLimit = pwdStepLimitFromCase(values);

  // Get deadlines for each field
  const deadlines = {
    sundayFirst: getRecruitmentFieldDeadline('sundayAdFirstDate', firstRecruitmentDate, pwdLimit, values),
    sundaySecond: getRecruitmentFieldDeadline('sundayAdSecondDate', firstRecruitmentDate, pwdLimit, values),
    jobOrder: getRecruitmentFieldDeadline('jobOrderStartDate', firstRecruitmentDate, pwdLimit),
    notice: getNofStartDeadline(firstRecruitmentDate, pwdLimit),
  };

  // Min date after PWD determination
  const minAfterPwd = pwdDet ? addDaysToDateStr(pwdDet, 1) : undefined;
  const pwdDisplay = pwdDet ? formatDateForDisplay(pwdDet) : '';

  return {
    sundayAdFirstDate: {
      min: minAfterPwd,
      ...lastDay(deadlines.sundayFirst),
      hint: pwdDet
        ? rangeHint(`After ${pwdDisplay} (Sunday)`, minAfterPwd, deadlines.sundayFirst, `Must be a Sunday after ${pwdDisplay}`)
        : "Must be a Sunday. Enter PWD determination date first.",
    },
    sundayAdSecondDate: secondAdInJournal(values) ? {
      min: minAfterPwd,
      ...lastDay(deadlines.sundaySecond),
      hint: pwdDet
        ? rangeHint(`Any day after ${pwdDisplay}`, minAfterPwd, deadlines.sundaySecond, `Any day after ${pwdDisplay}`)
        : "The day the journal came out. Any day of the week.",
    } : {
      min: sundayAdFirstDate ? addDaysToDateStr(sundayAdFirstDate, SUNDAY_ADS_MIN_GAP_DAYS) : minAfterPwd,
      ...lastDay(deadlines.sundaySecond),
      hint: sundayAdFirstDate
        ? rangeHint(`A Sunday, ${SUNDAY_ADS_MIN_GAP_DAYS} days or more after ${formatDateForDisplay(sundayAdFirstDate)}`, addDaysToDateStr(sundayAdFirstDate, SUNDAY_ADS_MIN_GAP_DAYS), deadlines.sundaySecond, `Must be a Sunday, at least ${SUNDAY_ADS_MIN_GAP_DAYS} days after ${formatDateForDisplay(sundayAdFirstDate)}`)
        : "Enter first Sunday ad date first. Must be 1+ week apart.",
    },
    jobOrderStartDate: {
      min: minAfterPwd,
      ...lastDay(deadlines.jobOrder),
      hint: pwdDet
        ? rangeHint(`After ${pwdDisplay}`, minAfterPwd, deadlines.jobOrder, `After ${pwdDisplay}. The end date fills in from it.`)
        : "Job order posting start. Enter PWD determination first.",
    },
    jobOrderEndDate: {
      // Inclusive counting: the start day is day 1, so the 30th calendar day is start + 29 (calculateJobOrderEnd)
      min: jobOrderStartDate ? calculateJobOrderEnd(jobOrderStartDate) : undefined,
      hint: jobOrderStartDate
        ? `Minimum ${JOB_ORDER_MIN_DAYS} calendar days required. Earliest: ${formatDateForDisplay(calculateJobOrderEnd(jobOrderStartDate))}`
        : `Fills in as the ${JOB_ORDER_MIN_DAYS}th calendar day, counting the start day. Enter the start date first.`,
    },
    noticeOfFilingStartDate: {
      min: minAfterPwd,
      ...lastDay(deadlines.notice, 'notice'),
      hint: pwdDet
        ? rangeHint(`After ${pwdDisplay}`, minAfterPwd, deadlines.notice, `After ${pwdDisplay}. The end date fills in, ${NOTICE_MIN_BUSINESS_DAYS} business days later.`)
        : "Notice posting start. Enter PWD determination first.",
    },
  };
}

/** A step's range as one hint: its first day, then its last with the reason; when the last came before the first, that. */
function rangeHint(first: string, min: string | undefined, { maxDate, hint }: StepDeadline, noDeadline: string): string {
  if (!maxDate || !hint) return noDeadline;
  return min && min > maxDate ? `No day is left for this one. It had to be ${hint.replace(/^By /, "by ")}` : `${first}. ${hint}`;
}

/**
 * Calculate date constraints for Professional Section (Additional Recruitment)
 *
 * Rules from perm_flow.md and 20 CFR § 656.40:
 * - Min date: STRICTLY AFTER PWD determination date (not same day)
 * - Max date: min(150 days from first recruitment, 30 days before PWD exp)
 *   This allows 30-day waiting period before ETA 9089 filing window opens
 *
 * IMPORTANT: All "after" constraints use +1 day to exclude the boundary date itself.
 */
export function getProfessionalDateConstraints(values: Partial<CaseFormData>) {
  const firstRecruitmentDate = getFirstRecruitmentStartDate(values);
  const { pwdDeterminationDate: pwdDet, additionalRecruitmentStartDate: startDate } = values;
  const pwdLimit = pwdStepLimitFromCase(values);

  const startDeadline = getRecruitmentFieldDeadline('additionalRecruitmentStartDate', firstRecruitmentDate, pwdLimit);
  const endDeadline = getRecruitmentFieldDeadline('additionalRecruitmentEndDate', firstRecruitmentDate, pwdLimit);

  const minAfterPwd = pwdDet ? addDaysToDateStr(pwdDet, 1) : undefined;

  return {
    additionalRecruitmentStartDate: {
      min: minAfterPwd,
      ...lastDay(startDeadline),
      hint: buildAfterHint(pwdDet, startDeadline, "Enter PWD determination date first"),
    },
    additionalRecruitmentEndDate: {
      min: startDate ? addDaysToDateStr(startDate, 1) : minAfterPwd,
      ...lastDay(endDeadline),
      hint: buildAfterHint(startDate, endDeadline, "Enter start date first"),
    },
  };
}

/** The same for a step that follows one day: "After Apr 20, 2026. By …". */
function buildAfterHint(afterDate: string | undefined, deadline: StepDeadline, noAfterDate: string): string {
  if (!afterDate) return deadline.hint || noAfterDate;
  const after = `After ${formatDateForDisplay(afterDate)}`;
  return rangeHint(after, addDaysToDateStr(afterDate, 1), deadline, after);
}

/**
 * Get date constraints for a specific method's date fields based on its category.
 *
 * Per 20 CFR 656.17(e)(1)(ii), the latest-dated additional method (the "special" one)
 * may complete within the quiet period, so it gets a relaxed deadline:
 * - Special method: min(first+180, pwd)
 * - Other methods: min(first+150, pwd-30)
 *
 * @param values - Current form values
 * @param methodType - Method category ('date-range' | 'sub-entries' | 'single-date')
 * @param methodStartDate - For date-range methods, the start date (to constrain end date)
 * @param methodIndex - Index of this method in the additionalRecruitmentMethods array
 * @returns Date constraints object with min, max, hint for applicable fields
 */
export function getMethodDateConstraints(
  values: Partial<CaseFormData>,
  methodType: 'date-range' | 'sub-entries' | 'single-date',
  methodStartDate?: string,
  methodIndex?: number
) {
  const firstRecruitmentDate = getFirstRecruitmentStartDate(values);
  const { pwdDeterminationDate: pwdDet } = values;
  const pwdLimit = pwdStepLimitFromCase(values);

  // Determine if this method is the "special" one (latest-dated, gets relaxed deadline)
  const specialIndex = getSpecialMethodIndex(values.additionalRecruitmentMethods);
  const isSpecial = methodIndex !== undefined && methodIndex === specialIndex;

  // Special method: first+180 (the PWD itself while it limits the case)
  // Normal method: first+150 (PWD-30 while it limits the case)
  const deadline = isSpecial
    ? getSpecialMethodDeadline(firstRecruitmentDate, pwdLimit)
    : getRecruitmentFieldDeadline('additionalRecruitmentStartDate', firstRecruitmentDate, pwdLimit);
  const last = lastDay(deadline, isSpecial ? 'lastExtraStep' : 'step');
  const minAfterPwd = pwdDet ? addDaysToDateStr(pwdDet, 1) : undefined;

  if (methodType === 'date-range') {
    return {
      startDate: {
        min: minAfterPwd,
        ...last,
        hint: buildAfterHint(pwdDet, deadline, "Enter PWD determination date first"),
      },
      endDate: {
        min: methodStartDate ? addDaysToDateStr(methodStartDate, 1) : minAfterPwd,
        ...last,
        hint: methodStartDate
          ? buildAfterHint(methodStartDate, deadline, "Enter start date first")
          : "Enter start date first",
      },
    };
  }

  if (methodType === 'sub-entries') {
    return {
      entryDate: {
        min: minAfterPwd,
        ...last,
        hint: buildAfterHint(pwdDet, deadline, "Enter PWD determination date first"),
      },
    };
  }

  // single-date: return same constraints as existing method date
  return {
    date: {
      min: minAfterPwd,
      ...last,
      hint: buildAfterHint(pwdDet, deadline, "Enter PWD determination date first"),
    },
  };
}

/**
 * Calculate the relaxed deadline for the "special" additional method.
 * Per 20 CFR 656.17(e)(1)(ii), this method may complete during the quiet period:
 * first+180, held to the PWD itself (no 30-day buffer) while it limits the case.
 */
function getSpecialMethodDeadline(
  firstRecruitmentDate: string | undefined,
  pwdLimit: PwdStepLimit
): StepDeadline {
  const { date: maxDate, limitedBy: limitingFactor } = calculateStepDeadlineUnderPwd(
    firstRecruitmentDate,
    pwdLimit,
    { daysFromRecruitment: FILING_WINDOW_CLOSE_DAYS, daysBeforePwd: 0, isSunday: false },
  );

  let hint = '';
  if (maxDate) {
    if (limitingFactor === 'recruitment') {
      hint = `By ${formatDateForDisplay(maxDate)}, may complete during the 30-day quiet period`;
    } else if (limitingFactor === 'pwd') {
      hint = `By ${formatDateForDisplay(maxDate)}, may complete up to PWD expiration`;
    } else if (limitingFactor === 'pwd-begin') {
      hint = `By ${formatDateForDisplay(maxDate)}, ${BEGIN_BY_PWD}`;
    }
  }

  return { maxDate, limitingFactor, hint };
}

/**
 * Calculate the LAST recruitment end date from all recruitment activities
 * Used for the 30-day waiting period before ETA 9089 filing per perm_flow.md
 *
 * Wraps canonical getLastRecruitmentDate() from lib/perm.
 * For professional occupations, includes all additional recruitment method dates.
 * For non-professional occupations, excludes additional recruitment dates.
 */
export function getRecruitmentEndDate(values: Partial<CaseFormData>): string | undefined {
  return getLastRecruitmentDate(values, values.isProfessionalOccupation ?? false);
}

/**
 * Calculate date constraints for ETA 9089 Section fields
 *
 * Per perm_flow.md:
 * - Filing window OPENS: 30 days after LAST recruitment step ends
 * - Filing window CLOSES: 180 days after FIRST recruitment step starts, or at the
 *   PWD expiration while the PWD still limits the case (pwdFilingLimitFromCase)
 */
export function getETA9089DateConstraints(values: Partial<CaseFormData>) {
  const recruitmentEnd = getRecruitmentEndDate(values);
  const firstRecruitmentDate = getFirstRecruitmentStartDate(values);
  const todayStr = today();
  const {
    eta9089FilingDate,
    eta9089AuditDate,
    eta9089DenialDate,
    eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate,
  } = values;

  // Filing window: opens FILING_WINDOW_WAIT_DAYS after last recruitment, closes FILING_WINDOW_CLOSE_DAYS after first
  const filingWindowOpen = recruitmentEnd ? addDaysToDateStr(recruitmentEnd, FILING_WINDOW_WAIT_DAYS) : undefined;
  const filingWindowClose = firstRecruitmentDate ? addDaysToDateStr(firstRecruitmentDate, FILING_WINDOW_CLOSE_DAYS) : undefined;

  // Take earlier of window close or the PWD expiration, while the PWD still limits the case
  const { max: filingMax, pwdTrumps } = getEarlierDate(filingWindowClose, pwdFilingLimitFromCase(values));
  const effectiveMax = capToToday(filingMax, todayStr);

  // Build filing window hint — only show window dates when recruitment is complete
  const recruitmentDone = isRecruitmentComplete(values);
  const filingHint = buildFilingWindowHint(filingWindowOpen, filingMax, pwdTrumps, recruitmentEnd, firstRecruitmentDate, recruitmentDone);

  // Min for certification: after audit if exists, otherwise after filing
  const certMinRef = eta9089AuditDate || eta9089FilingDate;

  return {
    eta9089FilingDate: {
      min: filingWindowOpen,
      max: effectiveMax,
      happened: true as const,
      hint: filingHint,
    },
    eta9089AuditDate: {
      min: eta9089FilingDate ? addDaysToDateStr(eta9089FilingDate, 1) : undefined,
      max: todayStr,
      happened: true as const,
      hint: eta9089FilingDate
        ? `The date on DOL's audit letter, after filing (${formatDateForDisplay(eta9089FilingDate)})`
        : "Enter filing date first",
    },
    eta9089AuditDueDate: {
      min: eta9089AuditDate ? addDaysToDateStr(eta9089AuditDate, 1) : undefined,
      hint: eta9089AuditDate
        ? `Leave empty for ${formatDateForDisplay(auditLetterDue(eta9089AuditDate))}, 30 days from the letter. Enter the day only if the letter or an extension names another`
        : undefined,
    },
    eta9089AuditResponseDate: {
      min: eta9089AuditDate || undefined,
      max: todayStr,
      happened: true as const,
      hint: "The day you sent it. Stops the reminders",
    },
    eta9089CertificationDate: {
      min: certMinRef ? addDaysToDateStr(certMinRef, 1) : undefined,
      max: todayStr,
      happened: true as const,
      hint: buildCertificationHint(eta9089AuditDate, eta9089FilingDate),
    },
    ...getDenialReviewConstraints({
      certMinRef,
      eta9089DenialDate,
      eta9089ReconsiderationDate,
      eta9089ReconsiderationDeniedDate,
      todayStr,
    }),
  };
}

/**
 * The denial path's fields: the denial, then reconsideration or BALCA review,
 * each requested within 30 calendar days (perm/calculators/denialReview.ts).
 * A request may be made the day the letter is dated, so each request's
 * earliest day is the day it answers.
 */
function getDenialReviewConstraints(v: {
  certMinRef: string | undefined;
  eta9089DenialDate: string | undefined;
  eta9089ReconsiderationDate: string | undefined;
  eta9089ReconsiderationDeniedDate: string | undefined;
  todayStr: string;
}) {
  const denial = v.eta9089DenialDate;
  const reviewDue = denial ? calculateDenialReviewDeadline(denial) : undefined;
  const upheld = v.eta9089ReconsiderationDeniedDate;
  const balcaDue = upheld ? calculateBalcaRequestDeadline(upheld) : reviewDue;

  return {
    eta9089DenialDate: {
      min: v.certMinRef ? addDaysToDateStr(v.certMinRef, 1) : undefined,
      max: v.todayStr,
      happened: true as const,
      hint: "The date on DOL's Final Determination letter, if it denied the case",
    },
    eta9089ReconsiderationDate: {
      min: denial,
      max: v.todayStr,
      happened: true as const,
      hint: reviewDue
        ? `Due by ${formatDateForDisplay(reviewDue)}. Ask for reconsideration or BALCA review, but only one`
        : "Enter the denial date first",
    },
    eta9089ReconsiderationDeniedDate: {
      min: v.eta9089ReconsiderationDate,
      max: v.todayStr,
      happened: true as const,
      hint: v.eta9089ReconsiderationDate
        ? "The date on DOL's notice upholding the denial. BALCA review is due 30 days after"
        : "Enter the reconsideration request first",
    },
    eta9089BalcaRequestDate: {
      min: upheld || denial,
      max: v.todayStr,
      happened: true as const,
      hint: balcaDue
        ? `Due by ${formatDateForDisplay(balcaDue)}`
        : "Enter the denial date first",
    },
  };
}

/** Get earlier of two dates with flag indicating which won */
function getEarlierDate(date1: string | undefined, date2: string | undefined): { max: string | undefined; pwdTrumps: boolean } {
  if (date1 && date2) {
    return date2 < date1 ? { max: date2, pwdTrumps: true } : { max: date1, pwdTrumps: false };
  }
  return { max: date1 || date2, pwdTrumps: !date1 && !!date2 };
}

/** Cap a date to today if in future */
function capToToday(date: string | undefined, todayStr: string): string | undefined {
  return date && todayStr < date ? todayStr : date;
}

/** Build filing window hint */
function buildFilingWindowHint(
  windowOpen: string | undefined,
  windowMax: string | undefined,
  pwdTrumps: boolean,
  recruitmentEnd: string | undefined,
  firstRecruitmentDate: string | undefined,
  recruitmentComplete: boolean
): string {
  // Only show filing window dates when all recruitment is complete
  if (!recruitmentComplete) {
    return "Complete all recruitment activities first.";
  }
  if (windowOpen && windowMax && windowOpen > windowMax) return "These dates leave no day to file.";
  if (windowOpen && windowMax) {
    const pwdNote = pwdTrumps ? " (limited by PWD expiration)" : "";
    return `Filing window: ${formatDateForDisplay(windowOpen)} to ${formatDateForDisplay(windowMax)}${pwdNote}`;
  }
  if (recruitmentEnd && !firstRecruitmentDate) return "Enter first recruitment start date to calculate window close.";
  if (firstRecruitmentDate && !recruitmentEnd) return "Complete recruitment end dates to open filing window.";
  return "Complete recruitment dates first. Window: 30 days after last recruitment to 180 days after first.";
}

/** Build certification hint */
function buildCertificationHint(auditDate: string | undefined, filingDate: string | undefined): string {
  if (auditDate) return `Must be after audit (${formatDateForDisplay(auditDate)}). Triggers auto-calculation of expiration (+179 days, the date DOL prints).`;
  if (filingDate) return `Must be after filing (${formatDateForDisplay(filingDate)}). Triggers auto-calculation of expiration.`;
  return "Enter filing date first. Triggers auto-calculation of expiration (+179 days, the date DOL prints).";
}

/**
 * Calculate date constraints for I-140 Section fields
 *
 * Per perm_flow.md:
 * - Filing must be after ETA 9089 certification, on or before its expiration
 *   (certification + 179 days, the date DOL prints)
 * - Receipt, approval, and denial dates cannot be in the future
 */
export function getI140DateConstraints(values: Partial<CaseFormData>) {
  const todayStr = today();
  const { i140FilingDate, i140ReceiptDate } = values;
  // A case whose category needs no labor certification files its I-140 first: no certification bounds the filing,
  // even one the case kept from before its category changed (convex/lib/perm/greenCard.ts).
  const certified = needsLaborCertification(values);
  const certDate = certified ? values.eta9089CertificationDate : undefined;
  const expDate = certified ? values.eta9089ExpirationDate : undefined;

  // Filing deadline: the certification's last valid day (the central rule) or
  // the expiration date on the case, whichever is earlier.
  const filingDeadline = certDate ? calculateI140FilingDeadline(certDate) : undefined;
  const { max: filingMax } = getEarlierDate(filingDeadline, expDate);
  const effectiveFilingMax = capToToday(filingMax, todayStr);

  // Min dates for approval/denial: after receipt (or filing if no receipt)
  const approvalDenialMin = i140ReceiptDate || i140FilingDate;

  return {
    i140FilingDate: {
      min: certDate ? addDaysToDateStr(certDate, 1) : undefined,
      max: effectiveFilingMax,
      hint: !certified
        ? "The day USCIS received the petition. This category needs no labor certification first."
        : certDate && filingMax
        ? `Must be after ${formatDateForDisplay(certDate)}, on or before ${formatDateForDisplay(filingMax)} (the ETA 9089 expiration)`
        : "Must be after the ETA 9089 certification. Add the certification date to see the last day to file.",
    },
    i140ReceiptDate: {
      min: i140FilingDate ? addDaysToDateStr(i140FilingDate, 1) : undefined,
      max: todayStr,
      hint: buildAfterDateHint(i140FilingDate, "filing"),
    },
    i140ApprovalDate: {
      min: approvalDenialMin ? addDaysToDateStr(approvalDenialMin, 1) : undefined,
      max: todayStr,
      hint: buildAfterDateHint(i140ReceiptDate, "receipt") || buildAfterDateHint(i140FilingDate, "filing"),
    },
    i140DenialDate: {
      min: approvalDenialMin ? addDaysToDateStr(approvalDenialMin, 1) : undefined,
      max: todayStr,
      hint: buildAfterDateHint(i140ReceiptDate, "receipt") || buildAfterDateHint(i140FilingDate, "filing"),
    },
  };
}

/** Build simple "after X" hint */
function buildAfterDateHint(date: string | undefined, label: string): string {
  return date ? `Must be after ${label} (${formatDateForDisplay(date)})` : "Enter filing date first";
}

/**
 * Combined type for all date constraints
 */
export interface DateConstraint {
  min?: string;
  max?: string;
  hint?: string;
  /** Why `max` is the last day, in the words of a person's own case; `hint` is written for a case manager. */
  why?: string;
  /** The day has already happened, so `max` only keeps it from being ahead: it isn't a deadline. */
  happened?: true;
}

// isRecruitmentComplete is now imported from @/lib/perm (canonical source)

/**
 * The green card dates: the I-130, the I-485 with its work permit and travel document, the National Visa Center and
 * the consulate, and the card. Each limit is read from the rules a save runs (convex/lib/perm/validators), so the
 * picker, the box and Save agree, on every road. No hint: each box keeps the words that say which day it asks for.
 */
export function getGreenCardDateConstraints(values: Partial<CaseFormData>): Record<string, DateConstraint> {
  const input = Object.fromEntries(Object.entries(values).map(([field, value]) => [validatorFieldName(field), value]));
  const earliest = earliestGreenCardDays(input as GreenCardValidationInput);
  const filed = safeParseISO(values.i130FilingDate) ? values.i130FilingDate : undefined;
  const day = easternDay();
  const out: Record<string, DateConstraint> = {};
  for (const field of GREEN_CARD_DATE_FIELDS) {
    const name = validatorFieldName(field);
    // The I-130's own steps follow its filing (validators/family.ts).
    const afterFiling = field !== "i130FilingDate" && (I130_DATE_FIELDS as readonly string[]).includes(field);
    out[field] = { min: afterFiling ? filed : earliest[name], max: latestDayFor(name, day) };
  }
  // Two the save judges on its own: the I-130's interview (stepDetails.ts) and a refused visa (visaRefusal.ts).
  out.i130InterviewDate = filed ? { min: filed } : {};
  out.visaRefusalDate = { max: day };
  // And what was decided later (laterDecisions.ts).
  for (const field of LATER_DECISION_FIELDS) out[field] = { min: laterDecisionFrom(field, values) ?? undefined, max: day, happened: true };
  return out;
}

/**
 * Get all date constraints for the entire form
 * Note: RFI/RFE date constraints are handled within the individual entry components
 */
export function getAllDateConstraints(values: Partial<CaseFormData>): Record<string, DateConstraint> {
  return {
    ...getPWDDateConstraints(values),
    ...getRecruitmentDateConstraints(values),
    ...getProfessionalDateConstraints(values),
    ...getETA9089DateConstraints(values),
    ...getI140DateConstraints(values),
    ...getGreenCardDateConstraints(values),
  };
}

/**
 * Get the date when the ETA 9089 filing window opens (30 days after last recruitment step)
 * Returns undefined if recruitment is not complete or date is invalid
 */
export function getEta9089WindowOpenDate(values: Partial<CaseFormData>): string | undefined {
  const recruitmentEndDate = getRecruitmentEndDate(values);
  if (!recruitmentEndDate) return undefined;

  const parsed = safeParseISO(recruitmentEndDate);
  if (!parsed) return undefined;

  const windowOpenDate = addDays(parsed, FILING_WINDOW_WAIT_DAYS);
  return format(windowOpenDate, "yyyy-MM-dd");
}

/**
 * Check if the ETA 9089 filing window is open (30+ days have passed since last recruitment step)
 * Returns true if recruitment is complete AND 30 days have passed since the last step
 */
export function isEta9089WindowOpen(values: Partial<CaseFormData>): boolean {
  if (!isRecruitmentComplete(values)) return false;

  const windowOpenDate = getEta9089WindowOpenDate(values);
  if (!windowOpenDate) return false;

  return easternDay() >= windowOpenDate;
}
