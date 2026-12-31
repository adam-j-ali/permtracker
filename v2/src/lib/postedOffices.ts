/**
 * One row of USCIS's posted times (a form's category) at every office that has posted it: each office's line, oldest
 * first, and which offices post it now.
 *
 * USCIS moves a category from one office to another now and then (O petitions went from the California and Vermont
 * Service Centers to Service Center Operations between its July 28 and September 5, 2025 postings), so an office whose
 * last figure is older than USCIS's newest posting has stopped posting the row: that figure is history, never "now".
 * Pure: the reader is `getPostedReadings` (src/lib/db/uscisPosted.ts).
 *
 * Also the newest posting office by office for a form page whose only figure is the posted time (`postedAtOffices`,
 * `postedLead`). Those sit here, not in uscisPosted.ts, because Convex compiles that file and can't resolve this one's
 * imports.
 */

import { longDate } from "@convex/lib/months";
import type { TrendReading } from "@/lib/figureTrend";
import { monthsLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { formatAsOf } from "@/lib/dolFormat";
import { paperOffice, type PaperTime, type PostedCategory, type UscisPosted } from "@/lib/uscisPosted";
import { andWords } from "@convex/lib/format";

/** One posting of the row at one office, as `uscis_posted_times` holds it. */
export interface PostedReading {
  office: string;
  /** USCIS's own name for the office, where its labels give one. */
  officeLabel: string | null;
  /** USCIS's posting date (ISO). */
  published: string;
  /** Months, the figure USCIS's page prints; null where it prints a note instead. */
  months: number | null;
  /** That figure as USCIS wrote it ("16 Months", "5 Weeks"). */
  postedText: string | null;
  /** The receipt date before which a case may ask USCIS about itself (ISO). */
  requestDate: string | null;
}

export interface OfficeLine {
  office: string;
  /** USCIS's name for the office, or its code. */
  name: string;
  /** [posting date, months], oldest first: every posting that printed a figure. */
  points: [string, number][];
  first: { published: string; months: number; text: string };
  /** The newest posting that printed a figure. */
  last: { published: string; months: number; text: string; requestDate: string | null };
  /** Whether that newest figure is in USCIS's newest posting. */
  current: boolean;
}

export interface OfficeTimes {
  /** USCIS's newest posting date. */
  published: string;
  /** The first posting any office printed a figure in. */
  since: string;
  /** The offices posting the row now, slowest first. */
  now: OfficeLine[];
  /** The offices that posted it before and don't now, the most recent first. */
  ended: OfficeLine[];
}

// eslint-disable-next-line security/detect-unsafe-regex -- one optional decimal group, anchored at both ends: linear
const FIGURE = /^(\d+(?:\.\d+)?)\s+(months?|weeks?|days?)$/i;

/** USCIS's figure as a sentence says it ("16 months", "5 weeks"), or the months where its words aren't a figure. */
export function postedWords(text: string | null, months: number): string {
  const m = text ? FIGURE.exec(text.trim()) : null;
  return m ? `${m[1]} ${m[2]!.toLowerCase()}` : monthsPhrase(months);
}

/** A posted row's figure in a table: USCIS's own words, or its note where it prints no figure. */
export const postedFigure = (row: { posted: number | null; postedText: string | null }) =>
  row.posted === null ? (row.postedText ?? "No figure posted") : postedWords(row.postedText, row.posted);

/**
 * Each office's line, split into the offices posting now and those that stopped. `newest` is USCIS's newest posting
 * of any form; without it, the rows' own newest posting stands in. Null when no posting printed a figure.
 */
export function officeTimes(readings: readonly PostedReading[], newest: string | null | undefined): OfficeTimes | null {
  const byOffice = new Map<string, PostedReading[]>();
  for (const r of readings) {
    if (r.months === null) continue;
    const held = byOffice.get(r.office);
    if (held) held.push(r);
    else byOffice.set(r.office, [r]);
  }
  if (byOffice.size === 0) return null;
  const lines = [...byOffice.entries()].map(([office, rows]) => {
    const sorted = [...rows].sort((a, b) => a.published.localeCompare(b.published));
    const head = sorted[0]!;
    const tail = sorted[sorted.length - 1]!;
    return {
      office,
      name: sorted.find((x) => x.officeLabel)?.officeLabel ?? office,
      points: sorted.map((x): [string, number] => [x.published, x.months as number]),
      first: { published: head.published, months: head.months as number, text: postedWords(head.postedText, head.months as number) },
      last: {
        published: tail.published,
        months: tail.months as number,
        text: postedWords(tail.postedText, tail.months as number),
        requestDate: tail.requestDate,
      },
    };
  });
  // Not `.at(-1)`: Convex's typecheck reads this file too (convex/tsconfig.json's lib is ES2021).
  const lastDays = lines.map((l) => l.last.published).sort();
  const rowsNewest = lastDays[lastDays.length - 1]!;
  const published = newest ?? rowsNewest;
  const since = lines.map((l) => l.first.published).sort()[0]!;
  const all: OfficeLine[] = lines.map((l) => ({ ...l, current: l.last.published === published }));
  const byName = (a: OfficeLine, b: OfficeLine) => a.name.localeCompare(b.name);
  return {
    published,
    since,
    now: all.filter((l) => l.current).sort((a, b) => b.last.months - a.last.months || byName(a, b)),
    ended: all.filter((l) => !l.current).sort((a, b) => b.last.published.localeCompare(a.last.published) || byName(a, b)),
  };
}

/**
 * The newest figure against the line's first, for a chip under it: "up from 7 months on September 5, 2025". USCIS posts on
 * irregular days, so the chip names the day rather than a span of months. A longer wait is bad for the person waiting.
 */
export function sinceFirst(line: OfficeLine): TrendReading | null {
  if (line.points.length < 2) return null;
  const { first, last } = line;
  const dir = last.months > first.months ? "up" : last.months < first.months ? "down" : "level";
  return {
    text: `${dir === "level" ? "the same" : `${dir} from ${first.text}`} on ${longDate(first.published) ?? first.published}`,
    dir,
    tone: dir === "up" ? "bad" : dir === "down" ? "good" : "neutral",
  };
}

/** The offices posting now as one figure: "16 months", or "9.5 to 16 months" across several. */
export function postedRange(now: readonly OfficeLine[]): string {
  if (now.length === 1) return now[0]!.last.text;
  const months = now.map((l) => l.last.months);
  const lo = Math.min(...months);
  const hi = Math.max(...months);
  return lo === hi ? monthsPhrase(hi) : `${monthsLabel(lo)} to ${monthsPhrase(hi)}`;
}

export interface OfficeMove {
  /** The first posting under the office that posts now. */
  since: string;
  under: string;
  /** The last posting of the offices that stopped. */
  until: string;
  /** "the California Service Center and the Vermont Service Center". */
  centers: string;
  /** More than one office handed it over. */
  several: boolean;
}

/**
 * When the offices that stopped posting the row handed it to the one that posts now: only when one office posts now
 * and its first posting came after the others' last, so the two never overlapped.
 */
export function officeMove(times: OfficeTimes | null): OfficeMove | null {
  const only = times?.now.length === 1 ? times.now[0]! : null;
  // Not `.at(-1)`: Convex's typecheck reads this file too (convex/tsconfig.json's lib is ES2021).
  const endedDays = times?.ended.map((l) => l.last.published).sort() ?? [];
  const until = endedDays[endedDays.length - 1];
  if (!only || !times || !until || only.first.published <= until) return null;
  return {
    since: only.first.published,
    under: only.name,
    until,
    centers: andWords([...times.ended].sort((a, b) => a.name.localeCompare(b.name)).map((l) => `the ${l.name}`)),
    several: times.ended.length > 1,
  };
}

/** One row of USCIS's newest posting, one office's figure for one category, as a form page lists it. */
export interface PostedAtOffice {
  form: string;
  subtype: string;
  /** USCIS's own name for the category, or its code where the posting gave none. */
  label: string;
  /** USCIS's own name for the office, or its code. */
  office: string;
  months: number | null;
  /** The figure as USCIS prints it, said in a sentence ("2 weeks", "43.5 months"); its note where it prints no figure. */
  text: string | null;
  requestDate: string | null;
}

/**
 * Every row of USCIS's newest posting for these forms, office by office, in the posting's own order. A form with no
 * quarterly median shows each office's own figure, since that figure is the whole answer.
 */
export function postedAtOffices(doc: UscisPosted | null, forms: readonly string[]): PostedAtOffice[] {
  if (!doc) return [];
  return forms.flatMap((form) =>
    doc.newest
      .filter((r) => r.form === form)
      .map((r) => ({
        form,
        subtype: r.subtype,
        label: r.label ?? r.subtype,
        office: r.officeLabel ?? r.office,
        months: r.posted,
        text: r.posted === null ? r.postedText : postedWords(r.postedText, r.posted),
        requestDate: r.requestDate,
      })),
  );
}

const withFigures = (rows: readonly PostedAtOffice[]) =>
  rows.filter((r): r is PostedAtOffice & { months: number; text: string } => r.months !== null && r.text !== null);

/**
 * The quickest and the slowest figure among these rows in USCIS's words ("2 months", "2.5 to 22.5 months", "2 weeks to
 * 79.5 months"), and whether they differ. Null when none carries a figure.
 */
export function postedSpan(rows: readonly PostedAtOffice[]): { text: string; range: boolean; slowest: number } | null {
  const figures = withFigures(rows);
  if (figures.length === 0) return null;
  const lo = figures.reduce((a, b) => (b.months < a.months ? b : a));
  const hi = figures.reduce((a, b) => (b.months > a.months ? b : a));
  if (lo.months === hi.months) return { text: hi.text, range: false, slowest: hi.months };
  const months = / months$/;
  const from = months.test(lo.text) && months.test(hi.text) ? lo.text.replace(months, "") : lo.text;
  return { text: `${from} to ${hi.text}`, range: true, slowest: hi.months };
}

/**
 * A form page's opening line when USCIS's posted time is its only figure: "USCIS decided 8 in 10 I-407s within
 * 2 months, its December 9, 2026 posting says." Across several categories or offices it gives the range and says by
 * what. Null when no row of the form carries a figure, so the page never opens on a blank or a zero.
 */
export function postedLead(form: string, rows: readonly PostedAtOffice[], published: string): string | null {
  const mine = rows.filter((r) => r.form === form);
  const span = postedSpan(mine);
  if (!span) return null;
  const figures = withFigures(mine);
  const categories = new Set(figures.map((r) => r.subtype)).size;
  const offices = new Set(figures.map((r) => r.office)).size;
  const by = !span.range ? "" : categories > 1 && offices > 1 ? ", by category and office" : categories > 1 ? ", by category" : ", by office";
  return `USCIS decided 8 in 10 ${form}s within ${span.text}${by}, its ${formatAsOf(published) ?? published} posting says.`;
}

/** SCOPS and the five service centers, as USCIS's postings code them. */
export const CENTER_CODES: readonly string[] = ["SCD", "CSC", "ESC", "NSC", "SSC", "YSC"];

/** Every row of USCIS's newest posting at SCOPS or a service center, form by form (numbers in a name read as numbers). */
export function postedAtCenters(doc: UscisPosted | null): PostedAtOffice[] {
  if (!doc) return [];
  const forms = [...new Set(doc.newest.filter((r) => CENTER_CODES.includes(r.office)).map((r) => r.form))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const centerRows = { ...doc, newest: doc.newest.filter((r) => CENTER_CODES.includes(r.office)) };
  return postedAtOffices(centerRows, forms);
}

/** One category's posted months as its bar says them: one figure, or the quickest and the slowest office's. */
export function postedCategoryWords(c: PostedCategory): string {
  if (c.min === null || c.max === null) return "";
  return c.min === c.max ? monthsPhrase(c.max) : `${monthsLabel(c.min)} to ${monthsPhrase(c.max)}`;
}

/** The I-765 and I-131 pages each lead with the one row a pending I-485 waits on; other forms have none. */
export function keyRow(form: string, ead: PaperTime | null, ap: PaperTime | null) {
  if (form === "I-765" && ead) return { time: ead, what: "a work permit based on a pending I-485 (category (c)(9))", at: paperOffice("ead", ead) };
  if (form === "I-131" && ap) return { time: ap, what: "advance parole", at: paperOffice("ap", ap) };
  return null;
}
