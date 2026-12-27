/**
 * The USCIS receipts on a person's saved cases, in the signed-in app: each one's alert state and the newest status
 * the receipt alert's checker read, for the case page's green card tab and the dashboard's "Your receipts" card.
 * The receipt sample's own figures (the last status the sample saw, the block, the receipt month) come from the
 * public-data database through /api/my-receipts, which asks `mine` or `forCase` first so it reads only the receipts
 * on this account's own cases.
 *
 * The alert is the receipt alert the public lookup signs up (convex/uscisAlerts.ts): the same table, the same
 * checker, the same email and its one-click way out. It goes to the account's own address and nowhere else, through
 * the ordinary double opt-in (uscisAlerts.subscribe). Once RECEIPT_ALERT_ONE_CLICK is on, with its Privacy Policy
 * line, an address sign-in already proved is confirmed here, the way caseBulletinAlert.set confirms a case's line.
 *
 * @module
 */

import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getCurrentUserId, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { sideOf } from "./lib/audience";
import { dropQueued } from "./lib/alertOutboxStore";
import { caseTitle } from "./lib/caseLabel";
import { asylumReceiptAlertsOpen, asylumReceiptOf, asylumReceiptWaits, CASE_RECEIPT_FIELDS, RECEIPT_ALERT_ONE_CLICK, RECEIPT_DECIDED_FIELDS, receiptsOfCase, type CaseReceiptField } from "./lib/caseReceipts";
import { isPlausibleEmail } from "./lib/emailShape";
import { RECEIPT_DATE_FIELDS } from "./lib/receiptReconcile";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { MAX_RECEIPTS_ON_SAVED_CASES, watchableReceipt } from "./lib/uscisWatch";
import { addWatcher, adoptWatch, deleteWatch, receiptRow, watchesFor } from "./lib/uscisWatchStore";
import { ALERT_NEWS_IN_APP, notifyBlockNews, notifyReceiptChange } from "./lib/receiptNotifications";
import { readUserCases } from "./lib/userCases";
import { rateLimiter } from "./rateLimitConfig";

/** Receipts the dashboard's list carries at most, newest cases first: /api/my-receipts reads as many. */
export const RECEIPTS_LISTED_MAX = 200;

const fieldValidator = v.union(...CASE_RECEIPT_FIELDS.map((f) => v.literal(f.field)));
const stateValidator = v.union(v.literal("off"), v.literal("on"), v.literal("pending"));
type WatchState = "off" | "on" | "pending";

export const watchValidator = v.object({
  state: stateValidator,
  /** USCIS's status as the alert's checker last read it; null before its first check or for an unwatched receipt. */
  status: v.union(v.string(), v.null()),
  group: v.union(v.string(), v.null()),
  /** When the checker last asked USCIS, whatever the answer. */
  checkedAt: v.union(v.number(), v.null()),
  /** When the checker first saw the current status. */
  changedAt: v.union(v.number(), v.null()),
  notFound: v.boolean(),
});

const receiptValidator = v.object({
  caseId: v.id("cases"),
  /** The case's heading, as the app names it everywhere (convex/lib/caseLabel.ts). */
  caseLabel: v.string(),
  field: fieldValidator,
  form: v.string(),
  receipt: v.string(),
  watch: watchValidator,
  /** The case's own days for this receipt, null where it holds none: the day count's start and end. */
  days: v.object({
    filed: v.union(v.string(), v.null()),
    received: v.union(v.string(), v.null()),
    approved: v.union(v.string(), v.null()),
    denied: v.union(v.string(), v.null()),
  }),
});

const listValidator = v.object({
  /** The account's address was proved at sign-in, so "Watch it" is one click. */
  verified: v.boolean(),
  /** The account has an address the alert can go to. */
  canWatch: v.boolean(),
  /** That address, for the block follow form to fill in; null when there's none. */
  email: v.union(v.string(), v.null()),
  receipts: v.array(receiptValidator),
  /**
   * Receipts the account's proved address follows by email but none of its cases holds (followed from the public
   * lookup, often before the account existed), so an account shows every receipt it hears about. Empty for an address
   * the account hasn't proved: anyone can sign up with an address, and its follows are the address owner's.
   */
  followed: v.array(v.object({ receipt: v.string(), watch: watchValidator })),
});

type ReceiptRow = typeof receiptValidator.type;

