/**
 * PERM Business Logic - Central Module
 *
 * This is the SINGLE SOURCE OF TRUTH for all PERM deadline calculations,
 * validations, and business rules per 20 CFR § 656.
 *
 * Architecture:
 * - convex/lib/perm/ (this directory): Backend calculations and storage
 * - src/lib/perm/ (frontend): Re-exports from here for client usage
 *
 * @module
 */

// ============================================================================
// STATUS TYPES
// ============================================================================

export {
  type CaseStatus,
  type ProgressStatus,
  CASE_STATUSES,
  CASE_STATUS_ORDER,
  PROGRESS_STATUSES,
  isCaseComplete,
  isCaseOpen,
  isCaseStatus,
  isProgressStatus,
} from './statusTypes';

// ============================================================================
// PAST THE I-140: THE GREEN CARD
// ============================================================================

export {
  GREEN_CARD_PATHS,
  GREEN_CARD_PATH_LABELS,
  type GreenCardPath,
  isGreenCardPath,
  ADJUSTMENT_DATE_FIELDS,
  CONSULAR_DATE_FIELDS,
  CARD_DATE_FIELDS,
  GREEN_CARD_DATE_FIELDS,
  type GreenCardDateField,
  GREEN_CARD_RECEIPT_FIELDS,
  type GreenCardReceiptField,
  GREEN_CARD_COUNTRY_FIELDS,
  GREEN_CARD_TEXT_FIELDS,
  ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  type GreenCardTextField,
  GREEN_CARD_FIELD_LABELS,
  type GreenCardFields,
  hasGreenCardDates,
  type GreenCardDates,
  pickGreenCardDates,
  pickGreenCardFields,
  greenCardPathOf,
  EB_CATEGORIES,
  EB_CATEGORY_LABELS,
  type EbCategory,
  isEbCategory,
  I140_CATEGORIES,
  type I140Category,
  i140CategoryFor,
  type BulletinCategory,
  bulletinCategoryOf,
  COUNTRY_CODES,
  type CountryCode,
  isCountryCode,
  chargeabilityOf,
  bulletinCountryOf,
  // The family-based case: its basis, its I-130, its category and its bulletin line
  CASE_BASES,
  FAMILY_CASES_OPEN,
  CONSULAR_DETAILS_OPEN,
  CONSULAR_DETAIL_FIELDS,
  GREEN_CARD_POST_FIELDS,
  consularDetailsHeld,
  consularDetailsRefused,
  CASE_BASIS_LABELS,
  type CaseBasis,
  isCaseBasis,
  caseBasisOf,
  isFamilyBased,
  basisChangeRefused,
  I130_DATE_FIELDS,
  type I130DateField,
  GREEN_CARD_STEP_DATE_FIELDS,
  PERMIT_EXPIRATION_DATE_FIELDS,
  PERMIT_DETAIL_DATE_FIELDS,
  type PermitExpirationDateField,
  FAMILY_CATEGORIES,
  FAMILY_CATEGORY_LABELS,
  type FamilyCategory,
  isFamilyCategory,
  type FamilyBulletinCategory,
  familyBulletinCategoryOf,
  type CaseBulletinLine,
  bulletinLineOf,
  type PickedGreenCardFields,
  EMPLOYMENT_ONLY_FIELDS,
  FAMILY_ONLY_FIELDS,
  fieldsOutsideBasis,
  // The labor certification and the self-petition: which road a case is on
  NO_LABOR_CERTIFICATION_CATEGORIES,
  needsLaborCertification,
  SELF_PETITION_CATEGORIES,
  isSelfPetition,
  type CaseRoad,
  caseRoadOf,
  caseRoadShown,
  petitionFormOf,
  type PetitionForm,
} from './greenCard';

// ============================================================================
// CORE TYPES
// ============================================================================

export {
  // Branded date type
  type ISODateString,
  createISODate,
  isISODateString,
  // Validation types
  type ValidationSeverity,
  type ValidationIssue,
  type ValidationResult,
  createValidationResult,
  // Case data
  type CaseData,
  type FieldChange,
  type RecruitmentDeadlines,
} from './types';

