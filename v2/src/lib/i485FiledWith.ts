/**
 * An I-485 answered beside its own kind: filed with an I-130, with an I-140, or on its own. The nightly load tells the
 * sample's apart by the receipt numbers beside each (scripts/lib_i485_filed_with.py) and keeps each kind's months and
 * odds beside the pooled ones. This narrows those documents to one kind, in the same shape, so every reader of the
 * pooled figures reads a kind's unchanged, and tells a case's own kind from its dates. Pure.
 */
import type { OpenOddsDoc } from "@/lib/openOdds";
import { daysBetween } from "@convex/lib/time";
import { wilsonInterval } from "@convex/lib/wilson";
import { SAMPLE_GROUPS, type FormFigure, type GroupFigure, type SampleGroup, type SampleMonthsDoc } from "@convex/lib/sampleMonths";

export const FILED_WITH = ["i130", "i140", "alone"] as const;
export type FiledWith = (typeof FILED_WITH)[number];

/** The kind a reader picks, in a list. */
export const FILED_WITH_CHOICES: Readonly<Record<FiledWith, string>> = { i130: "An I-130", i140: "An I-140", alone: "Nothing, it went on its own" };

/** The words after "I-485s": "filed with an I-130". */
export const FILED_WITH_WORDS: Readonly<Record<FiledWith, string>> = { i130: "filed with an I-130", i140: "filed with an I-140", alone: "filed on their own" };

export const isFiledWith = (v: unknown): v is FiledWith => FILED_WITH.includes(v as FiledWith);

/** The days a case's kind is read from. */
export interface FiledWithDates {
  caseBasis?: string | null;
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i130FilingDate?: string | null;
  i130ReceiptDate?: string | null;
  i140FilingDate?: string | null;
  i140ReceiptDate?: string | null;
}

const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Up to this many days apart, a filing day and a receipt day (or two notices of one package) can still be the same filing. */
const SAME_PACKAGE_DAYS = 30;

/** Whether a petition and the I-485 went in together: yes on the same day, no when well apart, null in between or unknown. */
function together(c: FiledWithDates, petition: "i130" | "i140"): boolean | null {
  const [filed, received] = [day(c[`${petition}FilingDate`]), day(c[`${petition}ReceiptDate`])];
  const [ownFiled, ownReceived] = [day(c.i485FilingDate), day(c.i485ReceiptDate)];
  const [a, b] = filed && ownFiled ? [filed, ownFiled] : received && ownReceived ? [received, ownReceived] : [filed ?? received, ownFiled ?? ownReceived];
  if (!a || !b) return null;
  if (a === b) return true;
  return Math.abs(daysBetween(a, b)) > SAME_PACKAGE_DAYS ? false : null;
}

/**
 * A case's own kind: the petition filed the same day as its I-485 went with it, and one filed well before or after means
 * the I-485 went on its own. Null when the case doesn't say (a day missing, or days too close to tell), never a guess.
 */
export function filedWithOf(c: FiledWithDates): FiledWith | null {
  if (together(c, "i130")) return "i130";
  if (together(c, "i140")) return "i140";
  return together(c, c.caseBasis === "family" ? "i130" : "i140") === false ? "alone" : null;
}

function group(count: number, n: number): GroupFigure {
  const range = wilsonInterval(count, n);
  return { count, estimated: count, share: count / n, low: (range?.lo ?? 0) / 100, high: (range?.hi ?? 100) / 100 };
}

function figureOf([counted, open, approved]: readonly [number, number, number]): FormFigure {
  const counts: Partial<Record<SampleGroup, number>> = { approved, waiting: open, closed: counted - open - approved };
  return {
    counted,
    walked_cases: 0,
    drawn_cases: counted,
    rest_unknown: false,
    rest_share: null,
    groups: Object.fromEntries(SAMPLE_GROUPS.map((g) => [g, group(counts[g] ?? 0, counted)])) as Record<SampleGroup, GroupFigure>,
  };
}

/** The months document holding only one kind's I-485s; null until a load has written the kinds. */
export function sampleOfKind(sample: SampleMonthsDoc | null, kind: FiledWith): SampleMonthsDoc | null {
  const months = sample?.kinds?.["I-485"]?.[kind];
  if (!sample || !months) return null;
  return { as_of: sample.as_of, groups: sample.groups, by_month: Object.fromEntries(Object.entries(months).map(([m, row]) => [m, { "I-485": figureOf(row) }])) };
}

/** The odds document holding only one kind's I-485s; null until a load has written the kinds. */
export function oddsOfKind(odds: OpenOddsDoc | null, kind: FiledWith): OpenOddsDoc | null {
  const rows = odds?.kinds?.["I-485"]?.[kind];
  return odds && rows ? { from: odds.from, to: odds.to, forms: { "I-485": rows } } : null;
}
