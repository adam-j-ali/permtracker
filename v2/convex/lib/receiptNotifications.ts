/**
 * The signed-in app's notifications list hears what the receipt alerts and block follows email: a watched receipt's
 * new status (convex/uscisAlerts.ts recordResults) and a followed block's news (convex/blockAlerts.ts recordTold).
 * The email stays the alert's own (`emailSent` is false here); this adds the same news to the bell for the account
 * whose address it went to.
 *
 * Only an account that proved the address gets it, the rule emailPrefs.mine keeps: an account whose code was never
 * entered may hold someone else's address, and what's watched there is theirs. The notice links the account's own
 * case that holds the receipt (or a receipt in the block) when there is one.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getUserByEmail, isEmailVerified } from "./auth";
import { receiptsOfCase } from "./caseReceipts";
import { isFinalGroup } from "./uscisWatch";

/** The cases one notice looks through for the receipt it's about: a firm's caseload, bounded. */
const CASES_SCANNED = 500;

async function provedAccount(ctx: MutationCtx, email: string): Promise<Doc<"users"> | null> {
  const user = await getUserByEmail(ctx, email);
  if (!user || user.deletedAt) return null;
  return (await isEmailVerified(ctx, user._id)) ? user : null;
}

/** The account's first live case holding a receipt that `match` accepts. */
async function caseHolding(
  ctx: MutationCtx,
  userId: Id<"users">,
  match: (receipt: string) => boolean,
): Promise<Id<"cases"> | undefined> {
  const cases = await ctx.db
    .query("cases")
    .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
    .take(CASES_SCANNED);
  return cases.find((c) => receiptsOfCase(c).some((r) => match(r.receipt)))?._id;
}

async function insert(
  ctx: MutationCtx,
  n: { userId: Id<"users">; caseId?: Id<"cases">; type: "status_change" | "system"; title: string; message: string; high: boolean },
): Promise<Id<"notifications">> {
  const now = Date.now();
  return await ctx.db.insert("notifications", {
    userId: n.userId,
    ...(n.caseId ? { caseId: n.caseId } : {}),
    type: n.type,
    title: n.title,
    message: n.message,
    priority: n.high ? "high" : "normal",
    isRead: false,
    emailSent: false,
    createdAt: now,
    updatedAt: now,
  });
}

/** A watched receipt's new status, in the bell of the account behind `email`. Null when no proved account holds it. */
export async function notifyReceiptChange(
  ctx: MutationCtx,
  args: { email: string; receipt: string; status: string; group: string; form?: string | null },
): Promise<Id<"notifications"> | null> {
  const user = await provedAccount(ctx, args.email);
  if (!user) return null;
  const caseId = await caseHolding(ctx, user._id, (r) => r === args.receipt);
  const which = args.form ? `your ${args.form} receipt ${args.receipt}` : `receipt ${args.receipt}`;
  return await insert(ctx, {
    userId: user._id,
    caseId,
    type: "status_change",
    title: "USCIS updated a receipt",
    message: `USCIS now shows “${args.status}” for ${which}.`,
    high: isFinalGroup(args.group),
  });
}

/** A followed block's news, in the bell of the account behind `email`. Null when no proved account holds it. */
export async function notifyBlockNews(
  ctx: MutationCtx,
  args: { email: string; block: string; title: string; message: string },
): Promise<Id<"notifications"> | null> {
  const user = await provedAccount(ctx, args.email);
  if (!user) return null;
  const caseId = await caseHolding(ctx, user._id, (r) => r.startsWith(args.block));
  return await insert(ctx, { userId: user._id, caseId, type: "system", title: args.title, message: args.message, high: false });
}
