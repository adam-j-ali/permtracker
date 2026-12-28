/**
 * The admin's Analytics tab: one stored row per Eastern day, so the page reads a year in a few hundred small rows
 * and no query reads a whole table of people. Rules are in lib/growth.ts, the shape in lib/growthShape.ts.
 *
 * Counts only: no name, address, case or receipt number is stored here. Today's row is counted again every ten
 * minutes and yesterday's until 2 AM, then a day is left as it was, so an account or a receipt alert deleted later
 * (its row goes with it) doesn't rewrite a day already counted. Days before this shipped were counted from the rows
 * still held then, so they miss what had been deleted.
 */
import { v } from "convex/values";

import scripted from "../scripts/data/scripted_visits.json";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, query, type MutationCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { accountsOf, activeOf, alertsOf, byHour, easternDayBounds, joinWeeks, VISIT_DOMAIN_SQL, visitFrom } from "./lib/growth";
import type { AlertFormSteps, AlertKind, Growth, GrowthDay, VisitFrom } from "./lib/growthShape";
import { visitsValidator } from "./lib/growthTables";
import { recordError } from "./lib/errorRecording";
import { dayFromNumber, dayNumber, easternDay, easternHour, MS_PER_DAY } from "./lib/time";

/** Rows read of one kind for one day; the busiest day so far is under 200 of any kind. */
const DAY_READ = 2_000;
/** Accounts read for who came back. Past it the oldest are left out. */
const PEOPLE_READ = 3_000;
/** Days of the join weeks: half a year, so each account's first case is one short read and there's a known most. */
const WEEKS_DAYS = 182;
/** Days the tab draws at most. */
const DAYS_SHOWN = 400;
/** Days counted in one pass of the backfill. */
const BACKFILL_STEP = 10;
/** Until this Eastern hour yesterday is still counted again, for what was confirmed just before midnight. */
const YESTERDAY_UNTIL_HOUR = 2;

const CONFIRMED = {
  uscisWatches: "receipt",
  blockAlerts: "block",
  employerAlerts: "employer",
  bulletinAlerts: "bulletin",
  dolQueueAlerts: "queue",
  monthAlerts: "month",
  postedAlerts: "posted",
  policyAlerts: "policy",
  newsSubscribers: "news",
  newsletterSubscribers: "newsletter",
} as const satisfies Record<string, AlertKind>;

/** Alerts that start on the tap itself, with no email to confirm. */
const STARTED = {
  telegramFollows: "telegram",
  caseStatusPushAlerts: "browser",
  bulletinPushAlerts: "browser",
  uscisPushAlerts: "browser",
  blockPushAlerts: "browser",
  queuePushAlerts: "browser",
  employerPushAlerts: "browser",
  followPushAlerts: "browser",
} as const satisfies Record<string, AlertKind>;

type Counted = Pick<GrowthDay, "accounts" | "cases" | "alerts"> & { receipts: NonNullable<GrowthDay["receipts"]> };

async function countReceipts(ctx: MutationCtx, day: string): Promise<Counted["receipts"]> {
  const { from, to } = easternDayBounds(day);
  const count = async (table: "uscisTypedReceipts" | "blockRequests") =>
    (await ctx.db.query(table).withIndex("by_firstAt", (q) => q.gte("firstAt", from).lt("firstAt", to)).take(DAY_READ)).length;
  return { typed: await count("uscisTypedReceipts"), blocks: await count("blockRequests") };
}

async function countDay(ctx: MutationCtx, day: string): Promise<Counted> {
  const { from, to } = easternDayBounds(day);
  const profiles = await ctx.db
    .query("userProfiles")
    .withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to))
    .take(DAY_READ);
  const cases = (
    await ctx.db.query("cases").withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to)).take(DAY_READ)
  ).filter((c) => !c.isSample);

  const confirmed: { kind: AlertKind; at: number }[] = [];
  let asked = 0;
  let stopped = 0;
  for (const r of await ctx.db.query("caseStatusAlerts").withIndex("by_confirmed", (q) => q.gte("confirmedAt", from).lt("confirmedAt", to)).take(DAY_READ)) {
    confirmed.push({ kind: "case", at: r.confirmedAt! });
  }
  for (const table of Object.keys(CONFIRMED) as (keyof typeof CONFIRMED)[]) {
    const rows = await ctx.db.query(table).withIndex("by_confirmed_created", (q) => q.gte("confirmedAt", from).lt("confirmedAt", to)).take(DAY_READ);
    for (const r of rows) confirmed.push({ kind: CONFIRMED[table], at: r.confirmedAt! });
    asked += (await ctx.db.query(table).withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to)).take(DAY_READ)).length;
  }
  asked += (await ctx.db.query("caseStatusAlerts").withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to)).take(DAY_READ)).length;
  for (const table of ["caseStatusAlerts", "bulletinAlerts", "employerAlerts"] as const) {
    stopped += (await ctx.db.query(table).withIndex("by_alert_sweep", (q) => q.gte("unsubscribedAt", from).lt("unsubscribedAt", to)).take(DAY_READ)).length;
  }
  for (const table of Object.keys(STARTED) as (keyof typeof STARTED)[]) {
    const rows = await ctx.db.query(table).withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to)).take(DAY_READ);
    for (const r of rows) confirmed.push({ kind: STARTED[table], at: r._creationTime });
  }
  return {
    accounts: accountsOf(profiles.map((p) => ({ at: p._creationTime, role: p.jobTitle }))),
    cases: { all: cases.length, people: new Set(cases.map((c) => c.userId)).size, byHour: byHour(cases.map((c) => c._creationTime)) },
    alerts: alertsOf(confirmed, asked, stopped),
    receipts: await countReceipts(ctx, day),
  };
}

