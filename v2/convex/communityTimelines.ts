import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { asylumFactMarks, countedAsylumCases } from "./caseFigures";
import { getSecurityAlertEmail, requireAdmin } from "./lib/admin";
import {
  BOARD_OPENS_AT,
  CASE_STOPS,
  ALL_CATEGORIES,
  COUNTRIES,
  DATE_FIELDS,
  DECLINE_REASONS,
  MIN_CASE_REPORTERS,
  OFFICE_LIST_OPENS_AT,
  PERM_CASE,
  EVENT_FORMS,
  NVC_DATES,
  CONSULATE_NAMED_AT,
  CONSULATE_OPEN,
  HELD_STATUS_OPEN,
  PRIORITY_DATE_OPEN,
  NOID_OPEN,
  NVC_ROW_OPEN,
  NVC_TIMELINE_OPEN,
  APPLICANTS,
  METRIC_MIN_N,
  RFE_DAYS_OPEN,
  recentApprovals,
  CONTACT_KINDS,
  CONSULATE_STEPS_OPEN,
  DENIED_DATES_OPEN,
  DETAIL_DATES,
  figureDates,
  I130_INTERVIEW_OPEN,
  INTERVIEW_SCHEDULED_OPEN,
  H4_DATES,
  H4_EAD_ROUTES,
  h4EadRoute,
  contactOutcomes,
  biometricsShare,
  BIOMETRICS_OUTCOME_OPEN,
  familyInterviewShare,
  coveredInterviews,
  INTERVIEW_COVERED_OPEN,
  INTERVIEW_FOR_OPEN,
  PAPERS_OPEN,
  paperSlot,
  BIOMETRICS_OUTCOMES,
  interviewShare,
  rfesOf,
  isListedCode,
  isGreenCardTimeline,
  isPermCategory,
  isShown,
  readerConsentTime,
  reviewFlags,
  sharedDates,
  summarizeRfes,
  tallyCodes,
  thirdFta0,
  tellsNvcRow,
  timelineTextFields,
  WORK_DETAILS_OPEN,
  asListed,
  countApart,
  inListOrder,
  waitsForMonth,
  toBoardRow,
  toOfficeRow,
  typedCodes,
  isoToday,
  type AccountEvent,
  type TimelineRecord,
  whoIsWaiting,
  workDetailsRow,
} from "./lib/communityTimeline";
import { checkTimeline } from "./lib/communityTimelineNvc";
import { FORM_ASKS, FORM_DATES, FORM_TIMELINES, formTimeline, inFormOrder, isFormTimeline, openForms, ROUND_WORDS, ROW_NAMES_AT, tellsFormOffice, toFormRow } from "./lib/formTimeline";
import { ASYLUM_DATES, ASYLUM_OFFICE_CHOICES, ASYLUM_OUTCOMES, ASYLUM_TIMELINES_OPEN, asylumCasesOnce, asylumTotalsRows } from "./lib/asylumTimeline";
import { getResend } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { HOLD_REASONS } from "./lib/holdReasons";
import { SITE_URL } from "./lib/links";
import { LISTED_SEARCH_TEXT_LIVE } from "./lib/listedSearchText";
import { createLogger } from "./lib/logging";
import { sendOwnerMail } from "./lib/ownerMail";
import { POLICY_CONSENT_VERSION } from "./lib/policyConsent";
import { query as mirrorQuery } from "./lib/publicMirror";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE, easternDay } from "./lib/time";
import { postNameFromSlug } from "./lib/consularReport";
import { officeByCode } from "../src/lib/uscisOffices";

/**
 * Community timelines: a person's dates after PERM, with DOL's own PERM dates
 * beside them. Rules and field lists: `convex/lib/communityTimeline.ts`.
 *
 * ONE STORE. A timeline saved on a case's page, on a USCIS office's page or on
 * the timelines page is one row here, found by the edit key its browser holds.
 * A PERM case number is optional: a case with none (EB-1, a waiver) has none.
 *
 * REVIEWED BEFORE IT SHOWS. A new timeline is `pending` until the owner
 * approves it (Admin > Timelines). Every public read (`board`, `office`,
 * `caseSummary`) counts approved rows only, through `isShown`. The author's
 * own browser reads the row back at once, with its status. An edit to an
 * approved timeline stays approved and is put in front of the owner
 * (`editedAt`); an edit to a declined one goes back to waiting. The owner is
 * told at most once a day, and each decision refreshes the pages that show it.
 *
 * Public endpoint checklist (the routes are in convex/http.ts): every write is
 * an internal mutation behind an HTTP action that narrows the body and hashes
 * the address; cheap shape checks run before any limit is charged; the caps
 * per case and per address are READ before anything is charged, so a refused
 * request leaves no trace; the per-address limit raises the cost of naive
 * abuse and the global daily budget bounds the table whatever addresses
 * rotate; GET never mutates. No field is free text, so nothing a stranger
 * types can reach a page except a date or a choice from a fixed list.
 */

const log = createLogger("CommunityTimelines");

/** Twenty saves an hour from one address, edits included. */
export const PER_IP = { limit: 20, windowMs: MS_PER_HOUR };
/**
 * A thousand new timelines a day across everyone: the cap on the table's
 * growth, kept well inside the board's SCAN_CAP.
 */
export const GLOBAL_BUDGET = { limit: 1000, windowMs: MS_PER_DAY };
/** At most three timelines on one case from one address (a household, not a flood). */
const PER_CASE_PER_IP = 3;
/** And at most three with no case number from one address. */
const NO_CASE_PER_IP = 3;
/** The board's scan bound. A table past this has outgrown a single read. */
const SCAN_CAP = 5_000;
/** Rows the public board lists, newest first. */
const BOARD_ROWS = 200;
/** Rows read for one case: its timelines, or its legacy milestone reports. */
const PER_CASE_READ = 500;
/** Rows read for one USCIS office, newest first, and the most its list prints. */
const PER_OFFICE_READ = 1_000;
const OFFICE_ROWS = 100;
/** Rows the admin page reads for each of its lists. */
const ADMIN_READ = 500;
/** The owner hears that timelines wait at most once a day. */
const NOTICE_LIMIT = { limit: 1, windowMs: MS_PER_DAY };

const HEX64 = /^[0-9a-f]{64}$/;

const statusV = v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"));
const declineReasonV = v.union(v.literal("implausible"), v.literal("duplicate"), v.literal("spam"));

const timelineInput = v.object({
  category: v.optional(v.union(v.string(), v.null())),
  country: v.optional(v.union(v.string(), v.null())),
  route: v.optional(v.union(v.string(), v.null())),
  applicant: v.optional(v.union(v.string(), v.null())),
  // An NIW or EB-1 timeline's details, each checked against the lib's list (WORK_FIELDS, WORK_SECTORS, FILERS).
  workField: v.optional(v.union(v.string(), v.null())),
  workSector: v.optional(v.union(v.string(), v.null())),
  filedBy: v.optional(v.union(v.string(), v.null())),
  premium: v.optional(v.union(v.boolean(), v.null())),
  i140Center: v.optional(v.union(v.string(), v.null())),
  fieldOffice: v.optional(v.union(v.string(), v.null())),
  consulate: v.optional(v.union(v.string(), v.null())),
  heldStatus: v.optional(v.union(v.string(), v.null())),
  priorityDate: v.optional(v.union(v.string(), v.null())),
  i485Center: v.optional(v.union(v.string(), v.null())),
  i130FiledOn: v.optional(v.union(v.string(), v.null())),
  i130ApprovedOn: v.optional(v.union(v.string(), v.null())),
  i140FiledOn: v.optional(v.union(v.string(), v.null())),
  i140ApprovedOn: v.optional(v.union(v.string(), v.null())),
  i485FiledOn: v.optional(v.union(v.string(), v.null())),
  biometricsOn: v.optional(v.union(v.string(), v.null())),
  eadOn: v.optional(v.union(v.string(), v.null())),
  apOn: v.optional(v.union(v.string(), v.null())),
  i485jApprovedOn: v.optional(v.union(v.string(), v.null())),
  interviewOn: v.optional(v.union(v.string(), v.null())),
  greenCardOn: v.optional(v.union(v.string(), v.null())),
  premiumOn: v.optional(v.union(v.string(), v.null())),
  officeMovedOn: v.optional(v.union(v.string(), v.null())),
  cardArrivedOn: v.optional(v.union(v.string(), v.null())),
  h4FiledOn: v.optional(v.union(v.string(), v.null())),
  h4ApprovedOn: v.optional(v.union(v.string(), v.null())),
  h4EadFiledOn: v.optional(v.union(v.string(), v.null())),
  h4EadApprovedOn: v.optional(v.union(v.string(), v.null())),
  h4EadRoute: v.optional(v.union(v.string(), v.null())),
  // The National Visa Center's steps: every save refuses them while NVC_TIMELINE_OPEN is off.
  nvcReceivedOn: v.optional(v.union(v.string(), v.null())),
  nvcWelcomeLetterOn: v.optional(v.union(v.string(), v.null())),
  nvcFeesPaidOn: v.optional(v.union(v.string(), v.null())),
  ds260SubmittedOn: v.optional(v.union(v.string(), v.null())),
  nvcDocumentarilyCompleteOn: v.optional(v.union(v.string(), v.null())),
  // FIGURE_DATES: every save refuses each while its switch is off.
  i140DeniedOn: v.optional(v.union(v.string(), v.null())),
  i485DeniedOn: v.optional(v.union(v.string(), v.null())),
  i130InterviewOn: v.optional(v.union(v.string(), v.null())),
  interviewScheduledOn: v.optional(v.union(v.string(), v.null())),
  consularAdminProcessingOn: v.optional(v.union(v.string(), v.null())),
  consularDocumentsSentOn: v.optional(v.union(v.string(), v.null())),
  passportReturnedOn: v.optional(v.union(v.string(), v.null())),
  usEntryOn: v.optional(v.union(v.string(), v.null())),
  /** The 221(g)'s reason (lib HOLD_REASONS), under its day's switch. */
  holdReason: v.optional(v.union(v.string(), v.null())),
  interview: v.optional(v.union(v.string(), v.null())),
  interviewFor: v.optional(v.union(v.string(), v.null())),
  interviewCovered: v.optional(v.union(v.string(), v.null())),
  biometrics: v.optional(v.union(v.string(), v.null())),
  // An asylum timeline's fields (lib/asylumTimeline.ts): kept on no other kind, and on none while its switch is off.
  i589FiledOn: v.optional(v.union(v.string(), v.null())),
  asylumBiometricsOn: v.optional(v.union(v.string(), v.null())),
  asylumInterviewOn: v.optional(v.union(v.string(), v.null())),
  asylumDecidedOn: v.optional(v.union(v.string(), v.null())),
  asylumOutcome: v.optional(v.union(v.string(), v.null())),
  asylumOffice: v.optional(v.union(v.string(), v.null())),
  // The fields of a form shared on its own (lib/formTimeline.ts), the same way.
  afterFiledOn: v.optional(v.union(v.string(), v.null())),
  afterBiometricsOn: v.optional(v.union(v.string(), v.null())),
  afterRfeOn: v.optional(v.union(v.string(), v.null())),
  afterInterviewOn: v.optional(v.union(v.string(), v.null())),
  afterPermitFiledOn: v.optional(v.union(v.string(), v.null())),
  afterPermitApprovedOn: v.optional(v.union(v.string(), v.null())),
  afterApprovedOn: v.optional(v.union(v.string(), v.null())),
  afterDeniedOn: v.optional(v.union(v.string(), v.null())),
  afterOathOn: v.optional(v.union(v.string(), v.null())),
  afterRound: v.optional(v.union(v.string(), v.null())),
  afterCountry: v.optional(v.union(v.string(), v.null())),
  afterOffice: v.optional(v.union(v.string(), v.null())),
  contacts: v.optional(
    v.union(v.array(v.object({ on: v.optional(v.union(v.string(), v.null())), kind: v.optional(v.union(v.string(), v.null())) })), v.null()),
  ),
  accountEvents: v.optional(
    v.union(
      v.array(
        v.object({
          on: v.optional(v.union(v.string(), v.null())),
          form: v.optional(v.union(v.string(), v.null())),
          code: v.optional(v.union(v.string(), v.null())),
        }),
      ),
      v.null(),
    ),
  ),
  rfeNotice: v.optional(v.union(v.string(), v.null())),
  rfeForm: v.optional(v.union(v.string(), v.null())),
  rfeReason: v.optional(v.union(v.string(), v.null())),
  rfeIssuedOn: v.optional(v.union(v.string(), v.null())),
  rfeRespondedOn: v.optional(v.union(v.string(), v.null())),
  rfeOutcome: v.optional(v.union(v.string(), v.null())),
  moreRfes: v.optional(
    v.union(
      v.array(
        v.object({
          notice: v.optional(v.union(v.string(), v.null())),
          form: v.optional(v.union(v.string(), v.null())),
          reason: v.optional(v.union(v.string(), v.null())),
          issuedOn: v.optional(v.union(v.string(), v.null())),
          respondedOn: v.optional(v.union(v.string(), v.null())),
          outcome: v.optional(v.union(v.string(), v.null())),
        }),
      ),
      v.null(),
    ),
  ),
  papers: v.optional(
    v.union(
      v.array(
        v.object({
          kind: v.optional(v.union(v.string(), v.null())),
          filedOn: v.optional(v.union(v.string(), v.null())),
          decidedOn: v.optional(v.union(v.string(), v.null())),
          cardOn: v.optional(v.union(v.string(), v.null())),
          premium: v.optional(v.union(v.boolean(), v.null())),
        }),
      ),
      v.null(),
    ),
  ),
  public: v.optional(v.union(v.boolean(), v.null())),
});

