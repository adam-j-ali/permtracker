/**
 * Database-side rules for a case shared with a client, shared by convex/clientCaseLinks.ts and account and case
 * deletion (convex/lib/deletion.ts): whether a link's case is still there to read, and the ways a link ends.
 *
 * @module
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { disableForEmail } from "../emailPrefs";
import { CLIENT_LINK_OPEN, clientReadsWhole, ENDED_KEEP_MS, LIVE_LINKS_PER_CASE, SHARED_CASES_MAX, sharedDatesOpen } from "./clientCaseLinks";
import { suggestionsWaiting } from "./suggestedDates";

/**
 * Rows one case holds at most: its live links and the ended ones still on the owner's card. A new invitation makes
 * room by deleting the oldest ended rows (clientCaseLinks.admitInvite), so a read of this many is always the whole.
 */
export const ROWS_PER_CASE = LIVE_LINKS_PER_CASE * 10;

/** A link's case, while it's live, still the owner's, and the owner's account is live too; null otherwise. */
export async function linkedCase(
  ctx: QueryCtx | MutationCtx,
  row: Pick<Doc<"clientCaseLinks">, "caseId" | "ownerId">,
): Promise<Doc<"cases"> | null> {
  const caseDoc = await ctx.db.get("cases", row.caseId);
  if (!caseDoc || caseDoc.userId !== row.ownerId || caseDoc.deletedAt !== undefined) return null;
  const owner = await ctx.db.get("users", row.ownerId);
  if (!owner || owner.deletedAt !== undefined) return null;
  return caseDoc;
}

/**
 * The cases whose dates join the client's own calendar, Monday email and search: the ones a firm shared with them and
 * they accepted, newest first. None while SHARED_DATES_OPEN is off, and never one a person shared of their own
 * (`ownShare`), which the policy's line isn't about. A case the client's page can't read whole (a work visa's, or one
 * made an asylum, TPS or DACA case since) is left out, so no step of it is ever guessed at.
 */
export async function casesSharedIn(ctx: QueryCtx, clientId: Id<"users">): Promise<{ row: Doc<"clientCaseLinks">; caseDoc: Doc<"cases"> }[]> {
  if (!CLIENT_LINK_OPEN || !sharedDatesOpen()) return [];
  const rows = await ctx.db
    .query("clientCaseLinks")
    .withIndex("by_clientId", (q) => q.eq("clientId", clientId))
    .order("desc")
    .take(SHARED_CASES_MAX);
  const out: { row: Doc<"clientCaseLinks">; caseDoc: Doc<"cases"> }[] = [];
  for (const row of rows) {
    if (row.status !== "accepted" || row.ownShare === true) continue;
    const caseDoc = await linkedCase(ctx, row);
    if (caseDoc && clientReadsWhole(caseDoc)) out.push({ row, caseDoc });
  }
  return out;
}

