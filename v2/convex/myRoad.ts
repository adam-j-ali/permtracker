/**
 * A person's own road: one saved case per person (their household's members each have their own), which every number
 * they add lands on. Adding a number puts it on its step (convex/lib/roadNumbers.ts) and starts that step's alert: a
 * PERM case's DOL watch, a receipt's USCIS alert. Dates are never asked for here: DOL, our receipt checks and the
 * person's own USCIS account fill them.
 */
import { OTHER_PICK_FORM, otherFormEntry } from "./lib/otherForm";
import { dolCaseNumberOnUpdate, dolNumberKey, holdsWageRequest } from "./lib/dolCaseNumber";
import { restage } from "./lib/caseRestage";
import { applyToCase, storedFactFor } from "./lib/receiptReconcileStore";
import { longDay, type ReceiptChecks } from "./lib/receiptReconcile";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { watchCaseForUser } from "./caseAlerts";
import { startReceiptAlert, accountEmail } from "./caseReceipts";
import { insertCaseByCreateRules, planCaseCreate } from "./cases";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { rateLimiter } from "./rateLimitConfig";
import { firmRoadsOffered, firmRoadsOpen } from "./lib/firmRoads";
import { FORM_WORDS, classifyRoadNumber, ownRoadAlsoFiles, ownRoadOfForm } from "./lib/roadNumbers";
import { ownRoadCandidates, pickOwnRoad, ROAD_KIND_FIXED, roadUnderWay, UNDER_WAY } from "./lib/ownRoad";
import { HOUSEHOLD_MAX, HOUSEHOLD_OPEN, membersOf, type HouseholdRole } from "./households";
import { CASE_BASES, caseBasisOf, hasNoGreenCard, type CaseBasis } from "./lib/perm/greenCard";
import { isOwnCaseMarked } from "./lib/caseWhose";
import { isDerivative } from "./lib/derivative";
import { firstStageOf } from "./lib/perm/statusCalculation";
import { greenCardKindName, ownRoadShortName } from "./lib/road/caseRoadView";
import { closedRoadMessage, openRoads as switchedRoadsOpen } from "./lib/roadSwitches";
import { optRemindersFor } from "./lib/optRoad";
import { H4_STATUS_CLOSED, h4StatusOpen as h4StatusSwitch } from "./lib/h4Status";
import { i539Open as i539Switch } from "./lib/i539";
import { stemReportsOpen as stemReportsSwitch } from "./lib/stemReports";
import { asylumCourtClockOpen as asylumCourtClockSwitch } from "./lib/asylumCourt";
import { caseOutcomesOpen as caseOutcomesSwitch } from "./lib/caseOutcomes";
import { asyleeRelativeOpen as asyleeRelativeSwitch } from "./lib/asyleeRelative";
import { stepDetailsOpen as stepDetailsSwitch } from "./lib/stepDetails";
import { visaRefusalOpen as visaRefusalSwitch } from "./lib/visaRefusal";
import { petitionKindOpen as petitionKindSwitch } from "./lib/petitionKind";
import { h2AppealOpen as h2AppealSwitch, workVisaDetailsOpen as workVisaDetailsSwitch } from "./lib/workVisaDetails";
import { greenCardDay, n400RemindersFor } from "./lib/naturalization";
import { CW1_CLOSED, cw1CasesOpen as cw1Switch } from "./lib/cw1Cases";
import { caseTypeOf, CASE_TYPE_LABELS } from "./lib/perm/workVisa";
import { caseDraftsOpen as caseDraftsSwitch } from "./lib/caseDrafts";
import { dolReviewStepsOpen as dolReviewStepsSwitch } from "./lib/dolReviewSteps";
import { offeredWageOpen as offeredWageSwitch } from "./lib/offeredWage";
import { ownJobDescriptionOpen as ownJobDescriptionSwitch } from "./lib/ownJobDescription";
import { ownRecruitmentRemindersOpen as ownRecruitmentRemindersSwitch } from "./lib/switchedDeadlines";
import { premiumFormsOpen as premiumFormsSwitch } from "./lib/premiumForms";
import { I485J_FORM, I485J_RECEIPTS_CLOSED, i485jReceiptsOpen } from "./lib/i485jReceipts";
import { SEASONAL_FINAL_STATUSES } from "../src/lib/seasonalStatuses";
import { isFinalDolStatus } from "./lib/dolFinal";
import { internal } from "./_generated/api";
import { isApproval } from "../src/lib/caseStatusVocabulary";

const caseBasisArg = v.union(...CASE_BASES.map((b) => v.literal(b)));

/** Why a road of this kind can't be kept yet (its switch is off, convex/lib/roadSwitches.ts), or null. */
const closedFor = (basis: unknown) => closedRoadMessage(basis, switchedRoadsOpen());

/**
 * For the pages: whether a consular case may show the travel-proclamation caution read from its country of birth
 * (src/lib/travelBan.ts). Closed until the Privacy Policy names that use: the Convex env var TRAVEL_CAUTION_OPEN, set
 * with `npx convex env set TRAVEL_CAUTION_OPEN on`; anything but "on" is off.
 */
export const travelCautionOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => process.env.TRAVEL_CAUTION_OPEN === "on",
});

/**
 * For Settings: whether a naturalization case's first day to file may be reminded and sent to an outside calendar yet
 * (N400_REMINDERS_OPEN, and the account allowing it: lib/savedFactUses.ts). False until then, so Settings shows no line for it.
 */
export const n400RemindersOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    return n400RemindersFor(userId ? await ctx.db.get("users", userId) : null);
  },
});

/**
 * For Settings: whether an OPT case's days ahead may be reminded and sent to an outside calendar yet
 * (OPT_REMINDERS_OPEN, and the account allowing it: lib/savedFactUses.ts). False until then, so Settings shows no line for them.
 */
export const optRemindersOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    return optRemindersFor(userId ? await ctx.db.get("users", userId) : null);
  },
});

