/**
 * One email, once, to each account made before WHATS_NEW_MADE_BEFORE: what's new since they joined
 * (convex/lib/whatsNew.ts). Run by hand, never by a schedule:
 *
 *   npx convex run whatsNewEmail:count '{}' --prod     how many would get it, sending nothing
 *   npx convex run whatsNewEmail:start '{}' --prod     sends it, a page of accounts at a time
 *
 * `start` takes a side ("waiting" or "managing") to send only that version, and a time (`at`, ISO with its zone) to begin
 * then instead of now. Every page reads the switch, so turning it off stops a send that's set or under way.
 *
 * Who gets it, checked when it's claimed: a proved address, not deleted, suspended or blocked, email switched on in
 * Settings, at least WHATS_NEW_AFTER_DAYS old, no day-7 note or check-in within WHATS_NEW_CLEAR_DAYS, and never twice (`userProfiles.whatsNewSentAt`, set
 * before the send). An address that turned product updates off is passed over before it's claimed, and one whose choice
 * can't be read counts as off. An account passed over for being new or for a recent note can still get it from a later run.
 *
 * Its pool (BUDGETS.whatsNew) is charged with the claim. A spent pool stops the page there and the same page runs again
 * when the pool resets; the accounts already mailed are skipped. Only while WHATS_NEW_EMAIL is "on".
 *
 * @module convex/whatsNewEmail
 */
import { v } from "convex/values";
import { render } from "react-email";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { WhatsNew } from "../src/emails/WhatsNew";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { isEmailVerified } from "./lib/auth";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { isEmailBlocked } from "./lib/emailBlocklist";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { oneClickUnsubscribeUrl } from "./lib/prefsLink";
import { productUpdatesOff } from "./lib/productUpdates";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { replyGreetingName } from "./lib/replyName";
import { isUserSuspended } from "./lib/suspension";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { easternDay, MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { makeUnsubscribeToken } from "./lib/unsubscribeToken";
import { WHATS_NEW_AFTER_DAYS, WHATS_NEW_CLEAR_DAYS, WHATS_NEW_MADE_BEFORE, WHATS_NEW_SUBJECT, whatsNewText } from "./lib/whatsNew";

const log = createLogger("whatsNewEmail");

/** Where a reply lands: stored and forwarded to a person, and answered through `supportEmail:replyToEmail`. */
const REPLY_TO = "support@permtracker.app";

/** Profiles a page reads. Each account on it costs a read of its choice and a send, so a page takes under a minute. */
const PAGE = 40;
/** Between two accounts, under the mail provider's rate. */
const PACE_MS = 600;

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

const sideValidator = v.union(v.literal("waiting"), v.literal("managing"));
const accountValidator = v.object({ userId: v.id("users"), to: v.string(), name: v.string(), side: sideValidator, started: v.boolean() });

export function whatsNewOn(): boolean {
  return process.env.WHATS_NEW_EMAIL === "on";
}

/** The account's address, name and version when every rule but the product-updates choice says it's owed one. */
async function owed(ctx: QueryCtx, profile: Doc<"userProfiles">, now: number) {
  if (profile.deletedAt !== undefined || profile.whatsNewSentAt !== undefined) return null;
  if (profile.emailNotificationsEnabled !== true || isUserSuspended(profile)) return null;
  if (Math.max(profile.daySevenEmailSentAt ?? 0, profile.lastCheckInAt ?? 0) > now - WHATS_NEW_CLEAR_DAYS * MS_PER_DAY) return null;
  const user = await ctx.db.get(profile.userId);
  if (!user?.email || user.deletedAt !== undefined || isEmailBlocked(user.email)) return null;
  if (easternDay(user._creationTime) >= WHATS_NEW_MADE_BEFORE || user._creationTime > now - WHATS_NEW_AFTER_DAYS * MS_PER_DAY) return null;
  if (!(await isEmailVerified(ctx, user._id))) return null;
  const ownCase = await ctx.db
    .query("cases")
    .withIndex("by_user_id", (q) => q.eq("userId", profile.userId))
    .filter((q) => q.and(q.neq(q.field("isSample"), true), q.eq(q.field("deletedAt"), undefined)))
    .first();
  return {
    userId: user._id,
    to: user.email,
    name: replyGreetingName(profile.fullName || user.name, user.email),
    side: sideOf(profile),
    started: ownCase !== null,
  };
}

export const candidatePage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), now: v.number() },
  returns: v.object({ accounts: v.array(accountValidator), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { cursor, now }) => {
    const page = await ctx.db.query("userProfiles").paginate({ numItems: PAGE, cursor });
    const accounts = [];
    for (const p of page.page) {
      const a = await owed(ctx, p, now);
      if (a) accounts.push(a);
    }
    return { accounts, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/** Every rule read again, the pool charged and the account marked, in one transaction before anything is sent. */
export const claim = internalMutation({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ kind: v.literal("claimed"), account: accountValidator }), v.object({ kind: v.literal("skipped") }), v.object({ kind: v.literal("refused"), resetInMs: v.number() })),
  handler: async (ctx, { userId }) => {
    if (!whatsNewOn()) return { kind: "skipped" as const };
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const now = Date.now();
    const account = profile ? await owed(ctx, profile, now) : null;
    if (!profile || !account) return { kind: "skipped" as const };
    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.whatsNew.key, windowFor("whatsNew"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "whatsNew");
      return { kind: "refused" as const, resetInMs: pool.resetInMs };
    }
    await ctx.db.patch(profile._id, { whatsNewSentAt: now });
    return { kind: "claimed" as const, account };
  },
});