/** The wire shape of a submission, for the HTTP layer that builds one. */
export type TimelineWire = Infer<typeof timelineInput>;

const saveResult = v.object({
  ok: v.boolean(),
  message: v.string(),
  throttled: v.optional(v.boolean()),
  /** Where the saved timeline stands with the owner, so the form can say it's waiting. */
  status: v.optional(statusV),
});

/** What a new timeline's author is told: saved, and shown once it's been looked at. */
export const SAVED_WAITING = "Your timeline is saved. It shows on the site once we've checked it, usually within a day.";
export const SAVED_LIVE = "Your timeline is saved, and it counts in the figures now. Thank you.";
/** The same for an asylum timeline, which shows nowhere by itself and counts in totals worked out once a week. */
export const SAVED_ASYLUM = "Your asylum timeline is saved. It's never listed. It counts in the totals the next time we work them out, once a week. Thank you.";
export const SAVED_ASYLUM_WAITING = "Your asylum timeline is saved. It's never listed. Once we've checked it, it counts in the totals, which we work out once a week.";

/** The same for a form shared on its own, whose totals the server works out each hour. */
export const SAVED_FORM = "Your timeline is saved, and it counts in the totals. Thank you.";
export const SAVED_FORM_WAITING = "Your timeline is saved. It counts in the totals once we've checked it, usually within a day.";

/**
 * A new timeline that passes the automatic checks counts at once (validateTimeline refused anything malformed on the
 * way in; the one free text, a typed account code, still waits for the owner). Off until its Privacy Policy line is
 * live: TIMELINE_AUTO_COUNT=on.
 */
const autoCountOpen = () => process.env.TIMELINE_AUTO_COUNT === "on";
/** A listed row's RFE days wait for the page that prints their Privacy Policy sentence: the functions go live before it does. */
const rfeDaysOpen = () => RFE_DAYS_OPEN && process.env.RFE_DAYS_ROWS_OPEN === "on";

/** A typed case number as stored, `undefined` for none, `null` for one that isn't a PERM number. */
function readCase(raw: string | undefined): string | undefined | null {
  const c = (raw ?? "").trim().toUpperCase();
  if (c === "") return undefined;
  return c.length <= 24 && PERM_CASE.test(c) ? c : null;
}

/** The figure dates taken now. Read at each call, as the switches are. */
const openFigureDates = () => figureDates(DENIED_DATES_OPEN, I130_INTERVIEW_OPEN, CONSULATE_STEPS_OPEN, INTERVIEW_SCHEDULED_OPEN);

/**
 * The self-reported fields of a row, every one written so an edit can clear it: the lib's one list (the National Visa
 * Center's steps in it only while their switch is on), and four beside it. Read at each call, so the switch is too.
 */
const fieldKeys = () => [...timelineTextFields(NVC_TIMELINE_OPEN, BIOMETRICS_OUTCOME_OPEN, WORK_DETAILS_OPEN, INTERVIEW_FOR_OPEN, openFigureDates(), INTERVIEW_COVERED_OPEN, undefined, undefined, NOID_OPEN, CONSULATE_OPEN, HELD_STATUS_OPEN, PRIORITY_DATE_OPEN), "premium", "accountEvents", "contacts", "moreRfes", ...(PAPERS_OPEN ? (["papers"] as const) : [])] as const;

/** A row from before reviews existed has no status until `backfillStatus` runs; it was public then, so it reads as approved. */
const statusOf = (r: Doc<"communityTimelines">) => r.status ?? "approved";

/** The row an edit key opens. One key, one row. */
async function rowForKey(ctx: QueryCtx, editKeyHash: string): Promise<Doc<"communityTimelines"> | null> {
  return await ctx.db
    .query("communityTimelines")
    .withIndex("by_editKeyHash", (q) => q.eq("editKeyHash", editKeyHash))
    .first();
}

/** Tell the owner timelines wait: one email a day at most, charged before it's scheduled. */
async function noteWaiting(ctx: MutationCtx): Promise<void> {
  const notice = await checkAndRecordRateLimit(ctx, "admin", "timeline_notice", NOTICE_LIMIT);
  if (notice.allowed) await ctx.scheduler.runAfter(0, internal.communityTimelines.notifyOwner, {});
}

/**
 * Refresh the pages that show these timelines: the board and each office a green card one names, and the form's page for a
 * listed one of a form shared on its own. No page shows an asylum one: its totals are worked out once a week.
 */
async function refreshFor(ctx: MutationCtx, ...rows: Pick<Doc<"communityTimelines">, "category" | "fieldOffice" | "public">[]): Promise<void> {
  const green = rows.filter(isGreenCardTimeline);
  const forms = [...new Set(rows.flatMap((r) => (r.public && isFormTimeline(r.category) ? [r.category] : [])))];
  if (green.length === 0 && forms.length === 0) return;
  const offices = [...new Set(green.flatMap((r) => r.fieldOffice ?? []))];
  await ctx.scheduler.runAfter(0, internal.communityTimelines.refreshPages, { offices, ...(forms.length > 0 ? { forms } : {}) });
}

