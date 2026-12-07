/**
 * PERM deadline calculators.
 *
 * This module provides calculators for computing critical PERM deadlines
 * based on 20 CFR § 656.40 regulations.
 */

export { calculatePWDExpiration, pwdExpirationOnRecord } from './pwd';
export {
  calculateETA9089Window,
  calculateETA9089Expiration,
  calculateRecruitmentEnd,
  type ETA9089Window,
} from './eta9089';
export {
  calculateRecruitmentDeadlines,
  calculateStepDeadline,
  calculateStepDeadlineUnderPwd,
  STEP_DEADLINE_CONFIGS,
  lastSundayOnOrBefore,
  calculateNoticeOfFilingEnd,
  calculateJobOrderEnd,
  type RecruitmentDeadlines,
} from './recruitment';
export { calculateI140FilingDeadline } from './i140';
export { calculateRFIDueDate } from './rfi';
export {
  denialReviewStep,
  denialReviewDeadline,
  calculateDenialReviewDeadline,
  calculateBalcaRequestDeadline,
  type DenialReviewInput,
  type DenialReviewStep,
} from './denialReview';
export {
  calculateH1bMaxOut,
  H1B_MAX_YEARS,
  PERM_ADVANCE_DAYS,
  type H1bMaxOutInput,
  type H1bMaxOutResult,
} from './h1bMaxOut';
export {
  calculatePriorityDateRetention,
  retentionDayFrom,
  RETENTION_DAYS,
  type RetentionInput,
  type RetentionResult,
} from './priorityDateRetention';
export {
  JOB_CHANGE_RULES,
  GRACE_PERIOD_DAYS,
  ruleLine,
  type JobChangeRule,
  type JobChangeRuleId,
} from './jobChangeRules';
export {
  checkJobChange,
  type Answer as JobChangeAnswer,
  type CaseStage,
  type ClockBand,
  type ClockStart,
  type Finding,
  type FindingKey,
  type I485State,
  type JobChangeInput,
  type JobChangeResult,
  type KeyDate,
  type LeavingReason,
  type NewJob,
  type NextStep,
  type Tone as JobChangeTone,
  type WorkStatus,
} from './jobChange';
export {
  COHORT_SHAPE,
  estimateQueueDecision,
  measureFrontierAdvance,
  measureFrontierAdvanceRange,
  cohortMaturity,
  reportablePercentiles,
  COHORT_SETTLED_MONTHS,
  rangeCaveat,
  rangeNoteOf,
  rangeNoteText,
  estimateNoteText,
  SERVED_MIN_JUDGED,
  type RangeNote,
  type EstimateNote,
  type ModelFacts,
  type RangeCoverage,
  type MeasuredBucket,
  type QueueEstimate,
  type QueueEstimateInput,
  type QueuePosition,
  type CohortMaturity,
  type CohortStat,
  type DolFrontier,
  type EstimateModel,
  type EstimateModelId,
} from './queueEstimate';
// Decision-pace estimation: cases ahead divided by DOL's measured daily rate.
// It leads the PERM estimate; the module header says where its rate comes
// from and how that is checked.
export {
  measurePace,
  estimateByPace,
  MIN_WEEKDAYS,
  COLLAPSE_FRACTION,
  MAX_HORIZON_DAYS,
  MIN_BAND_FRACTION,
  MIN_BAND_DAYS,
  MAX_BAND_DAYS,
  boundRange,
  type DecisionDay,
  type MeasuredPace,
  type PaceEstimateInput,
  type PaceEstimate,
  type PaceRefusal,
  type MeasuredRangeRow,
} from './decisionPace';
export {
  estimatePwdQueue,
  monthInDolTable,
  estimatePwdDay,
  estimatePwdDetermination,
  measureWorkdayPace,
  PWD_MIN_WORKDAYS,
  PWD_DAY_MAX_AGE_DAYS,
  measurePwdClearance,
  type PwdBacklogMonth,
  type PwdDayQueue,
  type WorkdayPace,
  type PwdDayInput,
  type PwdDayEstimate,
  type PwdDayDate,
  type PwdDetermination,
  type PwdDeterminationInput,
  type PwdQueueInput,
  type PwdQueueEstimate,
} from './pwdQueue';
export { estimateRfiCase, type RfiClock, type RfiEstimate } from './rfiClock';
export {
  estimateI140Queue,
  type I140QuarterStats,
  type I140QueueInput,
  type I140QueueEstimate,
} from './i140Queue';
export {
  buildPlan,
  CONSULAR_INTERVIEW_DAYS_ASSUMED,
  CONSULAR_STAGE,
  I140_FILE_BY_DAYS,
  I140_PREP_DAYS_ASSUMED,
  MILESTONE_ORDER,
  MILESTONES,
  milestoneLabel,
  monthsToDays,
  orderedSpan,
  PLAN_STAGES,
  planStages,
  RECRUITMENT_MIN_DAYS,
  SIDE_STAGES,
  type BulletinMethod,
  type BulletinReading,
  type DayRange,
  type Milestone,
  type OwnCosts,
  type Payer,
  type Plan,
  type PlanCost,
  type PlanFigures,
  type PlanInput,
  type PlanStage,
  type PlanStep,
  type QueueDating,
  type SideStage,
  type Span,
  type StageInfo,
  type StageOwner,
  type StepState,
} from './greenCardPlan';
export {
  casePriorityDate,
  estimatePriorityDate,
  parseCutoff,
  monthsToReach,
  whenCurrent,
  type WhenCurrent,
  paceByLine,
  type PaceBasis,
  type CountryKey,
  type ChartKind,
  type BulletinMonth,
  type Cutoff,
  type CutoffPoint,
  type PriorityDateInput,
  type PriorityDateEstimate,
} from './priorityDate';
export {
  calculateGreenCardFees,
  FEE_SCHEDULE,
  GREEN_CARD_ROUTES,
  STATE_FEES,
  type GreenCardRoute,
  type FeeInput,
  type FeeLine,
  type FeeResult,
  type PetitionerKind,
} from './greenCardFees';
export {
  ageBetween,
  calculateCspa,
  CSPA_AGE_LIMIT_YEARS,
  CSPA_FINAL_ACTION_POLICY_FROM,
  type Age,
  type CspaInput,
  type CspaResult,
  type CspaStatus,
  type CspaWindow,
} from './cspa';
export {
  calculateCapGap,
  calculateOptUnemployment,
  calculatePendingExtension,
  EXTENSION_PENDING_DAYS,
  fiscalYearOfDay,
  OPT_UNEMPLOYMENT_DAYS,
  STEM_OPT_UNEMPLOYMENT_DAYS,
  type CapGapInput,
  type CapGapResult,
  type OptUnemploymentInput,
  type OptUnemploymentResult,
  type PendingExtensionResult,
  optUnemploymentFromJobs,
  type OptJob,
  type OptJobDaysInput,
  type OptJobDaysResult,
} from './f1Dates';
export { I140_PREMIUM_BUSINESS_DAYS, premiumActionDeadline, type I140PremiumClass } from './premiumClock';
export {
  n400EarliestFiling,
  N400_EARLY_FILING_DAYS,
  NATURALIZATION_RESIDENCE_YEARS,
  type NaturalizationPath,
  type N400EarlyFilingInput,
  type N400EarlyFilingResult,
} from './naturalization';
export { i751FilingWindow, I751_FILING_WINDOW_DAYS, type I751WindowInput, type I751WindowResult } from './conditionalResidence';
export {
  rfeResponseDeadline,
  RFE_MAX_RESPONSE_DAYS,
  NOID_MAX_RESPONSE_DAYS,
  USCIS_MAIL_DAYS,
  type RfeDeadlineInput,
  type RfeDeadlineResult,
} from './rfeDeadline';
