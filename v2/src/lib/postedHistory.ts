/**
 * A form page's line of USCIS's posted processing time, every posting since the first: which rows a reader can pick
 * (each category of the form, and each office USCIS posts it at), which one is drawn first, and the words beside it.
 *
 * The rows are the ones USCIS's newest posting prints a figure for, the same rows the page's bars list. The page draws
 * the first line on the server and ships only that line's postings; another row's line comes from
 * /api/uscis-posted-history when it's picked, worded here too, so the page and the route say a line the same way.
 * Pure: the readers are `getUscisPosted` and `getPostedHistory` (src/lib/db/uscisPosted.ts).
 */

import { monthYear } from "@convex/lib/months";
import { formatAsOf } from "@/lib/dolFormat";
import { postedWords } from "@/lib/postedOffices";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { changeWords, yearChange, type UscisPosted } from "@/lib/uscisPosted";

export interface PostedOffice {
  code: string;
  /** USCIS's own name for the office, or its code. */
  name: string;
}

/** One category of a form, and every office USCIS's newest posting prints a figure for it at. */
export interface PostedChoice {
  form: string;
  subtype: string;
  /** USCIS's own name for the category, or its code. */
  label: string;
  /** By name, so a reader finds their own office in a long list. */
  offices: PostedOffice[];
  /** The office drawn when this category is picked: the busiest where USCIS's office file ranks them, else the first. */
  lead: string;
}

/** One row's line, and the words that say what it is. */
export interface PostedLine {
  form: string;
  subtype: string;
  office: string;
  /** What the line is: "USCIS's posted time for the N-400 at Houston TX, every posting since March 2022". */
  label: string;
  /** The row's name beside its line: "Family-based adjustment applications, Houston TX". */
  name: string;
  /** The newest figure and how it moved over the last year, one sentence. */
  now: string;
  /** [USCIS's posting date, months], oldest first. */
  points: [string, number][];
}

/** A choice's key, as the chooser and the route name it. */
export const choiceKey = (c: { form: string; subtype: string }) => `${c.form}|${c.subtype}`;

/**
 * Every category of these forms that USCIS's newest posting prints a figure for, in the posting's own order, each with
 * its offices. `busiest` is office codes, busiest first (USCIS's quarterly office file for the form, where there is
 * one): the first of them that posts a category is the office drawn for it; without one, the first office USCIS lists.
 */
export function postedChoices(doc: UscisPosted | null, forms: readonly string[], busiest: readonly string[] = []): PostedChoice[] {
  if (!doc) return [];
  const byKey = new Map<string, { form: string; subtype: string; label: string | null; offices: PostedOffice[] }>();
  for (const r of doc.newest) {
    if (!forms.includes(r.form) || r.posted === null) continue;
    const key = choiceKey(r);
    let held = byKey.get(key);
    if (!held) {
      held = { form: r.form, subtype: r.subtype, label: null, offices: [] };
      byKey.set(key, held);
    }
    if (!held.label && r.label) held.label = r.label;
    if (!held.offices.some((o) => o.code === r.office)) held.offices.push({ code: r.office, name: r.officeLabel ?? r.office });
  }
  const rank = new Map(busiest.map((code, i) => [code, i]));
  return [...byKey.values()].map((c) => {
    const ranked = c.offices.filter((o) => rank.has(o.code)).sort((a, b) => rank.get(a.code)! - rank.get(b.code)!);
    return {
      form: c.form,
      subtype: c.subtype,
      label: c.label ?? c.subtype,
      offices: [...c.offices].sort((a, b) => a.name.localeCompare(b.name)),
      lead: (ranked[0] ?? c.offices[0]!).code,
    };
  });
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The row a form page draws first: the row it already leads with where it has one (`prefer`, the work permit or
 * advance parole a pending I-485 waits on), else the category USCIS names the way the page's lead line does (the
 * I-485's "Employment-based adjustment applications"), else the first category USCIS lists.
 */
export function startRow(
  choices: readonly PostedChoice[],
  prefer: { form: string; subtype: string; office: string } | null,
  leadName: string | null | undefined,
): { choice: PostedChoice; office: string } | null {
  const preferred = prefer ? choices.find((c) => c.form === prefer.form && c.subtype === prefer.subtype) : undefined;
  if (preferred && prefer) {
    return { choice: preferred, office: preferred.offices.some((o) => o.code === prefer.office) ? prefer.office : preferred.lead };
  }
  const named = leadName ? choices.find((c) => squash(c.label).startsWith(squash(leadName))) : undefined;
  const choice = named ?? choices[0];
  return choice ? { choice, office: choice.lead } : null;
}

/** "at Houston TX", "at the National Benefits Center", "across all field offices": an office after a figure. */
export function atOffice(name: string): string {
  if (/^all /i.test(name)) return `across ${name.toLowerCase()}`;
  if (/\b(Center|Office)$/.test(name)) return `at the ${name}`;
  return `at ${name}`;
}

/**
 * One row's line and its words. A form with one category is named by its form alone; with several, by its form and
 * USCIS's name for the category. The newest figure is USCIS's own wording where its posting gives one ("2 weeks").
 * Null when the row has no posting.
 */
export function postedLine(
  doc: UscisPosted,
  choices: readonly PostedChoice[],
  choice: PostedChoice,
  office: string,
  points: [string, number][],
): PostedLine | null {
  const first = points[0];
  const last = points[points.length - 1];
  const at = choice.offices.find((o) => o.code === office);
  if (!first || !last || !at) return null;
  const several = choices.length > 1;
  // Commas, not brackets: a category's own name often ends in its code in brackets.
  const what = several ? `${choice.form}s, ${choice.label},` : `the ${choice.form}`;
  const since = monthYear(first[0].slice(0, 7)) ?? first[0];
  const row = doc.newest.find((r) => r.form === choice.form && r.subtype === choice.subtype && r.office === office);
  const figure = row && row.posted === last[1] && doc.published === last[0] ? postedWords(row.postedText, last[1]) : monthsPhrase(last[1]);
  const year = yearChange(points);
  return {
    form: choice.form,
    subtype: choice.subtype,
    office,
    label: `USCIS's posted time for ${what} ${atOffice(at.name)}, every posting since ${since}`,
    name: several ? `${choice.label}, ${at.name}` : `${choice.form}, ${at.name}`,
    now: `USCIS posts ${figure} as of its ${formatAsOf(last[0]) ?? last[0]} posting${year ? `, ${changeWords(year)}` : ""}.`,
    points,
  };
}