/**
 * For the pages: whether an H-1B or H-2 case may keep the facts the Privacy Policy doesn't name yet
 * (WORK_VISA_DETAILS_OPEN, lib/workVisaDetails.ts). False until the switch is on.
 */
export const workVisaDetailsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => workVisaDetailsSwitch(),
});

/** For the pages: whether a case may be a CW-1 case yet (CW1_CASES_OPEN, lib/cw1Cases.ts). False until it's on. */
export const cw1CasesOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => cw1Switch(),
});

/** The same for DOL's decision against an H-2 application and its appeal (H2_APPEAL_OPEN). */
export const h2AppealOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => h2AppealSwitch(),
});

/**
 * For the pages: whether an asylum case may keep how each court hearing ended, the judge's decision and a remand yet
 * (ASYLUM_COURT_CLOCK_OPEN, lib/asylumCourt.ts). False until the switch is on.
 */
export const asylumCourtClockOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => asylumCourtClockSwitch(),
});

/**
 * For the pages: whether a case may keep how it was decided and the date on its Notice to Appear yet
 * (CASE_OUTCOMES_OPEN, lib/caseOutcomes.ts). False until the switch is on.
 */
export const caseOutcomesOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => caseOutcomesSwitch(),
});

/** For the pages: whether a case may keep a visa refusal and its ground yet (VISA_REFUSAL_OPEN, lib/visaRefusal.ts). */
export const visaRefusalOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => visaRefusalSwitch(),
});

/** For the pages: whether an EB-4 or H-1B case may keep its kind of petition yet (PETITION_KIND_OPEN, lib/petitionKind.ts). */
export const petitionKindOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => petitionKindSwitch(),
});

/** For the pages: whether an asylum case may keep an I-730 yet (ASYLEE_RELATIVE_OPEN, lib/asyleeRelative.ts). */
export const asyleeRelativeOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => asyleeRelativeSwitch(),
});

/** For the pages: whether a case may keep the three facts of lib/stepDetails.ts yet (STEP_DETAILS_OPEN). */
export const stepDetailsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => stepDetailsSwitch(),
});

/**
 * For the pages: whether a STEM OPT case may keep the days its reports went to the school yet (STEM_REPORTS_OPEN,
 * lib/stemReports.ts). False until the switch is on; the days they're due show either way.
 */
export const stemReportsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => stemReportsSwitch(),
});

/** For the pages: whether a case may keep the person's own I-539 yet (I539_OPEN, lib/i539.ts). False until it's on. */
export const i539Open = query({
  args: {},
  returns: v.boolean(),
  handler: async () => i539Switch(),
});

/**
 * For the pages: whether a spouse's or child's H-4 status may be followed beside an H-1B yet (H4_STATUS_OPEN,
 * lib/h4Status.ts). False until it's on.
 */
export const h4StatusOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => h4StatusSwitch(),
});

/** For the pages: whether a case may keep the wage the employer offers yet (OFFERED_WAGE_OPEN, lib/offeredWage.ts). */
export const offeredWageOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => offeredWageSwitch(),
});

/** For the pages: whether a person's own case asks for the job's description yet (OWN_JOB_DESCRIPTION_OPEN, lib/ownJobDescription.ts). */
export const ownJobDescriptionOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => ownJobDescriptionSwitch(),
});

/** For the pages: whether a person's own case is reminded of its recruitment yet (OWN_RECRUITMENT_REMINDERS_OPEN, lib/switchedDeadlines.ts). */
export const ownRecruitmentRemindersOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => ownRecruitmentRemindersSwitch(),
});

/** For the pages: whether a case may keep a wage review and supervised recruitment yet (DOL_REVIEW_STEPS_OPEN, lib/dolReviewSteps.ts). */
export const dolReviewStepsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => dolReviewStepsSwitch(),
});

/** For the case form: whether it may keep a half-entered case in the browser tab yet (CASE_DRAFTS_OPEN, lib/caseDrafts.ts). */
export const caseDraftsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => caseDraftsSwitch(),
});

/**
 * For the pages: whether a case may keep the day premium processing started on a form other than the I-140 yet
 * (PREMIUM_FORMS_OPEN, lib/premiumForms.ts). False until the switch is on, so nothing offers it while it's off.
 */
export const premiumFormsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => premiumFormsSwitch(),
});

/**
 * For the pages: which roads behind a switch to offer among the kinds of case (Temporary Protected Status, DACA,
 * naturalization, O-1, OPT, I-751, H-4, K-1), each false until its switch is on.
 */
export const openRoads = query({
  args: {},
  returns: v.object({ tps: v.boolean(), daca: v.boolean(), n400: v.boolean(), o1: v.boolean(), opt: v.boolean(), i751: v.boolean(), h4: v.boolean(), k1: v.boolean(), other: v.boolean() }),
  handler: async () => switchedRoadsOpen(),
});

/**
 * For the case form on the managing side: the other kinds of case it offers for a client (asylum, TPS, DACA and the
 * rest, lib/firmRoads.ts), none while FIRM_ROADS_OPEN is off.
 */
export const firmRoads = query({
  args: {},
  returns: v.array(caseBasisArg),
  handler: async () => firmRoadsOffered(firmRoadsOpen(), switchedRoadsOpen()),
});

/**
 * The person's own road among their live cases (pickOwnRoad, convex/lib/ownRoad.ts). With none found, the road is made.
 */
export async function ownRoad(ctx: MutationCtx, userId: Id<"users">): Promise<Doc<"cases"> | null> {
  const rows = await ctx.db
    .query("cases")
    .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
    .take(200);
  return pickOwnRoad(rows);
}

/**
 * The person's own H-1B, beside their road: the live case marked as theirs, made (an H-1B case kind) the first time an
 * LCA number or an I-129 receipt is added. Never the road, so an H-1B is never read as a green card step.
 */
