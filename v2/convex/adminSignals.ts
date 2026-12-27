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

import { followKind } from "./lib/followKinds";
import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { monthLabel } from "./lib/newsletterCompose";
import { summarizeNewsletter } from "./lib/newsletterSummary";
import { adminSummaryValidator } from "./lib/newsletterValidators";


import { query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { needsConsent, POLICY_CONSENT_VERSION } from "./lib/policyConsent";
import { sideOf } from "./lib/audience";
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

/** Newest rows of each subscription list the panel shows. */
const SUBSCRIPTIONS_SHOWN = 500;
/** Newest accounts the panel shows. */
const USERS_SHOWN = 200;
/** Profiles read to count who signed in this week and to join onto those accounts: every one, with room to grow. */
const PROFILES_READ = 5000;
/** Accounts read to count who accepted the policy version in force: past this the count says it's partial. */
const POLICY_ACCOUNTS_READ = 5000;
/** Newest in-app case additions the panel shows. */
const CASES_SCANNED = 150;
const CASES_SHOWN = 100;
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

const subValidator = v.array(
  v.object({
    email: v.string(),
    subject: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("confirmed"),
      v.literal("unsubscribed"),
    ),
    createdAt: v.number(),
    lastNotifiedAt: v.union(v.number(), v.null()),
    confirmedAt: v.union(v.number(), v.null()),
    unsubscribedAt: v.union(v.number(), v.null()),
    alertCount: v.union(v.number(), v.null()),
    lastSeen: v.union(v.string(), v.null()),
    source: v.union(v.string(), v.null()),
  }),
);

/** The clock fields every subscription table shares. */
const clock = (r: { confirmedAt?: number; unsubscribedAt?: number; source?: string }) => ({
  confirmedAt: r.confirmedAt ?? null,
  unsubscribedAt: r.unsubscribedAt ?? null,
  source: r.source ?? null,
});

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
  /** Whose it is: the person's road, another case of their own, their H-1B, or none of those (a client's). */
  own: v.union(v.literal("road"), v.literal("own case"), v.literal("own H-1B"), v.null()),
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
    if (c.deletedAt || c.isSample === true) continue;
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
      own: c.ownRoad === true ? ("road" as const) : c.ownCase === true ? ("own case" as const) : c.ownVisa === true ? ("own H-1B" as const) : null,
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

