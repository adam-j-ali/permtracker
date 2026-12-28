/**
 * The figures the newer badges print, worked out with the same functions their pages use, so a badge and its page can't
 * print different numbers. Pure: badgeData.ts reads, this shapes.
 */
import { dacaPostedTimes } from "@/lib/caseStepFigures";
import { NVC_STEPS, type NvcReading, type NvcStepKey } from "@/lib/nvcTimes";
import { FORM_PAGES, type FormPage } from "@/lib/uscisForms";
import { KEY_FORMS, leadRow } from "@/lib/uscisKeyForms";
import { isCurrent, postedByCategory, type UscisPosted } from "@/lib/uscisPosted";
import { monthsPhrase, pickFormRow } from "@/lib/uscisQuarterlyShape";

export const MEDIAN_KEYS = ["i140", "i485", "i130", "i765", "i90", "n400"] as const;
export type MedianKey = (typeof MEDIAN_KEYS)[number];

type FormRow = { form: string; title: string; medianMonths: number | null };

/** The forms page's own line for each: the key forms' where it's one of them, else the form page's lead line. */
const keyForm = (form: string, contains?: string) => KEY_FORMS.find((k) => k.form === form && (!contains || k.contains === contains))!;
const lead = (form: string) => (rows: readonly FormRow[]) => leadRow(rows, FORM_PAGES.find((p) => p.form === form)) ?? null;
const picked = (spec: { form: string; contains?: string; equals?: string }) => (rows: readonly FormRow[]) => pickFormRow(rows, spec);

const MEDIAN_LINE: Readonly<Record<MedianKey, (rows: readonly FormRow[]) => FormRow | null>> = {
  i140: picked(keyForm("I-140")),
  i485: picked(keyForm("I-485", "(Employment)")),
  i765: picked(keyForm("I-765")),
  n400: picked(keyForm("N-400")),
  i130: lead("I-130"),
  i90: lead("I-90"),
};

export interface Dated {
  asOf: string;
}

/** Each form's median months in the newest quarter; a line USCIS printed no median for is left out. */
export function medianFigures(quarter: { quarterEnd: string; forms: readonly FormRow[] } | null): Partial<Record<MedianKey, Dated & { months: number }>> {
  const out: Partial<Record<MedianKey, Dated & { months: number }>> = {};
  if (!quarter) return out;
  for (const key of MEDIAN_KEYS) {
    const months = MEDIAN_LINE[key](quarter.forms)?.medianMonths;
    if (typeof months === "number") out[key] = { months, asOf: quarter.quarterEnd };
  }
  return out;
}

/** The forms with no badge of their own above (a median's, or DACA's renewal). */
const OWN_BADGE: ReadonlySet<string> = new Set([...MEDIAN_KEYS, "i821d"]);
export const WAIT_FORMS: readonly FormPage[] = FORM_PAGES.filter((p) => !OWN_BADGE.has(p.slug.replace("-", "")));

export interface FormWait extends Dated {
  value: string;
  from: "posted" | "median";
}

/**
 * How long each of those forms takes, by slug: USCIS's posted time while its posting is current (the shortest to the
 * longest across the form's categories and offices), else the median of the form page's lead line in the newest
 * quarter. A form with neither is left out.
 */
export function formWaits(
  posted: UscisPosted | null,
  quarter: { quarterEnd: string; forms: readonly FormRow[] } | null,
  today: string,
): Partial<Record<string, FormWait>> {
  const out: Partial<Record<string, FormWait>> = {};
  const current = posted && isCurrent(posted, today) ? posted : null;
  for (const page of WAIT_FORMS) {
    const categories = current ? postedByCategory(current, page.form) : [];
    const months = categories.flatMap((c) => (c.min === null || c.max === null ? [] : [c.min, c.max]));
    if (current && months.length > 0) {
      const min = Math.min(...months);
      const max = Math.max(...months);
      out[page.slug] = { value: min === max ? monthsPhrase(min) : `${min} to ${monthsPhrase(max)}`, asOf: current.published, from: "posted" };
      continue;
    }
    const median = quarter ? leadRow(quarter.forms.filter((f) => f.form === page.form), page)?.medianMonths : null;
    if (quarter && typeof median === "number") out[page.slug] = { value: monthsPhrase(median), asOf: quarter.quarterEnd, from: "median" };
  }
  return out;
}

/** The day each of NVC's three steps has reached in its newest week. */
export function nvcFigures(readings: readonly NvcReading[]): Partial<Record<NvcStepKey, Dated & { through: string }>> {
  const newest = readings[0];
  const out: Partial<Record<NvcStepKey, Dated & { through: string }>> = {};
  if (!newest) return out;
  for (const step of NVC_STEPS) {
    const through = step.through(newest);
    if (through) out[step.key] = { through, asOf: newest.asOf };
  }
  return out;
}

/** USCIS's posted time for a DACA renewal, the figure /daca leads with. */
export function dacaFigure(posted: UscisPosted | null, today: string): (Dated & { months: number }) | null {
  const renewal = dacaPostedTimes(posted, today)?.i821d.renewal;
  return renewal ? { months: renewal.min, asOf: renewal.postedOn } : null;
}
