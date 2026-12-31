/**
 * What a receipt's road says beyond the statuses we saw (ReceiptRoad): each step by the name a reader would give it, and
 * the stops its form usually still has before a decision.
 */
import type { StopArtName } from "@/components/uscis/StopArt";
import { FINAL_STEPS, STEP_LABEL, type Road, type RoadStep, type StepKey } from "@/lib/uscisSteps";
import { formatDays } from "@/lib/format";
import { USCIS_STATUS_GROUPS, statusPath, uscisStatusTitle } from "@/lib/uscis/statusGroups";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { OWN_MEANING } from "@/lib/uscisStatusPages";
import { longDate, monthDay, monthYear, shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/** Three of USCIS's statuses are one step, the card, and each is its own news. */
const CARD: readonly { words: RegExp; name: string; art: StopArtName; means: string }[] = [
  { words: /delivered|picked up by the applicant/i, name: "Card delivered", art: "delivered", means: "The Postal Service delivered your card or document." },
  { words: /picked up|mailed|usps|postal/i, name: "Card in the mail", art: "mailed", means: "The Postal Service has your card or document. USCIS's status message gives its tracking number." },
  { words: /produced|production/i, name: "Card made", art: "made", means: "USCIS made your card or document. The mail comes next." },
];
const cardStep = (step: StepKey, status: string) => (step === "card" ? CARD.find((c) => c.words.test(status)) : undefined);

export const stepName = (step: StepKey, status: string): string =>
  step === "other" ? "In progress" : (cardStep(step, status)?.name ?? STEP_LABEL[step]);

/** What one of the card's statuses means; null for every other step, which the status list explains. */
export const cardMeans = (step: StepKey, status: string): string | null => cardStep(step, status)?.means ?? null;

type Stop = "biometrics" | "interview" | "decision";

/** The stops of each form that has more than a filing and a decision. */
const STOPS: Readonly<Record<string, readonly Stop[]>> = {
  "I-485": ["biometrics", "interview", "decision"],
  "I-589": ["biometrics", "interview", "decision"],
  "I-751": ["biometrics", "interview", "decision"],
  "N-400": ["biometrics", "interview", "decision"],
  "I-765": ["biometrics", "decision"],
  "I-131": ["biometrics", "decision"],
  "I-821": ["biometrics", "decision"],
  "I-821D": ["biometrics", "decision"],
  "I-90": ["biometrics", "decision"],
};

/** Whether the form's road includes a fingerprint appointment. */
export const takesFingerprints = (form: string): boolean => STOPS[form]?.includes("biometrics") ?? false;

const STOP_OF: Partial<Record<StepKey, Stop>> = {
  biometrics: "biometrics",
  "interview-ready": "interview",
  interview: "interview",
  "interview-done": "interview",
};

/** The stops after the furthest one we saw this receipt reach; none once it's decided. */
export function stopsAhead(road: Road, form: string | null): Stop[] {
  if (road.steps.length === 0 || road.steps.some((s) => FINAL_STEPS.has(s.step))) return [];
  const stops = (form && STOPS[form]) || (["decision"] as const);
  const order: readonly Stop[] = ["biometrics", "interview", "decision"];
  const furthest = Math.max(-1, ...road.steps.map((s) => { const stop = STOP_OF[s.step]; return stop ? order.indexOf(stop) : -1; }));
  return stops.filter((s) => order.indexOf(s) > furthest);
}

/** The picture of each step that has one of its own, and the quiet ones: a mark on the line, never a stop. */
const ART: Readonly<Record<StepKey, StopArtName>> = {
  received: "received",
  biometrics: "biometrics",
  evidence: "evidence",
  "evidence-answered": "answered",
  transfer: "transfer",
  "interview-ready": "interview",
  interview: "interview",
  "interview-done": "interview",
  processing: "processing",
  other: "processing",
  card: "made",
  approved: "approved",
  denied: "denied",
  closed: "closed",
  decided: "decision",
};
const QUIET: ReadonlySet<StepKey> = new Set(["processing", "other", "interview-ready"]);
const AHEAD: Readonly<Record<Stop, { name: string; art: StopArtName; when: string }>> = {
  biometrics: { name: "Biometrics", art: "biometrics", when: "Not seen yet" },
  interview: { name: "Interview", art: "interview", when: "Not seen yet" },
  decision: { name: "Decision", art: "decision", when: "Not yet" },
};
/** The forms whose approval brings a card. */
const CARD_FORMS = new Set(["I-485", "I-765", "I-90", "I-751"]);

/** done: passed. now: where it is, whether that's a wait or its end. ahead: not reached. */
export type StopState = "done" | "now" | "ahead";
export interface RoadStop {
  name: string;
  art: StopArtName;
  state: StopState;
  /** A status that's no stop of its own ("Being processed"): a small mark on the line while it isn't the current one. */
  quiet: boolean;
  /** The status's colour, in the site's one status code. */
  tint: "good" | "bad" | "wait" | "withdrawn" | "aside" | "flat";
  /** True on the newest stop once the case is decided: its mark is the outcome, never "now". */
  ended: boolean;
  /** Its day, short, for under its name. */
  when: string;
  /** The days to the next stop, in words, and as a number the line's length follows. */
  gap: string | null;
  gapDays: number;
  /** What opening it says: USCIS's words, the day in full, what it means and where the site explains it. */
  detail: { status: string; when: string; means: string | null; href: string | null } | null;
}

/** When a step began, in full: USCIS's own day, the stretch between our two looks, or the days we saw it. */
function whenLine(s: RoadStep, before: RoadStep | undefined): string {
  const on = longDate(s.on);
  if (on && s.exact) return on;
  if (on && before?.lastSeen && s.firstSeen) return `Between our checks on ${longDate(before.lastSeen)} and ${longDate(s.firstSeen)}`;
  if (s.firstSeen && s.lastSeen && s.firstSeen !== s.lastSeen) return `Seen from ${longDate(s.firstSeen)} to ${longDate(s.lastSeen)}`;
  if (s.firstSeen) return `First seen ${longDate(s.firstSeen)}`;
  return s.lastSeen ? `Seen until ${longDate(s.lastSeen)}` : "Before the next status";
}

/** A stop's day, short; the year only where it isn't the stop before's. */
const stopDay = (day: string, year: string | null) => (day.slice(0, 4) === year ? monthDay(day) : shortDate(day));

/** The same in the few words a stop has room for. */
function whenShort(s: RoadStep, year: string | null, now: boolean): string {
  if (s.on) return `${s.exact ? "" : "About "}${stopDay(s.on, year)}`;
  if (s.firstSeen) return `${now ? "Seen since" : "By"} ${stopDay(s.firstSeen, year)}`;
  return s.lastSeen ? `Until ${stopDay(s.lastSeen, year)}` : "Earlier";
}
const yearOf = (s: RoadStep | undefined): string | null => (s?.on ?? s?.firstSeen ?? s?.lastSeen)?.slice(0, 4) ?? null;

function detailOf(s: RoadStep, before: RoadStep | undefined): NonNullable<RoadStop["detail"]> {
  const title = uscisStatusTitle(s.status);
  const group = title ? USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title)) : undefined;
  const after = s.afterDays !== null && s.afterDays > 0 ? `, ${s.exact ? "" : "about "}${formatDays(s.afterDays)} after USCIS received it` : "";
  return {
    status: s.status,
    when: `${whenLine(s, before)}${after}`,
    means: cardMeans(s.step, s.status) ?? (title ? OWN_MEANING[title]?.means : undefined) ?? group?.means ?? null,
    href: title && group ? statusPath(title) : null,
  };
}

