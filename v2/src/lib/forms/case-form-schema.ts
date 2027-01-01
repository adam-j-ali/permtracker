/**
 * Case Form Zod Schema
 *
 * Comprehensive validation schemas for case add/edit forms.
 * Integrates with lib/perm validators for PERM-specific rules.
 */
import { generateNoteId } from './noteId';
import { z } from 'zod';
import { format, parseISO } from 'date-fns';
import type { Id } from '@convex/_generated/dataModel';
import { formatInt } from '@convex/lib/format';
import { isSocCode } from '@convex/lib/socCode';
import { inWords } from '@convex/lib/perm/utils/validation';
import { INPUT_LIMITS } from '@convex/lib/validation';
import {
  CASE_BASES,
  EB_CATEGORIES,
  FAMILY_CATEGORIES,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_PATHS,
  I140_CATEGORIES,
  isCountryCode,
  needsLaborCertification,
} from '@convex/lib/perm/greenCard';
import { POST_SLUG } from '@convex/lib/consularReport';
import { NVC_NUMBER_ASK, isNvcCaseNumber } from '@convex/lib/nvcNumber';
import { ASYLUM_COURT_LABELS, adjournmentCode } from '@convex/lib/asylumCourt';
import { CASE_OUTCOME_LABELS } from '@convex/lib/caseOutcomes';
import { CITIZENSHIP_LABEL } from '@convex/lib/citizenship';
import { PWD_REVIEW_STEPS, SUPERVISED_LABELS } from '@convex/lib/dolReviewSteps';
import { VISA_REFUSAL_LABELS } from '@convex/lib/visaRefusal';
import { PETITION_KIND_LABEL } from '@convex/lib/petitionKind';
import { COURT_SLUG, HEARINGS_MAX, HEARING_KINDS } from '@convex/lib/courtHearings';
import {
  CASE_TYPES,
  WORK_VISA_DATE_FIELDS,
  WORK_VISA_FIELD_LABELS,
  WORK_VISA_NUMBER_FIELDS,
  type WorkVisaDateField,
  type WorkVisaNumberField,
} from '@convex/lib/perm/workVisa';
import { workVisaDatesOf } from '@convex/lib/perm/utils/fieldMapper';
import { premiumCheckOf } from '@convex/lib/perm/calculators/casePremium';
import { PREMIUM_START_LABELS } from '@convex/lib/premiumForms';
import { LATER_DECISION_LABELS } from '@convex/lib/laterDecisions';
import { STEP_DETAIL_LABELS } from '@convex/lib/stepDetails';
import { dolRequestsLeft, requestsLeft } from '@convex/lib/perm/openRequests';
import { namedRfeForm, REQUEST_NOTICES, requestNoun, RFE_ENTRY_FORMS, RFE_FIELD_PREFIX, rfeFormOf, rfeValidatorDates } from '@convex/lib/perm/rfeForms';
import {
  validateCase,
  validateProfessionalMethods,
  type ValidationIssue as PermValidationIssue,
  getFirstRecruitmentDate,
  getFirstRecruitmentStepForPwd,
  pwdStepLimitFromCase,
  calculateStepDeadlineUnderPwd,
  getLastRecruitmentDate,
  lastStepToBegin,
  methodFirstDay,
  secondAdInJournal,
  adWords,
  dayMustBeSunday,
  isISODateString,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  CASE_STATUSES,
  PROGRESS_STATUSES,
} from '../perm';
import { getMethodCategory } from '@convex/lib/perm/recruitment/methodCategories';
import { captureError } from '@/lib/sentry';

// Re-export isISODateString for backward compatibility
export { isISODateString };

/**
 * Check if a date string represents a Sunday.
 */
export function isSunday(dateStr: string): boolean {
  if (!isISODateString(dateStr)) {
    return false;
  }
  const date = new Date(dateStr + 'T00:00:00');
  return date.getDay() === 0;
}

// ============================================================================
// Zod Schema Factories
// ============================================================================

const ISO_DATE_MESSAGE = 'Invalid date. Please select a valid date.';

/** Create an optional date schema with custom validation */
function createOptionalDateSchema(
  validate: (val: string) => boolean = isISODateString,
  message: string = ISO_DATE_MESSAGE
) {
  return z
    .string()
    .optional()
    .refine((val) => !val || validate(val), { message });
}

const isoDateSchema = z.string().refine(isISODateString, { message: ISO_DATE_MESSAGE });
const optionalIsoDateSchema = createOptionalDateSchema();
const SUNDAY_MESSAGE = 'Date must be a Sunday';

// ============================================================================
// Schema Definitions
// ============================================================================

/**
 * Note priority levels
 */
export const NOTE_PRIORITIES = ['high', 'medium', 'low'] as const;
export type NotePriority = (typeof NOTE_PRIORITIES)[number];

/**
 * Note categories
 */
export const NOTE_CATEGORIES = [
  'follow-up',
  'document',
  'client',
  'internal',
  'deadline',
  'other',
] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

/**
 * Human-readable labels for note categories
 */
export const NOTE_CATEGORY_LABELS: Record<NoteCategory, string> = {
  'follow-up': 'Follow-up',
  'document': 'Document needed',
  'client': 'Client communication',
  'internal': 'Internal',
  'deadline': 'Deadline',
  'other': 'Other',
};

const noteSchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1).max(5000, 'Note must be 5,000 characters or less'),
  createdAt: z.number(),
  status: z.enum(['pending', 'done', 'deleted']),
  // Extended fields for full journal functionality (optional for backward compatibility)
  priority: z.enum(['high', 'medium', 'low']).optional(),
  category: z
    .enum(['follow-up', 'document', 'client', 'internal', 'deadline', 'other'])
    .optional(),
  dueDate: optionalIsoDateSchema, // Optional due date for task-like notes
});

/** The most characters each recruitment text holds; the box that takes it says so near the limit (CharLimit). */
export const PUBLICATION_NAME_MAX = 200;
export const METHOD_DESCRIPTION_MAX = 1000;
/** One airing of a radio or television ad. */
export const AIRING_DESCRIPTION_MAX = 500;

const subEntrySchema = z.object({
  date: z.string().refine((val) => !val || isISODateString(val), { message: ISO_DATE_MESSAGE }),
  description: z.string().max(AIRING_DESCRIPTION_MAX, `Description must be ${AIRING_DESCRIPTION_MAX} characters or less`).optional(),
});

const additionalRecruitmentMethodSchema = z.object({
  method: z.string().min(1, 'Method is required').max(200, 'Method must be 200 characters or less'),
  date: z.string().refine((val) => !val || isISODateString(val), { message: ISO_DATE_MESSAGE }), // Empty for date-range/sub-entry methods
  description: z.string().max(METHOD_DESCRIPTION_MAX, `Description must be ${formatInt(METHOD_DESCRIPTION_MAX)} characters or less`).optional(),
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  subEntries: z.array(subEntrySchema).optional(),
});

/** V-RFI-03 and V-RFE-03 on a request already answered: the validators judge each list's open one alone. */
const answeredOnceItCame = (e: { receivedDate: string; responseSubmittedDate?: string }) =>
  !e.responseSubmittedDate || e.responseSubmittedDate >= e.receivedDate;
const ANSWERED_TOO_EARLY = { path: ['responseSubmittedDate'], message: "The answer can't be before the day the request came" };

/**
 * RFI entry schema - due date filled in as received + 30 days, replaced by the day DOL's letter prints.
 * One active entry at a time (no responseSubmittedDate).
 */
const rfiEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().max(200, 'Title must be 200 characters or less').optional(),
  description: z.string().max(2000, 'Description must be 2,000 characters or less').optional(),
  notes: z.string().max(2000, 'Notes must be 2,000 characters or less').optional(),
  receivedDate: isoDateSchema,
  responseDueDate: isoDateSchema, // Filled in: +30 days
  responseSubmittedDate: optionalIsoDateSchema,
  createdAt: z.number(),
}).refine(answeredOnceItCame, ANSWERED_TOO_EARLY);

/**
 * RFE entry schema - editable due date.
 * One active entry at a time (no responseSubmittedDate).
 */
const rfeEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().max(200, 'Title must be 200 characters or less').optional(),
  description: z.string().max(2000, 'Description must be 2,000 characters or less').optional(),
  notes: z.string().max(2000, 'Notes must be 2,000 characters or less').optional(),
  receivedDate: isoDateSchema,
  responseDueDate: isoDateSchema, // USER EDITABLE
  responseSubmittedDate: optionalIsoDateSchema,
  createdAt: z.number(),
  // The form the request is on (rfeForms.ts); an entry naming none, as the I-140 section adds, is the I-140's
  form: z.enum(RFE_ENTRY_FORMS).optional(),
  // A notice of intent to deny or revoke instead of a request (convex/lib/laterDecisions.ts)
  notice: z.enum(REQUEST_NOTICES).optional(),
}).refine(answeredOnceItCame, ANSWERED_TOO_EARLY);

/**
 * An immigration court hearing (convex/lib/courtHearings.ts): its day and its kind, and nothing typed, so no field
 * invites an A-number.
 */
const courtHearingSchema = z.object({
  id: z.string().min(1),
  // A plain string while it's typed (a new hearing starts with no day), refused on save until it's a real day.
  date: z.string().refine((d): boolean => isISODateString(d), { message: 'Pick the day of the hearing.' }),
  kind: z.enum(HEARING_KINDS),
  // How it ended, by EOIR's code (convex/lib/asylumCourt.ts), offered only on an asylum case while its switch is on.
  adjournment: z.string().refine((c) => !c || adjournmentCode(c) !== null, 'Pick the code from the list').optional(),
});

export type CourtHearingEntry = z.infer<typeof courtHearingSchema>;

export type NoteEntry = z.infer<typeof noteSchema>;

export { generateNoteId };

export type RFIEntry = z.infer<typeof rfiEntrySchema>;
export type RFEEntry = z.infer<typeof rfeEntrySchema>;

/**
 * Main case form schema.
 * Matches the Convex cases table structure.
 */
/** An H-1B or H-2 case's dates and numbers (convex/lib/perm/workVisa.ts), each optional like the green card's. */
const workVisaDates = Object.fromEntries(WORK_VISA_DATE_FIELDS.map((f) => [f, optionalIsoDateSchema])) as Record<
  WorkVisaDateField,
  typeof optionalIsoDateSchema
>;
const workVisaNumberSchema = z.string().max(50, 'A case or receipt number must be 50 characters or less').optional();
const workVisaNumbers = Object.fromEntries(WORK_VISA_NUMBER_FIELDS.map((f) => [f, workVisaNumberSchema])) as Record<
  WorkVisaNumberField,
  typeof workVisaNumberSchema
>;

/** A title-length field at the server's own cap (INPUT_LIMITS.SHORT in convex/lib/validation.ts). */
function shortText(label: string) {
  return z.string().max(INPUT_LIMITS.SHORT, `${label} must be ${INPUT_LIMITS.SHORT} characters or less`);
}

