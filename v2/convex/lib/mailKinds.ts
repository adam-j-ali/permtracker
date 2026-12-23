import { monthLabel } from "./newsletterCompose";
import { followKind } from "./followKinds";
import { checkedLabel } from "./time";
import { DAILY_MOVES } from "./blockUpdate";
import { formMonthWords } from "./monthAlerts";
import { FILING_CHART, type AlertChart } from "./bulletinChartWords";
import { LINE_COUNTRY_SHORT, lineName } from "./bulletinLineNames";
import type { CountryKey } from "./perm/calculators/priorityDate";

/**
 * Every kind of email PERM Tracker sends to someone who asked for it.
 *
 * Three surfaces describe this mail: the public page at /email-preferences,
 * the page an emailed preferences link opens (served by convex/http.ts) and
 * Settings > Notifications. They read their names and one-line descriptions
 * from here, so a kind can't be called one thing on one page and something
 * else on another. The two weekly emails are the reason this exists: they
 * were both called a "weekly digest" for a while, one about the reader's own
 * caseload and one about the federal record.
 *
 * Transactional mail (sign-in codes, confirmations, password resets, account
 * deletion) isn't listed. It's sent because the person just asked for it, and
 * there's nothing to turn off.
 *
 * The ids of the subscriber kinds are also the `kind` values in emailed links
 * (`/prefs/unsubscribe?kind=...`), so they can never be renamed: those links
 * are already in people's inboxes.
 */

/** Kinds anyone can subscribe to, no account needed. Ids are in emailed links. */
export const SUBSCRIBER_KINDS = ["case", "uscis", "block", "month", "posted", "policy", "queue", "bulletin", "employer", "newsletter", "news"] as const;

/** Kinds that come with a PERM Tracker account, controlled in Settings. */
export const ACCOUNT_KINDS = ["reminders", "updates", "digest"] as const;

/** What a preferences link can turn off: every subscriber kind plus the weekly case summary. */
export const PREFS_KINDS = [...SUBSCRIBER_KINDS, "digest"] as const;

export type SubscriberKind = (typeof SUBSCRIBER_KINDS)[number];
export type PrefsKind = (typeof PREFS_KINDS)[number];
export type AccountKind = (typeof ACCOUNT_KINDS)[number];
export type MailKindId = SubscriberKind | AccountKind;

export interface MailKind {
  /** The kind's name, as a heading. */
  name: string;
  /** One of it, as a row label ("Case status alert"). */
  one: string;
  /** What arrives, in one line. */
  what: string;
  /** How often, in a few words. */
  when: string;
  /** Where it's turned on. Every account kind is turned on in Settings. */
  start: { label: string; href: string };
}

/** Where the account kinds are switched on and off. */
export const NOTIFICATION_SETTINGS_PATH = "/settings?tab=notifications";

/** Where the subscriber kinds are listed and the preferences link is requested. */
export const EMAIL_PREFERENCES_PATH = "/email-preferences";

const SETTINGS = { label: "Notification settings", href: NOTIFICATION_SETTINGS_PATH } as const;

/** Alert forms carry the two opt-in boxes for the weekly digest and product news. */
const ANY_ALERT_FORM = { label: "A box on any alert form", href: "/perm-case-status" } as const;