// ============================================================================
// CASCADE LOGIC
// ============================================================================

export {
  type CascadeChange,
  applyCascade,
  applyCascadeMultiple,
  endAfterStartChange,
  noticeOfFilingEndAfterStartChange,
  jobOrderEndAfterStartChange,
  determinationAfterFilingChange,
} from './cascade';

// ============================================================================
// DATE UTILITIES
// ============================================================================

// ============================================================================
// CONSTANTS - Single source of truth
// ============================================================================

export {
  // Filing window constants
  FILING_WINDOW_WAIT_DAYS,
  QUIET_PERIOD_NOTE,
  FILING_WINDOW_CLOSE_DAYS,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
  // Recruitment duration constants
  JOB_ORDER_MIN_DAYS,
  SUNDAY_ADS_MIN_GAP_DAYS,
  SECOND_AD_QUICK_PICK_DAYS,
  NOTICE_MIN_BUSINESS_DAYS,
  // I-140 constants
  I140_FILING_DAYS,
  ETA9089_EXPIRATION_DAYS,
  PREMIUM_I140_BUSINESS_DAYS,
  PREMIUM_I140_E13_E21_BUSINESS_DAYS,
  // RFI/RFE constants
  RFI_DUE_DAYS,
  RFI_WARNING_DAYS,
  RFE_WARNING_DAYS,
  // ETA 9089 denial: reconsideration or BALCA review
  DENIAL_REVIEW_DAYS,
  // Recruitment deadline buffer constants
  JOB_ORDER_START_DEADLINE_DAYS,
  JOB_ORDER_START_PWD_BUFFER_DAYS,
  FIRST_SUNDAY_AD_DEADLINE_DAYS,
  FIRST_SUNDAY_AD_PWD_BUFFER_DAYS,
  SECOND_SUNDAY_AD_DEADLINE_DAYS,
  SECOND_SUNDAY_AD_PWD_BUFFER_DAYS,
  /** @deprecated Use subtractBusinessDays from calculateRecruitmentDeadlines instead */
  NOTICE_OF_FILING_START_DEADLINE_DAYS,
} from './constants';

export {
  // Core date utilities
  isValidISODate,
  addDaysUTC,
  formatUTC,
  // Business days
  addBusinessDays,
  subtractBusinessDays,
  countBusinessDays,
  onOrNextBusinessDay,
  // Federal holidays
  getFederalHolidays,
  isFederalHoliday,
  federalHolidayName,
  dolClosedName,
  dolClosedWords,
  federalOfficesOpen,
  isLcaWorkday,
  isBusinessDay,
  type FederalHoliday,
  // Method date utilities
  type MethodDateFields,
  getMethodLatestDate,
  // Filing window types
  type FilingWindow,
  type FilingWindowStatus,
  type FilingWindowInput,
  type RecruitmentWindow,
  // Filing window functions
  calculateFilingWindow,
  getFilingWindowStatus,
  formatFilingWindow,
  calculateRecruitmentWindowCloses,
  calculateRecruitmentWindowFromCase,
  calculateRecruitmentExpiration,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  lastStepToBegin,
  getRecruitmentOverDate,
  getReadyToFileDate,
  calculateFilingWindowFromCase,
  getFilingWindowStatusFromCase,
  // When the PWD still limits a case (20 CFR 656.40(c), Karl Storz, BALCA 2011)
  type PwdBearing,
  type PwdBearingInput,
  getFirstRecruitmentStepForPwd,
  methodFirstDay,
  pwdBearing,
  pwdBearingFromCase,
  pwdFilingLimit,
  pwdFilingLimitFromCase,
  type PwdStepLimit,
  pwdStepLimit,
  pwdStepLimitFromCase,
} from './dates';

// ============================================================================
// CALCULATORS
// ============================================================================