export const save = internalMutation({
  args: {
    caseNumber: v.optional(v.string()),
    editKeyHash: v.string(),
    ipHash: v.string(),
    input: timelineInput,
    /** When the person ticked the account reader's save box, sent only by a save that carries the tick. */
    readerConsentAt: v.optional(v.number()),
    /** The form that saved says the National Visa Center's steps join a listed row (lib tellsNvcRow). */
    nvcOnRow: v.optional(v.boolean()),
    /** The form that saved says a listed I-751's or N-400's row can name its office (lib tellsFormOffice). */
    officeOnRow: v.optional(v.boolean()),
    /** The form that saved says a listed timeline can be found in the site's search. */
    inSearch: v.optional(v.boolean()),
  },
  returns: saveResult,
  handler: async (ctx, a) => {
    // Cheap shape checks first, before anything is read, charged or written.
    const caseNumber = readCase(a.caseNumber);
    if (caseNumber === null) return { ok: false, message: "That isn't a PERM case number. Leave the box empty if the case has none." };
    if (!HEX64.test(a.editKeyHash) || !HEX64.test(a.ipHash)) return { ok: false, message: "Malformed request." };
    const checked = checkTimeline(a.input, isoToday(), NVC_TIMELINE_OPEN, undefined, undefined, openFigureDates(), NOID_OPEN, CONSULATE_OPEN, HELD_STATUS_OPEN, PRIORITY_DATE_OPEN);
    if (!checked.ok) return { ok: false, message: checked.message };
    const fields = checked.value;
    if (caseNumber !== undefined && fields.category !== undefined && !isPermCategory(fields.category)) {
      const label = ALL_CATEGORIES.find((c) => c.id === fields.category)?.label ?? "That category";
      return { ok: false, message: `${label} has no PERM case. Leave the case number out, or pick the case's category.` };
    }

    const now = Date.now();
    const asylum = fields.category === "asylum";
    const ownForm = isFormTimeline(fields.category);
    // Outside the green card lists: no account update, no row to keep there.
    const apart = asylum || ownForm;
    const existing = await rowForKey(ctx, a.editKeyHash);
    const takesCase = caseNumber !== undefined && existing?.caseNumber !== caseNumber;

    // READ the caps before charging anything, so a refusal here leaves no
    // stamp on the address's limit or the global budget.
    if (takesCase) {
      const onCase = await ctx.db
        .query("communityTimelines")
        .withIndex("by_case_ip", (q) => q.eq("caseNumber", caseNumber).eq("ipHash", a.ipHash))
        .take(PER_CASE_PER_IP);
      if (onCase.length >= PER_CASE_PER_IP) {
        return { ok: false, throttled: true, message: `This case already has ${PER_CASE_PER_IP} timelines from this connection, which is the most one connection can add for a case.` };
      }
    }
    if (!existing && caseNumber === undefined) {
      const bare = await ctx.db
        .query("communityTimelines")
        .withIndex("by_case_ip", (q) => q.eq("caseNumber", undefined).eq("ipHash", a.ipHash))
        .take(NO_CASE_PER_IP);
      if (bare.length >= NO_CASE_PER_IP) {
        return { ok: false, throttled: true, message: `This connection has already added ${NO_CASE_PER_IP} timelines with no case number, which is the most it can add.` };
      }
    }

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "timeline-save", PER_IP);
    if (!perIp.allowed) {
      return { ok: false, throttled: true, message: "That's enough saves for one hour. Try again later." };
    }

    // Every field is written, including the ones the person cleared, so an
    // edit that removes a date really removes it. Patching a field to
    // undefined deletes it, which is exactly what a cleared field means.
    const patch: Record<string, unknown> = { public: fields.public, updatedAt: now };
    for (const k of fieldKeys()) patch[k] = fields[k];
    // Written by every save, so one from a page opened before the sentence leaves the steps off the row again.
    patch.nvcOnRow = a.nvcOnRow === true && tellsNvcRow(fields, NVC_ROW_OPEN) ? true : undefined;
    patch.officeOnRow = a.officeOnRow === true && tellsFormOffice(fields) ? true : undefined;
    patch.inSearch = a.inSearch === true && LISTED_SEARCH_TEXT_LIVE && fields.public && !apart ? true : undefined;
    // The reader's yes, only from a save that carries it; a save without it leaves an earlier one as it was.
    // A timeline apart from the green card ones holds no account update, so it holds no yes to saving them either.
    if (apart) patch.readerConsent = undefined;
    else if (a.readerConsentAt !== undefined) {
      patch.readerConsent = { at: readerConsentTime(a.readerConsentAt, now), version: POLICY_CONSENT_VERSION };
    }

    if (existing) {
      const was = statusOf(existing);
      if (existing.caseNumber !== caseNumber) {
        // DOL's dates belong to the case they were read for.
        Object.assign(patch, {
          caseNumber,
          permFiledOn: undefined,
          permCertifiedOn: undefined,
          permCertifiedSource: undefined,
          permCheckedAt: undefined,
        });
      }
      // A declined timeline that changed gets a second look. An approved one stays up, marked for the owner, unless
      // the edit brings a code nobody has looked at: a typed code is the one thing on a timeline that isn't from a
      // fixed list, so it waits for the owner like a new timeline does.
      const before = new Set(typedCodes(existing.accountEvents as AccountEvent[] | undefined));
      const unseen = typedCodes(fields.accountEvents).some((c) => !before.has(c));
      const back = was === "declined" || (was === "approved" && unseen);
      // One that leaves the lists here (now private, an asylum one, or waiting for a look) keeps nothing of its row.
      patch.listedAt = apart || back || !fields.public ? undefined : rowSince(existing, now);
      if (back) Object.assign(patch, { status: "pending", reviewedAt: undefined, declineReason: undefined, editedAt: undefined });
      else if (was === "approved") patch.editedAt = now;
      await ctx.db.patch(existing._id, patch as Partial<Doc<"communityTimelines">>);
      if (takesCase) await ctx.scheduler.runAfter(0, internal.communityTimelines.verifyCase, { caseNumber });
      if (was !== "pending") await noteWaiting(ctx);
      if (was === "approved" && existing.hiddenAt === undefined) await refreshFor(ctx, existing, fields);
      const status = back ? "pending" : was;
      return {
        ok: true,
        status,
        message: asylum
          ? "Your asylum timeline was updated."
          : status === "approved" || (ownForm && !fields.public) ? "Your timeline was updated." : "Your timeline was updated. It shows on the site once we've checked it.",
      };
    }

    const budget = await checkAndRecordRateLimit(ctx, "all", "timeline-save-global", GLOBAL_BUDGET);
    if (!budget.allowed) {
      return { ok: false, throttled: true, message: "New timelines are paused for today. Try again tomorrow." };
    }
    // An insert carries only the fields that have a value.
    const present = Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined));
    const counts = autoCountOpen() && typedCodes(fields.accountEvents).length === 0;
    await ctx.db.insert("communityTimelines", {
      ...(present as Partial<Doc<"communityTimelines">>),
      ...(caseNumber !== undefined ? { caseNumber } : {}),
      editKeyHash: a.editKeyHash,
      ipHash: a.ipHash,
      public: fields.public,
      status: counts ? "approved" : "pending",
      ...(counts ? { autoApprovedAt: now } : {}),
      createdAt: now,
      updatedAt: now,
    });
    // DOL's PERM dates for the case, read once now; the daily sweep retries
    // a case DOL has not certified yet.
    if (caseNumber !== undefined) await ctx.scheduler.runAfter(0, internal.communityTimelines.verifyCase, { caseNumber });
    if (counts) {
      await refreshFor(ctx, fields);
      return { ok: true, status: "approved" as const, message: asylum ? SAVED_ASYLUM : ownForm ? SAVED_FORM : SAVED_LIVE };
    }
    await noteWaiting(ctx);
    return { ok: true, status: "pending" as const, message: asylum ? SAVED_ASYLUM_WAITING : ownForm ? SAVED_FORM_WAITING : SAVED_WAITING };
  },
});

export const remove = internalMutation({
  args: { caseNumber: v.optional(v.string()), editKeyHash: v.string() },
  returns: saveResult,
  handler: async (ctx, a) => {
    const caseNumber = readCase(a.caseNumber);
    if (caseNumber === null || !HEX64.test(a.editKeyHash)) return { ok: false, message: "Malformed request." };
    const row = await rowForKey(ctx, a.editKeyHash);
    // A case's page removes only that case's timeline.
    if (!row || (caseNumber !== undefined && row.caseNumber !== caseNumber)) {
      return { ok: false, message: caseNumber !== undefined ? "There's no timeline from this browser on this case." : "There's no timeline from this browser." };
    }
    await ctx.db.delete(row._id);
    if (isShown(row)) await refreshFor(ctx, row);
    return { ok: true, message: "Your timeline was removed." };
  },
});

const mineResult = v.union(
  v.null(),
  v.object({
    input: timelineInput,
    caseNumber: v.union(v.string(), v.null()),
    status: statusV,
    permFiledOn: v.union(v.string(), v.null()),
    permCertifiedOn: v.union(v.string(), v.null()),
  }),
);

/**
 * The caller's own row, found by the edit key its browser holds. With a case
 * number (a case's page) it answers only for that case; without one it's the
 * key's row whatever case it names.
 */
export const mine = internalQuery({
  args: { caseNumber: v.optional(v.string()), editKeyHash: v.string() },
  returns: mineResult,
  handler: async (ctx, a) => {
    const caseNumber = readCase(a.caseNumber);
    if (caseNumber === null || !HEX64.test(a.editKeyHash)) return null;
    const row = await rowForKey(ctx, a.editKeyHash);
    if (!row || (caseNumber !== undefined && row.caseNumber !== caseNumber)) return null;
    const input: Record<string, unknown> = { public: row.public };
    for (const k of fieldKeys()) if (row[k] !== undefined) input[k] = row[k];
    if (!NOID_OPEN && row.moreRfes) input.moreRfes = row.moreRfes.map((e) => ({ ...e, notice: undefined }));
    return {
      input: input as Infer<typeof timelineInput>,
      caseNumber: row.caseNumber ?? null,
      status: statusOf(row),
      permFiledOn: row.permFiledOn ?? null,
      permCertifiedOn: row.permCertifiedOn ?? null,
    };
  },
});

/** The legacy milestone kinds, mapped onto the timeline's stops. */
const LEGACY_STOP: Record<string, string> = {
  "i140-filed": "i140FiledOn",
  "i140-approved": "i140ApprovedOn",
  "i485-filed": "i485FiledOn",
  "i485-approved": "greenCardOn",
};

const summaryResult = v.object({
  caseNumber: v.string(),
  timelines: v.number(),
  stops: v.array(v.object({ id: v.string(), label: v.string(), verified: v.boolean(), count: v.number() })),
  /** True when fewer than MIN_CASE_REPORTERS have added dates: every count is then 0. */
  withheld: v.boolean(),
});

/** The three-person floor lives with the pure rules, so the consulate reports read the same number. */
export { MIN_CASE_REPORTERS };

/**
 * What people have reported for ONE case: counts per stop, nothing personal.
 * Legacy single-milestone reports count toward their stop. The counts are exact and move the day someone adds a step:
 * no date is given with them, and none shows under MIN_CASE_REPORTERS people.
 */
export const caseSummary = internalQuery({
  args: { caseNumber: v.string() },
  returns: summaryResult,
  handler: async (ctx, a) => {
    const caseNumber = readCase(a.caseNumber) ?? a.caseNumber.trim().toUpperCase().slice(0, 24);
    const valid = PERM_CASE.test(caseNumber);
    const rows = valid
      ? (await ctx.db
          .query("communityTimelines")
          .withIndex("by_case", (q) => q.eq("caseNumber", caseNumber))
          .take(PER_CASE_READ)).filter(shows)
      : [];
    const legacy = valid
      ? await ctx.db
          .query("caseMilestones")
          .withIndex("by_case", (q) => q.eq("caseNumber", caseNumber))
          .take(PER_CASE_READ)
      : [];
    // People, not rows: one address is one person, whether it saved timelines,
    // older single reports or both. Counting rows let one connection post two
    // timelines and read the real applicant's progress off the counts.
    const reporters = new Set([...rows.map((r) => r.ipHash), ...legacy.map((m) => m.ipHash)]).size;
    const withheld = reporters < MIN_CASE_REPORTERS;
    const stops = CASE_STOPS.filter((s) => !s.verified).map((s) => ({
      id: s.id as string,
      label: s.label as string,
      verified: false,
      count: withheld
        ? 0
        : rows.filter((r) => (r as unknown as Record<string, unknown>)[s.id] !== undefined).length +
          legacy.filter((m) => LEGACY_STOP[m.kind] === s.id).length,
    }));
    return { caseNumber, timelines: withheld ? 0 : rows.length, stops, withheld };
  },
});

/** A stored row as the pure helpers read it. */
function asRecord(r: Doc<"communityTimelines">): TimelineRecord {
  return r as unknown as TimelineRecord;
}

/** The people behind some shared timelines: one connection is one person, however many cases it shared. */
const peopleIn = (rows: readonly Pick<Doc<"communityTimelines">, "ipHash">[]): number => new Set(rows.map((r) => r.ipHash)).size;

/** The rows that name each place (an office, a service center). */
function byPlace<T>(rows: readonly T[], placeOf: (row: T) => string | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const place = placeOf(r);
    if (place) out.set(place, [...(out.get(place) ?? []), r]);
  }
  return out;
}

/** Approved and not hidden, a legacy row counting as approved. The one gate on every public read. */
const shows = (r: Doc<"communityTimelines">) => isShown({ status: statusOf(r), hiddenAt: r.hiddenAt });

/** A shown green card timeline: what the public lists, their counts and the merged export hold. Asylum is in none. */
const showsGreenCard = (r: Doc<"communityTimelines">) => shows(r) && isGreenCardTimeline(r);

/** A shown timeline its author chose to list. */
const listed = (r: Doc<"communityTimelines">) => r.public && isGreenCardTimeline(r);

/** Whether a list may show the timeline today: shown, listed by its author, and not waiting for its first month to end. */
const listable = (r: Doc<"communityTimelines">) => shows(r) && listed(r) && !waitsForMonth(asRecord(r));

