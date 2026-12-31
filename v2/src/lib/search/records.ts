/**
 * Lists of records as programs of the master search (Dec 14 2026): employers and law firms as rows, then every other
 * dataset the site holds, each declared once (src/lib/search/recordSets.ts) and read by this one engine.
 *
 * A set is a table and its fields. Each field is text (found by any part of a word), a number (a range), a choice (one
 * value or several) or an entity's page (its slug). The engine reads any one filter, several or none; the search box's
 * words in the set's name fields; any sort, both ways; a page of rows, or counts grouped by any mix of the choices and
 * the numbers' bands; and the same view as a file. The address holds all of it: `programs=<set>`, then the set's own
 * keys, each prefixed by the set's name (`h1b-ranks.state=CA`, `h1b-ranks.by=fy`, `h1b-ranks.sort=lcas-desc`), so no
 * key means anything else to the search.
 *
 * OWNS: a set's part of a search's address, its chips' words, the plan (the WHERE, the GROUP BY and the order: every
 * request value goes in as an argument; only the declared columns and expressions are written into a statement) and
 * the file's columns. A plain module: the page, the route and the tests read it. The reads are src/lib/db/records.ts.
 */

import { normalizeText } from "@/lib/fuzzy";
import { LIKE_ESCAPE, likeContains } from "@/lib/db/like";
import { monthYear, shiftMonth, shortDate } from "@convex/lib/months";
import { NINE_IN_TEN_FLOOR } from "@/lib/stepTimes";

import { RECORD_SETS } from "./recordSets";
import type { Grain } from "./periods";
import { numberOrZero } from "@convex/lib/readValues";

export type FieldKind = "text" | "number" | "date" | "choice" | "page";
/** How a number reads: a count, whole dollars, dollars and cents (an hourly wage), days, a rank, months or a percent. */
export type Unit = "count" | "dollars" | "money" | "days" | "rank" | "months" | "percent";

/**
 * A row's page when the row isn't an entity's, drawn on the server from the row's own values
 * (src/lib/db/records.ts ROW_PAGES): a bulletin's month page, a USCIS form's page, a USCIS office's page, the office or
 * consulate a reported case names, a land
 * border crossing's page.
 */
export type RowPage = "bulletin-month" | "uscis-form" | "uscis-office" | "reported-place" | "border-crossing";

export interface RecordField {
  /** The field's name in the address and the API: lower case letters, digits and underscores. */
  key: string;
  label: string;
  kind: FieldKind;
  /** A column or a fixed expression over the set's table; never anything a request sends. */
  sql: string;
  /** A number: how it reads. */
  unit?: Unit;
  /** A number: added up in a counts view. */
  sum?: boolean;
  /**
   * A number of days read as a wait: a counts view shows each group's middle value and the one 9 in 10 are within, and
   * the answer says both over every match, from MIDDLE_FLOOR rows on. One field a set.
   */
  middle?: boolean;
  /**
   * With `middle`: the choice a wait means something inside of (the step it's the wait of). Waits are read only where
   * one of its values is picked, or, in a counts view, where each row has its own.
   */
  within?: string;
  /** A counts view's words for a row with no value ("Office not said"), where the kind's own don't fit. */
  none?: string;
  /**
   * A number its publisher leaves out of some rows on purpose (a count too small to print): an empty one reads "Not
   * published", and a sum holding one is left empty too, since adding the rest would read the missing count as zero.
   */
  held?: boolean;
  /**
   * With `sum`: a column or expression whose rows are different counts of the same things (the report each is from; a
   * second measure of one backlog). Rows that differ in it are never added up: the sum is left empty unless every row
   * behind it holds one value.
   */
  stock?: string;
  /** A number: the lower bounds it's grouped by, ascending ("1", "2 to 9", "10 to 99", "100 or more"). */
  bands?: readonly number[];
  /** A choice: each value's words, in the order the filter lists them. */
  choices?: Readonly<Record<string, string>>;
  /** A choice: the values it takes, when not only the listed ones (a state code USCIS prints that the list lacks). */
  pattern?: RegExp;
  /** A choice: its values are numbers in the table (a year, a yes or no stored as 1 and 0). */
  numeric?: boolean;
  /** A choice of fiscal years: from this year to the current one. */
  firstYear?: number;
  /** A name the source types in any capitals: a counts view groups it whatever its case, and shows a mixed-case spelling. */
  anyCase?: boolean;
  /** A text filter that reads past hyphens on both sides, so a visa is found however it was typed (H1B, H-1B). */
  dashless?: boolean;
  /** A text field the search box's words are looked for in. */
  words?: boolean;
  /** A text field a counts view can group by (an employer's name over its addresses). */
  group?: boolean;
  /** A page: the condition one page's slug meets, each `?` bound to the slug. */
  match?: string;
  /** Said under the filter. */
  note?: string;
  /** False: found by, never shown (a list of names stored as one text, which reads as code). */
  column?: boolean;
  /** A text field naming entities of another kind than the set's own (a firm's employers): the withheld gate's kind. */
  names?: "employer" | "attorney";
  /** A text field holding a JSON list: each element's name and slug, as JSON paths ("$.name"). */
  list?: { name: string; slug: string };
  /**
   * A choice whose every value is a range of its column, from and up to (`[from, to)`), so an index reads it: the
   * first letter of a slug. Neither a column nor a group.
   */
  ranges?: Readonly<Record<string, readonly [string, string]>>;
  /** A date holding the first day of a month (a bulletin's, a report's): read, shown and picked as months. */
  grain?: "month";
  /**
   * A month's date whose column holds the month alone ("2026-02"), with `grain: "month"`: a filter binds months, so
   * the column's own index reads it, never an expression over every row. "either": days, but the month alone where the
   * source prints no day.
   */
  stored?: "month" | "either";
  /**
   * A text field matched whole, never by a part of a word: its value must match this, and the first group (or the
   * whole match) is what's looked for, so an index on the column reads it (a job's code).
   */
  exact?: RegExp;
  /** What an empty stored value means ("Every job"), where the table writes one for a total. */
  blank?: string;
  /**
   * The order an index gives the field, written alone (a name in its slug's order: never empty, so never empty-last
   * or case-folded), so a big table's list reads a page of rows from the index rather than sorting them all.
   */
  order?: string;
}

export interface RecordSort {
  /** A field's key; in a counts view also "n" (the rows each group holds). */
  key: string;
  dir: "asc" | "desc";
}

/** The finest grain a date is printed to: a whole day, a month, a quarter's last day, or a fiscal year. */
export type Finest = Extract<Grain, "day" | "month" | "quarter" | "fy">;

/**
 * The dates a set's rows can be counted by in time (the bars and the comparison, src/lib/search/recordTime.ts), the
 * first the default. Only a set whose rows are things that happened, or figures that add up across periods, declares
 * one: a stock (cases waiting on a day) or a middle value never adds up, so it has no time view.
 */
export interface RecordTime {
  dates: readonly { field: string; finest: Finest }[];
  /** The sum field the bars show first; without it they count rows. */
  figure?: string;
}