export {
  // PWD
  calculatePWDExpiration,
  pwdExpirationOnRecord,
  // ETA 9089
  calculateETA9089Window,
  calculateETA9089Expiration,
  calculateRecruitmentEnd,
  type ETA9089Window,
  // Recruitment
  calculateRecruitmentDeadlines,
  calculateStepDeadline,
  calculateStepDeadlineUnderPwd,
  stepDeadlineConfigFor,
  STEP_DEADLINE_CONFIGS,
  lastSundayOnOrBefore,
  calculateNoticeOfFilingEnd,
  calculateJobOrderEnd,
  type RecruitmentDeadlines as RecruitmentDeadlinesCalculated,
  // I-140
  calculateI140FilingDeadline,
  // RFI
  calculateRFIDueDate,
  rfiDueAfterReceivedChange,
  // H-1B six-year limit and priority date retention: statutory arithmetic
  // with citations, same class as the deadlines above.
  calculateH1bMaxOut,
  H1B_MAX_YEARS,
  PERM_ADVANCE_DAYS,
  type H1bMaxOutInput,
  type H1bMaxOutResult,
  calculatePriorityDateRetention,
  retentionDayFrom,
  RETENTION_DAYS,
  type RetentionInput,
  type RetentionResult,
  // Changing jobs or losing one: the law in one place, and the check that applies it
  JOB_CHANGE_LIMIT,
  JOB_CHANGE_RULES,
  GRACE_PERIOD_DAYS,
  ruleLine,
  type JobChangeRule,
  type JobChangeRuleId,
  checkJobChange,
  type JobChangeAnswer,
  type CaseStage,
  type ClockBand,
  type ClockStart,
  type Finding as JobChangeFinding,
  type FindingKey as JobChangeFindingKey,
  type I485State,
  type JobChangeInput,
  type JobChangeResult,
  type KeyDate as JobChangeKeyDate,
  type LeavingReason,
  type NewJob,
  type NextStep as JobChangeNextStep,
  type JobChangeTone,
  type WorkStatus,
  // The Child Status Protection Act age, from the bulletin archive
  ageBetween,
  calculateCspa,
  CSPA_AGE_LIMIT_YEARS,
  CSPA_FINAL_ACTION_POLICY_FROM,
  type Age,
  type CspaInput,
  type CspaResult,
  type CspaStatus,
  type CspaWindow,
  // F-1 and H-1B status dates: cap-gap, OPT unemployment, the 240-day rule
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
  // STEM OPT's reports, full-time CPT's year, and the H-4 work permit's two ways in
  stemOptReports,
  STEM_VALIDATION_MONTHS,
  STEM_VALIDATION_BUSINESS_DAYS,
  STEM_EVALUATION_DAYS,
  type StemOptReport,
  type StemOptReportsResult,
  fullTimeCptDays,
  CPT_ONE_YEAR_DAYS,
  type CptPeriod,
  type CptResult,
  h4EadEligibility,
  type H4EadAnswers,
  type H4EadBasis,
  type H4EadEligibility,
  // After the green card: the N-400's early filing day and the I-751's window
  n400EarliestFiling,
  n400TripsCheck,
  n400FirstFilingDay,
  n400RefileDay,
  overlappingTrips,
  N400_PRESENCE_DAYS,
  PRESUMED_BREAK_AFTER_DAYS,
  BREAK_AT_DAYS,
  type Trip,
  type TripResult,
  type TripsCheck,
  N400_EARLY_FILING_DAYS,
  NATURALIZATION_RESIDENCE_YEARS,
  type NaturalizationPath,
  type N400EarlyFilingInput,
  type N400EarlyFilingResult,
  i751FilingWindow,
  i751WindowDays,
  I751_FILING_WINDOW_DAYS,
  type I751WindowInput,
  type I751WindowResult,
  // A ten-year green card's renewal: the first day the I-90 can go in
  greenCardRenewalWindow,
  GREEN_CARD_RENEWAL_MONTHS,
  type GreenCardRenewalResult,
  k1MarriageDeadline,
  K1_MARRIAGE_DAYS,
  type K1MarriageResult,
  // A USCIS request for evidence or notice of intent to deny: the day the answer must arrive
  latestResponseDay,
  rfeResponseDeadline,
  RFE_MAX_RESPONSE_DAYS,
  NOID_MAX_RESPONSE_DAYS,
  USCIS_MAIL_DAYS,
  type RfeDeadlineInput,
  type RfeDeadlineResult,
  calculateGreenCardFees,
  affidavitMinimum,
  AFFIDAVIT_GUIDELINES,
  type AffidavitRegion,
  FEE_SCHEDULE,
  GREEN_CARD_ROUTES,
  STATE_FEES,
  type FeeBasis,
  type GreenCardRoute,
  type FeeInput,
  type FeeLine,
  type FeeResult,
  type PetitionerKind,
  // Queue estimation. Unlike everything above, these are FORECASTS over DOL's
  // queue rather than statutory arithmetic, and they are wrong by construction.
  // Callers must render every model returned, with its own label and source,
  // rather than picking one and presenting it as the answer.
  boundISO,
  MAX_BAND_DAYS,
  estimateQueueDecision,
  measureFrontierAdvance,
  measureFrontierAdvanceRange,
  measurePace,
  estimateByPace,
  estimatePwdQueue,
  dolDaysAfter,
  monthInDolTable,
  estimatePwdDay,
  estimatePwdDetermination,
  measureWorkdayPace,
  PWD_MIN_WORKDAYS,
  estimateRfiCase,
  RFI_STATUS,
  PWD_DAY_MAX_AGE_DAYS,
  estimateI140Queue,
  buildPlan,
  bulletinReach,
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
  casePriorityDate,
  PRIORITY_DATE_SOURCE_WORDS,
  prioritySourceWords,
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
  type I140QuarterStats,
  type I140QueueInput,
  type I140QueueEstimate,
  measurePwdClearance,
  type PwdBacklogMonth,
  type PwdQueueInput,
  type PwdDayQueue,
  type WorkdayPace,
  type PwdDayInput,
  type PwdDayEstimate,
  type PwdDayDate,
  type PwdDetermination,
  type PwdDeterminationInput,
  type RfiClock,
  type RfiDay,
  type RfiEstimate,
  type PwdQueueEstimate,
  cohortMaturity,
  reportablePercentiles,
  COHORT_SHAPE,
  COHORT_SETTLED_MONTHS,
  rangeCaveat,
  rangeNoteOf,
  rangeNoteText,
  estimateNoteText,
  SERVED_MIN_JUDGED,
  type RangeNote,
  type EstimateNote,
  type ModelFacts,
  type PassedRange,
  type RangeCoverage,
  type MeasuredBucket,
  type QueueEstimate,
  type QueueEstimateInput,
  type QueuePosition,
  type CohortMaturity,
  type CohortStat,
  type DolFrontier,
  type EstimateModel,
  type DecisionDay,
  type MeasuredPace,
  type PaceEstimate,
  type PaceEstimateInput,
  type MeasuredRangeRow,
  type EstimateModelId,
  // ETA 9089 denial: reconsideration or BALCA review
  denialReviewStep,
  denialStanding,
  denialReviewDeadline,
  calculateDenialReviewDeadline,
  calculateBalcaRequestDeadline,
  type DenialReviewInput,
  type DenialReviewStep,
  // Premium processing's clock (8 CFR 106.4)
  I140_PREMIUM_BUSINESS_DAYS,
  PREMIUM_BUSINESS_DAYS,
  PREMIUM_FORMS,
  PREMIUM_FROM_PREREQUISITES,
  PREMIUM_TITLES,
  businessDaysLeft,
  i140PremiumClassOf,
  i140PremiumClock,
  i140PremiumCounts,
  isPremiumForm,
  isPremiumTitle,
  premiumActionDeadline,
  premiumBusinessDays,
  premiumClock,
  premiumDeadline,
  isPremiumBusinessDay,
  CLOSED_BY_ORDER_LINE,
  premiumEventKind,
  premiumEventsFromCase,
  premiumEventsFromStatuses,
  type I140PremiumClass,
  type PremiumClockState,
  type PremiumEvent,
  type PremiumEventKind,
  type PremiumForm,
  type PremiumI140Dates,
  PREMIUM_CHECK_FIELDS,
  casePremium,
  hasOtherPremiumClock,
  premiumCheckOf,
  premiumDeadlineLabel,
  premiumDecidedOn,
  premiumFieldsOf,
  premiumFiledOn,
  premiumFormOf,
  premiumKindOf,
  premiumNoun,
  premiumReceiptField,
  premiumUsualDays,
  type CasePremium,
  type CasePremiumFacts,
  type CasePremiumKind,
  type OtherPremiumKind,
  type PremiumCountedFrom,
  type PremiumFormDates,
} from './calculators';

