/**
 * The daily operator report's shape and the few rules that turn sections into
 * a verdict. Pure, so the email, the admin page and the tests read one answer.
 *
 * `scripts/daily_monitor.py` builds the sections that live outside Convex
 * (ingest health, GitHub Actions, the site, the data, traffic, Sentry,
 * browser errors and the server); `convex/dailyReport.ts` adds the ones only
 * Convex can see. Both
 * speak this shape, and STATUS_RANK must match RANK in the Python script.
 *
 * One rule colours a part, here and in the script (`judged`): "fail" is something of ours broken now that hasn't
 * recovered by itself; "warn" is something of ours that needs work soon, and its line says what. Anything else worth
 * reading is a line under "ok": something that recovered, waits for the owner, or a limit that did its job.
 */

import { RECEIPTS_STALE_MINUTES } from "./receiptWatch";
import { latePasses, type PassRow } from "./newsPasses";
import { signupVerdict, type SignupMethods } from "./signupMethods";
import { channelOf } from "./alertRoutes";
import type { KeyCounts } from "./apiKeyStats";
import { audienceLine, type AudienceCounts } from "./audience";
import { formatInt } from "./format";
import { SITE_URL } from "./links";
import { WATCHED_RECEIPTS_CAP, WATCHED_RECEIPTS_LOOK } from "./uscisWatch";
import { emailDailyLimit } from "./emailAllowance";
import { MS_PER_DAY, MS_PER_MINUTE, checkedLabel } from "./time";
import { MONTH_ABBR } from "./months";
import { resetVerdict, type ResetCounts } from "./resetOutcomes";
import type { VisaPageNote } from "./visaLooks";

export type SectionStatus = "fail" | "warn" | "unknown" | "off" | "ok";

export interface ReportSection {
  key: string;
  title: string;
  status: SectionStatus;
  /** One line, shown beside the title. */
  summary: string;
  /** Detail, one fact per line. */
  lines: string[];
}

export interface DailyReport {
  /** YYYY-MM-DD, America/New_York: the morning the report describes. */
  day: string;
  generatedAt: number;
  sections: ReportSection[];
}

/** Worst first. "off" is a section with no credential yet; it never alarms. */
export const STATUS_RANK: Record<SectionStatus, number> = {
  fail: 4,
  warn: 3,
  unknown: 2,
  off: 1,
  ok: 0,
};

const STATUSES = Object.keys(STATUS_RANK) as SectionStatus[];

export function worstStatus(statuses: SectionStatus[]): SectionStatus {
  return statuses.reduce<SectionStatus>(
    (w, s) => (STATUS_RANK[s] > STATUS_RANK[w] ? s : w),
    "ok",
  );
}

/**
 * Read an untrusted report (it arrives as JSON from a workflow) into the
 * typed shape, dropping anything malformed rather than failing the email.
 */
export function readReport(raw: unknown): DailyReport | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) return null;
  const sections = Array.isArray(r.sections) ? r.sections : [];
  return {
    day: r.day,
    generatedAt: typeof r.generatedAt === "number" ? r.generatedAt : Date.now(),
    sections: sections.flatMap((s): ReportSection[] => {
      if (!s || typeof s !== "object") return [];
      const x = s as Record<string, unknown>;
      const status = STATUSES.includes(x.status as SectionStatus)
        ? (x.status as SectionStatus)
        : "unknown";
      return [
        {
          key: String(x.key ?? "?").slice(0, 40),
          title: String(x.title ?? x.key ?? "?").slice(0, 80),
          status,
          summary: String(x.summary ?? "").slice(0, 300),
          lines: (Array.isArray(x.lines) ? x.lines : [])
            .slice(0, 30)
            .map((l) => String(l).slice(0, 400)),
        },
      ];
    }),
  };
}

/** The sections needing a person: failures and warnings, worst first. */
export function attention(report: DailyReport): ReportSection[] {
  return report.sections
    .filter((s) => s.status === "fail" || s.status === "warn")
    .sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status]);
}

/** "Sun Sep 28" for 2026-09-28, read as a calendar date (no clock involved). */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()];
  const mo = MONTH_ABBR[m - 1];
  return `${wd} ${mo} ${d}`;
}

/** The subject line: the verdict when something needs a look, so the inbox preview is the answer; else the day alone. */
export function reportSubject(report: DailyReport): string {
  const need = attention(report);
  const failing = need.filter((s) => s.status === "fail").length;
  const verdict =
    need.length === 0
      ? ""
      : failing > 0
        ? `${failing} failing${need.length > failing ? `, ${need.length - failing} to watch` : ""}`
        : `${need.length} to watch`;
  return `PERM Tracker daily, ${dayLabel(report.day)}${verdict ? `: ${verdict}` : ""}`;
}

