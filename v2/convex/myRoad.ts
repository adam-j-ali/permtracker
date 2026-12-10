/**
 * A person's own road: one saved case per person (their household's members each have their own), which every number
 * they add lands on. Adding a number puts it on its step (convex/lib/roadNumbers.ts) and starts that step's alert: a
 * PERM case's DOL watch, a receipt's USCIS alert. Dates are never asked for here: DOL, our receipt checks and the
 * person's own USCIS account fill them.
 */
import { restage } from "./lib/caseRestage";
import { applyToCase, storedFactFor } from "./lib/receiptReconcileStore";
import { longDay, type ReceiptChecks } from "./lib/receiptReconcile";
import { ConvexError, v } from "convex/values";

import { mutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { watchCaseForUser } from "./caseAlerts";
import { accountEmail, startReceiptAlert } from "./caseReceipts";
import { insertCaseByCreateRules, planCaseCreate } from "./cases";
import { getCurrentUserId } from "./lib/auth";
import { rateLimiter } from "./rateLimitConfig";
import { FORM_WORDS, classifyRoadNumber } from "./lib/roadNumbers";
import { pickOwnRoad } from "./lib/ownRoad";
import { CASE_BASES, caseBasisOf, type CaseBasis } from "./lib/perm/greenCard";
import { firstStageOf } from "./lib/perm/statusCalculation";

const caseBasisArg = v.union(...CASE_BASES.map((b) => v.literal(b)));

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

/**
 * The road with no number yet: someone who hasn't got their case number to hand starts from what they know (the
 * filing dates, the employer, the category) on their own case page, and adds the number whenever they find it.
 */
export const start = mutation({
  args: { basis: v.optional(caseBasisArg) },
  returns: v.object({ caseId: v.id("cases") }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const road = await ensureRoad(ctx, userId, "myRoad.start", args.basis);
    return { caseId: road._id };
  },
});

/** The facts that put a road under way: any of them saved and its kind can no longer change. */
const UNDER_WAY = [
  "caseNumber", "pwdCaseNumber", "i130ReceiptNumber", "i140ReceiptNumber", "i485ReceiptNumber", "i589ReceiptNumber",
  "pwdFilingDate", "eta9089FilingDate", "i130FilingDate", "i140FilingDate", "i485FilingDate", "i589FilingDate", "nvcReceivedDate",
] as const;

/**
 * The kind of case the road is (a job, family, asylum), picked on the person's own case page. A case's kind is fixed
 * once it's under way (basisChangeRefused); an empty road isn't yet, so its kind may still be picked.
 */
export const setBasis = mutation({
  args: { basis: caseBasisArg },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const road = await ensureRoad(ctx, userId, "myRoad.setBasis", args.basis);
    if (caseBasisOf(road) === args.basis) return { ok: true, message: "Saved." };
    if (UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0)) {
      return { ok: false, message: "Your road already has a step filled in, so its kind can't change. Remove those numbers and dates first." };
    }
    await ctx.db.patch(road._id, { caseBasis: args.basis, caseStatus: firstStageOf({ caseBasis: args.basis }), updatedAt: Date.now() });
    return { ok: true, message: "Saved." };
  },
});

const result = v.object({
  ok: v.boolean(),
  message: v.string(),
  /** "needsForm": a USCIS receipt whose form the person picks before it's added. */
  needs: v.optional(v.literal("form")),
  caseId: v.optional(v.id("cases")),
});