/**
 * `listedAt` for every write that changes a timeline's dates, from the row as it stood before: one a list was showing
 * keeps its row, whatever is added. One still waiting stays so, a corrected date or not, and one that was private,
 * hidden or not yet looked at starts over: it had no row to keep.
 */
const rowSince = (before: Doc<"communityTimelines">, now: number): number | undefined =>
  listable(before) ? (before.listedAt ?? now) : undefined;

const countV = v.object({ id: v.string(), label: v.string(), count: v.number() });
const updatesV = v.union(v.null(), v.object({ count: v.number(), codes: v.array(v.string()), lastDay: v.union(v.number(), v.null()) }));
const contactsV = v.union(v.null(), v.object({ count: v.number(), kinds: v.array(v.string()) }));
const h4V = v.union(
  v.null(),
  v.object({ extensionDays: v.union(v.number(), v.null()), workPermitDays: v.union(v.number(), v.null()), together: v.boolean() }),
);
const codeTallyV = v.array(v.object({ code: v.string(), timelines: v.number(), listed: v.boolean() }));
const rfeDaysV = { issuedDay: v.union(v.number(), v.null()), answeredDay: v.union(v.number(), v.null()) };
const noticeV = v.optional(v.string());
const rowRfeV = v.object({ notice: noticeV, form: v.string(), outcome: v.union(v.string(), v.null()), ...rfeDaysV });
const boardRowV = v.object({
  filedMonth: v.union(v.string(), v.null()),
  category: v.union(v.string(), v.null()),
  country: v.union(v.string(), v.null()),
  route: v.union(v.string(), v.null()),
  applicant: v.union(v.string(), v.null()),
  interview: v.union(v.string(), v.null()),
  covered: v.union(v.string(), v.null()),
  contacts: contactsV,
  h4: h4V,
  premium: v.union(v.boolean(), v.null()),
  start: v.optional(v.union(v.null(), v.object({ id: v.string(), month: v.union(v.string(), v.null()) }))),
  stops: v.array(
    v.object({
      id: v.string(),
      day: v.union(v.number(), v.null()),
      fromStart: v.optional(v.union(v.number(), v.null())),
      month: v.union(v.string(), v.null()),
    }),
  ),
  permVerified: v.boolean(),
  rfe: v.union(v.null(), rowRfeV),
  rfes: v.array(rowRfeV),
  office: v.union(v.string(), v.null()),
  center: v.union(v.string(), v.null()),
  consulate: v.optional(v.string()),
  updates: updatesV,
});

/**
 * The public list, read one way by the board and by the search: who is in it, whether it's open, and its rows, which
 * name an office, a service center or a consulate only once enough of the list does.
 */
async function publicList(ctx: QueryCtx) {
  // NEWEST first. `take` in creation order keeps the OLDEST 5,000, so past
  // that every new timeline would vanish from the counts and the board.
  // Past the cap the page says the
  // figures cover the newest SCAN_CAP.
  const scanned = await ctx.db.query("communityTimelines").order("desc").take(SCAN_CAP);
  const all = scanned.filter(showsGreenCard);
  const shared = all.filter(listed);
  const ready = shared.filter(listable);
  // A list opens by the people in it, never its rows: one person may share several cases.
  const open = peopleIn(ready) >= BOARD_OPENS_AT;
  const readyAt = byPlace(ready, (r) => r.fieldOffice);
  const officeOpen = (code: string | undefined) => code !== undefined && peopleIn(readyAt.get(code) ?? []) >= OFFICE_LIST_OPENS_AT;
  // A center is named on a row by the office's rule: once enough listed timelines name it.
  const perCenter = byPlace(ready, (r) => r.i485Center);
  const centerNamed = (code: string | undefined) => code !== undefined && peopleIn(perCenter.get(code) ?? []) >= OFFICE_LIST_OPENS_AT;
  // And a consulate once CONSULATE_NAMED_AT people's timelines on this list name it, as the Privacy Policy promises.
  const perConsulate = byPlace(ready, (r) => (CONSULATE_OPEN && r.route === "consular" ? r.consulate : undefined));
  const consulateNamed = (slug: string | undefined) => slug !== undefined && peopleIn(perConsulate.get(slug) ?? []) >= CONSULATE_NAMED_AT;
  const onList = open ? ready.sort((x, y) => y._creationTime - x._creationTime).slice(0, BOARD_ROWS) : [];
  const rowsOf = (list: typeof onList) =>
    inListOrder(list.map((r) => toBoardRow(asRecord(r), officeOpen(r.fieldOffice), centerNamed(r.i485Center), undefined, openFigureDates(), rfeDaysOpen(), NVC_ROW_OPEN, NOID_OPEN, consulateNamed(r.consulate))));
  return { scanned, all, shared, open, officeOpen, onList, rowsOf };
}

/**
 * The public list's rows for the master search: only timelines whose authors were told it holds them, and none until
 * BOARD_OPENS_AT people's are there, the list's own rule.
 */
export const listedForSearch = internalQuery({
  args: {},
  returns: v.array(boardRowV),
  handler: async (ctx) => {
    const { onList, rowsOf } = await publicList(ctx);
    const told = onList.filter((r) => r.inSearch === true);
    return peopleIn(told) >= BOARD_OPENS_AT ? rowsOf(told) : [];
  },
});

/**
 * The public board. PUBLIC on purpose: it returns only what the page prints.
 * No case number, no employer, no exact PERM date, no hash leaves this query.
 * Only approved timelines count. Medians use every one of them (the form says
 * so before saving); the listed rows are only the ones whose owners ticked
 * "show on the board", and only once there are enough of them that no single
 * row stands out. A row names its USCIS office only when that office's own
 * list is open.
 */
const recentV = v.object({
  from: v.string(),
  through: v.string(),
  steps: v.array(v.object({ id: v.string(), label: v.string(), count: v.union(v.number(), v.null()) })),
});

export const board = query({
  /** `today` is ignored: the week ends on the server's Eastern day. It stays so a page's cache key changes each day. */
  args: { today: v.optional(v.string()) },
  returns: v.object({
    total: v.number(),
    shared: v.number(),
    /** The scan stopped at SCAN_CAP: figures cover the newest SCAN_CAP timelines only. */
    scanCapped: v.boolean(),
    scanCap: v.number(),
    opensAt: v.number(),
    open: v.boolean(),
    rfe: v.object({
      total: v.number(),
      byForm: v.array(countV),
      byReason: v.array(countV),
      byOutcome: v.array(countV),
    }),
    rows: v.array(boardRowV),
    /** The offices whose own lists are open, with how many shared timelines each has. */
    offices: v.array(v.object({ code: v.string(), shared: v.number() })),
    /** The account codes timelines report, each once METRIC_MIN_N timelines do. */
    codes: codeTallyV,
    /** After each kind of contact: who got a card and how soon (lib `contactOutcomes`). */
    contacts: v.array(
      v.object({ kind: v.string(), label: v.string(), reported: v.number(), withCard: v.number(), medianToCard: v.union(v.number(), v.null()), waiting: v.number() }),
    ),
    /** Kept for pages served before Dec 27 2026: the summary now counts it over every source (scripts/lib_reported_summary.py interview_share). */
    interviews: v.union(v.null(), v.object({ answered: v.number(), waived: v.number() })),
    /** Of the held interviews that say who they were for, how many saw a whole family (lib `familyInterviewShare`). */
    familyInterviews: v.optional(v.object({ answered: v.number(), family: v.number() })),
    /** Timelines that say one interview covered the I-130 and the I-485 (lib `coveredInterviews`). */
    coveredInterviews: v.optional(v.number()),
    /** Of the I-485s that say how biometrics went, how many were reused or waived (lib `biometricsShare`). */
    biometrics: v.optional(v.object({ answered: v.number(), reused: v.number(), waived: v.number() })),
    /** After a third FTA0 on the I-485: who got a card, who is still waiting (lib `thirdFta0`). */
    thirdFta0: v.object({
      reported: v.number(),
      withCard: v.number(),
      medianToCard: v.union(v.number(), v.null()),
      waiting: v.number(),
    }),
    waiting: v.object({
      open: v.boolean(),
      byStage: v.array(v.object({ id: v.string(), label: v.string(), count: v.number() })),
      lines: v.array(
        v.object({
          category: v.string(),
          country: v.string(),
          counts: v.array(v.union(v.number(), v.null())),
          total: v.number(),
        }),
      ),
      unlisted: v.number(),
    }),
    /** Approvals reported in the week through `today` (lib `recentApprovals`), whatever day was passed. */
    recent: v.union(v.null(), recentV),
  }),
  handler: async (ctx) => {
    const { scanned, all, shared, open, officeOpen, onList, rowsOf } = await publicList(ctx);
    const records = all.map(asRecord);
    const perOffice = byPlace(shared, (r) => r.fieldOffice);
    const rows = rowsOf(onList);
    // What the counts read (countApart): the rows above one by one, every other timeline by fives.
    const said = onList.map((r) => asListed(asRecord(r)));
    const rest = all.filter((r) => !onList.includes(r)).map(asRecord);
    return {
      total: all.length,
      shared: shared.length,
      scanCapped: scanned.length >= SCAN_CAP,
      scanCap: SCAN_CAP,
      opensAt: BOARD_OPENS_AT,
      open,
      rfe: summarizeRfes(said, rest),
      rows,
      offices: [...perOffice.entries()]
        .filter(([code]) => officeOpen(code))
        .map(([code, rows]) => ({ code, shared: rows.length }))
        .sort((x, y) => y.shared - x.shared || x.code.localeCompare(y.code)),
      codes: tallyCodes(said, rest),
      thirdFta0: thirdFta0(said, undefined, rest),
      contacts: contactOutcomes(said, undefined, rest),
      // Like every figure on the page, the interview share leaves the query only past the median's floor.
      interviews: ((x) => (x.answered >= METRIC_MIN_N ? x : null))(countApart(interviewShare, said, rest)),
      ...((x) => (INTERVIEW_FOR_OPEN && x.answered >= METRIC_MIN_N ? { familyInterviews: x } : {}))(countApart(familyInterviewShare, said, rest)),
      ...((n) => (INTERVIEW_COVERED_OPEN && n >= METRIC_MIN_N ? { coveredInterviews: n } : {}))(countApart((x) => ({ n: coveredInterviews(x) }), said, rest).n),
      ...((x) => (BIOMETRICS_OUTCOME_OPEN && x.answered >= METRIC_MIN_N ? { biometrics: x } : {}))(countApart(biometricsShare, said, rest)),
      waiting: whoIsWaiting(said, rest),
      // One week, ending on one day this server works out: two weeks a day apart, asked for together, would date the
      // approval between them by the difference.
      recent: recentApprovals(records, easternDay(Date.now())),
    };
  },
});

const officeRowV = v.object({
  filedMonth: v.union(v.string(), v.null()),
  category: v.union(v.string(), v.null()),
  country: v.union(v.string(), v.null()),
  applicant: v.union(v.string(), v.null()),
  interview: v.union(v.string(), v.null()),
  covered: v.union(v.string(), v.null()),
  contacts: contactsV,
  h4: h4V,
  stops: v.array(v.object({ id: v.string(), day: v.union(v.number(), v.null()), month: v.union(v.string(), v.null()) })),
  figures: v.array(v.object({ id: v.string(), day: v.number() })),
  rfe: v.union(v.null(), v.object({ notice: noticeV, outcome: v.union(v.string(), v.null()), ...rfeDaysV })),
  updates: updatesV,
});

