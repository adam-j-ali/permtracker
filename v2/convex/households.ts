/**
 * A household view: one account links the cases it keeps for a spouse or children to the main applicant's case, so
 * the family's cases read together (a spouse's I-485 follows the main applicant's). Linking changes nothing a case
 * holds: a linked case keeps its own dates, receipts and alerts, and only `householdOf` and `householdRole` say where it
 * belongs. Unlinking, or deleting either case, takes it out of the view (cases.ts clears the links of a deleted case).
 * A spouse's or child's case can also be started already linked, from the main applicant's case (myRoad.start).
 * The Privacy Policy's Case Data list says so; policy-covers-switches.test.ts holds HOUSEHOLD_OPEN to that line.
 */
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { getCurrentUserId } from "./lib/auth";
import { caseOneLine, givenNameOf, whoseCaseTitle } from "./lib/caseLabel";
import { CASE_TYPE_LABELS, isCaseType } from "./lib/perm/workVisa";
import { canMatch, possibleMatch } from "./lib/possibleMatches";
import { greenCardKindName } from "./lib/road/caseRoadView";
import { readUserCases } from "./lib/userCases";

/** On while the Privacy Policy's Case Data list names the household view (since Dec 7 2026). */
export const HOUSEHOLD_OPEN = true;

/** A household of more than this is refused: a family's cases, never an office's. */
export const HOUSEHOLD_MAX = 10;

const roleValidator = v.union(v.literal("spouse"), v.literal("child"));
export type HouseholdRole = "spouse" | "child";

async function owned(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases"> | null> {
  const c = await ctx.db.get("cases", caseId);
  return c && c.userId === userId && !c.deletedAt ? c : null;
}

const receiptValidator = v.object({ form: v.string(), receipt: v.string() });
const summaryValidator = v.object({
  caseId: v.id("cases"),
  name: v.string(),
  employerName: v.string(),
  caseStatus: v.string(),
  role: v.union(roleValidator, v.null()),
  receipts: v.array(receiptValidator),
  /** The person's own road: named "Your case" on their side, never by its employer. */
  ownRoad: v.optional(v.boolean()),
  /** The name its owner gave the case, when they gave one. */
  roadName: v.optional(v.string()),
});

/** What a household row shows: who, the case's stage, and its receipt numbers. */
export function householdSummary(c: Doc<"cases">, role: HouseholdRole | null) {
  const receipts: { form: string; receipt: string }[] = [];
  for (const [form, receipt] of [
    ["I-130", c.i130ReceiptNumber],
    ["I-140", c.i140ReceiptNumber],
    ["I-485", c.i485ReceiptNumber],
    ["I-485J", c.i485jReceiptNumber],
    ["Work permit", c.eadReceiptNumber],
    ["Travel document", c.apReceiptNumber],
  ] as const) {
    if (receipt) receipts.push({ form, receipt });
  }
  return {
    caseId: c._id,
    // The name its owner gave it comes first, as everywhere the app names a case (lib/caseLabel.ts).
    name: givenNameOf(c).roadName || c.beneficiaryIdentifier || c.employerName || "A case",
    ...givenNameOf(c),
    employerName: c.employerName ?? "",
    caseStatus: String(c.caseStatus),
    role,
    receipts,
    ...(c.ownRoad === true ? { ownRoad: true } : {}),
  };
}

/** The live cases of this account linked to a main applicant's case, up to HOUSEHOLD_MAX. */
export async function membersOf(ctx: QueryCtx, userId: Id<"users">, mainId: Id<"cases">): Promise<Doc<"cases">[]> {
  const out: Doc<"cases">[] = [];
  for await (const c of ctx.db.query("cases").withIndex("by_household", (q) => q.eq("householdOf", mainId))) {
    if (c.userId === userId && !c.deletedAt) out.push(c);
    if (out.length >= HOUSEHOLD_MAX) break;
  }
  return out;
}

/** The household a case belongs to, from either end: the main applicant's case and each linked one, and the other
 * cases of yours that could be linked to it. Null for a case that isn't yours. */