export const MAIL_KINDS: Record<MailKindId, MailKind> = {
  case: {
    name: "Case status alerts",
    one: "Case status alert",
    what: "When DOL changes the status of a case you watch, and for a year after it's decided, in case of an appeal or a reversal.",
    when: "When it changes",
    start: { label: "Check a case", href: "/perm-case-status" },
  },
  uscis: {
    name: "USCIS receipt alerts",
    one: "USCIS receipt alert",
    what: "When USCIS changes the status of a receipt you watch. We check every hour and after USCIS's overnight updates.",
    when: "When it changes",
    start: { label: "Check a receipt", href: "/uscis-case-status" },
  },
  block: {
    name: "Receipt block alerts",
    one: "Receipt block you follow",
    what: "When every number in a USCIS receipt block you follow is checked, when its share approved passes a quarter, a half and three quarters, and a summary each Monday.",
    when: "When it moves, and Mondays",
    start: { label: "Any receipt block's page", href: "/uscis-receipt-blocks" },
  },
  month: {
    name: "Filing month alerts",
    one: "Filing month you follow",
    what: "One email when the month you follow is reached. For a form, that's when our sample shows at least half that month's online cases decided.",
    when: "Once",
    start: { label: "Which receipt month USCIS has reached", href: "/uscis-receipt-blocks#reached-title" },
  },
  posted: {
    name: "Posted time alerts",
    one: "Posted time you follow",
    what: "When USCIS posts a processing time for a form, or for a field office's I-485s, that differs from the one it posted before.",
    when: "When it changes",
    start: { label: "Any form's processing times", href: "/uscis-processing-times" },
  },
  policy: {
    name: "Policy alerts",
    one: "Policy changes you follow",
    what: "When a policy change of a kind you picked is recorded: a rule or presidential order, an agency announcement, a bill or a court decision.",
    when: "Once a day at most",
    start: { label: "Policy changes, on the record", href: "/policy-changes" },
  },
  queue: {
    name: "Queue alerts",
    one: "Queue alert",
    what: "One email the day DOL's queue reaches your filing month.",
    when: "Once",
    start: { label: "Processing times", href: "/perm-queue#wait" },
  },
  bulletin: {
    name: "Visa bulletin alerts",
    one: "Visa bulletin alert",
    what: "When the cutoff date you watch moves in a new bulletin.",
    when: "When it moves",
    start: { label: "Your place in the green card line", href: "/tools/i485-queue-position" },
  },
  employer: {
    name: "Employer alerts",
    one: "Employer you follow",
    what: "When an employer's PERM cases change status: every case, or only the days DOL moves them as a group.",
    when: "When it happens",
    start: { label: "Any employer's page", href: "/perm-employers" },
  },
  newsletter: {
    name: "Weekly digest",
    one: "Weekly digest",
    what: "DOL's queue, visa bulletin moves, USCIS times and new rules, in one email. With an account, it comes inside your Monday case summary instead.",
    when: "Tuesdays",
    start: { label: "Sign up for the digest", href: "/perm-case-alerts#digest" },
  },
  news: {
    name: "Product news",
    one: "Product news",
    what: "Occasional notes about new data and tools.",
    when: "Now and then",
    start: ANY_ALERT_FORM,
  },
  reminders: {
    name: "Deadline reminders",
    one: "Deadline reminders",
    what: "Your cases' deadlines before they're due, gathered into one email a day.",
    when: "Before a deadline",
    start: SETTINGS,
  },
  updates: {
    name: "Case updates",
    one: "Case updates",
    what: "When DOL or your USCIS account shows a change to a case in your account. Changes you make yourself appear in the app only.",
    when: "When it changes",
    start: SETTINGS,
  },
  digest: {
    name: "Weekly case summary",
    one: "Weekly case summary",
    what: "Every case you follow: what's overdue, what's due this week and what changed.",
    when: "Mondays",
    start: SETTINGS,
  },
};

/**
 * The house rules every subscriber kind follows, said once. The site page
 * draws them as its three rules; the emailed page repeats the last.
 */
export const MAIL_RULES = [
  { title: "You confirm first", body: "An alert starts once you click the link in a confirmation email. If you miss it, one reminder comes the next day." },
  { title: "Case and employer changes come at once", body: "Other alerts from the same day arrive together, in one email." },
  { title: "Off in one click", body: "Every email links here, and turning things off never needs a password." },
] as const;

/**
 * Which DOL queue a queue alert measures its month against. "perm" is the
 * analyst-review queue; the prevailing-wage queues are DOL's OEWS and
 * non-OEWS receipt-date frontiers from the same snapshot, one pair for PERM
 * jobs and one for H-1B, H-1B1 and E-3 jobs, as DOL prints them apart, and
 * the OEWS one alone for H-2B and CW-1 jobs: DOL prints no other for them.
 * The H-2A, H-2B and CW-1 applications have no queue here, because DOL prints
 * no filing month for them and works H-2A by the first day of work and H-2B by
 * assignment group.
 */
export const DOL_QUEUES = ["perm", "pwd-oews", "pwd-nonoews", "h1b-oews", "h1b-nonoews", "h2b-oews", "cw1-oews"] as const;
export type DolQueue = (typeof DOL_QUEUES)[number];

export function isDolQueue(q: unknown): q is DolQueue {
  return (DOL_QUEUES as readonly unknown[]).includes(q);
}

