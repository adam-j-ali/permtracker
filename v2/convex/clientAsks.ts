/**
 * A law firm asks its client for something on a case it shares with them: one line and a day. The client reads it on the
 * shared case, on their calendar and in their Monday email, and ticks it; the firm sees that it's done and when. Words
 * and a day are all that cross, and the client types nothing back. Nothing on the case changes, and a day here is never a
 * legal deadline.
 *
 * The asks sit on the link between the two accounts (clientCaseLinks.asks), so they go when it does; a ticked one goes
 * ASK_DONE_KEEP_DAYS after its tick. A person sharing their own case (`ownShare`) can't ask. A colleague on the firm's
 * team who may change the case may ask too (lib/caseAccount.ts), and is never told the address the client was invited at.
 * Off until the Privacy Policy describes it (clientAsksOpen, lib/clientAsks.ts).
 */
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { myLink } from "./clientCaseLinks";
import { admitConfirmation } from "./confirmationQueue";
import { lockedByAdmin } from "./lib/accountLock";
import { clientAsksWanted } from "./lib/accountMailWanted";
import { noteRefusal } from "./lib/alertBudgets";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { accessToCase } from "./lib/caseAccount";
import { caseTitle } from "./lib/caseLabel";
import { ASK_OPEN_MAX, askProblem, askWords, clientAsksOpen, openAsks, outsideAskWords, type ClientAsk } from "./lib/clientAsks";
import { CLIENT_LINK_OPEN, sharedCasePath } from "./lib/clientCaseLinks";
import { ASK_DONE_NOTICE, askedOf, clientLinksOf, firmCaseName, linkedCase, settleAskNotice, storeAsks, tellCaseAccount } from "./lib/clientCaseLinkStore";
import { buildUserNotificationPrefs } from "./lib/notificationHelpers";
import { easternDay } from "./lib/time";
import { rateLimiter } from "./rateLimitConfig";

const open = () => CLIENT_LINK_OPEN && clientAsksOpen();
const answerV = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));
type Answer = { ok: true } | { ok: false; message: string };
const no = (message: string): Answer => ({ ok: false, message });

/** The client's email waits this long, so things asked one after another go in one. */
const EMAIL_WAIT_MS = 10 * 60_000;
const NOT_OPEN = "Asking your client isn't available yet.";
const NOT_YOURS = "That case isn't one of yours.";
const NOT_SHARED = "That case isn't shared with you.";

const askV = v.object({ id: v.string(), words: v.string(), day: v.string(), doneAt: v.union(v.number(), v.null()) });
/** Waiting ones first, soonest first, then the ticked, latest first. */
const shown = (row: Pick<Doc<"clientCaseLinks">, "asks">) => {
  const done = (row.asks ?? []).filter((a) => a.doneAt !== undefined).sort((a, b) => b.doneAt! - a.doneAt!);
  return [...openAsks(row), ...done].map(({ id, words, day, doneAt }) => ({ id, words, day, doneAt: doneAt ?? null }));
};

/** The accepted client link a person who may change its case asks through, or null. */
async function firmLink(ctx: QueryCtx | MutationCtx, linkId: Id<"clientCaseLinks">) {
  const row = await ctx.db.get("clientCaseLinks", linkId);
  if (!row || row.status !== "accepted" || row.ownShare === true) return null;
  const caseDoc = await linkedCase(ctx, row);
  return caseDoc && (await accessToCase(ctx, caseDoc)) ? { row, caseDoc } : null;
}

/** The firm asks. The client's email goes once a day for a shared case at most, and carries no words. */
export const ask = mutation({
  args: { linkId: v.id("clientCaseLinks"), words: v.string(), day: v.string() },
  returns: answerV,
  handler: async (ctx, args): Promise<Answer> => {
    const userId = await getCurrentUserId(ctx);
    if (!open()) return no(NOT_OPEN);
    const found = await firmLink(ctx, args.linkId);
    if (!found) throw new ConvexError(NOT_YOURS);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const { row } = found;
    const today = easternDay();
    const words = askWords(args.words);
    const problem = askProblem(words, args.day, today);
    if (problem) return no(problem);
    if (openAsks(row).length >= ASK_OPEN_MAX) return no(`${ASK_OPEN_MAX} are waiting already, the most a client holds. Take one back first.`);
    const now = Date.now();
    const id = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await storeAsks(ctx, row._id, [...(row.asks ?? []), { id, words, day: args.day, askedAt: now }], now);
    if (row.askMailOn !== today) {
      await ctx.db.patch("clientCaseLinks", row._id, { askMailOn: today });
      await ctx.scheduler.runAfter(EMAIL_WAIT_MS, internal.notificationActions.sendClientAskEmail, { linkId: row._id });
    }
    return { ok: true };
  },
});

/** The firm takes one back: it leaves the client's pages at once. */
export const takeBack = mutation({
  args: { linkId: v.id("clientCaseLinks"), askId: v.string() },
  returns: v.null(),
  handler: async (ctx, { linkId, askId }) => {
    await getCurrentUserId(ctx);
    const found = await firmLink(ctx, linkId);
    if (!found) throw new ConvexError(NOT_YOURS);
    await storeAsks(ctx, linkId, (found.row.asks ?? []).filter((a) => a.id !== askId));
    await settleAskNotice(ctx, found.caseDoc._id);
    return null;
  },
});

