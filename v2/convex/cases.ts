import { nvcWaitOf } from "../src/lib/nvcOwnDay";
import { lastUpdatesFor } from "./firmUpdates";
import { matchesUpdates, type LastUpdate } from "./lib/lastUpdates";
import { CASE_KIND_GROUPS, cleanRoadName, matchesKind, matchesStage } from "./lib/road/caseRoadView";
import { query, mutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v, ConvexError, type Infer, type ObjectType } from "convex/values";
import type { WithoutSystemFields } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { casesTable } from "./lib/casesTable";
import { getCurrentUserId, getCurrentUserIdOrNull, verifyOwnership } from "./lib/auth";
import { accessToCase, type CaseAccount, casesAccount, casesAccountOrNull, readAccountCases, shows, verifyCaseAccess } from "./lib/caseAccount";
import { rateLimiter } from "./rateLimitConfig";
import { logCreate, logUpdate, logDelete } from "./lib/audit";
import { DOCUMENTS_THROUGH_UPLOAD_MESSAGE, filesNotHeld, withFileAddresses } from "./lib/documents";
import { validateCaseText } from "./lib/validation";
import { blanksCleared, withoutBlanks } from "./lib/emptied";
import { caseHolder, givenToWhoeverAdds, readShownCases } from "./lib/teamCases";
import { easternDay } from "./lib/time";
import { calendarPreferencesFor } from "./googleCalendarSync";
import { extractCalendarEvents } from "./lib/calendarEventExtractor";
import { calendarSyncCase } from "./lib/caseDates";
import { readUserCases, USER_CASES_MAX } from "./lib/userCases";
import { encryptToken, decryptToken, isEncryptedToken } from "./lib/crypto";
import {
  createCaseListPagination,
  type CaseListResponse,
  isCaseListSortField,
  isSortOrder,
  USCIS_UPDATE_FILTERS,
} from "./lib/caseListTypes";
import { filterBySearch, listedCard, sortCases, determineReopenStatus } from "./lib/caseListHelpers";
import { accountGroups, groupsOf, groupsToStore, importedGroups, inGroup } from "./lib/groups";
import { keepTodoPeople } from "./lib/todos";
import { compareByCustomOrder, orderLookup } from "./lib/customOrder";
import {
  calculateDerivedDates,
  expirationAfterDayChange,
  resolveEta9089ExpirationDate,
  resolvePwdExpirationDate,
} from "./lib/derivedCalculations";
import { addsRefusals } from "./lib/fillGuard";
import {
  calculateAutoStatus,
  calculateI140FilingDeadline,
  calculatePWDExpiration,
  firstStageOf,
  isCaseOpen,
  mapToValidatorFormat,
  shownProgress,
  validateCase,
} from "./lib/perm";
import {
  ASYLUM_TEXT_FIELDS,
  CASE_DETAIL_TEXT_FIELDS,
  DACA_TEXT_FIELDS,
  GREEN_CARD_TEXT_FIELDS,
  pickGreenCardFields,
  H4_TEXT_FIELDS,
  I751_TEXT_FIELDS,
  K1_TEXT_FIELDS,
  OTHER_TEXT_FIELDS,
  N400_TEXT_FIELDS,
  O1_TEXT_FIELDS,
  OPT_TEXT_FIELDS,
  TPS_TEXT_FIELDS,
  basisChangeRefused,
  PERSONAL_ONLY_BASES,
  PERSONAL_ONLY_FIELDS,
  i140CategoryFor,
  needsLaborCertification,
  type CaseBasis,
  type EbCategory,
  type FamilyCategory,
  type GreenCardPath,
  type GreenCardTextField,
  type I140Category,
} from "./lib/perm/greenCard";
import { formatCaseStatus, formatProgressStatus } from "./lib/notificationHelpers";
import { openRoads, SWITCHED, SWITCHED_ROADS, switchedDetailsRefused } from "./lib/roadSwitches";
import { earlyReminderForAfter } from "./lib/perm/deadlines/personalDocDeadlines";
import { PERSONAL_DOC_DATE_FIELDS, personalDocDatesOf, personalDocDatesOpen, personalDocDatesRefused } from "./lib/personalDocDates";
import { ASYLUM_COURT_FIELDS, asylumCourtClockOpen, asylumCourtOf, asylumCourtProblems, asylumCourtRefused } from "./lib/asylumCourt";
import { CASE_OUTCOME_FIELDS, caseOutcomeProblems, caseOutcomesOf, caseOutcomesOpen, caseOutcomesRefused } from "./lib/caseOutcomes";
import { ASYLEE_RELATIVE_FIELDS, asyleeRelativeOf, asyleeRelativeOpen, asyleeRelativeProblems, asyleeRelativeRefused, holdsAsyleeRelative } from "./lib/asyleeRelative";
import { STEP_DETAIL_FIELDS, stepDetailsOf, stepDetailsOpen, stepDetailsProblems, stepDetailsRefused, type StepDetailField } from "./lib/stepDetails";
import { DOL_REVIEW_FIELDS, dolReviewFieldsOf, dolReviewProblems, dolReviewRefused, dolReviewStepsOpen } from "./lib/dolReviewSteps";
import { LATER_DECISION_CHECKED_WITH, LATER_DECISION_FIELDS, LATER_DECISIONS_OPEN, laterDecisionProblems, laterDecisionsOf, laterDecisionsRefused, type LaterDecisionField, type LaterDecisionKind } from "./lib/laterDecisions";
import { petitionKindKept, petitionKindOf, petitionKindOpen, petitionKindRefused } from "./lib/petitionKind";
import { VISA_REFUSAL_FIELDS, visaRefusalOf, visaRefusalOpen, visaRefusalProblems, visaRefusalRefused } from "./lib/visaRefusal";
import { visaStatusByCase, type ListedVisaStatus } from "./lib/visaLookRows";
import { visaStatusKeyValidator } from "./lib/visaLooks";
import { CITIZENSHIP_FIELDS, citizenshipOf, citizenshipOpen, citizenshipRefused } from "./lib/citizenship";
import { offeredWageOf, offeredWageOpen, offeredWageRefused } from "./lib/offeredWage";
import { premiumFormsOpen, premiumStartOf, premiumStartRefused } from "./lib/premiumForms";
import { hasOtherPremiumClock, premiumKindOf, PREMIUM_CHECK_FIELDS, type CasePremiumFacts } from "./lib/perm/calculators/casePremium";
import { validatePremiumStart } from "./lib/perm/validators/premium";
import { cw1CasesOpen, cw1Refused } from "./lib/cw1Cases";
import { workVisaDetailsOpen, workVisaDetailsRefused } from "./lib/workVisaDetails";
import { validateStemReports } from "./lib/perm/validators/stemReports";
import { isStemOpt } from "./lib/optRoad";
import { STEM_REPORT_FIELDS, stemReportsKept, stemReportsOpen, stemReportsRefused } from "./lib/stemReports";
import { importableRequests, requestEntryProblems } from "./lib/perm/validators/requestEntries";
import { AUDIT_ANSWER_FIELDS, auditAnswerProblems, auditFieldsOf, type AuditFacts } from "./lib/perm/deadlines/auditAnswer";
import { PWD_RFI_FIELDS, pwdRfiProblems, type PwdRfiFacts } from "./lib/perm/deadlines/pwdRfi";
import { otherOf, otherProblems } from "./lib/otherForm";
import { holdsI539, I539_FIELDS, i539Of, i539Open, i539Refused, type I539Facts } from "./lib/i539";
import { validateI539 } from "./lib/perm/validators/i539";
import { i485jReceiptRefused, i485jReceiptsOpen } from "./lib/i485jReceipts";
import { changedCaseFields, DELETED_KEPT_LINE, namedCases, noticeOwnChange } from "./lib/caseActivityNotice";
import { deleteReadsLeavingCase, stopAlertsLeavingCase } from "./lib/caseAlertsLeaving";
import { checkNewReceipts } from "./lib/receiptReconcileStore";
import { receiptsOfCase } from "./lib/caseReceipts";
import { alertsOwnReceipts, startReceiptAlert, accountEmail } from "./caseReceipts";
import { queueRecordedApprovals } from "./congratsNotes";
import { scheduleCalendarSync, scheduleCalendarSyncBulk } from "./lib/calendarSyncHelpers";
import { scheduleFillForNewNumbers, scheduleRecordFill } from "./lib/recordFill";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import {
  deleteCaseApplicants,
  deleteCaseCalendarFeeds,
  deleteCaseEstimateRecords,
  deleteCaseClientLinks,
  deleteCaseReminderRecipients,
  deleteCaseMatches,
  deleteCaseShares,
  deleteCaseVisaStatuses,
  unlinkCaseHouseholds,
} from "./lib/deletion";
import { deleteCaseDocumentBlobs } from "./lib/caseDocumentBlobs";
import { dolCaseNumberOnCreate, dolCaseNumberOnUpdate, dolNumberKey } from "./lib/dolCaseNumber";
import { watchedNumberOf } from "./lib/watchedNumber";
import { onTimeline, timelineSwitchFor, timelineSwitchForEdit, timelineSwitchForNewCase } from "./lib/timelineShow";
import { caseGonePhrase, caseGoneWords, caseInSentence, duplicateKey, personKey } from "./lib/caseLabel";
import { pickAc21Source } from "./lib/perm/ac21";
import { CONSULAR_DETAILS_OPEN, FAMILY_CASES_OPEN, consularDetailsHeld, consularDetailsRefused, hasNoGreenCard, petitionFormOf } from "./lib/perm/greenCard";
import { CASE_TYPES, WORK_VISA_CASES_OPEN, WORK_VISA_DATE_FIELDS, WORK_VISA_TEXT_FIELDS, caseTypeOf, pickWorkVisaFields, workVisaRefused, type WorkVisaTextField } from "./lib/perm/workVisa";
import { COURT_DETAIL_FIELDS, HEARING_DATES_OPEN, courtDetailsRefused, courtHearingsProblem } from "./lib/courtHearings";
import { sideOf } from "./lib/audience";
import { FIRM_ROADS_CLOSED, firmRoadRefused, firmRoadsOpen } from "./lib/firmRoads";
import { readWithMainFacts } from "./lib/derivativeRead";
import { sentenceStart } from "./lib/reminderRecipients";
import { lookAfterCase } from "./lib/practiceNews";

const log = loggers.cases;

/**
 * Clear the auto-closure trail for a case that is leaving "closed": dismiss the
 * unread `auto_closure` alert notification(s) that drive the dashboard banner.
 * Without this, a case whose dates were corrected (so its status recomputes out
 * of closed) still shows the "auto-closed" alert. The case row's closureReason/
 * closedAt are cleared by the caller's own patch.
 */
async function dismissAutoClosureAlerts(
  ctx: MutationCtx,
  caseId: Id<"cases">
): Promise<void> {
  const notifs = await ctx.db
    .query("notifications")
    .withIndex("by_case_id", (q) => q.eq("caseId", caseId))
    .collect();
  const now = Date.now();
  for (const n of notifs) {
    if (n.type === "auto_closure" && !n.isRead) {
      await ctx.db.patch(n._id, { isRead: true, updatedAt: now });
    }
  }
}

/**
 * Encrypt FEIN for storage (returns undefined if input is undefined/null)
 */
async function encryptFein(fein: string | undefined | null): Promise<string | undefined> {
  if (!fein) return undefined;
  // Let encryptToken throw if OAUTH_ENCRYPTION_KEY is missing — never store plaintext. Key shared for OAuth tokens and FEIN encryption.
  return await encryptToken(fein);
}

/**
 * Decrypt FEIN for display (handles legacy plaintext gracefully)
 */
async function decryptFein(fein: string | undefined): Promise<string | undefined> {
  if (!fein) return undefined;
  if (!isEncryptedToken(fein)) return fein; // Legacy plaintext
  try {
    return await decryptToken(fein);
  } catch {
    // Corrupted or key mismatch — log and return undefined so UI shows empty field
    console.error("[decryptFein] Failed to decrypt FEIN — key mismatch or data corruption");
    return undefined;
  }
}

/**
 * Whether a save changed anything a synced calendar reads (calendarSyncCase: the dates, the requests, the names an
 * event carries) or turned the case's sync on. Read from the case before and after, never from which fields were sent:
 * a save that moves the filing window by an ad's date sends only that date.
 */
const calendarReads = (c: Doc<"cases">) => JSON.stringify([calendarSyncCase(c), c.calendarSyncEnabled !== false]);

/**
 * List cases for the current user
 * Supports filtering by status and favorites
 *
 * NOTE: This is a simple list query. For paginated lists with sorting,
 * use listFiltered instead.
 */


export const list = query({
  args: {
    status: v.optional(
      casesTable.validator.fields.caseStatus
    ),
    favoritesOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // Use null-safe auth check for graceful sign-out/timeout handling
    const account = await casesAccountOrNull(ctx);

    // Return empty array if not authenticated (handles sign-out transitions gracefully)
    if (account === null) {
      return [];
    }

    // Security: Verify userId exists in users table (protects against invalid/foreign auth tokens)
    const userExists = await ctx.db.get(account.accountId);
    if (!userExists) {
      console.warn("[list] Invalid userId from auth token:", account.actorId);
      return [];
    }

    // Live cases, newest first (convex/lib/userCases.ts)
    let filteredCases = (await readAccountCases(ctx, account)).cases;

    // Apply status filter if provided
    // A stage is a green card case's; an H-1B or H-2 case has none (closed excepted).
    if (args.status !== undefined) {
      filteredCases = filteredCases.filter((c) => matchesStage(c, args.status!));
    }

    // Apply favorites filter if provided
    if (args.favoritesOnly === true) {
      filteredCases = filteredCases.filter((c) => c.isFavorite === true);
    }

    // A derivative reads its main case's category and priority date (convex/lib/derivative.ts).
    filteredCases = await readWithMainFacts(ctx, filteredCases);

    // Decrypt FEIN for display
    return Promise.all(
      filteredCases.map(async (c) => ({
        ...withFileAddresses(c),
        employerFein: await decryptFein(c.employerFein),
      }))
    );
  },
});

/**
 * Get a single case by ID
 * Verifies ownership and that case is not deleted.
 *
 * Returns null for security reasons (to avoid leaking info about other users' cases)
 * when: case not found, case is deleted, user doesn't own the case, or user is not authenticated.
 * In development, distinct reasons are logged for debugging.
 */
export const get = query({
  args: {
    // The address's own text, so a string checked below. As v.id("cases") a cut-off or mistyped link threw
    // before the handler ran, and the page showed an error where "Case not found" exists.
    id: v.string(),
  },
  handler: async (ctx, args) => {
    // Use null-safe auth check for graceful sign-out/timeout handling
    const userId = await getCurrentUserIdOrNull(ctx);

    // Return null if not authenticated (handles sign-out transitions gracefully)
    if (userId === null) {
      if (process.env.NODE_ENV === "development") {
        log.debug('User not authenticated for get');
      }
      return null;
    }

    // Not the shape of a case's id: no such case.
    const id = ctx.db.normalizeId("cases", args.id);
    if (id === null) return null;

    const caseDoc = await ctx.db.get(id);

    if (!caseDoc) {
      // Case not found in database
      if (process.env.NODE_ENV === "development") {
        log.debug('Case not found', { resourceId: args.id });
      }
      return null;
    }

    // Verify not deleted
    if (caseDoc.deletedAt !== undefined) {
      // Case was soft-deleted
      if (process.env.NODE_ENV === "development") {
        log.debug('Case is deleted', { resourceId: args.id });
      }
      return null;
    }

    // Verify ownership
    const account = await accessToCase(ctx, caseDoc);
    if (!account) {
      // User doesn't own this case (security: don't reveal case exists)
      if (process.env.NODE_ENV === "development") {
        log.debug('Case access denied', { resourceId: args.id, userId });
      }
      return null;
    }

    // A derivative reads its main case's category and priority date (convex/lib/derivative.ts).
    const [read] = await readWithMainFacts(ctx, [caseDoc]);
    // Decrypt FEIN for display
    return {
      ...withFileAddresses(read!),
      employerFein: await decryptFein(caseDoc.employerFein),
      // The page leaves out what stays with the account holder (convex/team.ts).
      ...(account.colleague ? { colleague: true as const } : {}),
    };
  },
});

/** What an H-1B case's AC21 reading needs from the green card case: its name, its dates and its bulletin line. */
const AC21_SOURCE_FIELDS = [
  "employerName",
  "beneficiaryIdentifier",
  "caseStatus",
  "caseBasis",
  "ebCategory",
  "i140Category",
  "familyCategory",
  "countryOfBirth",
  "chargeabilityCountry",
  "eta9089FilingDate",
  "i140FilingDate",
  "i140ApprovalDate",
  "i140DenialDate",
  "retainedPriorityDate",
] as const;
const ac21SourceValidator = casesTable.validator.pick(...AC21_SOURCE_FIELDS).extend({ _id: v.id("cases") });

/**
 * The same person's green card case for an H-1B case of yours (convex/lib/perm/ac21.ts picks it): read only from the
 * signed-in account's own cases, and only for an H-1B case that account owns. Null otherwise, and for a case that
 * names no person.
 */
export const greenCardForPerson = query({
  args: { id: v.string() },
  returns: v.union(ac21SourceValidator, v.null()),
  handler: async (ctx, args): Promise<Infer<typeof ac21SourceValidator> | null> => {
    const id = ctx.db.normalizeId("cases", args.id);
    if (id === null) return null;
    const h1b = await ctx.db.get("cases", id);
    const account = await accessToCase(ctx, h1b);
    if (!h1b || !account || h1b.deletedAt !== undefined || caseTypeOf(h1b) !== "h1b") return null;
    if (!personKey(h1b.beneficiaryIdentifier)) return null;
    const source = pickAc21Source(h1b.beneficiaryIdentifier, (await readAccountCases(ctx, account)).cases);
    if (!source) return null;
    // Only the fields the reading needs, and only those the case holds.
    const out: Record<string, unknown> = { _id: source._id };
    for (const field of AC21_SOURCE_FIELDS) if (source[field] !== undefined) out[field] = source[field];
    return out as Infer<typeof ac21SourceValidator>;
  },
});

/**
 * The fields callers may send to `create` and `update`, taken from the `cases`
 * table so the arguments can't drift from it. The server sets the owner, the
 * derived recruitment dates, the closure fields and the timestamps.
 */
const caseTable = casesTable.validator;
const caseInput = caseTable.omit(
  "userId",
  "recruitmentStartDate",
  "recruitmentEndDate",
  "filingWindowOpens",
  "filingWindowCloses",
  "recruitmentWindowCloses",
  "closureReason",
  "closedAt",
  "closureHintFor",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "ownRoad",
  "receiptChecks",
  "premiumRemindersSent",
  "inquiryReminders",
  "assignedTo",
);

/** The calendar event slots callers may set; calendar sync writes every slot. */
const callerCalendarEventIds = caseTable.fields.calendarEventIds.pick(
  "pwd_expiration",
  "eta9089_filing_window",
  "eta9089_expiration",
  "i140_filing_deadline",
  "rfi_due",
  "rfe_due",
  "recruitment_end",
);

/**
 * `create` takes every field as optional, the employer and the position too: a person tracking their own case may
 * know neither, and each is then stored as empty text (convex/lib/caseLabel.ts names such a case).
 * The server stamps `markedAsDuplicateAt` from `duplicateOf`.
 */
const caseCreateArgs = {
  ...caseInput
    .omit(
      "markedAsDuplicateAt",
      // What the app writes on a case itself: a new one starts without them, so sending one is refused, never dropped.
      "liveStatus",
      "liveStatusSeenAt",
      "liveStatusChangedAt",
      "liveStatusIsFinal",
      "dolFiledOn",
      "watchEnabled",
      "eta9089CertificationFrom",
      "dolCertificationDate",
      "nvcDaysTold",
      "noticesTold",
      "earlyReminderFor",
      "householdOf",
      "householdRole",
      "derivative",
      "h4StatusOnly",
      "ownVisa",
      "ownCase",
    )
    .partial().fields,
  calendarEventIds: callerCalendarEventIds,
};

/**
 * What a colleague (lib/caseAccount.ts) may send for a firm's case: what a new case may be made with, less the account
 * holder's own calendar. The marks that say whose a case is, the watch and what the app writes itself aren't in it.
 */
const COLLEAGUE_FIELDS: ReadonlySet<string> = new Set(Object.keys(caseCreateArgs).filter((f) => f !== "calendarSyncEnabled" && f !== "calendarEventIds"));

function refuseHolderFields(account: CaseAccount, sent: Record<string, unknown>): void {
  if (!account.colleague) return;
  const held = Object.keys(sent).filter((f) => f !== "id" && sent[f] !== undefined && !COLLEAGUE_FIELDS.has(f));
  if (held.length > 0) throw new ConvexError("Only the account holder can change that.");
}

/** A text field `update` can clear: `null` removes the stored value. */
const clearableText = v.optional(v.union(v.string(), v.null()));

/** Every text field past the I-140 (dates, receipt numbers, countries), each clearable on update. */
const greenCardClearables = Object.fromEntries(GREEN_CARD_TEXT_FIELDS.map((f) => [f, clearableText])) as Record<
  GreenCardTextField,
  typeof clearableText
>;

/** An asylum case's fields, a TPS case's, a DACA case's, and the later-step details (lib/perm/greenCard.ts), each clearable on update. */
const caseDetailClearables = Object.fromEntries(PERSONAL_ONLY_FIELDS.map((f) => [f, clearableText])) as Record<
  (typeof PERSONAL_ONLY_FIELDS)[number],
  typeof clearableText
>;

/** The days USCIS or DOL's appeals board decided later (lib/laterDecisions.ts), each clearable on update. */
const laterDecisionClearables = Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, clearableText])) as Record<LaterDecisionField, typeof clearableText>;

/** The H-1B and H-2 fields (lib/perm/workVisa.ts), each clearable on update; the kind clears back to the green card. */
const workVisaClearables = {
  ...(Object.fromEntries(WORK_VISA_TEXT_FIELDS.map((f) => [f, clearableText])) as Record<WorkVisaTextField, typeof clearableText>),
  h1bRecapturedDays: v.optional(v.union(v.number(), v.null())),
  caseType: v.optional(v.union(...caseTable.fields.caseType.members, v.null())),
};

/**
 * `update` takes every field as optional, and an absent field keeps its stored
 * value. The fields listed here also take `null`, which clears them. Whether a
 * case is a sample is fixed when it's created.
 */