export const caseFormSchema = z
  .object({
    // Who and what: each optional, since a person tracking their own case may know neither the employer nor the job
    employerName: shortText('Employer name').optional().default(''),
    beneficiaryIdentifier: shortText('Foreign worker ID').optional().default(''),
    positionTitle: shortText('Position title').optional().default(''),
    caseStatus: z.enum(CASE_STATUSES),
    progressStatus: z.enum(PROGRESS_STATUSES),

    // Optional string fields
    caseNumber: z.string().max(50, 'Case number must be 50 characters or less').optional(),
    internalCaseNumber: z.string().max(50, 'Internal case number must be 50 characters or less').optional(),
    employerFein: z.string().max(20, 'FEIN must be 20 characters or less').optional(),
    socCode: z.string().refine((c) => !c.trim() || isSocCode(c), 'SOC code must be a code such as 15-1252').optional(),
    socTitle: shortText('SOC title').optional(),
    jobOrderState: z.string().max(50, 'Job order state must be 50 characters or less').optional(),
    progressStatusOverride: z.boolean().optional(),

    // PWD dates
    pwdFilingDate: optionalIsoDateSchema,
    pwdDeterminationDate: optionalIsoDateSchema,
    pwdExpirationDate: optionalIsoDateSchema,
    pwdRfiReceivedDate: optionalIsoDateSchema,
    pwdRfiDueDate: optionalIsoDateSchema,
    pwdRfiSubmittedDate: optionalIsoDateSchema,
    pwdCaseNumber: z.string().max(50, 'PWD case number must be 50 characters or less').optional(),
    pwdWageAmount: z.number().optional(),
    // The wage the employer offers, offered only while OFFERED_WAGE_OPEN is on (convex/lib/offeredWage.ts).
    offeredWageAmount: z.number().optional(),
    pwdWageLevel: z.string().optional(),

    // Recruitment - Job Order
    jobOrderStartDate: optionalIsoDateSchema,
    jobOrderEndDate: optionalIsoDateSchema,

    // Recruitment - newspaper ads. Which of them must be Sundays depends on the case's choices: validateAds, below
    sundayAdFirstDate: optionalIsoDateSchema,
    sundayAdSecondDate: optionalIsoDateSchema,
    sundayAdSecondInJournal: z.boolean().optional(),
    noSundayPaper: z.boolean().optional(),
    sundayAdJournalName: z.string().max(PUBLICATION_NAME_MAX, `Journal name must be ${PUBLICATION_NAME_MAX} characters or less`).optional(),
    sundayAdNewspaper: z.string().max(PUBLICATION_NAME_MAX, `Newspaper name must be ${PUBLICATION_NAME_MAX} characters or less`).optional(),

    // Recruitment - Additional Methods
    additionalRecruitmentStartDate: optionalIsoDateSchema,
    additionalRecruitmentEndDate: optionalIsoDateSchema,
    additionalRecruitmentMethods: z.array(additionalRecruitmentMethodSchema),
    recruitmentNotes: z.string().max(2000, 'Recruitment notes must be 2,000 characters or less').optional(),
    recruitmentApplicantsCount: z.number().int().min(0).default(0),
    recruitmentSummaryCustom: z.string().max(2000, 'Recruitment summary must be 2,000 characters or less').optional(),

    // Professional occupation
    isProfessionalOccupation: z.boolean(),

    // Notice of Filing
    noticeOfFilingStartDate: optionalIsoDateSchema,
    noticeOfFilingEndDate: optionalIsoDateSchema,

    // ETA 9089
    eta9089FilingDate: optionalIsoDateSchema,
    eta9089AuditDate: optionalIsoDateSchema,
    eta9089AuditDueDate: optionalIsoDateSchema,
    eta9089AuditResponseDate: optionalIsoDateSchema,
    eta9089CertificationDate: optionalIsoDateSchema,
    eta9089ExpirationDate: optionalIsoDateSchema,
    eta9089DenialDate: optionalIsoDateSchema,
    eta9089ReconsiderationDate: optionalIsoDateSchema,
    eta9089ReconsiderationDeniedDate: optionalIsoDateSchema,
    eta9089BalcaRequestDate: optionalIsoDateSchema,
    eta9089CaseNumber: z.string().max(50, 'ETA 9089 case number must be 50 characters or less').optional(),

    // RFI entries (30 days filled in, one active at a time)
    rfiEntries: z.array(rfiEntrySchema),

    // RFE entries (editable due date, one active at a time)
    rfeEntries: z.array(rfeEntrySchema),

    // I-140
    i140FilingDate: optionalIsoDateSchema,
    i140ReceiptDate: optionalIsoDateSchema,
    i140ReceiptNumber: z.string().max(50, 'I-140 receipt number must be 50 characters or less').optional(),
    i140ApprovalDate: optionalIsoDateSchema,
    i140DenialDate: optionalIsoDateSchema,
    i140Category: z.enum(I140_CATEGORIES).optional(),
    i140ServiceCenter: z.string().max(100, 'Service center must be 100 characters or less').optional(),
    i140PremiumProcessing: z.boolean().optional(),
    // Premium asked for after filing: the day USCIS received the I-907, which starts the premium clock
    i140I907ReceivedDate: optionalIsoDateSchema,
    retainedPriorityDate: optionalIsoDateSchema,

    // The basis, chosen once (absent is employment-based), and a family case's I-130 (convex/lib/perm/greenCard.ts)
    caseBasis: z.enum(CASE_BASES).optional(),
    familyCategory: z.enum(FAMILY_CATEGORIES).optional(),
    i130FilingDate: optionalIsoDateSchema,
    i130ReceiptDate: optionalIsoDateSchema,
    i130ReceiptNumber: z.string().max(50, 'I-130 receipt number must be 50 characters or less').optional(),
    i130ApprovalDate: optionalIsoDateSchema,
    i130DenialDate: optionalIsoDateSchema,

    // Past the I-140 (convex/lib/perm/greenCard.ts): the path, the category, the countries, the dates, the receipts
    greenCardPath: z.enum(GREEN_CARD_PATHS).optional(),
    ebCategory: z.enum(EB_CATEGORIES).optional(),
    countryOfBirth: z.string().refine((c) => !c || isCountryCode(c), 'Pick a country from the list').optional(),
    chargeabilityCountry: z.string().refine((c) => !c || isCountryCode(c), 'Pick a country from the list').optional(),
    // The person's country of citizenship, offered only while CITIZENSHIP_OPEN is on (convex/lib/citizenship.ts)
    citizenshipCountry: z.string().refine((c) => !c || isCountryCode(c), 'Pick a country from the list').optional(),
    i485FilingDate: optionalIsoDateSchema,
    i485ReceiptDate: optionalIsoDateSchema,
    i485BiometricsDate: optionalIsoDateSchema,
    i485InterviewDate: optionalIsoDateSchema,
    i485TransferDate: optionalIsoDateSchema,
    i485ApprovalDate: optionalIsoDateSchema,
    i485DenialDate: optionalIsoDateSchema,
    eadFilingDate: optionalIsoDateSchema,
    eadApprovalDate: optionalIsoDateSchema,
    eadExpirationDate: optionalIsoDateSchema,
    eadBiometricsDate: optionalIsoDateSchema,
    eadReceivedDate: optionalIsoDateSchema,
    apFilingDate: optionalIsoDateSchema,
    apApprovalDate: optionalIsoDateSchema,
    apExpirationDate: optionalIsoDateSchema,
    apBiometricsDate: optionalIsoDateSchema,
    apReceivedDate: optionalIsoDateSchema,
    nvcSentDate: optionalIsoDateSchema,
    nvcReceivedDate: optionalIsoDateSchema,
    nvcWelcomeLetterDate: optionalIsoDateSchema,
    nvcFeesPaidDate: optionalIsoDateSchema,
    ds260SubmittedDate: optionalIsoDateSchema,
    nvcDocumentarilyCompleteDate: optionalIsoDateSchema,
    consularInterviewLetterDate: optionalIsoDateSchema,
    consularInterviewDate: optionalIsoDateSchema,
    consularAdminProcessingDate: optionalIsoDateSchema,
    // Held for the Privacy Policy (CONSULAR_DETAILS_OPEN): the form shows them only once it's on.
    visaIssuedDate: optionalIsoDateSchema,
    usEntryDate: optionalIsoDateSchema,
    consularPost: z.string().refine((p) => !p || POST_SLUG.test(p), 'Pick a consulate from the list').optional(),
    nvcCaseNumber: z.string().refine((n) => !n || isNvcCaseNumber(n), NVC_NUMBER_ASK).optional(),
    // An immigration court case (HEARING_DATES_OPEN): the form shows them only while it's on.
    immigrationCourt: z.string().refine((c) => !c || COURT_SLUG.test(c), 'Pick the court from the list').optional(),
    // An asylum case's judge's decision and a remand (ASYLUM_COURT_CLOCK_OPEN, convex/lib/asylumCourt.ts).
    asylumJudgeDecisionDate: optionalIsoDateSchema,
    asylumRemandDate: optionalIsoDateSchema,
    // How a case was decided and its Notice to Appear (CASE_OUTCOMES_OPEN, convex/lib/caseOutcomes.ts); the save holds each to its list.
    asylumOfficeOutcome: z.string().optional(),
    noticeToAppearDate: optionalIsoDateSchema,
    judgeOutcome: z.string().optional(),
    // What was decided later (convex/lib/laterDecisions.ts); the save judges each day.
    petitionRevokedDate: optionalIsoDateSchema,
    eadDenialDate: optionalIsoDateSchema,
    apDenialDate: optionalIsoDateSchema,
    eta9089BalcaDecisionDate: optionalIsoDateSchema,
    h2PetitionDenialDate: optionalIsoDateSchema,
    // A visa refused at the consulate (VISA_REFUSAL_OPEN, convex/lib/visaRefusal.ts); the save holds the ground to its list.
    visaRefusalDate: optionalIsoDateSchema,
    visaRefusalGround: z.string().optional(),
    // Which kind of petition an EB-4 or H-1B case is (PETITION_KIND_OPEN, convex/lib/petitionKind.ts); the save holds it to its list.
    petitionKind: z.string().optional(),
    // A wage review and supervised recruitment (DOL_REVIEW_STEPS_OPEN, convex/lib/dolReviewSteps.ts); the save holds each answer to its list.
    pwdRedeterminationAskedDate: optionalIsoDateSchema,
    pwdRedeterminationAnsweredDate: optionalIsoDateSchema,
    pwdRedeterminationOutcome: z.string().optional(),
    pwdDirectorAskedDate: optionalIsoDateSchema,
    pwdDirectorAnsweredDate: optionalIsoDateSchema,
    pwdDirectorOutcome: z.string().optional(),
    pwdBalcaAskedDate: optionalIsoDateSchema,
    pwdBalcaAnsweredDate: optionalIsoDateSchema,
    pwdBalcaOutcome: z.string().optional(),
    supervisedNoticeDate: optionalIsoDateSchema,
    supervisedAdDueDate: optionalIsoDateSchema,
    supervisedAdSentDate: optionalIsoDateSchema,
    supervisedReportAskedDate: optionalIsoDateSchema,
    supervisedReportDueDate: optionalIsoDateSchema,
    supervisedReportSentDate: optionalIsoDateSchema,
    courtHearings: z.array(courtHearingSchema).max(HEARINGS_MAX, `A case keeps at most ${HEARINGS_MAX} hearings`).optional(),
    // An H-1B or H-2 case (convex/lib/perm/workVisa.ts): the form offers them only while WORK_VISA_CASES_OPEN is on.
    caseType: z.enum(CASE_TYPES).optional(),
    ...workVisaDates,
    ...workVisaNumbers,
    // The day USCIS received the I-907 on an H-1B or H-2B petition, offered only while PREMIUM_FORMS_OPEN is on
    // (convex/lib/premiumForms.ts).
    premiumStartDate: optionalIsoDateSchema,
    // An asylum case's fingerprints, an I-130's interview and an I-907's receipt (STEP_DETAILS_OPEN, convex/lib/stepDetails.ts).
    asylumBiometricsDate: optionalIsoDateSchema,
    i130InterviewDate: optionalIsoDateSchema,
    i907ReceiptNumber: z.string().optional(),
    h1bRecapturedDays: z
      .number()
      .int('Days abroad are whole days')
      .min(0, 'Days abroad can\'t be negative')
      .max(2190, 'Days abroad can\'t be more than the six years themselves')
      .optional(),
    cardProducedDate: optionalIsoDateSchema,
    cardReceivedDate: optionalIsoDateSchema,
    i485ReceiptNumber: z.string().max(50, 'I-485 receipt number must be 50 characters or less').optional(),
    i485jReceiptNumber: z.string().max(50, 'Supplement J receipt number must be 50 characters or less').optional(),
    eadReceiptNumber: z.string().max(50, 'Work permit receipt number must be 50 characters or less').optional(),
    apReceiptNumber: z.string().max(50, 'Travel document receipt number must be 50 characters or less').optional(),

    // Organization & Metadata
    priorityLevel: z.enum(['low', 'normal', 'high', 'urgent']),
    isFavorite: z.boolean(),
    notes: z.array(noteSchema),
    tags: z.array(z.string().max(100)),
    calendarSyncEnabled: z.boolean(),
    showOnTimeline: z.boolean(),

    // Job Description (for PERM postings)
    jobDescriptionPositionTitle: shortText('Job description position title').optional(),
    jobDescription: z
      .string()
      .max(INPUT_LIMITS.LONG, `Job description must be ${INPUT_LIMITS.LONG.toLocaleString('en-US')} characters or less`)
      .optional(),
    jobDescriptionTemplateId: z.custom<Id<"jobDescriptionTemplates">>().optional(), // Template ID reference
  })
  .superRefine((data, ctx) => {
    validateAds(data, ctx);
    if (data.isProfessionalOccupation) {
      validateRecruitmentMethodRequiredDates(data, ctx);
      validateProfessionalRecruitment(data, ctx);
    }
  });