async function rowOf(ctx: MutationCtx, day: string) {
  return ctx.db.query("growthDays").withIndex("by_day", (q) => q.eq("day", day)).unique();
}

async function store(ctx: MutationCtx, day: string, now: number): Promise<void> {
  const counted = { ...(await countDay(ctx, day)), countedAt: now };
  const row = await rowOf(ctx, day);
  if (row) await ctx.db.patch(row._id, counted);
  else await ctx.db.insert("growthDays", { day, ...counted });
}

/** Every ten minutes: today so far, and yesterday while it's still early. */
export const countToday = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const today = easternDay(now);
    await store(ctx, today, now);
    if (easternHour(now) < YESTERDAY_UNTIL_HOUR) await store(ctx, dayFromNumber(dayNumber(today) - 1), now);
    return null;
  },
});

/** By hand: every day from `from` to yesterday that has no row yet, and the receipts of one counted before they were. */
export const backfill = internalMutation({
  args: { from: v.string() },
  returns: v.null(),
  handler: async (ctx, { from }) => {
    const now = Date.now();
    const last = dayNumber(easternDay(now)) - 1;
    const first = dayNumber(from);
    for (let n = first; n <= Math.min(last, first + BACKFILL_STEP - 1); n++) {
      const day = dayFromNumber(n);
      const row = await rowOf(ctx, day);
      if (!row) await store(ctx, day, now);
      else if (!row.receipts) await ctx.db.patch(row._id, { receipts: await countReceipts(ctx, day) });
    }
    if (first + BACKFILL_STEP <= last) await ctx.scheduler.runAfter(0, internal.growth.backfill, { from: dayFromNumber(first + BACKFILL_STEP) });
    return null;
  },
});

/** Each night just before midnight: who is still using the app, and who came back from each week's sign-ups. */
export const countPeople = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const profiles = (await ctx.db.query("userProfiles").order("desc").take(PEOPLE_READ)).filter((p) => !p.deletedAt);
    const seen = profiles.map((p) => ({
      userId: p.userId,
      joinedAt: p._creationTime,
      lastSeenAt: Math.max(p.lastActiveAt ?? 0, p.lastLoginAt ?? 0, p._creationTime),
      role: p.jobTitle,
    }));
    const recent = [];
    for (const p of seen.filter((s) => s.joinedAt >= now - WEEKS_DAYS * MS_PER_DAY)) {
      // The sample case is an account's first row at most, so two rows answer "has one of its own".
      const cases = await ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", p.userId)).take(2);
      recent.push({ ...p, hasCase: cases.some((c) => !c.isSample) });
    }
    const today = easternDay(now);
    const people = activeOf(seen, now);
    const row = await rowOf(ctx, today);
    if (row) await ctx.db.patch(row._id, { people });
    else await ctx.db.insert("growthDays", { day: today, ...(await countDay(ctx, today)), people, countedAt: now });

    const weeks = joinWeeks(recent, now);
    const held = await ctx.db.query("growthWeeks").take(200);
    for (const w of weeks) {
      const old = held.find((h) => h.week === w.week);
      if (old) await ctx.db.patch(old._id, w);
      else await ctx.db.insert("growthWeeks", w);
    }
    return null;
  },
});

/** The kinds the alert forms report (src/lib/alertSignupEvent.ts), by the kind their confirmed alert is counted under. */
const FORM_KIND: Readonly<Record<string, AlertKind>> = {
  case: "case",
  uscis: "receipt",
  block: "block",
  employer: "employer",
  bulletin: "bulletin",
  queue: "queue",
  month: "month",
  posted: "posted",
  policy: "policy",
  digest: "newsletter",
};
/** The event each step of a form sends. */
const FORM_STEP = { alert_form_viewed: "seen", alert_form_started: "started", alert_signup: "sent" } as const satisfies Record<string, keyof AlertFormSteps>;
const isFormStep = (event: string): event is keyof typeof FORM_STEP => event in FORM_STEP;
const FORM_EVENTS = Object.keys(FORM_STEP).map((event) => `'${event}'`).join(", ");

