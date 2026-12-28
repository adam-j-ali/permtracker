/**
 * The admin "signals" panel: who signed up, who subscribed to what, who
 * added which case, and whether anyone is actually using the thing.
 *
 * Growth signal belongs on the admin page, not in a database query.
 *
 * WHAT IS DELIBERATELY NOT HERE: public case SEARCHES. The lookup page
 * redacts case numbers from analytics on purpose (a case number is a
 * person's immigration record; the legal pages promise we do not build
 * profiles of visitors), so there is no per-visitor search log to show.
 * The closest honest proxy - cases the public lookup DISCOVERED and
 * recorded - lives in the public-data database and can join this panel later via a server
 * route if wanted.
 *
 * SECURITY: requireAdmin() on the query; every row here contains user
 * email addresses and belongs behind it.
 */

import { namedFollow } from "./lib/followKinds";
import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator, type PaginationOptions } from "convex/server";
import { monthLabel } from "./lib/newsletterCompose";
import { summarizeNewsletter } from "./lib/newsletterSummary";
import { adminSummaryValidator } from "./lib/newsletterValidators";


import { query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { needsConsent, POLICY_CONSENT_VERSION } from "./lib/policyConsent";
import { sideOf } from "./lib/audience";
import { isAddedCase } from "./lib/liveCases";
import { greenCardKindName, nowStepLabel } from "./lib/road/caseRoadView";
import type { DolQueue } from "./lib/mailKinds";
import type { Doc } from "./_generated/dataModel";

const QUEUE_SHORT: Record<DolQueue, string> = {
  perm: "PERM queue",
  "pwd-oews": "Wage requests (OEWS)",
  "pwd-nonoews": "Wage requests (non-OEWS)",
  "h1b-oews": "H-1B wage requests (OEWS)",
  "h1b-nonoews": "H-1B wage requests (non-OEWS)",
  "h2b-oews": "H-2B wage requests",
  "cw1-oews": "CW-1 wage requests",
};

/** Rows of each list that getSignals still carries for the page released before the lists were read whole. */
const NEWEST_KEPT = 500;
/** Profiles read to count who signed in this week every one, with room to grow. */
const PROFILES_READ = 5000;
/** Accounts read for the counts: past this they say they're partial. */
const ACCOUNTS_READ = 5000;
/** The fields that hold a case's number, the first held naming the case, with what each number is. */
const NUMBER_FIELDS = [
  ["caseNumber", "DOL case"],
  ["i140ReceiptNumber", "I-140 receipt"],
  ["i130ReceiptNumber", "I-130 receipt"],
  ["i485ReceiptNumber", "I-485 receipt"],
  ["i589ReceiptNumber", "I-589 receipt"],
  ["pwdCaseNumber", "Wage request"],
  ["lcaCaseNumber", "LCA"],
  ["h1bReceiptNumber", "I-129 receipt"],
] as const satisfies readonly (readonly [keyof Doc<"cases">, string])[];
/** Dates a road can start from without a number. */
const DATE_FIELDS = ["pwdFilingDate", "eta9089FilingDate", "i140FilingDate", "i130FilingDate", "i485FilingDate", "i589FilingDate"] as const satisfies readonly (keyof Doc<"cases">)[];

/** One subscription row, shaped for a table the admin can scan. */
interface SignalSub {
  email: string;
  /** What they subscribed to, in words ("G-100-...", "PWD OEWS · 2025-11"). */
  subject: string;
  status: "pending" | "confirmed" | "unsubscribed";
  createdAt: number;
  /** Last time a real alert was sent, when the table records one. */
  lastNotifiedAt: number | null;
  /** When the address confirmed, and when it stopped: the subscription's own clock. */
  confirmedAt: number | null;
  unsubscribedAt: number | null;
  /** Alerts sent on this subscription, where the table counts them. */
  alertCount: number | null;
  /** What the alert last reported (a case's status, a bulletin cutoff). */
  lastSeen: string | null;
  /** Where the person signed up, as the form recorded it. */
  source: string | null;
}

const status = (r: {
  confirmedAt?: number;
  unsubscribedAt?: number;
}): SignalSub["status"] =>
  r.unsubscribedAt ? "unsubscribed" : r.confirmedAt ? "confirmed" : "pending";

const subValidator = v.object({
  email: v.string(),
  subject: v.string(),
  status: v.union(v.literal("pending"), v.literal("confirmed"), v.literal("unsubscribed")),
  createdAt: v.number(),
  lastNotifiedAt: v.union(v.number(), v.null()),
  confirmedAt: v.union(v.number(), v.null()),
  unsubscribedAt: v.union(v.number(), v.null()),
  alertCount: v.union(v.number(), v.null()),
  lastSeen: v.union(v.string(), v.null()),
  source: v.union(v.string(), v.null()),
});
const signupValidator = v.object({ email: v.string(), createdAt: v.number() });

type SubscriptionTable = "caseStatusAlerts" | "dolQueueAlerts" | "bulletinAlerts" | "employerAlerts" | "newsSubscribers";

/** One table's subscriptions, newest first, each row in the panel's shape; `own` says what only this table knows. */
function subscriptions<T extends SubscriptionTable>(
  table: T,
  own: (r: Doc<T>) => Pick<SignalSub, "subject"> & Partial<Pick<SignalSub, "lastNotifiedAt" | "alertCount" | "lastSeen">>,
) {
  // Every one of these tables carries the same clock; the compiler can't follow that through a generic table name.
  const row = (r: Doc<SubscriptionTable>): SignalSub => ({
    email: r.email,
    status: status(r),
    createdAt: r._creationTime,
    confirmedAt: r.confirmedAt ?? null,
    unsubscribedAt: r.unsubscribedAt ?? null,
    source: r.source ?? null,
    lastNotifiedAt: null,
    alertCount: null,
    lastSeen: null,
    ...own(r as never),
  });
  const newestFirst = (ctx: QueryCtx) => ctx.db.query(table as SubscriptionTable).order("desc");
  return {
    newest: async (ctx: QueryCtx, n: number) => (await newestFirst(ctx).take(n)).map(row),
    page: async (ctx: QueryCtx, opts: PaginationOptions) => {
      const read = await newestFirst(ctx).paginate(opts);
      return { ...read, page: read.page.map(row) };
    },
  };
}

/** The lists of people who follow something. */
const SUBSCRIPTIONS = {
  caseAlerts: subscriptions("caseStatusAlerts", (r) => ({
    subject: r.caseNumber,
    lastNotifiedAt: r.lastAlertSentAt ?? null,
    alertCount: r.alertCount ?? null,
    lastSeen: r.lastSeenStatus ?? null,
  })),
  queueAlerts: subscriptions("dolQueueAlerts", (r) => ({
    subject: `${QUEUE_SHORT[r.queue ?? "perm"]}, ${monthLabel(r.filingMonth)}`,
    lastNotifiedAt: r.notifiedAt ?? null,
    alertCount: r.notifiedAt ? 1 : 0,
  })),
  bulletinAlerts: subscriptions("bulletinAlerts", (r) => ({
    subject: `Visa bulletin, ${r.category} ${r.country}`,
    lastNotifiedAt: r.lastAlertSentAt ?? null,
    alertCount: r.alertCount ?? null,
    lastSeen: r.lastSeenCutoff ?? null,
  })),
  employerAlerts: subscriptions("employerAlerts", (r) => ({
    subject: namedFollow(r.slug, r.employerName, r) ?? (r.scope === "each" ? `${r.employerName}, every case` : r.employerName),
    lastNotifiedAt: r.lastAlertSentAt ?? null,
    alertCount: r.alertCount ?? null,
  })),
  news: subscriptions("newsSubscribers", () => ({ subject: "Product news" })),
};

/** One case added in the app, as the admin list shows it. */
const caseAdditionValidator = v.object({
  email: v.string(),
  employerName: v.string(),
  caseNumber: v.union(v.string(), v.null()),
  createdAt: v.number(),
  /** DOL's status as the watch last saw it for the case, or null. */
  liveStatus: v.union(v.string(), v.null()),
  /** Which side the owner's account opens on. */
  side: v.union(v.literal("waiting"), v.literal("managing")),
  /** What the case is: its green card road's kind, or its visa. */
  kind: v.string(),
  /** Where its road stands ("Now: I-140"), for a green card case. */
  step: v.union(v.string(), v.null()),
  /** The number that names it, from whichever field holds one, and what that number is. */
  number: v.union(v.string(), v.null()),
  numberLabel: v.union(v.string(), v.null()),
  /** Whose it is, in the list's words, or null for a client's. */
  own: v.union(v.literal("their own"), v.literal("another of their own"), v.literal("their own visa"), v.null()),
  household: v.union(v.string(), v.null()),
  /** Why it shows no number, so an empty-looking row says what it holds. */
  missing: v.union(v.string(), v.null()),
});

/**
 * Cases as the admin list shows them, with the owner's email and side joined. Every kind of case shows as what it is
 * (a road started from a USCIS receipt or from dates alone looked empty with only the DOL number shown), and deleted
 * cases and the onboarding sample are left out.
 */
async function caseAdditions(ctx: QueryCtx, cases: Doc<"cases">[]) {
  const rows = [];
  const sides = new Map<string, "waiting" | "managing">();
  for (const c of cases) {
    if (!isAddedCase(c)) continue;
    const owner = await ctx.db.get(c.userId);
    let side = sides.get(c.userId);
    if (!side) {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", c.userId)).unique();
      side = sideOf(profile);
      sides.set(c.userId, side);
    }
    const named = NUMBER_FIELDS.find(([f]) => typeof c[f] === "string" && (c[f] as string).trim() !== "");
    const green = (c.caseType ?? "green-card") === "green-card";
    rows.push({
      email: owner?.email ?? "(deleted user)",
      employerName: c.employerName,
      caseNumber: c.caseNumber ?? null,
      createdAt: c._creationTime,
      liveStatus: c.liveStatus ?? null,
      side,
      kind: green ? greenCardKindName(c.caseBasis) : String(c.caseType).toUpperCase().replace(/^H(\d)/, "H-$1"),
      step: green ? nowStepLabel(c as never) : null,
      number: named ? (c[named[0]] as string) : null,
      numberLabel: named ? named[1] : null,
      own: c.ownRoad === true ? ("their own" as const) : c.ownCase === true ? ("another of their own" as const) : c.ownVisa === true ? ("their own visa" as const) : null,
      household: c.householdRole ?? null,
      missing: named ? null : DATE_FIELDS.some((f) => typeof c[f] === "string" && c[f]) ? "no number yet, dates only" : "no number or dates yet",
    });
  }
  return rows;
}

/** Every case added in the app, newest first, a page at a time: the admin list reads pages until it has them all. */
export const getCaseAdditions = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(caseAdditionValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query("cases").order("desc").paginate(args.paginationOpts);
    return { ...result, page: await caseAdditions(ctx, result.page) };
  },
});