// ============================================================================
// Cross-field Validation Helpers
// ============================================================================

// Use a partial type that captures the fields needed for cross-validation
interface CrossValidationData {
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  additionalRecruitmentMethods?: Array<{
    method?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    subEntries?: Array<{ date: string; description?: string }>;
  }>;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  jobOrderStartDate?: string;
  noticeOfFilingStartDate?: string;
  isProfessionalOccupation?: boolean;
}
type ValidationContext = z.RefinementCtx;

/**
 * The ads' days and their order, by the case's choices (convex/lib/perm/recruitment/adChoices.ts). A journal ad has no
 * order to the other.
 */
function validateAds(data: CrossValidationData, ctx: ValidationContext): void {
  for (const field of ['sundayAdFirstDate', 'sundayAdSecondDate'] as const) {
    const day = data[field];
    if (day && dayMustBeSunday(field, data) && !isSunday(day)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: SUNDAY_MESSAGE, path: [field] });
    }
  }
  if (secondAdInJournal(data)) return;
  if (!data.sundayAdFirstDate || !data.sundayAdSecondDate) return;
  if (new Date(data.sundayAdSecondDate) <= new Date(data.sundayAdFirstDate)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: adWords('Second Sunday ad must be after first Sunday ad', data),
      path: ['sundayAdSecondDate'],
    });
  }
}

/** Validate required dates for each recruitment method based on its category */
function validateRecruitmentMethodRequiredDates(data: CrossValidationData, ctx: ValidationContext): void {
  if (!data.additionalRecruitmentMethods) return;

  data.additionalRecruitmentMethods.forEach((method, index) => {
    if (!method.method) return; // Empty slot — no validation needed

    const category = getMethodCategory(method.method);

    if (category === 'single-date') {
      if (!method.date) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Date is required',
          path: ['additionalRecruitmentMethods', index, 'date'],
        });
      }
    } else if (category === 'date-range') {
      if (!method.startDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Start date is required',
          path: ['additionalRecruitmentMethods', index, 'startDate'],
        });
      }
    } else if (category === 'sub-entries') {
      const hasValidEntry = method.subEntries?.some(s => !!s.date) ?? false;
      if (!hasValidEntry) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'At least one broadcast date is required',
          path: ['additionalRecruitmentMethods', index, 'subEntries', 0, 'date'],
        });
      }
    }
  });
}

/**
 * What the form would refuse on a professional case's recruitment steps: a missing date, or one outside the days it has
 * to fall in. The server checks only the newspaper ads, so anything else that writes these steps asks here.
 */
export function recruitmentMethodProblems(data: CrossValidationData): { index: number; message: string }[] {
  const problems: { index: number; message: string }[] = [];
  const ctx = {
    addIssue: (issue: { path?: PropertyKey[]; message?: string }) =>
      problems.push({ index: Number(issue.path?.[1]), message: issue.message ?? '' }),
  } as unknown as ValidationContext;
  if (data.isProfessionalOccupation) {
    validateRecruitmentMethodRequiredDates(data, ctx);
    validateProfessionalRecruitment(data, ctx);
  }
  return problems;
}

/** Validate professional occupation recruitment fields */
function validateProfessionalRecruitment(data: CrossValidationData, ctx: ValidationContext): void {
  // Validate additional recruitment date range
  if (data.additionalRecruitmentStartDate && data.additionalRecruitmentEndDate) {
    if (new Date(data.additionalRecruitmentEndDate) < new Date(data.additionalRecruitmentStartDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'End date must be on or after start date',
        path: ['additionalRecruitmentEndDate'],
      });
    }
  }

  // Validate individual method dates
  if (!data.additionalRecruitmentMethods || data.additionalRecruitmentMethods.length === 0) return;

  const pwdDate = data.pwdDeterminationDate ? new Date(data.pwdDeterminationDate) : null;

  // The last step to begin may fall wholly inside the 30 days before filing; every other one has only to begin before them.
  const lastToBegin = lastStepToBegin(data.additionalRecruitmentMethods);

  // The last day to begin, and the last day to end
  const normalMaxInfo = calculateMethodMaxDate(data, false);
  const specialMaxInfo = calculateMethodMaxDate(data, true);

  data.additionalRecruitmentMethods.forEach((method, index) => {
    const beginByInfo = index === lastToBegin ? specialMaxInfo : normalMaxInfo;
    /** The limit a day of this step is past, if any: the first day has to be in time to begin, the rest to end. */
    const passed = (date: string, begins: boolean) =>
      [specialMaxInfo, ...(begins ? [beginByInfo] : [])].find((info) => info && new Date(date) > info.date) ?? null;
    const byDay = (info: NonNullable<ReturnType<typeof passed>>) => `on or before ${format(parseISO(info.dateStr), 'MMM d, yyyy')} (${info.reason})`;

    // Validate single-date methods
    if (method.date) {
      const methodDate = new Date(method.date);
      if (pwdDate && methodDate < pwdDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Method date must be on or after PWD determination (${inWords(data.pwdDeterminationDate)})`,
          path: ['additionalRecruitmentMethods', index, 'date'],
        });
      }
      const late = passed(method.date, true);
      if (late) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Method date must be ${byDay(late)}`,
          path: ['additionalRecruitmentMethods', index, 'date'],
        });
      }
    }

    // Validate date-range methods (startDate/endDate)
    if (method.startDate) {
      const startDate = new Date(method.startDate);
      if (pwdDate && startDate < pwdDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Start date must be after PWD determination (${inWords(data.pwdDeterminationDate)})`,
          path: ['additionalRecruitmentMethods', index, 'startDate'],
        });
      }
      const late = passed(method.startDate, true);
      if (late) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Start date must be ${byDay(late)}`,
          path: ['additionalRecruitmentMethods', index, 'startDate'],
        });
      }
    }
    if (method.endDate) {
      const endDate = new Date(method.endDate);
      if (method.startDate && endDate < new Date(method.startDate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date must be on or after start date',
          path: ['additionalRecruitmentMethods', index, 'endDate'],
        });
      }
      // An end with no start stands for the whole step.
      const late = passed(method.endDate, !method.startDate);
      if (late) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `End date must be ${byDay(late)}`,
          path: ['additionalRecruitmentMethods', index, 'endDate'],
        });
      }
    }

    // Validate sub-entry methods
    if (method.subEntries) {
      const firstDay = methodFirstDay(method);
      method.subEntries.forEach((entry, subIndex) => {
        if (!entry.date) return;
        const entryDate = new Date(entry.date);
        if (pwdDate && entryDate < pwdDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Entry date must be after PWD determination (${inWords(data.pwdDeterminationDate)})`,
            path: ['additionalRecruitmentMethods', index, 'subEntries', subIndex, 'date'],
          });
        }
        const late = passed(entry.date, entry.date === firstDay);
        if (late) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Entry date must be ${byDay(late)}`,
            path: ['additionalRecruitmentMethods', index, 'subEntries', subIndex, 'date'],
          });
        }
      });
    }
  });
}

