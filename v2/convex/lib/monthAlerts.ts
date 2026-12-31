/**
 * Following a USCIS form and filing month by email (convex/monthAlerts.ts): the rules both sides read, pure.
 *
 * Someone with no receipt number (a lost notice, or one that hasn't come) follows a form and the month they filed it,
 * and hears once, when the sample shows USCIS has reached that month: the one reached rule the pages print
 * (`formReached`, convex/lib/sampleMonths.ts), the newest month whose IOE numbers the sample checked are at least
 * half decided. A month that rule has reached is answered; a later one waits.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var FILING_MONTH_ALERTS_OPEN, set with
 * `npx convex env set FILING_MONTH_ALERTS_OPEN on`; anything but "on" is off. While off, the pages hide the form
 * (they ask monthAlerts.isOpen), the sign-up and the confirm link refuse with FILING_MONTH_ALERTS_CLOSED, and
 * nothing is sent.
 */
import { interviewsClosed, postStatusOf, postStatusWords } from "../../src/lib/consular/postStatus";
import monthForms from "../../scripts/data/month_forms.json";
import type { FollowNewsProps } from "../../src/emails/FollowNews";
import { SITE_URL } from "./links";
import { postName, postSlug, POST_SLUG, postNameFromSlug } from "./consularReport";
import { ISO_MONTH_RE, longDate, monthYear, shiftMonth } from "./months";
import { withIoeNumbers } from "./receiptWords";
import { formReached, monthFigures, type BlockFigures, type FormFigure, type SampleMonthsDoc } from "./sampleMonths";
import { countOrNull } from "./readValues";

/**
 * The forms a filing month can be followed for, with their names: scripts/data/month_forms.json, which says which
 * forms were left out and why. The receipt blocks page's months offer the same forms, the green card first.
 */
export const MONTH_FORM_LIST: readonly { form: string; name: string }[] = monthForms.forms;
export const MONTH_FORMS: readonly string[] = MONTH_FORM_LIST.map((f) => f.form);

export function isMonthForm(form: string): boolean {
  return MONTH_FORMS.includes(form);
}

/** What the form, the sign-up and the confirm link say while the switch is off. */
export const FILING_MONTH_ALERTS_CLOSED = "Emails about a filing month aren't open yet. Check back soon.";

/** Whether this deployment takes filing month follows: only "on" opens it. Read from its env var, server side. */
export function filingMonthAlertsOpen(): boolean {
  return process.env.FILING_MONTH_ALERTS_OPEN === "on";
}

/**
 * Whether a form's filing month can be followed in Telegram (/month, convex/telegramAlerts.ts): only "on" opens it, once
 * the live Privacy Policy names it. Its own switch, since the email's has been on since before the chat could.
 */
export function telegramMonthOpen(): boolean {
  return process.env.TELEGRAM_MONTH_OPEN === "on";
}

// ---- A consulate's month: the second thing a month is followed for ----

/**
 * A consulate and a kind of case, followed by the month the National Visa Center called the case documentarily
 * complete: one email when State's scheduling table reaches that month there (scripts/consulate_update.py). The follow
 * is a row of the same table under a key of its own in the form's place, `nvc:<kind>:<consulate>`, so the sign-up, the
 * confirmation, the one-click stop and /prefs are the form follow's own; only the words, the figure and the day's
 * budget differ (monthTarget). Closed until the Privacy Policy names it: CONSULATE_MONTH_ALERTS_OPEN.
 */
export const CONSULATE_KINDS = { employment: "employment-based", family: "family preference", immediate: "immediate relative" } as const;
export type ConsulateKind = keyof typeof CONSULATE_KINDS;
const CONSULATE_KEY = /^nvc:(employment|family|immediate):([a-z0-9-]{2,60})$/;

export const CONSULATE_MONTH_ALERTS_CLOSED = "Emails about a consulate's month aren't open yet. Check back soon.";

/** Whether this deployment takes consulate month follows: only "on" opens it. */
export function consulateMonthAlertsOpen(): boolean {
  return process.env.CONSULATE_MONTH_ALERTS_OPEN === "on";
}

export function consulateKey(kind: ConsulateKind, slug: string): string {
  return `nvc:${kind}:${slug}`;
}