// H-1B, LCA and H-2 cases: their date rules and the case kinds
export * from './calculators/h1b';
export * from './calculators/h2';
export * from './workVisa';
export * from './ac21';
// The form a request for evidence is on: the I-140's, or the I-485's
export * from './rfeForms';
export * from './openRequests';
export {
  WORK_VISA_DEADLINE_TYPES,
  WORK_VISA_DEADLINE_LABELS,
  WORK_VISA_OPENINGS,
  isWorkVisaDeadlineType,
  h1bEndsWhileI140Waits,
  workVisaDeadlines,
  type WorkVisaDeadline,
  type WorkVisaDeadlineCase,
  type WorkVisaDeadlineType,
} from './deadlines/workVisaDeadlines';

// A pending I-485's work permit renewal and the two cards' expiries: the rule and the central list's kinds
export * from './calculators/eadRenewal';
export {
  RENEWAL_DEADLINE_TYPES,
  RENEWAL_DEADLINE_LABELS,
  RENEWAL_DEADLINE_NOTES,
  RENEWAL_OPENINGS,
  RENEWAL_INPUT_FIELDS,
  isRenewalDeadlineType,
  renewalDeadlineDate,
  renewalFieldsOf,
  i485Standing,
  type I485Standing,
  type RenewalDeadlineCase,
  type RenewalDeadlineType,
  type RenewalInputField,
} from './deadlines/renewalDeadlines';