export const forCase = query({
  args: { caseId: v.id("cases") },
  returns: v.union(
    v.object({
      isMain: v.boolean(),
      main: summaryValidator,
      members: v.array(summaryValidator),
      candidates: v.array(v.object({ caseId: v.id("cases"), name: v.string() })),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    if (!HOUSEHOLD_OPEN) return null;
    const userId = await getCurrentUserId(ctx);
    const c = await owned(ctx, userId, args.caseId);
    if (!c) return null;
    const main = (c.householdOf ? await owned(ctx, userId, c.householdOf) : null) ?? c;
    const members = await membersOf(ctx, userId, main._id);
    const taken = new Set<string>([main._id, ...members.map((m) => m._id)]);
    const candidates: { caseId: Id<"cases">; name: string }[] = [];
    for await (const o of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
      if (o.deletedAt || taken.has(o._id) || o.householdOf) continue;
      // A person's own road takes the app's one name for it ("Your green card through family"); a managed case keeps the
      // person and employer it's filed for.
      candidates.push({ caseId: o._id, name: whoseCaseTitle(o) ?? (o.beneficiaryIdentifier || o.employerName || "A case") });
      if (candidates.length >= 50) break;
    }
    return {
      isMain: main._id === c._id,
      main: householdSummary(main, null),
      members: members.map((m) => householdSummary(m, (m.householdRole as HouseholdRole | undefined) ?? null)),
      candidates,
    };
  },
});

/** The most cases one look for a person's others reads, newest first; `more` says when the account holds more. */
const MATCH_READ_MAX = 1_000;

/**
 * The firm's other cases that are possibly the same person's (lib/possibleMatches.ts holds the rule): for the firm to
 * open and judge. It reads only the account's own cases and changes nothing.
 */
export const possibleOthers = query({
  args: { caseId: v.id("cases") },
  returns: v.object({
    matches: v.array(v.object({ caseId: v.id("cases"), name: v.string(), kind: v.string(), caseStatus: v.string(), number: v.union(v.string(), v.null()) })),
    more: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const c = await owned(ctx, userId, args.caseId);
    if (!c || !canMatch(c)) return { matches: [], more: false };
    const read = await readUserCases(ctx, userId, MATCH_READ_MAX);
    const matches = read.cases.flatMap((o) => {
      const why = possibleMatch(c, o);
      if (!why) return [];
      return [{
        caseId: o._id,
        name: caseOneLine(o, "A case"),
        kind: isCaseType(o.caseType) && o.caseType !== "green-card" ? CASE_TYPE_LABELS[o.caseType] : greenCardKindName(o.caseBasis),
        caseStatus: String(o.caseStatus),
        number: why.by === "number" ? why.number : null,
      }];
    });
    return { matches: matches.slice(0, 20), more: read.truncated };
  },
});

const answer = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));

/** Link one of your cases to the main applicant's case, as a spouse's or a child's. */
export const link = mutation({
  args: { mainCaseId: v.id("cases"), caseId: v.id("cases"), role: roleValidator },
  returns: answer,
  handler: async (ctx, args) => {
    if (!HOUSEHOLD_OPEN) return { ok: false as const, message: "The household view isn't available yet." };
    const userId = await getCurrentUserId(ctx);
    const main = await owned(ctx, userId, args.mainCaseId);
    const member = await owned(ctx, userId, args.caseId);
    if (!main || !member) return { ok: false as const, message: "Both cases have to be yours." };
    if (main._id === member._id) return { ok: false as const, message: "A case can't be linked to itself." };
    if (main.householdOf) return { ok: false as const, message: "Link it to the main applicant's case instead." };
    if ((await membersOf(ctx, userId, member._id)).length > 0) {
      return { ok: false as const, message: "That case has its own family linked to it. Unlink them first." };
    }
    if ((await membersOf(ctx, userId, main._id)).length >= HOUSEHOLD_MAX) {
      return { ok: false as const, message: `A household holds up to ${HOUSEHOLD_MAX} linked cases.` };
    }
    await ctx.db.patch("cases", member._id, { householdOf: main._id, householdRole: args.role });
    return { ok: true as const };
  },
});

/** Take a case out of its household. Nothing else about the case changes. */
export const unlink = mutation({
  args: { caseId: v.id("cases") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const c = await owned(ctx, userId, args.caseId);
    if (c?.householdOf) await ctx.db.patch("cases", c._id, { householdOf: undefined, householdRole: undefined });
    return null;
  },
});