/** The account's own address as the alert table keys it, or null when it has none fit to send to. */
export async function accountEmail(ctx: QueryCtx, userId: Id<"users">): Promise<string | null> {
  const user = await ctx.db.get(userId);
  const email = user?.email?.trim().toLowerCase();
  return user && !user.deletedAt && email && isPlausibleEmail(email) ? email : null;
}


const OFF = { state: "off" as const, status: null, group: null, checkedAt: null, changedAt: null, notFound: false };

/**
 * The account's watches by receipt, each with what the checker last read: the address's own rows (one address holds
 * MAX_RECEIPTS_ON_SAVED_CASES at most), so a firm's thousands of receipts cost no read each.
 */
export async function watchesByReceipt(ctx: QueryCtx, email: string | null): Promise<Map<string, ReceiptRow["watch"]>> {
  const out = new Map<string, ReceiptRow["watch"]>();
  if (!email) return out;
  for (const row of await watchesFor(ctx, email)) {
    if (row.confirmedAt === undefined) {
      out.set(row.receipt, { ...OFF, state: "pending" });
      continue;
    }
    const held = await receiptRow(ctx, row.receipt);
    out.set(row.receipt, {
      state: "on",
      status: held?.status ?? null,
      group: held?.group ?? null,
      checkedAt: held?.checkedAt ?? null,
      changedAt: held?.changedAt ?? null,
      notFound: held?.notFound === true,
    });
  }
  return out;
}

function daysOf(c: Doc<"cases">, field: CaseReceiptField): ReceiptRow["days"] {
  const day = (key: string | undefined): string | null => {
    const value = key ? (c as Record<string, unknown>)[key] : null;
    return typeof value === "string" && value !== "" ? value : null;
  };
  const start = RECEIPT_DATE_FIELDS[field];
  const end = RECEIPT_DECIDED_FIELDS[field];
  return { filed: day(start.filed), received: day(start.receipt), approved: day(end.approved), denied: day(end.denied) };
}

/** The decision the case itself holds for a receipt, and its day; null while it holds none. */
export function decidedOn(c: Doc<"cases">, field: CaseReceiptField): { grp: "approved" | "denied"; day: string } | null {
  const { approved, denied } = daysOf(c, field);
  return approved ? { grp: "approved", day: approved } : denied ? { grp: "denied", day: denied } : null;
}

async function rowsFor(ctx: QueryCtx, email: string | null, cases: readonly Doc<"cases">[]): Promise<ReceiptRow[]> {
  const watches = await watchesByReceipt(ctx, email);
  const out: ReceiptRow[] = [];
  for (const c of cases) {
    for (const r of receiptsOfCase(c)) {
      if (out.length >= RECEIPTS_LISTED_MAX) return out;
      out.push({ caseId: c._id, caseLabel: caseTitle(c), ...r, watch: watches.get(r.receipt) ?? OFF, days: daysOf(c, r.field) });
    }
  }
  return out;
}

/** The receipts the address follows that no listed case holds, each with what the checker last read. */
async function followedOnly(ctx: QueryCtx, email: string | null, onCases: readonly ReceiptRow[]): Promise<{ receipt: string; watch: ReceiptRow["watch"] }[]> {
  const held = new Set(onCases.map((r) => r.receipt));
  const out: { receipt: string; watch: ReceiptRow["watch"] }[] = [];
  for (const [receipt, watch] of await watchesByReceipt(ctx, email)) {
    if (!held.has(receipt) && out.length < RECEIPTS_LISTED_MAX) out.push({ receipt, watch });
  }
  return out;
}

export async function ownCase(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases"> | null> {
  const c = await ctx.db.get(caseId);
  return c && c.userId === userId && c.deletedAt === undefined ? c : null;
}

/** One case's receipts, for its green card tab. Null for a case this account can't see. */
export const forCase = query({
  args: { caseId: v.id("cases") },
  returns: v.union(listValidator, v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const c = await ownCase(ctx, userId, args.caseId);
    if (!c) return null;
    const email = await accountEmail(ctx, userId);
    return {
      verified: email !== null && (await isEmailVerified(ctx, userId)),
      canWatch: email !== null,
      email,
      receipts: await rowsFor(ctx, email, [c]),
      // One case's tab lists that case's receipts alone; the dashboard's list carries the address's other follows.
      followed: [],
    };
  },
});