/** The same report as plain text, for the email's text part and the routine. */
export function reportText(report: DailyReport): string {
  const out: string[] = [reportSubject(report), ""];
  const order = [...report.sections].sort(
    (a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status],
  );
  for (const s of order) {
    out.push(`[${s.status.toUpperCase()}] ${s.title}: ${s.summary}`);
    for (const l of s.lines) out.push(`    ${l}`);
  }
  return out.join("\n");
}

/** Resend's account cap, shared with every other sending path. */
export const RESEND_DAILY_CAP = 100;
/** Resend answers 401 or 403 to a send-only key asking for its log. */
export const RESEND_SEND_ONLY = "the Resend key can only send, so it cannot read the send log";

/** What `dailyReport.facts` returns: counts only, never an address. */
/** Counts for the growth block: signed-in people active lately, and this week's new accounts and alerts. */
export interface Growth {
  active: { day: number; week: number; month: number };
  accounts: { week: number; before: number };
  /** Null when a subscriber table is past what the report reads, so a count would miss its newest rows. */
  alerts: { week: number; before: number } | null;
}

export interface Facts {
  growth?: Growth;
  /** The growth counts the report stored seven days ago, when it did. */
  growthBefore?: Growth | null;
  users: number;
  signups24h: number;
  /** Accounts and the day's sign-ups by who they're for (absent in older reports). */
  audiences?: AudienceCounts;
  signupsByAudience?: AudienceCounts;
  logins24h: number;
  subs: Array<{ kind: string; live: number; confirmed24h: number; left24h: number }>;
  /** `quiet`: errors the routing list leaves to the admin page (a database timeout alone); absent in older reports. */
  errors: { count: number; top: [string, number][]; quiet?: number };
  outbox: { sent24h: number; failed24h: number; queued: number; oldestQueuedAt: number | null };
  /** `count`: got no email at all. `queued`: a full pool held them for the queue. */
  refusals: Array<{ day: string; pool: string; count: number; queued?: number }>;
  /**
   * When the server last posted what block and receipt alerts read: the newest day of block moves stored (a new day
   * comes with each day's first sample load), and the USCIS receipt checker's last results. Absent in older reports.
   */
  feeds?: { blockDayAt: number | null; receiptResultsAt: number | null; receiptsWatched: number; receiptLag?: ReceiptLag | null; receiptGap?: ReceiptGap | null; passes?: PassRow[] };
  /** Browser notifications and Telegram messages since yesterday (convex/channelSends.ts); absent in older reports. */
  channels?: Array<{ day: string; channel: "push" | "telegram"; sent: number; failed: number; closed: number; held: number }>;
  /** Confirmations waiting in convex/confirmationQueue.ts (absent in older callers). */
  confirmationQueue?: { waiting: number; oldestQueuedAt: number | null };
  /** Failed sends waiting to retry (convex/emailLedger.ts), and yesterday's UTC-day counts. */
  retries?: { waiting: number; oldestQueuedAt: number | null; retriedYesterday: number; lostYesterday: number };
  /** Law-firm claims and profile changes waiting for the admin (convex/firmClaims.ts), oldest first. */
  firmReview?: { waiting: Array<{ firmName: string; kind: "claim" | "edit"; since: number }> };
  /** Reviews and alert-email ratings waiting for the owner (convex/siteReviews.ts), oldest first; absent in older reports. */
  reviewQueue?: { waiting: Array<{ source: "site" | "senja" | "alert"; rating: number; since: number }> };
  /** Timelines waiting for the owner, and approved ones changed since (convex/communityTimelines.ts); absent in older reports. */
  timelineQueue?: { waiting: Array<{ edited: boolean; since: number }> };
  /** Mail the spam filter held (convex/inboundFilter.ts): subjects and sender domains only; absent in older reports. */
  spamFilter?: {
    heldSince: number;
    waiting: number;
    newest: Array<{ subject: string; domain: string }>;
    /** Absent in reports before Nov 9 2026. */
    forwardFailedSince?: number;
    aiFailedSince?: number;
  };
  /** Alert ratings given in the last 7 days (convex/alertRatings.ts); absent in older reports. */
  ratings?: {
    count: number;
    average: number | null;
    byScore: number[];
    notes: Array<{ score: number; note: string; updatedAt: number }>;
  };
  /** How password resets ended over the last week (convex/lib/authOutcomes.ts); absent in older reports. */
  resets?: ResetCounts;
  /** Times the extension couldn't read State's visa status page since yesterday (convex/lib/visaLooks.ts); absent in older reports. */
  visaPage?: Array<{ day: string; what: VisaPageNote; count: number }>;
  /** The week's sign-ups by method (convex/lib/signupMethods.ts); absent in older reports. */
  signupMethods?: SignupMethods;
  /** The green card quiz's finished runs per Eastern day for the last week, and how many fit a category
   *  (convex/quizResults.ts quizDays); absent in reports before Dec 21 2026. */
  quiz?: { days: Array<{ day: string; finished: number; qualified: number; left?: number; leftAt?: Record<string, number> }>; yesterday: string };
  /** Single database misses the outside watch saw in the last day, each followed by an answer (convex/lib/serverWatch.ts). */
  serverBlips?: number[];
  /** Working API keys by scope (convex/lib/apiKeyStats.ts) and webhook health; absent in older reports. */
  developers?: {
    keys: KeyCounts;
    webhooks: {
      endpoints: number;
      paused: number;
      pending: number;
      held: number;
      deliveredSince: number;
      failedSince: number;
      watches: number;
    };
  };
}