async function ensureVisa(ctx: MutationCtx, userId: Id<"users">, by: string): Promise<Doc<"cases">> {
  const rows = await ctx.db
    .query("cases")
    .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
    .take(200);
  const found = rows.find((c) => c.ownVisa === true);
  if (found) return found;
  const fields = { caseType: "h1b" as const };
  const id = await insertCaseByCreateRules(ctx, userId, fields, planCaseCreate(fields), by, { ownVisa: true });
  const made = await ctx.db.get(id);
  if (!made) throw new ConvexError("Your H-1B couldn't be made just now. Try again in a minute.");
  return made;
}

/** The person's own road, made empty when they have none, and marked as theirs when found unmarked. */
/** A case of the person's own beside the road, as a number of another kind makes one (myRoad.add). */
function insertOwnCase(ctx: MutationCtx, userId: Id<"users">, fields: { caseBasis?: CaseBasis; otherForm?: string }): Promise<Id<"cases">> {
  return insertCaseByCreateRules(ctx, userId, fields, { ...planCaseCreate(fields), effectiveCaseStatus: firstStageOf({ ...fields, ownRoad: true }) }, "myRoad.start", { ownCase: true });
}

async function ensureRoad(ctx: MutationCtx, userId: Id<"users">, by: string, basis?: CaseBasis): Promise<Doc<"cases">> {
  const found = await ownRoad(ctx, userId);
  if (found) {
    // The one case of their own, found: marked, so cases added later for anyone else never take its place.
    if (found.ownRoad !== true) await ctx.db.patch(found._id, { ownRoad: true });
    return found;
  }
  const fields = basis && basis !== "employment" ? { caseBasis: basis } : {};
  // The person's own road: an empty one starts at the petition, never the wage request (caseRoadShown).
  const id = await insertCaseByCreateRules(ctx, userId, fields, { ...planCaseCreate(fields), effectiveCaseStatus: firstStageOf({ ...fields, ownRoad: true }) }, by, { ownRoad: true });
  const made = await ctx.db.get(id);
  if (!made) throw new ConvexError("Your road couldn't be made just now. Try again in a minute.");
  return made;
}

const whoseArg = v.union(v.literal("own"), v.literal("spouse"), v.literal("child"));

/**
 * A spouse's or child's case with no number yet, linked to the main applicant's case in the household view
 * (convex/households.ts): `mainCaseId`, else the person's road. A family main case hands on its kind and category (a
 * derivative waits in the main applicant's line); a job-based one hands on nothing, so the new case starts at the
 * petition and asks its category, never a wage request or PERM of its own.
 */
async function startHouseholdCase(
  ctx: MutationCtx,
  userId: Id<"users">,
  role: HouseholdRole,
  { mainCaseId, derivative = false, h4 = false, statusOnly = false }: { mainCaseId?: Id<"cases">; derivative?: boolean; h4?: boolean; statusOnly?: boolean },
): Promise<Id<"cases">> {
  if (!HOUSEHOLD_OPEN) throw new ConvexError("The household view isn't available yet.");
  const main = mainCaseId ? await ctx.db.get(mainCaseId) : await ownRoad(ctx, userId);
  if (!main || main.userId !== userId || main.deletedAt !== undefined) {
    throw new ConvexError(mainCaseId ? "That case isn't one of yours." : "Start your own case first, then add theirs to it.");
  }
  if (main.householdOf) throw new ConvexError("Add it from the main applicant's case instead.");
  if ((await membersOf(ctx, userId, main._id)).length >= HOUSEHOLD_MAX) {
    throw new ConvexError(`A household holds up to ${HOUSEHOLD_MAX} linked cases.`);
  }
  // An H-1B has no green card petition to ride on. A spouse's case beside it is their H-4 work permit's, while that road
  // is open, or their H-4 status alone; a child's is only ever the status (lib/h4Status.ts). A job's green card case
  // takes the same H-4 cases when they're asked for (`h4`): the worker on it is often on an H-1B kept nowhere here.
  const besideH1b = caseTypeOf(main) === "h1b";
  const asksH4 = h4 || statusOnly;
  if (asksH4 && !besideH1b && (caseTypeOf(main) !== "green-card" || caseBasisOf(main) !== "employment")) {
    throw new ConvexError("An H-4 case goes beside an H-1B or a green card case through a job.");
  }
  const besideWorker = besideH1b || asksH4;
  const h4StatusOnly = besideWorker && (statusOnly || role === "child");
  if (h4StatusOnly) {
    if (!h4StatusSwitch()) throw new ConvexError(role === "child" ? "Add your child's case from Your cases, then link it to your H-1B." : H4_STATUS_CLOSED);
  } else if (besideWorker) {
    const closed = closedFor("h4");
    if (closed) throw new ConvexError(closed);
  }
  // A K-1's child is a K-2 on the same petition, whatever was asked for; the K-1's own fiancé(e) is the citizen who filed.
  const besideK1 = main.caseBasis === "k1";
  if (besideK1) {
    if (role !== "child") throw new ConvexError("Only a child can be added to a K-1 case, as a K-2.");
    const closed = closedFor("k1");
    if (closed) throw new ConvexError(closed);
  }
  await rateLimiter.limit(ctx, "caseCreate", { key: userId, throws: true });
  // On the main applicant's petition, the case takes its kind and category (read afresh from the main case too, so a
  // later change there carries over); with a case of their own, a job-based main hands on nothing.
  const rides = besideK1 || (derivative && !besideWorker);
  const fields = besideWorker
    ? // The work permit rests on the worker's approved I-140 when their own case holds the approval.
      { caseBasis: "h4" as const, ...(!h4StatusOnly && main.i140ApprovalDate ? { h4Basis: "i140" } : {}) }
    : rides
    ? {
        ...(main.caseBasis ? { caseBasis: main.caseBasis } : {}),
        ...(main.ebCategory ? { ebCategory: main.ebCategory } : {}),
        ...(main.familyCategory ? { familyCategory: main.familyCategory } : {}),
      }
    : main.caseBasis === "family"
      ? { caseBasis: "family" as const, ...(main.familyCategory ? { familyCategory: main.familyCategory } : {}) }
      : {};
  const link = { householdOf: main._id, householdRole: role, ...(rides ? { derivative: true } : {}), ...(h4StatusOnly ? { h4StatusOnly: true } : {}) };
  return await insertCaseByCreateRules(
    ctx,
    userId,
    fields,
    { ...planCaseCreate(fields), effectiveCaseStatus: firstStageOf({ ...fields, ...link }) },
    "myRoad.start",
    link,
  );
}

