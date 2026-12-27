/**
 * The immigration courts as a program of the master search (Dec 14 2026): every decision of the last ten fiscal years
 * from EOIR's monthly case file, counted by each combination of the year, the court, the judge, the outcome, in
 * absentia, representation, custody, the case type and the nationality (scripts/ingest_eoir_courts.py, THE DECISION
 * COUNTS), grouped by any of those, filtered by any of them alone or together, sorted by any column, a page at a time.
 *
 * OWNS: the courts' part of a search's address (picked as the program "courts" in `programs`, then its own keys), its
 * chips, the words for every value, the plan that reads the counts (which copy of the counts, the WHERE, the GROUP BY
 * and the order; every request value goes in as an argument and only fixed names are written into a statement), and
 * each answer row's shares. A plain module: the page, the route and the tests read it.
 *
 * SHARES ARE OVER EVERY OUTCOME, as the judge pages count them (src/lib/eoirJudges.ts judgeShares): removal orders,
 * relief or protection, voluntary departure, terminations and removal orders in absentia, each over the decisions
 * EOIR's outcome table sorts (removal, deportation and exclusion cases). The represented share is EOIR's own measure
 * (the court pages'): those decisions, leaving out in absentia orders and terminations. Under MIN_SHARE_DECISIONS no
 * share is given, only the counts.
 */

import { hasEveryWord } from "@/lib/fuzzy";
import { OUTCOMES, courtTitle, type OutcomeKey } from "@/lib/eoirCourts";
import { judgeName, MIN_SHARE_DECISIONS } from "@/lib/eoirJudges";

/** The value of `programs` that picks the courts. */
export const COURTS_PROGRAM = "courts";

/** Every dimension a decision is counted by, in the counts table's column order. */
export const COURT_DIMS = ["fy", "court", "judge", "outcome", "absentia", "represented", "custody", "case_type", "nationality"] as const;
export type CourtDim = (typeof COURT_DIMS)[number];

/** The dimensions whose values have names (EOIR's lookups), found by a part of the name. */
export const NAME_DIMS = ["court", "judge", "nationality", "case_type", "custody"] as const;
export type NameDim = (typeof NAME_DIMS)[number];

export const COURT_DIM_LABEL: Record<CourtDim, string> = {
  fy: "Fiscal year",
  court: "Court",
  judge: "Judge",
  outcome: "Outcome",
  absentia: "In absentia",
  represented: "Representation",
  custody: "Custody",
  case_type: "Case type",
  nationality: "Nationality",
};

/** Each dimension's key in the address; the courts' own, so none means anything else to the search. */
export const COURT_PARAM: Record<CourtDim, string> = {
  fy: "court_fy",
  court: "court",
  judge: "judge",
  outcome: "court_outcome",
  absentia: "in_absentia",
  represented: "represented",
  custody: "custody",
  case_type: "case_type",
  nationality: "nationality",
};
export const GROUP_PARAM = "group_by";
export const COURT_SORT_PARAM = "court_sort";
/** The cases listed one by one: which ones, the days (one key for a whole year, month or day, or both ends), the order. */
export const CASES_PARAM = "court_cases";
export const CASE_DAYS_PARAM = "court_days";
export const CASE_SORT_PARAM = "case_sort";
/** Every key the courts read from an address. */
export const COURT_KEYS: readonly string[] = [
  ...Object.values(COURT_PARAM),
  GROUP_PARAM,
  COURT_SORT_PARAM,
  CASES_PARAM,
  CASE_DAYS_PARAM,
  `${CASE_DAYS_PARAM}_from`,
  `${CASE_DAYS_PARAM}_to`,
  CASE_SORT_PARAM,
];

/** A decision in a case type EOIR's outcome table doesn't sort (a credible fear review): the loader's NO_OUTCOME. */
export const NO_OUTCOME = "none";
export const OUTCOME_VALUES = [...OUTCOMES.map((o) => o.key), NO_OUTCOME] as const;
export type OutcomeValue = OutcomeKey | typeof NO_OUTCOME;

/** What a row can be sorted by besides its own groups: the count and each share. */
export const COURT_MEASURES = ["decisions", "removed", "relief_or_protection", "voluntary_departure", "terminated", "in_absentia", "represented_share"] as const;
export type CourtMeasure = (typeof COURT_MEASURES)[number];
export type CourtSortKey = CourtDim | CourtMeasure;

