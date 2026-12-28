/**
 * Whose cases a signed-in person works on: their own, or, as a colleague, those of a firm's account that invited them
 * (convex/team.ts).
 *
 * `getCurrentUserId` (./auth.ts) still answers with the person themselves, everywhere. Only a function that asks here
 * lets a colleague in, so one that doesn't keeps to the person's own account: a gap, never a leak.
 * convex/__tests__/teamAccess.test.ts lists every function that asks, so letting a colleague into another is a reviewed line.
 *
 * - A LIST follows which account the person is working in (`casesAccount`), set with the switch at the top of the app.
 * - ONE CASE opens by whose it is (`accessToCase`), whichever account they're in, so a link to it always works.
 * - A case the account holder marked as their own, or their household's, is never a colleague's to see.
 * - It ends at once when either side ends it, when the firm's account is locked or deleted, and while TEAM_OPEN is off.
 *
 * @module
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { lockedByAdmin } from "./accountLock";
import { getCurrentUserIdOrNull } from "./auth";
import { isOwnCaseMarked } from "./caseWhose";
import { teamOpen } from "./team";
import { readUserCases, type UserCasesRead } from "./userCases";

export interface CaseAccount {
  /** The account the cases belong to. */
  accountId: Id<"users">;
  /** The signed-in person. */
  actorId: Id<"users">;
  /** Set when they work on them as the account's colleague, with the address they were invited at. */
  colleague: { email: string } | null;
}

/** The person's place on a firm's team, while it's good: joined, the switch on, and the firm's account open. */
export async function membershipOf(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<Doc<"teamMembers"> | null> {
  if (!teamOpen()) return null;
  const row = await ctx.db
    .query("teamMembers")
    .withIndex("by_memberId", (q) => q.eq("memberId", userId))
    .first();
  if (!row || row.state !== "member") return null;
  const firm = await ctx.db.get("users", row.firmId);
  return firm && firm.deletedAt === undefined && !(await lockedByAdmin(ctx, row.firmId)) ? row : null;
}

const asColleague = (place: Doc<"teamMembers">, actorId: Id<"users">): CaseAccount => ({
  accountId: place.firmId,
  actorId,
  colleague: { email: place.email ?? "" },
});

/** Whose cases a list shows, or null when signed out. */
export async function casesAccountOrNull(ctx: QueryCtx | MutationCtx): Promise<CaseAccount | null> {
  const actorId = await getCurrentUserIdOrNull(ctx);
  if (actorId === null) return null;
  const place = await membershipOf(ctx, actorId);
  return place?.working ? asColleague(place, actorId) : { accountId: actorId, actorId, colleague: null };
}

/** Whose cases a new case joins. @throws when signed out. */
export async function casesAccount(ctx: QueryCtx | MutationCtx): Promise<CaseAccount> {
  const account = await casesAccountOrNull(ctx);
  if (!account) throw new Error("not authenticated");
  return account;
}

/** Whether a case is there for them: every case of their own, and as a colleague none the holder marked as their own. */
export const shows = (account: CaseAccount, c: Doc<"cases">) => account.colleague === null || !isOwnCaseMarked(c);

/** The account's live cases, as `readUserCases` reads them, less any a colleague doesn't see. */
export async function readAccountCases(ctx: Pick<QueryCtx, "db" | "meta">, account: CaseAccount, max?: number): Promise<UserCasesRead> {
  const read = await readUserCases(ctx, account.accountId, max);
  return account.colleague ? { ...read, cases: read.cases.filter((c) => shows(account, c)) } : read;
}

/** How the signed-in person may open this case: as its account, as a colleague of it, or null. */
export async function accessToCase(ctx: QueryCtx | MutationCtx, c: Doc<"cases"> | null): Promise<CaseAccount | null> {
  const actorId = await getCurrentUserIdOrNull(ctx);
  if (!c || actorId === null) return null;
  if (c.userId === actorId) return { accountId: actorId, actorId, colleague: null };
  const place = await membershipOf(ctx, actorId);
  if (place?.firmId !== c.userId) return null;
  const account = asColleague(place, actorId);
  return shows(account, c) ? account : null;
}

/** As verifyOwnership (./auth.ts), for a function a colleague may use too, in the same words. */
export async function verifyCaseAccess(ctx: QueryCtx | MutationCtx, c: Doc<"cases"> | null): Promise<CaseAccount> {
  if (!c) throw new Error("case not found");
  if ((await getCurrentUserIdOrNull(ctx)) === null) throw new Error("not authenticated");
  const account = await accessToCase(ctx, c);
  if (!account) throw new Error("Access denied: you do not own this case");
  return account;
}