/** A wage queue's row on DOL's page and its column there; null for the PERM queue. */
export function wageQueue(queue: DolQueue): { program: "PERM" | "H-1B" | "H-2B" | "CW-1"; survey: "oews" | "nonOews" } | null {
  if (queue === "perm") return null;
  return {
    program: queue.startsWith("h1b") ? "H-1B" : queue.startsWith("h2b") ? "H-2B" : queue.startsWith("cw1") ? "CW-1" : "PERM",
    survey: queue.endsWith("nonoews") ? "nonOews" : "oews",
  };
}

/** One queue in words, for subjects, bodies and the preferences page alike. */
export function queueLabel(queue: DolQueue): string {
  switch (queue) {
    case "perm":
      return "PERM analyst-review queue";
    case "pwd-oews":
      return "prevailing-wage queue (OEWS)";
    case "pwd-nonoews":
      return "prevailing-wage queue (non-OEWS)";
    case "h1b-oews":
      return "H-1B prevailing-wage queue (OEWS)";
    case "h1b-nonoews":
      return "H-1B prevailing-wage queue (non-OEWS)";
    case "h2b-oews":
      return "H-2B prevailing-wage queue";
    case "cw1-oews":
      return "CW-1 prevailing-wage queue";
  }
}

/**
 * "EB-2 India", "EB-3 Other Workers, Rest of World": one visa bulletin line in words, the name its page, its browser
 * notification and its Telegram message use too (`lineName`), never the bulletin's own code ("EW3"). An alert on the
 * dates-for-filing chart names it; no chart named is final action.
 */
export function seriesLabel(category: string, country: string, chart?: AlertChart): string {
  const line = country in LINE_COUNTRY_SHORT ? lineName(category, country as CountryKey) : `${category} ${country}`;
  return chart === FILING_CHART ? `${line} (dates for filing)` : line;
}

// ============================================================================
// One address's subscriptions, as rows
// ============================================================================

/** What `emailPrefs.stateForEmail` returns, as far as a list of rows needs it. */
export interface SubscriptionState {
  email: string;
  queueAlerts: { id: string; filingMonth: string; queue: string; active: boolean; notified: boolean }[];
  caseAlerts: { id: string; caseNumber: string; active: boolean }[];
  /** USCIS receipts watched (the tracking beta), with what the checker last read. */
  uscisAlerts: {
    id: string;
    receipt: string;
    active: boolean;
    status: string | null;
    checkedAt: number | null;
    notFound: boolean;
  }[];
  bulletinAlerts: { id: string; category: string; country: string; chart?: AlertChart; active: boolean }[];
  /** Employers followed, law firms, employers' H-1B filings and immigration courts (a `slug` under its kind's key, followKinds.ts). */
  employerAlerts: { id: string; slug?: string; employerName: string; active: boolean; scope?: "group" | "each" }[];
  /** USCIS receipt blocks followed; absent from callers built before block follows. */
  blockAlerts?: { id: string; block: string; form?: string; active: boolean }[];
  /** USCIS filing months followed (a form and the month filed); absent from callers built before them. */
  monthAlerts?: { id: string; form: string; month: string; active: boolean }[];
  /**
   * USCIS posted times followed (a form's, or a field office's I-485 or N-400 time), each with what it's about in words
   * ("the I-485"); absent from callers built before them.
   */
  postedAlerts?: { id: string; what: string; active: boolean }[];
  /** Policy changes followed, the kinds in words; absent from callers built before them. */
  policyAlerts?: { id: string; what: string; active: boolean }[];
  news: boolean;
  newsletter: boolean;
  /** Null when no account exists for the address. */
  weeklyDigest: boolean | null;
  /** Sign-ups waiting for a confirmation: only on the page an emailed link opens, never for a signed-in list. */
  waiting?: WaitingSignups[];
}

/** The kinds a sign-up can wait for a confirmation in: every subscriber kind. */
export type WaitingKind = SubscriberKind;

/** One kind's sign-ups still waiting for the address's confirmation (convex/lib/waitingSignups.ts). */
export interface WaitingSignups {
  kind: WaitingKind;
  /** The kind's confirm link on this host, which confirms every one listed; null for product news, confirmed beside an alert. */
  confirm: string | null;
  items: { id?: string; detail: string }[];
}

export interface SubscriptionRow {
  kind: PrefsKind;
  /** The alert row's id; absent for the address-wide kinds. */
  id?: string;
  /** What this one is: a case number, a queue and month, an employer. Plain text. */
  detail: string;
  /** True when `detail` is a case number, shown in a fixed-width face. */
  isCaseNumber?: boolean;
  /** A second line in plain text: for a USCIS receipt, what the checker last read and when. */
  note?: string;
}