export function consulateOfKey(form: string): { kind: ConsulateKind; slug: string } | null {
  const m = CONSULATE_KEY.exec(form);
  return m ? { kind: m[1] as ConsulateKind, slug: m[2]! } : null;
}

/**
 * The months a case can be followed for at a consulate, newest first: after the month State's table shows there, up to
 * this month. None when State shows no month, or the consulate is caught up.
 */
export function followableConsulateMonths(reached: string | null, thisMonth: string): string[] {
  if (!reached) return [];
  const out: string[] = [];
  for (let m = thisMonth; m > reached && out.length < 240; m = shiftMonth(m, -1)) out.push(m);
  return out;
}

/** What a followed month is about, in every place that says so: a form's filing month, or a consulate's. */
export interface MonthTarget {
  open: boolean;
  closed: string;
  /** The day's pool its one email is charged to (convex/lib/alertBudgets.ts). */
  pool: "monthAlert" | "consulateAlert";
  /** "USCIS reaches I-765s filed in October 2026" and "USCIS has reached ...", after "when" or on its own. */
  reaches: (month: string) => string;
  hasReached: (month: string) => string;
  /** The one email's subject, short enough for an inbox to show whole. */
  subject: (month: string) => string;
  /** The cases of the month, "I-765s filed in October 2026". */
  what: (month: string) => string;
  /** The parts of `what` the person chose, in its order. */
  picks: (month: string) => string[];
  /** What the one email waits for, in a sentence. */
  promise: string;
  page: (month: string) => string;
  /** The one email's lines. */
  news: (month: string, reached: string, asOf: string | null) => string[];
  /** The link lines under them, each a label and a path. */
  links: (month: string) => [string, string][];
}

function formTarget(form: string): MonthTarget {
  const what = (month: string) => `${form}s filed in ${monthYear(month) ?? month}`;
  return {
    open: filingMonthAlertsOpen(),
    closed: FILING_MONTH_ALERTS_CLOSED,
    pool: "monthAlert",
    what,
    picks: (m) => [`${form}s`, monthYear(m) ?? m],
    reaches: (m) => `USCIS reaches ${what(m)}`,
    hasReached: (m) => `USCIS has reached ${what(m)}`,
    subject: (m) => `USCIS has reached ${what(m)}`,
    promise: `We'll send one email, when our large sample of USCIS receipts shows at least half that month's ${withIoeNumbers("cases")} decided. It's about the month as a whole. Your own case may be decided sooner or later.`,
    page: (m) => formMonthPage(form, m),
    news: (m, reached, asOf) => {
      const day = longDate(asOf);
      const later = reached > m ? ` The newest month at least half decided is now ${monthYear(reached)}.` : "";
      return [
        `USCIS has reached ${what(m)}: our large sample of USCIS receipts shows at least half of that month's ${withIoeNumbers(`${form}s`)} decided${day ? `, as of ${day}` : ""}.${later}`,
        "It's about the month as a whole. Some of its cases are still open, and field offices and service centers each move at their own pace.",
      ];
    },
    links: (m) => [
      [`Every month's figures for the ${form}`, formMonthPage(form, m)],
      // An N-400 is timed by its field office, so its next page is the office's own line.
      form === "N-400" ? ["Your field office's line, by the day you filed", "/n400-by-field-office"] : ["When your receipt notice comes, watch your own case", "/uscis-case-status"],
    ],
  };
}