/**
 * Calculate maximum allowed date for recruitment methods.
 *
 * @param data - Form data
 * @param isSpecial - If true, the last day a step may end, and the last to
 *                    begin may begin: first+180 (the PWD itself while it limits
 *                    the case). If false, the last day every other step may
 *                    begin: first+150 (PWD-30 while it limits the case). The PWD rule
 *                    is pwdStepLimitFromCase (convex/lib/perm/dates/pwdValidity.ts).
 */
function calculateMethodMaxDate(
  data: CrossValidationData,
  isSpecial: boolean
): { date: Date; dateStr: string; reason: string } | null {
  const daysFromFirst = isSpecial ? FILING_WINDOW_CLOSE_DAYS : RECRUITMENT_WINDOW_DAYS;
  const pwdBuffer = isSpecial ? 0 : PWD_RECRUITMENT_BUFFER_DAYS;

  const { date: dateStr, limitedBy } = calculateStepDeadlineUnderPwd(
    getFirstRecruitmentDate(data),
    pwdStepLimitFromCase(data),
    { daysFromRecruitment: daysFromFirst, daysBeforePwd: pwdBuffer, isSunday: false },
  );
  if (!dateStr) return null;

  const extended = isSpecial ? ' (extended deadline)' : '';
  const reason =
    limitedBy === 'pwd-begin'
      ? 'recruitment has to begin by the PWD expiration'
      : limitedBy === 'pwd'
        ? isSpecial
          ? 'PWD expiration (extended deadline)'
          : `${pwdBuffer} days before PWD expiration`
        : `${daysFromFirst} days from first recruitment${extended}`;

  return { date: new Date(dateStr), dateStr, reason };
}

// ============================================================================
// Types
// ============================================================================

/**
 * Inferred type from Zod schema - form input data.
 */
export type CaseFormData = z.infer<typeof caseFormSchema>;

/**
 * Individual field error.
 */
export interface FieldError {
  field: string;
  message: string;
  ruleId?: string;
}

/**
 * Combined validation result from Zod + lib/perm.
 */
export interface CaseFormErrors {
  valid: boolean;
  errors: FieldError[];
  warnings: FieldError[];
}

// ============================================================================
// Field Labels
// ============================================================================

/**
 * Human-readable field labels for validation error messages.
 * Used by ErrorSummary and validation logging.
 */
/** A wage review's three fields, each named for its review: "BALCA review, asked". */
const WAGE_REVIEW_LABELS: Record<string, string> = Object.fromEntries(
  PWD_REVIEW_STEPS.flatMap((s) => [
    [s.asked, `${s.name}, asked`],
    [s.answered, `${s.name}, answered`],
    [s.outcome, `${s.name}, outcome`],
  ]),
);

export const FIELD_LABELS: Record<string, string> = {
  // Required
  employerName: 'Employer Name',
  positionTitle: 'Position Title',
  socCode: 'SOC code',
  socTitle: 'SOC title',
  jobDescriptionPositionTitle: 'Job description position title',
  jobDescription: 'Job description',
  caseStatus: 'Stage',
  progressStatus: 'Progress Status',
  caseNumber: 'DOL case number',
  internalCaseNumber: 'Internal reference',
  employerFein: 'Employer FEIN',
  rfiEntries: 'RFIs',
  rfeEntries: 'RFEs',
  courtHearings: 'Court hearings',
  additionalRecruitmentMethods: 'Additional recruitment methods',

  // PWD
  pwdFilingDate: 'PWD Filing Date',
  pwdDeterminationDate: 'PWD Determination Date',
  pwdExpirationDate: 'PWD Expiration Date',
  pwdRfiReceivedDate: 'Wage Request RFI Received',
  pwdRfiDueDate: 'Wage Request RFI Due',
  pwdRfiSubmittedDate: 'Wage Request RFI Answered',
  pwdCaseNumber: 'PWD case number',
  pwdWageAmount: 'Prevailing wage',
  offeredWageAmount: 'Offered wage',
  pwdWageLevel: 'Wage level',
  ...WAGE_REVIEW_LABELS,
  ...SUPERVISED_LABELS,

  // Recruitment - Job Order
  jobOrderStartDate: 'Job Order Start Date',
  jobOrderEndDate: 'Job Order End Date',

  // Recruitment - Sunday Ads
  sundayAdFirstDate: 'First Sunday Ad Date',
  sundayAdSecondDate: 'Second Sunday Ad Date',

  // Recruitment - Additional Methods
  additionalRecruitmentStartDate: 'Additional Recruitment Start Date',
  additionalRecruitmentEndDate: 'Additional Recruitment End Date',

  // Notice of Filing
  noticeOfFilingStartDate: 'Notice of Filing Start Date',
  noticeOfFilingEndDate: 'Notice of Filing End Date',

  // ETA 9089
  eta9089FilingDate: 'ETA 9089 Filing Date',
  eta9089AuditDate: 'ETA 9089 Audit Date',
  eta9089AuditDueDate: 'Audit Answer Due',
  eta9089AuditResponseDate: 'Audit Answered',
  eta9089CertificationDate: 'ETA 9089 Certification Date',
  eta9089ExpirationDate: 'ETA 9089 Expiration Date',
  eta9089DenialDate: 'ETA 9089 Denial Date',
  eta9089ReconsiderationDate: 'Reconsideration Requested',
  eta9089ReconsiderationDeniedDate: 'Reconsideration Denied',
  eta9089BalcaRequestDate: 'BALCA Review Requested',
  eta9089CaseNumber: 'ETA 9089 case number',

  // I-140
  i140FilingDate: 'I-140 Filing Date',
  i140ReceiptDate: 'I-140 Receipt Date',
  i140ApprovalDate: 'I-140 Approval Date',
  i140I907ReceivedDate: 'I-907 received (premium asked for after filing)',
  retainedPriorityDate: 'Priority date kept from an earlier I-140',
  i140DenialDate: 'I-140 Denial Date',
  i140ReceiptNumber: 'I-140 receipt number',
  i140Category: 'I-140 category',
  i140ServiceCenter: 'I-140 service center',
  i140PremiumProcessing: 'I-140 premium processing',

  // At a consulate, and in court
  nvcCaseNumber: 'NVC case number',
  citizenshipCountry: CITIZENSHIP_LABEL,
  ...VISA_REFUSAL_LABELS,
  petitionKind: PETITION_KIND_LABEL,
  ...ASYLUM_COURT_LABELS,
  ...CASE_OUTCOME_LABELS,

  // An H-1B or H-2 case
  ...WORK_VISA_FIELD_LABELS,
  ...LATER_DECISION_LABELS,
  premiumStartDate: PREMIUM_START_LABELS["I-129"],
  ...STEP_DETAIL_LABELS,
};

