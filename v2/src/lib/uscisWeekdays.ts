/**
 * USCIS decisions by weekday, from the sample ('uscis_sample_weekdays', scripts/ingest_uscis_sample.py
 * write_weekdays): whole settled weeks, federal holidays left out. An average day is the count over the days counted.
 */
export interface WeekdaysDoc {
  from: string;
  to: string;
  /** Monday first: how many of each weekday were counted. */
  days: number[];
  holidays: string[];
  /** Each form's [approved, denied] by weekday, Monday first; "" is every form together. */
  forms: Record<string, [number, number][]>;
}

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Fewer whole weeks than this and one odd Thursday is the figure. */
export const MIN_WEEKS = 3;

export interface WeekdayBar {
  name: (typeof NAMES)[number];
  days: number;
  approved: number;
  denied: number;
  /** Decisions on an average such day. */
  average: number;
}

/** The seven bars for a form (null for every form), or null when the doc doesn't hold it. */
export function weekdayBars(doc: WeekdaysDoc | null, form: string | null): WeekdayBar[] | null {
  const counts = doc?.forms[form ?? ""];
  if (!doc || !counts || counts.length !== 7 || Math.max(...doc.days) < MIN_WEEKS) return null;
  return NAMES.map((name, i) => {
    const [approved, denied] = counts[i]!;
    const days = doc.days[i] ?? 0;
    return { name, days, approved, denied, average: days > 0 ? Math.round((approved + denied) / days) : 0 };
  });
}

/** The answer in a sentence: the busiest weekday and the quietest. */
export function weekdaySentence(bars: readonly WeekdayBar[]): string {
  const seen = bars.filter((b) => b.days > 0).sort((a, b) => b.average - a.average);
  const [top, low] = [seen[0], seen[seen.length - 1]];
  if (!top || !low || top.average === low.average) return "";
  const n = (x: number) => x.toLocaleString("en-US");
  return `${top.name} was the busiest: about ${n(top.average)} decisions on an average one. ${low.name} was the quietest, at about ${n(low.average)}.`;
}