/**
 * The alert pools whose refusals are owed, not lost: the case, employer and block alerts (caseAlert), bulletin alerts,
 * USCIS receipt alerts and possible PERM matches each stay due and go on a later run when the pool has room.
 */
const ALERT_POOLS_HELD: ReadonlySet<string> = new Set(["caseAlert", "bulletinAlert", "uscisAlert", "pipelineMatch"]);

/** Browser notifications and Telegram since yesterday: one line each, a look asked for at a failure or an early stop. */
export function channelSection(f: Facts): ReportSection | null {
  const rows = f.channels ?? [];
  if (rows.length === 0) return null;
  const sum = (channel: "push" | "telegram") =>
    rows
      .filter((r) => r.channel === channel)
      .reduce((a, r) => ({ sent: a.sent + r.sent, failed: a.failed + r.failed, closed: a.closed + r.closed, held: a.held + r.held }), {
        sent: 0,
        failed: 0,
        closed: 0,
        held: 0,
      });
  const lines: string[] = [];
  let total = 0;
  let warn = false;
  for (const [channel, name, gone] of [
    ["push", "Browser notifications", (n: number) => `${n} closed by the browser`],
    ["telegram", "Telegram", (n: number) => `${n} chat${n === 1 ? "" : "s"} that blocked the bot or ${n === 1 ? "was" : "were"} gone`],
  ] as const) {
    if (!rows.some((r) => r.channel === channel)) continue;
    const c = sum(channel);
    total += c.sent;
    if (c.sent + c.failed + c.closed > 0) lines.push(`${name}: ${c.sent} sent, ${c.failed} failed, ${gone(c.closed)}`);
    if (c.held > 0) {
      lines.push(
        `${name}: ${c.held} run${c.held === 1 ? "" : "s"} stopped with messages still owed (${channel === "telegram" ? "the day's messages spent, Telegram's flood limit or a run's cap" : "a run's cap"}); they go at the next check`,
      );
    }
    // A run that stopped with messages still owed sends them at the next check.
    if (c.failed > 0) warn = true;
  }
  return {
    key: "channels",
    title: "Browser notifications and Telegram",
    status: warn ? "warn" : "ok",
    summary: `${total} sent since yesterday`,
    lines,
  };
}

/** Block counts older than this mean the server's block update has stopped: a new day comes with every day's load. */
const BLOCK_FEED_STALE_MS = 36 * 3_600_000;
/** The receipt checker asks USCIS every hour: six missed rounds, with receipts watched, is a checker that stopped. */
const RECEIPT_FEED_STALE_MS = 6 * 3_600_000;

/**
 * When the server last posted the figures block alerts and receipt alerts read. Every channel's block news and every
 * receipt alert waits on these posts, so one that stops is every such alert stopping with nothing else saying so.
 */