/**
 * Get a human-readable label for a field path.
 * Handles nested paths like "additionalRecruitmentMethods.0.date". Given the form's RFE entries, an RFE's date names
 * its form ("I-485 RFE Received Date").
 */
export function getFieldLabel(
  fieldPath: string,
  data?: { rfeEntries?: ReadonlyArray<{ form?: string | null; notice?: string | null }> | null },
): string {
  // Direct match
  if (FIELD_LABELS[fieldPath]) return FIELD_LABELS[fieldPath];
  // The basis, the I-130 and the green card's fields, named as everywhere else (convex/lib/perm/greenCard.ts)
  const greenCardLabel = (GREEN_CARD_FIELD_LABELS as Record<string, string>)[fieldPath];
  if (greenCardLabel) return greenCardLabel;

  // Handle additionalRecruitmentMethods.{index}.subEntries.{subIndex}.{subfield}
  const subEntryMatch = fieldPath.match(/^additionalRecruitmentMethods\.(\d+)\.subEntries\.(\d+)\.(\w+)$/);
  if (subEntryMatch) {
    const methodNum = Number(subEntryMatch[1]) + 1;
    const entryNum = Number(subEntryMatch[2]) + 1;
    const subfield = subEntryMatch[3];
    const subfieldLabels: Record<string, string> = { date: 'Date', description: 'Description' };
    return `Recruitment Method #${methodNum} Entry #${entryNum} ${subfieldLabels[subfield!] ?? subfield}`;
  }

  // Handle additionalRecruitmentMethods.{index}.{subfield}
  const methodMatch = fieldPath.match(/^additionalRecruitmentMethods\.(\d+)\.(\w+)$/);
  if (methodMatch) {
    const index = Number(methodMatch[1]) + 1;
    const subfield = methodMatch[2];
    const subfieldLabels: Record<string, string> = {
      method: 'Method Type',
      date: 'Date',
      startDate: 'Start Date',
      endDate: 'End Date',
      description: 'Description',
    };
    return `Recruitment Method #${index} ${subfieldLabels[subfield!] ?? subfield}`;
  }

  // Handle rfiEntries.{index}.{subfield}
  const rfiMatch = fieldPath.match(/^rfiEntries\.(\d+)\.(\w+)$/);
  if (rfiMatch) {
    const subfieldLabels: Record<string, string> = {
      receivedDate: 'Received Date',
      responseDueDate: 'Due Date',
      responseSubmittedDate: 'Submitted Date',
    };
    return `RFI ${subfieldLabels[rfiMatch[2]!] ?? rfiMatch[2]}`;
  }

  // Handle rfeEntries.{index}.{subfield}, named for the entry's form when the form's entries are given (rfeForms.ts)
  const rfeMatch = fieldPath.match(/^rfeEntries\.(\d+)\.(\w+)$/);
  if (rfeMatch) {
    const subfieldLabels: Record<string, string> = {
      receivedDate: 'Received Date',
      responseDueDate: 'Due Date',
      responseSubmittedDate: 'Submitted Date',
    };
    const entry = data?.rfeEntries?.[Number(rfeMatch[1])];
    return `${requestNoun(entry?.notice, namedRfeForm(entry))} ${subfieldLabels[rfeMatch[2]!] ?? rfeMatch[2]}`;
  }

  // Fallback: convert camelCase to Title Case
  return fieldPath
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, s => s.toUpperCase())
    .trim();
}

// ============================================================================
// Pre-validation Cleanup
// ============================================================================

/**
 * Strip empty recruitment method slots before validation.
 * Only removes entries with NO method type selected (empty dropdown slots).
 * Entries with a method selected but missing dates are kept, validation
 * handles those with proper required-field errors.
 */
export function stripIncompleteRecruitmentEntries(data: CaseFormData): CaseFormData {
  if (!data.additionalRecruitmentMethods || data.additionalRecruitmentMethods.length === 0) {
    return data;
  }

  const cleaned = data.additionalRecruitmentMethods.filter(m => !!m.method);

  if (cleaned.length === data.additionalRecruitmentMethods.length) {
    return data; // Nothing stripped — same reference
  }

  return { ...data, additionalRecruitmentMethods: cleaned };
}

// ============================================================================
// Validation Integration
// ============================================================================

/**
 * Convert Zod errors to field errors.
 */