// The person's own passport, I-94 and visa stamp: the central list's kinds, behind PERSONAL_DOC_DATES_OPEN
export {
  PERSONAL_DOC_DEADLINE_TYPES,
  PERSONAL_DOC_DEADLINE_LABELS,
  PERSONAL_DOC_DEADLINE_NOTES,
  PERSONAL_DOC_FIELD_OF,
  isPersonalDocDeadlineType,
  personalDocDeadlineDate,
  type PersonalDocDeadlineType,
} from './deadlines/personalDocDeadlines';

// An I-751 case's 90 days to file and its conditional card's end: the central list's kinds, behind I751_ROAD
export {
  I751_DEADLINE_TYPES,
  I751_DEADLINE_LABELS,
  I751_DEADLINE_NOTES,
  isI751DeadlineType,
  i751DeadlineDate,
  type I751DeadlineType,
} from './deadlines/i751Deadlines';
// A K-1 case's day to marry by: the central list's kind (k1Road.ts is the rule)
export {
  K1_DEADLINE_TYPES,
  K1_DEADLINE_LABELS,
  K1_DEADLINE_NOTES,
  isK1DeadlineType,
  k1DeadlineDate,
  type K1DeadlineType,
} from './deadlines/k1Deadlines';

// A naturalization case's first day to file the N-400: the central list's kind, behind N400_ROAD
export {
  N400_DEADLINE_TYPES,
  N400_DEADLINE_LABELS,
  N400_DEADLINE_NOTES,
  isN400DeadlineType,
  n400DeadlineDate,
  type N400DeadlineType,
} from './deadlines/n400Deadlines';

// An OPT case's card, unemployment limit and STEM reports: the central list's kinds, behind OPT_ROAD
export {
  OPT_DEADLINE_TYPES,
  OPT_DEADLINE_LABELS,
  OPT_DEADLINE_NOTES,
  isOptDeadlineType,
  optDeadlineDate,
  type OptDeadlineType,
} from './deadlines/optDeadlines';

// ============================================================================
// VALIDATORS
// ============================================================================