/**
 * What a watched receipt's row says under it: USCIS's newest status and when it was checked, or that it hasn't
 * been yet. Always the time of the check, so a checker that has stopped reads as an old time, never as "no change".
 */
export function uscisCheckedNote(a: { status: string | null; checkedAt: number | null; notFound: boolean }): string {
  if (a.checkedAt === null) return "Not checked yet.";
  const when = checkedLabel(a.checkedAt);
  if (a.notFound) return `USCIS showed no case under it when we checked, at ${when}.`;
  return a.status ? `USCIS showed “${a.status}” when we checked, at ${when}.` : `Last checked at ${when}.`;
}

/**
 * The live subscriptions for one address, grouped the way every surface
 * shows them: alerts, then the digest and news, then the account's weekly
 * case summary. Turned-off, unconfirmed and closed rows are left out.
 */
export function subscriptionRows(state: SubscriptionState): {
  alerts: SubscriptionRow[];
  digests: SubscriptionRow[];
  account: SubscriptionRow[];
} {
  const alerts: SubscriptionRow[] = [
    ...state.caseAlerts
      .filter((a) => a.active)
      .map((a) => ({ kind: "case" as const, id: a.id, detail: a.caseNumber, isCaseNumber: true })),
    ...state.uscisAlerts
      .filter((a) => a.active)
      .map((a) => ({ kind: "uscis" as const, id: a.id, detail: a.receipt, isCaseNumber: true, note: uscisCheckedNote(a) })),
    // The receipt blocks followed sit with the receipts: both are the steps past PERM at USCIS.
    ...(state.blockAlerts ?? [])
      .filter((a) => a.active)
      .map((a) => ({
        kind: "block" as const,
        id: a.id,
        detail: a.block === DAILY_MOVES ? "The daily list of blocks that moved" : `${a.block}, ${a.form ? `${a.form} cases` : "every form"}`,
      })),
    // A filing month is followed by someone at USCIS with no receipt number yet, so it sits with the blocks.
    ...(state.monthAlerts ?? [])
      .filter((a) => a.active)
      .map((a) => ({ kind: "month" as const, id: a.id, detail: formMonthWords(a.form, a.month) })),
    // A posted time is USCIS's too, so it follows the months.
    ...(state.postedAlerts ?? [])
      .filter((a) => a.active)
      .map((a) => ({ kind: "posted" as const, id: a.id, detail: `Posted time for ${a.what}` })),
    ...(state.policyAlerts ?? [])
      .filter((a) => a.active)
      .map((a) => ({ kind: "policy" as const, id: a.id, detail: a.what.charAt(0).toUpperCase() + a.what.slice(1) })),
    ...state.queueAlerts
      .filter((a) => a.active)
      .map((a) => ({
        kind: "queue" as const,
        id: a.id,
        detail: `${queueLabel(a.queue as DolQueue)}, ${monthLabel(a.filingMonth)} filings${a.notified ? " (already sent)" : ""}`,
      })),
    ...state.bulletinAlerts
      .filter((a) => a.active)
      .map((a) => ({ kind: "bulletin" as const, id: a.id, detail: seriesLabel(a.category, a.country, a.chart) })),
    ...state.employerAlerts
      .filter((a) => a.active)
      .map((a) => ({
        kind: "employer" as const,
        id: a.id,
        detail:
          followKind(a.slug ?? "") === "firm"
            ? `${a.employerName}, a law firm: DOL's quarterly results`
            : followKind(a.slug ?? "") === "h1b"
              ? `${a.employerName}, new H-1B filings`
            : followKind(a.slug ?? "") === "court"
              ? `${a.employerName}, its cases waiting and median wait`
            : a.scope === "each"
              ? `${a.employerName}, every case`
              : `${a.employerName}, group moves`,
      })),
  ];
  const digests: SubscriptionRow[] = [];
  if (state.newsletter) digests.push({ kind: "newsletter", detail: `${MAIL_KINDS.newsletter.when}: ${MAIL_KINDS.newsletter.what}` });
  if (state.news) digests.push({ kind: "news", detail: MAIL_KINDS.news.what });
  const account: SubscriptionRow[] =
    state.weeklyDigest === true ? [{ kind: "digest", detail: `${MAIL_KINDS.digest.when}: ${MAIL_KINDS.digest.what}` }] : [];
  return { alerts, digests, account };
}