const caseUpdateArgs = {
  id: v.id("cases"),
  ...caseInput.omit("isSample").partial().fields,
  calendarEventIds: callerCalendarEventIds,
  caseNumber: clearableText,
  internalCaseNumber: clearableText,
  employerFein: clearableText,
  socCode: clearableText,
  socTitle: clearableText,
  jobOrderState: clearableText,
  pwdFilingDate: clearableText,
  pwdDeterminationDate: clearableText,
  pwdExpirationDate: clearableText,
  pwdRfiReceivedDate: clearableText,
  pwdRfiDueDate: clearableText,
  pwdRfiSubmittedDate: clearableText,
  pwdCaseNumber: clearableText,
  pwdWageLevel: clearableText,
  jobOrderStartDate: clearableText,
  jobOrderEndDate: clearableText,
  sundayAdFirstDate: clearableText,
  sundayAdSecondDate: clearableText,
  sundayAdNewspaper: clearableText,
  sundayAdJournalName: clearableText,
  additionalRecruitmentStartDate: clearableText,
  additionalRecruitmentEndDate: clearableText,
  recruitmentNotes: clearableText,
  recruitmentSummaryCustom: clearableText,
  noticeOfFilingStartDate: clearableText,
  noticeOfFilingEndDate: clearableText,
  eta9089FilingDate: clearableText,
  eta9089AuditDate: clearableText,
  eta9089AuditDueDate: clearableText,
  eta9089AuditResponseDate: clearableText,
  eta9089CertificationDate: clearableText,
  eta9089DenialDate: clearableText,
  eta9089ReconsiderationDate: clearableText,
  eta9089ReconsiderationDeniedDate: clearableText,
  eta9089BalcaRequestDate: clearableText,
  eta9089ExpirationDate: clearableText,
  eta9089CaseNumber: clearableText,
  i140FilingDate: clearableText,
  i140ReceiptDate: clearableText,
  i140ReceiptNumber: clearableText,
  i140ApprovalDate: clearableText,
  i140DenialDate: clearableText,
  i140ServiceCenter: clearableText,
  i140I907ReceivedDate: clearableText,
  retainedPriorityDate: clearableText,
  i140Category: v.optional(v.union(...caseTable.fields.i140Category.members, v.null())),
  jobDescription: clearableText,
  jobDescriptionPositionTitle: clearableText,
  ...greenCardClearables,
  ...caseDetailClearables,
  ...laterDecisionClearables,
  pwdWageAmount: v.optional(v.union(v.number(), v.null())),
  offeredWageAmount: v.optional(v.union(v.number(), v.null())),
  ...workVisaClearables,
  greenCardPath: v.optional(v.union(...caseTable.fields.greenCardPath.members, v.null())),
  ebCategory: v.optional(v.union(...caseTable.fields.ebCategory.members, v.null())),
  familyCategory: v.optional(v.union(...caseTable.fields.familyCategory.members, v.null())),
  // The immigration court (lib/courtHearings.ts): null clears it. Its hearings are a list, cleared by an empty one.
  immigrationCourt: clearableText,
};
/** The fields an edit clears with null: a blank text in one is a clear too (lib/emptied.ts). */
const CLEARABLE_FIELDS: ReadonlySet<string> = new Set(
  Object.entries(caseUpdateArgs).flatMap(([field, arg]) => (arg.kind === "union" && arg.members.some((m: { kind: string }) => m.kind === "null") ? [field] : [])),
);

/**
 * Compile-time proof that every argument `create` and `update` take is a
 * stored case field of the stored type (`null` on update means "clear").
 * The derived fields hold by construction. A field written out above could
 * name one the table doesn't have, and that would typecheck in the handler and
 * fail at runtime in `ctx.db.patch`.
 */
type StoredCase = WithoutSystemFields<Doc<"cases">>;
type FieldsFitTable<Args> = {
  [K in keyof Args]-?: K extends keyof StoredCase
    ? Exclude<Args[K], null | undefined> extends Exclude<StoredCase[K], undefined>
      ? true
      : false
    : false;
}[keyof Args];
type CaseArgsFitTable = false extends
  | FieldsFitTable<ObjectType<typeof caseCreateArgs>>
  | FieldsFitTable<Omit<ObjectType<typeof caseUpdateArgs>, "id">>
  ? never
  : true;
const _caseArgsFitTable: CaseArgsFitTable = true;
void _caseArgsFitTable;

/**
 * And the other way: every field lib/perm/greenCard.ts names is a stored text field, and the choice and category are
 * exactly its unions. A field added to the list but not the table, or narrowed in one, fails here at compile time.
 */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type GreenCardFitsTable = false extends
  | { [K in GreenCardTextField]: Same<Exclude<StoredCase[K], undefined>, string> }[GreenCardTextField]
  | Same<Exclude<StoredCase["greenCardPath"], undefined>, GreenCardPath>
  | Same<Exclude<StoredCase["ebCategory"], undefined>, EbCategory>
  | Same<Exclude<StoredCase["i140Category"], undefined>, I140Category>
  | Same<Exclude<StoredCase["caseBasis"], undefined>, CaseBasis>
  | Same<Exclude<StoredCase["familyCategory"], undefined>, FamilyCategory>
  ? never
  : true;
const _greenCardFitsTable: GreenCardFitsTable = true;
void _greenCardFitsTable;

/** The details of the person's own kind of case that `create` stores as they came: the kinds no function below handles. */
const OWN_KIND_FIELDS = [
  ...ASYLUM_TEXT_FIELDS,
  ...TPS_TEXT_FIELDS,
  ...DACA_TEXT_FIELDS,
  ...N400_TEXT_FIELDS,
  ...O1_TEXT_FIELDS,
  ...OPT_TEXT_FIELDS,
  ...I751_TEXT_FIELDS,
  ...H4_TEXT_FIELDS,
  ...K1_TEXT_FIELDS,
  ...OTHER_TEXT_FIELDS,
  ...CASE_DETAIL_TEXT_FIELDS,
] as const;
type OwnKindStored = Partial<Pick<StoredCase, (typeof OWN_KIND_FIELDS)[number]>>;

/**
 * An asylum, TPS, DACA, naturalization, O-1, OPT, I-751, H-4, K-1 or other-form case's own details, and the field office, NVC number
 * and name of any case, as a new case stores them: empty text is no value, and the name is cleaned as an edit cleans it.
 * planCaseCreate refused any whose switch is off.
 */
function ownKindFieldsForCreate(args: OwnKindStored): OwnKindStored {
  const out: OwnKindStored = {};
  for (const f of OWN_KIND_FIELDS) {
    const value = f === "roadName" && args.roadName ? cleanRoadName(args.roadName) : args[f];
    if (value) out[f] = value;
  }
  return out;
}

/** Whether a case has a PERM to hold a wage review or supervised recruitment: a green card case that needs a labor certification. */
function hasPermRoad(c: { caseType?: unknown; caseBasis?: CaseBasis | null; ebCategory?: string | null }): boolean {
  return (!c.caseType || c.caseType === "green-card") && needsLaborCertification({ caseBasis: c.caseBasis, ebCategory: c.ebCategory as EbCategory | undefined });
}

/** Which of lib/stepDetails.ts's facts a case of this kind has a step for. */
function stepDetailFits(c: Pick<CasePremiumFacts, "caseType" | "caseBasis" | "ebCategory">): Record<StepDetailField, boolean> {
  const greenCard = !c.caseType || c.caseType === "green-card";
  return {
    asylumBiometricsDate: greenCard && c.caseBasis === "asylum",
    i130InterviewDate: greenCard && c.caseBasis === "family",
    i907ReceiptNumber: premiumKindOf(c) !== null,
  };
}

/** The court and its hearings as a new case stores them, read only by the reminders and the person's calendar. */
function courtOf(c: Pick<StoredCase, "immigrationCourt" | "courtHearings">): Pick<StoredCase, "immigrationCourt" | "courtHearings"> {
  return {
    ...(c.immigrationCourt ? { immigrationCourt: c.immigrationCourt } : {}),
    ...(c.courtHearings && c.courtHearings.length > 0 ? { courtHearings: c.courtHearings } : {}),
  };
}

/**
 * The details of an import file's case that a switch, or a rule of their own, decides: what's kept, and a sentence for
 * each that can't be. `create` refuses the whole case for one of these; a file's case loses only the detail, named to
 * the person, since the rest of the file is theirs to keep.
 */
function switchedDetailsForImport(c: Infer<typeof importedCase>, today: string): { kept: Partial<StoredCase>; leftOut: { ruleId: string; message: string }[] } {
  const kept: Partial<StoredCase> = {};
  const leftOut: { ruleId: string; message: string }[] = [];
  const take = (ruleId: string, refusal: string | null | undefined, fields: Partial<StoredCase>) => {
    if (refusal) leftOut.push({ ruleId, message: `${refusal} It was left out.` });
    else Object.assign(kept, fields);
  };
  const court = courtDetailsRefused(c, HEARING_DATES_OPEN) ?? courtHearingsProblem(c);
  take("V-CT-01", court, courtOf(c));
  // A judge's decision is read against the hearings, so it's judged on the ones that stay.
  const heard = court ? { ...c, courtHearings: undefined } : c;
  take(
    "V-CT-02",
    asylumCourtRefused(heard, asylumCourtClockOpen(), c.caseBasis === "asylum", {}, caseOutcomesOpen()) ?? asylumCourtProblems(heard, today)[0]?.message,
    asylumCourtOf(c),
  );
  // Judged with the day of the judge's decision as this file leaves it.
  const outcomes = { ...c, asylumJudgeDecisionDate: kept.asylumJudgeDecisionDate };
  take("V-OUT-01", caseOutcomesRefused(outcomes, caseOutcomesOpen(), c.caseBasis === "asylum") ?? caseOutcomeProblems(outcomes, today)[0]?.message, caseOutcomesOf(c));
  take("V-VR-01", visaRefusalRefused(c, visaRefusalOpen(), !hasNoGreenCard(c)) ?? visaRefusalProblems(c, today)[0]?.message, visaRefusalOf(c));
  take("V-PK-01", petitionKindRefused(c, petitionKindOpen(), c), petitionKindKept(c));
  take("V-I730-01", asyleeRelativeRefused(c, asyleeRelativeOpen(), holdsAsyleeRelative(c)) ?? asyleeRelativeProblems(c, today)[0]?.message, asyleeRelativeOf(c));
  take("V-STD-01", stepDetailsRefused(c, stepDetailsOpen(), stepDetailFits(c)) ?? stepDetailsProblems(c)[0]?.message, stepDetailsOf(c));
  take("V-LDC-01", laterDecisionsRefused(c, LATER_DECISIONS_OPEN, c) ?? laterDecisionProblems(c, today)[0]?.message, laterDecisionsOf(c));
  take("V-DRS-01", dolReviewRefused(c, dolReviewStepsOpen(), hasPermRoad(c)) ?? dolReviewProblems(c, today)[0]?.message, dolReviewFieldsOf(c));
  take("V-DOC-01", personalDocDatesRefused(c, personalDocDatesOpen()), { ...personalDocDatesOf(c), earlyReminderFor: earlyReminderForAfter(c) });
  take("V-CIT-01", citizenshipRefused(c, citizenshipOpen()), citizenshipOf(c));
  take("V-PRM-01", premiumStartRefused(c, premiumFormsOpen(), hasOtherPremiumClock(c)), premiumStartOf(c));
  take("V-OFW-01", offeredWageRefused(c, offeredWageOpen()), offeredWageOf(c));
  take(
    "V-STEM-01",
    stemReportsRefused(c, stemReportsOpen(), c.caseBasis === "opt" && isStemOpt(c)) ?? validateStemReports(c, today).errors[0]?.message,
    stemReportsKept(c),
  );
  take("V-I539-01", i539Refused(c, i539Open(), holdsI539(c)) ?? validateI539(c, today).errors[0]?.message, i539Of(c));
  take("V-OTHER-02", otherProblems(c, today)[0]?.message, otherOf(c));
  return { kept, leftOut };
}

/**
 * The older I-140 category, kept in step with the preference category: what the caller sent when it sent one,
 * otherwise the one the subclass belongs to (none for EB-4 and EB-5). `keep` is what the case holds now.
 */
function i140CategoryFollowing(
  ebCategory: EbCategory | null | undefined,
  sent: I140Category | null | undefined,
  keep: I140Category | undefined,
): I140Category | undefined {
  if (sent !== undefined) return sent ?? undefined;
  if (ebCategory) return i140CategoryFor(ebCategory);
  return keep;
}

/** `create`'s arguments: a case's own fields, as a person enters them. */
export type CaseCreateArgs = ObjectType<typeof caseCreateArgs>;

/** The stage a case's own dates, numbers and requests put it at. */
function stageFromDates(args: Omit<CaseCreateArgs, "notes">) {
  return calculateAutoStatus({
    // A step's own number starts the step (statusCalculation.ts)
    caseNumber: args.caseNumber,
    eta9089CaseNumber: args.eta9089CaseNumber,
    pwdCaseNumber: args.pwdCaseNumber,
    i130ReceiptNumber: args.i130ReceiptNumber,
    i140ReceiptNumber: args.i140ReceiptNumber,
    i485ReceiptNumber: args.i485ReceiptNumber,
    i485jReceiptNumber: args.i485jReceiptNumber,
    eadReceiptNumber: args.eadReceiptNumber,
    apReceiptNumber: args.apReceiptNumber,
    // RFI/RFE entries
    rfiEntries: args.rfiEntries,
    rfeEntries: args.rfeEntries,
    ...auditFieldsOf(args),
    // I-140 dates
    i140ApprovalDate: args.i140ApprovalDate,
    i140DenialDate: args.i140DenialDate,
    i140FilingDate: args.i140FilingDate,
    i140ReceiptDate: args.i140ReceiptDate,
    // ETA 9089 dates
    eta9089CertificationDate: args.eta9089CertificationDate,
    eta9089FilingDate: args.eta9089FilingDate,
    eta9089DenialDate: args.eta9089DenialDate,
    eta9089ReconsiderationDate: args.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: args.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: args.eta9089BalcaRequestDate,
    // PWD dates
    pwdDeterminationDate: args.pwdDeterminationDate,
    pwdFilingDate: args.pwdFilingDate,
    // Recruitment dates
    jobOrderStartDate: args.jobOrderStartDate,
    jobOrderEndDate: args.jobOrderEndDate,
    sundayAdFirstDate: args.sundayAdFirstDate,
    sundayAdSecondDate: args.sundayAdSecondDate,
    noticeOfFilingStartDate: args.noticeOfFilingStartDate,
    noticeOfFilingEndDate: args.noticeOfFilingEndDate,
    // Professional occupation
    isProfessionalOccupation: args.isProfessionalOccupation ?? false,
    additionalRecruitmentMethods: args.additionalRecruitmentMethods,
    additionalRecruitmentEndDate: args.additionalRecruitmentEndDate,
    // Past the I-140
    ...pickGreenCardFields(args),
    ...laterDecisionsOf(args),
    // The person's own kind of case
    ...ownKindFieldsForCreate(args),
  });
}

/**
 * What `create` would store, worked out without writing: derived dates,
 * validation, and the stage the dates put the new case at. `create` writes from
 * it and `previewCreate` reports it, so they can't disagree.
 */
export function planCaseCreate(args: CaseCreateArgs) {
  // Calculate derived dates for queryability
  const isProfessionalOccupation = args.isProfessionalOccupation ?? false;
  const derivedDates = calculateDerivedDates({
    sundayAdFirstDate: args.sundayAdFirstDate,
    sundayAdSecondDate: args.sundayAdSecondDate,
    sundayAdSecondInJournal: args.sundayAdSecondInJournal,
    noSundayPaper: args.noSundayPaper,
    jobOrderStartDate: args.jobOrderStartDate,
    jobOrderEndDate: args.jobOrderEndDate,
    noticeOfFilingStartDate: args.noticeOfFilingStartDate,
    noticeOfFilingEndDate: args.noticeOfFilingEndDate,
    additionalRecruitmentEndDate: args.additionalRecruitmentEndDate,
    additionalRecruitmentMethods: args.additionalRecruitmentMethods,
    additionalRecruitmentStartDate: args.additionalRecruitmentStartDate,
    pwdExpirationDate: args.pwdExpirationDate,
    pwdDeterminationDate: args.pwdDeterminationDate,
    isProfessionalOccupation,
  });

  // Validate case data before inserting
  // A certified case always carries its expiration (see the helper).
  const eta9089ExpirationDate = resolveEta9089ExpirationDate(
    args.eta9089CertificationDate,
    args.eta9089ExpirationDate
  );
  const validationInput = mapToValidatorFormat({
    ...args,
    eta9089ExpirationDate,
    recruitmentStartDate: derivedDates.recruitmentStartDate,
    recruitmentEndDate: derivedDates.recruitmentEndDate,
  });
  const validationResult = validateCase(validationInput, { today: easternDay() });
  const validationErrors = validationResult.valid
    ? []
    : validationResult.errors.map((e) => `[${e.ruleId}] ${e.field}: ${e.message}`);
  // The consulate, the visa and the entry wait for the Privacy Policy (CONSULAR_DETAILS_OPEN).
  const consularRefusal = consularDetailsRefused(args, CONSULAR_DETAILS_OPEN);
  if (consularRefusal) validationErrors.push(`[V-GC-19] consular_details: ${consularRefusal}`);
  // The H-1B and H-2 kinds and fields wait for the Privacy Policy too (WORK_VISA_CASES_OPEN).
  const workVisaRefusal = workVisaRefused(args, WORK_VISA_CASES_OPEN);
  if (workVisaRefusal) validationErrors.push(`[V-WV-01] work_visa: ${workVisaRefusal}`);
  // A CW-1 case waits for its own switch (CW1_CASES_OPEN, lib/cw1Cases.ts).
  const cw1Refusal = cw1Refused(args, cw1CasesOpen());
  if (cw1Refusal) validationErrors.push(`[V-WV-01] work_visa: ${cw1Refusal}`);
  // And the facts of those cases the policy doesn't name yet (WORK_VISA_DETAILS_OPEN: lib/workVisaDetails.ts).
  const detailsRefusal = workVisaDetailsRefused(args, workVisaDetailsOpen());
  if (detailsRefusal) validationErrors.push(`[V-WV-05] work_visa: ${detailsRefusal}`);
  // So do an immigration court and its hearings (HEARING_DATES_OPEN), which keep only a listed court and real days.
  const courtRefusal = courtDetailsRefused(args, HEARING_DATES_OPEN) ?? courtHearingsProblem(args);
  if (courtRefusal) validationErrors.push(`[V-CT-01] court_hearings: ${courtRefusal}`);
  // A TPS or DACA case waits for its Privacy Policy line (TPS_ROAD, DACA_ROAD: lib/roadSwitches.ts).
  validationErrors.push(...switchedDetailsRefused(args, openRoads()));
  // So do the days a passport, an I-94 and a visa stamp end (PERSONAL_DOC_DATES_OPEN: lib/personalDocDates.ts).
  const docRefusal = personalDocDatesRefused(args, personalDocDatesOpen());
  if (docRefusal) validationErrors.push(`[V-DOC-01] personal_doc_dates: ${docRefusal}`);
  // And the country of citizenship (CITIZENSHIP_OPEN: lib/citizenship.ts).
  const citizenshipRefusal = citizenshipRefused(args, citizenshipOpen());
  if (citizenshipRefusal) validationErrors.push(`[V-CIT-01] citizenship_country: ${citizenshipRefusal}`);
  // And the day premium processing started on a form other than the I-140 (PREMIUM_FORMS_OPEN: lib/premiumForms.ts).
  const premiumRefusal = premiumStartRefused(args, premiumFormsOpen(), hasOtherPremiumClock(args));
  if (premiumRefusal) validationErrors.push(`[V-PRM-01] premium_start_date: ${premiumRefusal}`);
  // And the wage the employer offers (OFFERED_WAGE_OPEN: lib/offeredWage.ts).
  const wageRefusal = offeredWageRefused(args, offeredWageOpen());
  if (wageRefusal) validationErrors.push(`[V-OFW-01] offered_wage: ${wageRefusal}`);
  // And how each court hearing of an asylum case ended, the judge's decision and a remand (ASYLUM_COURT_CLOCK_OPEN:
  // lib/asylumCourt.ts).
  const asylumCourtRefusal = asylumCourtRefused(args, asylumCourtClockOpen(), args.caseBasis === "asylum", {}, caseOutcomesOpen());
  if (asylumCourtRefusal) validationErrors.push(`[V-CT-02] court_hearings: ${asylumCourtRefusal}`);
  else for (const e of asylumCourtProblems(args, easternDay())) validationErrors.push(`[V-CT-03] ${e.field}: ${e.message}`);
  // And how a case was decided, and the date on its Notice to Appear (CASE_OUTCOMES_OPEN: lib/caseOutcomes.ts).
  const outcomeRefusal = caseOutcomesRefused(args, caseOutcomesOpen(), args.caseBasis === "asylum");
  if (outcomeRefusal) validationErrors.push(`[V-OUT-01] case_outcome: ${outcomeRefusal}`);
  else for (const e of caseOutcomeProblems(args, easternDay())) validationErrors.push(`[V-OUT-02] ${e.field}: ${e.message}`);
  // And a visa refused at the consulate, with its ground (VISA_REFUSAL_OPEN: lib/visaRefusal.ts).
  const visaRefusal = visaRefusalRefused(args, visaRefusalOpen(), !hasNoGreenCard(args));
  if (visaRefusal) validationErrors.push(`[V-VR-01] visa_refusal: ${visaRefusal}`);
  else for (const e of visaRefusalProblems(args, easternDay())) validationErrors.push(`[V-VR-02] ${e.field}: ${e.message}`);
  // And which kind of petition an EB-4 or H-1B case is (PETITION_KIND_OPEN: lib/petitionKind.ts).
  const kindRefusal = petitionKindRefused(args, petitionKindOpen(), args);
  if (kindRefusal) validationErrors.push(`[V-PK-01] petition_kind: ${kindRefusal}`);
  // And an asylee's I-730 (ASYLEE_RELATIVE_OPEN: lib/asyleeRelative.ts).
  const relativeRefusal = asyleeRelativeRefused(args, asyleeRelativeOpen(), holdsAsyleeRelative(args));
  if (relativeRefusal) validationErrors.push(`[V-I730-01] i730: ${relativeRefusal}`);
  else for (const e of asyleeRelativeProblems(args, easternDay())) validationErrors.push(`[V-I730-02] ${e.field}: ${e.message}`);
  // And an asylum case's fingerprints, an I-130's interview and an I-907's receipt (STEP_DETAILS_OPEN: lib/stepDetails.ts).
  const detailRefusal = stepDetailsRefused(args, stepDetailsOpen(), stepDetailFits(args));
  if (detailRefusal) validationErrors.push(`[V-STD-01] step_details: ${detailRefusal}`);
  else for (const e of stepDetailsProblems(args)) validationErrors.push(`[V-STD-02] ${e.field}: ${e.message}`);
  // And a wage review and supervised recruitment (DOL_REVIEW_STEPS_OPEN: lib/dolReviewSteps.ts).
  const reviewRefusal = dolReviewRefused(args, dolReviewStepsOpen(), hasPermRoad(args));
  if (reviewRefusal) validationErrors.push(`[V-DRS-01] dol_review: ${reviewRefusal}`);
  else for (const e of dolReviewProblems(args, easternDay())) validationErrors.push(`[V-DRS-02] ${e.field}: ${e.message}`);
  // And a case on any other USCIS form: its form, its days and class (lib/otherForm.ts).
  for (const e of otherProblems(args, easternDay())) validationErrors.push(`[V-OTHER-02] ${e.field}: ${e.message}`);
  // And a revoked approval, a denied permit or H-2 petition and BALCA's decision (LATER_DECISIONS_OPEN: lib/laterDecisions.ts).
  const laterRefusal = laterDecisionsRefused(args, LATER_DECISIONS_OPEN, args);
  if (laterRefusal) validationErrors.push(`[V-LDC-01] later_decisions: ${laterRefusal}`);
  else for (const e of laterDecisionProblems(args, easternDay())) validationErrors.push(`[V-LDC-02] ${e.field}: ${e.message}`);
  // And the days a STEM OPT student's reports went to the school (STEM_REPORTS_OPEN: lib/stemReports.ts).
  const stemRefusal = stemReportsRefused(args, stemReportsOpen(), args.caseBasis === "opt" && isStemOpt(args));
  if (stemRefusal) validationErrors.push(`[V-STEM-01] stem_reports: ${stemRefusal}`);
  else for (const e of validateStemReports(args, easternDay()).errors) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  // A wage request's RFI days, in an order that can be (lib/perm/deadlines/pwdRfi.ts).
  for (const e of requestEntryProblems(args)) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  for (const e of pwdRfiProblems(args, easternDay())) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  // And the answer to an audit letter (lib/perm/deadlines/auditAnswer.ts).
  for (const e of auditAnswerProblems(args, easternDay())) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  // And the person's own I-539 (I539_OPEN: lib/i539.ts).
  const i539Refusal = i539Refused(args, i539Open(), holdsI539(args));
  if (i539Refusal) validationErrors.push(`[V-I539-01] i539: ${i539Refusal}`);
  else for (const e of validateI539(args, easternDay()).errors) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  // And an I-485J (Supplement J) receipt (I485J_RECEIPTS_OPEN: lib/i485jReceipts.ts).
  const i485jRefusal = i485jReceiptRefused(args, i485jReceiptsOpen());
  if (i485jRefusal) validationErrors.push(`[V-I485J-01] i485j_receipt_number: ${i485jRefusal}`);

  // Auto-calculate status from dates unless explicitly overridden
  // This ensures status is always consistent with the case data
  const autoStatus = stageFromDates(args);

  // Use auto-calculated status unless progressStatusOverride is explicitly true
  // When override is true, use the passed values (or defaults if not passed)
  const effectiveCaseStatus = args.progressStatusOverride
    ? (args.caseStatus ?? firstStageOf(args))
    : autoStatus.caseStatus;
  const effectiveProgressStatus = args.progressStatusOverride
    ? (args.progressStatus ?? "working")
    : autoStatus.progressStatus;

  return {
    isProfessionalOccupation,
    derivedDates,
    eta9089ExpirationDate,
    validationErrors,
    effectiveCaseStatus,
    effectiveProgressStatus,
    i140Category: i140CategoryFollowing(args.ebCategory, args.i140Category, undefined),
  };
}