/**
 * One USCIS office's timelines, for its page. PUBLIC on purpose, and held to
 * the board's rules: approved rows only, no case number, employer, hash or
 * exact date. The list opens at OFFICE_LIST_OPENS_AT shared timelines. The
 * office's step figures are the server's summary (scripts/lib_reported_summary.py),
 * which counts these timelines with every other source. An office this site has
 * no page for reads empty.
 */
export const office = query({
  args: { office: v.string() },
  returns: v.object({
    total: v.number(),
    shared: v.number(),
    opensAt: v.number(),
    open: v.boolean(),
    /** The read stopped at its bound: figures cover the newest timelines only. */
    capped: v.boolean(),
    rows: v.array(officeRowV),
    /** The account codes this office's timelines report, each once METRIC_MIN_N timelines do. */
    codes: codeTallyV,
  }),
  handler: async (ctx, a) => {
    const known = a.office.length <= 8 && officeByCode(a.office) !== undefined;
    const read = known
      ? await ctx.db
          .query("communityTimelines")
          .withIndex("by_fieldOffice", (q) => q.eq("fieldOffice", a.office))
          .order("desc")
          .take(PER_OFFICE_READ)
      : [];
    const all = read.filter(showsGreenCard);
    const shared = all.filter(listed);
    const ready = shared.filter(listable);
    const open = peopleIn(ready) >= OFFICE_LIST_OPENS_AT;
    const onList = open ? ready.sort((x, y) => y._creationTime - x._creationTime).slice(0, OFFICE_ROWS) : [];
    return {
      total: all.length,
      shared: shared.length,
      opensAt: OFFICE_LIST_OPENS_AT,
      open,
      capped: read.length >= PER_OFFICE_READ,
      codes: tallyCodes(onList.map((r) => asListed(asRecord(r))), all.filter((r) => !onList.includes(r)).map(asRecord)),
      rows: inListOrder(onList.map((r) => toOfficeRow(asRecord(r), undefined, openFigureDates(), rfeDaysOpen(), NOID_OPEN))),
    };
  },
});

/** The dates and categories of one shown timeline, for the merged list of reported cases. No case number, no hash. */
const mergeRowV = v.object({
  id: v.string(),
  /** Whether the person chose to list it: a private one only stops a repeat, and none of its dates show. */
  public: v.boolean(),
  updatedAt: v.number(),
  category: v.optional(v.string()),
  country: v.optional(v.string()),
  route: v.optional(v.string()),
  premium: v.optional(v.boolean()),
  premiumOn: v.optional(v.string()),
  i140Center: v.optional(v.string()),
  fieldOffice: v.optional(v.string()),
  /** The consulate that has the case, for that consulate's own figures and nothing else (FIGURE_FIELDS in scripts/lib_reported_cases.py). */
  consulate: v.optional(v.string()),
  /** The status held while waiting, for its totals and nothing else (the same FIGURE_FIELDS), on one timeline a person. */
  heldStatus: v.optional(v.string()),
  /** The priority date's month, for the totals by priority date and nothing else (the same FIGURE_FIELDS), on one timeline a person. */
  priorityMonth: v.optional(v.string()),
  permFiledOn: v.optional(v.string()),
  permCertifiedOn: v.optional(v.string()),
  i130FiledOn: v.optional(v.string()),
  i130ApprovedOn: v.optional(v.string()),
  i140FiledOn: v.optional(v.string()),
  i140ApprovedOn: v.optional(v.string()),
  i485FiledOn: v.optional(v.string()),
  biometricsOn: v.optional(v.string()),
  eadOn: v.optional(v.string()),
  apOn: v.optional(v.string()),
  officeMovedOn: v.optional(v.string()),
  interviewOn: v.optional(v.string()),
  /** Held or waived, for how many green cards came without one (scripts/lib_reported_summary.py interview_share). */
  interview: v.optional(v.string()),
  greenCardOn: v.optional(v.string()),
  cardArrivedOn: v.optional(v.string()),
  /** Which it was, when the person said, and how a notice of intent to deny ended: those are counted apart (NOID_OPEN). */
  rfeNotice: v.optional(v.string()),
  rfeOutcome: v.optional(v.string()),
  rfeForm: v.optional(v.string()),
  rfeIssuedOn: v.optional(v.string()),
  rfeRespondedOn: v.optional(v.string()),
  /** RFEs after the first: each one's form and dates, never its reason (the summary times each RFE, D7). */
  moreRfes: v.optional(
    v.array(v.object({ notice: v.optional(v.string()), outcome: v.optional(v.string()), form: v.string(), issuedOn: v.optional(v.string()), respondedOn: v.optional(v.string()) })),
  ),
  /** A spouse's H-4 papers, and how the work permit went in as `h4EadRoute` resolves it (none when nothing says). */
  h4FiledOn: v.optional(v.string()),
  h4ApprovedOn: v.optional(v.string()),
  h4EadFiledOn: v.optional(v.string()),
  h4EadApprovedOn: v.optional(v.string()),
  h4EadRoute: v.optional(v.union(v.literal("with-i539"), v.literal("alone"))),
  /** The Supplement J's approval, and the papers beside the case (lib PAPER_KINDS), sent only while PAPERS_OPEN is on. */
  i485jApprovedOn: v.optional(v.string()),
  papers: v.optional(
    v.array(
      v.object({ kind: v.string(), filedOn: v.optional(v.string()), decidedOn: v.optional(v.string()), cardOn: v.optional(v.string()), premium: v.optional(v.boolean()) }),
    ),
  ),
  /**
   * A consular timeline's National Visa Center days the consular figures time (the summary's `nvc_case`,
   * `ds260_submitted` and `nvc_complete`), and the welcome letter's and the fees', which help tell two reports of one
   * case; sent only while NVC_TIMELINE_OPEN is on. The case's day is the welcome letter's when only that was given.
   */
  nvcReceivedOn: v.optional(v.string()),
  nvcWelcomeLetterOn: v.optional(v.string()),
  nvcFeesPaidOn: v.optional(v.string()),
  ds260SubmittedOn: v.optional(v.string()),
  nvcDocumentarilyCompleteOn: v.optional(v.string()),
  /** FIGURE_DATES, each sent only while its switch is on. */
  i140DeniedOn: v.optional(v.string()),
  i485DeniedOn: v.optional(v.string()),
  i130InterviewOn: v.optional(v.string()),
  interviewScheduledOn: v.optional(v.string()),
  consularAdminProcessingOn: v.optional(v.string()),
  holdReason: v.optional(v.string()),
  consularDocumentsSentOn: v.optional(v.string()),
  passportReturnedOn: v.optional(v.string()),
  usEntryOn: v.optional(v.string()),
  /**
   * The account updates listed with a code (form, code, day), for the account codes' figures in the server's summary.
   * Always sent, empty when none, so the builder can tell this export from an older one.
   */
  accountEvents: v.optional(v.array(v.object({ on: v.string(), form: v.optional(v.string()), code: v.string() }))),
});

/** What the export says of a notice: which kind it was, and how it ended only for one of intent to deny. Nothing while NOID_OPEN is off. */
const sentNotice = <T>(e: { notice?: string; outcome?: string }, as: (notice: string, outcome: string | undefined) => T): T | Record<string, never> =>
  NOID_OPEN && e.notice ? as(e.notice, e.notice === "noid" ? e.outcome : undefined) : {};

/**
 * Every shown timeline's dates, for scripts/build_reported_cases.py (GET /reported-export, the server's secret).
 * Internal, and narrower than any page's read: dates, categories, offices, how the interview went and coded account
 * updates only. The server's summary (scripts/lib_reported_summary.py) works out every figure from them; nothing here
 * counts. A status held and a priority date, promised only in totals over at least five people, are each on one timeline for each connection, since the server
 * can't tell people apart.
 */
export const exportForMerge = internalQuery({
  args: {},
  returns: v.array(mergeRowV),
  handler: async (ctx) => {
    const rows = (await ctx.db.query("communityTimelines").order("desc").take(SCAN_CAP)).filter(showsGreenCard);
    const once = (open: boolean, field: "heldStatus" | "priorityDate") => new Set(open ? onePerPerson(rows.filter((r) => r[field] !== undefined), DATE_FIELDS).map((r) => r._id) : []);
    const [saysStatus, saysPriority] = [once(HELD_STATUS_OPEN, "heldStatus"), once(PRIORITY_DATE_OPEN, "priorityDate")];
    return rows.map((r) => ({
      id: r._id,
      public: listed(r),
      updatedAt: r.updatedAt,
      category: r.category,
      country: r.country,
      route: r.route,
      premium: r.premium,
      premiumOn: r.premiumOn,
      i140Center: r.i140Center,
      fieldOffice: r.fieldOffice,
      ...(CONSULATE_OPEN && r.route === "consular" && r.consulate ? { consulate: r.consulate } : {}),
      ...(saysStatus.has(r._id) ? { heldStatus: r.heldStatus } : {}),
      ...(saysPriority.has(r._id) ? { priorityMonth: r.priorityDate?.slice(0, 7) } : {}),
      permFiledOn: r.permFiledOn,
      permCertifiedOn: r.permCertifiedOn,
      i130FiledOn: r.i130FiledOn,
      i130ApprovedOn: r.i130ApprovedOn,
      i140FiledOn: r.i140FiledOn,
      i140ApprovedOn: r.i140ApprovedOn,
      i485FiledOn: r.i485FiledOn,
      biometricsOn: r.biometricsOn,
      eadOn: r.eadOn,
      apOn: r.apOn,
      officeMovedOn: r.officeMovedOn,
      interviewOn: r.interviewOn,
      interview: r.interview,
      greenCardOn: r.greenCardOn,
      cardArrivedOn: r.cardArrivedOn,
      rfeForm: r.rfeForm,
      rfeIssuedOn: r.rfeIssuedOn,
      rfeRespondedOn: r.rfeRespondedOn,
      ...sentNotice({ notice: r.rfeNotice, outcome: r.rfeOutcome }, (n, end) => ({ rfeNotice: n, rfeOutcome: end })),
      moreRfes: r.moreRfes?.map((e) => ({ form: e.form, issuedOn: e.issuedOn, respondedOn: e.respondedOn, ...sentNotice(e, (notice, outcome) => ({ notice, outcome })) })),
      h4FiledOn: r.h4FiledOn,
      h4ApprovedOn: r.h4ApprovedOn,
      h4EadFiledOn: r.h4EadFiledOn,
      h4EadApprovedOn: r.h4EadApprovedOn,
      h4EadRoute: h4EadRoute(r) ?? undefined,
      i485jApprovedOn: r.i485jApprovedOn,
      papers: PAPERS_OPEN ? r.papers : undefined,
      ...(NVC_TIMELINE_OPEN && r.route === "consular"
        ? {
            nvcReceivedOn: r.nvcReceivedOn ?? r.nvcWelcomeLetterOn,
            nvcWelcomeLetterOn: r.nvcWelcomeLetterOn,
            nvcFeesPaidOn: r.nvcFeesPaidOn,
            ds260SubmittedOn: r.ds260SubmittedOn,
            nvcDocumentarilyCompleteOn: r.nvcDocumentarilyCompleteOn,
          }
        : {}),
      ...(DENIED_DATES_OPEN ? { i140DeniedOn: r.i140DeniedOn, i485DeniedOn: r.i485DeniedOn } : {}),
      ...(I130_INTERVIEW_OPEN ? { i130InterviewOn: r.i130InterviewOn } : {}),
      // For how much notice people get, and no other figure (scripts/lib_reported_cases.py FIGURE_FIELDS).
      ...(INTERVIEW_SCHEDULED_OPEN ? { interviewScheduledOn: r.interviewScheduledOn } : {}),
      ...(CONSULATE_STEPS_OPEN && r.route === "consular"
        ? {
            consularAdminProcessingOn: r.consularAdminProcessingOn,
            holdReason: r.holdReason,
            consularDocumentsSentOn: r.consularDocumentsSentOn,
            passportReturnedOn: r.passportReturnedOn,
            usEntryOn: r.usEntryOn,
          }
        : {}),
      accountEvents: (r.accountEvents ?? []).flatMap((e) => (e.code ? [{ on: e.on, form: e.form, code: e.code }] : [])),
    }));
  },
});