const MONTH_DAYS = 30.4;
/** Days between two stops in words: days up to about three months, then months. */
const gapWords = (n: number): string | null => (n < 1 ? null : n < 90 ? formatDays(n) : `${Math.round(n / MONTH_DAYS)} months`);
/** The same from a filing month alone, whose day nobody gave: whole months, and nothing under half of one. */
const aboutMonths = (n: number): string | null => (n < 15 ? null : n < 46 ? "about a month" : `about ${Math.round(n / MONTH_DAYS)} months`);
const capital = (s: string | null) => s && s[0]!.toUpperCase() + s.slice(1);

/**
 * A receipt's timeline, oldest first: received, every status we saw, and the stops its form usually still has. A stop
 * we never saw is left out once the case is past it. `month` is the month it was filed, read from the numbers around it.
 */
export function roadStops(road: Road, form: string | null, month: string | null = null): RoadStop[] {
  const steps = road.steps;
  const last = steps[steps.length - 1];
  if (!last) return [];
  const listed = steps.some((s) => s.step === "received");
  const filed = listed ? null : (road.receivedOn ?? month)?.slice(0, 4) ?? null;
  const stops: RoadStop[] = steps.map((s, i) => {
    const next = steps[i + 1];
    const now = !next;
    const ended = now && FINAL_STEPS.has(s.step);
    const until = next ? next.on : ended ? null : road.lastSeen;
    // A received day we never saw still has its month, read from the numbers around it.
    const monthOnly = s.step === "received" && !s.on && month ? `${month}-15` : null;
    const from = s.on ?? monthOnly;
    const n = from && until ? Math.max(0, daysBetween(from, until)) : 0;
    const words = monthOnly ? capital(aboutMonths(n)) : gapWords(n);
    return {
      name: stepName(s.step, s.status),
      art: cardStep(s.step, s.status)?.art ?? ART[s.step],
      state: now ? "now" : "done",
      quiet: !now && QUIET.has(s.step),
      tint: SAMPLE_GROUP_TINT[s.grp] ?? "flat",
      ended,
      when: monthOnly ? `About ${monthYear(month!)}` : whenShort(s, i === 0 ? filed : yearOf(steps[i - 1]), now),
      gap: words && now ? `${words} so far` : words,
      gapDays: n,
      detail: detailOf(s, steps[i - 1]),
    };
  });
  if (!listed) {
    const day = road.receivedOn;
    const first = steps[0]!.on;
    const from = day ?? (month ? `${month}-15` : null);
    const n = from && first ? Math.max(0, daysBetween(from, first)) : 0;
    stops.unshift({
      name: "Received", art: "received", state: "done", quiet: false, tint: "wait", ended: false,
      when: day ? shortDate(day)! : month ? `About ${monthYear(month)}` : "Done",
      gap: day ? gapWords(n) : capital(aboutMonths(n)), gapDays: n, detail: null,
    });
  }
  const ahead = stopsAhead(road, form).map((s) => AHEAD[s]);
  if (last.step === "approved" && form && CARD_FORMS.has(form)) ahead.push({ name: "Card", art: "made", when: "Not seen yet" });
  return [
    ...stops,
    ...ahead.map((a): RoadStop => ({ ...a, state: "ahead", quiet: false, tint: "flat", ended: false, gap: null, gapDays: 0, detail: null })),
  ];
}

/** How long the whole of it has taken, in one line, from the day or the month it was received; null when nothing says. */
export function roadSpan(road: Road, month: string | null = null): string | null {
  const dated = road.steps.filter((s) => s.on);
  const [first, last] = [dated[0], road.steps[road.steps.length - 1]];
  if (!last || !(first ?? road.receivedOn ?? month)) return null;
  const ended = FINAL_STEPS.has(last.step);
  const from = road.receivedOn ?? first?.on ?? null;
  const to = ended ? last.on : road.lastSeen;
  if (!road.receivedOn && month && to) {
    const words = capital(aboutMonths(daysBetween(`${month}-15`, to)));
    return words && (ended ? `${words} from received to ${stepName(last.step, last.status).toLowerCase()}` : `${words} since received, by our last check`);
  }
  const n = from && to ? daysBetween(from, to) : 0;
  if (n < 1) return null;
  const began = road.receivedOn || !first ? "received" : stepName(first.step, first.status).toLowerCase();
  return ended ? `${formatDays(n)} from ${began} to ${stepName(last.step, last.status).toLowerCase()}` : `${formatDays(n)} since ${began}, by our last check`;
}