/**
 * What `create` would do with these arguments, without writing: whether they
 * pass validation, and the stage the new case would start at.
 */
export const previewCreate = query({
  args: caseCreateArgs,
  returns: v.object({
    valid: v.boolean(),
    errors: v.array(v.string()),
    caseStatus: v.string(),
    progressStatus: v.string(),
  }),
  handler: async (ctx, args) => {
    await getCurrentUserId(ctx);
    const plan = planCaseCreate(withoutBlanks(args));
    return {
      valid: plan.validationErrors.length === 0,
      errors: plan.validationErrors,
      caseStatus: plan.effectiveCaseStatus,
      progressStatus: plan.effectiveProgressStatus,
    };
  },
});

/** What `create` works out for its arguments before writing (planCaseCreate). */
export type CaseCreatePlan = ReturnType<typeof planCaseCreate>;

/** The fields `create` takes, by name. */
export const CASE_CREATE_FIELDS: readonly string[] = Object.keys(caseCreateArgs);

/**
 * The wage determination's expiration a save stores: the day entered, or the one rule's day for a determination date
 * without one, but only where that day adds no refusal (lib/fillGuard.ts). A case whose older dates fall outside the
 * derived day keeps saving as before; the dashboard, cards, calendar and the filing window's cap read the field.
 */
function storedPwdExpiration(c: { pwdDeterminationDate?: string | null; pwdExpirationDate?: string | null }): string | undefined {
  if (c.pwdExpirationDate) return c.pwdExpirationDate;
  const derived = resolvePwdExpirationDate(c.pwdDeterminationDate, undefined);
  if (!derived) return undefined;
  return addsRefusals(c, { pwdExpirationDate: derived }, easternDay()) ? undefined : derived;
}

/**
 * Stores a new case by create's rules and returns its id: the derived recruitment dates and deadlines, the ETA 9089's
 * expiration and the stage from `plan`, the DOL case number a step's box carries, the timeline switch, the defaults,
 * the change log's creation row and the calendar sync. `create` writes through it, and so does a restored case
 * (caseRestore.restoreDeleted), with `keep` holding what the deleted case had that a new one can't be given. Errors
 * are recorded under `source`.
 */
