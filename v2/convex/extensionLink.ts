/**
 * The Chrome extension's sign-in and what a signed-in extension may read and do. The rules, and why each is as it
 * is, are in convex/lib/extensionLink.ts.
 *
 * A token is made in an ACTION because queries and mutations can't use cryptographic randomness (as API keys are,
 * convex/apiKeys.ts). Everything after that takes the token's SHA-256 as proof of possession, the way the API's
 * webhook functions take a key's: only the extension holding the token can compute it. The site's routes
 * (src/app/v1/extension/) hash the token, check its expiry with their own clock, and call these.
 *
 * Every watch and stop goes through the rule the rest of the site uses for it: a looked-up DOL case through
 * `watchCaseForUser` (convex/caseAlerts.ts), a receipt through the receipt beta's own sign-up (convex/uscisAlerts.ts),
 * a saved case through its watch switch, and a stop through the preference page's `disableForEmail`
 * (convex/emailPrefs.ts). Alerts go only to the account's own address.
 */
import { ConvexError, v } from "convex/values";
import { openIdentity, signedInNow } from "./lib/accountLock";
import { savedFactUseFor } from "./lib/savedFactUses";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { watchCaseForUser } from "./caseAlerts";
import { disableForEmail, stateForEmail, stateValidator } from "./emailPrefs";
import { EXTENSION_RECEIPTS_ACTION, EXTENSION_RECEIPTS_DAILY_MAX, EXTENSION_RECEIPTS_PER_ACCOUNT } from "./lib/alertBudgets";
import { randomBase62 } from "./lib/apiKeyFormat";
import { audienceOf } from "./lib/audience";
import { extractUserIdFromAction, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { liveSession, sessionNow } from "./lib/extensionSession";
import { isPlausibleEmail } from "./lib/emailShape";
import {
  CASES_SHOWN,
  EXTENSION_ID_RE,
  MAX_SESSIONS,
  SESSION_DAYS,
  SESSION_TOKEN_BODY,
  SESSION_TOKEN_PREFIX,
  allowedExtensionIds,
  orderSummaries,
  redirectFor,
  summarizeCase,
} from "./lib/extensionLink";
import { checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { easternDay, MS_PER_DAY } from "./lib/time";
import { readUserCases } from "./lib/userCases";
import { readingFor, readsValidator } from "./uscisAccountReads";
import { readingValidator, visaReadingFor } from "./visaStatus";
import { recordTyped } from "./uscisTyped";
import { watchableReceipt } from "./lib/uscisWatch";
import { sha256Hex } from "./lib/bytes";

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** The most saved cases read to find the soonest deadlines. */
const CASES_READ = 1_000;

const result = v.object({ ok: v.boolean(), message: v.string() });
type Result = typeof result.type;

/**
 * One account's sessions. Bounded: a sign-in clears the expired ones and keeps MAX_SESSIONS live, so an account
 * never holds many more; the bound is the backstop.
 */
async function sessionsOf(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"extensionSessions">[]> {
  return await ctx.db
    .query("extensionSessions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_SESSIONS * 20);
}


/** The account's address, only once it's proved: what's sent there is the account's own. */
async function provedEmail(ctx: QueryCtx, userId: Id<"users">): Promise<string | null> {
  const user = await ctx.db.get(userId);
  const email = user?.email?.trim().toLowerCase();
  if (!email || !isPlausibleEmail(email)) return null;
  return (await isEmailVerified(ctx, userId)) ? email : null;
}

const SIGNED_OUT: Result = { ok: false, message: "This browser is signed out. Sign in again from the extension." };

// ============================================================================
// Signing in
// ============================================================================

const made = v.object({ ok: v.literal(true), token: v.string(), redirect: v.string() });
const refused = v.object({ ok: v.literal(false), message: v.string() });
const SIGN_IN = "Sign in to connect the extension.";

/** A session token for one extension, made for the signed-in person on /settings/extension. Shown once. */
export const connect = action({
  args: { extensionId: v.string() },
  returns: v.union(made, refused),
  handler: async (ctx, args): Promise<typeof made.type | typeof refused.type> => {
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN };
    const extensionId = args.extensionId.trim();
    if (!EXTENSION_ID_RE.test(extensionId) || !allowedExtensionIds(process.env.EXTENSION_IDS).includes(extensionId)) {
      return { ok: false, message: "This isn't the PERM Tracker extension, so it can't sign in here." };
    }
    const token = `${SESSION_TOKEN_PREFIX}${randomBase62(SESSION_TOKEN_BODY, randomBytes)}`;
    const saved: Result = await ctx.runMutation(internal.extensionLink.insertSession, {
      userId: extractUserIdFromAction(identity.subject),
      tokenHash: await sha256Hex(token),
      extensionId,
    });
    if (!saved.ok) return { ok: false, message: saved.message };
    return { ok: true, token, redirect: redirectFor(extensionId) };
  },
});

export const insertSession = internalMutation({
  args: { userId: v.id("users"), tokenHash: v.string(), extensionId: v.string() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    if ((await signedInNow(ctx)) !== args.userId) return { ok: false, message: SIGN_IN };
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt) return { ok: false, message: "This account is being deleted, so it can't sign in." };
    const now = Date.now();
    const rows = await sessionsOf(ctx, args.userId);
    // An expired session is only a hash nobody can use: it goes.
    for (const r of rows) if (r.expiresAt <= now) await ctx.db.delete(r._id);
    const live = rows.filter((r) => r.expiresAt > now).sort((a, b) => a.createdAt - b.createdAt);
    // Room for this one: the oldest browsers are signed out first.
    for (const old of live.slice(0, Math.max(0, live.length - (MAX_SESSIONS - 1)))) await ctx.db.delete(old._id);
    await ctx.db.insert("extensionSessions", {
      userId: args.userId,
      tokenHash: args.tokenHash,
      extensionId: args.extensionId,
      createdAt: now,
      expiresAt: now + SESSION_DAYS * MS_PER_DAY,
    });
    return { ok: true, message: "Signed in." };
  },
});

// ============================================================================
// What a signed-in extension sees
// ============================================================================

const caseSummary = v.object({
  id: v.string(),
  employer: v.string(),
  position: v.string(),
  beneficiary: v.union(v.string(), v.null()),
  caseNumber: v.union(v.string(), v.null()),
  stage: v.string(),
  progress: v.string(),
  open: v.boolean(),
  sample: v.boolean(),
  dolStatus: v.union(v.string(), v.null()),
  dolStatusSeenAt: v.union(v.number(), v.null()),
  dolStatusFinal: v.boolean(),
  watching: v.boolean(),
  watchable: v.boolean(),
  nextDeadline: v.union(v.object({ label: v.string(), date: v.string(), daysUntil: v.number() }), v.null()),
  receipts: v.array(v.object({ form: v.string(), receipt: v.string() })),
  bulletinLine: v.union(v.object({ category: v.string(), country: v.string() }), v.null()),
  priorityDate: v.optional(v.string()),
});

const accountValidator = v.object({
  email: v.union(v.string(), v.null()),
  audience: v.union(v.literal("practice"), v.literal("own-case"), v.literal("other"), v.literal("unstated")),
  expiresAt: v.number(),
  cases: v.array(caseSummary),
  totalCases: v.number(),
  /** True when the account holds more cases than were read; the app lists them all. */
  truncated: v.boolean(),
  /** What's sent to the account's proved address; null until the address is proved. */
  alerts: v.union(stateValidator, v.null()),
  /** Reading the person's own USCIS account: whether it's open and on, and what it saved (convex/uscisAccountReads.ts). */
  uscisReading: readsValidator,
  /** Reading State's visa status page as the person looks at it: whether it's open and on (convex/visaStatus.ts). */
  visaReading: readingValidator,
});

/** The account behind a token, as the extension shows it. Null for a token that's unknown or signed out. */
export const account = query({
  args: { tokenHash: v.string() },
  returns: v.union(accountValidator, v.null()),
  handler: async (ctx, args) => {
    const session = await liveSession(ctx, args.tokenHash);
    if (!session) return null;
    const userId = session.userId;
    const [profile, read, email] = await Promise.all([
      ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", userId))
        .first(),
      readUserCases(ctx, userId, CASES_READ),
      provedEmail(ctx, userId),
    ]);
    const today = easternDay();
    const watchOn = profile?.watchSavedCases !== false;
    const priorityAllowed = savedFactUseFor(await ctx.db.get("users", userId), "priorityOutside");
    const all = orderSummaries(read.cases.map((c) => summarizeCase(c, today, watchOn, priorityAllowed)));
    return {
      email,
      audience: audienceOf(profile?.jobTitle),
      expiresAt: session.expiresAt,
      cases: all.slice(0, CASES_SHOWN),
      totalCases: all.length,
      truncated: read.truncated,
      alerts: email ? await stateForEmail(ctx, email) : null,
      uscisReading: await readingFor(ctx, userId),
      visaReading: await visaReadingFor(ctx, userId),
    };
  },
});

// ============================================================================
// Watch and stop
// ============================================================================

/** Turn a saved case's DOL watch on or off: the same switch as the case page's. */
export const setCaseWatch = mutation({
  args: { tokenHash: v.string(), caseId: v.string(), enabled: v.boolean() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    const id = ctx.db.normalizeId("cases", args.caseId);
    const c = id ? await ctx.db.get(id) : null;
    // Someone else's case reads exactly like a missing one.
    if (!c || c.userId !== session.userId || c.deletedAt !== undefined) {
      return { ok: false, message: "That case isn't in this account." };
    }
    await ctx.db.patch(c._id, { watchEnabled: args.enabled });
    return {
      ok: true,
      message: args.enabled ? "Watching DOL for this case." : "Stopped watching DOL for this case.",
    };
  },
});

/** Watch a looked-up DOL case or USCIS receipt by the account's own address. */
export const watch = mutation({
  args: { tokenHash: v.string(), kind: v.union(v.literal("case"), v.literal("receipt")), number: v.string() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    if (args.number.length > 64) return { ok: false, message: "That number is too long." };
    if (args.kind === "case") {
      const r = await watchCaseForUser(ctx, session.userId, args.number, "extension");
      return { ok: r.ok, message: r.message };
    }
    const receipt = watchableReceipt(args.number);
    if (!receipt) return { ok: false, message: "That isn't a USCIS receipt number: three letters, then ten digits." };
    const user = await ctx.db.get(session.userId);
    const email = user?.email?.trim().toLowerCase();
    if (!email) return { ok: false, message: "Your account has no email address we can send alerts to." };
    const r: { ok: boolean; message: string } = await ctx.runMutation(internal.uscisAlerts.subscribe, {
      email,
      receipt,
      source: "extension",
      accountUserId: session.userId,
    });
    return { ok: r.ok, message: r.message };
  },
});

/** The alerts one row stands for; news, digests and "everything" stay with Settings and the emailed links. */
const stopKind = v.union(
  v.literal("case"),
  v.literal("uscis"),
  v.literal("bulletin"),
  v.literal("employer"),
  v.literal("block"),
  v.literal("queue"),
);

/** Stop one alert sent to the account's address: the preference page's own switch. */
export const stop = mutation({
  args: { tokenHash: v.string(), kind: stopKind, id: v.string() },
  returns: result,
  handler: async (ctx, args): Promise<Result> => {
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return SIGNED_OUT;
    if (args.id.length > 64) return { ok: false, message: "That alert isn't in this account." };
    const email = await provedEmail(ctx, session.userId);
    if (!email) return { ok: false, message: "This account's address isn't confirmed yet, so it has no alerts to stop." };
    await disableForEmail(ctx, email, args.kind, args.id);
    return { ok: true, message: "Stopped. No more emails about it." };
  },
});

// ============================================================================
// A typed receipt's status
// ============================================================================

const receiptLookup = v.union(
  v.object({
    ok: v.literal(true),
    /** The account's receipt lookups left in the last 24 hours, after this one. */
    left: v.number(),
    /** The sample's list of typed numbers: newly added, already on it, or refused (a busy caller, a full day). */
    joined: v.union(v.literal("added"), v.literal("held"), v.literal("busy"), v.literal("full")),
  }),
  v.object({
    ok: v.literal(false),
    why: v.union(v.literal("signed_out"), v.literal("shape"), v.literal("account"), v.literal("day")),
    /** For "account": when the oldest of its day's lookups leaves the window. */
    resetInMs: v.number(),
  }),
);

/**
 * Charge a signed-in browser's typed receipt lookup, BEFORE the site reads its status from the sample
 * (src/app/api/extension/receipt/route.ts reads it only on `ok`): the account's daily share, then the day's ceiling
 * across every account (convex/lib/alertBudgets.ts says why each is what it is). A refusal charges nothing. Then the
 * number joins the sample's list of typed numbers by the lookup page's own rule (`recordTyped`), so a number the sample
 * hasn't read is read within minutes. The rate-limit row names the account and the day's row names nobody; neither
 * holds the number.
 */
export const lookUpReceipt = mutation({
  args: { tokenHash: v.string(), receipt: v.string() },
  returns: receiptLookup,
  handler: async (ctx, args): Promise<typeof receiptLookup.type> => {
    const session = await sessionNow(ctx, args.tokenHash);
    if (!session) return { ok: false, why: "signed_out", resetInMs: 0 };
    const receipt = watchableReceipt(args.receipt);
    if (!receipt) return { ok: false, why: "shape", resetInMs: 0 };

    const who = `account:${session.userId}`;
    const mine = await checkRateLimit(ctx, who, EXTENSION_RECEIPTS_ACTION, EXTENSION_RECEIPTS_PER_ACCOUNT);
    if (!mine.allowed) return { ok: false, why: "account", resetInMs: mine.resetInMs };
    const now = Date.now();
    const day = easternDay(now);
    const today = await ctx.db
      .query("extensionReceiptDays")
      .withIndex("by_day", (q) => q.eq("day", day))
      .unique();
    if ((today?.n ?? 0) >= EXTENSION_RECEIPTS_DAILY_MAX) return { ok: false, why: "day", resetInMs: 0 };

    // Both charges, then the side effects.
    if (today) {
      await ctx.db.patch(today._id, { n: today.n + 1 });
    } else {
      await ctx.db.insert("extensionReceiptDays", { day, n: 1 });
      // A new day's first lookup: counters over a week old go, so the table stays a week long.
      const old = easternDay(now - 7 * MS_PER_DAY);
      for (const row of await ctx.db
        .query("extensionReceiptDays")
        .withIndex("by_day", (q) => q.lt("day", old))
        .take(30)) {
        await ctx.db.delete(row._id);
      }
    }
    await recordRateLimitAttempt(ctx, who, EXTENSION_RECEIPTS_ACTION);

    const typed = await recordTyped(ctx, receipt, who);
    const joined = typed.ok ? (typed.new ? "added" : "held") : typed.why === "busy" ? "busy" : "full";
    return { ok: true, left: mine.remaining, joined };
  },
});

// ============================================================================
// Signing out
// ============================================================================

/** Sign this browser out: the extension's own "Sign out". */
export const disconnect = mutation({
  args: { tokenHash: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const session = await liveSession(ctx, args.tokenHash);
    if (!session) return false;
    await ctx.db.delete(session._id);
    return true;
  },
});

/** How many browsers the signed-in person has signed in to the extension, for /settings/extension. */
export const mine = query({
  args: {},
  returns: v.union(v.object({ browsers: v.number() }), v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    // Expiry is the site's clock to judge; a row past it is counted until the next sign-in clears it.
    return { browsers: (await sessionsOf(ctx, userId)).length };
  },
});

/** Sign every browser out at once, from /settings/extension. */
export const disconnectAll = mutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) throw new ConvexError("Sign in first.");
    const rows = await sessionsOf(ctx, userId);
    for (const r of rows) await ctx.db.delete(r._id);
    return rows.length;
  },
});