/** The address an account's alerts go to, as the case alerts store it; null for an account without one. */
export async function accountAlertAddress(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<string | null> {
  const user = await ctx.db.get("users", userId);
  const email = user?.email?.trim().toLowerCase();
  return email ? email : null;
}

/**
 * Stop the DOL status alert the client turned on through this link (`alertNumber`), the way its own email's stop does
 * (disableForEmail): the case leaves the client's account, and its alerts with it. An alert the client already had
 * before is never set as the link's, so it stays.
 */
export async function stopLinkAlert(ctx: MutationCtx, row: Doc<"clientCaseLinks">): Promise<void> {
  if (!row.alertNumber || !row.clientId) return;
  const email = await accountAlertAddress(ctx, row.clientId);
  if (!email) return;
  const alert = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email_case", (q) => q.eq("email", email).eq("caseNumber", row.alertNumber!))
    .first();
  if (alert && alert.unsubscribedAt === undefined) await disableForEmail(ctx, email, "case", alert._id);
}

/** Every accepted link of a case kept for a client. */
export async function clientLinksOf(ctx: QueryCtx | MutationCtx, c: Doc<"cases">): Promise<Doc<"clientCaseLinks">[]> {
  const rows = await ctx.db.query("clientCaseLinks").withIndex("by_caseId", (q) => q.eq("caseId", c._id)).take(ROWS_PER_CASE);
  return rows.filter((r) => r.status === "accepted" && r.ownerId === c.userId && r.ownShare !== true);
}

export const SUGGESTION_NOTICE = "Your client suggested a date";

/** The owner's unread notice that a client suggested a date for this case (convex/suggestedDates.ts). */
export async function unreadSuggestionNotice(ctx: QueryCtx | MutationCtx, c: Doc<"cases">): Promise<Doc<"notifications"> | undefined> {
  const recent = await ctx.db.query("notifications").withIndex("by_case_id", (q) => q.eq("caseId", c._id)).order("desc").take(50);
  return recent.find((n) => n.userId === c.userId && !n.isRead && n.title === SUGGESTION_NOTICE);
}

/** That notice is read once no suggestion waits: answered, taken back, or gone with its link. */
export async function settleSuggestionNotice(ctx: MutationCtx, caseId: Id<"cases">): Promise<void> {
  const c = await ctx.db.get("cases", caseId);
  const notice = c ? await unreadSuggestionNotice(ctx, c) : undefined;
  if (!c || !notice || (await clientLinksOf(ctx, c)).some((r) => suggestionsWaiting(c, r).length > 0)) return;
  const now = Date.now();
  await ctx.db.patch("notifications", notice._id, { isRead: true, readAt: now, updatedAt: now });
}

/** The owner's end, a case's deletion or an account's: the link's alert stops and the row goes. */
export async function deleteLink(ctx: MutationCtx, row: Doc<"clientCaseLinks">): Promise<void> {
  await stopLinkAlert(ctx, row);
  await ctx.db.delete("clientCaseLinks", row._id);
  if (row.suggestedDates) await settleSuggestionNotice(ctx, row.caseId);
}

/**
 * The client's end, declining an invitation or leaving a link they accepted (or their account going): the alert the
 * link started stops, the address, the key and the client's account are erased from the row, and it stays as ended
 * for ENDED_KEEP_DAYS, so the owner's card says so.
 */
export async function endLinkByClient(ctx: MutationCtx, row: Doc<"clientCaseLinks">, now: number): Promise<void> {
  await stopLinkAlert(ctx, row);
  // Patching a field to undefined deletes it.
  await ctx.db.patch("clientCaseLinks", row._id, {
    status: "ended",
    endedBy: "client",
    endedAt: now,
    expiresAt: now + ENDED_KEEP_MS,
    email: undefined,
    tokenHash: undefined,
    clientId: undefined,
    alertNumber: undefined,
    accountReceipts: undefined,
    suggestedDates: undefined,
    suggestionMailOn: undefined,
  });
  if (row.suggestedDates) await settleSuggestionNotice(ctx, row.caseId);
}

/** Every link of the given cases, deleted: run when a case is deleted, as the Privacy Policy says. */
export async function deleteCaseClientLinks(ctx: MutationCtx, caseIds: readonly Id<"cases">[]): Promise<number> {
  let n = 0;
  for (const caseId of caseIds) {
    for await (const row of ctx.db.query("clientCaseLinks").withIndex("by_caseId", (q) => q.eq("caseId", caseId))) {
      await deleteLink(ctx, row);
      n += 1;
    }
  }
  return n;
}

/**
 * An account's links when the account goes: every link it made is deleted, and every link it accepted ends as the
 * client's end does, so the owner's card says the link ended and nothing more.
 */
export async function clientLinksGoWithAccount(ctx: MutationCtx, userId: Id<"users">): Promise<number> {
  let n = 0;
  for await (const row of ctx.db.query("clientCaseLinks").withIndex("by_ownerId", (q) => q.eq("ownerId", userId))) {
    await deleteLink(ctx, row);
    n += 1;
  }
  const now = Date.now();
  const accepted: Doc<"clientCaseLinks">[] = [];
  for await (const row of ctx.db.query("clientCaseLinks").withIndex("by_clientId", (q) => q.eq("clientId", userId))) {
    accepted.push(row);
  }
  for (const row of accepted) {
    await endLinkByClient(ctx, row, now);
    n += 1;
  }
  return n;
}
