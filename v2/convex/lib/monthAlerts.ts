/**
 * Following a USCIS form and filing month by email (convex/monthAlerts.ts): the rules both sides read, pure.
 *
 * Someone with no receipt number (a lost notice, or one that hasn't come) follows a form and the month they filed it,
 * and hears once, when the sample shows USCIS has reached that month: the one reached rule the pages print
 * (`formReached`, convex/lib/sampleMonths.ts), the newest month whose online cases the sample checked are at least
 * half decided. A month that rule has reached is answered; a later one waits.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var FILING_MONTH_ALERTS_OPEN, set with
 * `npx convex env set FILING_MONTH_ALERTS_OPEN on`; anything but "on" is off. While off, the pages hide the form
 * (they ask monthAlerts.isOpen), the sign-up and the confirm link refuse with FILING_MONTH_ALERTS_CLOSED, and
 * nothing is sent.
 */
import { ISO_MONTH_RE, monthYear } from "./months";
import { formReached, monthFigures, type BlockFigures, type FormFigure, type SampleMonthsDoc } from "./sampleMonths";

/**
 * The forms a filing month can be followed for: the forms the receipt blocks page's months offer
 * (src/lib/uscisBoard.ts BOARD_FORMS; monthAlerts.test.ts holds the two lists the same, and
 * scripts/block_update.py sends these forms' months).
 */
export const MONTH_FORMS = ["I-485", "I-140", "I-765", "I-131", "I-130", "I-129", "I-539"] as const;
export type MonthForm = (typeof MONTH_FORMS)[number];

export function isMonthForm(form: string): form is MonthForm {
  return (MONTH_FORMS as readonly string[]).includes(form);
}

/** What the form, the sign-up and the confirm link say while the switch is off. */
export const FILING_MONTH_ALERTS_CLOSED = "Emails about a filing month aren't open yet. Check back soon.";

/** Whether this deployment takes filing month follows: only "on" opens it. Read from its env var, server side. */
export function filingMonthAlertsOpen(): boolean {
  return process.env.FILING_MONTH_ALERTS_OPEN === "on";
}

/** One form's place after a sample load: the month USCIS has reached, and the newest month the sample holds it in. */
export interface FormMonthState {
  form: MonthForm;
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
 * The months a person may follow for a form, newest first: each month the sample holds the form's online cases in
 * that USCIS hasn't reached yet. A month already reached is the page's own answer, never a follow.
 */
export function followableMonths(doc: SampleMonthsDoc, form: string): string[] {
  const reached = formReached(doc, form)?.reached.month ?? null;
  return monthFigures(doc, form)
    .map((m) => m.month)
    .filter((m) => !isReached(m, reached));
}

/** "I-765s filed online in October 2026": the follow in words, in its email, its pages and the preferences list. */
export function formMonthWords(form: string, month: string): string {
  return `${form}s filed online in ${monthYear(month) ?? month}`;
}

/** The form's own page, at the month followed: where its months are drawn (src/lib/uscisMonthShare.ts formMonthPath). */
export function formMonthPage(form: string, month: string): string {
  return `/uscis-processing-times/${form.toLowerCase()}/${month}`;
}

/**
 * Why a month can't be followed for a form, in plain words, or null when it can: the sample holds no figures for the
 * form yet, USCIS has reached the month already (the answer is on the page), or the sample holds no cases from it.
 */
export function monthFollowRefusal(form: string, month: string, state: { reached: string | null; newest: string | null } | null): string | null {
  if (!state || state.newest === null) return `We don't have figures for ${form}s yet.`;
  if (isReached(month, state.reached)) return `USCIS has already reached ${formMonthWords(form, month)}, so there's nothing to wait for.`;
  if (month > state.newest) return `Our sample doesn't hold ${formMonthWords(form, month)} yet. Pick the month you filed, up to ${monthYear(state.newest)}.`;
  return null;
}

// ---- The server's update after each sample load (POST /month-update) ----

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MONTHS = 240;
const GROUPS = ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"] as const;

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

/** One form's figure in a month, kept to what the reached rule reads; null when it isn't one. */
function figureOf(raw: unknown): FormFigure | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const counted = num(r.counted);
  const drawn = num(r.drawn_cases);
  if (counted === null || drawn === null || typeof r.groups !== "object" || r.groups === null) return null;
  const g = r.groups as Record<string, unknown>;
  const groups = {} as FormFigure["groups"];
  for (const name of GROUPS) {
    const x = (g[name] ?? {}) as Record<string, unknown>;
    const share = num(x.share) ?? 0;
    groups[name] = { count: num(x.count) ?? 0, estimated: 0, share, low: num(x.low) ?? share, high: num(x.high) ?? share };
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
    const walked = num(m._walked_share);
    const whole = num(m._whole);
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