export function feedSection(f: Facts, now: number): ReportSection | null {
  const feeds = f.feeds;
  if (!feeds || (feeds.blockDayAt === null && feeds.receiptResultsAt === null)) return null;
  const lines: string[] = [];
  const stale: string[] = [];
  const hours = (ms: number) => `${Math.floor(ms / 3_600_000)} h`;
  if (feeds.blockDayAt !== null) {
    lines.push(`Receipt block counts last posted ${checkedLabel(feeds.blockDayAt)}`);
    if (now - feeds.blockDayAt > BLOCK_FEED_STALE_MS) stale.push(`block counts ${hours(now - feeds.blockDayAt)} old`);
  }
  // Said whether or not the checker has posted: the cap refuses new follows either way.
  if (feeds.receiptsWatched > WATCHED_RECEIPTS_LOOK) {
    stale.push(`${formatInt(feeds.receiptsWatched)} receipts watched, of the ${formatInt(WATCHED_RECEIPTS_CAP)} the site can hold: raise the cap before it fills`);
  }
  if (feeds.receiptResultsAt !== null) {
    lines.push(
      `The USCIS receipt checker last posted ${checkedLabel(feeds.receiptResultsAt)}, for ${feeds.receiptsWatched} watched receipt${feeds.receiptsWatched === 1 ? "" : "s"}`,
    );
    if (feeds.receiptsWatched > 0 && now - feeds.receiptResultsAt > RECEIPT_FEED_STALE_MS) {
      stale.push(`the receipt checker quiet ${hours(now - feeds.receiptResultsAt)}`);
    }
  }
  const minutesOf = (n: number) => `${formatInt(n)} minute${n === 1 ? "" : "s"}`;
  if (feeds.receiptGap) {
    const { changes, medianMinutes, longestMinutes } = feeds.receiptGap;
    lines.push(
      `Receipt changes this week were seen a median of ${minutesOf(medianMinutes)} after the check before, ${minutesOf(longestMinutes)} at the longest: the most each could have waited for us (${formatInt(changes)} change${changes === 1 ? "" : "s"})`,
    );
    // The pages and the Privacy Policy say every hour.
    if (medianMinutes > RECEIPTS_STALE_MINUTES) stale.push(`receipts checked ${minutesOf(medianMinutes)} apart, where the site says every hour`);
  }
  if (feeds.receiptLag) {
    const { alerts, medianMs, longestMs } = feeds.receiptLag;
    const minutes = (ms: number) => minutesOf(Math.round(ms / MS_PER_MINUTE));
    lines.push(
      `Receipt alerts this week went out a median of ${minutes(medianMs)} after we read the change, ${minutes(longestMs)} at the longest (${alerts} alert${alerts === 1 ? "" : "s"})`,
    );
  }
  const late = latePasses(feeds.passes ?? [], now);
  return {
    key: "feeds",
    title: "What block and receipt alerts read",
    status: late.length > 0 ? "fail" : stale.length > 0 ? "warn" : "ok",
    summary: late.length + stale.length > 0 ? [...late, ...stale].join("; ") : "both posted on time",
    lines,
  };
}

/** The week's receipt moves: minutes between the check that saw each and the one before it. */
export interface ReceiptGap {
  changes: number;
  medianMinutes: number;
  longestMinutes: number;
}

/** The week's receipt alerts: how long after the checker read each change its email went. */
export interface ReceiptLag {
  alerts: number;
  medianMs: number;
  longestMs: number;
}

export interface ResendDay {
  sent: number;
  bounced: number;
  complained: number;
}

/** The sections only Convex can see. Pure given its inputs, for the test. */
/**
 * `resend` is Resend's 24-hour count, or why it could not be read. A
 * send-only key is a setting, not a fault: the section stays OK (its outbox
 * lines still show) and the line says why Resend's own count is missing.
 */
export function growthSection(f: Facts): ReportSection | null {
  const g = f.growth;
  if (!g) return null;
  const was = f.growthBefore?.active;
  const active = (label: string, n: number, before: number | undefined) =>
    `Signed-in people active in the last ${label}: ${n}${before === undefined ? "" : ` (${before} a week earlier)`}`;
  return {
    key: "growth",
    title: "Growth",
    status: "ok",
    summary: `${g.active.week} signed-in people in 7 days, ${g.accounts.week} new account${g.accounts.week === 1 ? "" : "s"}`,
    lines: [
      active("day", g.active.day, was?.day),
      active("7 days", g.active.week, was?.week),
      active("30 days", g.active.month, was?.month),
      `New accounts in 7 days: ${g.accounts.week} (${g.accounts.before} the 7 days before)`,
      ...(g.alerts ? [`New confirmed alert sign-ups in 7 days: ${g.alerts.week} (${g.alerts.before} the 7 days before)`] : []),
      "Saved cases, week by week, are in Traffic's funnel line",
    ],
  };
}