export async function insertCaseByCreateRules(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: CaseCreateArgs,
  plan: CaseCreatePlan,
  source: string,
  keep: Partial<WithoutSystemFields<Doc<"cases">>> = {},
): Promise<Id<"cases">> {
  const now = Date.now();
  const {
    isProfessionalOccupation,
    derivedDates,
    eta9089ExpirationDate,
    effectiveCaseStatus,
    effectiveProgressStatus,
  } = plan;

  const caseId = await ctx.db.insert("cases", {
    userId: userId,
    employerName: args.employerName?.trim() ? args.employerName : "",
    beneficiaryIdentifier: args.beneficiaryIdentifier ?? "",
    positionTitle: args.positionTitle?.trim() ? args.positionTitle : "",

    // Apply auto-calculated or overridden status
    caseStatus: effectiveCaseStatus,
    progressStatus: effectiveProgressStatus,
    priorityLevel: args.priorityLevel ?? "normal",
    isFavorite: args.isFavorite ?? false,
    isPinned: args.isPinned ?? false,
    isProfessionalOccupation,
    recruitmentApplicantsCount: args.recruitmentApplicantsCount ?? 0,
    additionalRecruitmentMethods: args.additionalRecruitmentMethods ?? [],
    tags: args.tags ?? [],
    documents: args.documents ?? [],
    calendarSyncEnabled: args.calendarSyncEnabled ?? true,
    // Unset unless asked off: it then follows the case, on while open (convex/lib/timelineShow.ts)
    showOnTimeline: timelineSwitchForNewCase(args.showOnTimeline),

    // Optional dates
    pwdFilingDate: args.pwdFilingDate,
    pwdDeterminationDate: args.pwdDeterminationDate,
    pwdExpirationDate: storedPwdExpiration(args),
    pwdRfiReceivedDate: args.pwdRfiReceivedDate,
    pwdRfiDueDate: args.pwdRfiDueDate,
    pwdRfiSubmittedDate: args.pwdRfiSubmittedDate,
    pwdCaseNumber: args.pwdCaseNumber,
    pwdWageAmount: args.pwdWageAmount,
    pwdWageLevel: args.pwdWageLevel,
    jobOrderStartDate: args.jobOrderStartDate,
    jobOrderEndDate: args.jobOrderEndDate,
    sundayAdFirstDate: args.sundayAdFirstDate,
    sundayAdSecondDate: args.sundayAdSecondDate,
    sundayAdSecondInJournal: args.sundayAdSecondInJournal,
    noSundayPaper: args.noSundayPaper,
    sundayAdNewspaper: args.sundayAdNewspaper,
    sundayAdJournalName: args.sundayAdJournalName,
    additionalRecruitmentStartDate: args.additionalRecruitmentStartDate,
    additionalRecruitmentEndDate: args.additionalRecruitmentEndDate,
    recruitmentNotes: args.recruitmentNotes,
    recruitmentSummaryCustom: args.recruitmentSummaryCustom,
    noticeOfFilingStartDate: args.noticeOfFilingStartDate,
    noticeOfFilingEndDate: args.noticeOfFilingEndDate,
    // Derived dates (auto-calculated for queryability)
    recruitmentStartDate: derivedDates.recruitmentStartDate ?? undefined,
    recruitmentEndDate: derivedDates.recruitmentEndDate ?? undefined,
    filingWindowOpens: derivedDates.filingWindowOpens ?? undefined,
    filingWindowCloses: derivedDates.filingWindowCloses ?? undefined,
    recruitmentWindowCloses: derivedDates.recruitmentWindowCloses ?? undefined,
    eta9089FilingDate: args.eta9089FilingDate,
    eta9089AuditDate: args.eta9089AuditDate,
    eta9089AuditDueDate: args.eta9089AuditDueDate,
    eta9089AuditResponseDate: args.eta9089AuditResponseDate,
    eta9089CertificationDate: args.eta9089CertificationDate,
    eta9089ExpirationDate,
    eta9089DenialDate: args.eta9089DenialDate,
    eta9089ReconsiderationDate: args.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: args.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: args.eta9089BalcaRequestDate,
    eta9089CaseNumber: args.eta9089CaseNumber,
    // RFI/RFE entries arrays (default to empty)
    rfiEntries: args.rfiEntries ?? [],
    rfeEntries: args.rfeEntries ?? [],
    i140FilingDate: args.i140FilingDate,
    i140ReceiptDate: args.i140ReceiptDate,
    i140ReceiptNumber: args.i140ReceiptNumber,
    i140ApprovalDate: args.i140ApprovalDate,
    i140DenialDate: args.i140DenialDate,
    i140Category: plan.i140Category,
    i140PremiumProcessing: args.i140PremiumProcessing,
    i140I907ReceivedDate: args.i140I907ReceivedDate,
    retainedPriorityDate: args.retainedPriorityDate,
    i140ServiceCenter: args.i140ServiceCenter,
    // Past the I-140: the path, the category, the countries, the I-485 or consular processing, the card
    ...pickGreenCardFields(args),
    ...ownKindFieldsForCreate(args),
    ...pickWorkVisaFields(args),
    // The days the person's passport, I-94 and visa stamp end (planCaseCreate refused them while their switch is off).
    ...personalDocDatesOf(args),
    earlyReminderFor: earlyReminderForAfter(args),
    // The country of citizenship (planCaseCreate refused it while its switch is off).
    ...citizenshipOf(args),
    // The day premium processing started on an H-1B or H-2B petition (planCaseCreate refused it while its switch is off).
    ...premiumStartOf(args),
    ...offeredWageOf(args),
    // An asylum case's judge's decision and remand (planCaseCreate refused them while their switch is off).
    ...asylumCourtOf(args),
    // How the case was decided and its Notice to Appear (planCaseCreate refused them while their switch is off).
    ...caseOutcomesOf(args),
    // A visa refused at the consulate (planCaseCreate refused it while its switch is off).
    ...visaRefusalOf(args),
    // Which kind of petition it is (planCaseCreate refused it while its switch is off).
    ...petitionKindKept(args),
    // And an asylee's I-730, the same.
    ...asyleeRelativeOf(args),
    // An asylum case's fingerprints, an I-130's interview and an I-907's receipt, the same.
    ...stepDetailsOf(args),
    // A wage review and supervised recruitment, the same.
    ...dolReviewFieldsOf(args),
    // A revoked approval and the other later decisions, the same.
    ...laterDecisionsOf(args),
    // The days a STEM OPT student's reports went to the school (planCaseCreate refused them while their switch is off).
    ...stemReportsKept(args),
    // The person's own I-539 (planCaseCreate refused it while its switch is off).
    ...i539Of(args),
    // An immigration court case (lib/courtHearings.ts): the court and its hearings, read only by the reminders and
    // the person's calendar.
    ...courtOf(args),

    // Optional text fields. A DOL number typed only in a step's box becomes the case's DOL number, so it's
    // watched wherever it was entered (convex/lib/dolCaseNumber.ts).
    caseNumber: dolCaseNumberOnCreate(args),
    internalCaseNumber: args.internalCaseNumber,
    employerFein: await encryptFein(args.employerFein),
    socCode: args.socCode,
    socTitle: args.socTitle,
    jobOrderState: args.jobOrderState,
    jobDescriptionPositionTitle: args.jobDescriptionPositionTitle,
    jobDescription: args.jobDescription,
    jobDescriptionTemplateId: args.jobDescriptionTemplateId,
    progressStatusOverride: args.progressStatusOverride,
    notes: args.notes,
    calendarEventIds: args.calendarEventIds,

    // Duplicate tracking
    duplicateOf: args.duplicateOf,
    markedAsDuplicateAt: args.duplicateOf ? now : undefined,

    // Sample case flag
    isSample: args.isSample,

    // Timestamps
    createdAt: now,
    updatedAt: now,

    // What a restored case had that a new one can't be given (convex/caseRestore.ts).
    ...keep,
  });

  // Audit log: record the case creation
  const newCase = await ctx.db.get(caseId);
  try {
    await logCreate(ctx, "cases", caseId, newCase as Record<string, unknown>);
  } catch (auditError) {
    // Log audit failure but don't fail the operation - case was created successfully
    log.error('Failed to log case creation', { resourceId: caseId, error: auditError instanceof Error ? auditError.message : String(auditError) });
    await recordError(ctx, "mutation", `${source}.audit`, auditError, { userId, resourceId: caseId.toString() });
  }

  if (args.isSample !== true) await lookAfterCase(ctx, userId);

  // Schedule Google Calendar sync for the new case (best-effort, non-blocking)
  // Only sync if case-level calendarSyncEnabled is not explicitly false
  if (newCase?.calendarSyncEnabled !== false) {
    try {
      const syncResult = await scheduleCalendarSync(ctx, userId, caseId);
      if (syncResult.scheduled) {
        log.info('Scheduled sync for new case', { resourceId: caseId });
      }
    } catch (calendarError) {
      // Log calendar sync failure but don't fail the operation - case was created successfully
      log.error('Failed to schedule sync for new case', { resourceId: caseId, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
      await recordError(ctx, "mutation", `${source}.calendar`, calendarError, { userId, resourceId: caseId.toString() });
    }
  }

  await scheduleRecordFill(ctx, [caseId]);
  return caseId;
}

/**
 * Create a new case
 * Sets defaults for all optional fields
 */
/** Why an account on the managing side can't make one of these cases yet (lib/firmRoads.ts), or null. */
async function firmRoadRefusal(ctx: MutationCtx, userId: Id<"users">, made: readonly { caseBasis?: unknown }[]): Promise<string | null> {
  const open = firmRoadsOpen();
  if (open || !made.some((c) => firmRoadRefused(c.caseBasis, false, open))) return null;
  const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).first();
  return sideOf(profile) === "waiting" ? null : FIRM_ROADS_CLOSED;
}

export const create = mutation({
  args: caseCreateArgs,
  handler: async (ctx, sent) => {
    const args = withoutBlanks(sent);
    // Whose cases it joins; a colleague's joins the firm's (convex/lib/caseAccount.ts).
    const account = await casesAccount(ctx);
    const { accountId: userId, actorId, colleague } = account;
    refuseHolderFields(account, args);

    // Per-user rate limit (caps compromised-JWT abuse)
    await rateLimiter.limit(ctx, "caseCreate", { key: actorId, throws: true });

    // Input length validation (PI1 — Processing Integrity)
    validateCaseText(args);

    // A new case holds no files yet: documents come in through documents.saveDocument (filesNotHeld).
    if (args.documents && filesNotHeld([], args.documents).length > 0) {
      throw new ConvexError(DOCUMENTS_THROUGH_UPLOAD_MESSAGE);
    }

    // An asylum, TPS, DACA or other personal kind of case is the person's own until a firm may keep a client's.
    const firmRefusal = await firmRoadRefusal(ctx, userId, [args]);
    if (firmRefusal) throw new ConvexError(firmRefusal);

    const plan = planCaseCreate(args);
    const { validationErrors, effectiveCaseStatus } = plan;
    if (validationErrors.length > 0) {
      throw new ConvexError(`Validation failed: ${validationErrors.join("; ")}`);
    }

    if (args.tags?.length) args.tags = await savedGroups(ctx, account, args.tags, []);
    if (args.notes) args.notes = keepTodoPeople(args.notes, []);

    const caseId = await insertCaseByCreateRules(ctx, userId, args, plan, "cases.createCase", await givenToWhoeverAdds(ctx, account));

    // A USCIS approval typed in beside its receipt earns the founder's congratulations note (queueRecordedApprovals).
    try {
      const created = await ctx.db.get(caseId);
      if (created) await queueRecordedApprovals(ctx, null, created, Date.now());
    } catch (noteError) {
      log.error('Failed to queue a congratulations note', { resourceId: caseId, error: noteError instanceof Error ? noteError.message : String(noteError) });
      await recordError(ctx, "mutation", "cases.createCase.congratsNote", noteError, { userId, resourceId: caseId.toString() });
    }

    // A new case is told in the app, never by email (convex/lib/caseActivityNotice.ts). The sample case is demo data
    // and never notifies.
    try {
      if (!args.isSample) {
        await noticeOwnChange(ctx, {
          userId,
          caseId,
          by: colleague,
          self: !colleague,
          type: "status_change",
          title: "New case created",
          message: `A case for ${caseInSentence(args, "you")} was added at ${formatCaseStatus(effectiveCaseStatus, petitionFormOf(args))}.`,
          priority: "normal",
        });
      }
    } catch (notificationError) {
      // Log notification failure but don't fail the operation - case was created successfully
      log.error('Failed to create case creation notification', { resourceId: caseId, error: notificationError instanceof Error ? notificationError.message : String(notificationError) });
      await recordError(ctx, "mutation", "cases.createCase.notification", notificationError, { userId, resourceId: caseId.toString() });
    }

    return caseId;
  },
});

/** The groups a save stores (lib/groups.ts). The account's cases are read only when it names one the case doesn't hold. */
async function savedGroups(ctx: MutationCtx, account: CaseAccount, wanted: readonly string[], held: readonly string[]): Promise<string[]> {
  const fresh = wanted.some((w) => !held.includes(w));
  const cases = fresh ? (await readUserCases(ctx, account.accountId)).cases : [];
  const checked = groupsToStore(wanted, held, accountGroups(cases, (c) => shows(account, c)));
  if (!checked.ok) throw new ConvexError(checked.message);
  return checked.groups;
}

/** Fields that represent status-only changes (skip full validation). */
const STATUS_ONLY_FIELDS = new Set([
  "caseStatus",
  "progressStatus",
  "progressStatusOverride",
]);

/** Metadata fields that don't affect PERM date/deadline validation. */
const METADATA_FIELDS = new Set([
  "notes",
  "documents",
  "isFavorite",
  "isPinned",
  "tags",
  "calendarSyncEnabled",
  "showOnTimeline",
]);

/**
 * Update an existing case
 * Verifies ownership before allowing updates
 */
type CaseUpdateArgs = ObjectType<typeof caseUpdateArgs>;

/**
 * What an update would do to a case, worked out without writing anything: the
 * merged dates, the derived recruitment dates, the validation result and the
 * stage the dates put the case at. `update` writes from it and `previewUpdate`
 * reports it, so the chat can say what a change will do before anyone approves
 * it, and the two can't disagree. A day filled from DOL's record goes through it
 * too (convex/certificationFromDol.ts), so a fill keeps every rule a save keeps.
 */
export function planCaseUpdate(caseDoc: Doc<"cases">, args: CaseUpdateArgs) {
  const { id: _id, ...rawUpdates } = args;

  // Resolve a field value for update merge:
  // - string value → use the new value
  // - null → clear the field (returns undefined)
  // - undefined (absent from args) → keep existing DB value
  const resolve = (
    argVal: string | null | undefined,
    dbVal: string | undefined,
  ): string | undefined => {
    if (argVal !== undefined) return argVal === null ? undefined : argVal;
    return dbVal;
  };

  const pwdDeterminationDate = resolve(args.pwdDeterminationDate, caseDoc.pwdDeterminationDate);
  const pwdExpirationDate = expirationAfterDayChange(
    { day: caseDoc.pwdDeterminationDate, expires: caseDoc.pwdExpirationDate },
    { day: pwdDeterminationDate, expires: resolve(args.pwdExpirationDate, caseDoc.pwdExpirationDate) },
    calculatePWDExpiration,
  );
  const eta9089CertificationDate = resolve(args.eta9089CertificationDate, caseDoc.eta9089CertificationDate);

  // Merge existing case data with updates to calculate derived dates
  // Uses resolve() so null signals "clear this field" instead of falling back to old value
  const mergedData = {
    sundayAdFirstDate: resolve(args.sundayAdFirstDate, caseDoc.sundayAdFirstDate),
    sundayAdSecondDate: resolve(args.sundayAdSecondDate, caseDoc.sundayAdSecondDate),
    sundayAdSecondInJournal: args.sundayAdSecondInJournal ?? caseDoc.sundayAdSecondInJournal,
    noSundayPaper: args.noSundayPaper ?? caseDoc.noSundayPaper,
    jobOrderStartDate: resolve(args.jobOrderStartDate, caseDoc.jobOrderStartDate),
    jobOrderEndDate: resolve(args.jobOrderEndDate, caseDoc.jobOrderEndDate),
    noticeOfFilingStartDate: resolve(args.noticeOfFilingStartDate, caseDoc.noticeOfFilingStartDate),
    noticeOfFilingEndDate: resolve(args.noticeOfFilingEndDate, caseDoc.noticeOfFilingEndDate),
    additionalRecruitmentEndDate: resolve(args.additionalRecruitmentEndDate, caseDoc.additionalRecruitmentEndDate),
    additionalRecruitmentMethods: args.additionalRecruitmentMethods ?? caseDoc.additionalRecruitmentMethods,
    pwdExpirationDate,
    pwdDeterminationDate,
    additionalRecruitmentStartDate: resolve(args.additionalRecruitmentStartDate, caseDoc.additionalRecruitmentStartDate),
    isProfessionalOccupation: args.isProfessionalOccupation ?? caseDoc.isProfessionalOccupation,
  };

  // Recalculate derived dates based on merged data
  const derivedDates = calculateDerivedDates(mergedData);

  // Skip full validation for status-only updates (archive/close/reopen).
  // Every other status-change path (bulkUpdateStatus, reopenCase, deadlineEnforcement)
  // already skips validation — this brings cases:update in line.
  const updateKeys = Object.keys(rawUpdates);
  const isMetadataOnlyUpdate = updateKeys.length > 0 &&
    updateKeys.every((k) => STATUS_ONLY_FIELDS.has(k) || METADATA_FIELDS.has(k));

  // The fields past the I-140, merged the same way: null clears, absent keeps.
  const greenCardText: Partial<Record<GreenCardTextField, string>> = {};
  for (const f of GREEN_CARD_TEXT_FIELDS) {
    const value = resolve(args[f], caseDoc[f]);
    if (value) greenCardText[f] = value;
  }
  // A TPS or DACA case's own fields, merged the same way, so its days are checked in order on every save (V-TPS, V-DACA).
  for (const f of SWITCHED.flatMap((road) => SWITCHED_ROADS[road].fields)) {
    const value = resolve(args[f], caseDoc[f]);
    if (value) (greenCardText as Record<string, string>)[f] = value;
  }
  // The days a passport, an I-94 and a visa stamp end, so each is checked as a real day on every save (V-DT-01).
  for (const f of PERSONAL_DOC_DATE_FIELDS) {
    const value = resolve(args[f], caseDoc[f]);
    if (value) (greenCardText as Record<string, string>)[f] = value;
  }
  // An H-1B or H-2 case's dates, so each is a real day and in order on every save (V-WV-02 to V-WV-04).
  for (const f of WORK_VISA_DATE_FIELDS) {
    const value = resolve(args[f], caseDoc[f]);
    if (value) (greenCardText as Record<string, string>)[f] = value;
  }
  // The country of citizenship, so it's checked as a country code on every save (V-GC-07).
  for (const f of CITIZENSHIP_FIELDS) {
    const value = resolve(args[f], caseDoc[f]);
    if (value) (greenCardText as Record<string, string>)[f] = value;
  }
  const greenCard = {
    ...greenCardText,
    // Chosen once: the stored basis stands (an update that tries to change it is refused before this).
    caseBasis: caseDoc.caseBasis,
    familyCategory: args.familyCategory === undefined ? caseDoc.familyCategory : (args.familyCategory ?? undefined),
    greenCardPath: args.greenCardPath === undefined ? caseDoc.greenCardPath : (args.greenCardPath ?? undefined),
    ebCategory: args.ebCategory === undefined ? caseDoc.ebCategory : (args.ebCategory ?? undefined),
  };

  // Merge case data (always needed for auto-status calculation)
  const fullCaseData = {
    // PWD dates
    pwdFilingDate: resolve(args.pwdFilingDate, caseDoc.pwdFilingDate),
    pwdDeterminationDate,
    pwdExpirationDate,
    // Recruitment dates
    sundayAdFirstDate: mergedData.sundayAdFirstDate,
    sundayAdSecondDate: mergedData.sundayAdSecondDate,
    sundayAdSecondInJournal: mergedData.sundayAdSecondInJournal,
    noSundayPaper: mergedData.noSundayPaper,
    jobOrderStartDate: mergedData.jobOrderStartDate,
    jobOrderEndDate: mergedData.jobOrderEndDate,
    noticeOfFilingStartDate: mergedData.noticeOfFilingStartDate,
    noticeOfFilingEndDate: mergedData.noticeOfFilingEndDate,
    additionalRecruitmentMethods: mergedData.additionalRecruitmentMethods,
    additionalRecruitmentEndDate: mergedData.additionalRecruitmentEndDate,
    isProfessionalOccupation: mergedData.isProfessionalOccupation,
    recruitmentStartDate: derivedDates.recruitmentStartDate,
    recruitmentEndDate: derivedDates.recruitmentEndDate,
    // ETA 9089 dates
    eta9089FilingDate: resolve(args.eta9089FilingDate, caseDoc.eta9089FilingDate),
    eta9089CertificationDate,
    eta9089ExpirationDate: resolveEta9089ExpirationDate(
      eta9089CertificationDate,
      expirationAfterDayChange(
        { day: caseDoc.eta9089CertificationDate, expires: caseDoc.eta9089ExpirationDate },
        { day: eta9089CertificationDate, expires: resolve(args.eta9089ExpirationDate, caseDoc.eta9089ExpirationDate) },
        calculateI140FilingDeadline,
      ),
    ),
    eta9089DenialDate: resolve(args.eta9089DenialDate, caseDoc.eta9089DenialDate),
    eta9089ReconsiderationDate: resolve(args.eta9089ReconsiderationDate, caseDoc.eta9089ReconsiderationDate),
    eta9089ReconsiderationDeniedDate: resolve(args.eta9089ReconsiderationDeniedDate, caseDoc.eta9089ReconsiderationDeniedDate),
    eta9089BalcaRequestDate: resolve(args.eta9089BalcaRequestDate, caseDoc.eta9089BalcaRequestDate),
    // I-140 dates
    i140FilingDate: resolve(args.i140FilingDate, caseDoc.i140FilingDate),
    i140ApprovalDate: resolve(args.i140ApprovalDate, caseDoc.i140ApprovalDate),
    retainedPriorityDate: resolve(args.retainedPriorityDate, caseDoc.retainedPriorityDate),
    i140DenialDate: resolve(args.i140DenialDate, caseDoc.i140DenialDate),
    // RFI/RFE entries
    rfiEntries: args.rfiEntries ?? caseDoc.rfiEntries,
    rfeEntries: args.rfeEntries ?? caseDoc.rfeEntries,
    // Past the I-140
    ...greenCard,
    // Status
    caseStatus: args.caseStatus ?? caseDoc.caseStatus,
    progressStatus: args.progressStatus ?? caseDoc.progressStatus,
  };
  const validationErrors: string[] = [];
  const basisRefusal = basisChangeRefused(caseDoc, args.caseBasis);
  if (basisRefusal) validationErrors.push(`[V-FAM-06] case_basis: ${basisRefusal}`);
  // The consulate, the visa and the entry wait for the Privacy Policy (CONSULAR_DETAILS_OPEN); a clear is taken.
  const consularRefusal = consularDetailsRefused(args, CONSULAR_DETAILS_OPEN);
  if (consularRefusal) validationErrors.push(`[V-GC-19] consular_details: ${consularRefusal}`);
  // The H-1B and H-2 kinds and fields wait for the Privacy Policy too (WORK_VISA_CASES_OPEN); a clear is taken.
  const workVisaRefusal = workVisaRefused(args, WORK_VISA_CASES_OPEN);
  if (workVisaRefusal) validationErrors.push(`[V-WV-01] work_visa: ${workVisaRefusal}`);
  // A CW-1 case waits for its own switch (CW1_CASES_OPEN, lib/cw1Cases.ts).
  const cw1Refusal = cw1Refused(args, cw1CasesOpen(), caseDoc);
  if (cw1Refusal) validationErrors.push(`[V-WV-01] work_visa: ${cw1Refusal}`);
  // And the facts of those cases the policy doesn't name yet (WORK_VISA_DETAILS_OPEN: lib/workVisaDetails.ts).
  const detailsRefusal = workVisaDetailsRefused(args, workVisaDetailsOpen(), caseDoc);
  if (detailsRefusal) validationErrors.push(`[V-WV-05] work_visa: ${detailsRefusal}`);
  // So do an immigration court and its hearings (HEARING_DATES_OPEN); a clear is taken.
  const courtRefusal = courtDetailsRefused(args, HEARING_DATES_OPEN) ?? courtHearingsProblem(args);
  if (courtRefusal) validationErrors.push(`[V-CT-01] court_hearings: ${courtRefusal}`);
  // A TPS or DACA case waits for its Privacy Policy line (lib/roadSwitches.ts); a clear is taken.
  validationErrors.push(...switchedDetailsRefused(args, openRoads()));
  // So do the days a passport, an I-94 and a visa stamp end (lib/personalDocDates.ts); a clear is taken.
  const docRefusal = personalDocDatesRefused(args, personalDocDatesOpen());
  if (docRefusal) validationErrors.push(`[V-DOC-01] personal_doc_dates: ${docRefusal}`);
  // And the country of citizenship (lib/citizenship.ts); a clear, or the value the case already holds, is taken.
  const citizenshipRefusal = citizenshipRefused(args, citizenshipOpen(), caseDoc);
  if (citizenshipRefusal) validationErrors.push(`[V-CIT-01] citizenship_country: ${citizenshipRefusal}`);
  // And the day premium processing started (lib/premiumForms.ts), judged with the case's own days as this save leaves them.
  const premiumFacts = Object.fromEntries(
    PREMIUM_CHECK_FIELDS.map((f) => [f, f === "caseBasis" ? caseDoc.caseBasis : resolve(args[f], caseDoc[f])]),
  ) as CasePremiumFacts;
  const premiumRefusal = premiumStartRefused(args, premiumFormsOpen(), hasOtherPremiumClock(premiumFacts), caseDoc);
  if (premiumRefusal) validationErrors.push(`[V-PRM-01] premium_start_date: ${premiumRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    for (const e of validatePremiumStart(premiumFacts, easternDay()).errors) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  }
  // And the wage the employer offers (lib/offeredWage.ts); a clear, or the wage the case already holds, is taken.
  const wageRefusal = offeredWageRefused(args, offeredWageOpen(), caseDoc);
  if (wageRefusal) validationErrors.push(`[V-OFW-01] offered_wage: ${wageRefusal}`);
  // And how each court hearing of an asylum case ended, the judge's decision and a remand (ASYLUM_COURT_CLOCK_OPEN:
  // lib/asylumCourt.ts); a clear, or what the case already holds, is taken.
  const asylumCourtRefusal = asylumCourtRefused(args, asylumCourtClockOpen(), caseDoc.caseBasis === "asylum", caseDoc, caseOutcomesOpen());
  if (asylumCourtRefusal) validationErrors.push(`[V-CT-02] court_hearings: ${asylumCourtRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = {
      ...Object.fromEntries([...ASYLUM_COURT_FIELDS, "i589FilingDate" as const].map((f) => [f, resolve(args[f], caseDoc[f])])),
      courtHearings: args.courtHearings ?? caseDoc.courtHearings,
    };
    for (const e of asylumCourtProblems(facts, easternDay())) validationErrors.push(`[V-CT-03] ${e.field}: ${e.message}`);
  }
  // And how a case was decided, and the date on its Notice to Appear (lib/caseOutcomes.ts), the same way.
  const outcomeRefusal = caseOutcomesRefused(args, caseOutcomesOpen(), caseDoc.caseBasis === "asylum", caseDoc);
  if (outcomeRefusal) validationErrors.push(`[V-OUT-01] case_outcome: ${outcomeRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries([...CASE_OUTCOME_FIELDS, "asylumJudgeDecisionDate" as const].map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of caseOutcomeProblems(facts, easternDay())) validationErrors.push(`[V-OUT-02] ${e.field}: ${e.message}`);
  }
  // And a visa refused at the consulate, with its ground (lib/visaRefusal.ts), the same way.
  const visaRefusal = visaRefusalRefused(args, visaRefusalOpen(), !hasNoGreenCard(caseDoc), caseDoc);
  if (visaRefusal) validationErrors.push(`[V-VR-01] visa_refusal: ${visaRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries(VISA_REFUSAL_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of visaRefusalProblems(facts, easternDay())) validationErrors.push(`[V-VR-02] ${e.field}: ${e.message}`);
  }
  // And which kind of petition it is (lib/petitionKind.ts), judged by the category and the kind of case this save leaves.
  const petitionCase = { caseBasis: caseDoc.caseBasis, caseType: resolve(args.caseType, caseDoc.caseType), ebCategory: resolve(args.ebCategory, caseDoc.ebCategory) };
  const kindRefusal = petitionKindRefused(args, petitionKindOpen(), petitionCase, caseDoc);
  if (kindRefusal) validationErrors.push(`[V-PK-01] petition_kind: ${kindRefusal}`);
  // And an asylee's I-730 (lib/asyleeRelative.ts), the same way.
  const relativeRefusal = asyleeRelativeRefused(args, asyleeRelativeOpen(), holdsAsyleeRelative(caseDoc), caseDoc);
  if (relativeRefusal) validationErrors.push(`[V-I730-01] i730: ${relativeRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries(ASYLEE_RELATIVE_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of asyleeRelativeProblems(facts, easternDay())) validationErrors.push(`[V-I730-02] ${e.field}: ${e.message}`);
  }
  // And an asylum case's fingerprints, an I-130's interview and an I-907's receipt (lib/stepDetails.ts), the same way.
  const detailRefusal = stepDetailsRefused(args, stepDetailsOpen(), stepDetailFits({ ...premiumFacts, ebCategory: resolve(args.ebCategory, caseDoc.ebCategory) }), caseDoc);
  if (detailRefusal) validationErrors.push(`[V-STD-01] step_details: ${detailRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries([...STEP_DETAIL_FIELDS, "i589FilingDate" as const, "i130FilingDate" as const].map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of stepDetailsProblems(facts)) validationErrors.push(`[V-STD-02] ${e.field}: ${e.message}`);
  }
  // And a wage review and supervised recruitment (lib/dolReviewSteps.ts), the same way.
  const reviewRefusal = dolReviewRefused(args, dolReviewStepsOpen(), hasPermRoad({ ...caseDoc, ebCategory: resolve(args.ebCategory, caseDoc.ebCategory) }), caseDoc);
  if (reviewRefusal) validationErrors.push(`[V-DRS-01] dol_review: ${reviewRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries(DOL_REVIEW_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of dolReviewProblems(facts, easternDay())) validationErrors.push(`[V-DRS-02] ${e.field}: ${e.message}`);
  }
  // And a case on any other USCIS form, judged with the form and days this save leaves (lib/otherForm.ts).
  if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries(OTHER_TEXT_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of otherProblems({ ...facts, caseBasis: caseDoc.caseBasis, rfeEntries: args.rfeEntries ?? caseDoc.rfeEntries }, easternDay())) validationErrors.push(`[V-OTHER-02] ${e.field}: ${e.message}`);
  }
  // And the days decided later (lib/laterDecisions.ts), each judged with the day it comes after as this save leaves it.
  const kindNow: LaterDecisionKind = { caseType: args.caseType === undefined ? caseDoc.caseType : args.caseType, caseBasis: caseDoc.caseBasis, ebCategory: args.ebCategory === undefined ? caseDoc.ebCategory : args.ebCategory };
  const laterRefusal = laterDecisionsRefused(args, LATER_DECISIONS_OPEN, kindNow, caseDoc);
  if (laterRefusal) validationErrors.push(`[V-LDC-01] later_decisions: ${laterRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    const facts = Object.fromEntries(([...LATER_DECISION_FIELDS, ...LATER_DECISION_CHECKED_WITH] as const).map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of laterDecisionProblems({ ...facts, ...kindNow }, easternDay())) validationErrors.push(`[V-LDC-02] ${e.field}: ${e.message}`);
  }
  // And the days a STEM OPT student's reports went to the school (lib/stemReports.ts), judged with the extension's first
  // day as this save leaves it.
  const stemFacts = Object.fromEntries([...STEM_REPORT_FIELDS, "optStartDate" as const, "optCategory" as const].map((f) => [f, resolve(args[f], caseDoc[f])]));
  const stemRefusal = stemReportsRefused(args, stemReportsOpen(), caseDoc.caseBasis === "opt" && isStemOpt(stemFacts), caseDoc);
  if (stemRefusal) validationErrors.push(`[V-STEM-01] stem_reports: ${stemRefusal}`);
  else if (!isMetadataOnlyUpdate) {
    for (const e of validateStemReports(stemFacts, easternDay()).errors) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  }
  // One open RFI, and one open RFE a form, only when this save sends the entries.
  for (const e of requestEntryProblems(args, caseDoc)) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  // The audit's days as this save leaves them (lib/perm/deadlines/auditAnswer.ts).
  const mergedAudit: AuditFacts = Object.fromEntries((["eta9089AuditDate", ...AUDIT_ANSWER_FIELDS] as const).map((f) => [f, resolve(args[f], caseDoc[f])]));
  // A wage request's RFI days (lib/perm/deadlines/pwdRfi.ts), judged together as this save leaves them.
  if (!isMetadataOnlyUpdate) {
    const pwdRfi: PwdRfiFacts = Object.fromEntries(PWD_RFI_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of pwdRfiProblems(pwdRfi, easternDay())) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
    // And the answer to an audit letter (lib/perm/deadlines/auditAnswer.ts).
    for (const e of auditAnswerProblems(mergedAudit, easternDay())) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  }
  // And the person's own I-539 (lib/i539.ts), its days judged together as this save leaves them.
  const i539Refusal = i539Refused(args, i539Open(), holdsI539(caseDoc), caseDoc);
  if (i539Refusal) validationErrors.push(`[V-I539-01] i539: ${i539Refusal}`);
  else if (!isMetadataOnlyUpdate) {
    const i539Facts: I539Facts = Object.fromEntries(I539_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])]));
    for (const e of validateI539(i539Facts, easternDay()).errors) validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
  }
  // And an I-485J (Supplement J) receipt (lib/i485jReceipts.ts); a clear, or the value the case already holds, is taken.
  const i485jRefusal = i485jReceiptRefused(args, i485jReceiptsOpen(), caseDoc);
  if (i485jRefusal) validationErrors.push(`[V-I485J-01] i485j_receipt_number: ${i485jRefusal}`);
  if (!isMetadataOnlyUpdate) {
    // Today, Eastern: a decision can't be dated after it (V-DT-02).
    const validationResult = validateCase(mapToValidatorFormat(fullCaseData), { today: easternDay() });
    if (!validationResult.valid) {
      for (const e of validationResult.errors) {
        validationErrors.push(`[${e.ruleId}] ${e.field}: ${e.message}`);
      }
    }
  }

  // Auto-calculate status from merged dates unless explicitly overridden
  // Check both passed override flag and existing override flag
  const isOverridden = args.progressStatusOverride ?? caseDoc.progressStatusOverride ?? false;
  const autoStatus = calculateAutoStatus({
    // The person's own road draws from the petition until something says PERM (caseRoadShown).
    ownRoad: caseDoc.ownRoad,
    ownCase: caseDoc.ownCase,
    householdRole: caseDoc.householdRole,
    // A derivative stays at its own green card step (convex/lib/derivative.ts).
    derivative: caseDoc.derivative,
    householdOf: caseDoc.householdOf,
    h4StatusOnly: caseDoc.h4StatusOnly,
    // DOL's live status stands for the number it was read for: a number this edit changes has none yet.
    liveStatus: dolNumberKey(resolve(args.caseNumber, caseDoc.caseNumber)) === dolNumberKey(caseDoc.caseNumber) ? caseDoc.liveStatus : undefined,
    i539ReceiptNumber: resolve(args.i539ReceiptNumber, caseDoc.i539ReceiptNumber),
    i539FilingDate: resolve(args.i539FilingDate, caseDoc.i539FilingDate),
    i539ApprovalDate: resolve(args.i539ApprovalDate, caseDoc.i539ApprovalDate),
    // A step's own number starts the step (statusCalculation.ts)
    caseNumber: resolve(args.caseNumber, caseDoc.caseNumber),
    eta9089CaseNumber: resolve(args.eta9089CaseNumber, caseDoc.eta9089CaseNumber),
    pwdCaseNumber: resolve(args.pwdCaseNumber, caseDoc.pwdCaseNumber),
    i130ReceiptNumber: resolve(args.i130ReceiptNumber, caseDoc.i130ReceiptNumber),
    i140ReceiptNumber: resolve(args.i140ReceiptNumber, caseDoc.i140ReceiptNumber),
    i485ReceiptNumber: resolve(args.i485ReceiptNumber, caseDoc.i485ReceiptNumber),
    i485jReceiptNumber: resolve(args.i485jReceiptNumber, caseDoc.i485jReceiptNumber),
    eadReceiptNumber: resolve(args.eadReceiptNumber, caseDoc.eadReceiptNumber),
    apReceiptNumber: resolve(args.apReceiptNumber, caseDoc.apReceiptNumber),
    // RFI/RFE entries (merged)
    rfiEntries: fullCaseData.rfiEntries,
    ...auditFieldsOf(mergedAudit),
    rfeEntries: fullCaseData.rfeEntries,
    // I-140 dates (merged)
    i140ApprovalDate: fullCaseData.i140ApprovalDate,
    i140DenialDate: fullCaseData.i140DenialDate,
    i140FilingDate: fullCaseData.i140FilingDate,
    i140ReceiptDate: resolve(args.i140ReceiptDate, caseDoc.i140ReceiptDate),
    // ETA 9089 dates (merged)
    eta9089CertificationDate: fullCaseData.eta9089CertificationDate,
    eta9089FilingDate: fullCaseData.eta9089FilingDate,
    eta9089DenialDate: fullCaseData.eta9089DenialDate,
    eta9089ReconsiderationDate: fullCaseData.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: fullCaseData.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: fullCaseData.eta9089BalcaRequestDate,
    // PWD dates (merged)
    pwdDeterminationDate: fullCaseData.pwdDeterminationDate,
    pwdFilingDate: fullCaseData.pwdFilingDate,
    // Recruitment dates (merged)
    jobOrderStartDate: fullCaseData.jobOrderStartDate,
    jobOrderEndDate: fullCaseData.jobOrderEndDate,
    sundayAdFirstDate: fullCaseData.sundayAdFirstDate,
    sundayAdSecondDate: fullCaseData.sundayAdSecondDate,
    noticeOfFilingStartDate: fullCaseData.noticeOfFilingStartDate,
    noticeOfFilingEndDate: fullCaseData.noticeOfFilingEndDate,
    // Professional occupation (merged)
    isProfessionalOccupation: fullCaseData.isProfessionalOccupation ?? false,
    additionalRecruitmentMethods: fullCaseData.additionalRecruitmentMethods,
    additionalRecruitmentEndDate: fullCaseData.additionalRecruitmentEndDate,
    // Past the I-140 (merged)
    ...greenCard,
    ...Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, resolve(args[f], caseDoc[f])])),
  });

  return {
    derivedDates,
    fullCaseData,
    validationErrors,
    isOverridden,
    autoStatus,
    resolvedCaseStatus: isOverridden ? (args.caseStatus ?? caseDoc.caseStatus) : autoStatus.caseStatus,
    resolvedProgressStatus: isOverridden
      ? (args.progressStatus ?? caseDoc.progressStatus)
      : autoStatus.progressStatus,
  };
}

