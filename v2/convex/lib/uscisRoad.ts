/**
 * A USCIS receipt's road (plan N27 E): one part for the receipt lookup, the signed-in app, the change emails and the
 * timeline picture. It lives here, beside the alert code, so Convex and the pages read the same rule
 * (src/lib/uscisSteps.ts re-exports it with the step times' types).
 *
 * Which status title is which step lives once, in scripts/data/uscis_steps.json, read here and by
 * scripts/lib_step_times.py. The dating rule is that module's too: a status's day is USCIS's own when it falls between
 * our last look at the status before and our first look at this one, else the middle of those two looks, marked as
 * ours (USCIS dates its newest action, often later than the change). scripts/data/road_cases.json holds both halves to
 * the same answers.
 */
import table from "../../scripts/data/uscis_steps.json";
import { daysBetween } from "./time";

export type StepKey =
  | "received"
  | "biometrics"
  | "evidence"
  | "evidence-answered"
  | "transfer"
  | "interview-ready"
  | "interview"
  | "interview-done"
  | "processing"
  | "card"
  | "approved"
  | "denied"
  | "closed"
  | "decided"
  | "other";

interface StepRow {
  key: string;
  label: string;
  patterns?: string[];
  groups?: string[];
}

const STEPS = table.steps as StepRow[];
const PATTERNS: [StepKey, RegExp][] = STEPS.flatMap((s) =>
  // eslint-disable-next-line security/detect-non-literal-regexp -- the patterns are this repository's own list, never input
  (s.patterns ?? []).map((p) => [s.key as StepKey, new RegExp(p, "i")] as [StepKey, RegExp]),
);
const GROUPS: Record<string, StepKey> = Object.fromEntries(
  STEPS.flatMap((s) => (s.groups ?? []).map((g) => [g, s.key as StepKey])),
);

/** Each step's plain name ("Biometrics", "Evidence request"). */
export const STEP_LABEL: Record<StepKey, string> = Object.fromEntries(STEPS.map((s) => [s.key, s.label])) as Record<
  StepKey,
  string
>;

/** The steps that end a case's clock: a decision, or a card that means the approval came first. */
export const FINAL_STEPS: ReadonlySet<StepKey> = new Set(table.final as StepKey[]);

/** The step a USCIS title is: the first step whose pattern it matches, else the one its group names. */
export function stepOf(status: string, grp: string): StepKey {
  for (const [key, re] of PATTERNS) if (re.test(status)) return key;
  return GROUPS[grp] ?? "other";
}

/** One status a receipt held, as our sample (or a watch) saw it. A day we don't have is null. */
export interface RoadVisit {
  status: string;
  grp: string;
  /** The Eastern day we first saw it, when we know. */
  firstSeen: string | null;
  /** The Eastern day we last saw it, when we know. */
  lastSeen: string | null;
  /** The day USCIS's own words give for it ("On November 3, 2026, we received ..."). */
  uscOn: string | null;
  /** The step, when it's known some other way than from a status title (a code from the person's own account). */
  step?: StepKey;
}

export interface RoadStep {
  step: StepKey;
  label: string;
  status: string;
  grp: string;
  /** The day it began: USCIS's own (exact) or the middle of our two looks around the change. Null when nothing dates it. */
  on: string | null;
  exact: boolean;
  firstSeen: string | null;
  lastSeen: string | null;
  /** Days from the day USCIS received the case, when both are known. */
  afterDays: number | null;
}

export interface Road {
  receivedOn: string | null;
  steps: RoadStep[];
  lastSeen: string | null;
}

const isDay = (s: string | null | undefined): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

function middle(a: string, b: string): string {
  const d = Math.max(0, daysBetween(a, b));
  const t = new Date(`${a}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + Math.floor(d / 2));
  return t.toISOString().slice(0, 10);
}

/** One receipt's road: each status in order, with its step, its day and whether USCIS gave that day. */
export function receiptRoad(visits: readonly RoadVisit[], receivedOn: string | null = null): Road {
  const dated: { v: RoadVisit; step: StepKey; on: string | null; exact: boolean }[] = [];
  let prev: RoadVisit | null = null;
  for (const v of visits) {
    const usc = isDay(v.uscOn) ? v.uscOn : null;
    let on: string | null = null;
    let exact = false;
    if (prev === null) {
      if (usc && (!isDay(v.firstSeen) || daysBetween(usc, v.firstSeen) >= 0)) [on, exact] = [usc, true];
    } else if (isDay(prev.lastSeen) && isDay(v.firstSeen)) {
      if (usc && daysBetween(prev.lastSeen, usc) >= 0 && daysBetween(usc, v.firstSeen) >= 0) [on, exact] = [usc, true];
      else on = middle(prev.lastSeen, v.firstSeen);
    } else if (usc) {
      [on, exact] = [usc, true];
    }
    dated.push({ v, step: v.step ?? stepOf(v.status, v.grp), on, exact });
    prev = v;
  }
  const received = dated.find((d) => d.step === "received" && d.on && d.exact)?.on ?? (isDay(receivedOn) ? receivedOn : null);
  const seen = visits.map((v) => v.lastSeen).filter(isDay).sort();
  return {
    receivedOn: received,
    steps: dated.map((d) => ({
      step: d.step,
      label: STEP_LABEL[d.step] ?? d.step,
      status: d.v.status,
      grp: d.v.grp,
      on: d.on,
      exact: d.on !== null && d.exact,
      firstSeen: d.v.firstSeen,
      lastSeen: d.v.lastSeen,
      afterDays: received && d.on ? daysBetween(received, d.on) : null,
    })),
    lastSeen: seen[seen.length - 1] ?? null,
  };
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (day: string) => `${SHORT_MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * The road in one line, for an email or a share ("Received Nov 3, biometrics 24 days later, waiting 41 days since"):
 * each dated step after received with its days from the one before, then how long the newest has lasted by `today`.
 * Steps nothing dates are left out. Null when there's nothing dated to say.
 */
export function roadLine(road: Road, today: string): string | null {
  const dated = road.steps.filter((s) => s.on && s.step !== "processing" && s.step !== "other");
  if (!dated.length) return null;
  const parts: string[] = [];
  let before: string | null = null;
  for (const s of dated) {
    const word = s.step === "received" ? "Received" : s.label.toLowerCase();
    if (before === null) parts.push(`${s.step === "received" ? word : `${s.label}`} ${short(s.on!)}`);
    else parts.push(`${word} ${days(Math.max(0, daysBetween(before, s.on!)))} later`);
    before = s.on;
  }
  const last = road.steps[road.steps.length - 1];
  if (before && last && !FINAL_STEPS.has(last.step) && isDay(today) && daysBetween(before, today) > 0) {
    parts.push(`waiting ${days(daysBetween(before, today))} since`);
  }
  return parts.join(", ");
}
