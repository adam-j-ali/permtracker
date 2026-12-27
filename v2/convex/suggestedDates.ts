/**
 * A client suggests a date that's missing from the case their law firm shares with them, and the firm adds it or
 * doesn't. Only the firm changes the case: "Add it" runs the firm's own save (cases.update), as the firm, so the date
 * meets every rule its typing meets, and a date the rules refuse leaves the suggestion where it was.
 *
 * The suggestions sit on the link between the two accounts (clientCaseLinks.suggestedDates), one a step, so they go
 * when it does. A step and a date are all that crosses: no typed message either way. A person sharing their own case
 * (`ownShare`) gets none of this. Off until the Privacy Policy describes it (clientSuggestsOpen, lib/suggestedDates.ts).
 */
import { ConvexError, v } from "convex/values";

import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { myLink } from "./clientCaseLinks";
import { suggestedDatesWanted } from "./lib/accountMailWanted";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { caseInSentence, givenNameOf } from "./lib/caseLabel";
import { CLIENT_LINK_OPEN } from "./lib/clientCaseLinks";
import { clientLinksOf, linkedCase, settleSuggestionNotice, SUGGESTION_NOTICE, unreadSuggestionNotice } from "./lib/clientCaseLinkStore";
import { longDate } from "./lib/months";
import { buildUserNotificationPrefs } from "./lib/notificationHelpers";
import { GREEN_CARD_FIELD_LABELS } from "./lib/perm/greenCard";
import { clientSuggestsOpen, datesMissing, suggestedDateProblem, suggestionsWaiting, type SuggestedDate } from "./lib/suggestedDates";
import { suggestedDateFieldValidator as fieldV } from "./lib/suggestedDateFields";
import { easternDay } from "./lib/time";
import { rateLimiter } from "./rateLimitConfig";

const open = () => CLIENT_LINK_OPEN && clientSuggestsOpen();
const answerV = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));
type Answer = { ok: true } | { ok: false; message: string };
const no = (message: string): Answer => ({ ok: false, message });

/** The firm's email waits this long, so dates suggested one after another go in one. */
const EMAIL_WAIT_MS = 10 * 60_000;
const NOT_OPEN = "Suggesting a date isn't available yet.";
const NOT_SHARED = "That case isn't shared with you.";

const nameOf = (c: Doc<"cases">) => caseInSentence({ beneficiaryIdentifier: c.beneficiaryIdentifier, employerName: c.employerName, ...givenNameOf(c) }, "your client's case");

/** One unread notice a case. It names no date: the suggestion is deleted when it's answered, and a notice stays. */
async function tellFirm(ctx: MutationCtx, c: Doc<"cases">): Promise<void> {
  if (await unreadSuggestionNotice(ctx, c)) return;
  const now = Date.now();
  await ctx.db.insert("notifications", {
    userId: c.userId, caseId: c._id, type: "system", title: SUGGESTION_NOTICE, message: `Open ${nameOf(c)} to add it or not.`, priority: "normal", isRead: false, emailSent: false, createdAt: now, updatedAt: now,
  });
}

const store = (ctx: MutationCtx, linkId: Id<"clientCaseLinks">, left: SuggestedDate[]) =>
  ctx.db.patch("clientCaseLinks", linkId, { suggestedDates: left.length > 0 ? left : undefined });

/** For the client: the steps they may suggest a date for, and what they suggested. Null while closed or not theirs. */
export const forClient = query({
  args: { linkId: v.string() },
  returns: v.union(
    v.null(),
    v.object({ missing: v.array(fieldV), mine: v.array(v.object({ field: fieldV, date: v.string(), refused: v.boolean() })) }),
  ),
  handler: async (ctx, { linkId }) => {
    const userId = open() ? await getCurrentUserIdOrNull(ctx) : null;
    const found = userId ? await myLink(ctx, userId, linkId) : null;
    if (!found || found.row.ownShare === true) return null;
    const missing = datesMissing(found.caseDoc);
    const mine = (found.row.suggestedDates ?? []).filter((s) => missing.includes(s.field));
    return { missing, mine: mine.map((s) => ({ field: s.field, date: s.date, refused: s.refusedAt !== undefined })) };
  },
});

/** The client suggests a date for a step; a second one for the same step replaces the first. */
export const suggest = mutation({
  args: { linkId: v.id("clientCaseLinks"), field: fieldV, date: v.string() },
  returns: answerV,
  handler: async (ctx, { linkId, field, date }): Promise<Answer> => {
    const userId = await getCurrentUserId(ctx);
    if (!open()) return no(NOT_OPEN);
    const found = await myLink(ctx, userId, linkId);
    if (!found || found.row.ownShare === true) throw new ConvexError(NOT_SHARED);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const { row, caseDoc } = found;
    if (!datesMissing(caseDoc).includes(field)) return no("The case has a date for that step now.");
    const today = easternDay();
    const problem = suggestedDateProblem(field, date, today);
    if (problem) return no(problem);
    const before = row.suggestedDates ?? [];
    const earlier = before.find((s) => s.field === field);
    if (earlier?.date === date) {
      return earlier.refusedAt === undefined ? { ok: true } : no("They already said no to that date for this step. Ask them about it if you think it's right.");
    }
    await store(ctx, linkId, [...before.filter((s) => s.field !== field), { field, date, at: Date.now() }]);
    await tellFirm(ctx, caseDoc);
    if (row.suggestionMailOn !== today) {
      await ctx.db.patch("clientCaseLinks", linkId, { suggestionMailOn: today });
      await ctx.scheduler.runAfter(EMAIL_WAIT_MS, internal.notificationActions.sendSuggestedDatesEmail, { linkId });
    }
    return { ok: true };
  },
});