export function convexSections(f: Facts, resend: ResendDay | string, now: number): ReportSection[] {
  const subsLine = f.subs
    .map((s) => `${s.kind} ${s.live}${s.confirmed24h ? ` (+${s.confirmed24h})` : ""}${s.left24h ? ` (-${s.left24h})` : ""}`)
    .join(", ");
  const app: ReportSection = {
    key: "app",
    title: "Accounts and subscribers",
    status: "ok",
    summary:
      `${f.signups24h} sign-up${f.signups24h === 1 ? "" : "s"}` +
      (f.signups24h > 0 && f.signupsByAudience ? ` (${audienceLine(f.signupsByAudience)})` : "") +
      `, ${f.logins24h} signed in (24 h)`,
    lines: [
      `${f.users} accounts in all${f.audiences ? `: ${audienceLine(f.audiences)}` : ""}`,
      `Confirmed subscriptions: ${subsLine}`,
    ],
  };
  // One way of signing up with none while the other goes on is that way broken (Nov 8 to 30 2026, password sign-up).
  if (f.signupMethods) {
    const signups = signupVerdict(f.signupMethods);
    app.lines.push(signups.line);
    if (signups.warn) {
      app.status = "warn";
      app.summary = `${signups.line.split(". ")[0]}; ${app.summary}`;
    }
  }
  // Codes that go out while no reset completes, or a reset our own error stopped, is a reset that doesn't work: nothing
  // else in the report would show it.
  if (f.resets) {
    const resets = resetVerdict(f.resets);
    app.lines.push(resets.line);
    if (resets.warn) {
      app.status = "warn";
      app.summary = `${resets.summary}; ${app.summary}`;
    }
  }

  const emailLines: string[] = [];
  const emailStatus: ReportSection["status"][] = [];
  if (typeof resend !== "string") {
    const allowed = emailDailyLimit();
    emailLines.push(`Resend sent ${resend.sent} of the ${allowed} a day the account allows`);
    if (resend.sent >= allowed * 0.8) emailStatus.push("warn");
    if (resend.bounced || resend.complained) {
      emailLines.push(`${resend.bounced} bounced, ${resend.complained} marked as spam`);
      if (resend.complained) emailStatus.push("warn");
    }
  } else {
    emailLines.push(`Resend's log could not be read: ${resend}`);
    if (resend !== RESEND_SEND_ONLY) emailStatus.push("unknown");
  }
  emailLines.push(`Alert outbox: ${f.outbox.sent24h} sent, ${f.outbox.failed24h} failed, ${f.outbox.queued} waiting`);
  if (f.outbox.failed24h) emailStatus.push("warn");
  if (f.outbox.oldestQueuedAt && now - f.outbox.oldestQueuedAt > MS_PER_DAY) {
    emailLines.push("Something has waited in the outbox for over a day");
    emailStatus.push("warn");
  }
  for (const r of f.refusals) {
    if (r.count > 0) {
      // An alert a spent pool held back is still owed, and its next run sends it; anything else held back never goes.
      emailLines.push(
        ALERT_POOLS_HELD.has(r.pool)
          ? `Budget ${r.pool} was spent on ${r.day}; ${r.count} alert${r.count === 1 ? "" : "s"} waited for a later run`
          : `Budget ${r.pool} turned away ${r.count} on ${r.day} (they got no email)`,
      );
    }
    if (r.queued) {
      emailLines.push(`Budget ${r.pool} was full on ${r.day}; ${r.queued} waited in the queue and went out as room freed`);
    }
  }
  const rq = f.retries;
  if (rq) {
    if (rq.retriedYesterday > 0) {
      emailLines.push(`${rq.retriedYesterday} email${rq.retriedYesterday === 1 ? "" : "s"} failed to send yesterday and went to the retry queue`);
    }
    if (rq.lostYesterday > 0) {
      emailLines.push(`${rq.lostYesterday} email${rq.lostYesterday === 1 ? " was" : "s were"} given up on yesterday`);
      emailStatus.push("warn");
    }
    if (rq.waiting > 0) {
      const stale = rq.oldestQueuedAt !== null && now - rq.oldestQueuedAt > MS_PER_DAY;
      emailLines.push(`${rq.waiting} failed email${rq.waiting === 1 ? "" : "s"} waiting to retry${stale ? ", the oldest for over a day" : ""}`);
      if (stale) emailStatus.push("warn");
    }
  }
  const cq = f.confirmationQueue;
  if (cq && cq.waiting > 0) {
    const stale = cq.oldestQueuedAt !== null && now - cq.oldestQueuedAt > MS_PER_DAY / 2;
    emailLines.push(`${cq.waiting} confirmation${cq.waiting === 1 ? "" : "s"} waiting in the queue${stale ? ", the oldest for over 12 hours" : ""}`);
    if (stale) emailStatus.push("warn");
  }
  const email: ReportSection = {
    key: "email",
    title: "Email",
    status: worstStatus(emailStatus),
    summary: typeof resend !== "string" ? `${resend.sent} sent in 24 h` : `${f.outbox.sent24h} alert emails sent in 24 h (Resend's own count unread)`,
    lines: emailLines,
  };

  const sections: ReportSection[] = [app, email];
  const channels = channelSection(f);
  if (channels) sections.push(channels);
  const feeds = feedSection(f, now);
  if (feeds) sections.push(feeds);
  const firms = firmSection(f, now);
  if (firms) sections.push(firms);
  const reviews = reviewSection(f, now);
  if (reviews) sections.push(reviews);
  const timelines = timelineSection(f, now);
  if (timelines) sections.push(timelines);
  const spam = spamSection(f);
  if (spam) sections.push(spam);
  const ratings = ratingSection(f);
  if (ratings) sections.push(ratings);
  const quiz = quizSection(f);
  if (quiz) sections.push(quiz);
  const visaPage = visaPageSection(f);
  if (visaPage) sections.push(visaPage);
  const developers = developerSection(f);
  if (developers) sections.push(developers);

  const errors: ReportSection = {
    key: "errors",
    title: "Recorded server errors",
    status: f.errors.count === 0 ? "ok" : f.errors.count > 20 ? "fail" : "warn",
    summary: f.errors.count === 0 ? "none in 24 h" : `${f.errors.count} in 24 h`,
    lines: f.errors.top.map(([op, n]) => `${op}: ${n}`),
  };
  // What the routing list leaves to the admin page is a line here, never a warning: a database timeout alone
  // (errors.blip), and a database blip the outside watch held back from email (watch.blip: one check, then an answer).
  if (f.errors.quiet) {
    errors.lines.push(
      `${f.errors.quiet} database timeout${f.errors.quiet === 1 ? "" : "s"} or busy answer${f.errors.quiet === 1 ? "" : "s"} ` +
        "that didn't come again within the hour, so nothing was emailed.",
    );
  }
  const blips = f.serverBlips ?? [];
  if (blips.length) {
    errors.lines.push(
      `The server's database didn't answer the outside watch's check ${blips.length === 1 ? "once" : `${blips.length} times`} ` +
        `(${blips.map(checkedLabel).join("; ")}); the next check answered, so nothing was emailed.`,
    );
    if (channelOf("watch.blip") !== "admin" && errors.status === "ok") errors.status = "warn";
  }
  // Errors stays third: callers read [app, email, errors] by position.
  sections.splice(2, 0, errors);
  const growth = growthSection(f);
  if (growth) sections.push(growth);
  return sections;
}