/** The deadlines a save works out from the case's dates and writes with them. */
function workedOutDays({ derivedDates, fullCaseData }: Pick<ReturnType<typeof planCaseUpdate>, "derivedDates" | "fullCaseData">) {
  return {
    // A certified case always carries its expiration (see the helper).
    eta9089ExpirationDate: fullCaseData.eta9089ExpirationDate,
    // So does a determined wage request, where its day adds no refusal (storedPwdExpiration).
    pwdExpirationDate: storedPwdExpiration(fullCaseData),
    filingWindowOpens: derivedDates.filingWindowOpens ?? undefined,
    filingWindowCloses: derivedDates.filingWindowCloses ?? undefined,
    recruitmentWindowCloses: derivedDates.recruitmentWindowCloses ?? undefined,
  };
}

/**
 * What `update` would do with these arguments, without writing: whether the
 * change passes validation, the stage the case would be at afterwards and the
 * deadlines it would work out.
 * The chat calls it before it shows a confirmation card or makes a change, so
 * a request the dates don't support is answered with what's missing instead of
 * a card that saves something else.
 */
export const previewUpdate = query({
  args: caseUpdateArgs,
  returns: v.object({
    valid: v.boolean(),
    errors: v.array(v.string()),
    caseStatus: v.string(),
    progressStatus: v.string(),
    stageFollowsDates: v.boolean(),
    workedOut: v.object({
      eta9089ExpirationDate: v.optional(v.string()),
      pwdExpirationDate: v.optional(v.string()),
      filingWindowOpens: v.optional(v.string()),
      filingWindowCloses: v.optional(v.string()),
      recruitmentWindowCloses: v.optional(v.string()),
    }),
  }),
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.id);
    refuseHolderFields(await verifyCaseAccess(ctx, caseDoc), args);
    if (caseDoc!.deletedAt !== undefined) throw new ConvexError("Cannot update deleted case");
    const plan = planCaseUpdate(caseDoc!, blanksCleared(args, CLEARABLE_FIELDS));
    return {
      valid: plan.validationErrors.length === 0,
      errors: plan.validationErrors,
      caseStatus: plan.resolvedCaseStatus,
      progressStatus: plan.resolvedProgressStatus,
      stageFollowsDates: !plan.isOverridden,
      workedOut: workedOutDays(plan),
    };
  },
});

export const update = mutation({
  args: caseUpdateArgs,
  handler: async (ctx, sent) => {
    const args = blanksCleared(sent, CLEARABLE_FIELDS);
    // Input length validation (PI1 — Processing Integrity)
    validateCaseText(args);

    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership (throws if not found or not owned by user)
    const account = await verifyCaseAccess(ctx, caseDoc);
    refuseHolderFields(account, args);

    // Per-user rate limit (caps compromised-JWT abuse)
    await rateLimiter.limit(ctx, "caseUpdate", { key: account.actorId, throws: true });

    // Check not deleted
    if (caseDoc!.deletedAt !== undefined) {
      throw new ConvexError("Cannot update deleted case");
    }

    // A document list may keep, drop or rename the case's own files and never name another (filesNotHeld).
    if (args.documents !== undefined && filesNotHeld(caseDoc!.documents, args.documents).length > 0) {
      throw new ConvexError(DOCUMENTS_THROUGH_UPLOAD_MESSAGE);
    }

    // Capture old state for audit logging
    const oldDoc = caseDoc;

    // Extract ID field, then build the updates object
    const { id: _id, ...rawUpdates } = args;

    // The case's own name: spaces squeezed and capped (cleanRoadName); an empty one clears it.
    if (typeof rawUpdates.roadName === "string") rawUpdates.roadName = cleanRoadName(rawUpdates.roadName) ?? null;
    // Clean null values to undefined for db.patch (null = "clear this field")
    const updates: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(rawUpdates)) {
      updates[key] = val === null ? undefined : val;
    }
    // A certification day filled from DOL's record stops being DOL's once a save changes it; resent unchanged, it stays.
    if ("eta9089CertificationDate" in updates && updates.eta9089CertificationDate !== caseDoc!.eta9089CertificationDate) {
      updates.eta9089CertificationFrom = undefined;
      updates.dolCertificationDate = undefined;
    }

    // A new day for the passport or the I-94 has its early reminder, however near it is (earlyReminderDue).
    const early = earlyReminderForAfter(args, caseDoc!);
    if (early) updates.earlyReminderFor = early;

    // A DOL number typed only in a step's box (the ETA 9089's or the wage
    // request's) becomes the case's DOL number, which the watch follows.
    const carried = dolCaseNumberOnUpdate(caseDoc!, {
      caseNumber: "caseNumber" in updates ? (updates.caseNumber as string | undefined) : caseDoc!.caseNumber,
      eta9089CaseNumber:
        "eta9089CaseNumber" in updates ? (updates.eta9089CaseNumber as string | undefined) : caseDoc!.eta9089CaseNumber,
      pwdCaseNumber: "pwdCaseNumber" in updates ? (updates.pwdCaseNumber as string | undefined) : caseDoc!.pwdCaseNumber,
    });
    if (carried !== null) updates.caseNumber = carried;

    // The timeline switch the form sends back unchanged is no change: an unset one keeps following the case.
    if ("showOnTimeline" in updates) {
      const next = timelineSwitchForEdit(caseDoc!, updates.showOnTimeline as boolean | undefined);
      if (next === "keep") delete updates.showOnTimeline;
      else updates.showOnTimeline = next;
    }

    // A different DOL number is a different DOL case: its live status starts
    // over, so the next sweep seeds it silently and never reports the old
    // case's status as a change to this one.
    if (watchedNumberOf({ ...caseDoc!, ...updates }) !== watchedNumberOf(caseDoc!)) {
      updates.liveStatus = undefined;
      updates.liveStatusSeenAt = undefined;
      updates.liveStatusChangedAt = undefined;
      updates.liveStatusIsFinal = undefined;
      updates.dolFiledOn = undefined;
    }

    // The older I-140 category follows a new preference category, so what reads it still agrees. A cleared one (null,
    // which the form sends for every empty field) leaves the older category as it is.
    if (args.ebCategory && args.i140Category === undefined) {
      updates.i140Category = i140CategoryFollowing(args.ebCategory, undefined, undefined);
    }

    // A kind of petition the case can no longer be goes with the category or the kind of case it belonged to.
    const kindAfter = { ...caseDoc!, ...updates } as Partial<StoredCase>;
    if (kindAfter.petitionKind && !petitionKindOf(kindAfter)) updates.petitionKind = undefined;

    // The basis is chosen once (planCaseUpdate refuses a change): a resent one is no change, and a case saved before
    // the choice existed keeps reading as employment-based without it.
    delete updates.caseBasis;

    if (args.notes !== undefined) updates.notes = keepTodoPeople(args.notes, caseDoc!.notes ?? []);
    if (args.tags !== undefined) updates.tags = await savedGroups(ctx, account, args.tags, caseDoc!.tags);

    // Encrypt FEIN if being updated
    if (updates.employerFein !== undefined) {
      updates.employerFein = await encryptFein(updates.employerFein as string);
    }

    const plan = planCaseUpdate(caseDoc!, args);
    if (plan.validationErrors.length > 0) {
      throw new ConvexError(`Validation failed: ${plan.validationErrors.join("; ")}`);
    }
    const { derivedDates, fullCaseData, isOverridden, autoStatus } = plan;

    // Build updates with auto-calculated status if not overridden
    const statusUpdates = isOverridden
      ? {} // Don't override user's manual status selection
      : {
          caseStatus: autoStatus.caseStatus,
          progressStatus: autoStatus.progressStatus,
        };

    // If correcting dates takes the case out of "closed", clear the auto-closure
    // trail (reason/date + the dashboard alert) so it doesn't look still-closed.
    // A case entering "closed" gets the trail: when, and why if the denial date
    // closed it. A manual close set from the form reads "manual".
    const resolvedCaseStatus = plan.resolvedCaseStatus;
    const leavingClosed =
      caseDoc!.caseStatus === "closed" && resolvedCaseStatus !== "closed";
    const enteringClosed =
      caseDoc!.caseStatus !== "closed" && resolvedCaseStatus === "closed";

    await ctx.db.patch(args.id, {
      ...updates,
      ...statusUpdates,
      ...(leavingClosed ? { closureReason: undefined, closedAt: undefined } : {}),
      ...(enteringClosed
        ? {
            closedAt: Date.now(),
            closureReason:
              (fullCaseData.i140DenialDate || fullCaseData.i130DenialDate) && !isOverridden
                ? ("denied" as const)
                : ("manual" as const),
          }
        : {}),
      ...workedOutDays(plan),
      // Always recalculate derived dates on update
      recruitmentStartDate: derivedDates.recruitmentStartDate ?? undefined,
      recruitmentEndDate: derivedDates.recruitmentEndDate ?? undefined,
      updatedAt: Date.now(),
    });

    if (leavingClosed) {
      await dismissAutoClosureAlerts(ctx, args.id);
    }

    // A receipt or DOL number the edit took off the case (a typo fixed, a box cleared) stops the alert the case started.
    const saved = await ctx.db.get(args.id);
    await stopAlertsLeavingCase(ctx, caseDoc!.userId, caseDoc!, saved);
    if (saved) {
      // On a case of the person's own (their road, a case beside it, a family member's, or an older waiting account's case
      // saved before the road had its marker), a new receipt starts its alert as the road's number box does, so the
      // checker reads it; then it's held against what the checker already read (convex/lib/receiptReconcile.ts). A case
      // manager's client cases start one only on a click. Dec 13 2026: 13 of 69 saved receipts had no alert, all off the
      // road.
      const fresh = receiptsOfCase(saved).filter((r) => !receiptsOfCase(caseDoc!).some((b) => b.receipt === r.receipt));
      if (fresh.length > 0 && (await alertsOwnReceipts(ctx, saved))) {
        const email = await accountEmail(ctx, saved.userId);
        if (email) for (const r of fresh) await startReceiptAlert(ctx, saved.userId, email, r.receipt, "road");
      }
      await checkNewReceipts(ctx, caseDoc!, saved);
      // A USCIS approval typed in beside its receipt earns the founder's congratulations note: a receipt whose alert is
      // off is never checked, so this is how its approval is heard (queueRecordedApprovals).
      try {
        await queueRecordedApprovals(ctx, caseDoc!, saved, Date.now());
      } catch (noteError) {
        log.error('Failed to queue a congratulations note', { resourceId: args.id, error: noteError instanceof Error ? noteError.message : String(noteError) });
        await recordError(ctx, "mutation", "cases.updateCase.congratsNote", noteError, { userId: caseDoc!.userId, resourceId: args.id.toString() });
      }
    }

    // Audit log: record the case update
    try {
      const newCase = await ctx.db.get(args.id);
      await logUpdate(
        ctx,
        "cases",
        args.id,
        oldDoc as Record<string, unknown>,
        newCase as Record<string, unknown>
      );
    } catch (auditError) {
      // Log audit failure but don't fail the operation - case was updated successfully
      log.error('Failed to log case update', { resourceId: args.id, error: auditError instanceof Error ? auditError.message : String(auditError) });
      await recordError(ctx, "mutation", "cases.updateCase.audit", auditError, { userId: oldDoc!.userId, resourceId: args.id.toString() });
    }

    // =========================================================================
    // NOTIFICATIONS: Create notifications for actual changes
    // =========================================================================
    // Determine the ACTUAL applied status (auto-calculated vs explicit)
    const actualNewCaseStatus = isOverridden
      ? (args.caseStatus ?? caseDoc!.caseStatus)
      : autoStatus.caseStatus;
    const actualNewProgressStatus = isOverridden
      ? (args.progressStatus ?? caseDoc!.progressStatus)
      : autoStatus.progressStatus;

    // The case's label, "Position at Employer" (whichever half there is, or "your case"), as this save leaves it:
    // a notice names the case the way the person now sees it.
    const caseLabel = caseInSentence(
      {
        positionTitle: args.positionTitle ?? oldDoc!.positionTitle,
        employerName: args.employerName ?? oldDoc!.employerName,
        roadName: args.roadName === undefined ? oldDoc!.roadName : args.roadName,
      },
      "your case",
    );

    // Detect what actually changed
    const caseStatusChanged = actualNewCaseStatus !== oldDoc!.caseStatus;
    const progressStatusChanged = actualNewProgressStatus !== oldDoc!.progressStatus;
    // The edit form sends `null` for an empty job description (it's a field the form can clear). Empty before
    // and empty after isn't a change, so both sides are read with empty as "".
    const jobDescriptionChanged =
      args.jobDescription !== undefined &&
      (args.jobDescription ?? "") !== (oldDoc!.jobDescription ?? "");

    // One notice a save, in the app and never by email (convex/lib/caseActivityNotice.ts), naming the biggest change:
    // the stage, else the progress, else the job description, else that something changed. A save that changed
    // nothing leaves none. The sample case is demo data and never notifies.
    try {
      const newDoc = oldDoc!.isSample === true ? null : await ctx.db.get(args.id);
      const changed = newDoc ? changedCaseFields(oldDoc!, newDoc) : [];
      const notice = { userId: oldDoc!.userId, caseId: args.id, by: account.colleague, self: !account.colleague };
      if (changed.length === 0) {
        // Nothing to tell.
      } else if (caseStatusChanged) {
        await noticeOwnChange(ctx, {
          ...notice,
          type: "status_change",
          title: "Stage updated",
          message: `${sentenceStart(caseLabel)} moved from ${formatCaseStatus(oldDoc!.caseStatus, petitionFormOf(oldDoc!))} to ${formatCaseStatus(actualNewCaseStatus, petitionFormOf(newDoc!))}.`,
          priority: "normal",
        });
      } else if (progressStatusChanged) {
        await noticeOwnChange(ctx, {
          ...notice,
          type: "status_change",
          title: "Case progress updated",
          message: `${sentenceStart(caseLabel)}: progress moved from ${formatProgressStatus(oldDoc!.progressStatus)} to ${formatProgressStatus(actualNewProgressStatus)}.`,
          priority: "low",
        });
      } else if (jobDescriptionChanged) {
        await noticeOwnChange(ctx, {
          ...notice,
          type: "system",
          title: "Job description updated",
          message: `The job description for ${caseLabel} was updated.`,
          priority: "low",
        });
      } else {
        await noticeOwnChange(ctx, {
          ...notice,
          type: "system",
          title: "Case updated",
          message: account.colleague ? `${sentenceStart(caseLabel)} was changed.` : `Your changes to ${caseLabel} were saved.`,
          priority: "low",
        });
      }
    } catch (notificationError) {
      // Log notification failure but don't fail the operation - case was updated successfully
      log.error('Failed to create notification', { resourceId: args.id, error: notificationError instanceof Error ? notificationError.message : String(notificationError) });
      await recordError(ctx, "mutation", "cases.updateCase.notification", notificationError, { userId: oldDoc!.userId, resourceId: args.id.toString() });
    }

    // Google Calendar sync (best-effort, non-blocking), when the save changed what the calendar reads and the case's own
    // sync isn't off.
    const updatedCase = await ctx.db.get(args.id);
    if (updatedCase) await scheduleFillForNewNumbers(ctx, oldDoc!, updatedCase);
    if (updatedCase && updatedCase.calendarSyncEnabled !== false && calendarReads(oldDoc!) !== calendarReads(updatedCase)) {
      try {
        const syncResult = await scheduleCalendarSync(ctx, oldDoc!.userId, args.id);
        if (syncResult.scheduled) {
          log.info('Scheduled sync for updated case', { resourceId: args.id });
        }
      } catch (calendarError) {
        // Log calendar sync failure but don't fail the operation - case was updated successfully
        log.error('Failed to schedule sync for updated case', { resourceId: args.id, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
        await recordError(ctx, "mutation", "cases.updateCase.calendar", calendarError, { userId: oldDoc!.userId, resourceId: args.id.toString() });
      }
    }

    return args.id;
  },
});

/**
 * Clears what other records hold about deleted cases: the custom case order,
 * the timeline selection, dismissed deadlines, a conversation's related case,
 * chat citations and duplicate links. Each step is best-effort: a failure is
 * logged and recorded under `report.source`, and the remaining steps still run.
 */
async function clearCaseReferences(
  ctx: MutationCtx,
  userId: Id<"users">,
  caseIds: Id<"cases">[],
  report: { source: string; suffix: string; resourceId?: Id<"cases"> },
): Promise<void> {
  const ids = new Set(caseIds);
  const failed = async (what: string, step: string, err: unknown) => {
    log.error(`Failed to cleanup ${what}${report.suffix}`, {
      ...(report.resourceId ? { resourceId: report.resourceId } : {}),
      error: err instanceof Error ? err.message : String(err),
    });
    await recordError(
      ctx,
      "mutation",
      `${report.source}.${step}`,
      err,
      report.resourceId ? { userId, resourceId: report.resourceId.toString() } : { userId },
    );
  };

  // Remove the cases from userCaseOrder.caseIds
  try {
    const userCaseOrder = await ctx.db
      .query("userCaseOrder")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();

    if (userCaseOrder) {
      const kept = userCaseOrder.caseIds.filter((id) => !ids.has(id));
      if (kept.length !== userCaseOrder.caseIds.length) {
        await ctx.db.patch(userCaseOrder._id, { caseIds: kept, updatedAt: Date.now() });
      }
    }
  } catch (err) {
    await failed("userCaseOrder", "cleanupCaseOrder", err);
  }

  // Remove their entries from userProfiles.dismissedDeadlines
  try {
    const userProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();

    if (userProfile) {
      const kept = userProfile.dismissedDeadlines.filter((d) => !ids.has(d.caseId));
      if (kept.length !== userProfile.dismissedDeadlines.length) {
        await ctx.db.patch(userProfile._id, { dismissedDeadlines: kept, updatedAt: Date.now() });
      }
    }
  } catch (err) {
    await failed("userProfiles.dismissedDeadlines", "cleanupDismissedDeadlines", err);
  }

  // Clear conversations.metadata.relatedCaseId where it names one of them
  try {
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    for (const conv of conversations) {
      if (conv.metadata?.relatedCaseId && ids.has(conv.metadata.relatedCaseId)) {
        await ctx.db.patch(conv._id, {
          metadata: {
            ...conv.metadata,
            relatedCaseId: undefined,
          },
          updatedAt: Date.now(),
        });
      }
    }
  } catch (err) {
    await failed("conversations.relatedCaseId", "cleanupConversations", err);
  }

  // Drop citations of them from conversationMessages
  try {
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    for (const conv of conversations) {
      const messages = await ctx.db
        .query("conversationMessages")
        .withIndex("by_conversation_id", (q) => q.eq("conversationId", conv._id))
        .collect();

      for (const msg of messages) {
        if (msg.metadata?.citations?.some((c) => c.caseId && ids.has(c.caseId))) {
          await ctx.db.patch(msg._id, {
            metadata: {
              ...msg.metadata,
              citations: msg.metadata.citations.filter((c) => !c.caseId || !ids.has(c.caseId)),
            },
          });
        }
      }
    }
  } catch (err) {
    await failed("conversationMessages citations", "cleanupCitations", err);
  }

  // Clear duplicateOf on cases that point at one of them
  try {
    for (const id of caseIds) {
      const duplicates = await ctx.db
        .query("cases")
        .withIndex("by_user_and_duplicate", (q) =>
          q.eq("userId", userId).eq("duplicateOf", id)
        )
        .collect();

      for (const dup of duplicates) {
        await ctx.db.patch(dup._id, {
          duplicateOf: undefined,
          markedAsDuplicateAt: undefined,
        });
      }
    }
  } catch (err) {
    await failed("duplicateOf references", "cleanupDuplicateOf", err);
  }

  // The applicant logs kept for these cases go with them (the Privacy Policy's Case Data list says so).
  try {
    await deleteCaseApplicants(ctx, caseIds);
  } catch (err) {
    await failed("applicant logs", "cleanupApplicants", err);
  }

  // So do the links that shared their recruitment records (convex/recruitmentShares.ts).
  try {
    await deleteCaseShares(ctx, caseIds);
    await deleteCaseMatches(ctx, caseIds);
  } catch (err) {
    await failed("share links", "cleanupShares", err);
  }

  // And the visa status kept on them (convex/visaStatus.ts).
  try {
    await deleteCaseVisaStatuses(ctx, caseIds);
  } catch (err) {
    await failed("visa statuses", "cleanupVisaStatuses", err);
  }

  // And the second person who got their deadline reminders (convex/reminderRecipients.ts).
  try {
    await deleteCaseReminderRecipients(ctx, caseIds);
  } catch (err) {
    await failed("reminder recipients", "cleanupReminderRecipients", err);
  }

  // And their private calendar addresses (convex/calendarFeeds.ts).
  try {
    await deleteCaseCalendarFeeds(ctx, caseIds);
  } catch (err) {
    await failed("calendar addresses", "cleanupCalendarFeeds", err);
  }

  // And the estimates they were shown, kept to score them (convex/estimateRecords.ts).
  try {
    await deleteCaseEstimateRecords(ctx, caseIds);
  } catch (err) {
    await failed("estimate records", "cleanupEstimateRecords", err);
  }

  // And the links that shared them with clients: each leaves its client's account (convex/clientCaseLinks.ts).
  try {
    await deleteCaseClientLinks(ctx, caseIds);
  } catch (err) {
    await failed("client links", "cleanupClientLinks", err);
  }

  // And the cases linked to them in a household stand alone again (convex/households.ts).
  try {
    await unlinkCaseHouseholds(ctx, caseIds);
  } catch (err) {
    await failed("household links", "cleanupHouseholds", err);
  }
}

/**
 * Deletes a case's uploaded files from storage before its row goes. A file
 * that can't be deleted is recorded once and doesn't stop the deletion.
 */
async function deleteCaseFiles(
  ctx: MutationCtx,
  userId: Id<"users">,
  caseDoc: Doc<"cases">,
  source: string,
): Promise<void> {
  const { failed } = await deleteCaseDocumentBlobs(ctx, caseDoc);
  if (failed.length === 0) return;
  await recordError(
    ctx,
    "mutation",
    source,
    new Error(`Failed to delete ${failed.length} stored file(s) of a deleted case`),
    { userId, resourceId: caseDoc._id.toString() },
  );
}

/**
 * Hard delete a case with full cascade cleanup
 * Permanently removes the case and cleans up all related data
 */
export const remove = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership (throws if not found or not owned by user)
    await verifyOwnership(ctx, caseDoc, "case");

    const userId = caseDoc!.userId;

    // ===== AUDIT LOG FIRST (before deletion) =====
    try {
      await logDelete(ctx, "cases", args.id, caseDoc as Record<string, unknown>);
    } catch (auditError) {
      log.error('Failed to log case deletion', { resourceId: args.id, error: auditError instanceof Error ? auditError.message : String(auditError) });
      await recordError(ctx, "mutation", "cases.deleteCase.audit", auditError, { userId, resourceId: args.id.toString() });
    }

    // ===== CASCADE CLEANUP =====

    // 1. Cleanup all notifications for this case
    try {
      let hasMore = true;
      while (hasMore) {
        const result = await ctx.runMutation(internal.notifications.cleanupCaseNotifications, {
          caseId: args.id,
        });
        hasMore = result.hasMore;
      }
    } catch (cleanupError) {
      log.error('Failed to cleanup case notifications', { resourceId: args.id, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) });
      await recordError(ctx, "mutation", "cases.deleteCase.cleanupNotifications", cleanupError, { userId, resourceId: args.id.toString() });
    }

    // 2. Schedule calendar event deletion (async/background)
    try {
      await ctx.scheduler.runAfter(
        0,
        internal.googleCalendarActions.deleteCaseCalendarEvents,
        { userId, caseId: args.id }
      );
      log.info('Scheduled event deletion for removed case', { resourceId: args.id });
    } catch (calendarError) {
      log.error('Failed to schedule event deletion for removed case', { resourceId: args.id, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
      await recordError(ctx, "mutation", "cases.deleteCase.calendar", calendarError, { userId, resourceId: args.id.toString() });
    }

    // 3-8. What other records hold about this case
    await clearCaseReferences(ctx, userId, [args.id], {
      source: "cases.deleteCase",
      suffix: "",
      resourceId: args.id,
    });

    // ===== THE CASE'S STORED FILES, THEN THE CASE =====
    await deleteCaseFiles(ctx, userId, caseDoc!, "cases.deleteCase.storage");
    await stopAlertsLeavingCase(ctx, userId, caseDoc!, null);
    await deleteReadsLeavingCase(ctx, userId, caseDoc!);
    await ctx.db.delete(args.id);

    // Told in the app, never by email, with no link to the case: it's gone, and its own notices went with it.
    if (!caseDoc!.isSample) {
      await noticeOwnChange(ctx, {
        userId,
        self: true,
        type: "system",
        title: "Case deleted",
        message: `${caseGoneWords(caseDoc!)} was deleted. ${DELETED_KEPT_LINE}`,
        priority: "low",
      });
    }

    return args.id;
  },
});