export interface RecordSet {
  /** The set's name in `programs` and its keys' prefix. */
  key: string;
  /** The set's name in the program list and its chip. */
  label: string;
  /** Its rows, one and many ("employer", "employers"). */
  one: string;
  many: string;
  /** The heading it's listed under in the panel's program list. */
  shelf: string;
  /**
   * Its rows are employers or law firms: the name lookup that reaches it, and whose withheld names every read leaves
   * out. None for figures that name no one (a bulletin's cutoffs, USCIS's counts).
   */
  family?: "employer" | "firm";
  /** The table its rows are read from (named when it isn't built yet), or the name of a `from` that holds its own rows. */
  table: string;
  /** Columns its loader adds on its next run: until then a read says the list is being added, never fails. */
  pending?: readonly string[];
  /** Rows that fill few of many columns: the table draws the columns some row on the page fills. */
  sparse?: boolean;
  /**
   * An index its reads need, made by hand on the server (the notes name it): until it exists the list says it's being
   * added and reads nothing, because every read would walk the table.
   */
  index?: string;
  /** Rows read from a fixed subquery over `table` instead of the table itself, written `(SELECT ...) AS name`. */
  from?: string;
  /** A fixed condition every read keeps (`kind = 'employer'`), written as a literal. */
  base?: string;
  /**
   * Rows the publisher lists but leaves out of its own total, as a condition written as a literal. A sum skips them,
   * unless every row behind it is one (the row picked alone, or its own group).
   */
  apart?: string;
  fields: readonly RecordField[];
  /** The field naming a row: its link's words. */
  title: string;
  /** Other fields that name the row's entity (a campus's school): a withheld name in any of them leaves the row out. */
  alsoNamed?: readonly string[];
  /** Each row's entity page: the column holding its slug (selected under its own name), and when it has one. */
  link?: { kind: "employer" | "attorney"; slug: string; linked?: string; mapped?: boolean };
  /**
   * Each row's page when it isn't an entity's: one address for every row, or one drawn from the row's columns (each
   * a field's key) on the server.
   */
  rowLink?: { path: string } | { to: RowPage; cols: readonly string[] };
  /** The column holding the address of the official document a row stands for: the row's name opens it. */
  sourceUrl?: string;
  /** Columns that tell two rows apart, the last order of every read. */
  tie: readonly string[];
  sort: RecordSort;
  /** The fields a phone's card shows under the name. */
  lead: readonly string[];
  /** What a pick of the set starts with. */
  start?: { filters?: Record<string, string[]>; group?: string[]; sort?: RecordSort };
  /**
   * A big table read a few values of one field at a time: at most `max` of `field`'s values, unless a filter in
   * `unless` narrows it by an index; none picked reads `open`, or the newest when there's no `open`. `words` name
   * the values in a sentence ("letter", "letters"; a year field's are fiscal years). A date's `span`: the most months
   * a picked range reads, its newest kept (a whole history read with a word in it walks every row).
   */
  bound?: { field: string; max: number; unless: readonly string[]; open?: string; words?: { one: string; many: string }; span?: number };
  /**
   * A field read at exactly one value, opening on `open` when none is picked (a job's code): with a bound on another
   * field, a huge table's view stays the few rows both its indexes reach. `words` name its values in a sentence.
   */
  pin?: { field: string; open: string; words: { one: string; many: string } };
  time?: RecordTime;
  /** How one page's rows open from its name under the search box (year by year, say). */
  pageView?: { group?: string[]; sort?: RecordSort };
  /**
   * False: a page's rows aren't offered from its name under the search box, because its table has no index on the
   * page's slug and each would walk the whole table (the page filter still works, more slowly).
   */
  lookup?: boolean;
  /** Where the rows come from and what they count, under the rows. */
  source: string;
}

export interface RecordAsk {
  /** The set picked, or none. */
  set: string | null;
  /** The fields each row stands for, in order; none lists the records themselves. */
  group: string[];
  /** Each field's picks, as the address writes them. */
  filters: Record<string, string[]>;
  /** Null: the set's own order. */
  sort: RecordSort | null;
  /** The date field the bars and the comparison count by; left out: the set's first (RecordTime.dates). */
  on?: string;
  /** The figure the bars show: a sum field's key, or "rows"; left out: the set's own. */
  bars?: string;
}

export const EMPTY_RECORDS: RecordAsk = { set: null, group: [], filters: {}, sort: null };

/** The most values one filter takes, as every other filter of the search (query.ts LIST_MAX). */
const VALUES_MAX = 60;
/** The most words one text value or the search box looks for, as the case search (plan.ts MAX_WORDS). */
const MAX_WORDS = 8;
/** The longest text value. */
export const RECORD_TEXT_MAX = 80;
/** The longest whole value (a value in quotes): a name as the source prints it runs longer than words typed to find it. */
export const RECORD_WHOLE_MAX = 200;
/** A whole value of nothing: the rows the field holds no value for (a counts view's "Not said" row). */
export const NONE_VALUE = '""';

/** A text value in double quotes is the whole value, never a part of a word: what's between the quotes, else null. */
export const unquoted = (v: string): string | null => (v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : null);
/** The fewest rows a middle value is read from: the floor of every figure over people's reports. */
export const MIDDLE_FLOOR = 5;
/** The most fields one counts view groups by. */
export const GROUP_MAX = 4;
const CHOICE_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,118}$/;
// eslint-disable-next-line security/detect-unsafe-regex -- anchored and bounded: 12 digits and 4 decimals at most
const NUMBER_RE = /^-?\d{1,12}(?:\.\d{1,4})?$/;

// ── The sets ────────────────────────────────────────────────────────────────

const SETS: ReadonlyMap<string, RecordSet> = new Map(RECORD_SETS.map((s) => [s.key, s]));

export function recordSet(key: string | null | undefined): RecordSet | null {
  return key ? (SETS.get(key) ?? null) : null;
}

/** Every set's name in `programs`: none of them is a DOL program or the courts. */
export const RECORD_SET_KEYS: readonly string[] = RECORD_SETS.map((s) => s.key);

/** The sets under each shelf, shelves and sets in the order they're declared: the panel's program list. */
export const RECORD_SHELVES: readonly { title: string; sets: readonly RecordSet[] }[] = (() => {
  const out = new Map<string, RecordSet[]>();
  for (const s of RECORD_SETS) out.set(s.shelf, [...(out.get(s.shelf) ?? []), s]);
  return [...out].map(([title, sets]) => ({ title, sets }));
})();

export function fieldOf(set: RecordSet, key: string): RecordField | null {
  return set.fields.find((f) => f.key === key) ?? null;
}

/** Fields a row shows as columns: every field but a page's slug and a choice of ranges. */
export const columnsOf = (set: RecordSet): RecordField[] => set.fields.filter((f) => f.kind !== "page" && f.column !== false && !f.ranges);

/** Fields a counts view can group by: the choices (but ranges), the numbers with bands, and the names marked for it. */
export const groupable = (f: RecordField): boolean =>
  (f.kind === "choice" && !f.ranges) || (f.kind === "number" && !!f.bands?.length) || (f.kind === "text" && !!f.group);

/** Every key a set reads from an address: its fields', its grouping's, its order's and its time view's. */
export function recordKeys(set: RecordSet): string[] {
  return [...set.fields.map((f) => `${set.key}.${f.key}`), ...["by", "sort", "on", "bars"].map((k) => `${set.key}.${k}`)];
}

/** A figure the bars can show besides the rows: a sum that adds up across periods (a stock doesn't). */
export const timeFigures = (set: RecordSet): RecordField[] => set.fields.filter((f) => f.kind === "number" && f.sum && !f.stock);

/** A count of rows, as a figure's key. */
export const ROWS_FIGURE = "rows";

/** A choice field's values in the order it lists them, a year field's from its first year to `fy`. */
export function choicesOf(f: RecordField, fy: number): { value: string; label: string }[] {
  if (f.firstYear) {
    const out: { value: string; label: string }[] = [];
    for (let y = fy; y >= f.firstYear; y--) out.push({ value: String(y), label: `FY${y}` });
    return out;
  }
  return Object.entries(f.choices ?? {}).map(([value, label]) => ({ value, label }));
}

// ── The address ─────────────────────────────────────────────────────────────

const words = (s: string): string[] => s.normalize("NFKC").match(/[\p{L}\p{N}]+/gu)?.slice(0, MAX_WORDS) ?? [];

/** A range as the address writes it ("10..500", "10..", "..500"), or one number as both ends. */
function rangeOf(v: string): [string, string] {
  const at = v.indexOf("..");
  return at < 0 ? [v.trim(), v.trim()] : [v.slice(0, at).trim(), v.slice(at + 2).trim()];
}

/** A range's upper end as written: "<365" stops short of 365. */
function upperOf(hi: string): { end: string; under: boolean } {
  return hi.startsWith("<") ? { end: hi.slice(1), under: true } : { end: hi, under: false };
}