const workDetailsRowV = v.object({
  category: v.union(v.literal("eb2-niw"), v.literal("eb1")),
  workField: v.optional(v.string()),
  workSector: v.optional(v.string()),
  filedBy: v.optional(v.string()),
  applicant: v.optional(v.string()),
  i140Approved: v.boolean(),
  greenCard: v.boolean(),
  i140RfeDenied: v.boolean(),
});

/**
 * The NIW and EB-1 details of every shown timeline that gave one, for the totals in the server's summary
 * (scripts/lib_reported_summary.py detail_view, through GET /reported-export). Internal, and kept apart from
 * `exportForMerge`: a row holds the category, the details, whose case it is and how the I-140 ended, never a date, an id
 * or a case number (lib `workDetailsRow`), and the rows are sorted by those values, so none lines up with a dated row.
 */
export const exportDetails = internalQuery({
  args: {},
  returns: v.array(workDetailsRowV),
  handler: async (ctx) => {
    if (!WORK_DETAILS_OPEN) return [];
    const rows = await ctx.db.query("communityTimelines").order("desc").take(SCAN_CAP);
    return rows
      .filter(shows)
      .flatMap((r) => workDetailsRow(asRecord(r)) ?? [])
      .map((r) => ({ row: r, key: JSON.stringify(r) }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((x) => x.row);
  },
});

/**
 * Every counted asylum timeline, for the totals the server works out (scripts/lib_reported_summary.py asylum_view, through
 * GET /reported-export). Internal, and a list of its own: `exportForMerge` holds none, so no asylum timeline enters the
 * merged cases that the search, the lists, the downloads and the API read. A row holds day counts, never a date, and a mark
 * for each fact it gives.
 */
export const exportAsylum = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      person: v.number(),
      heldBy: v.array(v.number()),
      factMarks: v.object({
        filedToFingerprints: v.optional(v.array(v.string())),
        filedToInterview: v.optional(v.array(v.string())),
        interviewToDecision: v.optional(v.array(v.string())),
        filedToDecision: v.optional(v.array(v.string())),
        office: v.optional(v.array(v.string())),
        outcome: v.optional(v.array(v.string())),
      }),
      office: v.optional(v.string()),
      outcome: v.optional(v.union(v.literal("granted"), v.literal("referred"), v.literal("denied"))),
      filedToFingerprints: v.optional(v.number()),
      filedToInterview: v.optional(v.number()),
      interviewToDecision: v.optional(v.number()),
      filedToDecision: v.optional(v.number()),
    }),
  ),
  handler: async (ctx) => {
    if (!ASYLUM_TIMELINES_OPEN) return [];
    const rows = await ctx.db.query("communityTimelines").order("desc").take(SCAN_CAP);
    // Saved asylum cases that count (caseFigures.ts) join the same totals, under the same floors, and a case told both ways
    // counts once.
    const shared = await Promise.all(
      rows
        .filter((r) => shows(r) && r.category === "asylum")
        .map(async (r) => ({ ...r, factMarks: await asylumFactMarks(r._id, r) })),
    );
    return asylumTotalsRows(asylumCasesOnce(shared, await countedAsylumCases(ctx)));
  },
});

/** A form shared on its own, by its entry's id. */
const formId = v.union(...FORM_TIMELINES.map((f) => v.literal(f.id)));

/**
 * The listed timelines of one form shared on its own, for its page; named for the first two, since the live site calls it so.
 * PUBLIC on purpose: a row is days from filing (lib `toFormRow`), never a date, a month, an id or an order that says when
 * one was saved. It names an office, or says a case is a first request or a renewal, only once ROW_NAMES_AT people with a
 * row on this list say the same, each told by the form that it could (an office's by `officeOnRow`). A country never leaves here.
 * The list opens at BOARD_OPENS_AT people with a row to show; until then it says only that it isn't open.
 */
export const afterCard = query({
  args: { form: formId },
  returns: v.object({
    open: v.boolean(),
    rows: v.array(
      v.object({
        steps: v.array(v.object({ id: v.string(), day: v.number() })),
        office: v.optional(v.string()),
        round: v.optional(v.union(...FORM_ASKS.afterRound.choices.map((r) => v.literal(r.id)))),
      }),
    ),
  }),
  handler: async (ctx, a) => {
    if (!formTimeline(a.form)?.open()) return { open: false, rows: [] };
    const read = await ctx.db.query("communityTimelines").withIndex("by_category", (q) => q.eq("category", a.form)).order("desc").take(PER_OFFICE_READ);
    const ready = read.filter((r) => shows(r) && r.public && toFormRow(asRecord(r)) !== null);
    if (peopleIn(ready) < BOARD_OPENS_AT) return { open: false, rows: [] };
    /** What a row gives, once enough people's rows give the same. */
    const saidByEnough = <T extends string>(of: (r: Doc<"communityTimelines">) => T | undefined) => {
      const same = byPlace(ready, of);
      return (r: Doc<"communityTimelines">) => (peopleIn(same.get(of(r) ?? "") ?? []) >= ROW_NAMES_AT ? of(r) : undefined);
    };
    const office = saidByEnough((r) => (r.officeOnRow === true && tellsFormOffice(r) ? r.afterOffice : undefined));
    const round = saidByEnough((r) => r.afterRound);
    return { open: true, rows: inFormOrder(ready.slice(0, OFFICE_ROWS).flatMap((r) => toFormRow(asRecord(r), undefined, { office: office(r), round: round(r) }) ?? [])) };
  },
});

/** Each connection's one timeline of these: the one that holds the most of `dates`, then the newest. */
function onePerPerson(rows: readonly Doc<"communityTimelines">[], dates: readonly { id: keyof Doc<"communityTimelines"> }[]): Doc<"communityTimelines">[] {
  const days = (r: Doc<"communityTimelines">) => dates.filter((d) => r[d.id] !== undefined).length;
  const kept = new Map<string, Doc<"communityTimelines">>();
  for (const r of rows) {
    const held = kept.get(r.ipHash);
    if (!held || days(r) > days(held) || (days(r) === days(held) && r.updatedAt > held.updatedAt)) kept.set(r.ipHash, r);
  }
  return [...kept.values()];
}

/**
 * Every counted timeline of a form shared on its own, for that form's totals on the server
 * (scripts/build_reported_cases.py form_record, through GET /reported-export). Internal, and a list of its own, so
 * none is ever among the green card timelines `exportForMerge` sends. The days, a TPS or DACA case's first time or renewal, and
 * a TPS case's country: no office, and nothing else about who.
 * One for each connection, as `peopleIn` counts people: the policy promises totals from at least five people, and the
 * server, which can't tell people apart, counts what it's sent. None from a connection whose green card timeline lists the
 * same form, filed and decided, among its papers: `exportForMerge` sends that one. A TPS work permit listed there is left out the
 * same way, and the rest of that TPS case is sent.
 */
export const exportForms = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      id: v.string(),
      form: formId,
      updatedAt: v.number(),
      filedOn: v.optional(v.string()),
      biometricsOn: v.optional(v.string()),
      rfeOn: v.optional(v.string()),
      interviewOn: v.optional(v.string()),
      permitFiledOn: v.optional(v.string()),
      permitApprovedOn: v.optional(v.string()),
      approvedOn: v.optional(v.string()),
      deniedOn: v.optional(v.string()),
      oathOn: v.optional(v.string()),
      round: v.optional(v.string()),
      country: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const forms = openForms();
    if (forms.length === 0) return [];
    const read = (await ctx.db.query("communityTimelines").order("desc").take(SCAN_CAP)).filter(shows);
    const besideCard = new Set(read.flatMap((r) => (r.papers ?? []).flatMap((p) => (p.filedOn && p.decidedOn ? [`${paperSlot(p.kind)} ${r.ipHash}`] : []))));
    const rows = [];
    for (const { id: form } of forms) {
      for (const r of onePerPerson(read.filter((x) => x.category === form && !besideCard.has(`${form} ${x.ipHash}`)), FORM_DATES)) {
        const permitBesideCard = form === "tps" && besideCard.has(`ead-tps ${r.ipHash}`);
        rows.push({
          id: r._id as string,
          form,
          updatedAt: r.updatedAt,
          filedOn: r.afterFiledOn,
          biometricsOn: r.afterBiometricsOn,
          rfeOn: r.afterRfeOn,
          interviewOn: r.afterInterviewOn,
          ...(permitBesideCard ? {} : { permitFiledOn: r.afterPermitFiledOn, permitApprovedOn: r.afterPermitApprovedOn }),
          approvedOn: r.afterApprovedOn,
          deniedOn: r.afterDeniedOn,
          oathOn: r.afterOathOn,
          round: r.afterRound,
          country: r.afterCountry,
        });
      }
    }
    return rows;
  },
});

