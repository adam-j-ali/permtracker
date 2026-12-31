/**
 * Which of a firm's cases USCIS updated, and when: for the case list's column, the home's card and the quiet list.
 *
 * Two sources, never mixed up. What the signed-in person saved themselves (their own `uscisAccountReads`, matched to a
 * case by the receipt it holds now), and what a client chose to show the firm for that case (`shownByClient`, the same
 * rule the case page reads by, so a link ended or a choice taken back is gone at once). Live cases only: never a
 * deleted, closed or sample one. A colleague on the team sees what they saved themselves, since a client shows the
 * account to its owner.
 */
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { shownByClient } from "./clientCaseLinks";
import { casesAccountOrNull, readAccountCases, type CaseAccount } from "./lib/caseAccount";
import { receiptsOfCase } from "./lib/caseReceipts";
import { lastUpdate, type LastUpdate } from "./lib/lastUpdates";
import { isAddedCase } from "./lib/liveCases";
import { easternDay } from "./lib/time";
import { updateLines, type AccountUpdateLine } from "./lib/uscisAccountUpdates";

/** The most saved receipts and client links one read looks at. */
export const FIRM_READS_MAX = 2_000;
export const FIRM_LINKS_MAX = 1_000;

/** Each case's own saved updates, as a reader: what the signed-in person saved, by the receipts the case holds now; null when none of them is saved. */
export async function savedUpdates(ctx: QueryCtx, actorId: Id<"users">): Promise<(c: Parameters<typeof receiptsOfCase>[0]) => AccountUpdateLine[] | null> {
  const reads = await ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", actorId)).take(FIRM_READS_MAX);
  const byReceipt = new Map(reads.map((r) => [r.receipt, r] as const));
  return (c) => {
    const own = receiptsOfCase(c).flatMap((r) => byReceipt.get(r.receipt) ?? []);
    return own.length > 0 ? own.flatMap((r) => updateLines(r)) : null;
  };
}

/** The last update of each live case among `cases` that has a saved or shown account. */
export async function lastUpdatesFor(ctx: QueryCtx, account: CaseAccount, cases: readonly Doc<"cases">[]): Promise<Map<Id<"cases">, LastUpdate>> {
  const [savedOn, links] = await Promise.all([
    savedUpdates(ctx, account.actorId),
    ctx.db.query("clientCaseLinks").withIndex("by_ownerId", (q) => q.eq("ownerId", account.accountId)).take(FIRM_LINKS_MAX),
  ]);
  const linksOf = new Map<Id<"cases">, Doc<"clientCaseLinks">[]>();
  if (account.actorId === account.accountId) {
    for (const row of links) if (row.accountReceipts?.length) linksOf.set(row.caseId, [...(linksOf.get(row.caseId) ?? []), row]);
  }
  const today = easternDay();
  const out = new Map<Id<"cases">, LastUpdate>();
  for (const c of cases) {
    if (!isAddedCase(c) || c.caseStatus === "closed") continue;
    const own = savedOn(c);
    const shown = [];
    for (const row of linksOf.get(c._id) ?? []) shown.push(...(await shownByClient(ctx, row, account.accountId, c)));
    if (!own && shown.length === 0) continue;
    out.set(
      c._id,
      lastUpdate(own, shown.length > 0 ? shown.flatMap((b) => b.account.updates) : null, today),
    );
  }
  return out;
}

export const lastUpdateValidator = v.object({
  lastOn: v.union(v.string(), v.null()),
  silent: v.boolean(),
  code: v.union(v.string(), v.null()),
  meaning: v.string(),
  week: v.number(),
  month: v.number(),
  from: v.union(v.literal("firm"), v.literal("client"), v.literal("both")),
  savedOn: v.union(v.string(), v.null()),
});

/** Every live case with a saved or shown account, the newest update first and those with none last. */
export const lastUpdatesForFirm = query({
  args: {},
  returns: v.array(v.object({ caseId: v.id("cases"), ...lastUpdateValidator.fields })),
  handler: async (ctx) => {
    const account = await casesAccountOrNull(ctx);
    if (!account) return [];
    const found = await lastUpdatesFor(ctx, account, (await readAccountCases(ctx, account)).cases);
    return [...found]
      .map(([caseId, u]) => ({ caseId, ...u }))
      .sort((a, b) => (b.lastOn ?? "").localeCompare(a.lastOn ?? ""));
  },
});