function waited(ms: number): string {
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  if (hours < 36) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

/**
 * What people said about their alerts in the last week, from the 1-to-5 row in
 * a case's last alert. Information, never an alarm; absent until someone rates.
 */
function ratingSection(f: Facts): ReportSection | null {
  const r = f.ratings;
  if (!r || r.count === 0) return null;
  const avg = r.average === null ? "" : `, average ${r.average.toFixed(1)} of 5`;
  return {
    key: "ratings",
    title: "Alert ratings (7 days)",
    status: "ok",
    summary: `${r.count} rating${r.count === 1 ? "" : "s"}${avg}`,
    lines: [
      `Scores 1 to 5: ${r.byScore.join(", ")}`,
      ...r.notes.map((n) => `${n.score} of 5: ${n.note.length > 160 ? `${n.note.slice(0, 157)}...` : n.note}`),
    ],
  };
}

/** Looks at State's visa status page the extension couldn't read, since yesterday; absent on a day without one. */
export function visaPageSection(f: Facts): ReportSection | null {
  const rows = f.visaPage ?? [];
  if (rows.length === 0) return null;
  const total = rows.reduce((n, r) => n + r.count, 0);
  const times = (n: number) => (n === 1 ? "once" : `${n} times`);
  return {
    key: "visaPage",
    title: "State's visa status page",
    status: "warn",
    summary: `the extension couldn't read it ${times(total)} since yesterday`,
    lines: rows.map((r) =>
      r.what === "unknown-status"
        ? `${r.day}: a status we have no name for, ${times(r.count)}. Find State's new wording and add it to convex/lib/visaStatus.ts.`
        : `${r.day}: a result with no status where the extension looks, ${times(r.count)}. State changed the page: put extension/src/visa/page.ts right.`,
    ),
  };
}

/**
 * The green card quiz: yesterday's finished runs and the share that fit at least one category, beside the week's.
 * Information, never an alarm; absent when nobody finished one all week.
 */
export function quizSection(f: Facts): ReportSection | null {
  const q = f.quiz;
  if (!q) return null;
  const week = q.days.reduce((a, d) => ({ finished: a.finished + d.finished, qualified: a.qualified + d.qualified }), { finished: 0, qualified: 0 });
  if (week.finished === 0) return null;
  const y = q.days.find((d) => d.day === q.yesterday) ?? { finished: 0, qualified: 0 };
  const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "none");
  return {
    key: "quiz",
    title: "Green card quiz",
    status: "ok",
    summary: `Yesterday ${y.finished} finished, ${y.qualified} fit a category (${share(y.qualified, y.finished)})`,
    lines: [
      `Last 7 days: ${week.finished} finished, ${week.qualified} fit a category (${share(week.qualified, week.finished)}). Each answer's count is on the admin page.`,
      ...leftLine(q.days),
    ],
  };
}