/** One row for each day, kind of count (a view, a lookup or a form's step) and what it's split by: the referring site, or the alert. */
const POSTHOG_QUERY = (from: string) => `
  SELECT toString(toDate(toTimeZone(timestamp, 'America/New_York'))) AS day,
    multiIf(event = '$pageview', 'view', event != 'case_lookup_submitted', event, properties.shape = 'receipt', 'receipt', 'case') AS kind,
    multiIf(event = '$pageview', ${VISIT_DOMAIN_SQL}, event != 'case_lookup_submitted', toString(properties.kind), '') AS split,
    sum(coalesce(toInt(properties.sampled_one_in), 1)) AS n
  FROM events
  WHERE event IN ('$pageview', 'case_lookup_submitted', ${FORM_EVENTS}) AND coalesce(properties.shape, '') != 'empty'
    AND NOT (event = '$pageview' AND ${scripted.sql})
    AND NOT (event = 'alert_signup' AND coalesce(properties.outcome, '') != 'accepted')
    AND toDate(toTimeZone(timestamp, 'America/New_York')) >= toDate('${from}')
  GROUP BY day, kind, split ORDER BY day, n DESC LIMIT 50000`;

/** The first day the lookup event was whole: before it, a day's lookups are unknown, never none. */
const LOOKUPS_FROM = "2026-10-07";

/** Page views, where they came from, the lookups and the alert forms' steps, read from PostHog for the days since `from` (yesterday, each hour). */
export const readVisits = internalAction({
  args: { from: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const key = process.env.POSTHOG_READ_KEY ?? process.env.POSTHOG_PERSON_DELETE_KEY;
    const project = process.env.POSTHOG_PROJECT_ID;
    if (!key || !project) return null;
    const from = args.from ?? dayFromNumber(dayNumber(easternDay()) - 1);
    // It goes into the query as text, so it's a day or it goes nowhere.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error("from must be a day, YYYY-MM-DD");
    try {
      const res = await fetch(`https://us.posthog.com/api/projects/${encodeURIComponent(project)}/query/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ query: { kind: "HogQLQuery", query: POSTHOG_QUERY(from) } }),
      });
      if (!res.ok) throw new Error(`PostHog answered ${res.status} to the day counts`);
      const { results } = (await res.json()) as { results: [string, string, string, number | string][] };
      const days = new Map<string, NonNullable<GrowthDay["visits"]>>();
      for (const [day, kind, split, n] of results) {
        const known = day >= LOOKUPS_FROM;
        const d = days.get(day) ?? { views: 0, lookups: known ? 0 : null, receiptLookups: known ? 0 : null, from: {}, forms: {} };
        days.set(day, d);
        const count = Number(n);
        if (kind === "view") {
          d.views += count;
          const source: VisitFrom | null = visitFrom(split);
          if (source) d.from[source] = (d.from[source] ?? 0) + count;
        } else if (isFormStep(kind)) {
          const alert = FORM_KIND[split];
          if (alert) (d.forms![alert] ??= { seen: 0, started: 0, sent: 0 })[FORM_STEP[kind]] += count;
        } else if (known) {
          if (kind === "receipt") d.receiptLookups! += count;
          else d.lookups! += count;
        }
      }
      const rows = [...days].map(([day, visits]) => ({ day, visits }));
      for (let i = 0; i < rows.length; i += 100) await ctx.runMutation(internal.growth.storeVisits, { rows: rows.slice(i, i + 100) });
    } catch (error) {
      await recordError(ctx, "cron", "growth.readVisits", error);
    }
    return null;
  },
});

export const storeVisits = internalMutation({
  args: { rows: v.array(v.object({ day: v.string(), visits: visitsValidator })) },
  returns: v.null(),
  handler: async (ctx, { rows }) => {
    for (const { day, visits } of rows) {
      const row = await rowOf(ctx, day);
      if (row) await ctx.db.patch(row._id, { visits });
      else await ctx.db.insert("growthDays", { day, ...(await countDay(ctx, day)), visits, countedAt: Date.now() });
    }
    return null;
  },
});

/** Everything the Analytics tab draws. The owner's account only. */
export const forAdmin = query({
  args: {},
  handler: async (ctx): Promise<Growth> => {
    await requireAdmin(ctx);
    const days = await ctx.db.query("growthDays").withIndex("by_day").order("desc").take(DAYS_SHOWN);
    const weeks = await ctx.db.query("growthWeeks").withIndex("by_week").order("desc").take(WEEKS_DAYS / 7);
    return {
      now: days[0]?.countedAt ?? 0,
      days: days.reverse().map((d) => ({
        day: d.day,
        accounts: d.accounts,
        cases: d.cases,
        alerts: d.alerts,
        receipts: d.receipts ?? null,
        visits: d.visits ?? null,
        people: d.people ?? null,
      })),
      weeks: weeks.map(({ week, joined, practice, back1, back7, back30, withCase }) => ({ week, joined, practice, back1, back7, back30, withCase })),
    };
  },
});