/**
 * The road with no number yet: someone who hasn't got their case number to hand starts from what they know (the
 * filing dates, the employer, the category) on their own case page, and adds the number whenever they find it.
 *
 * `whose` says whose dates they are once the person's road is under way, so a second case is never sent back to the
 * first: "own" makes a new green card case of their own beside the road, "spouse" or "child" makes that person's case,
 * linked to the main applicant's (startHouseholdCase). An empty road, or no `whose` (a page opened before it was asked),
 * opens the road as before.
 */
export const start = mutation({
  args: {
    basis: v.optional(caseBasisArg),
    whose: v.optional(whoseArg),
    mainCaseId: v.optional(v.id("cases")),
    /** A spouse or child on the main applicant's petition (convex/lib/derivative.ts), not one with a case of their own. */
    derivative: v.optional(v.boolean()),
    /** A spouse's or child's H-4 case beside a job's green card case; beside an H-1B it's always one. */
    h4: v.optional(v.boolean()),
    /** An H-4 case for a spouse's status alone, with no work permit (a child's always is). */
    statusOnly: v.optional(v.boolean()),
    /** Which other USCIS form, for basis "other": always a case of its own, never the road (convex/lib/otherForm.ts). */
    form: v.optional(v.string()),
  },
  returns: v.object({ caseId: v.id("cases") }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const closed = closedFor(args.basis);
    if (closed) throw new ConvexError(closed);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    if (args.basis === "other") {
      if (!otherFormEntry(args.form)) throw new ConvexError(OTHER_PICK_FORM);
      await rateLimiter.limit(ctx, "caseCreate", { key: userId, throws: true });
      // Their green card case is marked as the road first, so a second case of their own never leaves it unpicked.
      const found = await ownRoad(ctx, userId);
      if (found && found.ownRoad !== true) await ctx.db.patch(found._id, { ownRoad: true });
      return { caseId: await insertOwnCase(ctx, userId, { caseBasis: "other", otherForm: args.form }) };
    }
    if (args.whose === "spouse" || args.whose === "child") {
      const { whose, mainCaseId, derivative, h4, statusOnly } = args;
      return { caseId: await startHouseholdCase(ctx, userId, whose, { mainCaseId, derivative, h4, statusOnly }) };
    }
    if (args.whose === "own") {
      const found = await ownRoad(ctx, userId);
      if (found && roadUnderWay(found)) {
        await rateLimiter.limit(ctx, "caseCreate", { key: userId, throws: true });
        return { caseId: await insertOwnCase(ctx, userId, args.basis && args.basis !== "employment" ? { caseBasis: args.basis } : {}) };
      }
    }
    const road = await ensureRoad(ctx, userId, "myRoad.start", args.basis);
    return { caseId: road._id };
  },
});

/**
 * A case on screen whose kind is the person's to pick: their road, a green card case of their own beside it, or a family
 * member's with a case of its own. Their H-1B is its own kind, and a derivative's kind is the main applicant's.
 */
async function caseToSetKind(ctx: MutationCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases">> {
  const c = await ctx.db.get(caseId);
  if (!c || c.userId !== userId || c.deletedAt !== undefined || !isOwnCaseMarked(c) || c.ownVisa === true || isDerivative(c)) {
    throw new ConvexError("That case isn't one of yours to change.");
  }
  return c;
}

/**
 * The kind of case the road is (a job, family, asylum), picked on the person's own case page. A case's kind is fixed
 * once it's under way (basisChangeRefused); an empty road isn't yet, so its kind may still be picked.
 */
export const setBasis = mutation({
  // The case on screen (caseToSetKind). Without one, the road.
  args: { basis: caseBasisArg, caseId: v.optional(v.id("cases")) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const closed = closedFor(args.basis);
    if (closed) return { ok: false, message: closed };
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const road = args.caseId ? await caseToSetKind(ctx, userId, args.caseId) : await ensureRoad(ctx, userId, "myRoad.setBasis", args.basis);
    const underWay = UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0);
    const kind = roadKindOf(road);
    // Stored as picked, an empty road's Employment included (an unset kind reads as a job's but isn't a choice).
    if (road.caseBasis === args.basis || (underWay && kind === args.basis)) return { ok: true, message: "Saved." };
    if (underWay && kind !== null) {
      return { ok: false, message: ROAD_KIND_FIXED };
    }
    await ctx.db.patch(road._id, {
      caseBasis: args.basis,
      // A road under way keeps its step; an empty one starts at its kind's first step.
      ...(underWay ? {} : { caseStatus: firstStageOf({ caseBasis: args.basis }) }),
      updatedAt: Date.now(),
    });
    return { ok: true, message: "Saved." };
  },
});

const result = v.object({
  ok: v.boolean(),
  message: v.string(),
  /** "form": a USCIS receipt whose form the person picks before it's added. "case": a step every road has (an I-485,
   * a work permit, a travel document) while the person has more than one green card case: they pick which. */
  needs: v.optional(v.union(v.literal("form"), v.literal("case"))),
  choices: v.optional(v.array(v.object({ caseId: v.id("cases"), label: v.string() }))),
  caseId: v.optional(v.id("cases")),
});