// ============================================================================
// BULK OPERATIONS
// ============================================================================

/**
 * Bulk hard delete multiple cases with cascade cleanup
 * Permanently removes cases and cleans up all related data
 *
 * @returns Object with counts of successful and failed deletions
 */
export const bulkRemove = mutation({
  args: {
    ids: v.array(v.id("cases")),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    const deletedCaseIds: Id<"cases">[] = [];
    // The deleted cases a notice names (the sample case never notifies).
    const deletedLabels: string[] = [];

    for (const id of args.ids) {
      try {
        const caseDoc = await ctx.db.get(id);

        // Skip if case doesn't exist
        if (!caseDoc) {
          failedCount++;
          errors.push(`Case ${id} not found`);
          continue;
        }

        // Skip if not owned by user
        if (caseDoc.userId !== userId) {
          failedCount++;
          errors.push(`Case ${id} not owned by user`);
          continue;
        }

        // ===== AUDIT LOG FIRST (before deletion) =====
        try {
          await logDelete(ctx, "cases", id, caseDoc as Record<string, unknown>);
        } catch (auditError) {
          log.error('Failed to log bulk case deletion', { resourceId: id, error: auditError instanceof Error ? auditError.message : String(auditError) });
          await recordError(ctx, "mutation", "cases.bulkRemove.audit", auditError, { userId, resourceId: id.toString() });
        }

        // ===== CASCADE CLEANUP =====

        // 1. Cleanup all notifications for this case
        try {
          let hasMore = true;
          while (hasMore) {
            const result = await ctx.runMutation(internal.notifications.cleanupCaseNotifications, {
              caseId: id,
            });
            hasMore = result.hasMore;
          }
        } catch (cleanupError) {
          log.error('Failed to cleanup case notifications in bulk', { resourceId: id, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) });
          await recordError(ctx, "mutation", "cases.bulkRemove.cleanupNotifications", cleanupError, { userId, resourceId: id.toString() });
        }

        // 2. Schedule calendar event deletion (async/background)
        try {
          await ctx.scheduler.runAfter(
            0,
            internal.googleCalendarActions.deleteCaseCalendarEvents,
            { userId: userId, caseId: id }
          );
        } catch (calendarError) {
          log.error('Failed to schedule event deletion in bulk', { resourceId: id, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
          await recordError(ctx, "mutation", "cases.bulkRemove.calendar", calendarError, { userId, resourceId: id.toString() });
        }

        // ===== THE CASE'S STORED FILES, THEN THE CASE =====
        await deleteCaseFiles(ctx, userId, caseDoc, "cases.bulkRemove.storage");
        await stopAlertsLeavingCase(ctx, userId, caseDoc, null);
        await deleteReadsLeavingCase(ctx, userId, caseDoc);
        await ctx.db.delete(id);

        deletedCaseIds.push(id);
        if (!caseDoc.isSample) deletedLabels.push(caseGonePhrase(caseDoc));
        successCount++;
      } catch (error) {
        failedCount++;
        errors.push(`Case ${id}: ${error instanceof Error ? error.message : "Unknown error"}`);
        await recordError(ctx, "mutation", "cases.bulkRemove.deleteCase", error, { userId, resourceId: id.toString() });
      }
    }

    // ===== BATCH CLEANUP FOR SHARED RESOURCES (once, after all cases deleted) =====
    if (deletedCaseIds.length > 0) {
      // 3-8. What other records hold about the deleted cases
      await clearCaseReferences(ctx, userId, deletedCaseIds, {
        source: "cases.bulkRemove",
        suffix: " in bulk",
      });
    }

    // One notice for the lot, in the app and never by email.
    if (deletedLabels.length > 0) {
      const one = deletedLabels.length === 1;
      await noticeOwnChange(ctx, {
        userId,
        self: true,
        type: "system",
        title: one ? "Case deleted" : `${deletedLabels.length} cases deleted`,
        message: `${sentenceStart(namedCases(deletedLabels))} ${one ? "was" : "were"} deleted. ${DELETED_KEPT_LINE}`,
        priority: "low",
      });
    }

    return {
      // The ones that went, for the Undo beside the message.
      deletedIds: deletedCaseIds,
      successCount,
      failedCount,
      errors: errors.length > 0 ? errors : undefined,
    };
  },
});

/**
 * Bulk change of stage: close (archive), reopen, or set a stage by hand.
 *
 * - "closed" closes the case: the closure trail (when, "manual") and the
 *   override flag, so a later edit of the case's dates doesn't reopen it.
 * - Any other stage on a CLOSED case reopens it at the stage its dates support
 *   (the same rule as reopenCase), never blindly at the stage asked for: the
 *   cases page's "Reopen" sends "pwd", which had put certified cases back at PWD.
 * - Any other stage on an open case sets that stage by hand (the override flag),
 *   as choosing a stage in the case form does.
 *
 * A case already at the target stage is counted as unchanged, not failed.
 * `results` says the stage each changed case ended at.
 */
export const bulkUpdateStatus = mutation({
  args: {
    ids: v.array(v.id("cases")),
    status: casesTable.validator.fields.caseStatus,
    /** Why the cases are being closed; only read when status is "closed". */
    closureReason: v.optional(v.union(
      v.literal("withdrawn"),
      v.literal("denied"),
      v.literal("manual"),
      v.literal("other"),
    )),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();
    if (args.ids.length > USER_CASES_MAX) {
      throw new ConvexError(`At most ${USER_CASES_MAX} cases at a time.`);
    }
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });

    let successCount = 0;
    let failedCount = 0;
    let unchangedCount = 0;
    const errors: string[] = [];
    const successfulCaseIds: Id<"cases">[] = [];
    const results: { id: Id<"cases">; caseStatus: string; progressStatus: string; petitionForm: string }[] = [];

    for (const id of args.ids) {
      try {
        const caseDoc = await ctx.db.get(id);

        // Skip if case doesn't exist
        if (!caseDoc) {
          failedCount++;
          errors.push(`Case ${id} not found`);
          continue;
        }

        // Skip if not owned by user
        if (caseDoc.userId !== userId) {
          failedCount++;
          errors.push(`Case ${id} not owned by user`);
          continue;
        }

        // Skip if soft-deleted
        if (caseDoc.deletedAt !== undefined) {
          failedCount++;
          errors.push(`Case ${id} is deleted`);
          continue;
        }

        // Already at the target stage: nothing to do, and not a failure.
        if (caseDoc.caseStatus === args.status) {
          unchangedCount++;
          continue;
        }

        const oldDoc = caseDoc;
        let newStatus: { caseStatus: Doc<"cases">["caseStatus"]; progressStatus: Doc<"cases">["progressStatus"] };

        if (args.status === "closed") {
          newStatus = { caseStatus: "closed", progressStatus: caseDoc.progressStatus };
          await ctx.db.patch(id, {
            caseStatus: "closed",
            progressStatusOverride: true,
            closureReason: args.closureReason ?? "manual",
            closedAt: now,
            updatedAt: now,
          });
        } else if (caseDoc.caseStatus === "closed") {
          newStatus = determineReopenStatus(caseDoc);
          await ctx.db.patch(id, {
            ...newStatus,
            progressStatusOverride: false,
            closureReason: undefined,
            closedAt: undefined,
            updatedAt: now,
          });
          await dismissAutoClosureAlerts(ctx, id);
        } else {
          newStatus = { caseStatus: args.status, progressStatus: caseDoc.progressStatus };
          await ctx.db.patch(id, {
            caseStatus: args.status,
            progressStatusOverride: true,
            updatedAt: now,
          });
        }

        // Audit log
        try {
          const newCase = await ctx.db.get(id);
          await logUpdate(
            ctx,
            "cases",
            id,
            oldDoc as Record<string, unknown>,
            newCase as Record<string, unknown>
          );
        } catch (auditError) {
          log.error('Failed to log bulk status update', { resourceId: id, error: auditError instanceof Error ? auditError.message : String(auditError) });
          await recordError(ctx, "mutation", "cases.bulkUpdateStatus.audit", auditError, { userId, resourceId: id.toString() });
        }

        // Each case's stage change is told in the app, never by email (convex/lib/caseActivityNotice.ts). The sample
        // case is demo data and never notifies.
        try {
          if (!oldDoc.isSample) {
            await noticeOwnChange(ctx, {
              userId: oldDoc.userId,
              caseId: id,
              self: true,
              type: "status_change",
              title: "Stage updated",
              message: `${caseInSentence(oldDoc, "Your case")} moved from ${formatCaseStatus(oldDoc.caseStatus, petitionFormOf(oldDoc))} to ${formatCaseStatus(newStatus.caseStatus, petitionFormOf(oldDoc))}.`,
              priority: "normal",
            });
          }
        } catch (notificationError) {
          log.error('Failed to create bulk status change notification', { resourceId: id, error: notificationError instanceof Error ? notificationError.message : String(notificationError) });
          await recordError(ctx, "mutation", "cases.bulkUpdateStatus.notification", notificationError, { userId, resourceId: id.toString() });
        }

        successCount++;
        successfulCaseIds.push(id);
        results.push({ id, ...newStatus, petitionForm: petitionFormOf(oldDoc) });
      } catch (error) {
        failedCount++;
        errors.push(`Case ${id}: ${error instanceof Error ? error.message : "Unknown error"}`);
        await recordError(ctx, "mutation", "cases.bulkUpdateStatus.updateCase", error, { userId, resourceId: id.toString() });
      }
    }

    // Schedule calendar sync for successfully updated cases (best-effort, non-blocking)
    // Status changes affect calendar display (e.g., case stage progression)
    if (successfulCaseIds.length > 0) {
      try {
        const syncResult = await scheduleCalendarSyncBulk(ctx, userId, successfulCaseIds);
        if (syncResult.scheduledCount > 0) {
          log.info('Scheduled bulk sync for status-updated cases', { count: syncResult.scheduledCount });
        }
      } catch (calendarError) {
        // Log calendar sync failure but don't fail the operation - status updates were successful
        log.error('Failed to schedule bulk sync for status updates', { error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
        await recordError(ctx, "mutation", "cases.bulkUpdateStatus.calendar", calendarError, { userId });
      }
    }

    return {
      successCount,
      failedCount,
      unchangedCount,
      results,
      errors: errors.length > 0 ? errors : undefined,
    };
  },
});

/**
 * Bulk update calendar sync state for multiple cases
 *
 * @param ids - Array of case IDs to update
 * @param calendarSyncEnabled - Whether to enable or disable calendar sync
 * @returns Object with counts of successful and failed updates
 */
export const bulkUpdateCalendarSync = mutation({
  args: {
    ids: v.array(v.id("cases")),
    calendarSyncEnabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();

    let successCount = 0;
    let failedCount = 0;
    const successfulCaseIds: Id<"cases">[] = [];

    for (const id of args.ids) {
      const caseDoc = await ctx.db.get(id);

      // Skip if case doesn't exist
      if (!caseDoc) {
        failedCount++;
        continue;
      }

      // Skip if not owned by user
      if (caseDoc.userId !== userId) {
        failedCount++;
        continue;
      }

      // Skip if soft-deleted
      if (caseDoc.deletedAt !== undefined) {
        failedCount++;
        continue;
      }

      // Skip if already at target state
      if (caseDoc.calendarSyncEnabled === args.calendarSyncEnabled) {
        // Still count as success - it's in the desired state
        successCount++;
        continue;
      }

      await ctx.db.patch(id, {
        calendarSyncEnabled: args.calendarSyncEnabled,
        updatedAt: now,
      });

      successfulCaseIds.push(id);
      successCount++;
    }

    // Schedule calendar operations for changed cases (best-effort, non-blocking)
    if (successfulCaseIds.length > 0) {
      try {
        if (args.calendarSyncEnabled) {
          // Enabling - sync to calendar
          const syncResult = await scheduleCalendarSyncBulk(ctx, userId, successfulCaseIds);
          if (syncResult.scheduledCount > 0) {
            log.info('Scheduled bulk sync for cases', { count: syncResult.scheduledCount });
          }
        } else {
          // Disabling - delete from calendar
          for (const caseId of successfulCaseIds) {
            await ctx.scheduler.runAfter(
              0,
              internal.googleCalendarActions.deleteCaseCalendarEvents,
              { userId: userId, caseId }
            );
          }
          log.info('Scheduled bulk delete for cases', { count: successfulCaseIds.length });
        }
      } catch (calendarError) {
        // Log but don't fail - the DB updates were successful
        log.error('Error scheduling bulk calendar operations', { error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
        await recordError(ctx, "mutation", "cases.bulkUpdateCalendarSync.calendar", calendarError, { userId });
      }
    }

    return {
      successCount,
      failedCount,
    };
  },
});

/** Bookmark several cases, or put them on the timeline or take them off it. A view choice, so no case's "updated" time moves. */
export const bulkMark = mutation({
  args: { ids: v.array(v.id("cases")), isFavorite: v.optional(v.boolean()), onTimeline: v.optional(v.boolean()) },
  returns: v.object({ successCount: v.number(), failedCount: v.number() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    let successCount = 0;
    for (const id of args.ids) {
      const c = await ctx.db.get(id);
      if (!c || c.userId !== userId || c.deletedAt !== undefined) continue;
      const patch: Partial<Doc<"cases">> = {};
      if (args.isFavorite !== undefined && c.isFavorite !== args.isFavorite) patch.isFavorite = args.isFavorite;
      if (args.onTimeline !== undefined && onTimeline(c) !== args.onTimeline) patch.showOnTimeline = timelineSwitchFor(c, args.onTimeline);
      if (Object.keys(patch).length > 0) await ctx.db.patch(id, patch);
      successCount++;
    }
    return { successCount, failedCount: args.ids.length - successCount };
  },
});

/**
 * Toggle favorite status for a case
 * Returns the new favorite state
 */
export const toggleFavorite = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership
    await verifyCaseAccess(ctx, caseDoc);

    // Toggle favorite state
    const newFavoriteState = !caseDoc!.isFavorite;

    await ctx.db.patch(args.id, {
      isFavorite: newFavoriteState,
      updatedAt: Date.now(),
    });

    return newFavoriteState;
  },
});

/**
 * Toggle pinned status for a case
 * Returns the new pinned state
 */
export const togglePinned = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership
    await verifyCaseAccess(ctx, caseDoc);

    // Toggle pinned state (handle undefined as false for existing documents)
    const newPinnedState = !(caseDoc!.isPinned ?? false);

    await ctx.db.patch(args.id, {
      isPinned: newPinnedState,
      updatedAt: Date.now(),
    });

    return newPinnedState;
  },
});

/**
 * Toggle calendar sync status for a case
 * Returns the new calendar sync enabled state
 *
 * When turning ON: schedules sync to create calendar events
 * When turning OFF: schedules deletion of existing calendar events
 */
/**
 * Turn the DOL live-status watch on or off for one saved case.
 *
 * `watchEnabled` absent means on; this writes `true` or `false`. It never
 * touches `caseStatus`/`progressStatus`. The 5-minute sweep
 * (convex/appCaseWatch.ts) stops reading a case whose watch is off.
 *
 * A setting, not an edit, so it leaves `updatedAt` alone, as seedLiveStatus
 * does: a bump would refuse a waiting chat card as "the case changed" and
 * float the case to the top of recent activity.
 */
export const setWatchEnabled = mutation({
  args: {
    id: v.id("cases"),
    enabled: v.boolean(),
  },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);
    await verifyOwnership(ctx, caseDoc, "case");
    if (caseDoc!.deletedAt !== undefined) throw new ConvexError("Cannot update deleted case");
    await ctx.db.patch(args.id, { watchEnabled: args.enabled });
    return args.enabled;
  },
});

export const toggleCalendarSync = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership
    await verifyOwnership(ctx, caseDoc, "case");

    // Check not deleted
    if (caseDoc!.deletedAt !== undefined) {
      throw new ConvexError("Cannot update deleted case");
    }

    // Toggle calendar sync state
    const newCalendarSyncState = !caseDoc!.calendarSyncEnabled;

    await ctx.db.patch(args.id, {
      calendarSyncEnabled: newCalendarSyncState,
      updatedAt: Date.now(),
    });

    // Schedule calendar sync/unsync based on new state (best-effort, non-blocking)
    try {
      if (newCalendarSyncState) {
        // Turning ON - create calendar events
        const syncResult = await scheduleCalendarSync(ctx, caseDoc!.userId, args.id);
        if (syncResult.scheduled) {
          log.info('Scheduled sync after enabling', { resourceId: args.id });
        }
      } else {
        // Turning OFF - delete calendar events
        await ctx.scheduler.runAfter(
          0,
          internal.googleCalendarActions.deleteCaseCalendarEvents,
          { userId: caseDoc!.userId, caseId: args.id }
        );
        log.info('Scheduled event deletion after disabling', { resourceId: args.id });
      }
    } catch (calendarError) {
      // Log calendar failure but don't fail the operation - toggle was successful
      log.error('Failed to schedule calendar sync after toggle', { resourceId: args.id, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
      await recordError(ctx, "mutation", "cases.toggleCalendarSync.calendar", calendarError, { userId: caseDoc!.userId, resourceId: args.id.toString() });
    }

    return newCalendarSyncState;
  },
});

/**
 * Enable calendar sync for a case (explicit ON).
 * Idempotent - safe to call multiple times. Returns true.
 *
 * When enabling: schedules sync to create calendar events
 */
export const enableCalendarSync = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership
    await verifyOwnership(ctx, caseDoc, "case");

    // Check not deleted
    if (caseDoc!.deletedAt !== undefined) {
      throw new ConvexError("Cannot update deleted case");
    }

    // Only proceed if not already enabled (idempotent)
    if (!caseDoc!.calendarSyncEnabled) {
      await ctx.db.patch(args.id, {
        calendarSyncEnabled: true,
        updatedAt: Date.now(),
      });

      // Schedule calendar sync (best-effort, non-blocking)
      try {
        const syncResult = await scheduleCalendarSync(ctx, caseDoc!.userId, args.id);
        if (syncResult.scheduled) {
          log.info('Scheduled sync after enabling', { resourceId: args.id });
        }
      } catch (calendarError) {
        log.error('Failed to schedule calendar sync after enable', {
          resourceId: args.id,
          error: calendarError instanceof Error ? calendarError.message : String(calendarError),
        });
        await recordError(ctx, "mutation", "cases.enableCalendarSync.calendar", calendarError, { userId: caseDoc!.userId, resourceId: args.id.toString() });
      }
    }

    return true; // Always returns true (enabled)
  },
});

/**
 * Disable calendar sync for a case (explicit OFF).
 * Idempotent - safe to call multiple times. Returns false.
 *
 * When disabling: schedules deletion of existing calendar events
 */
export const disableCalendarSync = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<boolean> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership
    await verifyOwnership(ctx, caseDoc, "case");

    // Check not deleted
    if (caseDoc!.deletedAt !== undefined) {
      throw new ConvexError("Cannot update deleted case");
    }

    // Only proceed if currently enabled (idempotent)
    if (caseDoc!.calendarSyncEnabled) {
      await ctx.db.patch(args.id, {
        calendarSyncEnabled: false,
        updatedAt: Date.now(),
      });

      // Schedule calendar event deletion (best-effort, non-blocking)
      try {
        await ctx.scheduler.runAfter(
          0,
          internal.googleCalendarActions.deleteCaseCalendarEvents,
          { userId: caseDoc!.userId, caseId: args.id }
        );
        log.info('Scheduled event deletion after disabling', { resourceId: args.id });
      } catch (calendarError) {
        log.error('Failed to schedule calendar unsync after disable', {
          resourceId: args.id,
          error: calendarError instanceof Error ? calendarError.message : String(calendarError),
        });
        await recordError(ctx, "mutation", "cases.disableCalendarSync.calendar", calendarError, { userId: caseDoc!.userId, resourceId: args.id.toString() });
      }
    }

    return false; // Always returns false (disabled)
  },
});

/**
 * Clear job description from a case.
 * Removes the job description, position title, and template reference.
 */