export const MEASURE_LABEL: Record<CourtMeasure, string> = {
  decisions: "Decisions",
  removed: "Ordered removed",
  relief_or_protection: "Relief or protection",
  voluntary_departure: "Voluntary departure",
  terminated: "Terminated or dismissed",
  in_absentia: "Removed in absentia",
  represented_share: "Represented",
};

export interface CourtSort {
  key: CourtSortKey;
  dir: "asc" | "desc";
}

export const DEFAULT_COURT_SORT: CourtSort = { key: "decisions", dir: "desc" };

/** The cases one by one (src/lib/search/courtCases.ts): the ones a judge decided, or the ones still waiting. */
export const CASE_KINDS = ["decided", "waiting"] as const;
export type CaseKind = (typeof CASE_KINDS)[number];

/** What a case row shows, in order; every one sorts. */
const EVERY_CASE = ["court", "judge", "nationality", "represented", "custody", "case_type", "received"] as const;
export type CaseColumn = (typeof EVERY_CASE)[number] | "decided" | "hearing" | "outcome";
export const CASE_COLUMNS: Record<CaseKind, readonly CaseColumn[]> = {
  decided: ["decided", "outcome", ...EVERY_CASE, "hearing"],
  waiting: ["hearing", ...EVERY_CASE],
};

export interface CaseSort {
  key: CaseColumn;
  dir: "asc" | "desc";
}

/** The newest decision first, or the soonest hearing. */
export const FIRST_CASE_SORT: Record<CaseKind, CaseSort> = {
  decided: { key: "decided", dir: "desc" },
  waiting: { key: "hearing", dir: "asc" },
};

/** The filters that describe a decision, so they narrow no waiting case. */
export const DECISION_DIMS = ["fy", "outcome", "absentia"] as const satisfies readonly CourtDim[];

export interface CasesAsk {
  /** Which cases are listed; none while the decisions are counted instead. */
  kind: CaseKind | null;
  /** The days they fall on: the decision's, or the hearing's for a waiting case. */
  from: string | null;
  to: string | null;
  /** Null for the kind's own order. */
  sort: CaseSort | null;
}

export const NO_CASES: CasesAsk = { kind: null, from: null, to: null, sort: null };

export interface CourtAsk {
  /** The courts are picked (`programs=courts`). */
  on: boolean;
  /** The dimensions each row stands for, in the table's column order as picked; none is one row for every match. */
  group: CourtDim[];
  /**
   * Each dimension's picks: any of them. A code as EOIR writes it ("MIA", "RMV"), "-" for a decision with none
   * recorded, "~words" for every value whose name holds the words; a year ("2026"); yes or no; an outcome's key.
   */
  filters: Record<CourtDim, string[]>;
  sort: CourtSort;
  /** The cases listed under the same filters, in place of the counts. */
  cases: CasesAsk;
}

const noFilters = (): Record<CourtDim, string[]> => Object.fromEntries(COURT_DIMS.map((d) => [d, []])) as unknown as Record<CourtDim, string[]>;

export const EMPTY_COURT: CourtAsk = { on: false, group: [], filters: noFilters(), sort: DEFAULT_COURT_SORT, cases: NO_CASES };

/** The most values one filter takes, as every other filter of the search (query.ts LIST_MAX). */
const VALUES_MAX = 60;
/** The longest part of a name one value looks for. */
const WORDS_MAX = 60;
const CODE_RE = /^[A-Za-z0-9?]{1,10}$/;
/** EOIR's ten years: the counts never hold a year outside these. */
const FY_MIN = 1990;
const FY_MAX = 2100;

/** One value of `dim` as the address writes it, or null when it can't be one. */
export function readCourtValue(dim: CourtDim, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  switch (dim) {
    case "fy": {
      const m = /^(?:FY)?(\d{4})$/i.exec(v);
      return m && Number(m[1]) >= FY_MIN && Number(m[1]) <= FY_MAX ? m[1]! : null;
    }
    case "outcome":
      return (OUTCOME_VALUES as readonly string[]).includes(v.toLowerCase()) ? v.toLowerCase() : null;
    case "absentia":
    case "represented":
      return v.toLowerCase() === "yes" || v.toLowerCase() === "no" ? v.toLowerCase() : null;
    default: {
      if (v === "-") return v;
      if (v.startsWith("~")) {
        const words = v.slice(1).trim().slice(0, WORDS_MAX);
        return words ? `~${words}` : null;
      }
      return CODE_RE.test(v) ? v.toUpperCase() : null;
    }
  }
}

