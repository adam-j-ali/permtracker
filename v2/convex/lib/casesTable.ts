/**
 * The `cases` table (convex/schema.ts puts it in the schema), in a file of its own: the functions that read its
 * validators import this, never the whole schema, which carries every other table and the sign-in library into their
 * start-up (convex/__tests__/startUpWeight.test.ts).
 */
import { defineTable } from "convex/server";
import { v } from "convex/values";
import { courtHearingValidator } from "./courtHearings";
import { CASE_BASES, EB_CATEGORIES, FAMILY_CATEGORIES, GREEN_CARD_PATHS, I140_CATEGORIES } from "./perm/greenCard";
import { REQUEST_NOTICES, RFE_ENTRY_FORMS } from "./perm/rfeForms";
import { nvcStepValidator } from "./nvcDayNotice";
import { EARLY_REMINDER_TYPES } from "./perm/deadlines/personalDocDeadlines";
import { CASE_STATUSES, PROGRESS_STATUSES } from "./perm/statusTypes";
import { CASE_TYPES, WORK_VISA_TEXT_FIELDS } from "./perm/workVisa";
import { LATER_DECISION_FIELDS, type LaterDecisionField } from "./laterDecisions";

// Reusable literal-union validators built from the single-source status arrays
// in `lib/perm/statusTypes.ts`, so schema + app code never drift. `caseStatus`
// and `progressStatus` are used by both the `cases` table and the
// `userCaseOrder.filters` snapshot.
export const caseStatusValidator = v.union(
  ...CASE_STATUSES.map((s) => v.literal(s)),
);
export const progressStatusValidator = v.union(
  ...PROGRESS_STATUSES.map((s) => v.literal(s)),
);
// Past the I-140, single-sourced from lib/perm/greenCard.ts.
const greenCardPathValidator = v.union(...GREEN_CARD_PATHS.map((s) => v.literal(s)));
const ebCategoryValidator = v.union(...EB_CATEGORIES.map((s) => v.literal(s)));
const caseTypeValidator = v.union(...CASE_TYPES.map((s) => v.literal(s)));
/** The H-1B and H-2 fields (lib/perm/workVisa.ts), each an optional ISO date or case number. */
const workVisaTextFields = Object.fromEntries(WORK_VISA_TEXT_FIELDS.map((f) => [f, v.optional(v.string())])) as Record<
  (typeof WORK_VISA_TEXT_FIELDS)[number],
  ReturnType<typeof v.optional<ReturnType<typeof v.string>>>
>;
/** What USCIS or DOL's appeals board decided later (lib/laterDecisions.ts). Kept only while LATER_DECISIONS_OPEN is on. */
const laterDecisionFields = Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, v.optional(v.string())])) as Record<
  LaterDecisionField,
  ReturnType<typeof v.optional<ReturnType<typeof v.string>>>
>;
const caseBasisValidator = v.union(...CASE_BASES.map((s) => v.literal(s)));
/** The form a request for evidence is on (lib/perm/rfeForms.ts). */
const rfeFormValidator = v.union(...RFE_ENTRY_FORMS.map((f) => v.literal(f)));
const familyCategoryValidator = v.union(...FAMILY_CATEGORIES.map((s) => v.literal(s)));