/** Write DOL's PERM dates onto every row for a case. The only writer of `perm*`. */
export const setPermHalf = internalMutation({
  args: {
    caseNumber: v.string(),
    permFiledOn: v.union(v.string(), v.null()),
    permCertifiedOn: v.union(v.string(), v.null()),
    source: v.union(v.literal("disclosure"), v.literal("observed"), v.null()),
  },
  returns: v.number(),
  handler: async (ctx, a) => {
    const rows = await ctx.db
      .query("communityTimelines")
      .withIndex("by_case", (q) => q.eq("caseNumber", a.caseNumber))
      .take(PER_CASE_READ);
    const now = Date.now();
    for (const r of rows) {
      await ctx.db.patch(r._id, {
        // A read soon after a save (`updatedAt`) is part of it: a PERM filed this month still waits.
        ...(now - r.updatedAt >= MS_PER_HOUR ? { listedAt: rowSince(r, now) } : {}),
        permFiledOn: a.permFiledOn ?? undefined,
        permCertifiedOn: a.permCertifiedOn ?? undefined,
        permCertifiedSource: a.source ?? undefined,
        permCheckedAt: now,
      });
    }
    return rows.length;
  },
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Read DOL's record for one case from the public-data database (SELECT only, see
 * lib/publicMirror.ts) and write the PERM half.
 *
 * Filing date: the live status table, else the disclosure file. Certification
 * date: the disclosure file when DOL has published the decision (a real
 * decision date), else the day our own sweep first saw the case certified
 * (`observed`, which can trail DOL by a day), and only while DOL's current
 * status still reads CERTIFIED. A case that is not certified gets no date.
 */
async function verifyOne(ctx: ActionCtx, c: string): Promise<void> {
  let live: Record<string, unknown> | undefined;
  let published: Record<string, unknown> | undefined;
  let observed: Record<string, unknown> | undefined;
  try {
    const [l, p, o] = await mirrorQuery([
      { sql: "SELECT filing_date, current_status FROM perm_case_status WHERE case_number = ?", args: [c] },
      {
        sql: "SELECT received_date, decision_date FROM perm_cases WHERE case_number = ? AND status = 'certified'",
        args: [c],
      },
      {
        sql: "SELECT MIN(changed_at) AS at FROM perm_case_events WHERE case_number = ? AND to_status LIKE 'CERTIFIED%'",
        args: [c],
      },
    ]);
    live = l?.[0];
    published = p?.[0];
    observed = o?.[0];
  } catch (e) {
    // Leave the row unverified; the daily sweep asks again.
    console.warn("[communityTimelines.verify] mirror read failed", String(e));
    return;
  }
  await ctx.runMutation(internal.communityTimelines.setPermHalf, { caseNumber: c, ...permHalfFrom(live, published, observed) });
}

/**
 * A report's DOL half from the three reads: the filing day from the live service or the disclosure file, and the
 * certification day from the file, else the day the sweep first saw the case certified. That sighting is stored in
 * milliseconds and counts by its Eastern day, like every day key: a certification seen at 9 PM Eastern was dated the
 * next day by its UTC day.
 */
export function permHalfFrom(
  live: Record<string, unknown> | undefined,
  published: Record<string, unknown> | undefined,
  observed: Record<string, unknown> | undefined,
): { permFiledOn: string | null; permCertifiedOn: string | null; source: "disclosure" | "observed" | null } {
  const str = (x: unknown) => (typeof x === "string" && ISO_DATE.test(x.slice(0, 10)) ? x.slice(0, 10) : null);
  const filed = str(live?.filing_date) || str(published?.received_date);
  const status = typeof live?.current_status === "string" ? live.current_status.toUpperCase() : "";
  let certified: string | null = str(published?.decision_date);
  let source: "disclosure" | "observed" | null = certified ? "disclosure" : null;
  if (!certified && status.startsWith("CERTIFIED")) {
    const at = Number(observed?.at);
    if (Number.isFinite(at) && at > 0) {
      certified = easternDay(at);
      source = "observed";
    }
  }
  return { permFiledOn: filed, permCertifiedOn: certified, source };
}

export const verifyCase = internalAction({
  args: { caseNumber: v.string() },
  returns: v.null(),
  handler: async (ctx, a): Promise<null> => {
    await verifyOne(ctx, a.caseNumber);
    return null;
  },
});

/** Cases still waiting on a certification date, least recently checked first. */
export const casesToVerify = internalQuery({
  args: { limit: v.number() },
  returns: v.array(v.string()),
  handler: async (ctx, a) => {
    const dayAgo = Date.now() - 20 * MS_PER_HOUR;
    const out = new Set<string>();
    let seen = 0;
    for await (const r of ctx.db.query("communityTimelines").withIndex("by_perm_checked")) {
      if (++seen > 2_000) break;
      if (r.permCheckedAt !== undefined && r.permCheckedAt > dayAgo) break;
      // A timeline with no case number has no PERM half to read.
      if (r.permCertifiedOn === undefined && r.caseNumber !== undefined) out.add(r.caseNumber);
      if (out.size >= a.limit) break;
    }
    return [...out];
  },
});

/** Daily: re-read DOL for every case whose timeline has no certification date yet. */
export const verifySweep = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx): Promise<number> => {
    const cases: string[] = await ctx.runQuery(internal.communityTimelines.casesToVerify, { limit: 100 });
    for (const c of cases) await verifyOne(ctx, c);
    return cases.length;
  },
});

// ============================================================================
// The owner's review
// ============================================================================