/** One list of subscriptions whole, newest first, a page at a time. */
export const getSubscriptions = query({
  args: {
    list: v.union(v.literal("caseAlerts"), v.literal("queueAlerts"), v.literal("bulletinAlerts"), v.literal("employerAlerts"), v.literal("news")),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(subValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    return await SUBSCRIPTIONS[args.list].page(ctx, args.paginationOpts);
  },
});

const signup = (u: Doc<"users">) => ({ email: u.email ?? "(no email)", createdAt: u._creationTime });

/** Every account that still stands, newest first, a page at a time. */
export const getSignups = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(signupValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const read = await ctx.db.query("users").order("desc").paginate(args.paginationOpts);
    return { ...read, page: read.page.filter((u) => !u.deletedAt).map(signup) };
  },
});

export const getSignals = query({
  args: {},
  returns: v.object({
    totals: v.object({
      users: v.number(),
      activeLast7d: v.number(),
      signupsLast14d: v.number(),
    }),
    /** Who has accepted the policy version in force, as counts alone. */
    policy: v.object({
      version: v.string(),
      accounts: v.number(),
      accepted: v.number(),
      /** Of those, the accounts older than their acceptance: they accepted the change when the banner asked. */
      acceptedWhenAsked: v.number(),
      partial: v.boolean(),
    }),
    newsletter: adminSummaryValidator,
    // Read by the page released before getSignups and getSubscriptions: both go once that page has been replaced a day.
    recentUsers: v.array(signupValidator),
    subscriptions: v.object({
      caseAlerts: v.array(subValidator),
      queueAlerts: v.array(subValidator),
      bulletinAlerts: v.array(subValidator),
      employerAlerts: v.array(subValidator),
      news: v.array(subValidator),
    }),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const now = Date.now();
    const profiles = await ctx.db.query("userProfiles").take(PROFILES_READ);
    const everyone = await ctx.db.query("users").order("desc").take(ACCOUNTS_READ);
    const accounts = everyone.filter((u) => !u.deletedAt);
    const accepted = accounts.filter((u) => !needsConsent(u.policyAcceptedVersion));

    return {
      policy: {
        version: POLICY_CONSENT_VERSION,
        accounts: accounts.length,
        accepted: accepted.length,
        // Signing up stamps the version in the same moment; an acceptance a minute later or more was asked for.
        acceptedWhenAsked: accepted.filter((u) => (u.policyAcceptedAt ?? 0) - u._creationTime > MS_PER_MINUTE).length,
        partial: everyone.length >= ACCOUNTS_READ,
      },
      totals: {
        users: accounts.length,
        activeLast7d: profiles.filter((p) => (p.lastLoginAt ?? 0) > now - 7 * MS_PER_DAY).length,
        signupsLast14d: accounts.filter((u) => u._creationTime > now - 14 * MS_PER_DAY).length,
      },
      newsletter: await summarizeNewsletter(ctx),
      recentUsers: accounts.slice(0, NEWEST_KEPT).map(signup),
      subscriptions: {
        caseAlerts: await SUBSCRIPTIONS.caseAlerts.newest(ctx, NEWEST_KEPT),
        queueAlerts: await SUBSCRIPTIONS.queueAlerts.newest(ctx, NEWEST_KEPT),
        bulletinAlerts: await SUBSCRIPTIONS.bulletinAlerts.newest(ctx, NEWEST_KEPT),
        employerAlerts: await SUBSCRIPTIONS.employerAlerts.newest(ctx, NEWEST_KEPT),
        news: await SUBSCRIPTIONS.news.newest(ctx, NEWEST_KEPT),
      },
    };
  },
});