/** How many accounts the send would reach today, by version. Reads only: addresses never leave it. */
export const count = internalAction({
  args: {},
  returns: v.object({ waiting: v.number(), managing: v.number(), updatesOff: v.number() }),
  handler: async (ctx) => {
    const n = { waiting: 0, managing: 0, updatesOff: 0 };
    let cursor: string | null = null;
    for (;;) {
      const page: { accounts: { to: string; side: "waiting" | "managing" }[]; continueCursor: string; isDone: boolean } =
        await ctx.runQuery(internal.whatsNewEmail.candidatePage, { cursor, now: Date.now() });
      for (const a of page.accounts) {
        if (await productUpdatesOff(a.to)) n.updatesOff += 1;
        else n[a.side] += 1;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (page.isDone) return n;
      cursor = page.continueCursor;
    }
  },
});

export const start = internalMutation({
  args: { side: v.optional(sideValidator), at: v.optional(v.string()) },
  returns: v.object({ started: v.boolean(), begins: v.optional(v.string()) }),
  handler: async (ctx, { side, at }) => {
    if (!whatsNewOn()) return { started: false };
    const begins = at === undefined ? Date.now() : Date.parse(at);
    if (at !== undefined && (!/(Z|[+-]\d{2}:\d{2})$/.test(at) || !(begins > Date.now()))) {
      throw new Error("`at` is a time still ahead, with its zone: 2026-12-29T10:00:00-05:00");
    }
    await ctx.scheduler.runAt(begins, internal.whatsNewEmail.sendPage, { cursor: null, side });
    return { started: true, begins: new Date(begins).toISOString() };
  },
});

/** One page of accounts, one after another, then the next page. With a side, only that side's accounts. */
export const sendPage = internalAction({
  args: { cursor: v.union(v.string(), v.null()), side: v.optional(sideValidator) },
  returns: v.object({ sent: v.number(), skipped: v.number() }),
  handler: async (ctx, { cursor, side }): Promise<{ sent: number; skipped: number }> => {
    const done = { sent: 0, skipped: 0 };
    if (!whatsNewOn()) return done;
    const page = await ctx.runQuery(internal.whatsNewEmail.candidatePage, { cursor, now: Date.now() });
    for (const { userId, to } of page.accounts.filter((a) => side === undefined || a.side === side)) {
      if (await productUpdatesOff(to)) {
        done.skipped += 1;
        continue;
      }
      const claimed = await ctx.runMutation(internal.whatsNewEmail.claim, { userId });
      if (claimed.kind === "refused") {
        await ctx.scheduler.runAfter(Math.max(claimed.resetInMs, MS_PER_MINUTE), internal.whatsNewEmail.sendPage, { cursor, side });
        log.info("What's-new page stopped: the day's pool is spent", done);
        return done;
      }
      if (claimed.kind === "skipped") {
        done.skipped += 1;
        continue;
      }
      try {
        await sendOne(ctx, claimed.account);
        done.sent += 1;
      } catch (error) {
        // Marked when it was claimed, so it's recorded and never sent twice.
        await recordError(ctx, "action", "whatsNewEmail.sendPage", error, { userId });
      }
      await new Promise((r) => setTimeout(r, PACE_MS));
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.whatsNewEmail.sendPage, { cursor: page.continueCursor, side });
    log.info("What's-new page done", { ...done, last: page.isDone });
    return done;
  },
});

async function sendOne(
  ctx: Parameters<typeof sendOrQueue>[0],
  { to, name, side, started }: { to: string; name: string; side: "waiting" | "managing"; started: boolean },
): Promise<void> {
  const baseUrl = process.env.APP_URL || SITE_URL;
  const stopUrl = oneClickUnsubscribeUrl(await makeUnsubscribeToken(to, unsubscribeSecret(), "prefs"), "news");
  const { error } = await sendOrQueue(ctx, "whats-new", getResend(), {
    from: FROM_EMAIL,
    to: [to],
    replyTo: REPLY_TO,
    subject: WHATS_NEW_SUBJECT,
    html: await render(WhatsNew({ side, name, started, stopUrl, baseUrl })),
    text: [...whatsNewText(side, name, started, baseUrl), "", "Stop product updates:", stopUrl, "", TEXT_LEGAL_LINE].join("\n"),
    headers: { "List-Unsubscribe": `<${stopUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
  if (error) throw new Error(`${error.name}: ${error.message}`);
}