const VALUE_HINT: Record<CourtDim, string> = {
  fy: "a fiscal year (like 2026)",
  court: "a court code (like MIA) or ~ and part of a court's name",
  judge: "a judge code or ~ and part of a judge's name",
  outcome: `an outcome (${OUTCOME_VALUES.join(", ")})`,
  absentia: "yes or no",
  represented: "yes or no",
  custody: "a custody code (D, R or N) or ~ and part of its name",
  case_type: "a case type code (like RMV) or ~ and part of its name",
  nationality: "a nationality code or ~ and part of a country's name",
};

/** A filter's values: comma-joined or the key repeated, each read by readCourtValue, duplicates dropped. */
function valuesFor(params: URLSearchParams, dim: CourtDim, refused: string[]): string[] {
  const out: string[] = [];
  for (const raw of params.getAll(COURT_PARAM[dim])) {
    // A name's words may hold a comma only inside one "~" value, so a "~" value is taken whole.
    const parts = raw.trim().startsWith("~") ? [raw] : raw.split(",");
    for (const part of parts.map((s) => s.trim()).filter(Boolean)) {
      const v = readCourtValue(dim, part);
      if (v === null) refused.push(`"${part.slice(0, 40)}" isn't ${VALUE_HINT[dim]}, so it was left out`);
      else if (!out.includes(v)) out.push(v);
    }
  }
  if (out.length > VALUES_MAX) {
    refused.push(`Only the first ${VALUES_MAX} values of "${COURT_PARAM[dim]}" are used`);
    return out.slice(0, VALUES_MAX);
  }
  return out;
}

/** The cases an address lists; days alone list the decided ones, since the counts have only years. */
function readCasesAsk(params: URLSearchParams, [from, to]: CaseDays, refused: string[]): CasesAsk {
  const raw = (params.get(CASES_PARAM) ?? "").trim().toLowerCase();
  let kind = CASE_KINDS.find((k) => k === raw) ?? null;
  if (raw && !kind) refused.push(`"${raw.slice(0, 40)}" isn't a list of court cases (${CASE_KINDS.join(" or ")})`);
  if (!kind && (from || to)) kind = "decided";
  const sortRaw = (params.get(CASE_SORT_PARAM) ?? "").trim();
  if (!kind || !sortRaw) return { kind, from, to, sort: null };
  const m = /^([a-z_]+)-(asc|desc)$/.exec(sortRaw);
  const key = CASE_COLUMNS[kind].find((c) => c === m?.[1]);
  if (!key) refused.push(`"${sortRaw.slice(0, 40)}" isn't an order court cases take`);
  return { kind, from, to, sort: key ? { key, dir: m![2] as "asc" | "desc" } : null };
}

/** The first and last day of an address's range, either end open. */
export type CaseDays = [string | null, string | null];

/**
 * The courts' part of an address. `picked`: `programs` named the courts; a grouping, a filter or a list of theirs picks
 * them too. `days`: the cases' range, read as the search reads every range. What can't be read is named and left out.
 */