/** A green card case of the person's own, named for picking: its kind and the number that names it. */
function caseChoiceLabel(c: Doc<"cases">): string {
  const kind = roadKindOf(c);
  const name = kind === null ? "Your green card case" : greenCardKindName(kind, c.otherForm);
  const number =
    c.i140ReceiptNumber ||
    c.i130ReceiptNumber ||
    c.caseNumber ||
    c.i589ReceiptNumber ||
    c.i821ReceiptNumber ||
    c.i821dReceiptNumber ||
    c.n400ReceiptNumber ||
    c.o1ReceiptNumber ||
    c.optReceiptNumber ||
    c.i751ReceiptNumber ||
    c.otherReceiptNumber ||
    c.h4ReceiptNumber ||
    c.k1ReceiptNumber ||
    c.i485ReceiptNumber;
  return number ? `${name} (${number})` : name;
}

export const add = mutation({
  args: { number: v.string(), form: v.optional(v.string()), caseId: v.optional(v.id("cases")) },
  returns: result,
  handler: async (ctx, args): Promise<typeof result.type> => {
    if (args.number.length > 64) return { ok: false, message: "That's longer than any case or receipt number." };
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });

    const placed = classifyRoadNumber(args.number, args.form ?? null);
    if (placed.kind === "other") return { ok: false, message: placed.message };
    if (placed.kind === "needsForm") return { ok: false, needs: "form", message: "Which form is this receipt for?" };
    const closed = placed.kind === "receipt" ? closedFor(ownRoadOfForm(placed.form)) : null;
    if (closed) return { ok: false, message: closed };
    // An I-485J's receipt waits for its Privacy Policy line (I485J_RECEIPTS_OPEN, lib/i485jReceipts.ts).
    if (placed.kind === "receipt" && placed.form === I485J_FORM && !i485jReceiptsOpen()) return { ok: false, message: I485J_RECEIPTS_CLOSED };

    // An LCA number or an I-129 receipt: the person's own H-1B, beside the road, never on it.
    if (placed.kind === "lca" || placed.kind === "visaReceipt") {
      const visa = await ensureVisa(ctx, userId, "myRoad.add");
      const what = placed.kind === "lca" ? "LCA" : "I-129 petition receipt";
      const had = visa[placed.field];
      if (had === placed.value) return { ok: true, message: `Your ${what} is already on your H-1B.`, caseId: visa._id };
      if (typeof had === "string" && had.length > 0) {
        return { ok: false, message: `Your H-1B already holds a different ${what} (${had}). Change it on its page if this one replaces it.`, caseId: visa._id };
      }
      await ctx.db.patch(visa._id, { [placed.field]: placed.value, updatedAt: Date.now() });
      let told = "";
      if (placed.kind === "lca") {
        const w = await watchCaseForUser(ctx, userId, placed.value, "road");
        told = !w.ok ? "" : w.confirmationSent ? " Confirm the email we just sent, and we'll email you when DOL decides it." : " We'll email you when DOL decides it.";
      } else {
        const email = await accountEmail(ctx, userId);
        if (email) {
          const r = await startReceiptAlert(ctx, userId, email, placed.value, "road");
          told = r.state === "on" ? " We'll email you when USCIS moves it." : r.state === "pending" ? " Confirm the email we just sent, and we'll email you when USCIS moves it." : "";
        }
      }
      return { ok: true, message: `Added your ${what} to your H-1B.${told}`, caseId: visa._id };
    }

    // An H-2A, H-2B or CW-1 application: a case of its own beside the road, one for each season's number.
    if (placed.kind === "seasonal") {
      if (placed.caseType === "cw1" && !cw1Switch()) return { ok: false, message: CW1_CLOSED };
      const what = `${CASE_TYPE_LABELS[placed.caseType]} labor certification`;
      const mine = (await ctx.db
        .query("cases")
        .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
        .take(500)).filter((c) => c.ownCase === true && c.caseType === placed.caseType);
      const had = mine.find((c) => c.h2CaseNumber === placed.value);
      if (had) return { ok: true, message: `Your ${what} is already in Your cases.`, caseId: had._id };
      const fields = { caseType: placed.caseType, h2CaseNumber: placed.value };
      const id = await insertCaseByCreateRules(ctx, userId, fields, planCaseCreate(fields), "myRoad.add", { ownCase: true });
      const w = await watchCaseForUser(ctx, userId, placed.value, "road");
      const told = !w.ok ? "" : w.confirmationSent ? " Confirm the email we just sent, and we'll email you when DOL decides it." : " We'll email you when DOL decides it.";
      return { ok: true, message: `Added your ${what} to Your cases.${told}`, caseId: id };
    }

    // The road the number belongs to (numberKindOf): an empty or undecided road takes its kind; a road under way of
    // another kind never takes it, and it becomes a green card case of its own (an I-140 beside a family I-130).
    const want = numberKindOf(placed);
    // A TPS or DACA road holds its own form and its work permit, and a K-1's its I-485 too; anywhere else an I-485 or a travel document belongs to a green card road.
    const ownRoadHolds = (k: CaseBasis | null) =>
      k !== null && placed.kind === "receipt" && (ownRoadOfForm(placed.form) === k || ownRoadAlsoFiles(k, placed.form));
    const greenCardOnly = (k: CaseBasis | null) => hasNoGreenCard({ caseBasis: k }) && !ownRoadHolds(k);
    // A number one of the person's own cases already holds is never saved again: a repeat returns that case.
    const own = (await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(500)).filter((c) => c.ownRoad === true || c.ownCase === true);
    const holder = own.find((c) => c[placed.field] === placed.value);
    if (holder) {
      const what = nounOf(placed);
      return { ok: true, message: `Your ${what} is already on ${holder.ownRoad === true ? "your road" : "its own case in Your cases"}.`, caseId: holder._id };
    }
    // A step every road has, while the person has more than one green card case of their own: they say which.
    let chosen: Doc<"cases"> | null = null;
    if (want === null) {
      const roads = own.filter((c) => c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card" && !greenCardOnly(roadKindOf(c)));
      if (roads.length > 1) {
        chosen = args.caseId ? roads.find((c) => c._id === args.caseId) ?? null : null;
        if (!chosen) {
          return {
            ok: false,
            needs: "case",
            message: `You have more than one green card case. Which one is this ${placed.kind === "nvc" ? "number" : "receipt"} for?`,
            choices: roads.map((c) => ({ caseId: c._id, label: caseChoiceLabel(c) })),
          };
        }
      }
    }
    const found = chosen ?? await ensureRoad(ctx, userId, "myRoad.add", want === "family" || hasNoGreenCard({ caseBasis: want }) ? want ?? undefined : undefined);
    const empty = !UNDER_WAY.some((f) => typeof found[f] === "string" && (found[f] as string).length > 0);
    const has = roadKindOf(found);
    // On a TPS or DACA road, a green card step's number (an I-485, a travel document) makes a green card case of its
    // own, as a number of another kind does; an empty road takes it, as any empty road takes a number's kind.
    const kind: CaseBasis | null = want === null && greenCardOnly(has) ? "employment" : want;
    let road = found;
    // Set when the number becomes a case of its own beside the road: the road's kind, or "green card" for a road under
    // way whose kind isn't decided yet.
    let separate: CaseBasis | "green card" | null = null;
    let since: string | null = null;
    if (kind && has !== kind) {
      // A TPS, DACA, naturalization, O-1, OPT or I-751 number never takes over a road under way, its kind decided or not:
      // an I-485 on it would vanish from a road with no green card steps (and a naturalization or I-751 number comes
      // after the card), so an I-751 beside a job road is a case of its own.
      if (empty || (has === null && !hasNoGreenCard({ caseBasis: kind }))) {
        // Nothing on the road says otherwise: it's this number's kind now (an empty job road stays undecided until
        // its category or DOL's side says PERM, caseRoadShown).
        if (kind !== "employment" || found.caseBasis !== undefined) {
          await ctx.db.patch(found._id, { caseBasis: kind, ...(kind === "employment" ? {} : { ebCategory: undefined }), updatedAt: Date.now() });
          road = (await ctx.db.get(found._id)) ?? found;
        }
      } else {
        separate = has ?? "green card";
        // The side case of this kind made before, while this number's slot on it is empty, takes it: one job case
        // beside a family road, never a new one per number.
        const beside = own.find((c) => c.ownCase === true && c.ownRoad !== true && roadKindOf(c) === kind
          && !(typeof c[placed.field] === "string" && (c[placed.field] as string).length > 0));
        if (beside) {
          road = beside;
        } else {
          // A job-based one stays undecided (no kind, no category), so it starts at the petition, never the wage
          // request, until its category or DOL's side says PERM (caseRoadShown); a family, asylum, TPS, DACA or
          // naturalization one takes its kind. A naturalization case beside a green card road with its card starts its
          // first day to file from that card's day (convex/lib/naturalization.ts greenCardDay); the person's own
          // "Resident since" replaces it.
          since = kind === "n400" ? greenCardDay(found) : null;
          const fields = kind === "employment" ? {} : { caseBasis: kind };
          // The day is copied from a date the road already holds (checked when it was saved).
          const id = await insertCaseByCreateRules(ctx, userId, fields, planCaseCreate(fields), "myRoad.add", since ? { residentSinceDate: since } : {});
          await ctx.db.patch(id, { ownCase: true });
          const made = await ctx.db.get(id);
          if (!made) throw new ConvexError("That case couldn't be made just now. Try again in a minute.");
          road = made;
        }
      }
    }

    // The wage request the watch follows sits in the case number box until the PERM is filed: a PERM number takes its place.
    const held = placed.kind === "perm" && holdsWageRequest(road) ? undefined : road[placed.field];
    const label = nounOf(placed);
    if (held === placed.value) return { ok: true, message: `Your ${label} is already on your road.`, caseId: road._id };
    if (typeof held === "string" && held.length > 0) {
      return {
        ok: false,
        message: `Your road already holds a different ${label} (${held}). Change it on My case if this one replaces it.`,
        caseId: road._id,
      };
    }
    // An I-360 or I-526 names the road's category when it has none yet (EB-4, EB-5), so the petition reads its form.
    const category = placed.kind === "receipt" && !road.ebCategory ? (placed.form === "I-360" ? "EB-4" : placed.form === "I-526" ? "EB-5" : null) : null;
    const watched = placed.kind === "perm" ? placed.value : placed.kind === "pwd" ? dolCaseNumberOnUpdate(road, { ...road, pwdCaseNumber: placed.value }) : null;
    await ctx.db.patch(road._id, {
      [placed.field]: placed.value,
      ...(category ? { ebCategory: category } : {}),
      // An NVC number means the green card comes from a consulate, unless the person said otherwise or filed an I-485.
      ...(placed.kind === "nvc" && !road.greenCardPath && !road.i485ReceiptNumber && !road.i485FilingDate ? { greenCardPath: "consular" as const } : {}),
      // The number DOL's status is read for, and that status starts over with it, as an edit's does (cases.update).
      ...(watched !== null && dolNumberKey(watched) !== dolNumberKey(road.caseNumber)
        ? { caseNumber: watched, liveStatus: undefined, liveStatusSeenAt: undefined, liveStatusChangedAt: undefined, liveStatusIsFinal: undefined, dolFiledOn: undefined }
        : {}),
      updatedAt: Date.now(),
    });
    // A later step's number puts the person on that step, whatever is empty before it.
    await restage(ctx, road._id);
    // "a TPS case", "an O-1 case", "an H-4 work permit case": the article by the short name's first letter.
    const aCase = (k: CaseBasis | "green card" | null) => {
      const short = ownRoadShortName(k);
      return short ? `${/^([AEIOU]|H-)/i.test(short) ? "an" : "a"} ${short} case` : null;
    };
    const roadWords =
      separate === "family"
        ? "a family case"
        : separate === "asylum"
          ? "an asylum case"
          : separate === "green card"
            ? "a green card case"
            : (aCase(separate) ?? "a job-based case");
    const where = separate
      ? `Your road is ${roadWords}, so this ${label} is ${aCase(kind) ?? "a green card case"} of its own, in Your cases.` +
        (since ? ` Its first day to file is counted from your green card's start on ${longDay(since)}.` : "")
      : null;

    // Its step's alert, the way watching it anywhere else starts one.
    let alert = "";
    if (placed.kind === "perm") {
      const w = await watchCaseForUser(ctx, userId, placed.value, "road");
      alert = !w.ok ? "" : w.confirmationSent ? " Confirm the email we just sent, and we'll email you when DOL decides it." : " We'll email you when DOL decides it.";
    } else if (placed.kind === "receipt") {
      const email = await accountEmail(ctx, userId);
      if (email) {
        const r = await startReceiptAlert(ctx, userId, email, placed.value, "road");
        alert = r.state === "on" ? " We'll email you when USCIS moves it." : r.state === "pending" ? " Confirm the email we just sent, and we'll email you when USCIS moves it." : "";
      }
    }
    // Held against what the checker already read for it: moved to its form's step or dated, and said here.
    const saved = await ctx.db.get(road._id);
    if (saved && placed.kind === "receipt") {
      const fact = await storedFactFor(ctx, userId, placed.value);
      if (fact) {
        await applyToCase(ctx, saved, fact);
        const after = await ctx.db.get(road._id);
        const check = (after?.receiptChecks as ReceiptChecks | undefined) ?? {};
        const here = Object.values(check).find((c) => c?.receipt === placed.value);
        if (where) return { ok: true, message: `${where}${alert}`, caseId: road._id };
        if (here?.movedFrom) return { ok: true, message: `USCIS's records show this receipt is for Form ${here.form}, so it's on your ${here.form} step.${alert}`, caseId: road._id };
        if (here?.wrongForm) return { ok: true, message: `Added, but USCIS's records show this receipt is for Form ${here.wrongForm}. Check the number against your notice.${alert}`, caseId: road._id };
        if (here?.receivedOn) return { ok: true, message: `Added your ${label}: USCIS received it ${longDay(here.receivedOn)}, and its dates are filled in.${alert}`, caseId: road._id };
      }
    }
    return { ok: true, message: `${where ?? `Added your ${label} to your road.`}${alert}`, caseId: road._id };
  },
});