export {
  // PWD
  validatePWD,
  pwdExpirationDoubt,
  type PWDValidationInput,
  // Recruitment
  validateRecruitment,
  type RecruitmentValidationInput,
  // Professional methods (V-PROF rules)
  validateProfessionalMethods,
  type ProfessionalMethodsInput,
  // ETA 9089
  validateETA9089,
  type ETA9089ValidationInput,
  // I-140
  validateI140,
  type I140ValidationInput,
  // RFI
  validateRFI,
  type RFIValidationInput,
  // RFE
  validateRFE,
  type RFEValidationInput,
  // Past the I-140
  validateGreenCard,
  type GreenCardValidationInput,
  // A family-based case's I-130, and the line between the two kinds
  validateFamily,
  type FamilyValidationInput,
  // Full case validation
  validateCase,
  type CaseData as ValidationCaseData,
} from './validators';

// ============================================================================
// FIELD MAPPING UTILITIES
// ============================================================================

export {
  mapToValidatorFormat,
  workVisaDatesOf,
  type CamelCaseFields,
} from './utils/fieldMapper';

// ============================================================================
// RECRUITMENT COMPLETENESS
// ============================================================================

export {
  isRecruitmentComplete,
  isBasicRecruitmentComplete,
  isProfessionalRecruitmentComplete,
  ADDITIONAL_STEPS_REQUIRED,
  additionalStepOf,
  additionalStepsNamed,
  additionalStepsTaken,
  hasRecruitmentStep,
  type RecruitmentCheckInput,
} from './recruitment/isRecruitmentComplete';

export {
  recruitmentDaysOf,
  recruitmentStanding,
  type MissingRecruitmentDay,
  type RecruitmentDays,
  type RecruitmentPart,
  type RecruitmentPartKey,
  type RecruitmentStanding,
} from './recruitment/standing';

export { cantFileLine, filingShut, notBegunLine, type FilingShut } from './recruitment/filingShut';

export {
  secondAdInJournal,
  adOnSunday,
  AD_OF_FIELD,
  dayMustBeSunday,
  secondAdMinGapDays,
  adWords,
  adName,
  otherAdName,
  shortAdName,
  JOURNAL_AD_NAME,
  JOURNAL_AD_RULE,
  NO_SUNDAY_PAPER_RULE,
  NO_SUNDAY_PAPER_LABEL,
  type Ad,
  type AdChoices,
} from './recruitment/adChoices';

// ============================================================================
// METHOD CATEGORIES
// ============================================================================

export {
  DATE_RANGE_METHODS,
  SUB_ENTRY_METHODS,
  getMethodCategory,
  type DateRangeMethod,
  type SubEntryMethod,
} from './recruitment/methodCategories';

// ============================================================================
// STATUS CALCULATION
// ============================================================================

export {
  calculateAutoStatus,
  firstStageOf,
  calculateGreenCardStatus,
  getWaitingPeriod,
  shownProgress,
  type StatusCalculationInput,
  type AutoStatusResult,
  type WaitingPeriod,
} from './statusCalculation';

// ============================================================================
// DEADLINE EXTRACTION & SUPERSESSION
// ============================================================================

export {
  // Types
  type DeadlineType,
  type PermDeadlineType,
  type RfiEntry,
  type RfeEntry,
  type CaseDataForDeadlines,
  type ExtractedDeadline,
  type DeadlineActiveStatus,
  type SupersessionReason,
  type TimezoneRule,
  DEADLINE_LABELS,
  SUPERSESSION_REASONS,
  // Supersession logic
  isDeadlineActive,
  getActiveRfiEntry,
  getActiveRfeEntry,
  hasAnyActiveDeadline,
  // Extraction
  extractActiveDeadlines,
  getActiveDeadlineTypes,
  shouldRemindForDeadline,
  extractReminderDeadlines,
  isFilingOpening,
  daysBetween,
  getTodayISO,
  // What a weekend or holiday on the I-140's last day is worth
  i140LastDayNote,
  // One input builder for every surface
  buildDeadlineInput,
  type LooseDeadlineCaseData,
  // Timezone rules
  getTimezoneDisplayLabel,
} from './deadlines';