/** A day ("2024-06-30"), or a month's or a year's first or last day; null for anything else. */
function dayOf(v: string, end: boolean): string | null {
  // eslint-disable-next-line security/detect-unsafe-regex -- anchored and bounded: fixed digit counts, two optional parts
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(v);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), m[2] ? Number(m[2]) : end ? 12 : 1, m[3] ? Number(m[3]) : null];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12) return null;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const day = d ?? (end ? last : 1);
  if (day < 1 || day > last) return null;
  return `${m[1]}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** One value of a field as the address writes it, or null when it can't be one. */
export function readRecordValue(f: RecordField, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (v === NONE_VALUE) return groupable(f) ? v : null;
  switch (f.kind) {
    case "text": {
      const whole = unquoted(v);
      if (f.exact) {
        const m = f.exact.exec((whole ?? v).slice(0, RECORD_TEXT_MAX));
        return m ? (m[1] ?? m[0]) : null;
      }
      // Kept as written, so it's the value the source holds, spaces and all.
      if (whole !== null) return whole.trim() && whole.length <= RECORD_WHOLE_MAX ? v : null;
      const t = v.replace(/\s+/g, " ").slice(0, RECORD_TEXT_MAX);
      return words(t).length ? t : null;
    }
    case "number": {
      const [lo, upper] = rangeOf(v);
      const { end: hi, under } = upperOf(upper);
      if ((lo && !NUMBER_RE.test(lo)) || (hi && !NUMBER_RE.test(hi)) || (!lo && !hi)) return null;
      // Given backwards: the smaller first.
      if (lo && hi && Number(lo) > Number(hi)) return under ? null : `${hi}..${lo}`;
      if (under) return `${lo}..<${hi}`;
      return lo === hi ? lo : `${lo}..${hi}`;
    }
    case "date": {
      // A day, a month or a year at either end: "2024" from Jan 1 through Dec 31, "2024-06" the whole month.
      const [lo, hi] = rangeOf(v);
      const from = lo ? dayOf(lo, false) : "";
      const to = hi ? dayOf(hi, true) : "";
      if (from === null || to === null || (!from && !to)) return null;
      // Given backwards: the earlier first, each widened to its own end.
      if (from && to && from > to) return `${dayOf(hi, false)}..${dayOf(lo, true)}`;
      return `${from}..${to}`;
    }
    case "choice": {
      const listed = f.choices && Object.keys(f.choices).find((c) => c.toLowerCase() === v.toLowerCase());
      if (listed) return listed;
      if (f.firstYear) return /^\d{4}$/.test(v) && Number(v) >= f.firstYear && Number(v) <= 2100 ? v : null;
      if (f.pattern) return f.pattern.test(v) ? v : f.pattern.test(v.toUpperCase()) ? v.toUpperCase() : null;
      return f.choices ? null : CHOICE_RE.test(v) ? v : null;
    }
    case "page":
      return SLUG_RE.test(v.toLowerCase()) ? v.toLowerCase() : null;
  }
}

/** What a filter of each kind takes, in words. */
export const HINT: Record<FieldKind, string> = {
  text: "a few letters or words",
  number: "a number or a range (like 10..500)",
  date: "a day, a month or a year, or a range of them (like 2024-01..2024-06)",
  choice: "one of its values",
  page: "a page's name in its address",
};

/** A filter's values: text one per key, the rest comma-joined or the key repeated; duplicates dropped. */
function valuesFor(params: URLSearchParams, set: RecordSet, f: RecordField, refused: string[]): string[] {
  const key = `${set.key}.${f.key}`;
  const out: string[] = [];
  for (const raw of params.getAll(key)) {
    // Words may hold a comma, so a text value is taken whole.
    const parts = f.kind === "text" ? [raw] : raw.split(",");
    for (const part of parts.map((s) => s.trim()).filter(Boolean)) {
      const v = readRecordValue(f, part);
      if (v === null) refused.push(`"${part.slice(0, 40)}" isn't ${f.exact ? "a whole code" : HINT[f.kind]} for ${f.label.toLowerCase()}, so it was left out`);
      else if (!out.includes(v)) out.push(v);
    }
  }
  // A number or a date is one range: a second would be read as either, which no one means.
  const ranged = f.kind === "number" || f.kind === "date";
  const max = ranged ? 1 : VALUES_MAX;
  if (out.length > max) {
    refused.push(ranged ? `Only the first range of "${key}" is used` : `Only the first ${max} values of "${key}" are used`);
    return out.slice(0, max);
  }
  return out;
}

/** A counts view's figure beside the count: a field's total, or a wait's middle value and the one 9 in 10 are within. */
export interface Measure {
  /** Its name in a sort and in the address. */
  key: string;
  /** Its name in a row's values. */
  value: string;
  field: RecordField;
  /** Its column's heading. */
  label: string;
  /** Said for a group with too few rows to read it from. */
  thin?: string;
}

/** The field a set's waits are read from, where it has one. */
export const middleOf = (set: RecordSet): RecordField | null => set.fields.find((f) => f.kind === "number" && f.middle) ?? null;

/** Whether the matching rows are all of one kind of wait, so one middle value stands for them. */
function oneWait(mid: RecordField, filters: RecordAsk["filters"]): boolean {
  return !mid.within || filters[mid.within]?.length === 1;
}

/** Every figure a counts view shows beside the count, in order. `ask`: without the waits where they'd mix kinds. */
export function measuresOf(set: RecordSet, ask?: Pick<RecordAsk, "group" | "filters">): Measure[] {
  const field = middleOf(set);
  const mid = field && (!ask || ask.group.includes(field.within ?? "") || oneWait(field, ask.filters)) ? field : null;
  return [
    ...(mid
      ? [
          { key: mid.key, value: `mid_${mid.key}`, field: mid, label: "Middle wait", thin: "Too few" },
          { key: `${mid.key}_p90`, value: `p90_${mid.key}`, field: mid, label: "9 in 10 within", thin: "Too few" },
        ]
      : []),
    ...set.fields.filter((f) => f.kind === "number" && f.sum).map((f) => ({ key: f.key, value: `sum_${f.key}`, field: f, label: `${f.label} (total)` })),
  ];
}

/** A sort a set's view takes: a column in a list of rows; in a counts view a group, "n" or one of its figures. */
export function sortFits(set: RecordSet, ask: Pick<RecordAsk, "group" | "filters">, key: string): boolean {
  if (ask.group.length) return key === "n" || ask.group.includes(key) || measuresOf(set, ask).some((m) => m.key === key);
  return columnsOf(set).some((f) => f.key === key);
}

/**
 * The set's part of an address. `picked`: the set keys `programs` named; a set's own key in the address picks it too.
 * What can't be read is named and left out.
 */