/** What a number is, in a reader's words. */
function nounOf(placed: Extract<ReturnType<typeof classifyRoadNumber>, { kind: "receipt" | "perm" | "pwd" | "nvc" }>): string {
  if (placed.kind === "receipt") return `${FORM_WORDS[placed.form].split(",")[0]} receipt`;
  return placed.kind === "perm" ? "PERM case" : placed.kind === "nvc" ? "NVC case number" : "wage request";
}

/** The green card road a number belongs to; null for a step every road has (the I-485 and its companions, the NVC). */
function numberKindOf(placed: ReturnType<typeof classifyRoadNumber>): CaseBasis | null {
  if (placed.kind === "perm" || placed.kind === "pwd") return "employment";
  if (placed.kind !== "receipt") return null;
  if (placed.form === "I-130") return "family";
  const own = ownRoadOfForm(placed.form);
  if (own) return own;
  if (placed.form === "I-140" || placed.form === "I-360" || placed.form === "I-526") return "employment";
  return null;
}

/** What kind of road a case is: its picked kind, else job-based once it holds a job road's number or date, else undecided. */
function roadKindOf(c: Doc<"cases">): CaseBasis | null {
  if (c.caseBasis) return c.caseBasis;
  const held = (f: string) => typeof (c as Record<string, unknown>)[f] === "string" && ((c as Record<string, unknown>)[f] as string).length > 0;
  const job = ["caseNumber", "pwdCaseNumber", "i140ReceiptNumber", "pwdFilingDate", "pwdDeterminationDate", "eta9089FilingDate", "eta9089CertificationDate", "i140FilingDate", "i140ApprovalDate"];
  if (c.ebCategory || job.some(held)) return "employment";
  if (held("i821ReceiptNumber") || held("i821FilingDate")) return "tps";
  if (held("i821dReceiptNumber") || held("i821dFilingDate")) return "daca";
  if (held("n400ReceiptNumber") || held("n400FilingDate")) return "n400";
  if (held("o1ReceiptNumber") || held("o1FilingDate")) return "o1";
  if (held("optReceiptNumber") || held("optFilingDate")) return "opt";
  if (held("i751ReceiptNumber") || held("i751FilingDate")) return "i751";
  if (held("otherReceiptNumber") || held("otherFilingDate")) return "other";
  if (held("h4ReceiptNumber") || held("h4FilingDate")) return "h4";
  if (held("k1ReceiptNumber") || held("k1FilingDate")) return "k1";
  return held("i130ReceiptNumber") || held("i130FilingDate") ? "family" : null;
}