function zodErrorsToFieldErrors(zodError: z.ZodError): FieldError[] {
  // Zod 4.x uses 'issues' property
  return zodError.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

/**
 * Map lib/perm snake_case field names to form camelCase field names.
 * This ensures error clearing works correctly when user edits a field.
 */
const PERM_TO_FORM_FIELD_MAP: Record<string, string> = {
  pwd_filing_date: 'pwdFilingDate',
  pwd_determination_date: 'pwdDeterminationDate',
  pwd_expiration_date: 'pwdExpirationDate',
  sunday_ad_first_date: 'sundayAdFirstDate',
  sunday_ad_second_date: 'sundayAdSecondDate',
  job_order_start_date: 'jobOrderStartDate',
  job_order_end_date: 'jobOrderEndDate',
  notice_of_filing_start_date: 'noticeOfFilingStartDate',
  notice_of_filing_end_date: 'noticeOfFilingEndDate',
  eta9089_filing_date: 'eta9089FilingDate',
  eta9089_certification_date: 'eta9089CertificationDate',
  eta9089_expiration_date: 'eta9089ExpirationDate',
  eta9089_denial_date: 'eta9089DenialDate',
  eta9089_reconsideration_date: 'eta9089ReconsiderationDate',
  eta9089_reconsideration_denied_date: 'eta9089ReconsiderationDeniedDate',
  eta9089_balca_request_date: 'eta9089BalcaRequestDate',
  i140_filing_date: 'i140FilingDate',
  i140_approval_date: 'i140ApprovalDate',
  // The basis and a family case's I-130
  case_basis: 'caseBasis',
  family_category: 'familyCategory',
  eb_category: 'ebCategory',
  i130_filing_date: 'i130FilingDate',
  i130_receipt_date: 'i130ReceiptDate',
  i130_approval_date: 'i130ApprovalDate',
  i130_denial_date: 'i130DenialDate',
  // Past the I-140
  i485_filing_date: 'i485FilingDate',
  i485_receipt_date: 'i485ReceiptDate',
  i485_biometrics_date: 'i485BiometricsDate',
  i485_interview_date: 'i485InterviewDate',
  i485_transfer_date: 'i485TransferDate',
  i485_approval_date: 'i485ApprovalDate',
  i485_denial_date: 'i485DenialDate',
  ead_filing_date: 'eadFilingDate',
  ead_approval_date: 'eadApprovalDate',
  ead_expiration_date: 'eadExpirationDate',
  ead_biometrics_date: 'eadBiometricsDate',
  ead_received_date: 'eadReceivedDate',
  ap_filing_date: 'apFilingDate',
  ap_approval_date: 'apApprovalDate',
  ap_expiration_date: 'apExpirationDate',
  ap_biometrics_date: 'apBiometricsDate',
  ap_received_date: 'apReceivedDate',
  nvc_sent_date: 'nvcSentDate',
  nvc_received_date: 'nvcReceivedDate',
  nvc_welcome_letter_date: 'nvcWelcomeLetterDate',
  nvc_fees_paid_date: 'nvcFeesPaidDate',
  ds260_submitted_date: 'ds260SubmittedDate',
  nvc_documentarily_complete_date: 'nvcDocumentarilyCompleteDate',
  consular_interview_letter_date: 'consularInterviewLetterDate',
  consular_interview_date: 'consularInterviewDate',
  consular_admin_processing_date: 'consularAdminProcessingDate',
  visa_issued_date: 'visaIssuedDate',
  us_entry_date: 'usEntryDate',
  consular_post: 'consularPost',
  card_produced_date: 'cardProducedDate',
  card_received_date: 'cardReceivedDate',
  country_of_birth: 'countryOfBirth',
  chargeability_country: 'chargeabilityCountry',
  citizenship_country: 'citizenshipCountry',
  is_professional_occupation: 'isProfessionalOccupation',
  recruitment_end_date: 'additionalRecruitmentEndDate', // General recruitment field
};

/** A request's validated dates, by the entry field each one is (the RFI's, and each form's RFE). */
const REQUEST_ISSUE_FIELDS: Record<string, 'receivedDate' | 'responseDueDate' | 'responseSubmittedDate'> = {
  received_date: 'receivedDate',
  due_date: 'responseDueDate',
  submitted_date: 'responseSubmittedDate',
};

/**
 * The entry an RFI or RFE issue is about, by its path in the form: the validators judge each list's active entry
 * (formDataToValidationData), so the issue goes to that entry's own index in the whole array. An issue on one form's
 * request lands on that form's entry (rfeForms.ts), never on another's.
 */
function requestIssuePath(field: string, data: CaseFormData): string | null {
  const match = field.match(/^(rfi|rfe|[in]\d{3}[df]?_rfe)_(received_date|due_date|submitted_date)$/);
  if (!match) return null;
  const [, which, part] = match;
  const list = which === 'rfi' ? 'rfiEntries' : 'rfeEntries';
  const form = RFE_ENTRY_FORMS.find((f) => `${RFE_FIELD_PREFIX[f]}rfe` === which) ?? null;
  const entries: Array<{ responseSubmittedDate?: string; form?: string }> = data[list] ?? [];
  const own = entries.filter((e) => form === null || rfeFormOf(e) === form);
  const judged = getActiveEntry(own, which === 'rfi' ? dolRequestsLeft(data, own) : requestsLeft(data, own));
  const at = judged ? entries.indexOf(judged) : 0;
  return `${list}.${at}.${REQUEST_ISSUE_FIELDS[part!]}`;
}

/**
 * Convert lib/perm validation issues to field errors.
 * Maps snake_case field names to camelCase form field names, and a request's dates to its own entry.
 */
function permValidationToFieldErrors(issues: readonly PermValidationIssue[], data: CaseFormData): FieldError[] {
  return issues.map((issue) => ({
    field: requestIssuePath(issue.field, data) ?? (PERM_TO_FORM_FIELD_MAP[issue.field] || issue.field),
    message: issue.message,
    ruleId: issue.ruleId,
  }));
}

/**
 * The active entry (one without responseSubmittedDate) of a list: one still waiting (`left`, openRequests.ts) before one a
 * decision ended.
 */
function getActiveEntry<T extends { responseSubmittedDate?: string }>(entries: T[], left: T[]): T | null {
  return [...left, ...entries].find((e) => !e.responseSubmittedDate) ?? null;
}

/**
 * Map form field names to lib/perm validation field names.
 * Note: ValidationCaseData excludes case_status and progress_status.
 * For RFI/RFE arrays, extracts the active entry (if any) for validation.
 */
function formDataToValidationData(data: CaseFormData) {
  const activeRfi = getActiveEntry(data.rfiEntries, dolRequestsLeft(data, data.rfiEntries));

  return {
    // An H-1B or H-2 case's dates, checked by the form's own field names (validators/workVisa.ts).
    work_visa: workVisaDatesOf(data),
    // The day premium processing started on an H-1B or H-2B petition, against that petition's own days.
    premium: premiumCheckOf(data),
    pwd_filing_date: data.pwdFilingDate || null,
    pwd_determination_date: data.pwdDeterminationDate || null,
    pwd_expiration_date: data.pwdExpirationDate || null,
    sunday_ad_first_date: data.sundayAdFirstDate || null,
    sunday_ad_second_date: data.sundayAdSecondDate || null,
    job_order_start_date: data.jobOrderStartDate || null,
    job_order_end_date: data.jobOrderEndDate || null,
    notice_of_filing_start_date: data.noticeOfFilingStartDate || null,
    notice_of_filing_end_date: data.noticeOfFilingEndDate || null,
    eta9089_filing_date: data.eta9089FilingDate || null,
    eta9089_certification_date: data.eta9089CertificationDate || null,
    eta9089_expiration_date: data.eta9089ExpirationDate || null,
    eta9089_denial_date: data.eta9089DenialDate || null,
    eta9089_reconsideration_date: data.eta9089ReconsiderationDate || null,
    eta9089_reconsideration_denied_date: data.eta9089ReconsiderationDeniedDate || null,
    eta9089_balca_request_date: data.eta9089BalcaRequestDate || null,
    i140_filing_date: data.i140FilingDate || null,
    i140_approval_date: data.i140ApprovalDate || null,
    rfi_received_date: activeRfi?.receivedDate || null,
    rfi_due_date: activeRfi?.responseDueDate || null,
    rfi_submitted_date: activeRfi?.responseSubmittedDate || null,
    // Each form's one active request, judged against its own form's filing (rfeForms.ts)
    ...rfeValidatorDates(data.rfeEntries, (own) => getActiveEntry(own, requestsLeft(data, own))),
    is_professional_occupation: data.isProfessionalOccupation,
    sunday_ad_second_in_journal: data.sundayAdSecondInJournal ?? false,
    no_sunday_paper: data.noSundayPaper ?? false,
    // The basis and a family case's I-130
    case_basis: data.caseBasis || null,
    family_category: data.familyCategory || null,
    eb_category: data.ebCategory || null,
    i130_filing_date: data.i130FilingDate || null,
    i130_receipt_date: data.i130ReceiptDate || null,
    i130_approval_date: data.i130ApprovalDate || null,
    i130_denial_date: data.i130DenialDate || null,
    // Past the I-140
    i485_filing_date: data.i485FilingDate || null,
    i485_receipt_date: data.i485ReceiptDate || null,
    i485_biometrics_date: data.i485BiometricsDate || null,
    i485_interview_date: data.i485InterviewDate || null,
    i485_transfer_date: data.i485TransferDate || null,
    i485_approval_date: data.i485ApprovalDate || null,
    i485_denial_date: data.i485DenialDate || null,
    ead_filing_date: data.eadFilingDate || null,
    ead_approval_date: data.eadApprovalDate || null,
    ead_expiration_date: data.eadExpirationDate || null,
    ead_biometrics_date: data.eadBiometricsDate || null,
    ead_received_date: data.eadReceivedDate || null,
    ap_filing_date: data.apFilingDate || null,
    ap_approval_date: data.apApprovalDate || null,
    ap_expiration_date: data.apExpirationDate || null,
    ap_biometrics_date: data.apBiometricsDate || null,
    ap_received_date: data.apReceivedDate || null,
    nvc_sent_date: data.nvcSentDate || null,
    nvc_received_date: data.nvcReceivedDate || null,
    nvc_welcome_letter_date: data.nvcWelcomeLetterDate || null,
    nvc_fees_paid_date: data.nvcFeesPaidDate || null,
    ds260_submitted_date: data.ds260SubmittedDate || null,
    nvc_documentarily_complete_date: data.nvcDocumentarilyCompleteDate || null,
    consular_interview_letter_date: data.consularInterviewLetterDate || null,
    consular_interview_date: data.consularInterviewDate || null,
    consular_admin_processing_date: data.consularAdminProcessingDate || null,
    visa_issued_date: data.visaIssuedDate || null,
    us_entry_date: data.usEntryDate || null,
    consular_post: data.consularPost || null,
    card_produced_date: data.cardProducedDate || null,
    card_received_date: data.cardReceivedDate || null,
    country_of_birth: data.countryOfBirth || null,
    chargeability_country: data.chargeabilityCountry || null,
    citizenship_country: data.citizenshipCountry || null,
  };
}

// NOTE: Recruitment date calculations now use lib/perm as canonical source
// See: convex/lib/perm/dates/filingWindow.ts

/**
 * Calculate recruitment start date (MIN of all start dates - first recruitment step).
 * Delegates to lib/perm's getFirstRecruitmentDate().
 */
function calculateRecruitmentStartDate(data: CaseFormData): string | null {
  return getFirstRecruitmentDate(data) ?? null;
}

/**
 * The day the 30-day wait is counted from (getLastRecruitmentDate).
 * Delegates to lib/perm's getLastRecruitmentDate().
 */
function calculateRecruitmentEndDate(data: CaseFormData): string | null {
  return getLastRecruitmentDate(data, data.isProfessionalOccupation ?? false) ?? null;
}

/**
 * Validate case form data using both Zod schema and lib/perm validators.
 *
 * @param data - Form data to validate
 * @returns Combined validation result with errors and warnings
 */
export function validateCaseForm(data: CaseFormData): CaseFormErrors {
  const allErrors: FieldError[] = [];
  const allWarnings: FieldError[] = [];

  // Step 1: Run Zod schema validation
  const zodResult = caseFormSchema.safeParse(data);
  if (!zodResult.success) {
    allErrors.push(...zodErrorsToFieldErrors(zodResult.error));
  }

  // Step 2: Run lib/perm validators
  // Always run lib/perm to catch date relationship errors even if Zod has other errors.
  // lib/perm handles null values gracefully.
  try {
    const validationData = formDataToValidationData(data);
    const recruitmentStartDate = calculateRecruitmentStartDate(data);
    const recruitmentEndDate = calculateRecruitmentEndDate(data);

    // Fill in derived recruitment dates for lib/perm validation
    const fullValidationData = {
      ...validationData,
      recruitment_start_date: recruitmentStartDate,
      recruitment_end_date: recruitmentEndDate,
      pwd_recruitment_start_date: getFirstRecruitmentStepForPwd(data) ?? null,
    };

    // The reader's own today: a decision can't be dated after it (V-DT-02), the same rule the save applies.
    const permResult = validateCase(fullValidationData, { today: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()) });
    allErrors.push(...permValidationToFieldErrors(permResult.errors, data));
    allWarnings.push(...permValidationToFieldErrors(permResult.warnings, data));

    // Run V-PROF validators for professional methods
    if (data.isProfessionalOccupation && data.additionalRecruitmentMethods?.length) {
      const profResult = validateProfessionalMethods({
        pwdDeterminationDate: data.pwdDeterminationDate || null,
        pwdExpirationDate: data.pwdExpirationDate || null,
        firstRecruitmentDate: recruitmentStartDate,
        firstPwdStep: getFirstRecruitmentStepForPwd(data) ?? null,
        methods: data.additionalRecruitmentMethods.map(m => ({
          method: m.method,
          date: m.date || '',
          startDate: m.startDate,
          endDate: m.endDate,
          subEntries: m.subEntries,
        })),
      });
      // V-PROF fields are already in camelCase with proper paths — convert directly
      allErrors.push(...profResult.errors.map(issue => ({
        field: issue.field,
        message: issue.message,
        ruleId: issue.ruleId,
      })));
      allWarnings.push(...profResult.warnings.map(issue => ({
        field: issue.field,
        message: issue.message,
        ruleId: issue.ruleId,
      })));
    }
  } catch (error) {
    // If lib/perm fails (e.g., due to invalid date formats), ignore
    // The Zod errors will already capture format issues
    captureError(error, { operation: "validateCaseForm.permValidation" });
  }

  return {
    valid: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings,
  };
}