export const clearJobDescription = mutation({
  args: { id: v.id("cases") },
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.id);
    if (!caseDoc) {
      throw new ConvexError("Case not found");
    }
    await verifyCaseAccess(ctx, caseDoc);

    if (caseDoc.deletedAt !== undefined) {
      throw new ConvexError("Cannot update deleted case");
    }

    // Capture old state for audit logging
    const oldDoc = { ...caseDoc };

    // Clear all job description fields
    await ctx.db.patch(args.id, {
      jobDescription: undefined,
      jobDescriptionPositionTitle: undefined,
      jobDescriptionTemplateId: undefined,
      updatedAt: Date.now(),
    });

    // Audit log the change
    const newDoc = await ctx.db.get(args.id);
    if (newDoc) {
      await logUpdate(ctx, "cases", args.id, oldDoc, newDoc);
    }

    return { success: true };
  },
});

/**
 * Check for duplicates before importing or creating/editing a case.
 * Returns list of cases that would be duplicates.
 *
 * For edit mode: pass excludeCaseId to exclude the case being edited from duplicate check.
 * This prevents a case from being flagged as its own duplicate.
 */
export const checkDuplicates = query({
  args: {
    cases: v.array(
      v.object({
        employerName: v.string(),
        beneficiaryIdentifier: v.optional(v.string()),
        // UNNAMED_CASE_FIELDS (convex/lib/caseLabel.ts)
        positionTitle: v.optional(v.string()),
        pwdCaseNumber: v.optional(v.string()),
        eta9089CaseNumber: v.optional(v.string()),
        pwdFilingDate: v.optional(v.string()),
        eta9089FilingDate: v.optional(v.string()),
      })
    ),
    // Optional: exclude this case ID from duplicate check (used when editing)
    excludeCaseId: v.optional(v.id("cases")),
  },
  handler: async (ctx, args): Promise<{
    duplicates: Array<{
      index: number;
      employerName: string;
      beneficiaryIdentifier: string;
      existingCaseId: string;
      existingPositionTitle?: string;
      existingCaseStatus?: string;
    }>;
  }> => {
    const account = await casesAccountOrNull(ctx);
    if (!account) {
      return { duplicates: [] };
    }

    // Fetch all existing cases for this user
    const existingCases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) =>
        q.eq("userId", account.accountId).eq("deletedAt", undefined)
      )
      .collect()
      .then((rows) => rows.filter((c) => shows(account, c)));

    // The cases already here, by duplicateKey
    // Exclude the case being edited (if provided)
    const existingKeyMap = new Map<string, { id: Id<"cases">; positionTitle: string; caseStatus: string }>();
    for (const c of existingCases) {
      // Skip the case being edited
      if (args.excludeCaseId && c._id === args.excludeCaseId) {
        continue;
      }
      const key = duplicateKey(c);
      if (key === null) continue;
      existingKeyMap.set(key, {
        id: c._id,
        positionTitle: c.positionTitle,
        caseStatus: c.caseStatus,
      });
    }

    // Find duplicates
    const duplicates: Array<{
      index: number;
      employerName: string;
      beneficiaryIdentifier: string;
      existingCaseId: string;
      existingPositionTitle?: string;
      existingCaseStatus?: string;
    }> = [];

    for (let i = 0; i < args.cases.length; i++) {
      const caseData = args.cases[i]!;
      const beneficiaryId = caseData.beneficiaryIdentifier ?? "";
      const key = duplicateKey(caseData);
      const existing = key === null ? undefined : existingKeyMap.get(key);
      if (existing) {
        duplicates.push({
          index: i,
          employerName: caseData.employerName,
          beneficiaryIdentifier: beneficiaryId,
          existingCaseId: existing.id,
          existingPositionTitle: existing.positionTitle,
          existingCaseStatus: existing.caseStatus,
        });
      }
    }

    return { duplicates };
  },
});

/** An RFI or RFE entry as an import file carries it. */
const importedRequestEntry = v.object({
  id: v.string(),
  title: v.optional(v.string()),
  description: v.optional(v.string()),
  notes: v.optional(v.string()),
  reason: v.optional(v.string()), // Alias for notes from v1 format
  receivedDate: v.string(),
  responseDueDate: v.string(),
  responseSubmittedDate: v.optional(v.string()),
  createdAt: v.optional(v.number()),
});
/** An RFE entry as an import file carries it: an RFI's fields and the form the request is on (the table's own). */
const importedRfeEntry = importedRequestEntry.extend({
  form: caseTable.fields.rfeEntries.element.fields.form,
  notice: caseTable.fields.rfeEntries.element.fields.notice,
});

/** A note as an import file carries it: the table's own, its status optional. */
const caseNoteFields = caseTable.fields.notes.element.fields;
// A file never says who a to-do is given to (teamCases.giveTodo).
const { assignedTo: _todoPerson, ...importedNoteFields } = caseNoteFields;
const importedNote = v.object({ ...importedNoteFields, status: v.optional(caseNoteFields.status) });

/** One case as an import file carries it: every field here is stored, but `jobTitle` (createKeepsEveryField.test.ts). */
export const importedCase = v.object({
  // Older export formats: the beneficiary is required, the position
  // isn't, entries may lack `createdAt`, an RFI or RFE note may arrive
  // as `reason`, and a note's status is pending or done.
  employerName: v.string(),
  beneficiaryIdentifier: v.string(),
  ...caseInput
    .pick(
      "positionTitle",
      "caseStatus",
      "progressStatus",
      "priorityLevel",
      "isFavorite",
      "isPinned",
      "isProfessionalOccupation",
      "calendarSyncEnabled",
      "showOnTimeline",
      "pwdFilingDate",
      "pwdDeterminationDate",
      "pwdExpirationDate",
      "pwdRfiReceivedDate",
      "pwdRfiDueDate",
      "pwdRfiSubmittedDate",
      "pwdCaseNumber",
      "pwdWageAmount",
      // The wage the employer offers: left out, and said, while OFFERED_WAGE_OPEN is off
      "offeredWageAmount",
      "pwdWageLevel",
      "jobOrderStartDate",
      "jobOrderEndDate",
      "sundayAdFirstDate",
      "sundayAdSecondDate",
      "sundayAdNewspaper",
      "sundayAdSecondInJournal",
      "noSundayPaper",
      "sundayAdJournalName",
      "additionalRecruitmentStartDate",
      "additionalRecruitmentEndDate",
      "eta9089FilingDate",
      "eta9089CertificationDate",
      "eta9089ExpirationDate",
      "eta9089CaseNumber",
      "i140FilingDate",
      "i140ReceiptDate",
      "i140ReceiptNumber",
      "i140ApprovalDate",
      "i140DenialDate",
      "caseNumber",
      "internalCaseNumber",
      "employerFein",
      "socCode",
      "socTitle",
      "jobOrderState",
      "noticeOfFilingStartDate",
      "noticeOfFilingEndDate",
      "recruitmentApplicantsCount",
      "recruitmentSummaryCustom",
      "recruitmentNotes",
      "eta9089AuditDate",
      "eta9089AuditDueDate",
      "eta9089AuditResponseDate",
      "eta9089DenialDate",
      "eta9089ReconsiderationDate",
      "eta9089ReconsiderationDeniedDate",
      "eta9089BalcaRequestDate",
      "i140Category",
      "i140PremiumProcessing",
      "i140I907ReceivedDate",
      "retainedPriorityDate",
      "i140ServiceCenter",
      "progressStatusOverride",
      "tags",
      "jobDescriptionPositionTitle",
      "jobDescription",
      // A family-based case (export v4)
      "caseBasis",
      "familyCategory",
      "i130FilingDate",
      "i130ReceiptDate",
      "i130ReceiptNumber",
      "i130ApprovalDate",
      "i130DenialDate",
      // Past the I-140 (export v3)
      "greenCardPath",
      "caseType",
      "h1bRecapturedDays",
      ...WORK_VISA_TEXT_FIELDS,
      "ebCategory",
      "countryOfBirth",
      "chargeabilityCountry",
      "i485FilingDate",
      "i485ReceiptDate",
      "i485ReceiptNumber",
      // The I-485's Supplement J (taken only while I485J_RECEIPTS_OPEN is on)
      "i485jReceiptNumber",
      "i485BiometricsDate",
      "i485InterviewDate",
      "i485ApprovalDate",
      "i485DenialDate",
      "eadFilingDate",
      "eadReceiptNumber",
      "eadApprovalDate",
      "apFilingDate",
      "apReceiptNumber",
      "apApprovalDate",
      "nvcReceivedDate",
      "ds260SubmittedDate",
      "consularInterviewDate",
      "cardProducedDate",
      "cardReceivedDate",
      // The consular path, finished (export v5)
      "nvcWelcomeLetterDate",
      "nvcFeesPaidDate",
      "nvcDocumentarilyCompleteDate",
      "consularInterviewLetterDate",
      "consularAdminProcessingDate",
      "consularPost",
      "visaIssuedDate",
      "usEntryDate",
      // The two cards' ends (added after export v5)
      "eadExpirationDate",
      "apExpirationDate",
      // The day USCIS sent the petition to the National Visa Center (added after export v5)
      "nvcSentDate",
      // Their own biometrics days and the days they came (added after export v5)
      "eadBiometricsDate",
      "eadReceivedDate",
      "apBiometricsDate",
      "apReceivedDate",
      // A TPS, DACA, asylum, citizenship, O-1, OPT, I-751, H-4 or K-1 case's own details, and the other facts kept for
      // the person alone: each switched one is held to create's rule (switchedDetailsForImport)
      ...PERSONAL_ONLY_FIELDS,
      ...LATER_DECISION_FIELDS,
      ...COURT_DETAIL_FIELDS,
    )
    .partial().fields,
  // A second job title the case once carried beside the position title. No case held one on
  // Nov 2 2026 and the field is gone, so an export file that still names it imports with it dropped.
  jobTitle: v.optional(v.string()),
  // Additional Recruitment Methods (array of objects)
  additionalRecruitmentMethods: v.optional(
    v.array(
      v.object({
        method: v.string(),
        date: v.optional(v.string()),
        description: v.optional(v.string()),
        startDate: v.optional(v.string()),
        endDate: v.optional(v.string()),
        subEntries: v.optional(v.array(
          v.object({
            date: v.string(),
            description: v.optional(v.string()),
          })
        )),
      })
    )
  ),
  rfiEntries: v.optional(v.array(importedRequestEntry)),
  rfeEntries: v.optional(v.array(importedRfeEntry)),
  // A note as the case holds it, though an older file's may name no status
  notes: v.optional(v.array(importedNote)),
});

/**
 * The stage an import file's case is stored at. The file's own stage is kept, and what the file leaves out comes from
 * the case's dates, by the form's rule. A citizenship, asylum, TPS or other personal case follows its dates even past
 * the stage its file names, unless that was set by hand, the case is closed or complete, or the dates say nothing yet.
 */
function importedStage(c: Infer<typeof importedCase>, dated: Omit<CaseCreateArgs, "notes">): Pick<StoredCase, "caseStatus" | "progressStatus"> {
  const own = stageFromDates(dated);
  const caseStatus = c.caseStatus ?? own.caseStatus;
  // The dates' progress belongs to the dates' stage, so a file that names another stage alone starts it at "working".
  const given = { caseStatus, progressStatus: c.progressStatus ?? (caseStatus === own.caseStatus ? own.progressStatus : "working") };
  const personal = !!c.caseBasis && PERSONAL_ONLY_BASES.has(c.caseBasis);
  if (!personal || c.progressStatusOverride || given.caseStatus === "closed" || given.caseStatus === "complete") return given;
  return own.progressStatus === "working" ? given : { caseStatus: own.caseStatus, progressStatus: own.progressStatus };
}

/**
 * Import multiple cases at once
 * Accepts an array of partial case data (only required fields needed)
 * Now supports duplicate resolution with skip/replace options
 */
export const importCases = mutation({
  args: {
    cases: v.array(importedCase),
    // Resolution choices for duplicates: key is the case index, value is "skip" or "replace"
    resolutions: v.optional(v.record(v.string(), v.union(v.literal("skip"), v.literal("replace")))),
  },
  handler: async (ctx, sent): Promise<{
    importedCount: number;
    skippedCount: number;
    replacedCount: number;
    /** Each replaced case beside the one stored in its place, so an Undo can swap them back (caseRestore.undoDelete). */
    replaced: Array<{ was: Id<"cases">; now: Id<"cases"> }>;
    validationWarnings: Array<{
      caseIndex: number;
      employerName: string;
      beneficiaryIdentifier: string;
      errors: Array<{ ruleId: string; message: string }>;
    }>;
  }> => {
    const args = { ...sent, cases: sent.cases.map(withoutBlanks) };
    const userId = await getCurrentUserId(ctx);
    const given = await givenToWhoeverAdds(ctx, { accountId: userId, actorId: userId });
    const now = Date.now();

    // A family-based case opens with its Privacy Policy line, like the form's and the chat's (FAMILY_CASES_OPEN). Checked
    // before anything is written, so a refused file leaves no half an import behind.
    if (!FAMILY_CASES_OPEN && args.cases.some((c) => c.caseBasis === "family")) {
      throw new ConvexError("This file holds a family-based case, and family-based cases can't be added yet. Remove it and import the rest.");
    }
    // So does a client's asylum, TPS, DACA or other personal kind of case (FIRM_ROADS_OPEN).
    if (await firmRoadRefusal(ctx, userId, args.cases)) {
      throw new ConvexError("This file holds a kind of case that can't be added for a client yet. Remove it and import the rest.");
    }
    // So do the consulate, the visa and the entry (CONSULAR_DETAILS_OPEN).
    for (const c of args.cases) {
      const held = consularDetailsHeld(c, CONSULAR_DETAILS_OPEN);
      if (held.length > 0) {
        throw new ConvexError(`This file holds ${held.join(", ")}, which a case can't keep yet. Remove it and import the rest.`);
      }
    }
    // And an I-485J (Supplement J) receipt (I485J_RECEIPTS_OPEN).
    const i485jOpen = i485jReceiptsOpen();
    for (const c of args.cases) {
      const refused = i485jReceiptRefused(c, i485jOpen);
      if (refused) throw new ConvexError(`${refused} Remove it from the file and import the rest.`);
    }
    // And a kind of case, or its details, whose road is closed (lib/roadSwitches.ts).
    const roadsOpen = openRoads();
    for (const c of args.cases) {
      const closed = SWITCHED.find((road) => !roadsOpen[road] && (c.caseBasis === road || SWITCHED_ROADS[road].fields.some((f) => !!c[f])));
      if (closed) throw new ConvexError(`${SWITCHED_ROADS[closed].closed} Remove it from the file and import the rest.`);
    }
    // And the H-1B and H-2 kinds and fields (WORK_VISA_CASES_OPEN).
    for (const c of args.cases) {
      const refused = workVisaRefused(c, WORK_VISA_CASES_OPEN) ?? cw1Refused(c, cw1CasesOpen()) ?? workVisaDetailsRefused(c, workVisaDetailsOpen());
      if (refused) throw new ConvexError(`${refused} Remove it from the file and import the rest.`);
    }

    // Fetch all existing cases for this user to check for duplicates
    const existingCases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) =>
        q.eq("userId", userId).eq("deletedAt", undefined)
      )
      .collect();

    // The cases already here, by duplicateKey
    const existingKeyMap = new Map<string, Id<"cases">>();
    for (const c of existingCases) {
      const key = duplicateKey(c);
      if (key !== null) existingKeyMap.set(key, c._id);
    }

    const groupNames = accountGroups(existingCases);

    // Track which keys we've seen in this import batch
    const seenInBatch = new Set<string>();

    let importedCount = 0;
    let skippedCount = 0;
    let replacedCount = 0;
    const made: Id<"cases">[] = [];
    const replaced: Array<{ was: Id<"cases">; now: Id<"cases"> }> = [];
    const validationWarnings: Array<{
      caseIndex: number;
      employerName: string;
      beneficiaryIdentifier: string;
      errors: Array<{ ruleId: string; message: string }>;
    }> = [];

    for (let i = 0; i < args.cases.length; i++) {
      const caseData = args.cases[i]!;
      // The same caps as create, so an imported file can't store more than the form can.
      validateCaseText(caseData);
      // Is it already here (duplicateKey)? A case without an employer never is.
      const key = duplicateKey(caseData);
      const existingCaseId = key === null ? undefined : existingKeyMap.get(key);
      let was: Id<"cases"> | null = null;

      if (key !== null && existingCaseId) {
        // This is a duplicate - check resolution
        const resolution = args.resolutions?.[String(i)] ?? "skip";

        if (resolution === "skip") {
          skippedCount++;
          continue;
        } else if (resolution === "replace") {
          // Get the case before deleting for audit log
          const existingCase = await ctx.db.get(existingCaseId);
          if (!existingCase) {
            // Case was already deleted, skip
            existingKeyMap.delete(key);
            continue;
          }

          // Log the deletion in audit log BEFORE deleting
          try {
            await logDelete(ctx, "cases", existingCaseId, existingCase as Record<string, unknown>);
          } catch (auditError) {
            log.error('Failed to log case deletion during import replace', { resourceId: existingCaseId, error: auditError instanceof Error ? auditError.message : String(auditError) });
            await recordError(ctx, "mutation", "cases.importCases.replaceAudit", auditError, { userId, resourceId: existingCaseId.toString() });
          }

          // Cleanup notifications for this case
          try {
            let hasMore = true;
            while (hasMore) {
              const result = await ctx.runMutation(internal.notifications.cleanupCaseNotifications, {
                caseId: existingCaseId,
              });
              hasMore = result.hasMore;
            }
          } catch (cleanupError) {
            log.error('Failed to cleanup notifications during import replace', { resourceId: existingCaseId, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) });
            await recordError(ctx, "mutation", "cases.importCases.replaceCleanupNotifications", cleanupError, { userId, resourceId: existingCaseId.toString() });
          }

          // Schedule calendar event deletion
          try {
            await ctx.scheduler.runAfter(
              0,
              internal.googleCalendarActions.deleteCaseCalendarEvents,
              { userId: userId, caseId: existingCaseId }
            );
          } catch (calendarError) {
            log.error('Failed to schedule event deletion during import replace', { resourceId: existingCaseId, error: calendarError instanceof Error ? calendarError.message : String(calendarError) });
            await recordError(ctx, "mutation", "cases.importCases.replaceCalendar", calendarError, { userId, resourceId: existingCaseId.toString() });
          }

          // Then what other records hold about it (its applicant log, its share links and its second reminder
          // recipient among them), its stored files, and the case: the same steps cases.remove takes.
          await clearCaseReferences(ctx, userId, [existingCaseId], {
            source: "cases.importCases.replace",
            suffix: " during import replace",
            resourceId: existingCaseId,
          });
          await deleteCaseFiles(ctx, userId, existingCase, "cases.importCases.replace.storage");
          await deleteReadsLeavingCase(ctx, userId, existingCase, caseData);
          await ctx.db.delete(existingCaseId);

          existingKeyMap.delete(key);
          replacedCount++;
          was = existingCaseId;
          // Continue to insert the new case below
        }
      } else if (key !== null && seenInBatch.has(key)) {
        // Duplicate within the import batch - skip
        skippedCount++;
        continue;
      }

      // Add to seen batch to prevent duplicates within the import
      if (key !== null) seenInBatch.add(key);

      // Calculate derived dates for queryability
      const isProfessionalOccupation = caseData.isProfessionalOccupation ?? false;
      const derivedDates = calculateDerivedDates({
        sundayAdFirstDate: caseData.sundayAdFirstDate,
        sundayAdSecondDate: caseData.sundayAdSecondDate,
        sundayAdSecondInJournal: caseData.sundayAdSecondInJournal,
        noSundayPaper: caseData.noSundayPaper,
        jobOrderStartDate: caseData.jobOrderStartDate,
        jobOrderEndDate: caseData.jobOrderEndDate,
        noticeOfFilingStartDate: caseData.noticeOfFilingStartDate,
        noticeOfFilingEndDate: caseData.noticeOfFilingEndDate,
        additionalRecruitmentEndDate: caseData.additionalRecruitmentEndDate,
        additionalRecruitmentMethods: caseData.additionalRecruitmentMethods,
        additionalRecruitmentStartDate: caseData.additionalRecruitmentStartDate,
        pwdExpirationDate: caseData.pwdExpirationDate,
        pwdDeterminationDate: caseData.pwdDeterminationDate,
        isProfessionalOccupation,
      });

      // Validate imported case data (log warnings but don't reject)
      // Transform arrays to match validator expectations
      const transformedMethods = (caseData.additionalRecruitmentMethods ?? []).map((m) => ({ ...m, date: m.date ?? "" }));
      const transformedRfiEntries = (caseData.rfiEntries ?? []).map((e) => ({
        ...e,
        createdAt: e.createdAt ?? now,
      }));
      const requests = importableRequests(caseData.rfeEntries);
      const transformedRfeEntries = requests.kept.map((e) => ({
        ...e,
        createdAt: e.createdAt ?? now,
      }));
      const validationInput = mapToValidatorFormat({
        ...caseData,
        additionalRecruitmentMethods: transformedMethods,
        rfiEntries: transformedRfiEntries,
        rfeEntries: transformedRfeEntries,
        isProfessionalOccupation,
        recruitmentStartDate: derivedDates.recruitmentStartDate,
        recruitmentEndDate: derivedDates.recruitmentEndDate,
      });
      const validationResult = validateCase(validationInput, { today: easternDay() });
      // A detail that can't be kept is left out of the case and named, never a reason to refuse the file.
      const details = switchedDetailsForImport(caseData, easternDay());
      const issues = [...(validationResult.valid ? [] : validationResult.errors), ...details.leftOut, ...requests.leftOut];
      if (issues.length > 0) {
        // Collect validation warnings to return to user
        validationWarnings.push({
          caseIndex: i,
          employerName: caseData.employerName,
          beneficiaryIdentifier: caseData.beneficiaryIdentifier,
          errors: issues.map((e) => ({
            ruleId: e.ruleId,
            message: e.message,
          })),
        });
        // Also log for server-side debugging
        // The rules alone: a name in a person's file stays out of the logs.
        log.warn('Import case validation warnings', { caseIndex: i, rules: issues.map((e) => e.ruleId).join(', ') });
      }

      const stage = importedStage(caseData, {
        ...caseData,
        additionalRecruitmentMethods: transformedMethods,
        rfiEntries: transformedRfiEntries,
        rfeEntries: transformedRfeEntries,
      });

      const caseId = await ctx.db.insert("cases", {
        userId: userId,
        ...given,
        employerName: caseData.employerName,
        beneficiaryIdentifier: caseData.beneficiaryIdentifier,
        positionTitle: caseData.positionTitle ?? "",

        // Apply defaults
        caseStatus: stage.caseStatus,
        progressStatus: stage.progressStatus,
        priorityLevel: caseData.priorityLevel ?? "normal",
        isFavorite: caseData.isFavorite ?? false,
        isPinned: caseData.isPinned ?? false,
        isProfessionalOccupation,
        // Use imported values if provided, otherwise default to empty
        recruitmentApplicantsCount: Number(caseData.recruitmentApplicantsCount ?? 0),
        recruitmentSummaryCustom: caseData.recruitmentSummaryCustom,
        recruitmentNotes: caseData.recruitmentNotes,
        progressStatusOverride: caseData.progressStatusOverride,
        additionalRecruitmentMethods: transformedMethods,
        tags: importedGroups(caseData.tags ?? [], groupNames),
        documents: [],
        // Transform notes to ensure status is required
        notes: (caseData.notes ?? []).map((n) => ({ ...n, status: n.status ?? ("pending" as const) })),
        // RFI/RFE arrays - transform to ensure createdAt is required
        // Map 'reason' to 'notes' for v1 compatibility
        rfiEntries: (caseData.rfiEntries ?? []).map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          notes: e.notes ?? e.reason, // Use reason as fallback for notes
          receivedDate: e.receivedDate,
          responseDueDate: e.responseDueDate,
          responseSubmittedDate: e.responseSubmittedDate,
          createdAt: e.createdAt ?? now,
        })),
        rfeEntries: requests.kept.map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          notes: e.notes ?? e.reason, // Use reason as fallback for notes
          receivedDate: e.receivedDate,
          responseDueDate: e.responseDueDate,
          responseSubmittedDate: e.responseSubmittedDate,
          createdAt: e.createdAt ?? now,
          // The form the request is on; an entry naming none is the I-140's (lib/perm/rfeForms.ts)
          ...(e.form ? { form: e.form } : {}),
          ...(e.notice ? { notice: e.notice } : {}),
        })),
        calendarSyncEnabled: caseData.calendarSyncEnabled ?? true,
        showOnTimeline: timelineSwitchForNewCase(caseData.showOnTimeline),

        // Optional dates
        pwdFilingDate: caseData.pwdFilingDate,
        pwdDeterminationDate: caseData.pwdDeterminationDate,
        pwdExpirationDate: storedPwdExpiration(caseData),
        pwdRfiReceivedDate: caseData.pwdRfiReceivedDate,
        pwdRfiDueDate: caseData.pwdRfiDueDate,
        pwdRfiSubmittedDate: caseData.pwdRfiSubmittedDate,
        pwdCaseNumber: caseData.pwdCaseNumber,
        pwdWageAmount: caseData.pwdWageAmount,
        pwdWageLevel: caseData.pwdWageLevel,
        jobOrderStartDate: caseData.jobOrderStartDate,
        jobOrderEndDate: caseData.jobOrderEndDate,
        sundayAdFirstDate: caseData.sundayAdFirstDate,
        sundayAdSecondDate: caseData.sundayAdSecondDate,
        sundayAdSecondInJournal: caseData.sundayAdSecondInJournal,
        noSundayPaper: caseData.noSundayPaper,
        sundayAdNewspaper: caseData.sundayAdNewspaper,
        sundayAdJournalName: caseData.sundayAdJournalName,
        noticeOfFilingStartDate: caseData.noticeOfFilingStartDate,
        noticeOfFilingEndDate: caseData.noticeOfFilingEndDate,
        additionalRecruitmentStartDate: caseData.additionalRecruitmentStartDate,
        additionalRecruitmentEndDate: caseData.additionalRecruitmentEndDate,
        // Derived dates (auto-calculated for queryability)
        recruitmentStartDate: derivedDates.recruitmentStartDate ?? undefined,
        recruitmentEndDate: derivedDates.recruitmentEndDate ?? undefined,
        filingWindowOpens: derivedDates.filingWindowOpens ?? undefined,
        filingWindowCloses: derivedDates.filingWindowCloses ?? undefined,
        recruitmentWindowCloses: derivedDates.recruitmentWindowCloses ?? undefined,
        eta9089FilingDate: caseData.eta9089FilingDate,
        eta9089CertificationDate: caseData.eta9089CertificationDate,
        eta9089ExpirationDate: resolveEta9089ExpirationDate(
          caseData.eta9089CertificationDate,
          caseData.eta9089ExpirationDate
        ),
        eta9089CaseNumber: caseData.eta9089CaseNumber,
        eta9089AuditDate: caseData.eta9089AuditDate,
        eta9089AuditDueDate: caseData.eta9089AuditDueDate,
        eta9089AuditResponseDate: caseData.eta9089AuditResponseDate,
        eta9089DenialDate: caseData.eta9089DenialDate,
        eta9089ReconsiderationDate: caseData.eta9089ReconsiderationDate,
        eta9089ReconsiderationDeniedDate: caseData.eta9089ReconsiderationDeniedDate,
        eta9089BalcaRequestDate: caseData.eta9089BalcaRequestDate,
        i140FilingDate: caseData.i140FilingDate,
        i140ReceiptDate: caseData.i140ReceiptDate,
        i140ReceiptNumber: caseData.i140ReceiptNumber,
        i140ApprovalDate: caseData.i140ApprovalDate,
        i140DenialDate: caseData.i140DenialDate,
        i140Category: caseData.i140Category,
        i140PremiumProcessing: caseData.i140PremiumProcessing,
        i140I907ReceivedDate: caseData.i140I907ReceivedDate,
        i140ServiceCenter: caseData.i140ServiceCenter,
        retainedPriorityDate: caseData.retainedPriorityDate,
        // Past the I-140: the path, the category, the countries, the I-485 or consular processing, the card
        ...pickGreenCardFields(caseData),
        ...ownKindFieldsForCreate(caseData),
        ...pickWorkVisaFields(caseData),
        // The offered wage, the court, the passport's days and the rest a switch holds, less what was left out
        ...details.kept,

        // Optional text fields (the DOL number as in create: convex/lib/dolCaseNumber.ts)
        caseNumber: dolCaseNumberOnCreate(caseData),
        internalCaseNumber: caseData.internalCaseNumber,
        employerFein: await encryptFein(caseData.employerFein),
        socCode: caseData.socCode,
        socTitle: caseData.socTitle,
        jobOrderState: caseData.jobOrderState,
        jobDescriptionPositionTitle: caseData.jobDescriptionPositionTitle,
        jobDescription: caseData.jobDescription,

        // Timestamps
        createdAt: now,
        updatedAt: now,
      });

      // Audit log: record the imported case creation
      try {
        const newCase = await ctx.db.get(caseId);
        await logCreate(ctx, "cases", caseId, newCase as Record<string, unknown>);
      } catch (auditError) {
        // Log audit failure but don't fail the operation - case was imported successfully
        log.error('Failed to log case import', { resourceId: caseId, error: auditError instanceof Error ? auditError.message : String(auditError) });
        await recordError(ctx, "mutation", "cases.importCases.audit", auditError, { userId, resourceId: caseId.toString() });
      }

      importedCount++;
      made.push(caseId);
      if (was) replaced.push({ was, now: caseId });
    }

    if (importedCount > 0) await lookAfterCase(ctx, userId);
    await scheduleRecordFill(ctx, made);
    return { importedCount, skippedCount, replacedCount, replaced, validationWarnings };
  },
});