function consulateTarget({ kind, slug }: { kind: ConsulateKind; slug: string }): MonthTarget {
  const post = postNameFromSlug(slug);
  const what = (month: string) => `${CONSULATE_KINDS[kind]} cases for ${post} complete in ${monthYear(month) ?? month}`;
  const page = `/consular-posts/${slug}`;
  const status = postStatusOf(slug);
  const shut = interviewsClosed(slug) && status !== null;
  return {
    open: consulateMonthAlertsOpen() && !shut,
    closed: shut ? `${postStatusWords(status).headline} There's no month to wait for there.` : CONSULATE_MONTH_ALERTS_CLOSED,
    pool: "consulateAlert",
    what,
    picks: (m) => [CONSULATE_KINDS[kind], post, monthYear(m) ?? m],
    reaches: (m) => `NVC reaches ${what(m)}`,
    hasReached: (m) => `NVC has reached ${what(m)}`,
    subject: (m) => `NVC has reached ${monthYear(m) ?? m} for ${post}`,
    promise: "We'll send one email, when the State Department's scheduling table shows the National Visa Center (NVC) scheduling interviews for that month there. State updates the table about once a month.",
    page: () => page,
    news: (m, reached, asOf) => {
      const day = longDate(asOf);
      const later = reached > m ? ` The month it shows is now ${monthYear(reached)}.` : "";
      return [
        `The State Department's scheduling table${day ? `, updated ${day},` : ""} shows the National Visa Center (NVC) has reached ${what(m)}.${later}`,
        `It's NVC's paperwork queue, so it doesn't say whether the consulate is holding interviews.${kind === "immediate" ? "" : " Your priority date also has to be current in the visa bulletin."}`,
      ];
    },
    links: () => [[`Everything we have on ${post}`, page]],
  };
}

/** A followed month's words, page, switch and budget, from the key its row keeps; null for a key nobody can follow. */
export function monthTarget(form: string): MonthTarget | null {
  const consulate = consulateOfKey(form);
  if (consulate) return consulateTarget(consulate);
  return isMonthForm(form) ? formTarget(form) : null;
}

/** The line both parts of the one email close on. */
export const MONTH_ENDS = "This was the one email for this follow, so it ends here.";

/** The one email's HTML part: the same lines and links as its text. */
export function monthMail(target: MonthTarget, month: string, reached: string, asOf: string | null, prefsUrl: string): FollowNewsProps {
  const [first, ...rest] = target.links(month).map(([label, path]) => ({ href: `${SITE_URL}${path}`, label }));
  return {
    preview: target.news(month, reached, asOf)[0]!,
    title: target.subject(month),
    tint: "good",
    lines: target.news(month, reached, asOf),
    button: first,
    next: rest,
    why: MONTH_ENDS,
    prefsUrl,
  };
}

/** State's scheduling table as scripts/consulate_update.py sends it: `{ asOf, rows: [[post_key, kind, month|null]] }`,
 * each consulate and kind under the key its follows use. Null for anything that isn't the shape. */
export function parseConsulateUpdate(body: unknown): { asOf: string; forms: { form: string; reached: string | null; newest: string | null }[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { asOf, rows } = body as Record<string, unknown>;
  if (typeof asOf !== "string" || !DAY_RE.test(asOf) || !Array.isArray(rows) || rows.length === 0 || rows.length > 1000) return null;
  const out: { form: string; reached: string | null; newest: string | null }[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) return null;
    const [post, kind, month] = row as unknown[];
    if (typeof post !== "string" || post.length > 80 || typeof kind !== "string" || !(kind in CONSULATE_KINDS)) return null;
    if (month !== null && (typeof month !== "string" || !ISO_MONTH_RE.test(month))) return null;
    // State's key for the post makes the slug its page has, whichever of State's two spellings the page prints.
    const slug = postSlug(postName(post, null, null));
    if (!POST_SLUG.test(slug)) return null;
    out.push({ form: consulateKey(kind as ConsulateKind, slug), reached: month, newest: month });
  }
  return { asOf, forms: out };
}

/** One form's place after a sample load: the month USCIS has reached, and the newest month the sample holds it in. */
export interface FormMonthState {
  form: string;
  reached: string | null;
  newest: string | null;
}

/** Whether a follow of `month` is answered once the form has reached `reached`. */
export function isReached(month: string, reached: string | null): boolean {
  return reached !== null && month <= reached;
}

/** Every followable form's place, from the sample's months record, by the pages' own rule. */
export function monthStates(doc: SampleMonthsDoc): FormMonthState[] {
  return MONTH_FORMS.map((form) => ({
    form,
    reached: formReached(doc, form)?.reached.month ?? null,
    newest: monthFigures(doc, form)[0]?.month ?? null,
  }));
}

/**
 * The months a person may follow for a form, newest first: each month the sample holds the form's IOE numbers in
 * that USCIS hasn't reached yet. A month already reached is the page's own answer, never a follow.
 */
