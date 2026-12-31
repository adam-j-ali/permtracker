/**
 * How long a 221(g) lasted, as the people who got one report it: the figures scripts/lib_reported_summary.py hold_view
 * works out and perm_docs keeps under `visa_holds`. This module puts words on them and counts nothing.
 *
 * TWO READINGS, ALWAYS TOGETHER. The middle wait of the people approved leaves out everyone still waiting, so it reads
 * short. The share of everyone approved by each day counts the ones waiting too. Neither is State's figure.
 */
import { HOLD_REASONS, REPORT_CATEGORIES } from "@/lib/consularReport";
import { formatInt, formatShare } from "@/lib/format";
import { plainCountWords } from "@convex/lib/format";

export interface HoldFigures {
  people: number;
  /** How many were approved; null under the floor, so one or two people are never pointed at. */
  approved: number | null;
  /** The middle wait of those approved, in days. */
  approvedMedian: number | null;
  /** The approved waits' average and nine in ten, from the build's floor for them. */
  approvedMean?: number | null;
  approvedP90?: number | null;
  /** The day half of everyone had been approved by, the ones still waiting counted; null when it isn't reached. */
  median: number | null;
  /** The share approved by each day, while enough people were still counted on it. */
  byDay: { day: number; share: number }[];
}

export interface HoldGroup extends HoldFigures {
  id: string;
}

export interface VisaHolds extends HoldFigures {
  asOf: string;
  since: string;
  floor: number;
  /** From the approval to the passport back. */
  passport: { people: number; median: number; mean?: number | null; p90?: number | null } | null;
  groups: { visa: HoldGroup[]; post: HoldGroup[]; reason: HoldGroup[] };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const count = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const countOrNull = (v: unknown) => v === null || count(v);

function isFigures(v: unknown): v is HoldFigures {
  const f = v as HoldFigures | null;
  return (
    !!f &&
    count(f.people) &&
    countOrNull(f.approved) &&
    countOrNull(f.approvedMedian) &&
    countOrNull(f.median) &&
    Array.isArray(f.byDay) &&
    f.byDay.every((d) => count(d?.day) && count(d?.share) && d.share <= 1)
  );
}

/** The stored figures, or null when they're missing a part a page prints. */
export function parseVisaHolds(json: string | null): VisaHolds | null {
  if (!json) return null;
  try {
    const d = JSON.parse(json) as VisaHolds;
    const groups = [d?.groups?.visa, d?.groups?.post, d?.groups?.reason];
    const whole =
      isFigures(d) &&
      DAY.test(d.asOf) &&
      DAY.test(d.since) &&
      count(d.floor) &&
      (d.passport === null || (count(d.passport?.people) && count(d.passport?.median))) &&
      groups.every((g) => Array.isArray(g) && g.every((x) => typeof x?.id === "string" && isFigures(x)));
    return whole ? d : null;
  } catch {
    return null;
  }
}

/** Why people said they got it, in the reader's words. The report form's reasons, and the four people write about. */
const REASON_LABEL: Readonly<Record<string, string>> = {
  ...Object.fromEntries(HOLD_REASONS.map((r) => [r.id, r.label])),
  social: "Social media review",
  employer: "Employer or client check",
  legal: "An arrest or a citation",
  documents: "Asked for documents",
};
export const holdReasonLabel = (id: string): string => REASON_LABEL[id] ?? id;
export const holdVisaLabel = (id: string): string => REPORT_CATEGORIES.find((c) => c.id === id)?.label ?? id;

/** One consulate's own figures, or null when too few people reported it. */
export const holdsAt = (h: VisaHolds | null, post: string): HoldGroup | null => h?.groups.post.find((g) => g.id === post) ?? null;

/** One consulate's figures in words, for its page, the bot and nothing else. */
export function postHoldWords(g: HoldGroup): string {
  const reported = `${formatInt(g.people)} people reported a 221(g) at this consulate`;
  return g.approved === null || g.approvedMedian === null
    ? `${reported}. Too few had been approved when last heard from to give a time.`
    : `${reported}, and ${formatInt(g.approved)} of them were approved. The middle wait of those approved was ${plainCountWords(g.approvedMedian, "day")} from the interview.`;
}

/** For a case held at one consulate: that consulate's own figures, or everyone's where too few reported it there. */
export const caseHoldWords = (h: VisaHolds | null, post: string): string | null => {
  const here = holdsAt(h, post);
  return here ? postHoldWords(here) : h ? holdAnswer(h) : null;
};

/** The answer in one or two sentences, both readings side by side; null when there's nothing to say yet. */
export function holdAnswer(f: HoldFigures): string | null {
  const last = f.byDay.at(-1);
  if (f.approved === null || f.approvedMedian === null || !last) return null;
  return (
    `Half of the people whose visa was approved after a 221(g) had it within ${plainCountWords(f.approvedMedian, "day")} of the interview. ` +
    `Many were still waiting: counting them too, about ${formatShare(last.share)} were approved by day ${last.day}.`
  );
}