/** The quiz's screens in order, as the report names them (convex/lib/quizResults.ts QUIZ_LEFT_SCREENS). */
const QUIZ_SCREEN_WORDS: Record<string, string> = {
  sponsor: "who would sponsor them",
  job: "what the job requires",
  qualification: "what they hold",
  statements: "the statements",
};

/** The week's quizzes left before the result, by the question left on, the most first; none when none were. */
function leftLine(days: Array<{ left?: number; leftAt?: Record<string, number> }>): string[] {
  const at: Record<string, number> = {};
  let left = 0;
  for (const d of days) {
    left += d.left ?? 0;
    for (const [k, n] of Object.entries(d.leftAt ?? {})) at[k] = (at[k] ?? 0) + n;
  }
  if (left === 0) return [];
  const parts = Object.entries(at)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${n} at ${QUIZ_SCREEN_WORDS[k] ?? k}`);
  return [`Left before the result after answering: ${left} (${parts.join(", ")}).`];
}

/**
 * Who holds API keys, with which scopes, and whether webhooks are getting
 * through. Absent until anyone has a key or an endpoint. One endpoint that
 * fails or is paused is its owner's server; deliveries failing with none
 * arriving is ours to look at.
 */
function developerSection(f: Facts): ReportSection | null {
  const d = f.developers;
  if (!d || (d.keys.live + d.keys.sandbox === 0 && d.webhooks.endpoints === 0)) return null;
  const w = d.webhooks;
  const scopes = Object.entries(d.keys.byScope)
    .filter(([, n]) => n > 0)
    .map(([scope, n]) => `${scope} ${n}`)
    .join(", ");
  const lines = [
    `Keys by scope: ${scopes || "none"}${d.keys.sandbox ? ` (${d.keys.sandbox} sandbox key${d.keys.sandbox === 1 ? "" : "s"} besides)` : ""}`,
    `Webhooks: ${w.watches} watch${w.watches === 1 ? "" : "es"}, ${w.failedSince} failed in 24 h, ${w.pending} waiting`,
  ];
  if (w.paused > 0) {
    lines.push(`${w.paused} endpoint${w.paused === 1 ? "" : "s"} paused after a day of failures, holding ${w.held} deliver${w.held === 1 ? "y" : "ies"}`);
  } else if (w.held > 0) {
    lines.push(`${w.held} deliver${w.held === 1 ? "y" : "ies"} held back`);
  }
  return {
    key: "developers",
    title: "API keys and webhooks",
    status: w.failedSince > 0 && w.deliveredSince === 0 ? "warn" : "ok",
    summary:
      `${d.keys.live} live key${d.keys.live === 1 ? "" : "s"}, ` +
      `${w.endpoints} webhook endpoint${w.endpoints === 1 ? "" : "s"}, ` +
      `${w.deliveredSince} deliver${w.deliveredSince === 1 ? "y" : "ies"} in 24 h`,
    lines,
  };
}

/**
 * Mail the spam filter held. Information, not an alarm: spam arrives every day,
 * and the list is there to catch a real message held by mistake. Absent when
 * nothing is held.
 */
export function spamSection(f: Facts): ReportSection | null {
  const s = f.spamFilter;
  if (!s) return null;
  const lost = s.forwardFailedSince ?? 0;
  const aiDown = s.aiFailedSince ?? 0;
  if (s.waiting === 0 && lost === 0 && aiDown === 0) return null;
  const parts = [`${s.heldSince} held in 24 h, ${s.waiting} on the held list`];
  if (lost > 0) parts.push(`${lost} ${lost === 1 ? "message" : "messages"} never reached your inbox`);
  if (aiDown > 0) parts.push(`the AI check failed on ${aiDown}`);
  return {
    key: "spam",
    title: "Spam filter",
    status: lost > 0 || aiDown > 0 ? "warn" : "ok",
    summary: parts.join("; "),
    lines: [
      ...s.newest.map((m) => `${m.subject}${m.domain ? ` (from ${m.domain})` : ""}`),
      ...(lost > 0
        ? [`The mail Worker couldn't forward ${lost === 1 ? "one message" : `${lost} messages`} to your inbox, even on a second try. They're stored: read them at ${SITE_URL}/admin#alerts`]
        : []),
      ...(aiDown > 0
        ? ["The spam check's AI model didn't answer, so the check ran on its rules alone. Its model may be retired or the free daily allowance spent: see workers/mail/README.md"]
        : []),
      `Held mail is deleted 30 days after it was held. Check the list at ${SITE_URL}/admin#alerts`,
    ],
  };
}