export function followableMonths(doc: SampleMonthsDoc, form: string): string[] {
  const reached = formReached(doc, form)?.reached.month ?? null;
  return monthFigures(doc, form)
    .map((m) => m.month)
    .filter((m) => !isReached(m, reached));
}

/** "I-765s filed in October 2026": the follow in words, in its email, its pages and the preferences list. */
export function formMonthWords(form: string, month: string): string {
  return monthTarget(form)?.what(month) ?? `${form} in ${monthYear(month) ?? month}`;
}

/** The form's own page, at the month followed: where its months are drawn (src/lib/uscisMonthShare.ts formMonthPath). */
export function formMonthPage(form: string, month: string): string {
  return `/uscis-processing-times/${form.toLowerCase()}/${month}`;
}

/**
 * Why a month can't be followed for a form, in plain words, or null when it can: the sample holds no figures for the
 * form yet, USCIS has reached the month already (the answer is on the page), or the sample holds no cases from it.
 */
export function monthFollowRefusal(
  form: string,
  month: string,
  state: { reached: string | null; newest: string | null } | null,
  thisMonth: string,
): string | null {
  if (consulateOfKey(form)) {
    if (!state || state.reached === null) return "State's table shows no month for that consulate and kind of case.";
    if (isReached(month, state.reached)) return `NVC has already reached ${formMonthWords(form, month)}, so there's nothing to wait for.`;
    return month > thisMonth ? "That month hasn't come yet. Pick the month NVC said your case was complete." : null;
  }
  if (!state || state.newest === null) return `We don't have figures for ${form}s yet.`;
  if (isReached(month, state.reached)) return `USCIS has already reached ${formMonthWords(form, month)}, so there's nothing to wait for.`;
  if (month > state.newest) return `Our sample doesn't hold ${formMonthWords(form, month)} yet. Pick the month you filed, up to ${monthYear(state.newest)}.`;
  return null;
}

// ---- The server's update after each sample load (POST /month-update) ----

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MONTHS = 240;
const GROUPS = ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"] as const;

/** One form's figure in a month, kept to what the reached rule reads; null when it isn't one. */
function figureOf(raw: unknown): FormFigure | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const counted = countOrNull(r.counted);
  const drawn = countOrNull(r.drawn_cases);
  if (counted === null || drawn === null || typeof r.groups !== "object" || r.groups === null) return null;
  const g = r.groups as Record<string, unknown>;
  const groups = {} as FormFigure["groups"];
  for (const name of GROUPS) {
    const x = (g[name] ?? {}) as Record<string, unknown>;
    const share = countOrNull(x.share) ?? 0;
    groups[name] = { count: countOrNull(x.count) ?? 0, estimated: 0, share, low: countOrNull(x.low) ?? share, high: countOrNull(x.high) ?? share };
  }
  return { counted, walked_cases: 0, drawn_cases: drawn, rest_unknown: false, rest_share: null, groups };
}

/**
 * The server's body, `{ asOf, by_month }` (each month's `_walked_share`, `_whole` and the followable forms' figures),
 * checked and turned into each form's place. Anything that isn't the shape is refused whole; a form figure that
 * isn't one is left out, as the pages leave it out.
 */
export function parseMonthUpdate(body: unknown): { asOf: string; forms: FormMonthState[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { asOf, by_month: byMonth } = body as Record<string, unknown>;
  if (typeof asOf !== "string" || !DAY_RE.test(asOf) || typeof byMonth !== "object" || byMonth === null) return null;
  const entries = Object.entries(byMonth as Record<string, unknown>);
  if (entries.length > MAX_MONTHS) return null;
  const months: Record<string, BlockFigures> = {};
  for (const [month, raw] of entries) {
    if (!ISO_MONTH_RE.test(month) || typeof raw !== "object" || raw === null) return null;
    const m = raw as Record<string, unknown>;
    const out: BlockFigures = {};
    const walked = countOrNull(m._walked_share);
    const whole = countOrNull(m._whole);
    if (walked !== null) out._walked_share = walked;
    if (whole !== null) out._whole = whole;
    for (const form of MONTH_FORMS) {
      const f = figureOf(m[form]);
      if (f) out[form] = f;
    }
    months[month] = out;
  }
  return { asOf, forms: monthStates({ as_of: asOf, groups: [], by_month: months }) };
}
