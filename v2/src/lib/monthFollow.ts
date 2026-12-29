import { followableConsulateMonths, followableMonths, isMonthForm } from "@convex/lib/monthAlerts";
import { longDate, monthYear } from "@convex/lib/months";
import { formReached, MONTH_FLOOR, monthProgress, type SampleMonthsDoc } from "@convex/lib/sampleMonths";
import { formatWholeShare } from "@/lib/format";
import { formMonthPath } from "@/lib/uscisMonthShare";

/**
 * What the month pickers offer and answer (MonthFollowForm): the months a person may follow, where the agency is, and
 * how much of each month is decided. Made on the server from the figures the page already read, so picking a month
 * answers at once.
 */
export interface MonthFollowChoice {
  form: string;
  /** The form as people say it ("I-765, work permit"). */
  name: string;
  /** The months it may be followed for, newest first, "YYYY-MM". */
  months: readonly string[];
  /** The month the agency has reached, "YYYY-MM", and the sentence that says so with its source and day. */
  at: string | null;
  standing: string | null;
  /** Each month's decided share, already in words ("9%"); a month with too few cases to say is left out. */
  decided?: Readonly<Record<string, string>>;
  /** A decided month's own page, with "{month}" in it. */
  monthHref?: string;
}

const by = (source: string, day: string | null) => `by ${source}${longDate(day) ? ` of ${longDate(day)}` : ""}`;

/** Each ended month's decided share in words ("9%"), newest `n` months; a month with too few cases to say is left out. */
export function decidedShares(doc: SampleMonthsDoc, form: string, n = Number.POSITIVE_INFINITY): Map<string, string> {
  return new Map(monthProgress(doc, form, n).filter((m) => m.counted >= MONTH_FLOOR).map((m) => [m.month, formatWholeShare(1 - m.open)]));
}

/** One form's choice from the sample's months; null for a form nobody can follow, or one with no month left to wait for. */
export function formFollow(doc: SampleMonthsDoc, form: string, name: string = form): MonthFollowChoice | null {
  if (!isMonthForm(form)) return null;
  const months = followableMonths(doc, form);
  if (months.length === 0) return null;
  const at = formReached(doc, form)?.reached.month ?? null;
  const shares = decidedShares(doc, form);
  return {
    form,
    name,
    months,
    at,
    standing: at ? `USCIS has reached ${monthYear(at)}, ${by("our sample", doc.as_of)}.` : null,
    decided: Object.fromEntries(months.flatMap((m) => (shares.has(m) ? [[m, shares.get(m)!]] : []))),
    monthHref: formMonthPath(form.toLowerCase(), "{month}"),
  };
}

/** One kind of case at a consulate, from the month State's table shows there; null when there's nothing to wait for. */
export function consulateFollow(key: string, name: string, reached: string | null, asOf: string | null, thisMonth: string): MonthFollowChoice | null {
  const months = followableConsulateMonths(reached, thisMonth);
  if (!reached || months.length === 0) return null;
  return { form: key, name, months, at: reached, standing: `NVC is on ${monthYear(reached)} here, ${by("State's table", asOf)}.` };
}