const REVIEW_SOURCE: Record<"site" | "senja" | "alert", string> = {
  site: "A written review",
  senja: "A review copied from Senja",
  alert: "A rating tapped in an alert email (stars only)",
};

/**
 * Reviews waiting for the owner, alert-email ratings among them (Oct 31 2026: one had sat unseen at the bottom of
 * the admin page). Nothing shows on the site until the owner approves; a queue for the owner is a note, not a fault.
 */
function reviewSection(f: Facts, now: number): ReportSection | null {
  const waiting = f.reviewQueue?.waiting ?? [];
  if (waiting.length === 0) return null;
  const oldest = Math.min(...waiting.map((w) => w.since));
  return {
    key: "reviews",
    title: "Reviews waiting for you",
    status: "ok",
    summary: `${waiting.length} waiting, the oldest for ${waited(now - oldest)}`,
    lines: [
      ...[...waiting].sort((a, b) => a.since - b.since).slice(0, 10).map((w) => `${REVIEW_SOURCE[w.source]}, ${w.rating} of 5, waiting ${waited(now - w.since)}`),
      ...(waiting.length > 10 ? [`and ${waiting.length - 10} more`] : []),
      `Approve or decline them at ${SITE_URL}/admin#reviews`,
    ],
  };
}

/**
 * Timelines people shared, waiting for the owner. A new one shows nowhere until it's approved; an approved one
 * its author changed still shows, and is listed so the change gets a look.
 */
function timelineSection(f: Facts, now: number): ReportSection | null {
  const waiting = f.timelineQueue?.waiting ?? [];
  if (waiting.length === 0) return null;
  const fresh = waiting.filter((w) => !w.edited).length;
  const edited = waiting.length - fresh;
  const parts = [
    fresh ? `${fresh} new` : "",
    edited ? `${edited} changed after you approved ${edited === 1 ? "it" : "them"}` : "",
  ].filter(Boolean);
  const oldest = Math.min(...waiting.map((w) => w.since));
  return {
    key: "timelines",
    title: "Timelines waiting for you",
    status: "ok",
    summary: `${parts.join(" and ")}, the oldest for ${waited(now - oldest)}`,
    lines: [`Approve or decline them at ${SITE_URL}/admin#timelines`],
  };
}

/**
 * Law firms waiting for the admin: nothing shows on their pages until the
 * admin acts. The section is absent when nothing waits.
 */
function firmSection(f: Facts, now: number): ReportSection | null {
  const waiting = f.firmReview?.waiting ?? [];
  if (waiting.length === 0) return null;
  const claims = waiting.filter((w) => w.kind === "claim").length;
  const edits = waiting.length - claims;
  const parts = [
    claims ? `${claims} claim${claims === 1 ? "" : "s"}` : "",
    edits ? `${edits} profile change${edits === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  const oldest = Math.min(...waiting.map((w) => w.since));
  return {
    key: "firms",
    title: "Law firms waiting for review",
    status: "ok",
    summary: `${parts.join(" and ")} waiting, the oldest for ${waited(now - oldest)}`,
    lines: [
      ...waiting.map((w) => `${w.firmName}: ${w.kind === "claim" ? "a claim to check by hand" : "profile changes"}, waiting ${waited(now - w.since)}`),
      `Review them at ${SITE_URL}/admin#firm-claims`,
    ],
  };
}