/** Every receipt on every live case of the account, for the dashboard. Null when signed out. */
export const mine = query({
  args: {},
  returns: v.union(listValidator, v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    // The one read of an account's cases every list shares; newest first here, so a ceiling leaves out the oldest.
    const { cases } = await readUserCases(ctx, userId);
    cases.reverse();
    const email = await accountEmail(ctx, userId);
    const verified = email !== null && (await isEmailVerified(ctx, userId));
    const receipts = await rowsFor(ctx, email, cases);
    return { verified, canWatch: email !== null, email, receipts, followed: verified ? await followedOnly(ctx, email, receipts) : [] };
  },
});

const replyValidator = v.object({ state: stateValidator, message: v.string() });
type Reply = { state: WatchState; message: string };

/** Watch one receipt on one of the account's cases, by email to the account's own address. */
export const watch = mutation({
  args: { caseId: v.id("cases"), field: fieldValidator },
  returns: replyValidator,
  handler: async (ctx, args): Promise<Reply> => {
    const userId = await getCurrentUserId(ctx);
    const c = await ownCase(ctx, userId, args.caseId);
    if (!c) throw new ConvexError("That case wasn't found.");
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });

    const receipt = watchableReceipt(String(c[args.field as CaseReceiptField] ?? ""));
    if (!receipt) throw new ConvexError("That receipt number isn't three letters and ten digits, so it can't be watched.");
    const email = await accountEmail(ctx, userId);
    if (!email) throw new ConvexError("Your account has no email address we can send alerts to.");
    return await startReceiptAlert(ctx, userId, email, receipt, "case");
  },
});

/**
 * Whether a case is the person's own rather than one they keep for someone else, so its new receipts start the account's
 * own alerts: their own road always; any other case that isn't the sample when the account is on the waiting side (sideOf,
 * from the role picked at setup).
 */
export async function alertsOwnReceipts(ctx: QueryCtx, c: Doc<"cases">): Promise<boolean> {
  if (c.ownRoad === true) return true;
  if (c.isSample === true) return false;
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", c.userId))
    .first();
  return profile !== null && sideOf(profile) === "waiting";
}