export const add = mutation({
  args: { number: v.string(), form: v.optional(v.string()) },
  returns: result,
  handler: async (ctx, args): Promise<typeof result.type> => {
    if (args.number.length > 64) return { ok: false, message: "That's longer than any case or receipt number." };
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });

    const placed = classifyRoadNumber(args.number, args.form ?? null);
    if (placed.kind === "other") return { ok: false, message: placed.message };
    if (placed.kind === "needsForm") return { ok: false, needs: "form", message: "Which form is this receipt for?" };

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

    // The road the number belongs to (numberKindOf): an empty or undecided road takes its kind; a road under way of
    // another kind never takes it, and it becomes a green card case of its own (an I-140 beside a family I-130).
    const want = numberKindOf(placed);
    const found = await ensureRoad(ctx, userId, "myRoad.add", want === "family" ? "family" : undefined);
    const empty = !UNDER_WAY.some((f) => typeof found[f] === "string" && (found[f] as string).length > 0);
    const has = roadKindOf(found);
    let road = found;
    let separate: CaseBasis | null = null;
    if (want && has !== want) {
      if (empty || has === null) {
        // Nothing on the road says otherwise: it's this number's kind now (an empty job road stays undecided until
        // its category or DOL's side says PERM, caseRoadShown).
        if (want !== "employment" || found.caseBasis !== undefined) {
          await ctx.db.patch(found._id, { caseBasis: want, ...(want === "employment" ? {} : { ebCategory: undefined }), updatedAt: Date.now() });
          road = (await ctx.db.get(found._id)) ?? found;
        }
      } else {
        separate = has;
        // A job-based one stays undecided (no kind, no category), so it starts at the petition, never the wage request,
        // until its category or DOL's side says PERM (caseRoadShown); a family or asylum one takes its kind.
        const fields = want === "employment" ? {} : { caseBasis: want };
        const id = await insertCaseByCreateRules(ctx, userId, fields, planCaseCreate(fields), "myRoad.add", {});
        await ctx.db.patch(id, { ownCase: true });
        const made = await ctx.db.get(id);
        if (!made) throw new ConvexError("That case couldn't be made just now. Try again in a minute.");
        road = made;
      }
    }

    const held = road[placed.field];
    const label = placed.kind === "receipt" ? `${FORM_WORDS[placed.form].split(",")[0]} receipt` : placed.kind === "perm" ? "PERM case" : "wage request";
    if (held === placed.value) return { ok: true, message: `Your ${label} is already on your road.`, caseId: road._id };
    if (typeof held === "string" && held.length > 0) {
      return {
        ok: false,
        message: `Your road already holds a different ${label} (${held}). Change it on My case if this one replaces it.`,
        caseId: road._id,
      };
    }
    await ctx.db.patch(road._id, { [placed.field]: placed.value, updatedAt: Date.now() });
    // A later step's number puts the person on that step, whatever is empty before it.
    await restage(ctx, road._id);
    const where = separate
      ? `Your road is ${separate === "family" ? "a family case" : separate === "asylum" ? "an asylum case" : "a job-based case"}, so this ${label} is a green card case of its own, in Your cases.`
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

/** The green card road a number belongs to; null for a step every road has (the I-485 and its companions). */
function numberKindOf(placed: ReturnType<typeof classifyRoadNumber>): CaseBasis | null {
  if (placed.kind === "perm" || placed.kind === "pwd") return "employment";
  if (placed.kind !== "receipt") return null;
  if (placed.form === "I-130") return "family";
  if (placed.form === "I-140") return "employment";
  return null;
}

/** What kind of road a case is: its picked kind, else job-based once it holds a job road's number or date, else undecided. */
function roadKindOf(c: Doc<"cases">): CaseBasis | null {
  if (c.caseBasis) return c.caseBasis;
  const held = (f: string) => typeof (c as Record<string, unknown>)[f] === "string" && ((c as Record<string, unknown>)[f] as string).length > 0;
  const job = ["caseNumber", "pwdCaseNumber", "i140ReceiptNumber", "pwdFilingDate", "pwdDeterminationDate", "eta9089FilingDate", "eta9089CertificationDate", "i140FilingDate", "i140ApprovalDate"];
  if (c.ebCategory || job.some(held)) return "employment";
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
    // The road's PERM case, or the LCA on the person's own H-1B.
    const rows = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(200);
    const road = await ownRoad(ctx, userId);
    const held = road && road.caseNumber === number ? road : rows.find((c) => c.ownVisa === true && c.lcaCaseNumber === number) ?? null;
    if (!held || held.liveStatus) return false;
    // No day with it: the record says where the case is, not since when, and the day we read it is never that day.
    await ctx.db.patch(held._id, { liveStatus: status });
    return true;
  },
});

/** What the person is working toward, asked once before any number: the road's kind, or their own H-1B. */
export const GOALS = ["perm", "niw", "eb1a", "family", "asylum", "h1b"] as const;
const GOAL_ROAD: Record<Exclude<(typeof GOALS)[number], "h1b">, { caseBasis: CaseBasis; ebCategory?: "EB-2-NIW" | "EB-1A" }> = {
  perm: { caseBasis: "employment" },
  niw: { caseBasis: "employment", ebCategory: "EB-2-NIW" },
  eb1a: { caseBasis: "employment", ebCategory: "EB-1A" },
  family: { caseBasis: "family" },
  asylum: { caseBasis: "asylum" },
};

/**
 * Sets the road's kind from what the person is working toward, so a self-petition, a family case or an asylum case
 * never shows PERM's steps: only while the road isn't under way (setBasis's rule). An H-1B asks nothing of the road;
 * its numbers make the person's own H-1B when they're added.
 */
export const setGoal = mutation({
  args: { goal: v.union(...GOALS.map((g) => v.literal(g))) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    if (args.goal === "h1b") {
      // An empty green card road goes: the person's H-1B is its own case, made when its first number is added.
      const road = await ownRoad(ctx, userId);
      const empty = road && !UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0) && !road.caseBasis && !road.ebCategory;
      if (road && empty) await ctx.db.patch(road._id, { deletedAt: Date.now(), updatedAt: Date.now() });
      return { ok: true, message: "Add your LCA number or your I-129 receipt, and your H-1B fills in." };
    }
    const want = GOAL_ROAD[args.goal];
    const road = await ensureRoad(ctx, userId, "myRoad.setGoal", want.caseBasis);
    if (UNDER_WAY.some((f) => typeof road[f] === "string" && (road[f] as string).length > 0)) {
      return { ok: false, message: "Your road already has a step filled in, so its kind can't change. Remove those numbers and dates first." };
    }
    const fields = { caseBasis: want.caseBasis, ...(want.ebCategory ? { ebCategory: want.ebCategory } : {}) };
    await ctx.db.patch(road._id, { ...fields, ebCategory: want.ebCategory, caseStatus: firstStageOf(fields), updatedAt: Date.now() });
    return { ok: true, message: "Saved." };
  },
});