const adminRowV = v.object({
  _id: v.id("communityTimelines"),
  caseNumber: v.union(v.string(), v.null()),
  status: statusV,
  shared: v.boolean(),
  hidden: v.boolean(),
  /** Changed by its author since the owner approved it. */
  edited: v.boolean(),
  office: v.union(v.string(), v.null()),
  /** The service center that took the I-485 in, by name. */
  center: v.union(v.string(), v.null()),
  /** The consulate that has the case, by name. */
  consulate: v.optional(v.string()),
  category: v.union(v.string(), v.null()),
  country: v.union(v.string(), v.null()),
  route: v.union(v.string(), v.null()),
  /** Whose case, by its label; null when not given. */
  applicant: v.union(v.string(), v.null()),
  /** "interview waived" when it was; null otherwise. */
  interview: v.union(v.string(), v.null()),
  /** How biometrics went, by its label; only while its switch is on. */
  biometrics: v.optional(v.string()),
  premium: v.boolean(),
  /**
   * An asylum timeline's office and what it decided, for the admin page alone. Apart from `office`, so nothing that
   * prints a timeline's office elsewhere (the owner's email) can name one.
   */
  asylum: v.optional(v.object({ office: v.union(v.string(), v.null()), outcome: v.union(v.string(), v.null()) })),
  /** The account updates as given; `typed` marks a code from "Other", which the owner reads before approving. */
  updates: v.array(v.object({ on: v.string(), form: v.union(v.string(), v.null()), code: v.union(v.string(), v.null()), typed: v.boolean() })),
  /** DOL's PERM dates first, then the person's own, each in the order a case meets them. */
  dates: v.array(v.object({ label: v.string(), on: v.string(), verified: v.boolean() })),
  rfe: v.union(v.null(), v.string()),
  declineReason: v.union(v.string(), v.null()),
  /** What to look at before approving (lib `reviewFlags`). */
  flags: v.array(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
  reviewedAt: v.union(v.number(), v.null()),
});

const labelOf = <T extends { id: string; label: string }>(list: readonly T[], id: string | undefined) =>
  list.find((x) => x.id === id)?.label ?? null;

function adminRow(r: Doc<"communityTimelines">): Infer<typeof adminRowV> {
  const rec = asRecord(r);
  const ownForm = openForms().find((f) => f.id === r.category);
  const dates = [
    ...(r.permFiledOn ? [{ label: "PERM filed", on: r.permFiledOn, verified: true }] : []),
    ...(r.permCertifiedOn ? [{ label: "PERM certified", on: r.permCertifiedOn, verified: true }] : []),
    ...DATE_FIELDS.flatMap((f) => (r[f.id] ? [{ label: f.short as string, on: r[f.id] as string, verified: false }] : [])),
    // The National Visa Center's steps, shown to the owner only while their switch is on, like every other read.
    ...(NVC_TIMELINE_OPEN ? NVC_DATES.flatMap((f) => (r[f.id] ? [{ label: f.label as string, on: r[f.id] as string, verified: false }] : [])) : []),
    ...openFigureDates().flatMap((f) => {
      if (!r[f.id]) return [];
      const why = f.id === "consularAdminProcessingOn" ? labelOf(HOLD_REASONS, r.holdReason) : null;
      return [{ label: why ? `${f.label}, ${why}` : (f.label as string), on: r[f.id] as string, verified: false }];
    }),
    ...DETAIL_DATES.flatMap((f) => (r[f.id] ? [{ label: f.label as string, on: r[f.id] as string, verified: false }] : [])),
    ...H4_DATES.flatMap((f) => {
      if (!r[f.id]) return [];
      // The work permit's own answer to how it went in, beside its filing date.
      const route = f.id === "h4EadFiledOn" ? labelOf(H4_EAD_ROUTES, r.h4EadRoute) : null;
      return [{ label: route ? `${f.label}, ${route.toLowerCase()}` : (f.label as string), on: r[f.id] as string, verified: false }];
    }),
    ...(ASYLUM_TIMELINES_OPEN ? ASYLUM_DATES.flatMap((f) => (r[f.id] ? [{ label: f.label as string, on: r[f.id] as string, verified: false }] : [])) : []),
    ...(ownForm ? FORM_DATES.flatMap((f) => (r[f.id] ? [{ label: f.label as string, on: r[f.id] as string, verified: false }] : [])) : []),
    ...(r.contacts ?? []).map((c) => ({ label: labelOf(CONTACT_KINDS, c.kind) ?? c.kind, on: c.on, verified: false })),
  ];
  const all = rfesOf(asRecord(r));
  const rfe = all.length
    ? all
        .map((e) =>
          [`${NOID_OPEN && e.notice === "noid" ? "Notice of intent to deny" : "RFE"} on the ${e.form === "i140" ? "I-140" : "I-485"}`, e.issuedOn ? `dated ${e.issuedOn}` : null, e.respondedOn ? `answered ${e.respondedOn}` : null, e.outcome ?? null]
            .filter(Boolean)
            .join(", "),
        )
        .join("; ")
    : null;
  return {
    _id: r._id,
    caseNumber: r.caseNumber ?? null,
    status: statusOf(r),
    shared: r.public,
    hidden: r.hiddenAt !== undefined,
    edited: r.editedAt !== undefined,
    office: ((code) => (code ? (officeByCode(code)?.name ?? code) : null))(r.fieldOffice ?? (ownForm ? r.afterOffice : undefined)),
    center: r.i485Center ? (officeByCode(r.i485Center)?.name ?? r.i485Center) : null,
    ...(CONSULATE_OPEN && r.consulate ? { consulate: postNameFromSlug(r.consulate) } : {}),
    category: [labelOf(ALL_CATEGORIES, r.category), ownForm && r.afterRound ? ROUND_WORDS[ownForm.id]?.[r.afterRound] : null].filter(Boolean).join(", ") || null,
    country: labelOf(COUNTRIES, r.country) ?? (ownForm ? labelOf(FORM_ASKS.afterCountry.choices, r.afterCountry) : null),
    route: r.route ?? null,
    applicant: labelOf(APPLICANTS, r.applicant),
    interview: r.interview === "waived" ? "interview waived" : null,
    ...((x) => (BIOMETRICS_OUTCOME_OPEN && x ? { biometrics: x } : {}))(labelOf(BIOMETRICS_OUTCOMES, r.biometrics)),
    premium: r.premium === true,
    ...(ASYLUM_TIMELINES_OPEN && r.category === "asylum"
      ? { asylum: { office: labelOf(ASYLUM_OFFICE_CHOICES, r.asylumOffice), outcome: labelOf(ASYLUM_OUTCOMES, r.asylumOutcome) } }
      : {}),
    updates: (r.accountEvents ?? []).map((e) => ({
      on: e.on,
      form: labelOf(EVENT_FORMS, e.form),
      code: e.code ?? null,
      typed: e.code !== undefined && !isListedCode(e.code),
    })),
    dates,
    rfe,
    declineReason: labelOf(DECLINE_REASONS, r.declineReason),
    flags: reviewFlags({ ...rec, caseNumber: r.caseNumber, permCheckedAt: r.permCheckedAt }),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    reviewedAt: r.reviewedAt ?? null,
  };
}

/**
 * Timelines waiting for the owner (oldest first), approved ones their authors
 * changed since, and the newest decided. SECURITY: requireAdmin; rows carry
 * case numbers.
 */
export const listForAdmin = query({
  args: {},
  returns: v.object({ waiting: v.array(adminRowV), edited: v.array(adminRowV), decided: v.array(adminRowV) }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const byStatus = (s: "pending" | "approved" | "declined", order: "asc" | "desc") =>
      ctx.db.query("communityTimelines").withIndex("by_status_created", (q) => q.eq("status", s)).order(order).take(ADMIN_READ);
    const waiting = await byStatus("pending", "asc");
    const edited = await ctx.db.query("communityTimelines").withIndex("by_editedAt", (q) => q.gt("editedAt", 0)).order("desc").take(ADMIN_READ);
    const decided = [...(await byStatus("approved", "desc")), ...(await byStatus("declined", "desc"))]
      .sort((x, y) => (y.reviewedAt ?? y.createdAt) - (x.reviewedAt ?? x.createdAt))
      .slice(0, ADMIN_READ);
    // A near-duplicate is a hint, never a refusal: another timeline among these sharing two or more dates.
    const seen = [...new Map([...waiting, ...edited, ...decided].map((r) => [r._id, r])).values()];
    const withRepeats = (r: Doc<"communityTimelines">) => {
      const row = adminRow(r);
      const twin = seen
        .filter((o) => o._id !== r._id)
        .map((o) => ({ o, n: sharedDates(asRecord(r), asRecord(o)) }))
        .filter((x) => x.n >= 2)
        .sort((a, b) => b.n - a.n)[0];
      if (twin) {
        const same = twin.o.ipHash === r.ipHash ? " from the same connection" : "";
        row.flags.push(`Another timeline${same} shares ${twin.n} of its dates.`);
      }
      return row;
    };
    return { waiting: waiting.map(withRepeats), edited: edited.map(withRepeats), decided: decided.map(adminRow) };
  },
});

/** Show a timeline: it joins the medians, and the lists if its author asked. SECURITY: requireAdmin. */
export const approve = mutation({
  args: { id: v.id("communityTimelines") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That timeline no longer exists.");
    await ctx.db.patch(id, { status: "approved", reviewedAt: Date.now(), declineReason: undefined, editedAt: undefined });
    log.info("timeline approved", { office: row.fieldOffice ?? "none" });
    await refreshFor(ctx, row);
    return null;
  },
});

/** Keep a timeline off every page, with the reason kept. Its author still sees it. SECURITY: requireAdmin. */
export const decline = mutation({
  args: { id: v.id("communityTimelines"), reason: declineReasonV },
  returns: v.null(),
  handler: async (ctx, { id, reason }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That timeline no longer exists.");
    const wasShown = shows(row);
    await ctx.db.patch(id, { status: "declined", reviewedAt: Date.now(), declineReason: reason, editedAt: undefined });
    log.info("timeline declined", { reason });
    if (wasShown) await refreshFor(ctx, row);
    return null;
  },
});

/** The owner has looked at an approved timeline's edit and it stays. SECURITY: requireAdmin. */
export const keepEdit = mutation({
  args: { id: v.id("communityTimelines") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That timeline no longer exists.");
    await ctx.db.patch(id, { editedAt: undefined });
    return null;
  },
});

/** Delete a timeline for good: its author asked, or it was a test. SECURITY: requireAdmin. */
export const removeByAdmin = mutation({
  args: { id: v.id("communityTimelines") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That timeline no longer exists.");
    await ctx.db.delete(id);
    log.info("timeline deleted", { wasShown: shows(row) });
    if (shows(row)) await refreshFor(ctx, row);
    return null;
  },
});

/** Take a row off every surface without deleting it, or put it back. The admin page's button and the CLI's. */
async function setHidden(ctx: MutationCtx, id: Doc<"communityTimelines">["_id"], hidden: boolean): Promise<void> {
  const row = await ctx.db.get(id);
  if (!row) throw new Error("That timeline no longer exists.");
  await ctx.db.patch(id, { hiddenAt: hidden ? Date.now() : undefined });
  if (statusOf(row) === "approved") await refreshFor(ctx, row);
}

/** SECURITY: requireAdmin. */
export const hideByAdmin = mutation({
  args: { id: v.id("communityTimelines"), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    await requireAdmin(ctx);
    await setHidden(ctx, a.id, a.hidden);
    return null;
  },
});

/** The same, from the CLI (`npx convex run`). */
export const hide = internalMutation({
  args: { id: v.id("communityTimelines"), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    await setHidden(ctx, a.id, a.hidden);
    return null;
  },
});

/**
 * What waits for the owner, for the email and the morning report: counts and ages, never a case number, and for an
 * asylum timeline or a form shared on its own only which it is and how many days it holds, never a day, its office, its country,
 * whether it's a renewal or what was decided.
 */
export const waitingForOwner = internalQuery({
  args: {},
  returns: v.array(v.object({ edited: v.boolean(), since: v.number(), line: v.string() })),
  handler: async (ctx) => {
    const pending = await ctx.db
      .query("communityTimelines")
      .withIndex("by_status_created", (q) => q.eq("status", "pending"))
      .take(ADMIN_READ);
    const edited = await ctx.db.query("communityTimelines").withIndex("by_editedAt", (q) => q.gt("editedAt", 0)).take(ADMIN_READ);
    const line = (r: Doc<"communityTimelines">) => {
      const a = adminRow(r);
      const own = a.dates.filter((d) => !d.verified);
      if (!isGreenCardTimeline(r)) return `${labelOf(ALL_CATEGORIES, r.category)}, ${own.length} ${own.length === 1 ? "date" : "dates"}`;
      const last = own[own.length - 1];
      return [a.office ?? "No office given", a.category, a.country, last ? `${last.label} ${last.on}` : null].filter(Boolean).join(", ");
    };
    return [
      ...pending.map((r) => ({ edited: false, since: r.createdAt, line: line(r) })),
      ...edited.map((r) => ({ edited: true, since: r.editedAt ?? r.updatedAt, line: line(r) })),
    ];
  },
});

/** One email to the owner: the timelines waiting right now. The caller charged the once-a-day limit. */
export const notifyOwner = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    const to = getSecurityAlertEmail();
    if (!to) {
      log.warn("no owner address configured; the waiting-timelines email wasn't sent", {});
      return null;
    }
    try {
      const waiting: { edited: boolean; since: number; line: string }[] = await ctx.runQuery(internal.communityTimelines.waitingForOwner, {});
      if (waiting.length === 0) return null;
      const fresh = waiting.filter((w) => !w.edited);
      const edited = waiting.filter((w) => w.edited);
      const text = [
        ...(fresh.length > 0 ? ["These timelines wait for you before they show on the site:", "", ...fresh.slice(0, 20).map((w) => `- ${w.line}`), ""] : []),
        ...(edited.length > 0 ? ["These were changed by their authors after you approved them, and still show:", "", ...edited.slice(0, 20).map((w) => `- ${w.line}`), ""] : []),
        `Approve or decline on the admin page: ${SITE_URL}/admin#timelines`,
        "",
        "A timeline holds only dates and picks from fixed lists. Decline one whose dates can't be right, a second copy, or a test.",
        "You get this at most once a day.",
      ].join("\n");
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = text
        .split("\n")
        .map((l) => (l ? `<p>${esc(l)}</p>` : ""))
        .join("");
      const result = await sendOwnerMail(ctx, "timeline-review", getResend(), {
        to,
        subject: `Timelines waiting for you: ${waiting.length}`,
        html,
        text,
      });
      if (result.error) await recordError(ctx, "action", "communityTimelines.notifyOwner", new Error(`owner email failed: ${JSON.stringify(result.error)}`));
    } catch (error) {
      await recordError(ctx, "action", "communityTimelines.notifyOwner", error);
    }
    return null;
  },
});

/** Waits before each retry of a refused refresh; after the last, the failure is recorded. */
const REFRESH_RETRY_MS = [MS_PER_MINUTE, 5 * MS_PER_MINUTE, 30 * MS_PER_MINUTE] as const;

/**
 * Refresh the timelines page and each named office's page now, so a decision
 * shows in minutes and not at the end of the pages' window. Needs
 * REVALIDATE_SECRET on the deployment; without it the change shows when the
 * pages next regenerate, and a warning says so. A refused call is retried,
 * then recorded with `recordError`, which emails the owner.
 */
export const refreshPages = internalAction({
  args: { offices: v.array(v.string()), forms: v.optional(v.array(v.string())), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const key = process.env.REVALIDATE_SECRET;
    if (!key) {
      log.warn("REVALIDATE_SECRET isn't set; the timelines show the change when the pages next regenerate", {});
      return null;
    }
    let failure: string | null = null;
    try {
      const res = await fetch(`${SITE_URL}/api/revalidate-timelines`, {
        method: "POST",
        headers: { "x-revalidate-secret": key, "Content-Type": "application/json" },
        body: JSON.stringify({ offices: args.offices, ...(args.forms ? { forms: args.forms } : {}) }),
      });
      if (!res.ok) failure = `HTTP ${res.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (failure === null) return null;
    const attempt = args.attempt ?? 0;
    const wait = REFRESH_RETRY_MS[attempt];
    if (wait !== undefined) {
      log.warn("timelines refresh failed; trying again", { attempt, failure });
      await ctx.scheduler.runAfter(wait, internal.communityTimelines.refreshPages, { offices: args.offices, forms: args.forms, attempt: attempt + 1 });
      return null;
    }
    await recordError(
      ctx,
      "action",
      "communityTimelines.refreshPages",
      new Error(`The timelines pages weren't refreshed after ${attempt + 1} tries (${failure}); they show the change when they next regenerate.`),
    );
    return null;
  },
});

/**
 * One-time, after the deploy that added reviews: mark every timeline saved
 * before then as approved, because each was already public. Safe to run twice.
 * `npx convex run communityTimelines:backfillStatus --prod`.
 */
export const backfillStatus = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const rows = await ctx.db.query("communityTimelines").take(SCAN_CAP);
    const now = Date.now();
    let marked = 0;
    for (const r of rows) {
      if (r.status !== undefined) continue;
      await ctx.db.patch(r._id, { status: "approved", reviewedAt: now });
      marked += 1;
    }
    return marked;
  },
});