/** The client takes a suggestion back, or clears one the firm didn't add. It works with the switch off too. */
export const takeBack = mutation({
  args: { linkId: v.id("clientCaseLinks"), field: fieldV },
  returns: v.null(),
  handler: async (ctx, { linkId, field }) => {
    const found = await myLink(ctx, await getCurrentUserId(ctx), linkId);
    if (!found) throw new ConvexError(NOT_SHARED);
    await store(ctx, linkId, (found.row.suggestedDates ?? []).filter((s) => s.field !== field));
    await settleSuggestionNotice(ctx, found.caseDoc._id);
    return null;
  },
});

/** For the firm: each client's waiting suggestions on a case, named by the address the firm invited. */
export const forFirm = query({
  args: { caseId: v.id("cases") },
  returns: v.array(v.object({ linkId: v.id("clientCaseLinks"), email: v.union(v.string(), v.null()), dates: v.array(v.object({ field: fieldV, date: v.string() })) })),
  handler: async (ctx, { caseId }) => {
    const userId = open() ? await getCurrentUserIdOrNull(ctx) : null;
    const c = userId ? await ctx.db.get("cases", caseId) : null;
    if (!c || c.userId !== userId || c.deletedAt !== undefined) return [];
    return (await clientLinksOf(ctx, c)).flatMap((r) => {
      const dates = suggestionsWaiting(c, r).map(({ field, date }) => ({ field, date }));
      return dates.length > 0 ? [{ linkId: r._id, email: r.email ?? null, dates }] : [];
    });
  },
});

/**
 * The firm's answer. `date` is the one on its screen: a suggestion changed since then is shown again, never added
 * unseen. A save the case's rules refuse throws their words, and nothing changes.
 */
export const answer = mutation({
  args: { linkId: v.id("clientCaseLinks"), field: fieldV, date: v.string(), add: v.boolean() },
  returns: answerV,
  handler: async (ctx, { linkId, field, date, add }): Promise<Answer> => {
    const userId = await getCurrentUserId(ctx);
    const row = await ctx.db.get("clientCaseLinks", linkId);
    const c = row && row.ownerId === userId && row.status === "accepted" && row.ownShare !== true ? await linkedCase(ctx, row) : null;
    if (!row || !c) throw new ConvexError("That case isn't one of yours.");
    if (!open()) return no(NOT_OPEN);
    const asked = suggestionsWaiting(c, row).find((s) => s.field === field);
    if (!asked) return no("That suggestion isn't waiting anymore.");
    if (asked.date !== date) return no("Your client changed that date. Look at the new one first.");
    const others = (row.suggestedDates ?? []).filter((s) => s.field !== field);
    if (add) await ctx.runMutation(api.cases.update, { id: c._id, [field]: date });
    await store(ctx, linkId, add ? others : [...others, { ...asked, refusedAt: Date.now() }]);
    await settleSuggestionNotice(ctx, c._id);
    return { ok: true };
  },
});

/** Whether a client may suggest a date yet: a firm's Settings shows the switch for the email then. */
export const isOpen = query({ args: {}, returns: v.boolean(), handler: async () => open() });

/** What the firm's email says, or null when nothing waits, the notice was read, or the account turned these off. */
export const emailFor = internalQuery({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.union(
    v.null(),
    v.object({ to: v.string(), notificationId: v.id("notifications"), caseId: v.id("cases"), caseName: v.string(), dates: v.array(v.object({ label: v.string(), day: v.string() })) }),
  ),
  handler: async (ctx, { linkId }) => {
    const row = open() ? await ctx.db.get("clientCaseLinks", linkId) : null;
    const c = row?.status === "accepted" ? await linkedCase(ctx, row) : null;
    if (!row || !c) return null;
    const waiting = suggestionsWaiting(c, row);
    const user = await ctx.db.get("users", c.userId);
    const notice = await unreadSuggestionNotice(ctx, c);
    if (waiting.length === 0 || !user?.email || !notice) return null;
    const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", c.userId)).unique();
    if (!suggestedDatesWanted(buildUserNotificationPrefs(profile), profile)) return null;
    return {
      to: user.email,
      notificationId: notice._id,
      caseId: c._id,
      caseName: nameOf(c),
      dates: waiting.map((s) => ({ label: GREEN_CARD_FIELD_LABELS[s.field], day: longDate(s.date) ?? s.date })),
    };
  },
});