/**
 * DOL's status for the PERM case on the person's own road, as DOL's public record printed it when the number was added
 * (src/lib/myCase/fillFromDol.ts), so the home shows it at once instead of "not read yet". Only while nothing is stored:
 * the sweep's own reading replaces it, and a number the road doesn't hold changes nothing.
 */
export const noteDolStatus = mutation({
  args: { caseNumber: v.string(), status: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const status = args.status.trim().toUpperCase();
    if (!/^[A-Z][A-Z ,'-]{1,59}$/.test(status)) return false;
    const number = args.caseNumber.trim().toUpperCase();
    // The road's PERM case, the LCA on the person's own H-1B, or their own H-2 or CW-1 case's labor certification.
    const rows = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(200);
    const road = await ownRoad(ctx, userId);
    const held = road && road.caseNumber === number ? road : rows.find((c) => (c.ownVisa === true && c.lcaCaseNumber === number) || (c.ownCase === true && c.h2CaseNumber === number)) ?? null;
    if (!held || held.liveStatus) return false;
    // No day with it: the record says where the case is, not since when, and the day we read it is never that day.
    // A final status (certified, denied, withdrawn) ends the PERM, so its estimate stops counting down.
    await ctx.db.patch(held._id, { liveStatus: status, ...(isFinalDolStatus(status) || (held.h2CaseNumber === number && SEASONAL_FINAL_STATUSES.has(status)) ? { liveStatusIsFinal: true } : {}) });
    // A certified PERM with no certification day takes DOL's from its quarterly file, when the file holds it
    // (convex/certificationFromDol.ts); the fill checks the case again and writes only an empty day.
    if (held === road && isApproval(status) && !held.eta9089CertificationDate) {
      await ctx.scheduler.runAfter(0, internal.certificationFromDol.fillCaseFromDol, { caseId: held._id });
    }
    return true;
  },
});

/** What the person is working toward, asked once before any number: the road's kind, or their own H-1B. */
export const GOALS = ["perm", "niw", "eb1a", "family", "asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "other", "h1b"] as const;
const GOAL_ROAD: Record<Exclude<(typeof GOALS)[number], "h1b">, { caseBasis: CaseBasis; ebCategory?: "EB-2-NIW" | "EB-1A" }> = {
  perm: { caseBasis: "employment" },
  niw: { caseBasis: "employment", ebCategory: "EB-2-NIW" },
  eb1a: { caseBasis: "employment", ebCategory: "EB-1A" },
  family: { caseBasis: "family" },
  asylum: { caseBasis: "asylum" },
  tps: { caseBasis: "tps" },
  daca: { caseBasis: "daca" },
  n400: { caseBasis: "n400" },
  o1: { caseBasis: "o1" },
  opt: { caseBasis: "opt" },
  i751: { caseBasis: "i751" },
  h4: { caseBasis: "h4" },
  k1: { caseBasis: "k1" },
  other: { caseBasis: "other" },
};

const FAMILY_H1B = "Only your own H-1B can be followed here. Pick another kind for this case.";

/**
 * Sets the road's kind from what the person is working toward, so a self-petition, a family case or an asylum case
 * never shows PERM's steps: only while the road isn't under way (setBasis's rule). An H-1B asks nothing of the road;
 * its numbers make the person's own H-1B when they're added.
 */
export const setGoal = mutation({
  // The case on screen (caseToSetKind). Without one, the road.
  args: { goal: v.union(...GOALS.map((g) => v.literal(g))), caseId: v.optional(v.id("cases")) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const closed = args.goal === "h1b" ? null : closedFor(GOAL_ROAD[args.goal].caseBasis);
    if (closed) return { ok: false, message: closed };
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const onScreen = args.caseId ? await caseToSetKind(ctx, userId, args.caseId) : null;
    if (args.goal === "h1b") {
      // The H-1B this makes is the person's own, never a family member's.
      if (onScreen?.householdRole) return { ok: false, message: FAMILY_H1B };
      // An empty green card case goes: the person's H-1B is its own case, made when its first number is added.
      const road = onScreen ?? (await ownRoad(ctx, userId));
      const empty = road && !UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0) && !road.caseBasis && !road.ebCategory;
      if (road && empty) await ctx.db.patch(road._id, { deletedAt: Date.now(), updatedAt: Date.now() });
      return { ok: true, message: "Add your LCA number or your I-129 receipt, and your H-1B fills in." };
    }
    const want = GOAL_ROAD[args.goal];
    const road = onScreen ?? (await ensureRoad(ctx, userId, "myRoad.setGoal", want.caseBasis));
    if (UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0)) {
      return { ok: false, message: ROAD_KIND_FIXED };
    }
    const fields = { caseBasis: want.caseBasis, ...(want.ebCategory ? { ebCategory: want.ebCategory } : {}) };
    await ctx.db.patch(road._id, { ...fields, ebCategory: want.ebCategory, caseStatus: firstStageOf(fields), updatedAt: Date.now() });
    return { ok: true, message: "Saved." };
  },
});


const roadAskResult = v.object({ ok: v.boolean(), message: v.string() });

async function profileOf(ctx: MutationCtx, userId: Id<"users">): Promise<Doc<"userProfiles"> | null> {
  return await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
}

/**
 * The person's answer to "Is this the case you're waiting on?" (roadAskOf): the case they pick becomes their road,
 * marked so every number they add lands on it. Only a case of their own that can be a road, and never while another
 * case already is; nothing else about the case changes, and the profile keeps which case was chosen.
 */
export const chooseRoad = mutation({
  args: { caseId: v.id("cases") },
  returns: roadAskResult,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const rows = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(200);
    const picked = rows.find((c) => c._id === args.caseId);
    if (!picked) return { ok: false, message: "That case isn't one of yours." };
    const marked = rows.find((c) => c.ownRoad === true);
    if (marked && marked._id !== picked._id) return { ok: false, message: "Another case is already your road. Open it from Your journey." };
    if (!ownRoadCandidates(rows).some((c) => c._id === picked._id)) {
      return { ok: false, message: "That case can't be your green card road. Pick a green card case of your own." };
    }
    if (picked.ownRoad !== true) await ctx.db.patch(picked._id, { ownRoad: true });
    const profile = await profileOf(ctx, userId);
    if (profile) await ctx.db.patch(profile._id, { roadAsk: { answer: "chosen", at: Date.now(), caseId: picked._id } });
    return { ok: true, message: "Saved as your road." };
  },
});

/** "Not now" (asked again a week later) or "None of these" (never asked again); no case changes. */
export const answerRoadAsk = mutation({
  args: { answer: v.union(v.literal("later"), v.literal("none")) },
  returns: roadAskResult,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const profile = await profileOf(ctx, userId);
    if (!profile) return { ok: false, message: "Your account isn't ready yet. Try again in a minute." };
    await ctx.db.patch(profile._id, { roadAsk: { answer: args.answer, at: Date.now() } });
    return { ok: true, message: args.answer === "later" ? "We'll ask again next week." : "Saved." };
  },
});