export const casesTable = defineTable({
  // Core identity
  userId: v.id("users"),
  caseNumber: v.optional(v.string()), // DOL case number
  internalCaseNumber: v.optional(v.string()), // Attorney's reference

  // Employer info
  employerName: v.string(),
  employerFein: v.optional(v.string()),

  // Beneficiary info
  beneficiaryIdentifier: v.optional(v.string()), // Privacy-safe identifier (optional)

  // Position info
  positionTitle: v.string(),
  socCode: v.optional(v.string()),
  socTitle: v.optional(v.string()),
  jobOrderState: v.optional(v.string()), // 2-letter state code

  // Case status (two-tier system) — single-sourced from lib/perm/statusTypes
  caseStatus: caseStatusValidator,
  progressStatus: progressStatusValidator,
  progressStatusOverride: v.optional(v.boolean()),

  // Sample case flag (for onboarding demo data)
  isSample: v.optional(v.boolean()),

  // DOL's live status, watched automatically for a saved case that has a DOL
  // number (convex/appCaseWatch.ts). This is NEVER the attorney's own stage:
  // the 5-minute sweep writes liveStatus and never touches caseStatus or
  // progressStatus, so DOL's record sits BESIDE the firm's bookkeeping and a
  // mismatch between the two is itself a useful signal.
  liveStatus: v.optional(v.string()),
  liveStatusSeenAt: v.optional(v.number()), // ms; when the sweep first saw this status
  // ms; when the sweep saw the case MOVE into this status (a real change, never the first look at a case already in
  // it). For a case at RFI ISSUED it's the RFI clock's start, as perm_case_events gives the public page.
  liveStatusChangedAt: v.optional(v.number()),
  liveStatusIsFinal: v.optional(v.boolean()),
  // The Eastern day DOL's record says the watched number was filed (YYYY-MM-DD), written by the sweep alone. It never
  // fills a filing date the person enters: it stands in where they gave none (src/lib/dolWait.ts).
  dolFiledOn: v.optional(v.string()),
  // The per-case watch toggle. Absent means on: a case with a DOL number
  // watches itself unless this is false or the account's global switch
  // (userProfiles.watchSavedCases) is off.
  watchEnabled: v.optional(v.boolean()),

  // PWD phase
  pwdFilingDate: v.optional(v.string()), // ISO date YYYY-MM-DD
  pwdDeterminationDate: v.optional(v.string()),
  pwdExpirationDate: v.optional(v.string()), // Auto-calculated
  // DOL's request for information on the wage request; the due day is the notice's own (lib/perm/deadlines/pwdRfi.ts)
  pwdRfiReceivedDate: v.optional(v.string()),
  pwdRfiDueDate: v.optional(v.string()),
  pwdRfiSubmittedDate: v.optional(v.string()),
  pwdCaseNumber: v.optional(v.string()),
  // What the employer offers, a year (lib/offeredWage.ts). Kept only while OFFERED_WAGE_OPEN is on.
  offeredWageAmount: v.optional(v.number()),
  pwdWageAmount: v.optional(v.number()), // Stored as dollars (e.g., 85000 or 85000.50)
  pwdWageLevel: v.optional(v.string()),

  // Recruitment - Job Order
  jobOrderStartDate: v.optional(v.string()),
  jobOrderEndDate: v.optional(v.string()),

  // Recruitment - Sunday Ads
  sundayAdFirstDate: v.optional(v.string()),
  sundayAdSecondDate: v.optional(v.string()),
  sundayAdNewspaper: v.optional(v.string()),
  // The second ad ran in a professional journal, the person's own choice (lib/perm/recruitment/adChoices.ts)
  sundayAdSecondInJournal: v.optional(v.boolean()),
  noSundayPaper: v.optional(v.boolean()),
  sundayAdJournalName: v.optional(v.string()),

  // Recruitment - Additional Methods
  // DEPRECATED: Legacy top-level date fields (Feature 006 moves dates to method level)
  // Keep for backward compatibility - do NOT remove until data migration is complete
  additionalRecruitmentStartDate: v.optional(v.string()),
  additionalRecruitmentEndDate: v.optional(v.string()),
  additionalRecruitmentMethods: v.array(
    v.object({
      method: v.string(),
      date: v.string(),
      description: v.optional(v.string()),
      // Feature 006: Per-method date fields
      startDate: v.optional(v.string()),   // For date-range methods (job_website_ad, employer_website, private_employment_firm)
      endDate: v.optional(v.string()),     // For date-range methods
      subEntries: v.optional(v.array(      // For radio_ad, tv_ad (multiple spots)
        v.object({
          date: v.string(),
          description: v.optional(v.string()),
        })
      )),
    })
  ),
  recruitmentNotes: v.optional(v.string()),
  recruitmentApplicantsCount: v.number(),
  recruitmentSummaryCustom: v.optional(v.string()),

  // Derived recruitment dates (auto-calculated, stored for queryability)
  // These are computed from recruitment dates and stored in mutations
  recruitmentStartDate: v.optional(v.string()), // MIN of all start dates (first step)
  recruitmentEndDate: v.optional(v.string()),   // The day the 30-day wait is counted from
  filingWindowOpens: v.optional(v.string()),    // recruitmentEnd + 30 days
  filingWindowCloses: v.optional(v.string()),   // recruitmentStart + 180 days; MIN with pwdExpiration only while the PWD limits the case (perm/dates/pwdValidity.ts)
  recruitmentWindowCloses: v.optional(v.string()), // recruitmentStart + 150 days; MIN with pwdExpiration - 30 days likewise

  // Professional occupation
  isProfessionalOccupation: v.boolean(),

  // Notice of Filing
  noticeOfFilingStartDate: v.optional(v.string()),
  noticeOfFilingEndDate: v.optional(v.string()),

  // ETA 9089
  eta9089FilingDate: v.optional(v.string()),
  eta9089AuditDate: v.optional(v.string()),
  eta9089AuditDueDate: v.optional(v.string()),
  eta9089AuditResponseDate: v.optional(v.string()),
  eta9089CertificationDate: v.optional(v.string()),
  // Where the certification day came from when nobody typed it: "dol" is DOL's quarterly disclosure file, written
  // only into an empty day (convex/certificationFromDol.ts). A save that changes the day clears it.
  // "own": DOL's file gives another day and the person kept theirs, so it's never asked again.
  eta9089CertificationFrom: v.optional(v.union(v.literal("dol"), v.literal("own"))),
  // DOL's certification day from its quarterly file, kept only while the saved day differs from it: the case page
  // asks which to use, since the I-140's 180 days run from DOL's (convex/certificationFromDol.ts).
  dolCertificationDate: v.optional(v.string()),
  // A denial and what the employer asked for after it (perm/calculators/denialReview.ts):
  // the date on DOL's Final Determination letter, the requests for reconsideration
  // and BALCA review, and the date on the notice upholding the denial on reconsideration.
  eta9089DenialDate: v.optional(v.string()),
  eta9089ReconsiderationDate: v.optional(v.string()),
  eta9089ReconsiderationDeniedDate: v.optional(v.string()),
  eta9089BalcaRequestDate: v.optional(v.string()),
  eta9089ExpirationDate: v.optional(v.string()),
  eta9089CaseNumber: v.optional(v.string()),

  /**
   * RFI entries (Request for Information from DOL).
   * Strict 30-day response deadline, auto-calculated from receivedDate.
   *
   * @optional Backwards compatibility - existing documents may not have this field.
   * New cases always initialize with empty array [].
   */
  rfiEntries: v.optional(v.array(
    v.object({
      id: v.string(),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      notes: v.optional(v.string()),
      receivedDate: v.string(),
      responseDueDate: v.string(), // Auto-calculated: +30 days, NOT editable
      responseSubmittedDate: v.optional(v.string()),
      createdAt: v.number(),
    })
  )),

  /**
   * RFE entries (Request for Evidence from USCIS), each on its form: the I-140's, or the I-485's (lib/perm/rfeForms.ts).
   * An entry naming no form is the I-140's. The due date is the one printed on the notice, typed, never computed.
   *
   * @optional Backwards compatibility - existing documents may not have this field.
   * New cases always initialize with empty array [].
   */
  rfeEntries: v.optional(v.array(
    v.object({
      id: v.string(),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      notes: v.optional(v.string()),
      receivedDate: v.string(),
      responseDueDate: v.string(), // USER EDITABLE
      responseSubmittedDate: v.optional(v.string()),
      createdAt: v.number(),
      form: v.optional(rfeFormValidator),
      // A notice of intent to deny or revoke instead of a request (lib/laterDecisions.ts, rfeForms.ts).
      notice: v.optional(v.union(...REQUEST_NOTICES.map((n) => v.literal(n)))),
    })
  )),

  // I-140
  i140FilingDate: v.optional(v.string()),
  i140ReceiptDate: v.optional(v.string()),
  i140ReceiptNumber: v.optional(v.string()),
  i140ApprovalDate: v.optional(v.string()),
  i140DenialDate: v.optional(v.string()),
  i140Category: v.optional(v.union(...I140_CATEGORIES.map((s) => v.literal(s)))),
  i140PremiumProcessing: v.optional(v.boolean()),
  // Premium asked for after filing: the day USCIS received the I-907 (8 CFR 106.4(f)(2)), YYYY-MM-DD. The premium
  // clock starts from it when it's in (lib/perm/calculators/premiumClock.ts).
  i140I907ReceivedDate: v.optional(v.string()),
  // The premium reminder emails this case has had (convex/premiumReminders.ts): for each, the last day of the period
  // it was about, so neither goes twice for one period and a new period after an answer is reminded again. Set by
  // the server in the transaction that schedules the send; never a caller's.
  premiumRemindersSent: v.optional(v.object({ due: v.optional(v.string()), owed: v.optional(v.string()) })),
  // The inquiry reminder (convex/inquiryReminders.ts): for each USCIS step, the receipt date it was judged on and
  // whether it's still waiting or told, so a step is told once. Set by the server alone.
  inquiryReminders: v.optional(v.record(v.string(), v.string())),
  // A priority date kept from an earlier approved EB-1, EB-2 or EB-3 I-140 (8 CFR 204.5(e)(1)): the case's own when
  // it's earlier (convex/lib/perm/calculators/priorityDate.ts casePriorityDate). YYYY-MM-DD.
  retainedPriorityDate: v.optional(v.string()),
  i140ServiceCenter: v.optional(v.string()),

  // What the green card rests on (convex/lib/perm/greenCard.ts). Absent is employment-based, as every case was
  // before Nov 29 2026. Chosen once, when the case is made; family cases never count in employment figures.
  caseBasis: v.optional(caseBasisValidator),
  /** A family-based case's category: an immediate relative (IR) or a family preference, F1 to F4. */
  familyCategory: v.optional(familyCategoryValidator),
  /**
   * The household view (convex/households.ts): the main applicant's case this one belongs with, and whether it's
   * a spouse's or a child's. Linking changes nothing else the case holds.
   */
  householdOf: v.optional(v.id("cases")),
  householdRole: v.optional(v.union(v.literal("spouse"), v.literal("child"))),
  // A spouse's or child's case on the main applicant's petition (convex/lib/derivative.ts): no PERM, I-140 or I-130
  // of its own, the main case's category and priority date, read from the main case whenever it's read.
  derivative: v.optional(v.boolean()),
  /**
   * The account holder's own road (convex/myRoad.ts): set on the case the road box made, or the one case of their
   * own it found, so a number added later lands here and never on a case the account keeps for somebody else.
   * Only the server sets it.
   */
  ownRoad: v.optional(v.literal(true)),
  /** The account holder's own H-1B (convex/myRoad.ts): an LCA or I-129 number they added lands here, beside the road. */
  ownVisa: v.optional(v.literal(true)),
  /**
   * A green card case of the account holder's own beside their road (convex/myRoad.ts: an I-140 added while the road
   * is a family case): drawn like the road, from the petition until a category or DOL's side says PERM.
   */
  ownCase: v.optional(v.literal(true)),
  /** Who on a firm's team has it: the account holder or a colleague (lib/teamCases.ts). Only the server sets it. */
  assignedTo: v.optional(v.id("users")),
  /**
   * What USCIS's record said about each receipt field's number, and what the person kept against it
   * (convex/lib/receiptReconcile.ts): the form USCIS files it under, the day USCIS received it, a move or a date
   * corrected with what it said before, a mismatch flagged. Keyed by the receipt field.
   */
  receiptChecks: v.optional(
    v.record(
      v.string(),
      v.object({
        receipt: v.string(),
        checkedAt: v.number(),
        form: v.optional(v.string()),
        status: v.optional(v.string()),
        receivedOn: v.optional(v.string()),
        wrongForm: v.optional(v.string()),
        movedFrom: v.optional(v.string()),
        changed: v.optional(v.array(v.object({ field: v.string(), from: v.string(), to: v.string() }))),
        differs: v.optional(v.array(v.object({ field: v.string(), typed: v.string() }))),
        keepForm: v.optional(v.boolean()),
        keepDate: v.optional(v.string()),
      }),
    ),
  ),
  // A family-based case's petition, Form I-130. Its filing day is the priority date (8 CFR 204.1(b)).
  i130FilingDate: v.optional(v.string()),
  i130ReceiptDate: v.optional(v.string()),
  i130ReceiptNumber: v.optional(v.string()),
  i130ApprovalDate: v.optional(v.string()),
  /** The date on USCIS's denial notice. The case closes unless an approval is on it too. */
  i130DenialDate: v.optional(v.string()),

  // Past the I-140: the green card (convex/lib/perm/greenCard.ts). Every field is optional, so a case saved
  // before they existed keeps its stage. Dates are ISO YYYY-MM-DD.
  /** Adjustment of status in the US (I-485) or an immigrant visa at a consulate. */
  greenCardPath: v.optional(greenCardPathValidator),
  /** The preference category with its subclass; `i140Category` follows it for what still reads that field. */
  ebCategory: v.optional(ebCategoryValidator),
  /** The case's kind: a green card case unless it says otherwise (lib/perm/workVisa.ts, held by WORK_VISA_CASES_OPEN). */
  caseType: v.optional(caseTypeValidator),
  // The H-1B and H-2 dates and numbers, and the days abroad that count back toward the six-year limit.
  ...workVisaTextFields,
  h1bRecapturedDays: v.optional(v.number()),
  /** Two-letter country codes. Chargeability is set only when it differs from the country of birth. */
  countryOfBirth: v.optional(v.string()),
  chargeabilityCountry: v.optional(v.string()),
  // The person's country of citizenship, a two-letter code (convex/lib/citizenship.ts), read only for the travel
  // caution on a case through a consulate, never for the bulletin line. Kept only while CITIZENSHIP_OPEN is on.
  citizenshipCountry: v.optional(v.string()),
  // The day premium processing started on an O-1, an H-1B or an H-2B petition (USCIS received the I-907) or an OPT
  // work permit (USCIS's premium clock started): perm/calculators/casePremium.ts. The I-140's is i140I907ReceivedDate.
  // Kept only while PREMIUM_FORMS_OPEN is on (lib/premiumForms.ts).
  premiumStartDate: v.optional(v.string()),
  // Adjustment of status: the I-485, and the work permit (I-765) and travel document (I-131) filed with it
  i485FilingDate: v.optional(v.string()),
  i485ReceiptDate: v.optional(v.string()),
  i485ReceiptNumber: v.optional(v.string()),
  // The I-485's Supplement J (the I-485J), a receipt of its own that looks like an I-485's. Kept only while
  // I485J_RECEIPTS_OPEN is on and the Privacy Policy names it (lib/i485jReceipts.ts).
  i485jReceiptNumber: v.optional(v.string()),
  i485BiometricsDate: v.optional(v.string()),
  i485InterviewDate: v.optional(v.string()),
  // The day USCIS moved the I-485 to a field office (the newest move, when it moved more than once).
  i485TransferDate: v.optional(v.string()),
  i485ApprovalDate: v.optional(v.string()),
  /** The date on USCIS's denial notice. The case stays in the I-485 stage, back to working; an approval wins. */
  i485DenialDate: v.optional(v.string()),
  eadFilingDate: v.optional(v.string()),
  eadReceiptNumber: v.optional(v.string()),
  eadApprovalDate: v.optional(v.string()),
  /** The day the work permit card ends, as printed on it: a date to renew by, never a step or a counted figure. */
  eadExpirationDate: v.optional(v.string()),
  /** The work permit's own biometrics appointment and the day its card came: the person's own page alone. */
  eadBiometricsDate: v.optional(v.string()),
  eadReceivedDate: v.optional(v.string()),
  apFilingDate: v.optional(v.string()),
  apReceiptNumber: v.optional(v.string()),
  apApprovalDate: v.optional(v.string()),
  /** The day the travel document ends, as printed on it: never a step or a counted figure. */
  apExpirationDate: v.optional(v.string()),
  /** The travel document's own biometrics appointment and the day it came: the person's own page alone. */
  apBiometricsDate: v.optional(v.string()),
  apReceivedDate: v.optional(v.string()),
  ...laterDecisionFields,
  // Consular processing, in State's order: the National Visa Center's case, welcome letter and fees, the DS-260,
  // documentarily complete (DQ), the interview letter and the interview, any 221(g) administrative processing after it
  // (convex/lib/perm/greenCard.ts). The person types each one.
  /** USCIS sent the approved petition to NVC: the day NVC's weekly "creating cases received on" is set against. */
  nvcSentDate: v.optional(v.string()),
  nvcReceivedDate: v.optional(v.string()),
  nvcWelcomeLetterDate: v.optional(v.string()),
  nvcFeesPaidDate: v.optional(v.string()),
  ds260SubmittedDate: v.optional(v.string()),
  nvcDocumentarilyCompleteDate: v.optional(v.string()),
  consularInterviewLetterDate: v.optional(v.string()),
  consularInterviewDate: v.optional(v.string()),
  consularAdminProcessingDate: v.optional(v.string()),
  // The consulate (a post page's address segment), the visa and the entry: kept only once the Privacy Policy names
  // them (CONSULAR_DETAILS_OPEN); until then every save refuses them.
  consularPost: v.optional(v.string()),
  visaIssuedDate: v.optional(v.string()),
  usEntryDate: v.optional(v.string()),
  // The card, on either path. A received card makes the case complete.
  cardProducedDate: v.optional(v.string()),
  cardReceivedDate: v.optional(v.string()),
  // An immigration court case (convex/lib/courtHearings.ts): the court, as its /immigration-courts page's address
  // segment, and each hearing's date and kind (and, on an asylum case, its adjournment code: lib/asylumCourt.ts). Kept only while the Privacy Policy names them (HEARING_DATES_OPEN),
  // and read only by the reminders and the person's calendar. No field holds an A-number.
  immigrationCourt: v.optional(v.string()),
  courtHearings: v.optional(v.array(courtHearingValidator)),
  // An asylum case (convex/lib/perm/greenCard.ts ASYLUM_TEXT_FIELDS): the I-589 filed, its receipt, the asylum office,
  // the interview and the decision, as the Privacy Policy names them (Dec 9 2026). No field holds an A-number.
  i589FilingDate: v.optional(v.string()),
  i589ReceiptNumber: v.optional(v.string()),
  asylumOffice: v.optional(v.string()),
  asylumInterviewDate: v.optional(v.string()),
  asylumDecisionDate: v.optional(v.string()),
  // The same case in immigration court (convex/lib/asylumCourt.ts): the day a judge decided it and the day a higher
  // court sent it back. Kept only while ASYLUM_COURT_CLOCK_OPEN is on and the Privacy Policy names them.
  asylumJudgeDecisionDate: v.optional(v.string()),
  asylumRemandDate: v.optional(v.string()),
  // How a case was decided where a day alone doesn't say, and the date on the Notice to Appear (convex/lib/caseOutcomes.ts).
  // Kept only while CASE_OUTCOMES_OPEN is on and the Privacy Policy names them; the judge's day is the one above.
  asylumOfficeOutcome: v.optional(v.string()),
  noticeToAppearDate: v.optional(v.string()),
  judgeOutcome: v.optional(v.string()),
  // An immigrant visa refused at the consulate, and the ground of the law (convex/lib/visaRefusal.ts). Kept only while
  // VISA_REFUSAL_OPEN is on and the Privacy Policy names them.
  visaRefusalDate: v.optional(v.string()),
  visaRefusalGround: v.optional(v.string()),
  // Which kind of petition an EB-4's I-360 or an H-1B's I-129 is (convex/lib/petitionKind.ts). Kept only while
  // PETITION_KIND_OPEN is on and the Privacy Policy names it.
  petitionKind: v.optional(v.string()),
  // A wage determination DOL was asked to look at again, and supervised recruitment (convex/lib/dolReviewSteps.ts). Kept
  // only while DOL_REVIEW_STEPS_OPEN is on and the Privacy Policy names them.
  pwdRedeterminationAskedDate: v.optional(v.string()),
  pwdRedeterminationAnsweredDate: v.optional(v.string()),
  pwdRedeterminationOutcome: v.optional(v.string()),
  pwdDirectorAskedDate: v.optional(v.string()),
  pwdDirectorAnsweredDate: v.optional(v.string()),
  pwdDirectorOutcome: v.optional(v.string()),
  pwdBalcaAskedDate: v.optional(v.string()),
  pwdBalcaAnsweredDate: v.optional(v.string()),
  pwdBalcaOutcome: v.optional(v.string()),
  supervisedNoticeDate: v.optional(v.string()),
  supervisedAdDueDate: v.optional(v.string()),
  supervisedAdSentDate: v.optional(v.string()),
  supervisedReportAskedDate: v.optional(v.string()),
  supervisedReportDueDate: v.optional(v.string()),
  supervisedReportSentDate: v.optional(v.string()),
  // An asylee's I-730 for a spouse or child (convex/lib/asyleeRelative.ts). Kept only while ASYLEE_RELATIVE_OPEN is on and
  // the Privacy Policy names it.
  i730ReceiptNumber: v.optional(v.string()),
  i730FilingDate: v.optional(v.string()),
  i730ApprovalDate: v.optional(v.string()),
  i730DenialDate: v.optional(v.string()),
  // An asylum case's fingerprint appointment, an I-130's interview and an I-907's own receipt (convex/lib/stepDetails.ts).
  // Kept only while STEP_DETAILS_OPEN is on and the Privacy Policy names them.
  asylumBiometricsDate: v.optional(v.string()),
  i130InterviewDate: v.optional(v.string()),
  i907ReceiptNumber: v.optional(v.string()),
  // A Temporary Protected Status case (convex/lib/perm/greenCard.ts TPS_TEXT_FIELDS): the country (its two-letter
  // code), the I-821's receipt and filing day, its biometrics, its decision, and the day the person re-registered.
  // Kept only while TPS_ROAD is on and the Privacy Policy names them (convex/lib/tps.ts). No field holds an A-number.
  tpsCountry: v.optional(v.string()),
  i821ReceiptNumber: v.optional(v.string()),
  i821FilingDate: v.optional(v.string()),
  i821BiometricsDate: v.optional(v.string()),
  i821ApprovalDate: v.optional(v.string()),
  i821DenialDate: v.optional(v.string()),
  tpsReregistrationDate: v.optional(v.string()),
  // A DACA case (convex/lib/perm/greenCard.ts DACA_TEXT_FIELDS): the I-821D's receipt and filing day, whether it's a
  // first request or a renewal, its biometrics, its decision, the day the deferred action ends (from the approval
  // notice), and the day the person filed to renew it. Kept only while DACA_ROAD is on and the Privacy Policy names
  // them (convex/lib/roadSwitches.ts). No field holds an A-number.
  i821dReceiptNumber: v.optional(v.string()),
  dacaRequestType: v.optional(v.string()),
  i821dFilingDate: v.optional(v.string()),
  i821dBiometricsDate: v.optional(v.string()),
  i821dApprovalDate: v.optional(v.string()),
  i821dDenialDate: v.optional(v.string()),
  dacaExpirationDate: v.optional(v.string()),
  dacaRenewalFilingDate: v.optional(v.string()),
  // A naturalization case (convex/lib/perm/greenCard.ts N400_TEXT_FIELDS): the N-400's receipt and filing day, its
  // biometrics, the interview (at the field office kept in i485FieldOffice), the decision, the day the person took the
  // oath, and what the first day to file is counted from: "Resident since" on the green card, the rule ("five" or
  // "three"), and on the three-year rule the wedding and the day the spouse became a citizen. Kept only while
  // N400_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts). No field holds an A-number.
  n400ReceiptNumber: v.optional(v.string()),
  n400FilingDate: v.optional(v.string()),
  n400BiometricsDate: v.optional(v.string()),
  n400InterviewDate: v.optional(v.string()),
  n400ApprovalDate: v.optional(v.string()),
  n400DenialDate: v.optional(v.string()),
  n400OathDate: v.optional(v.string()),
  residentSinceDate: v.optional(v.string()),
  naturalizationPath: v.optional(v.string()),
  n400MarriageDate: v.optional(v.string()),
  n400SpouseCitizenDate: v.optional(v.string()),
  // The person's own O-1 (convex/lib/perm/greenCard.ts O1_TEXT_FIELDS): the I-129's receipt and filing day, premium
  // processing ("yes" or "no"), a request for evidence and the day it was answered, the decision, how the status is
  // taken up ("consular" or "change") and the day a visa was stamped, the period on the approval notice, and the day
  // an extension was filed. Kept only while O1_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts).
  o1ReceiptNumber: v.optional(v.string()),
  o1FilingDate: v.optional(v.string()),
  o1Premium: v.optional(v.string()),
  o1RfeIssuedDate: v.optional(v.string()),
  o1RfeResponseDate: v.optional(v.string()),
  o1ApprovalDate: v.optional(v.string()),
  o1DenialDate: v.optional(v.string()),
  o1StatusPath: v.optional(v.string()),
  o1VisaIssuedDate: v.optional(v.string()),
  o1ValidFromDate: v.optional(v.string()),
  o1ValidUntilDate: v.optional(v.string()),
  o1ExtensionFilingDate: v.optional(v.string()),
  // An F-1 student's OPT (convex/lib/perm/greenCard.ts OPT_TEXT_FIELDS): the I-765's receipt, category ("c3b" or
  // "c3c") and filing day, the decision, the card received and the first and last day on it, the first day of work, the
  // newest job's last day when between jobs, and the unemployment days counted earlier (a whole number as text). Kept
  // only while OPT_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts).
  optReceiptNumber: v.optional(v.string()),
  optCategory: v.optional(v.string()),
  optFilingDate: v.optional(v.string()),
  optApprovalDate: v.optional(v.string()),
  optDenialDate: v.optional(v.string()),
  optCardReceivedDate: v.optional(v.string()),
  optStartDate: v.optional(v.string()),
  optEndDate: v.optional(v.string()),
  optEmploymentStartDate: v.optional(v.string()),
  optEmploymentEndDate: v.optional(v.string()),
  optUnemploymentDaysBefore: v.optional(v.string()),
  // The days a STEM OPT student's I-983, validation reports and self-evaluations went to the school
  // (convex/lib/stemReports.ts). Kept only while STEM_REPORTS_OPEN is on and the Privacy Policy names them.
  optTrainingPlanDate: v.optional(v.string()),
  optValidation6Date: v.optional(v.string()),
  optValidation12Date: v.optional(v.string()),
  optEvaluation12Date: v.optional(v.string()),
  optValidation18Date: v.optional(v.string()),
  optValidation24Date: v.optional(v.string()),
  optEvaluationFinalDate: v.optional(v.string()),
  // An I-751 case, removing the conditions on a two-year green card (convex/lib/perm/greenCard.ts I751_TEXT_FIELDS):
  // the I-751's receipt and filing day, its biometrics, the interview (USCIS waives many), the decision, and the day
  // the conditional card ends, which the 90 days to file count back from (convex/lib/i751Road.ts). Kept only while
  // I751_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts). No field holds an A-number.
  i751ReceiptNumber: v.optional(v.string()),
  i751FilingDate: v.optional(v.string()),
  i751BiometricsDate: v.optional(v.string()),
  i751InterviewDate: v.optional(v.string()),
  i751ApprovalDate: v.optional(v.string()),
  i751DenialDate: v.optional(v.string()),
  // Any other USCIS form tracked alone (convex/lib/perm/greenCard.ts OTHER_TEXT_FIELDS): which form, the visa class an
  // I-129 or an I-539 names, the receipt and the days the form has (convex/lib/otherForm.ts). Kept only while
  // OTHER_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts). No field holds an A-number.
  otherForm: v.optional(v.string()),
  otherClass: v.optional(v.string()),
  otherReceiptNumber: v.optional(v.string()),
  otherFilingDate: v.optional(v.string()),
  otherBiometricsDate: v.optional(v.string()),
  otherRfeDate: v.optional(v.string()),
  otherInterviewDate: v.optional(v.string()),
  otherApprovalDate: v.optional(v.string()),
  otherDenialDate: v.optional(v.string()),
  // An H-4 spouse's work permit (convex/lib/perm/greenCard.ts H4_TEXT_FIELDS): the I-765's receipt and days, what it
  // rests on ("i140" or "ac21"), the card's last day and its renewal's filing. Kept only while H4_ROAD is on and the
  // Privacy Policy names them (convex/lib/roadSwitches.ts).
  h4ReceiptNumber: v.optional(v.string()),
  // The status alone, with no work permit: its steps are the I-539's below (convex/lib/h4Status.ts). Set when it's made.
  h4StatusOnly: v.optional(v.boolean()),
  h4Basis: v.optional(v.string()),
  h4FilingDate: v.optional(v.string()),
  h4ApprovalDate: v.optional(v.string()),
  h4DenialDate: v.optional(v.string()),
  h4CardReceivedDate: v.optional(v.string()),
  h4CardEndDate: v.optional(v.string()),
  h4RenewalFilingDate: v.optional(v.string()),
  // A K-1 fiancé(e)'s case (convex/lib/perm/greenCard.ts K1_TEXT_FIELDS): the I-129F's receipt and days, the National
  // Visa Center, the interview, the visa, the entry and the wedding, which has to be within 90 days of it
  // (convex/lib/k1Road.ts). Kept only while K1_ROAD is on and the Privacy Policy names them (convex/lib/roadSwitches.ts).
  k1ReceiptNumber: v.optional(v.string()),
  k1FilingDate: v.optional(v.string()),
  k1ApprovalDate: v.optional(v.string()),
  k1DenialDate: v.optional(v.string()),
  k1NvcReceivedDate: v.optional(v.string()),
  k1InterviewDate: v.optional(v.string()),
  k1VisaIssuedDate: v.optional(v.string()),
  k1EntryDate: v.optional(v.string()),
  k1MarriageDate: v.optional(v.string()),
  conditionalCardEndDate: v.optional(v.string()),
  // The USCIS field office handling the I-485 (its code), and NVC's case number (CASE_DETAIL_TEXT_FIELDS).
  i485FieldOffice: v.optional(v.string()),
  nvcCaseNumber: v.optional(v.string()),
  // The National Visa Center steps the owner has been told NVC reached, each once (convex/nvcDayNotices.ts).
  nvcDaysTold: v.optional(v.array(nvcStepValidator)),
  // The notices about the case its owner has been told, by key, each once (convex/caseNotices.ts).
  noticesTold: v.optional(v.array(v.string())),
  // The name the person gave their own case ("Mom's green card"), shown wherever the case is named (roadNameOf).
  roadName: v.optional(v.string()),
  // The days the person's own passport, I-94 and visa stamp end (convex/lib/personalDocDates.ts), for their road,
  // calendar and reminders alone. Kept only while PERSONAL_DOC_DATES_OPEN is on and the Privacy Policy names them.
  // No field holds a passport or I-94 number.
  passportExpirationDate: v.optional(v.string()),
  i94ExpirationDate: v.optional(v.string()),
  visaStampExpirationDate: v.optional(v.string()),
  // Which of the passport's and the I-94's days were saved since the early reminder existed: a day saved before it isn't
  // reminded of late (perm/deadlines/personalDocDeadlines.ts earlyReminderDue).
  earlyReminderFor: v.optional(v.array(v.union(...EARLY_REMINDER_TYPES.map((t) => v.literal(t))))),
  // The person's own I-539, to extend their stay or change status (convex/lib/i539.ts): its receipt, its days, and a
  // request for evidence on it. Kept only while I539_OPEN is on and the Privacy Policy names it.
  i539ReceiptNumber: v.optional(v.string()),
  i539FilingDate: v.optional(v.string()),
  i539BiometricsDate: v.optional(v.string()),
  i539RfeDate: v.optional(v.string()),
  i539RfeDueDate: v.optional(v.string()),
  i539RfeAnsweredDate: v.optional(v.string()),
  i539ApprovalDate: v.optional(v.string()),
  i539DenialDate: v.optional(v.string()),

  // Organization & Metadata
  priorityLevel: v.union(
    v.literal("low"),
    v.literal("normal"),
    v.literal("high"),
    v.literal("urgent")
  ),
  isFavorite: v.boolean(),
  /**
   * Pinned cases appear at top of case list.
   * @optional Backwards compatibility - existing documents default to false.
   */
  isPinned: v.optional(v.boolean()),
  notes: v.optional(
    v.array(
      v.object({
        id: v.string(),
        content: v.string(),
        createdAt: v.number(),
        status: v.union(
          v.literal("pending"),
          v.literal("done"),
          v.literal("deleted")
        ),
        // Extended fields for full journal functionality (optional for backward compatibility)
        priority: v.optional(
          v.union(v.literal("high"), v.literal("medium"), v.literal("low"))
        ),
        category: v.optional(
          v.union(
            v.literal("follow-up"),
            v.literal("document"),
            v.literal("client"),
            v.literal("internal"),
            v.literal("deadline"),
            v.literal("other")
          )
        ),
        dueDate: v.optional(v.string()), // ISO date string
        /** Which colleague a to-do is given to, read against the team as it is now. Only teamCases.giveTodo sets it. */
        assignedTo: v.optional(v.id("users")),
      })
    )
  ),
  tags: v.array(v.string()),

  // Job Description (for PERM postings)
  /**
   * Position title for the job description.
   * Inherited from positionTitle by default, but can be edited independently.
   * Used for template matching and display.
   * @optional Backwards compatibility - existing documents won't have this.
   */
  jobDescriptionPositionTitle: v.optional(v.string()),
  /**
   * Job description text for PERM postings.
   * Can be loaded from templates or entered manually.
   * @optional Backwards compatibility - existing documents won't have this.
   */
  jobDescription: v.optional(v.string()),
  /**
   * Reference to the template this job description was loaded from.
   * Null if entered manually or if template was deleted.
   * @optional Only set when loaded from a template.
   */
  jobDescriptionTemplateId: v.optional(v.id("jobDescriptionTemplates")),

  // Calendar integration - maps deadline type to Google Calendar event ID
  calendarEventIds: v.optional(
    v.object({
      pwd_expiration: v.optional(v.string()),
      eta9089_filing_window: v.optional(v.string()),
      eta9089_filing: v.optional(v.string()),
      filing_window_closes: v.optional(v.string()),
      eta9089_expiration: v.optional(v.string()),
      i140_filing_deadline: v.optional(v.string()),
      rfi_due: v.optional(v.string()),
      pwd_rfi_due: v.optional(v.string()),
      rfe_due: v.optional(v.string()),
      recruitment_end: v.optional(v.string()),
      recruitment_window_closes: v.optional(v.string()),
      job_order_start_deadline: v.optional(v.string()),
      notice_of_filing_start_deadline: v.optional(v.string()),
      first_sunday_ad_deadline: v.optional(v.string()),
      second_sunday_ad_deadline: v.optional(v.string()),
      audit_answer_due: v.optional(v.string()),
      denial_review_due: v.optional(v.string()),
      balca_request_due: v.optional(v.string()),
      // The next wage review and supervised recruitment (lib/dolReviewSteps.ts)
      pwd_review_due: v.optional(v.string()),
      supervised_ad_due: v.optional(v.string()),
      supervised_report_due: v.optional(v.string()),
      // USCIS's premium day on the I-140 (lib/perm/calculators/premiumClock.ts)
      premium_action_due: v.optional(v.string()),
      // The green card's appointments
      biometrics_appointment: v.optional(v.string()),
      i485_interview: v.optional(v.string()),
      consular_interview: v.optional(v.string()),
      // An asylum case's appointments and an I-130's interview (lib/stepDetails.ts)
      asylum_biometrics: v.optional(v.string()),
      asylum_interview: v.optional(v.string()),
      i130_interview: v.optional(v.string()),
      // Immigration court hearings, one slot each for the nearest six ahead (lib/calendarTypes.ts HEARING_SLOTS)
      court_hearing_1: v.optional(v.string()),
      court_hearing_2: v.optional(v.string()),
      court_hearing_3: v.optional(v.string()),
      court_hearing_4: v.optional(v.string()),
      court_hearing_5: v.optional(v.string()),
      court_hearing_6: v.optional(v.string()),
      // An H-1B or H-2 case's dates, one slot each (lib/calendarTypes.ts EVENT_TYPE_TO_SLOT)
      lca_filing_opens: v.optional(v.string()),
      h1b_petition_filing_opens: v.optional(v.string()),
      h1b_extension_filing_opens: v.optional(v.string()),
      h1b_stay_ends: v.optional(v.string()),
      h1b_extension_work_ends: v.optional(v.string()),
      h1b_six_years_end: v.optional(v.string()),
      h2_job_order_opens: v.optional(v.string()),
      h2_job_order_closes: v.optional(v.string()),
      h2_application_opens: v.optional(v.string()),
      h2_application_closes: v.optional(v.string()),
      h2a_application_due: v.optional(v.string()),
      h2_recruitment_report_due: v.optional(v.string()),
      h2_deficiency_response_due: v.optional(v.string()),
      h2_appeal_due: v.optional(v.string()),
      h2_three_years_end: v.optional(v.string()),
      work_visa_grace_ends: v.optional(v.string()),
      // A green card case's work permit renewal and the two permits' ends, one slot each (EVENT_TYPE_TO_SLOT)
      ead_renewal_opens: v.optional(v.string()),
      ead_expiration: v.optional(v.string()),
      ap_expiration: v.optional(v.string()),
      // The person's own passport, I-94 and visa stamp, one slot each (EVENT_TYPE_TO_SLOT)
      passport_expiration: v.optional(v.string()),
      i94_expiration: v.optional(v.string()),
      visa_stamp_expiration: v.optional(v.string()),
      // An answer to USCIS on the person's own I-539 (EVENT_TYPE_TO_SLOT)
      i539_rfe_due: v.optional(v.string()),
      // An I-751 case's 90 days to file and its conditional card's end, one slot each (EVENT_TYPE_TO_SLOT)
      i751_window_opens: v.optional(v.string()),
      conditional_card_ends: v.optional(v.string()),
      // A naturalization case's first day to file (EVENT_TYPE_TO_SLOT)
      n400_filing_opens: v.optional(v.string()),
      // An OPT case's days, one slot each (EVENT_TYPE_TO_SLOT)
      opt_ends: v.optional(v.string()),
      opt_unemployment_limit: v.optional(v.string()),
      stem_validation_due: v.optional(v.string()),
      stem_evaluation_due: v.optional(v.string()),
    })
  ),
  calendarSyncEnabled: v.boolean(),
  /**
   * Whether to display this case on the timeline view.
   * @optional Backwards compatibility - existing documents default to true.
   */
  showOnTimeline: v.optional(v.boolean()),

  // Document attachments (ISS-007)
  documents: v.array(
    v.object({
      id: v.string(),
      name: v.string(),
      // A storage address opens for anyone who holds it, so none is written or returned: a file is read through
      // /api/case-documents by its case's owner (convex/lib/documents.ts). No row holds one; the field stays for a list
      // a screen sends back.
      url: v.optional(v.string()),
      storageId: v.optional(v.string()), // Convex _storage ID for deletion
      mimeType: v.string(),
      size: v.number(), // File size in bytes
      uploadedAt: v.number(),
      category: v.optional(
        v.union(
          v.literal("pwd"),
          v.literal("recruitment"),
          v.literal("eta9089"),
          v.literal("i140"),
          v.literal("general")
        )
      ),
      /** The recruitment step this file proves: a key of convex/lib/perm/recruitment/steps.ts. */
      step: v.optional(v.string()),
    })
  ),

  // Duplicate tracking
  // When a case is created as a duplicate (user chose "Create Anyway"), this stores the original
  duplicateOf: v.optional(v.id("cases")),
  // Timestamp when this case was marked as a duplicate (for filtering/metrics)
  markedAsDuplicateAt: v.optional(v.number()),

  // Closure tracking (auto-closure and manual)
  closureReason: v.optional(v.union(
    // Auto-closure reasons
    v.literal("pwd_expired"),
    v.literal("recruitment_window_missed"),
    v.literal("filing_window_missed"),
    v.literal("eta9089_expired"),
    // Manual closure reasons
    v.literal("withdrawn"),
    v.literal("denied"),
    v.literal("manual"),
    v.literal("other")
  )),
  closedAt: v.optional(v.number()),
  // The closure the "This case can be closed" notice last told of (closureHintKey), so it's told once, even after
  // the notice is deleted. Server-set (deadlineEnforcement.noteClosableCases).
  closureHintFor: v.optional(v.string()),

  // Timestamps
  createdAt: v.number(),
  updatedAt: v.number(),
  deletedAt: v.optional(v.number()),
})
  .index("by_household", ["householdOf"])
  .index("by_user_id", ["userId"])
  .index("by_user_and_deleted", ["userId", "deletedAt"])
  .index("by_user_and_duplicate", ["userId", "duplicateOf"])
  .index("by_user_and_updated_at", ["userId", "updatedAt"]) // ISS-009: Sorting index
  .index("by_deleted_at", ["deletedAt"])
  // Collect every watchable saved case across all accounts for the 5-minute
  // DOL sweep (convex/appCaseWatch.ts): eq("deletedAt", undefined) then a
  // range q.gte("caseNumber", "") returns exactly the live cases that carry
  // a DOL number, since undefined sorts before "". Deleted cases and cases
  // without a number are skipped by the range, not read (Nov 4 2026: the
  // sweep had walked `by_case_number` and filtered deleted cases in JS,
  // reading each one whole every 5 minutes; nothing else read that index).
  .index("by_deletedAt_caseNumber", ["deletedAt", "caseNumber"])
  // The same read for an H-1B's LCA and an H-2 or CW-1 case's labor certification (convex/lib/watchedNumber.ts).
  .index("by_deletedAt_lcaCaseNumber", ["deletedAt", "lcaCaseNumber"])
  .index("by_deletedAt_h2CaseNumber", ["deletedAt", "h2CaseNumber"]);