export const getSignals = query({
  args: {},
  returns: v.object({
    totals: v.object({
      users: v.union(v.number(), v.null()),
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
    recentUsers: v.array(
      v.object({ email: v.string(), createdAt: v.number() }),
    ),
    subscriptions: v.object({
      caseAlerts: subValidator,
      queueAlerts: subValidator,
      bulletinAlerts: subValidator,
      employerAlerts: subValidator,
      news: subValidator,
    }),
    newsletter: adminSummaryValidator,
    recentCases: v.array(caseAdditionValidator),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const now = Date.now();
    const d7 = now - 7 * MS_PER_DAY;
    const d14 = now - 14 * MS_PER_DAY;

    // Users: newest first. The tables here are small (hundreds of rows);
    // every collect() below is bounded by the size of the product itself.
    const users = await ctx.db.query("users").order("desc").take(USERS_SHOWN);
    const living = users.filter((u) => !u.deletedAt);
    // Every account read, not the newest few: the panel's own pager and rows-per-page choice cut the list.
    const recentUsers = living.map((u) => ({
      email: u.email ?? "(no email)",
      createdAt: u._creationTime,
    }));

    // Bounded, not collect(): the panel is a scan surface, not an export.
    const profiles = await ctx.db.query("userProfiles").take(PROFILES_READ);
    const activeLast7d = profiles.filter(
      (p) => (p.lastLoginAt ?? 0) > d7,
    ).length;

    const caseAlerts = (await ctx.db.query("caseStatusAlerts").order("desc").take(SUBSCRIPTIONS_SHOWN)).map(
      (r): SignalSub => ({
        email: r.email,
        subject: r.caseNumber,
        status: status(r),
        createdAt: r._creationTime,
        lastNotifiedAt: r.lastAlertSentAt ?? null,
        ...clock(r),
        alertCount: r.alertCount ?? null,
        lastSeen: r.lastSeenStatus ?? null,
      }),
    );
    const queueAlerts = (await ctx.db.query("dolQueueAlerts").order("desc").take(SUBSCRIPTIONS_SHOWN)).map(
      (r): SignalSub => ({
        email: r.email,
        subject: `${QUEUE_SHORT[r.queue ?? "perm"]}, ${monthLabel(r.filingMonth)}`,
        status: status(r),
        createdAt: r._creationTime,
        lastNotifiedAt: r.notifiedAt ?? null,
        ...clock(r),
        alertCount: r.notifiedAt ? 1 : 0,
        lastSeen: null,
      }),
    );
    const bulletinAlerts = (await ctx.db.query("bulletinAlerts").order("desc").take(SUBSCRIPTIONS_SHOWN)).map(
      (r): SignalSub => ({
        email: r.email,
        subject: `Visa bulletin, ${r.category} ${r.country}`,
        status: status(r),
        createdAt: r._creationTime,
        lastNotifiedAt: r.lastAlertSentAt ?? null,
        ...clock(r),
        alertCount: r.alertCount ?? null,
        lastSeen: r.lastSeenCutoff ?? null,
      }),
    );
    const employerAlerts = (await ctx.db.query("employerAlerts").order("desc").take(SUBSCRIPTIONS_SHOWN)).map(
      (r): SignalSub => ({
        email: r.email,
        subject: followKind(r.slug) === "firm" ? `${r.employerName} (law firm)` : followKind(r.slug) === "h1b" ? `${r.employerName} (H-1B filings)` : followKind(r.slug) === "jobs" ? `${r.employerName} (open jobs)` : followKind(r.slug) === "court" ? `${r.employerName} (court)` : r.scope === "each" ? `${r.employerName} (every case)` : r.employerName,
        status: status(r),
        createdAt: r._creationTime,
        lastNotifiedAt: r.lastAlertSentAt ?? null,
        ...clock(r),
        alertCount: r.alertCount ?? null,
        lastSeen: null,
      }),
    );
    const news = (await ctx.db.query("newsSubscribers").order("desc").take(SUBSCRIPTIONS_SHOWN)).map(
      (r): SignalSub => ({
        email: r.email,
        subject: "Product news",
        status: status(r),
        createdAt: r.createdAt,
        lastNotifiedAt: null,
        ...clock(r),
        alertCount: null,
        lastSeen: null,
      }),
    );

    // In-app case additions, newest first. getCaseAdditions below reads every one, a page at a time.
    const cases = await ctx.db.query("cases").order("desc").take(CASES_SCANNED);
    const recentCases = (await caseAdditions(ctx, cases)).slice(0, CASES_SHOWN);

    const everyone = await ctx.db.query("users").take(POLICY_ACCOUNTS_READ);
    const accounts = everyone.filter((u) => !u.deletedAt);
    const accepted = accounts.filter((u) => !needsConsent(u.policyAcceptedVersion));

    return {
      policy: {
        version: POLICY_CONSENT_VERSION,
        accounts: accounts.length,
        accepted: accepted.length,
        // Signing up stamps the version in the same moment; an acceptance a minute later or more was asked for.
        acceptedWhenAsked: accepted.filter((u) => (u.policyAcceptedAt ?? 0) - u._creationTime > MS_PER_MINUTE).length,
        partial: everyone.length >= POLICY_ACCOUNTS_READ,
      },
      totals: {
        users: living.length >= 200 ? null : living.length,
        activeLast7d,
        signupsLast14d: living.filter((u) => u._creationTime > d14).length,
      },
      recentUsers,
      subscriptions: {
        caseAlerts,
        queueAlerts,
        bulletinAlerts,
        employerAlerts,
        news,
      },
      recentCases,
      newsletter: await summarizeNewsletter(ctx),
    };
  },
});