/** The filters the case list and its "select all" both take. */
const caseListFilterArgs = {
  status: v.optional(v.string()),
  kind: v.optional(v.union(...[...CASE_TYPES, ...CASE_KIND_GROUPS].map((k) => v.literal(k)))),
  progressStatus: v.optional(v.string()),
  searchQuery: v.optional(v.string()),
  favoritesOnly: v.optional(v.boolean()),
  uscisUpdates: v.optional(v.union(...USCIS_UPDATE_FILTERS.map((f) => v.literal(f)))),
  duplicatesOnly: v.optional(v.boolean()),
  /** Waiting on the National Visa Center: a case not made yet, or documents not reviewed yet (src/lib/nvcOwnDay.ts). */
  atNvc: v.optional(v.boolean()),
  /** The visa status State's page showed at the last look (convex/lib/visaStatus.ts). */
  visaStatus: v.optional(visaStatusKeyValidator),
  /** One of the account's groups (lib/groups.ts). */
  group: v.optional(v.string()),
  activeOnly: v.optional(v.boolean()),
};

/**
 * The case list's filters other than search: stage, progress, favourites,
 * duplicates, NVC, visa status, and active-only (neither closed nor complete,
 * the green card received).
 */
function applyCaseListFilters<T extends Doc<"cases">>(
  cases: T[],
  args: ObjectType<typeof caseListFilterArgs>,
  visas: ReadonlyMap<Id<"cases">, ListedVisaStatus>,
  updates: ReadonlyMap<Id<"cases">, LastUpdate>,
): T[] {
  const today = easternDay();
  return cases.filter((c) => {
    if (args.status !== undefined && !matchesStage(c, args.status)) return false;
    // Progress is a green card case's too, and it's the one its card shows (a waiting period, a case under audit).
    if (args.progressStatus !== undefined && (caseTypeOf(c) !== "green-card" || shownProgress(c).progressStatus !== args.progressStatus)) return false;
    if (args.kind !== undefined && !matchesKind(c, args.kind)) return false;
    if (args.favoritesOnly === true && c.isFavorite !== true) return false;
    if (args.duplicatesOnly === true && c.duplicateOf === undefined) return false;
    if (args.group !== undefined && !inGroup(c, args.group)) return false;
    if (args.atNvc === true && nvcWaitOf(c, today) === null) return false;
    if (args.visaStatus !== undefined && visas.get(c._id)?.status !== args.visaStatus) return false;
    if (args.activeOnly === true && !isCaseOpen(c)) return false;
    if (args.uscisUpdates !== undefined && !matchesUpdates(updates.get(c._id), args.uscisUpdates)) return false;
    return true;
  });
}

/**
 * List cases with filtering, sorting, and pagination
 * Returns paginated case card data with metadata
 * Gracefully handles unauthenticated state by returning empty results
 *
 * It reads the account's live cases (newest first, up to USER_CASES_MAX)
 * and then filters, sorts and pages them in memory; `pagination.truncated`
 * says when the account holds more than one read returns.
 */
export const listFiltered = query({
  args: {
    ...caseListFilterArgs,
    sortBy: v.optional(v.string()),
    sortOrder: v.optional(v.string()),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<CaseListResponse> => {
    // 1. Get authenticated user (null-safe for sign-out transitions)
    const account = await casesAccountOrNull(ctx);

    // Return empty result if not authenticated (handles sign-out transitions gracefully)
    if (account === null) {
      return {
        cases: [],
        pagination: createCaseListPagination({
          page: 1,
          pageSize: args.pageSize ?? 12,
          totalCount: 0,
        }),
      };
    }

    // 1.5 Security: Verify userId exists in users table (protects against invalid/foreign auth tokens)
    const userExists = await ctx.db.get(account.accountId);
    if (!userExists) {
      console.warn("[listFiltered] Invalid userId from auth token:", account.actorId);
      return {
        cases: [],
        pagination: createCaseListPagination({
          page: 1,
          pageSize: args.pageSize ?? 12,
          totalCount: 0,
        }),
      };
    }

    // 2-3. Live cases, newest first; `truncated` says when the account holds
    // more than one read returns (convex/lib/userCases.ts)
    const read = await readShownCases(ctx, account);
    let filteredCases = read.cases;
    const totalUnfilteredCount = read.held.length;

    // 4-6. Stage, progress, favourites, duplicates and active-only
    const visas = await visaStatusByCase(ctx, account.accountId);
    const updates = await lastUpdatesFor(ctx, account, filteredCases);
    filteredCases = applyCaseListFilters(filteredCases, args, visas, updates);

    // 7. Project each case to CaseCardData using helper function
    const todayISO = easternDay();
    const caseCardDataList = filteredCases.map((caseDoc) => {
      const card = listedCard(caseDoc, read.held, todayISO);
      const visa = visas.get(caseDoc._id);
      const holder = caseHolder(caseDoc, read.people);
      const groups = groupsOf(caseDoc);
      const uscisUpdate = updates.get(caseDoc._id);
      return { ...card, ...(uscisUpdate ? { uscisUpdate } : {}), ...(visa ? { visa } : {}), ...(read.people.length > 0 && holder ? { holder } : {}), ...(groups.length > 0 ? { groups } : {}) };
    });

    // 8. Apply fuzzy search filter (on CaseCardData for relevance ranking)
    const searchFilteredCases =
      args.searchQuery !== undefined && args.searchQuery.length > 0
        ? filterBySearch(caseCardDataList, args.searchQuery)
        : caseCardDataList;

    // 9. Sort results using helper function
    const sortByField = isCaseListSortField(args.sortBy) ? args.sortBy : "deadline";
    const sortOrderDir = isSortOrder(args.sortOrder) ? args.sortOrder : "asc";
    let sortedCases: typeof searchFilteredCases;
    if (sortByField === "custom") {
      // The dragged order, before the list is cut into pages: applied to one page alone, it left each page holding
      // whichever cases came first in the account, and a card just placed first could be on page 2.
      const saved = await ctx.db
        .query("userCaseOrder")
        .withIndex("by_user_id", (q) => q.eq("userId", account.actorId))
        .first();
      const order = orderLookup(saved?.caseIds ?? []);
      // The sort is stable, so a case with no place of its own keeps the order it was dragged over.
      sortedCases = [
        ...sortCases(searchFilteredCases, saved?.baseSortMethod ?? "deadline", saved?.baseSortOrder ?? "asc"),
      ].sort((a, b) => compareByCustomOrder(order, a._id, b._id) ?? 0);
    } else {
      sortedCases = sortCases(searchFilteredCases, sortByField, sortOrderDir);
    }

    // 10. Apply pagination (pageSize: 0 means no limit)
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 12;
    const totalCount = sortedCases.length;

    // If pageSize is 0, return all cases (no pagination)
    const paginatedCases = pageSize === 0
      ? sortedCases
      : sortedCases.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

    // 11. Return CaseListResponse with cases + pagination
    return {
      cases: paginatedCases,
      pagination: createCaseListPagination({
        page,
        pageSize,
        totalCount,
        totalUnfilteredCount,
        truncated: read.truncated,
      }),
    };
  },
});

/**
 * Whether the account holds more live cases than one read returns
 * (USER_CASES_MAX). The case list, dashboard, calendar and timeline show a
 * notice when it does (src/components/cases/CaseCapNotice.tsx), so no page
 * leaves cases out without saying so.
 */
export const readCoverage = query({
  args: {},
  handler: async (ctx): Promise<{ truncated: boolean; max: number }> => {
    const account = await casesAccountOrNull(ctx);
    if (account === null) return { truncated: false, max: USER_CASES_MAX };
    const { truncated } = await readAccountCases(ctx, account);
    return { truncated, max: USER_CASES_MAX };
  },
});

/**
 * Get all case IDs matching the current filters (for "Select All" functionality)
 * Returns just IDs to minimize data transfer - does not return full case data
 */
export const listFilteredIds = query({
  args: caseListFilterArgs,
  handler: async (ctx, args): Promise<Id<"cases">[]> => {
    // 1. Get authenticated user (null-safe for sign-out transitions)
    const account = await casesAccountOrNull(ctx);

    // Return empty result if not authenticated
    if (account === null) {
      return [];
    }

    // 1.5 Security: Verify userId exists in users table (protects against invalid/foreign auth tokens)
    const userExists = await ctx.db.get(account.accountId);
    if (!userExists) {
      console.warn("[listFilteredIds] Invalid userId from auth token:", account.actorId);
      return [];
    }

    // 2-3. Live cases, newest first (convex/lib/userCases.ts)
    const { cases: shown, held } = await readShownCases(ctx, account);
    let filteredCases = shown;

    // 4-7. Stage, progress, favourites, duplicates and active-only
    const updates = args.uscisUpdates ? await lastUpdatesFor(ctx, account, filteredCases) : new Map<Id<"cases">, LastUpdate>();
    filteredCases = applyCaseListFilters(filteredCases, args, await visaStatusByCase(ctx, account.accountId), updates);

    // 8. The list's own search, so "select all" and "export what's shown" pick
    // exactly the cases the list shows, fuzzy matches included.
    if (args.searchQuery !== undefined && args.searchQuery.length > 0) {
      const todayISO = easternDay();
      const cards = filteredCases.map((caseDoc) => listedCard(caseDoc, held, todayISO));
      return filterBySearch(cards, args.searchQuery).map((c) => c._id as Id<"cases">);
    }

    // 9. Return just the IDs
    return filteredCases.map((c) => c._id);
  },
});

/**
 * Reopen a closed case
 * Recalculates appropriate caseStatus and progressStatus based on form data
 * Uses the PERM workflow to determine the correct stage
 */
export const reopenCase = mutation({
  args: {
    id: v.id("cases"),
  },
  handler: async (ctx, args): Promise<{
    success: boolean;
    newCaseStatus: string;
    newProgressStatus: string;
  }> => {
    const caseDoc = await ctx.db.get(args.id);

    // Verify ownership (throws if not found or not owned by user)
    await verifyCaseAccess(ctx, caseDoc);

    // Only allow reopening closed cases
    if (caseDoc!.caseStatus !== "closed") {
      throw new ConvexError("Case is not closed");
    }

    // Check not deleted
    if (caseDoc!.deletedAt !== undefined) {
      throw new ConvexError("Cannot reopen deleted case");
    }

    // Capture old state for audit logging
    const oldDoc = caseDoc;

    // Determine appropriate status based on case data using helper function
    const { caseStatus: newCaseStatus, progressStatus: newProgressStatus } =
      determineReopenStatus(caseDoc!);

    await ctx.db.patch(args.id, {
      caseStatus: newCaseStatus,
      progressStatus: newProgressStatus,
      // The stage follows the dates again: a manual close set the override.
      progressStatusOverride: false,
      // Clear the closure trail now that the case is open again.
      closureReason: undefined,
      closedAt: undefined,
      updatedAt: Date.now(),
    });
    await dismissAutoClosureAlerts(ctx, args.id);

    // Audit log: record the case reopen as an update
    try {
      const newCase = await ctx.db.get(args.id);
      await logUpdate(
        ctx,
        "cases",
        args.id,
        oldDoc as Record<string, unknown>,
        newCase as Record<string, unknown>
      );
    } catch (auditError) {
      // Log audit failure but don't fail the operation - case was reopened successfully
      log.error('Failed to log case reopen', { resourceId: args.id, error: auditError instanceof Error ? auditError.message : String(auditError) });
      await recordError(ctx, "mutation", "cases.reopenCase.audit", auditError, { userId: oldDoc!.userId, resourceId: args.id.toString() });
    }

    return {
      success: true,
      newCaseStatus,
      newProgressStatus,
    };
  },
});

// ============================================================================
// EXPORT QUERIES
// ============================================================================

/**
 * List full case data by IDs for export
 *
 * Returns complete case documents (not CaseCardData projections) for the
 * specified case IDs. Verifies ownership for each case.
 *
 * Used by the export feature to get all case fields for JSON/CSV export.
 *
 * @param ids - Array of case IDs to fetch
 * @returns Array of full case documents (minus userId and internal fields)
 */
export const listByIds = query({
  args: {
    ids: v.array(v.id("cases")),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);

    // Return empty if not authenticated
    if (userId === null) {
      return [];
    }

    const cases = [];

    for (const id of args.ids) {
      const caseDoc = await ctx.db.get(id);

      // Skip if not found, deleted, or not owned by user
      if (!caseDoc) continue;
      if (caseDoc.deletedAt !== undefined) continue;
      if (!(await accessToCase(ctx, caseDoc))) continue;

      // Return full case data (excluding userId for privacy), decrypt FEIN
      const { userId: _userId, ...caseData } = caseDoc;
      cases.push({ ...withFileAddresses(caseData), employerFein: await decryptFein(caseData.employerFein) });
    }

    return cases;
  },
});

// ============================================================================
// INTERNAL QUERIES
// ============================================================================

/**
 * List cases for calendar sync (internal query)
 *
 * Returns all non-deleted cases for a user with minimal fields needed for sync.
 * Used by syncAllCases action to batch sync all user cases.
 *
 * @param userId - The user ID to list cases for
 * @returns Array of cases with minimal sync-relevant fields
 */
export const listForSync = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Live cases, newest first (convex/lib/userCases.ts)
    const { cases } = await readUserCases(ctx, args.userId);
    return cases
      .map((c) => ({
        _id: c._id,
        employerName: c.employerName,
        // The sample case is never synced (no calendar reminders for demo data).
        calendarSyncEnabled: c.isSample ? false : c.calendarSyncEnabled,
      }));
  },
});

/**
 * Get count of sync-eligible cases for progress UX
 *
 * Public query for the CalendarSyncSection to show "Syncing N cases..."
 * during the sync operation. Returns count of non-deleted cases where
 * calendarSyncEnabled is not explicitly false.
 */
export const getSyncEligibleCaseCount = query({
  args: {},
  handler: async (ctx): Promise<number> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) {
      return 0;
    }

    const { cases } = await readUserCases(ctx, userId);

    // Count live cases with sync enabled (not explicitly false); the sample case is never synced
    return cases.filter((c) => c.calendarSyncEnabled !== false && c.isSample !== true).length;
  },
});

/**
 * What's on the person's Google Calendar and what would go there: the cases and dates on it now, and `ahead`, the dates
 * their live cases have to put on it under their own switches (extractCalendarEvents, the sync's own reading).
 */
export const getCasesWithEventsCount = query({
  args: {},
  handler: async (ctx): Promise<{ caseCount: number; estimatedEventCount: number; ahead: number }> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return { caseCount: 0, estimatedEventCount: 0, ahead: 0 };

    const { cases } = await readUserCases(ctx, userId);
    const preferences = await calendarPreferencesFor(ctx, userId);
    const count = { caseCount: 0, estimatedEventCount: 0, ahead: 0 };
    for (const c of cases) {
      const on = Object.values(c.calendarEventIds ?? {}).filter(Boolean).length;
      if (on > 0) count.caseCount++;
      count.estimatedEventCount += on;
      if (c.isSample !== true) count.ahead += extractCalendarEvents(calendarSyncCase(c), preferences).events.length;
    }
    return count;
  },
});

/**
 * The PERM and wage request numbers on the signed-in person's own live cases, upper case, so adding cases by number
 * marks the ones already there instead of adding them twice.
 */
export const numbersHeld = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const account = await casesAccountOrNull(ctx);
    if (!account) return [];
    const { cases } = await readAccountCases(ctx, account);
    const held = new Set<string>();
    for (const c of cases) {
      for (const n of [c.caseNumber, c.eta9089CaseNumber, c.pwdCaseNumber, c.lcaCaseNumber, c.h2CaseNumber]) if (n) held.add(n.trim().toUpperCase());
    }
    return [...held];
  },
});