/**
 * Status validation result
 */
export interface StatusValidationResult {
  valid: boolean;
  warning?: string;
}

/**
 * Validate that the selected case status matches the form data.
 * Returns a warning if the status is inconsistent with the entered data.
 *
 * @param caseStatus - The selected case status
 * @param progressStatus - The selected progress status
 * @param values - Current form values
 * @returns Validation result with optional warning message
 */
export function validateStatusSelection(
  caseStatus: CaseFormData['caseStatus'],
  progressStatus: CaseFormData['progressStatus'],
  values: Partial<CaseFormData>
): StatusValidationResult {
  // PWD stage requires PWD filing date if status is filed/approved
  if (caseStatus === 'pwd') {
    if (progressStatus === 'filed' && !values.pwdFilingDate) {
      return {
        valid: false,
        warning: 'PWD "Filed" selected but no PWD filing date entered',
      };
    }
    if (progressStatus === 'approved' && !values.pwdDeterminationDate) {
      return {
        valid: false,
        warning: 'PWD "Approved" selected but no PWD determination date entered',
      };
    }
  }

  // Recruitment stage requires PWD determination date
  if (caseStatus === 'recruitment' && !values.pwdDeterminationDate) {
    return {
      valid: false,
      warning: 'Recruitment stage selected but no PWD determination date entered',
    };
  }

  // ETA 9089 stage validation
  if (caseStatus === 'eta9089') {
    if (progressStatus === 'filed' && !values.eta9089FilingDate) {
      return {
        valid: false,
        warning: 'ETA 9089 "Filed" selected but no filing date entered',
      };
    }
    if (progressStatus === 'approved' && !values.eta9089CertificationDate) {
      return {
        valid: false,
        warning: 'ETA 9089 "Approved" selected but no certification date entered',
      };
    }
  }

  // I-140 stage validation. A case whose category needs no labor certification files its I-140 first.
  if (caseStatus === 'i140') {
    if (needsLaborCertification(values) && !values.eta9089CertificationDate) {
      return {
        valid: false,
        warning: 'I-140 stage selected but no ETA 9089 certification date entered',
      };
    }
    if (progressStatus === 'filed' && !values.i140FilingDate) {
      return {
        valid: false,
        warning: 'I-140 "Filed" selected but no I-140 filing date entered',
      };
    }
    if (progressStatus === 'approved' && !values.i140ApprovalDate) {
      return {
        valid: false,
        warning: 'I-140 "Approved" selected but no I-140 approval date entered',
      };
    }
  }

  // A family case's I-130
  if (caseStatus === 'i130') {
    if (progressStatus === 'filed' && !values.i130FilingDate) {
      return { valid: false, warning: 'I-130 "Filed" selected but no I-130 filing date entered' };
    }
    if (progressStatus === 'approved' && !values.i130ApprovalDate) {
      return { valid: false, warning: 'I-130 "Approved" selected but no I-130 approval date entered' };
    }
  }

  return { valid: true };
}