/** For the firm: each client of a case and what's been asked of them. Null while it's closed or not theirs to change. */
export const forFirm = query({
  args: { caseId: v.id("cases") },
  returns: v.union(v.null(), v.array(v.object({ linkId: v.id("clientCaseLinks"), email: v.union(v.string(), v.null()), asks: v.array(askV) }))),
  handler: async (ctx, { caseId }) => {
    if (!open()) return null;
    const c = await ctx.db.get("cases", caseId);
    const account = c && c.deletedAt === undefined ? await accessToCase(ctx, c) : null;
    if (!c || !account) return null;
    return (await clientLinksOf(ctx, c)).map((r) => ({ linkId: r._id, email: account.colleague ? null : (r.email ?? null), asks: shown(r) }));
  },
});

/** For the client, on the shared case's page. Null while it's closed or not theirs. */
export const forClient = query({
  args: { linkId: v.string() },
  returns: v.union(v.null(), v.array(askV)),
  handler: async (ctx, { linkId }) => {
    const userId = open() ? await getCurrentUserIdOrNull(ctx) : null;
    const found = userId ? await myLink(ctx, userId, linkId) : null;
    return found && found.row.ownShare !== true ? shown(found.row) : null;
  },
});

/** The client ticks one as done, or unticks it. The firm gets one unread notice a case, never an email. */
export const tick = mutation({
  args: { linkId: v.id("clientCaseLinks"), askId: v.string(), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { linkId, askId, done }) => {
    const userId = await getCurrentUserId(ctx);
    if (!open()) throw new ConvexError(NOT_OPEN);
    const found = await myLink(ctx, userId, linkId);
    if (!found || found.row.ownShare === true) throw new ConvexError(NOT_SHARED);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const { row, caseDoc } = found;
    const asks: ClientAsk[] = row.asks ?? [];
    const one = asks.find((a) => a.id === askId);
    // Taken back by the firm, or ticked already: nothing to change.
    if (!one || (one.doneAt !== undefined) === done) return null;
    await storeAsks(ctx, linkId, asks.map((a) => (a === one ? { ...a, doneAt: done ? Date.now() : undefined } : a)));
    if (done) await tellCaseAccount(ctx, caseDoc, ASK_DONE_NOTICE, `Open ${firmCaseName(caseDoc)} to see what's done.`);
    else await settleAskNotice(ctx, caseDoc._id);
    return null;
  },
});

/** What's waiting across every case shared with the caller, for their own calendar. */
export const mine = query({
  args: {},
  returns: v.array(v.object({ linkId: v.id("clientCaseLinks"), title: v.string(), sharedBy: v.string(), asks: v.array(v.object({ id: v.string(), words: v.string(), day: v.string() })) })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    return (await askedOf(ctx, userId)).map(({ row, caseDoc, asks }) => ({
      linkId: row._id,
      title: caseTitle({ employerName: caseDoc.employerName, caseNumber: caseDoc.caseNumber }),
      sharedBy: row.sharedBy,
      asks: asks.map(({ id, words, day }) => ({ id, words, day })),
    }));
  },
});

/** Whether the caller's Settings shows the switch for this email: it's open and a firm shares a case with them. */
export const settingShown = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const userId = open() ? await getCurrentUserIdOrNull(ctx) : null;
    if (!userId) return false;
    const rows = await ctx.db.query("clientCaseLinks").withIndex("by_clientId", (q) => q.eq("clientId", userId)).collect();
    return rows.some((r) => r.status === "accepted" && r.ownShare !== true);
  },
});

/**
 * The Monday email's lines for what's waiting, soonest first. These leave the app, so a private case's words don't
 * (outsideAskWords). Read once to build the email and again just before it goes.
 */
export const mondayLines = internalQuery({
  args: { userId: v.id("users") },
  returns: v.array(v.object({ words: v.string(), day: v.string(), href: v.string(), from: v.string() })),
  handler: async (ctx, { userId }) =>
    (await askedOf(ctx, userId))
      .flatMap(({ row, caseDoc, asks }) => asks.map((a) => ({ words: outsideAskWords(caseDoc, a.words), day: a.day, href: sharedCasePath(row._id), from: row.sharedBy })))
      .sort((a, b) => a.day.localeCompare(b.day)),
});

/**
 * What the client's email says (the days still waiting and the page), charged to its pool here, or null when there's
 * nothing to send: nothing waits, the link ended, or the client turned these off. A send that found nothing waiting
 * frees the day, so a later ask is still told.
 */
export const claimEmail = internalMutation({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.union(v.null(), v.object({ to: v.string(), path: v.string(), days: v.array(v.string()) })),
  handler: async (ctx, { linkId }) => {
    const row = open() ? await ctx.db.get("clientCaseLinks", linkId) : null;
    if (!row || row.status !== "accepted" || row.ownShare === true || !row.clientId || !(await linkedCase(ctx, row))) return null;
    const waiting = openAsks(row);
    if (waiting.length === 0) {
      await ctx.db.patch("clientCaseLinks", linkId, { askMailOn: undefined });
      return null;
    }
    const user = await ctx.db.get("users", row.clientId);
    if (!user?.email || user.deletedAt !== undefined || (await lockedByAdmin(ctx, row.clientId))) return null;
    const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", row.clientId!)).unique();
    if (!clientAsksWanted(buildUserNotificationPrefs(profile), profile)) return null;
    if (!(await admitConfirmation(ctx, "clientAsk")).allowed) {
      await noteRefusal(ctx, "clientAsk");
      return null;
    }
    return { to: user.email, path: sharedCasePath(linkId), days: waiting.map((a) => a.day) };
  },
});