export function readCourtAsk(params: URLSearchParams, picked: boolean, days: CaseDays, refused: string[]): CourtAsk {
  const filters = noFilters();
  for (const dim of COURT_DIMS) filters[dim] = valuesFor(params, dim, refused);
  const group: CourtDim[] = [];
  for (const part of (params.get(GROUP_PARAM) ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    if (!(COURT_DIMS as readonly string[]).includes(part)) refused.push(`"${part.slice(0, 40)}" isn't something court decisions group by (${COURT_DIMS.join(", ")})`);
    else if (!group.includes(part as CourtDim)) group.push(part as CourtDim);
  }
  let sort = DEFAULT_COURT_SORT;
  const sortRaw = (params.get(COURT_SORT_PARAM) ?? "").trim();
  if (sortRaw) {
    const m = /^([a-z_]+)-(asc|desc)$/.exec(sortRaw);
    const key = m?.[1] as CourtSortKey | undefined;
    if (!m || !key || !([...COURT_DIMS, ...COURT_MEASURES] as readonly string[]).includes(key)) {
      refused.push(`"${sortRaw.slice(0, 40)}" isn't an order court decisions take`);
    } else if ((COURT_DIMS as readonly string[]).includes(key) && !group.includes(key as CourtDim)) {
      refused.push(`Court decisions sort by ${COURT_DIM_LABEL[key as CourtDim].toLowerCase()} only when they're grouped by it`);
    } else {
      sort = { key, dir: m[2] as "asc" | "desc" };
    }
  }
  const cases = readCasesAsk(params, days, refused);
  // A court's own filter, grouping or list in an address picks the courts too: nothing else reads them.
  const on = picked || group.length > 0 || cases.kind !== null || COURT_DIMS.some((d) => filters[d].length > 0);
  return { on, group, filters, sort, cases };
}

/**
 * The courts' part written into an address, but for the cases' days (query.ts writes every range): nothing at all while
 * they aren't picked and nothing is set.
 */
export function writeCourtAsk(ask: CourtAsk, out: URLSearchParams): void {
  if (ask.group.length) out.set(GROUP_PARAM, ask.group.join(","));
  for (const dim of COURT_DIMS) {
    const values = ask.filters[dim];
    if (!values.length) continue;
    // A "~" value's words may hold a comma: each such value is its own key, the codes one comma-joined key.
    const words = values.filter((v) => v.startsWith("~"));
    const codes = values.filter((v) => !v.startsWith("~"));
    if (codes.length) out.append(COURT_PARAM[dim], codes.join(","));
    for (const w of words) out.append(COURT_PARAM[dim], w);
  }
  if (ask.sort.key !== DEFAULT_COURT_SORT.key || ask.sort.dir !== DEFAULT_COURT_SORT.dir) {
    out.set(COURT_SORT_PARAM, `${ask.sort.key}-${ask.sort.dir}`);
  }
  if (ask.cases.kind) out.set(CASES_PARAM, ask.cases.kind);
  if (ask.cases.sort) out.set(CASE_SORT_PARAM, `${ask.cases.sort.key}-${ask.cases.sort.dir}`);
}

// ── Names ───────────────────────────────────────────────────────────────────

/** A coded value's name, as the loader stores it (eoir_decision_names): EOIR's own words, or null. */
export interface CourtName {
  dim: NameDim;
  code: string;
  name: string | null;
  /** Another code has the same name (two courts are "Annandale, Virginia"), so its label carries the code. */
  shared?: boolean;
  /** The value's own page, where it has one (a court's, a judge's). */
  href?: string;
}

const SMALL_WORDS = new Set(["and", "of", "the", "de", "del", "da", "y"]);

/** EOIR's capitals as a country's name: "BOSNIA-HERZEGOVINA" to "Bosnia-Herzegovina", "ISLE OF MAN" to "Isle of Man". */
export function countryTitle(name: string): string {
  return name
    .toLowerCase()
    .split(/(\s+|-|\/|\()/)
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
}

/** EOIR's entries that stand for no country, which read as words, never as a country's name. */
const NO_COUNTRY = /^(UNKNOWN|NO|FORMER|IN ABSENTIA)\b/i;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

const OUTCOME_WORDS: Record<OutcomeValue, string> = {
  ...(Object.fromEntries(OUTCOMES.map((o) => [o.key, o.label])) as Record<OutcomeKey, string>),
  none: "No outcome (other case types)",
};

const NOT_RECORDED: Record<NameDim, string> = {
  court: "No court recorded",
  judge: "No judge recorded",
  nationality: "No nationality recorded",
  case_type: "No case type recorded",
  custody: "No custody recorded",
};

/** A value in words: a year as FY2026, a code by its name (as a person reads it), yes and no as what they mean. */
export function courtValueLabel(dim: CourtDim, value: string, name?: string | null): string {
  switch (dim) {
    case "fy":
      return `FY${value}`;
    case "outcome":
      return OUTCOME_WORDS[value as OutcomeValue] ?? value;
    case "absentia":
      return value === "1" || value === "yes" ? "In absentia" : "Not in absentia";
    case "represented":
      return value === "1" || value === "yes" ? "Represented" : "Not represented";
    default: {
      if (value === "" || value === "-") return NOT_RECORDED[dim];
      if (!name) return `Code ${value}`;
      if (dim === "court") return /\bTEST\b/i.test(name) ? "EOIR's test court" : courtTitle(name);
      // "<All Judges>", a decision EOIR files under no one judge.
      if (dim === "judge") return name.startsWith("<") ? "No single judge" : judgeName(name);
      if (dim === "nationality") return NO_COUNTRY.test(name) ? sentence(name).replace("/", " or ") : countryTitle(name);
      return sentence(name);
    }
  }
}

/** A held name in words, with its code where another value has the same name. */
export function courtNameLabel(n: CourtName): string {
  const label = courtValueLabel(n.dim, n.code, n.name);
  return n.shared && n.name ? `${label} (${n.dim === "court" ? "court code" : "code"} ${n.code})` : label;
}

/** Each name marked where another code of its kind has the same one. */
export function markShared(names: readonly CourtName[]): CourtName[] {
  const key = (n: CourtName) => `${n.dim}\u0000${(n.name ?? "").trim().toUpperCase()}`;
  const seen = new Map<string, number>();
  for (const n of names) if (n.name) seen.set(key(n), (seen.get(key(n)) ?? 0) + 1);
  return names.map((n) => (n.name && seen.get(key(n))! > 1 ? { ...n, shared: true } : n));
}

/** A filter value in words: a picked code by its name, "names with ..." for words. */
export function courtFilterLabel(dim: CourtDim, value: string, names: Partial<Record<NameDim, Record<string, string>>>): string {
  if (value.startsWith("~")) return `${COURT_DIM_LABEL[dim]}: names with "${value.slice(1)}"`;
  const named = (NAME_DIMS as readonly string[]).includes(dim) ? names[dim as NameDim]?.[value === "-" ? "" : value] : undefined;
  const words = named ?? courtValueLabel(dim, value === "-" ? "" : value, null);
  return dim === "outcome" || dim === "absentia" || dim === "represented" || dim === "fy"
    ? words
    : `${COURT_DIM_LABEL[dim]}: ${words.startsWith("Code ") ? value : words}`;
}

/** The codes of `dim` whose names hold `words` (the site's one plain match, hasEveryWord), or whose code is them. */
export function codesNamed(dim: NameDim, words: string, names: readonly CourtName[]): string[] {
  const w = words.trim();
  if (!w) return [];
  return names
    .filter((n) => n.dim === dim && (hasEveryWord(w, [n.name ?? "", courtValueLabel(dim, n.code, n.name)]) || n.code.toLowerCase() === w.toLowerCase()))
    .map((n) => n.code);
}

// ── The plan ────────────────────────────────────────────────────────────────

/** The counts and their copies, smallest first, by the dimensions each leaves out (the loader's ROLLUPS). */
export const COUNT_TABLES: readonly { table: string; lacks: readonly CourtDim[] }[] = [
  { table: "eoir_decision_counts_courts", lacks: ["judge", "nationality"] },
  { table: "eoir_decision_counts_no_judge", lacks: ["judge"] },
  { table: "eoir_decision_counts_no_nationality", lacks: ["nationality"] },
  { table: "eoir_decision_counts", lacks: [] },
];
export const NAMES_TABLE = "eoir_decision_names";

type Arg = string | number;

export interface CourtPlan {
  /** The page of groups, in the asked order. */
  sql: string;
  args: Arg[];
  /** How many groups match (`n_groups`), and the totals over all of them. */
  countSql: string;
  countArgs: Arg[];
  table: string;
  /** What couldn't be read or can't match, in words; the rest still counts. */
  refused: string[];
  /** Nothing can match (a name no value holds): no read is needed. */
  empty: boolean;
}

/** The sums each group carries, over the counts' `decisions`; the shares are worked from them (courtShares). */
const MEASURE_SQL = [
  "SUM(decisions) AS decisions",
  `SUM(CASE WHEN outcome <> '${NO_OUTCOME}' THEN decisions ELSE 0 END) AS sorted`,
  ...OUTCOMES.map((o) => `SUM(CASE WHEN outcome = '${o.key}' THEN decisions ELSE 0 END) AS ${o.key}`),
  "SUM(CASE WHEN outcome = 'removal' AND absentia = 1 THEN decisions ELSE 0 END) AS removed_absentia",
  `SUM(CASE WHEN outcome NOT IN ('${NO_OUTCOME}', 'terminated') AND absentia = 0 THEN decisions ELSE 0 END) AS rep_base`,
  `SUM(CASE WHEN outcome NOT IN ('${NO_OUTCOME}', 'terminated') AND absentia = 0 AND represented = 1 THEN decisions ELSE 0 END) AS rep_yes`,
].join(", ");

export const SUM_COLUMNS = ["decisions", "sorted", ...OUTCOMES.map((o) => o.key), "removed_absentia", "rep_base", "rep_yes"] as const;

/** A share as SQL over a group's sums, null under the floor: the same rule as courtShares. */
function shareSql(part: string, whole: string): string {
  return `(CASE WHEN ${whole} >= ${MIN_SHARE_DECISIONS} THEN 1.0 * (${part}) / ${whole} END)`;
}

const MEASURE_ORDER: Record<CourtMeasure, string> = {
  decisions: "g.decisions",
  removed: shareSql("g.removal", "g.sorted"),
  relief_or_protection: shareSql("g.relief + g.protection", "g.sorted"),
  voluntary_departure: shareSql("g.voluntary_departure", "g.sorted"),
  terminated: shareSql("g.terminated", "g.sorted"),
  in_absentia: shareSql("g.removed_absentia", "g.sorted"),
  represented_share: shareSql("g.rep_yes", "g.rep_base"),
};

/** A coded value EOIR left empty: after every named one, whichever way the column is sorted. */
const unnamedLast = (dim: CourtDim): string[] => ((NAME_DIMS as readonly string[]).includes(dim) ? [`g.${dim} = ''`] : []);

/** A group column's order: a coded value by its name (a judge by surname, as EOIR writes it), an outcome in EOIR's order. */
function dimOrder(dim: CourtDim): string {
  if ((NAME_DIMS as readonly string[]).includes(dim)) {
    return `COALESCE((SELECT n.name FROM ${NAMES_TABLE} AS n WHERE n.dim = '${dim}' AND n.code = g.${dim}), g.${dim}) COLLATE NOCASE`;
  }
  if (dim === "outcome") return `CASE g.outcome ${OUTCOME_VALUES.map((v, i) => `WHEN '${v}' THEN ${i}`).join(" ")} END`;
  return `g.${dim}`;
}

/**
 * The codes one value stands for: itself, "" for "-", every code whose name holds a "~" value's words. Null for a
 * value of a dimension with no names.
 */
function codesOf(dim: CourtDim, value: string, names: readonly CourtName[]): string[] {
  if (value === "-") return [""];
  if (value.startsWith("~")) return (NAME_DIMS as readonly string[]).includes(dim) ? codesNamed(dim as NameDim, value.slice(1), names) : [];
  return [value];
}

/** The codes a filter's values stand for, each once; a "~" value no name holds is said in `refused`. */
export function pickedCodes(dim: CourtDim, values: readonly string[], names: readonly CourtName[], refused: string[]): string[] {
  const codes = new Set<string>();
  for (const v of values) {
    const found = codesOf(dim, v, names);
    if (v.startsWith("~") && found.length === 0) refused.push(`No ${COURT_DIM_LABEL[dim].toLowerCase()} has "${v.slice(1)}" in its name`);
    for (const code of found) codes.add(code);
  }
  return [...codes];
}

/** The most words of the search box the courts read, as the case search does (plan.ts MAX_WORDS). */
const MAX_WORDS = 8;

/**
 * Each word of the search box with the values whose names hold it: a match has every word somewhere in the name of its
 * court, judge, nationality, case type or custody. A word in no name leaves an empty list, and is said in `refused`.
 */
export function wordCodes(text: string | null, names: readonly CourtName[], refused: string[]): { dim: NameDim; codes: string[] }[][] {
  const words = (text ?? "").normalize("NFKC").match(/[\p{L}\p{N}]+/gu)?.slice(0, MAX_WORDS) ?? [];
  return words.map((word) => {
    const either = NAME_DIMS.map((dim) => ({ dim, codes: codesNamed(dim, word, names) })).filter((e) => e.codes.length > 0);
    if (!either.length) refused.push(`No court, judge, nationality or case type has "${word}" in its name`);
    return either;
  });
}

/** `column` is one of `n` values, each its own argument. */
export const isOneOf = (column: string, n: number): string =>
  n === 1 ? `${column} = ?` : `${column} IN (${Array.from({ length: n }, () => "?").join(", ")})`;

/**
 * The read for a search's courts part: its group, filters and words, one page in its order. `names` are the coded
 * values' names, for the words and the "~" filters. Every value goes in as an argument; the names of columns and
 * tables are the fixed ones above.
 */
export function planCourts(ask: CourtAsk, text: string | null, names: readonly CourtName[], page: number, per: number): CourtPlan {
  const refused: string[] = [];
  const parts: string[] = [];
  const args: Arg[] = [];
  const needed = new Set<CourtDim>(ask.group);
  let empty = false;

  for (const dim of COURT_DIMS) {
    const values = ask.filters[dim];
    if (!values.length) continue;
    if (dim === "absentia" || dim === "represented") {
      const yes = values.includes("yes");
      const no = values.includes("no");
      if (yes !== no) {
        parts.push(`${dim} = ?`);
        args.push(yes ? 1 : 0);
        needed.add(dim);
      }
      continue;
    }
    if (dim === "fy") {
      parts.push(isOneOf("fy", values.length));
      args.push(...values.map(Number));
      needed.add(dim);
      continue;
    }
    const codes = pickedCodes(dim, values, names, refused);
    needed.add(dim);
    if (!codes.length) {
      empty = true;
      continue;
    }
    parts.push(isOneOf(dim, codes.length));
    args.push(...codes);
  }

  for (const either of wordCodes(text, names, refused)) {
    if (!either.length) {
      empty = true;
      continue;
    }
    parts.push(either.length === 1 ? isOneOf(either[0]!.dim, either[0]!.codes.length) : `(${either.map((e) => isOneOf(e.dim, e.codes.length)).join(" OR ")})`);
    for (const { dim, codes } of either) {
      args.push(...codes);
      needed.add(dim);
    }
  }

  const table = COUNT_TABLES.find((t) => !t.lacks.some((d) => needed.has(d)))!.table;
  const where = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
  const cols = ask.group.join(", ");
  const grouped = `SELECT ${cols ? `${cols}, ` : ""}${MEASURE_SQL} FROM ${table} ${where}${cols ? ` GROUP BY ${cols}` : ""}`;
  const sortKey = ask.sort.key;
  const primary = (COURT_MEASURES as readonly string[]).includes(sortKey)
    ? MEASURE_ORDER[sortKey as CourtMeasure]
    : dimOrder(sortKey as CourtDim);
  // A share under the floor has none: last whichever way the column is sorted.
  const order = [
    ...unnamedLast(sortKey as CourtDim),
    `${primary} IS NULL`,
    `${primary} ${ask.sort.dir.toUpperCase()}`,
    ...(sortKey === "decisions" ? [] : ["g.decisions DESC"]),
    ...ask.group.flatMap((d) => [...unnamedLast(d), `${dimOrder(d)} ASC`]),
    ...ask.group.map((d) => `g.${d} ASC`),
  ].join(", ");
  const offset = (Math.max(1, page) - 1) * per;
  const sums = SUM_COLUMNS.map((c) => `SUM(${c}) AS ${c}`).join(", ");
  return {
    sql: `SELECT g.* FROM (${grouped}) AS g WHERE g.decisions > 0 ORDER BY ${order} LIMIT ? OFFSET ?`,
    args: [...args, per, offset],
    countSql: `SELECT COUNT(*) AS n_groups, ${sums} FROM (${grouped}) AS g WHERE g.decisions > 0`,
    countArgs: [...args],
    table,
    refused,
    empty,
  };
}

// ── The answer ──────────────────────────────────────────────────────────────

export interface CourtSums {
  decisions: number;
  /** The decisions EOIR's outcome table sorts: every share's whole but the represented one. */
  sorted: number;
  outcomes: Record<OutcomeKey, number>;
  removedInAbsentia: number;
  /** The represented share's whole: sorted decisions, leaving out in absentia orders and terminations. */
  representedOf: number;
  represented: number;
}

export interface CourtShares {
  removed: number | null;
  reliefOrProtection: number | null;
  voluntaryDeparture: number | null;
  terminated: number | null;
  inAbsentia: number | null;
  represented: number | null;
}

export interface CourtRow extends CourtSums {
  /** The group's value of each grouped dimension, as stored ("" for none recorded; 1 and 0 for yes and no). */
  key: Partial<Record<CourtDim, string>>;
  shares: CourtShares;
}

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** A row's sums, from its columns. */
export function sumsOf(r: Record<string, unknown>): CourtSums {
  return {
    decisions: num(r.decisions),
    sorted: num(r.sorted),
    outcomes: Object.fromEntries(OUTCOMES.map((o) => [o.key, num(r[o.key])])) as Record<OutcomeKey, number>,
    removedInAbsentia: num(r.removed_absentia),
    representedOf: num(r.rep_base),
    represented: num(r.rep_yes),
  };
}

/** Each share over every outcome, none under MIN_SHARE_DECISIONS (the represented one over its own whole). */
export function courtShares(s: CourtSums): CourtShares {
  const over = (part: number) => (s.sorted >= MIN_SHARE_DECISIONS ? part / s.sorted : null);
  return {
    removed: over(s.outcomes.removal),
    reliefOrProtection: over(s.outcomes.relief + s.outcomes.protection),
    voluntaryDeparture: over(s.outcomes.voluntary_departure),
    terminated: over(s.outcomes.terminated),
    inAbsentia: over(s.removedInAbsentia),
    represented: s.representedOf >= MIN_SHARE_DECISIONS ? s.represented / s.representedOf : null,
  };
}

/** One page row, read back from the plan's columns. */
export function courtRowOf(r: Record<string, unknown>, group: readonly CourtDim[]): CourtRow {
  const sums = sumsOf(r);
  const key: Partial<Record<CourtDim, string>> = {};
  for (const d of group) key[d] = r[d] === null || r[d] === undefined ? "" : String(r[d]);
  return { key, ...sums, shares: courtShares(sums) };
}

export type CourtReader = (sql: string, args: Arg[]) => Promise<Record<string, unknown>[]>;

export interface CourtAnswer {
  /** One page of groups, in the asked order. */
  rows: CourtRow[];
  /** How many groups match. */
  groups: number;
  /** Every match together: the sums and shares over all the groups. */
  total: CourtRow;
  page: number;
  per: number;
  refused: string[];
}

const zeroRow = (): CourtRow => {
  const sums = sumsOf({});
  return { key: {}, ...sums, shares: courtShares(sums) };
};

/** One page of a search's court decisions, its group count and its totals, read through `read`. */
export async function courtDecisions(
  ask: CourtAsk,
  text: string | null,
  names: readonly CourtName[],
  page: number,
  per: number,
  read: CourtReader,
): Promise<CourtAnswer> {
  const plan = planCourts(ask, text, names, page, per);
  if (plan.empty) return { rows: [], groups: 0, total: zeroRow(), page, per, refused: plan.refused };
  const [got, counted] = await Promise.all([read(plan.sql, plan.args), read(plan.countSql, plan.countArgs)]);
  const c = counted[0] ?? {};
  const total = courtRowOf(c, []);
  return {
    rows: got.map((r) => courtRowOf(r, ask.group)),
    groups: total.decisions > 0 ? num(c.n_groups) : 0,
    total,
    page,
    per,
    refused: plan.refused,
  };
}

/** A share's part and whole in a row's counts, so it can be written without a false 0% or 100% (formatShareOf). */
export function shareParts(r: CourtSums, m: Exclude<CourtMeasure, "decisions">): [number, number] {
  switch (m) {
    case "removed":
      return [r.outcomes.removal, r.sorted];
    case "relief_or_protection":
      return [r.outcomes.relief + r.outcomes.protection, r.sorted];
    case "voluntary_departure":
      return [r.outcomes.voluntary_departure, r.sorted];
    case "terminated":
      return [r.outcomes.terminated, r.sorted];
    case "in_absentia":
      return [r.removedInAbsentia, r.sorted];
    case "represented_share":
      return [r.represented, r.representedOf];
  }
}

/** What a share column shows of a row. */
export const SHARE_OF: Record<Exclude<CourtMeasure, "decisions">, keyof CourtShares> = {
  removed: "removed",
  relief_or_protection: "reliefOrProtection",
  voluntary_departure: "voluntaryDeparture",
  terminated: "terminated",
  in_absentia: "inAbsentia",
  represented_share: "represented",
};

/** The Download CSV's columns: each group's code and name, the counts, then each share. */
export function courtCsv(group: readonly CourtDim[], nameOf: (dim: CourtDim, code: string) => string) {
  const header = [
    ...group.flatMap((d) => ((NAME_DIMS as readonly string[]).includes(d) ? [`${COURT_DIM_LABEL[d]} code`, COURT_DIM_LABEL[d]] : [COURT_DIM_LABEL[d]])),
    "Decisions",
    "Decisions in removal, deportation and exclusion cases",
    ...OUTCOMES.map((o) => o.label),
    "Removed in absentia",
    "Decisions in the representation measure",
    "Represented",
    ...COURT_MEASURES.filter((m) => m !== "decisions").map((m) => `${MEASURE_LABEL[m]} (share)`),
  ];
  const row = (r: CourtRow): (string | number | null)[] => [
    ...group.flatMap((d) => {
      const code = r.key[d] ?? "";
      return (NAME_DIMS as readonly string[]).includes(d) ? [code, nameOf(d, code)] : [nameOf(d, code)];
    }),
    r.decisions,
    r.sorted,
    ...OUTCOMES.map((o) => r.outcomes[o.key]),
    r.removedInAbsentia,
    r.representedOf,
    r.represented,
    ...COURT_MEASURES.filter((m): m is Exclude<CourtMeasure, "decisions"> => m !== "decisions").map((m) => {
      const s = r.shares[SHARE_OF[m]];
      return s === null ? null : Math.round(s * 10000) / 10000;
    }),
  ];
  return { header, row };
}