export function readRecordAsk(params: URLSearchParams, picked: readonly string[], refused: string[]): RecordAsk {
  const prefixed = [...new Set([...params.keys()].filter((k) => k.includes(".")).map((k) => k.slice(0, k.indexOf("."))))].filter((p) => recordSet(p));
  const named = [...new Set([...picked, ...prefixed])];
  const set = recordSet(named[0]);
  if (!set) return EMPTY_RECORDS;
  for (const other of named.slice(1)) {
    refused.push(`One list of records at a time: ${set.label} is shown, and ${recordSet(other)!.label} was left out`);
  }
  const filters: Record<string, string[]> = {};
  for (const f of set.fields) {
    const values = valuesFor(params, set, f, refused);
    if (values.length) filters[f.key] = values;
  }
  const group: string[] = [];
  for (const part of (params.get(`${set.key}.by`) ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    const f = fieldOf(set, part);
    if (!f || !groupable(f)) refused.push(`"${part.slice(0, 40)}" isn't something ${set.many} group by`);
    else if (group.length >= GROUP_MAX) refused.push(`${set.label} group by ${GROUP_MAX} fields at most`);
    else if (!group.includes(part)) group.push(part);
  }
  let sort: RecordSort | null = null;
  const sortRaw = (params.get(`${set.key}.sort`) ?? "").trim();
  if (sortRaw) {
    const m = /^([a-z0-9_]+)-(asc|desc)$/.exec(sortRaw);
    if (!m || !sortFits(set, { group, filters }, m[1]!)) refused.push(`"${sortRaw.slice(0, 40)}" isn't an order ${set.many} take${group.length ? " grouped this way" : ""}`);
    else sort = { key: m[1]!, dir: m[2] as "asc" | "desc" };
  }
  const on = readChoice(params.get(`${set.key}.on`), set.time?.dates.map((d) => d.field) ?? [], `a date ${set.many} can be counted by`, refused);
  const bars = readChoice(params.get(`${set.key}.bars`), [ROWS_FIGURE, ...timeFigures(set).map((f) => f.key)], `a figure of ${set.many} the bars show`, refused);
  return { set: set.key, group, filters, sort, ...(on ? { on } : {}), ...(bars ? { bars } : {}) };
}

function readChoice(raw: string | null, allowed: readonly string[], what: string, refused: string[]): string | undefined {
  const v = raw?.trim().toLowerCase();
  if (!v) return undefined;
  if (allowed.includes(v)) return v;
  refused.push(`"${v.slice(0, 40)}" isn't ${what}`);
  return undefined;
}

/** The set's part written into an address: nothing while no set is picked. */
export function writeRecordAsk(ask: RecordAsk, out: URLSearchParams): void {
  const set = recordSet(ask.set);
  if (!set) return;
  for (const f of set.fields) {
    const values = ask.filters[f.key] ?? [];
    if (!values.length) continue;
    if (f.kind === "text") for (const v of values) out.append(`${set.key}.${f.key}`, v);
    else out.set(`${set.key}.${f.key}`, values.join(","));
  }
  if (ask.group.length) out.set(`${set.key}.by`, ask.group.join(","));
  if (ask.sort) out.set(`${set.key}.sort`, `${ask.sort.key}-${ask.sort.dir}`);
  if (ask.on) out.set(`${set.key}.on`, ask.on);
  if (ask.bars) out.set(`${set.key}.bars`, ask.bars);
}

/** A set picked fresh: its starting filters, grouping and order. */
export function startRecords(setKey: string): RecordAsk {
  const set = recordSet(setKey);
  if (!set) return EMPTY_RECORDS;
  return { set: set.key, group: [...(set.start?.group ?? [])], filters: { ...(set.start?.filters ?? {}) }, sort: set.start?.sort ?? null };
}

/** One page's rows in a set, as its name under the search box opens them. */
export function pageRecords(setKey: string, slug: string): RecordAsk {
  const start = startRecords(setKey);
  const set = recordSet(setKey);
  if (!set) return EMPTY_RECORDS;
  return {
    ...start,
    filters: { ...start.filters, page: [slug] },
    group: set.pageView?.group ? [...set.pageView.group] : start.group,
    sort: set.pageView?.sort ?? start.sort,
  };
}

/** The lists an employer's or a law firm's page opens in, in the program list's order: read by an index on the page. */
export function setsForPage(family: "employer" | "firm"): RecordSet[] {
  return RECORD_SETS.filter((s) => s.family === family && s.lookup !== false && s.fields.some((f) => f.kind === "page"));
}

/** The order a view reads in: the asked one when it still fits, else the set's (or the most rows first, grouped). */
export function sortOf(set: RecordSet, ask: Pick<RecordAsk, "group" | "filters" | "sort">): RecordSort {
  if (ask.sort && sortFits(set, ask, ask.sort.key)) return ask.sort;
  return ask.group.length ? { key: "n", dir: "desc" } : set.sort;
}

// ── Words for values ────────────────────────────────────────────────────────

const int = (n: number) => Math.round(n).toLocaleString("en-US");

/** A number in words, by its unit. */
export function numberWords(f: Pick<RecordField, "unit">, n: number): string {
  const plain = Number.isInteger(n) ? int(n) : n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  switch (f.unit) {
    case "dollars":
      return `$${int(n)}`;
    case "money":
      return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case "rank":
      return `#${int(n)}`;
    case "months":
      return `${plain} ${n === 1 ? "month" : "months"}`;
    case "percent":
      return `${plain}%`;
    default:
      return plain;
  }
}

/** A band of a number by its lower bound: "1", "2 to 9", "$50,000 to under $100,000", "1,000 or more". */
export function bandWords(f: RecordField, lower: number | null): string {
  const bands = f.bands ?? [];
  if (lower === null) return bands.length && bands[0]! > 0 ? `Under ${numberWords(f, bands[0]!)} or none` : "None recorded";
  const i = bands.indexOf(lower);
  const next = i >= 0 ? bands[i + 1] : undefined;
  if (next === undefined) return `${numberWords(f, lower)} or more`;
  // A figure with fractions (dollars, months, a percent) runs up to the next band's start, never to one under it.
  if (f.unit === "dollars" || f.unit === "money" || f.unit === "months" || f.unit === "percent") return `${numberWords(f, lower)} to under ${numberWords(f, next)}`;
  return next - 1 === lower ? numberWords(f, lower) : `${numberWords(f, lower)} to ${numberWords(f, next - 1)}`;
}

/** A date in words: "Sep 11, 2026", or "September 2026" for a month. */
const dateWords = (f: RecordField, iso: string): string | null =>
  // A person's report can hold a month alone ("2026-03").
  f.grain === "month" || f.stored === "month" || iso.length === 7 ? monthYear(iso.slice(0, 7)) : shortDate(iso);

/** A row's or a group's value of a field, in words. */
export function valueWords(f: RecordField, v: unknown, grouped = false): string {
  if (v === "" && f.blank) return f.blank;
  if (v === null || v === undefined || v === "") {
    if (grouped && f.kind === "number") return bandWords(f, null);
    if (f.held) return "Not published";
    return (grouped && f.none) || (f.kind === "text" ? "No name given" : "None recorded");
  }
  if (f.kind === "number") return grouped && f.bands?.length ? bandWords(f, Number(v)) : numberWords(f, Number(v));
  if (f.kind === "date") return dateWords(f, String(v)) ?? String(v);
  if (f.kind === "choice") {
    const s = String(v);
    if (f.firstYear) return `FY${s}`;
    return f.choices?.[s] ?? (/^\d{4}-\d{2}$/.test(s) ? (monthYear(s) ?? s) : s);
  }
  return String(v);
}

/** A sum left empty because its rows count the same things more than once (RecordField.stock). */
export const MIXED_REPORTS = "Not added up";

/** A filter value in words, for its chip. */
export function filterWords(set: RecordSet, f: RecordField, v: string): string {
  if (v === NONE_VALUE) return `${f.label}: ${valueWords(f, f.blank ? "" : null, true)}`;
  switch (f.kind) {
    case "text": {
      if (f.exact) return `${f.label}: ${v}`;
      const whole = unquoted(v);
      return whole === null ? `${f.label} has "${v}"` : `${f.label} is ${whole}`;
    }
    case "number": {
      const [lo, upper] = rangeOf(v);
      const { end: hi, under } = upperOf(upper);
      const a = lo ? numberWords(f, Number(lo)) : null;
      const b = hi ? numberWords(f, Number(hi)) : null;
      if (a && b) return under ? `${f.label}: ${a} to under ${b}` : a === b ? `${f.label}: ${a}` : `${f.label}: ${a} to ${b}`;
      return a ? `${f.label}: ${a} or more` : `${f.label}: ${under ? "under" : "up to"} ${b}`;
    }
    case "date": {
      const [lo, hi] = rangeOf(v);
      const a = lo ? dateWords(f, lo) : null;
      const b = hi ? dateWords(f, hi) : null;
      if (a && b) return a === b ? `${f.label}: ${a}` : `${f.label}: ${a} to ${b}`;
      return a ? `${f.label}: from ${a}` : `${f.label}: through ${b}`;
    }
    case "choice":
      return f.firstYear ? `FY${v}` : `${f.label}: ${f.choices?.[v] ?? v}`;
    case "page":
      return `${f.label}: ${v}`;
  }
}

// ── A group's rows ──────────────────────────────────────────────────────────

/** A number's band with a picked range's ends kept inside it, as the address writes it. */
function bandPick(f: RecordField, lower: number | null, picked: string | undefined): string | null {
  const bands = f.bands ?? [];
  if (lower === null && (picked === undefined || picked === NONE_VALUE)) return NONE_VALUE;
  const next = lower === null ? bands[0] : bands[bands.indexOf(lower) + 1];
  // A count is whole, so its band ends on the number before the next; any other figure runs up to the next.
  let hi = next === undefined ? null : f.unit === "count" ? { end: next - 1, under: false } : { end: next, under: true };
  let lo = lower;
  if (picked !== undefined) {
    const [from, upper] = rangeOf(picked);
    const to = upperOf(upper);
    if (from && (lo === null || Number(from) > lo)) lo = Number(from);
    if (to.end && (!hi || Number(to.end) < hi.end || (Number(to.end) === hi.end && to.under))) hi = { end: Number(to.end), under: to.under };
  }
  if (lo === null && !hi) return null;
  if (hi && !hi.under && lo === hi.end) return String(lo);
  return `${lo ?? ""}..${hi ? `${hi.under ? "<" : ""}${hi.end}` : ""}`;
}

/** The filter value that holds exactly the rows of one group's value, or null where the address can't say it. */
function groupPick(f: RecordField, value: string | number | null, picked: string | undefined): string | null {
  if (f.kind === "number") return bandPick(f, value === null ? null : Number(value), picked);
  // A field whose empty value says something ("Every job") has that as its own group, apart from a missing one.
  if (value === null || value === "") return !f.blank || value === "" ? NONE_VALUE : null;
  const s = f.kind === "text" && !f.exact ? `"${value}"` : String(value);
  if (f.kind === "choice" && s.includes(",")) return null;
  return readRecordValue(f, s) === s ? s : null;
}

/**
 * The list of rows a counts view's row counted: the same list and picks, narrowed to each of the row's groups, with
 * nothing grouped and the set's own order. `opened` is what the read itself picked (RecordAnswer.opened). Null where no
 * address holds exactly those rows.
 */
export function groupAsk(set: RecordSet, ask: RecordAsk, opened: RecordAsk["filters"] | undefined, values: RecordRow["values"]): RecordAsk | null {
  const filters = { ...ask.filters, ...opened };
  for (const key of ask.group) {
    const pick = groupPick(fieldOf(set, key)!, values[key] ?? null, filters[key]?.[0]);
    if (pick === null) return null;
    filters[key] = [pick];
  }
  return { ...ask, group: [], filters, sort: null };
}

// ── The plan ────────────────────────────────────────────────────────────────

type Arg = string | number;

export interface RecordPlan {
  /** One page of rows or groups, in the asked order. */
  sql: string;
  args: Arg[];
  /** How many rows or groups match (`n_groups`), the rows behind them (`n`) and each sum over all of them. */
  countSql: string;
  countArgs: Arg[];
  /** What couldn't be read or was narrowed, in words; the rest still reads. */
  refused: string[];
  /** The picks the read set itself (a bound's newest, a pinned code, a range cut to its span), by field. */
  opened: RecordAsk["filters"];
  /** Nothing can match: no read is needed. */
  empty: boolean;
}

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/**
 * "Contains each word": one LIKE per word, every one escaped. A word typed with accents matches the name printed with or
 * without them, since the government's files mostly drop them ("café" finds "Solo Cafe").
 */
function containsAll(sql: string, ws: readonly string[], args: Arg[]): string {
  const has = `${sql} LIKE ? ${LIKE_ESCAPE}`;
  return ws
    .map((w) => {
      const plain = normalizeText(w);
      const spellings = plain && plain !== w.toLowerCase() ? [w, plain] : [w];
      args.push(...spellings.map(likeContains));
      return spellings.length === 1 ? has : `(${has} OR ${has})`;
    })
    .join(" AND ");
}

/** A grouped number's band, by its lower bound, as SQL. */
function bandSql(f: RecordField): string {
  const bands = [...(f.bands ?? [])].reverse();
  return `(CASE ${bands.map((b) => `WHEN ${f.sql} >= ${Number(b)} THEN ${Number(b)}`).join(" ")} ELSE NULL END)`;
}

/** An `anyCase` name with its doubled spaces and stray commas taken off, which sources type too. */
const tidySql = (f: RecordField) => (f.anyCase ? `TRIM(REPLACE(REPLACE(${f.sql}, '  ', ' '), '  ', ' '), ' ,')` : f.sql);

/** What a field's value is grouped as: an empty name is no name, one group with a missing one. */
const groupSql = (f: RecordField) => {
  if (f.kind === "number") return bandSql(f);
  return f.blank || f.numeric || f.firstYear ? tidySql(f) : `NULLIF(${tidySql(f)}, '')`;
};

/** The rows of the group with no value. */
function noneSql(f: RecordField): string {
  if (f.kind === "number") return `(${f.sql} IS NULL OR ${f.sql} < ${Number(f.bands![0])})`;
  return f.blank ? `${tidySql(f)} = ''` : `COALESCE(${tidySql(f)}, '') = ''`;
}

/**
 * A whole value's condition on a column: matched as its group is made (an `anyCase` name whatever its capitals), and on
 * a field nothing is grouped by, whatever its capitals and, where it's `dashless`, its hyphens.
 */
function wholeSql(f: RecordField, value: string, args: Arg[]): string {
  if (f.group) {
    args.push(value);
    return `${tidySql(f)} = ?${f.anyCase ? " COLLATE NOCASE" : ""}`;
  }
  args.push(f.dashless ? value.replaceAll("-", "") : value);
  return `${f.dashless ? `REPLACE(${f.sql}, '-', '')` : f.sql} = ? COLLATE NOCASE`;
}
/** What a group's rows are gathered by. */
const groupBy = (f: RecordField, sql = groupSql(f)) => (f.anyCase ? `${sql} COLLATE NOCASE` : sql);
/** A group's value: for an `anyCase` field, a spelling in mixed case when the group has one. */
const groupValue = (f: RecordField, sql = groupSql(f)) =>
  f.anyCase ? `COALESCE(MAX(CASE WHEN ${sql} <> upper(${sql}) AND ${sql} <> lower(${sql}) THEN ${sql} END), MAX(${sql}))` : sql;

/**
 * The entities withheld at their owners' request, by kind ("attorney" is a firm): every slug and every spelling (lower
 * case, spacing as printed) the read layer's masker knows. The server reads them from its settings and passes them in; a
 * read leaves their rows out of every statement it runs, so rows, totals and counts agree and none says one matched.
 * The case search reads one more (plan.ts whereOf): an employer's own case numbers, which the masker masks whatever the
 * case prints.
 */
export type Hidden = Partial<
  Record<"employer" | "attorney", { slugs: readonly string[]; names: readonly string[]; cases?: readonly string[] }>
>;

/** Each page table that maps a printed spelling's slug to its page, by the page's kind. */
const PAGE_MAP: Record<"employer" | "attorney", string> = { employer: "employer_page_map", attorney: "firm_page_map" };

/** "This slug or this name is none of the hidden ones", with its arguments; null when nothing is hidden. */
function notHidden(slugSql: string | null, nameSql: string, hide: Hidden[keyof Hidden], args: Arg[], mappedKind?: "employer" | "attorney"): string | null {
  if (!hide || (!hide.slugs.length && !hide.names.length)) return null;
  const either: string[] = [];
  if (slugSql && hide.slugs.length) {
    either.push(`COALESCE(${slugSql}, '') IN (${marks(hide.slugs.length)})`);
    args.push(...hide.slugs);
    if (mappedKind) {
      // A printed spelling's own slug, which the nightly map gives to a hidden page.
      either.push(`COALESCE(${slugSql}, '') IN (SELECT source_slug FROM ${PAGE_MAP[mappedKind]} WHERE page_slug IN (${marks(hide.slugs.length)}))`);
      args.push(...hide.slugs);
    }
  }
  if (hide.names.length) {
    either.push(`LOWER(TRIM(COALESCE(${nameSql}, ''))) IN (${marks(hide.names.length)})`);
    args.push(...hide.names);
  }
  return either.length ? `NOT (${either.join(" OR ")})` : null;
}

/** The condition of one field's picks, or null for none. */
function filterSql(f: RecordField, values: readonly string[], args: Arg[], hidden: Hidden): string | null {
  if (!values.length) return null;
  const either = (parts: readonly string[]) => (parts.length ? (parts.length === 1 ? parts[0]! : `(${parts.join(" OR ")})`) : null);
  if (values.includes(NONE_VALUE)) {
    const rest = filterSql(f, values.filter((v) => v !== NONE_VALUE), args, hidden);
    return either([noneSql(f), ...(rest ? [rest] : [])]);
  }
  switch (f.kind) {
    case "text": {
      if (f.list) {
        // A list stored as JSON (a firm's employers): one element must hold every word (or be the whole value) and be
        // none of the hidden.
        const name = `json_extract(j.value, '${f.list.name}')`;
        const slug = `json_extract(j.value, '${f.list.slug}')`;
        const parts = values.flatMap((v) => {
          const whole = unquoted(v);
          const ws = whole === null ? words(v) : [];
          if (whole === null && !ws.length) return [];
          const has = whole === null ? containsAll(name, ws, args) : (args.push(whole), `${name} = ? COLLATE NOCASE`);
          const hide = f.names ? notHidden(slug, name, hidden[f.names], args) : null;
          return [`EXISTS (SELECT 1 FROM json_each(${f.sql}) AS j WHERE ${has}${hide ? ` AND ${hide}` : ""})`];
        });
        return either(parts);
      }
      if (f.exact) {
        // A code matched whole, so the column's index reads it.
        args.push(...values);
        return values.length === 1 ? `${f.sql} = ?` : `${f.sql} IN (${marks(values.length)})`;
      }
      const column = f.dashless ? `REPLACE(${f.sql}, '-', '')` : f.sql;
      const parts = values.flatMap((v) => {
        const whole = unquoted(v);
        if (whole !== null) return [wholeSql(f, whole, args)];
        const ws = words(f.dashless ? v.replaceAll("-", "") : v);
        return ws.length ? [`(${containsAll(column, ws, args)})`] : [];
      });
      return either(parts);
    }
    case "number":
    case "date": {
      // A number's ends bound as numbers, a date's as ISO days (they compare as text in day order), a month's as its
      // month when the column holds the month alone.
      const [lo, upper] = rangeOf(values[0]!);
      const { end: hi, under } = upperOf(upper);
      const as = (s: string) => (f.kind === "number" ? Number(s) : f.stored === "month" ? s.slice(0, 7) : s);
      const parts: string[] = [];
      if (lo) {
        parts.push(`${f.sql} >= ?`);
        // A list some of whose rows give the month alone ("2026-10", stored: "either"): that sorts before the month's
        // first day, so a range opening on a first opens on the month.
        args.push(f.stored === "either" && lo.endsWith("-01") ? lo.slice(0, 7) : as(lo));
      }
      if (hi) {
        parts.push(`${f.sql} ${under ? "<" : "<="} ?`);
        args.push(as(hi));
      }
      return parts.join(" AND ");
    }
    case "choice": {
      if (f.ranges) {
        // Each value its own range of the column, so an index reads it; a value with no range is no row.
        const parts = values.map((v) => {
          const r = f.ranges![v];
          if (!r) return "0";
          args.push(r[0], r[1]);
          return `(${f.sql} >= ? AND ${f.sql} < ?)`;
        });
        return parts.length === 1 ? parts[0]! : `(${parts.join(" OR ")})`;
      }
      args.push(...values.map((v) => (f.numeric ? Number(v) : v)));
      return values.length === 1 ? `${f.sql} = ?` : `${f.sql} IN (${marks(values.length)})`;
    }
    case "page": {
      const holes = (f.match ?? "").split("?").length - 1;
      for (const v of values) for (let i = 0; i < holes; i++) args.push(v);
      return values.length === 1 ? `(${f.match})` : `(${values.map(() => `(${f.match})`).join(" OR ")})`;
    }
  }
}

/**
 * A date range cut to at most `span` months, its newest kept: an open end reads to `newest` (the newest held). The
 * range as the address writes it, unchanged when it fits.
 */
function withinSpan(v: string, newest: number | string | null, span: number): string {
  const [lo, hi] = rangeOf(v);
  const top = hi || (newest === null ? "" : String(newest));
  if (!top) return v;
  const first = shiftMonth(top.slice(0, 7), 1 - span);
  if (lo && lo.slice(0, 7) >= first) return v;
  return `${first}-01..${hi}`;
}

/** A sum over a field's rows, or over its groups' sums: empty when a held field's publisher left one of them out. */
export const sumSql = (f: RecordField, sql: string, counted: string | null = null): string => {
  if (f.held) return `CASE WHEN COUNT(${sql}) = COUNT(*) THEN SUM(${sql}) END`;
  return counted ? `CASE WHEN SUM(${counted}) > 0 THEN SUM(CASE WHEN ${counted} THEN ${sql} END) ELSE SUM(${sql}) END` : `SUM(${sql})`;
};

/** Whether a row belongs in a set's sums (RecordSet.apart); null where every row does. */
export const countedSql = (set: RecordSet): string | null => (set.apart ? `NOT (${set.apart})` : null);

/** A sum as a view reads it: a stock's is empty over rows of two reports (each group's own first and last, `lo`, `hi`). */
const oneReport = (f: RecordField, sum: string, lo: string, hi: string): string => (f.stock ? `CASE WHEN MIN(${lo}) = MAX(${hi}) THEN ${sum} END` : sum);
const sumOf = (set: RecordSet, f: RecordField): string => oneReport(f, sumSql(f, f.sql, countedSql(set)), f.stock ?? "", f.stock ?? "");

/** What a set's statements read from: its table, or its fixed subquery over the table. */
export const sourceOf = (set: RecordSet): string => set.from ?? set.table;

/** Every matching row's groups and wait, with its place among its group's waits and how many hold one. */
function rankedSql(set: RecordSet, groups: readonly RecordField[], mid: RecordField, where: string): string {
  const parts = groups.map((g) => groupBy(g));
  const over = parts.length ? `PARTITION BY ${parts.join(", ")} ` : "";
  return (
    `SELECT ${groups.map((g) => `${groupSql(g)} AS ${g.key}, `).join("")}${mid.sql} AS v, ` +
    `ROW_NUMBER() OVER (${over}ORDER BY ${mid.sql} IS NULL, ${mid.sql}) AS rn, COUNT(${mid.sql}) OVER (${over.trim()}) AS c FROM ${sourceOf(set)} ${where}`
  );
}

/**
 * The middle value and the one 9 in 10 are within, over ranked rows (rankedSql), as every other figure over these
 * waits: the middle of the two middle ones for an even count, and the smallest value at least 90% are at or under.
 */
const middleSql = (mid: RecordField): string =>
  `CASE WHEN MAX(c) >= ${MIDDLE_FLOOR} THEN AVG(CASE WHEN rn IN ((c + 1) / 2, (c + 2) / 2) THEN v END) END AS mid_${mid.key}, ` +
  `CASE WHEN MAX(c) >= ${NINE_IN_TEN_FLOOR} THEN MIN(CASE WHEN rn <= c AND rn >= (9 * c + 9) / 10 THEN v END) END AS p90_${mid.key}`;

/** The conditions a search's set reads under: its filters, its bound, the box's words and the withheld. */
export function whereOfRecords(
  ask: RecordAsk,
  text: string | null,
  newest: number | string | null,
  hidden: Hidden,
): { parts: string[]; args: Arg[]; refused: string[]; opened: RecordAsk["filters"]; empty: boolean } {
  const set = recordSet(ask.set)!;
  const refused: string[] = [];
  const opened: RecordAsk["filters"] = {};
  const parts: string[] = set.base ? [set.base] : [];
  const args: Arg[] = [];
  let empty = false;

  const bound = set.bound;
  const boundField = bound ? fieldOf(set, bound.field)! : null;
  const boundWords = bound?.words ?? (boundField?.firstYear ? { one: "fiscal year", many: "fiscal years" } : { one: "value", many: "values" });
  const one = bound?.max === 1;
  for (const f of set.fields) {
    let values = ask.filters[f.key] ?? [];
    if (bound?.field === f.key && values.length > bound.max) {
      refused.push(
        `${set.label} are read ${one ? `one ${boundWords.one}` : `${bound.max} ${boundWords.many}`} at a time: the first ${one ? "one picked is" : `${bound.max} picked are`} shown`,
      );
      values = values.slice(0, bound.max);
    }
    const pin = set.pin?.field === f.key ? set.pin : null;
    if (pin && values.length > 1) {
      refused.push(`${set.label} are read one ${pin.words.one} at a time: the first one picked is shown`);
      values = values.slice(0, 1);
    } else if (pin && !values.length) {
      values = [pin.open];
      refused.push(`${set.label} are read one ${pin.words.one} at a time, so this shows ${valueWords(f, pin.open)}: pick another under ${f.label}`);
    }
    if (bound?.span && bound.field === f.key && f.kind === "date" && values.length) {
      const within = withinSpan(values[0]!, newest, bound.span);
      if (within !== values[0]) {
        const [lo, hi] = rangeOf(within);
        refused.push(`${set.label} are read ${bound.span} months at a time, so this shows ${valueWords(f, lo)} to ${hi ? valueWords(f, hi) : "the newest"}`);
        values = [within];
      }
    }
    if (values.join() !== (ask.filters[f.key] ?? []).join()) opened[f.key] = values;
    const sql = filterSql(f, values, args, hidden);
    if (sql) parts.push(sql);
  }

  // The bound: a big table is read a few values of one field at a time, unless an indexed filter narrows it. The
  // value it opens on is read through the field's own condition (a letter's range, a day's).
  if (bound && boundField && !(ask.filters[bound.field]?.length) && !bound.unless.some((k) => ask.filters[k]?.length)) {
    const f = boundField;
    if (newest === null) {
      empty = true;
    } else {
      const v = String(newest);
      opened[f.key] = [f.kind === "date" ? `${v}..${v}` : v];
      const sql = filterSql(f, opened[f.key]!, args, hidden);
      if (sql) parts.push(sql);
      const others = bound.unless.map((k) => fieldOf(set, k)?.label.toLowerCase()).filter((s): s is string => !!s);
      const narrow = others.length > 1 ? `${others.slice(0, -1).join(", ")} or ${others[others.length - 1]}` : (others[0] ?? "");
      refused.push(
        f.kind === "date"
          ? `${set.label} open on the newest ${f.label.toLowerCase()}, ${valueWords(f, v)}: pick a range under ${f.label}${narrow ? `, or narrow by ${narrow},` : ""} to read the others`
          : `${set.label} are read ${one ? `one ${boundWords.one}` : `up to ${bound.max} ${boundWords.many}`} at a time, so this shows ${valueWords(f, newest)}: pick ${one ? "another" : "others"} under ${f.label}`,
      );
    }
  }

  // The search box's words: each word is in one of the set's name fields.
  const textFields = set.fields.filter((f) => f.words);
  // A list with no names to look in says so, never every row as though the words matched them.
  if (!textFields.length && words(text ?? "").length)
    refused.push(`${set.label} have no names to search, so the words in the box weren't used: pick a filter instead`);
  for (const word of words(text ?? "")) {
    if (!textFields.length) break;
    const either = textFields.map((f) => containsAll(f.sql, [word], args));
    parts.push(either.length === 1 ? either[0]! : `(${either.join(" OR ")})`);
  }

  // A withheld entity's own rows are in no statement of the view: rows, totals, groups and the file agree. A list
  // with no slug (ICE's names) leaves them out by every spelling.
  if (set.family) {
    const ownKind = set.family === "firm" ? "attorney" : "employer";
    const own = notHidden(set.link?.slug ?? null, fieldOf(set, set.title)!.sql, hidden[ownKind], args, set.link?.mapped ? set.link.kind : undefined);
    if (own) parts.push(own);
    for (const key of set.alsoNamed ?? []) {
      const also = notHidden(null, fieldOf(set, key)!.sql, hidden[ownKind], args);
      if (also) parts.push(also);
    }
  }

  return { parts, args, refused, opened, empty };
}

/**
 * The read for a search's set: its filters, its group and the box's words, one page in its order. `newest` is the
 * value a set read a few values at a time opens on (its bound's `open`, or the newest, read by the caller); `hidden`
 * the withheld entities every statement leaves out. Every value goes in as an argument; the names of columns and
 * tables are the set's declared ones.
 */
export function planRecords(
  ask: RecordAsk,
  text: string | null,
  page: number,
  per: number,
  newest: number | string | null = null,
  hidden: Hidden = {},
): RecordPlan {
  const set = recordSet(ask.set);
  if (!set) throw new Error(`No set is called "${ask.set}"`);
  const { parts, args, refused, opened, empty } = whereOfRecords(ask, text, newest, hidden);
  const where = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
  const sort = sortOf(set, ask);
  const dir = sort.dir.toUpperCase();
  const offset = (Math.max(1, page) - 1) * per;
  const sums = set.fields.filter((f) => f.kind === "number" && f.sum);
  const mid = middleOf(set);

  if (!ask.group.length) {
    // The rows themselves: every column, and the link's slug and whether it has a page.
    const cols = new Map<string, string>();
    for (const f of columnsOf(set)) cols.set(f.key, f.sql);
    if (set.link && !cols.has(set.link.slug)) cols.set(set.link.slug, set.link.slug);
    if (set.link?.linked) cols.set("linked", set.link.linked);
    if (set.sourceUrl) cols.set("source_url", set.sourceUrl);
    const select = [...cols].map(([alias, sql]) => (alias === sql ? sql : `${sql} AS ${alias}`)).join(", ");
    const f = fieldOf(set, sort.key)!;
    const nocase = f.kind === "text" ? " COLLATE NOCASE" : "";
    // An empty value is last whichever way the column is sorted.
    const lead = f.order ? [`${f.order} ${dir}`] : [f.kind === "number" ? `${f.sql} IS NULL` : `COALESCE(${f.sql}, '') = ''`, `${f.sql}${nocase} ${dir}`];
    const order = [...lead, ...set.tie.filter((c) => c !== f.order).map((c) => `${c} ASC`)].join(", ");
    const totals = ["COUNT(*) AS n_groups", "COUNT(*) AS n", ...sums.map((s) => `${sumOf(set, s)} AS sum_${s.key}`)].join(", ");
    const counted = mid
      ? `SELECT COUNT(*) AS n_groups, COUNT(*) AS n, ${middleSql(mid)} FROM (${rankedSql(set, [], mid, where)})`
      : `SELECT ${totals} FROM ${sourceOf(set)} ${where}`;
    return {
      sql: `SELECT ${select} FROM ${sourceOf(set)} ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
      args: [...args, per, offset],
      countSql: counted,
      countArgs: [...args],
      refused,
      opened,
      empty,
    };
  }

  // Counts: one row for each mix of the groups, with the rows it holds and each sum.
  const groups = ask.group.map((k) => fieldOf(set, k)!);
  const keys = groups.map((g) => `${groupValue(g)} AS ${g.key}`).join(", ");
  const stock = sums.find((s) => s.stock)?.stock;
  const measures = [
    "COUNT(*) AS n",
    ...(stock ? [`MIN(${stock}) AS stock_lo`, `MAX(${stock}) AS stock_hi`] : []),
    ...(set.apart ? [`SUM(${countedSql(set)}) AS counted`] : []),
    ...sums.map((s) => `${sumOf(set, s)} AS sum_${s.key}`),
  ].join(", ");
  // Grouped by the expressions themselves: an alias may share a column's name (a band of `total` is `total`).
  const grouped = mid
    ? `SELECT ${groups.map((g) => `${groupValue(g, g.key)} AS ${g.key}`).join(", ")}, COUNT(*) AS n, ${middleSql(mid)} FROM (${rankedSql(set, groups, mid, where)}) GROUP BY ${groups.map((g) => groupBy(g, g.key)).join(", ")}`
    : `SELECT ${keys}, ${measures} FROM ${sourceOf(set)} ${where} GROUP BY ${groups.map((g) => groupBy(g)).join(", ")}`;
  const nocase = (k: string) => (fieldOf(set, k)?.kind === "text" ? " COLLATE NOCASE" : "");
  const primary = sort.key === "n" ? "g.n" : ask.group.includes(sort.key) ? `g.${sort.key}${nocase(sort.key)}` : `g.${measuresOf(set).find((m) => m.key === sort.key)!.value}`;
  const order = [
    // An empty value is last whichever way the column is sorted, and after every named one between equals.
    ask.group.includes(sort.key) ? `COALESCE(g.${sort.key}, '') = ''` : `${primary} IS NULL`,
    `${primary} ${dir}`,
    ...(sort.key === "n" ? [] : ["g.n DESC"]),
    ...groups.flatMap((g) => [`COALESCE(g.${g.key}, '') = ''`, `g.${g.key}${nocase(g.key)} ASC`]),
  ].join(", ");
  const totals = ["COUNT(*) AS n_groups", "SUM(g.n) AS n", ...sums.map((s) => `${oneReport(s, sumSql(s, `g.sum_${s.key}`, set.apart ? "g.counted > 0" : null), "g.stock_lo", "g.stock_hi")} AS sum_${s.key}`)].join(", ");
  return {
    sql: `SELECT g.* FROM (${grouped}) AS g ORDER BY ${order} LIMIT ? OFFSET ?`,
    args: [...args, per, offset],
    // A middle value over every match isn't the groups' put together: it's read from the rows again.
    countSql: mid
      ? `SELECT t.n_groups, w.* FROM (SELECT COUNT(*) AS n_groups FROM (${grouped})) AS t, (SELECT COUNT(*) AS n, ${middleSql(mid)} FROM (${rankedSql(set, [], mid, where)})) AS w`
      : `SELECT ${totals} FROM (${grouped}) AS g`,
    countArgs: mid ? [...args, ...args] : [...args],
    refused,
    opened,
    empty,
  };
}

// ── The answer ──────────────────────────────────────────────────────────────

/** One row or group: each column's value as read, and its page where it has one. */
export interface RecordRow {
  values: Record<string, string | number | null>;
  href?: string;
  /** The official document's own address, off this site (RecordSet.sourceUrl). */
  sourceUrl?: string;
}

export interface RecordAnswer {
  set: string;
  group: string[];
  sort: RecordSort;
  rows: RecordRow[];
  /** How many rows (or groups) match. */
  groups: number;
  /** The records behind them, and each sum over all of them; a held field's or a stock's is absent when it can't be added up. */
  total: {
    n: number;
    sums: Record<string, number>;
    /**
     * A set of waits: the middle one over every match, or null under its floor, and the one 9 in 10 are within, null
     * under ten. Left out
     * where the matches mix kinds of wait (RecordField.within).
     */
    wait?: { middle: number; p90: number | null } | null;
  };
  page: number;
  per: number;
  refused: string[];
  /** The picks the read set itself (RecordPlan.opened). */
  opened?: RecordAsk["filters"];
}

export type RecordReader = (sql: string, args: Arg[]) => Promise<Record<string, unknown>[]>;

/** A value as the wire carries it: libSQL's integers come as strings, so a number field is a number again. */
function cellOf(f: RecordField | null, v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (f && (f.kind === "number" || (f.kind === "choice" && f.numeric))) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return typeof v === "number" ? v : String(v);
}

/** A middle value in whole days (two middle ones can leave a half). */
const whole = (m: Measure, v: string | number | null) => (m.thin && typeof v === "number" ? Math.round(v) : v);

/** One row read back from the plan's columns, without its page (the caller links it). */
export function recordRowOf(set: RecordSet, r: Record<string, unknown>, ask: Pick<RecordAsk, "group" | "filters">): RecordRow {
  const { group } = ask;
  const values: Record<string, string | number | null> = {};
  if (group.length) {
    for (const k of group) values[k] = cellOf(fieldOf(set, k), r[k]);
    values.n = numberOrZero(r.n);
    for (const m of measuresOf(set, ask)) values[m.value] = whole(m, cellOf(m.field, r[m.value]));
  } else {
    for (const f of columnsOf(set)) values[f.key] = cellOf(f, r[f.key]);
    if (set.link) {
      values[set.link.slug] = r[set.link.slug] === null || r[set.link.slug] === undefined ? null : String(r[set.link.slug]);
      if (set.link.linked) values.linked = numberOrZero(r.linked);
    }
  }
  const official = !group.length && set.sourceUrl ? String(r.source_url ?? "") : "";
  return /^https?:\/\//.test(official) ? { values, sourceUrl: official } : { values };
}

/**
 * One page of a search's set, its count and totals, read through `read`. `newest` is the bound field's newest value
 * (null when the set has no bound, or it couldn't be read: then nothing is read and the refusal says why).
 */
export async function readRecordPage(
  ask: RecordAsk,
  text: string | null,
  page: number,
  per: number,
  read: RecordReader,
  newest: number | string | null = null,
  hidden: Hidden = {},
): Promise<RecordAnswer> {
  const set = recordSet(ask.set)!;
  const plan = planRecords(ask, text, page, per, newest, hidden);
  const sort = sortOf(set, ask);
  const base = { set: set.key, group: [...ask.group], sort, page, per, refused: plan.refused, opened: plan.opened };
  if (plan.empty) return { ...base, rows: [], groups: 0, total: { n: 0, sums: {} } };
  const [got, counted] = await Promise.all([read(plan.sql, plan.args), read(plan.countSql, plan.countArgs)]);
  const c = counted[0] ?? {};
  const sums: Record<string, number> = {};
  for (const f of set.fields) if (f.kind === "number" && f.sum && !((f.held || f.stock) && c[`sum_${f.key}`] == null)) sums[f.key] = numberOrZero(c[`sum_${f.key}`]);
  const mid = middleOf(set);
  const at = (k: string) => (mid && c[`${k}_${mid.key}`] != null ? Math.round(numberOrZero(c[`${k}_${mid.key}`])) : null);
  const middle = at("mid");
  const p90 = at("p90");
  const wait = mid && oneWait(mid, ask.filters) ? { wait: middle === null ? null : { middle, p90 } } : {};
  return { ...base, rows: got.map((r) => recordRowOf(set, r, ask)), groups: numberOrZero(c.n_groups), total: { n: numberOrZero(c.n), sums, ...wait } };
}

/** The Download CSV's columns: a list's every column and its page's address, or a counts view's groups and sums. */
export function recordCsv(set: RecordSet, ask: Pick<RecordAsk, "group" | "filters">, origin: string) {
  const { group } = ask;
  if (!group.length) {
    const cols = columnsOf(set);
    return {
      header: [...cols.map((f) => f.label), "Page", ...(set.sourceUrl ? ["Source"] : [])],
      row: (r: RecordRow): (string | number | null)[] => [
        ...cols.map((f) => {
          const v = r.values[f.key];
          if (v === "" && f.blank) return f.blank;
          if (f.held && (v === null || v === undefined)) return valueWords(f, null);
          return f.kind === "choice" && !f.numeric && v !== null && v !== undefined ? (f.choices?.[String(v)] ?? v) : (v ?? null);
        }),
        r.href ? `${origin}${r.href}` : null,
        ...(set.sourceUrl ? [r.sourceUrl ?? null] : []),
      ],
    };
  }
  const groups = group.map((k) => fieldOf(set, k)!);
  const measures = measuresOf(set, ask);
  return {
    header: [...groups.map((g) => g.label), `${set.many.charAt(0).toUpperCase()}${set.many.slice(1)}`, ...measures.map((m) => (m.thin ? `${m.label} (days)` : m.label))],
    row: (r: RecordRow): (string | number | null)[] => [
      ...groups.map((g) => valueWords(g, r.values[g.key], true)),
      r.values.n ?? 0,
      ...measures.map((m) => r.values[m.value] ?? m.thin ?? (m.field.stock ? MIXED_REPORTS : m.field.held ? valueWords(m.field, null) : null)),
    ],
  };
}