/** The person's own asylum case with an I-589 receipt USCIS can be asked about, while the switch is on; else null. */
async function ownAsylumReceipt(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<{ c: Doc<"cases">; receipt: string } | null> {
  if (!asylumReceiptAlertsOpen()) return null;
  const c = await ownCase(ctx, userId, caseId);
  const receipt = c && asylumReceiptOf(c);
  return c && receipt && (await alertsOwnReceipts(ctx, c)) ? { c, receipt } : null;
}

/** The status alert of the person's own asylum case: off until they turn it on. Null where there's none to offer. */
export const asylumAlert = query({
  args: { caseId: v.id("cases") },
  returns: v.union(v.object({ receipt: v.string(), canWatch: v.boolean(), watch: watchValidator }), v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const own = userId === null ? null : await ownAsylumReceipt(ctx, userId, args.caseId);
    if (!own || !userId) return null;
    const email = await accountEmail(ctx, userId);
    const watch = (await watchesByReceipt(ctx, email)).get(own.receipt) ?? OFF;
    return watch.state === "off" && !asylumReceiptWaits(own.c) ? null : { receipt: own.receipt, canWatch: email !== null, watch };
  },
});

/** Turn that alert on, by the person's own press and no other way. */
export const watchAsylum = mutation({
  args: { caseId: v.id("cases") },
  returns: replyValidator,
  handler: async (ctx, args): Promise<Reply> => {
    const userId = await getCurrentUserId(ctx);
    const own = await ownAsylumReceipt(ctx, userId, args.caseId);
    if (!own) throw new ConvexError("This case has no asylum receipt we can check.");
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const email = await accountEmail(ctx, userId);
    if (!email) throw new ConvexError("Your account has no email address we can send alerts to.");
    return await startReceiptAlert(ctx, userId, email, own.receipt, "case");
  },
});

/**
 * Start the account's own receipt alert for one receipt: the one way a signed-in account starts one, from a saved
 * case's receipt (`watch`) or from what the Chrome extension read in the person's USCIS account
 * (convex/uscisAccountReads.ts). The one-click start waits for its Privacy Policy line (RECEIPT_ALERT_ONE_CLICK); until
 * then every account confirms by email, the way a sign-up on the lookup page does.
 */
export async function startReceiptAlert(
  ctx: MutationCtx,
  userId: Id<"users">,
  email: string,
  receipt: string,
  source: string,
): Promise<Reply> {
  {
    const existing = await ctx.db
      .query("uscisWatches")
      .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
      .first();
    // Asked for from the account itself (a case's "Watch it", a number added to the road): a watch reading the USCIS
    // account started is the person's own from now on, so deleting what reading saved leaves it.
    if (existing) await adoptWatch(ctx, existing, source);

    if (!RECEIPT_ALERT_ONE_CLICK || !(await isEmailVerified(ctx, userId))) {
      const sent: { ok: boolean; message: string } = await ctx.runMutation(internal.uscisAlerts.subscribe, {
        email,
        receipt,
        source,
      });
      return { state: sent.ok ? "pending" : "off", message: sent.message };
    }

    if (existing?.confirmedAt !== undefined) {
      return { state: "on", message: `We already email ${email} when ${receipt} changes.` };
    }
    if (!existing && (await watchesFor(ctx, email)).length >= MAX_RECEIPTS_ON_SAVED_CASES) {
      return {
        state: "off",
        message: `Your address already watches ${MAX_RECEIPTS_ON_SAVED_CASES} receipts, the most one account can. Stop one to watch this.`,
      };
    }
    if (!(await turnOnWatch(ctx, email, receipt, source, existing))) {
      return {
        state: existing ? "pending" : "off",
        message: "We're watching as many receipts as we can right now. Try again in a few days, when we've made room.",
      };
    }
    await recordConsentAtConfirm(ctx, email);
    return { state: "on", message: `We'll email ${email} when USCIS changes the status of ${receipt}.` };
  }
}

/**
 * Start one receipt's alert at an address already proved, with no confirmation email: `existing` is its sign-up still
 * waiting for one, if any. False when the receipt is new and the site watches as many as it can, and then nothing is
 * written. The caller has checked the address's limits and records its consent.
 */
export async function turnOnWatch(
  ctx: MutationCtx,
  email: string,
  receipt: string,
  source: string,
  existing: Doc<"uscisWatches"> | null,
): Promise<boolean> {
  // The receipt's row first: a full beta writes nothing, the way a confirm click on a full beta does.
  const held = await addWatcher(ctx, receipt);
  if (!held) return false;
  const now = Date.now();
  // The status the receipt shows now, when the checker has read it, is the baseline: the first email is a change.
  const confirmed = { confirmedAt: now, confirmationOwed: undefined, lastAlertedStatus: held.status, lastAlertedOn: held.uscisOn, alertDue: undefined };
  if (existing) await ctx.db.patch(existing._id, confirmed);
  else await ctx.db.insert("uscisWatches", { email, receipt, createdAt: now, source, ...confirmed });
  return true;
}

/** Stop the account's own alert for one receipt, confirmed or still waiting for its confirmation. */
export const stop = mutation({
  args: { receipt: v.string() },
  returns: replyValidator,
  handler: async (ctx, args): Promise<Reply> => {
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const receipt = watchableReceipt(args.receipt);
    const email = await accountEmail(ctx, userId);
    if (!receipt || !email) return { state: "off", message: "That receipt isn't watched." };
    const row = await ctx.db
      .query("uscisWatches")
      .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
      .first();
    // The same stop the preference page makes (emailPrefs.turnOffMine): deleted, with what was queued for it.
    if (row) {
      await deleteWatch(ctx, row);
      await dropQueued(ctx, email, `uscis:${row._id}`);
    }
    return { state: "off", message: `We've stopped the emails about ${receipt}.` };
  },
});

/** A watched receipt's new status in the app's notifications (scheduled by uscisAlerts.recordResults). */
export const noticeReceiptChange = internalMutation({
  args: { email: v.string(), receipt: v.string(), status: v.string(), group: v.string(), form: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (ALERT_NEWS_IN_APP) await notifyReceiptChange(ctx, args);
    return null;
  },
});

/** A followed block's news in the app's notifications (scheduled by blockAlerts.recordTold). */
export const noticeBlockNews = internalMutation({
  args: { email: v.string(), block: v.string(), title: v.string(), message: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (ALERT_NEWS_IN_APP) await notifyBlockNews(ctx, args);
    return null;
  },
});
