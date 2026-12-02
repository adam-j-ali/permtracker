/**
 * The master search's query (U1, Dec 2026): what every list, board, the API and the assistants ask the case index.
 *
 * OWNS: the query's shape, reading it from an address, and writing it back as the shortest address that reads the
 * same, so any search can be shared and old addresses keep meaning what they meant (q, text, outcome, order and fy
 * from the earlier case search). It knows nothing about SQL or indexes: src/lib/search/plan.ts turns a query into a
 * read. Any filter works on its own; nothing here asks for an employer first.
 */
import { INITIAL_RE } from "@/lib/employerInitial";

export const PROGRAMS = ["perm", "pwd", "lca", "h2a", "h2b", "cw1", "uscis", "report"] as const;
export type Program = (typeof PROGRAMS)[number];

/** One rule for what a status means, shared with the index (scripts/data/status_groups.json). */
export const STATUS_GROUPS = ["waiting", "approved", "denied", "withdrawn", "closed", "other"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

export const SOURCES = ["file", "history", "live", "posting", "sample", "report", "app"] as const;
export type Source = (typeof SOURCES)[number];

export const SORTS = [
  "filed-desc",
  "filed-asc",
  "decided-desc",
  "decided-asc",
  "wage-desc",
  "wage-asc",
  "days-asc",
  "days-desc",
  "employer-asc",
  "employer-desc",
] as const;
export type Sort = (typeof SORTS)[number];
export const DEFAULT_SORT: Sort = "filed-desc";

export const TEXT_MAX = 120;
export const PER_DEFAULT = 25;
export const PER_MAX = 100;
export const PAGE_MAX = 1000;

export interface SearchQuery {
  /** Words: a case number, a receipt, an employer, a law firm or a job title. */
  text: string | null;
  programs: Program[];
  groups: StatusGroup[];
  /** One status in the agency's own words, upper case ("ANALYST REVIEW"): a review stage, exactly. */
  status: string | null;
  filedFrom: string | null;
  filedTo: string | null;
  decidedFrom: string | null;
  decidedTo: string | null;
  /**
   * Employers whose name starts with this: A to Z, or "#" for a number or symbol, the month pages' first-letter grid
   * (src/lib/employerInitial.ts). Dec 2 2026: their links carried it to /perm-cases, which this search now draws.
   */
  letter: string | null;
  /** The employer page's slug, the law firm's slug: exact, from a picked suggestion. */
  employer: string | null;
  firm: string | null;
  /** Two-letter state; the first 7 characters of a SOC code. */
  state: string | null;
  soc: string | null;
  wageMin: number | null;
  wageMax: number | null;
  visa: string | null;
  sources: Source[];
  sort: Sort;
  page: number;
  per: number;
}

export const EMPTY_QUERY: SearchQuery = {
  text: null,
  programs: [],
  groups: [],
  status: null,
  filedFrom: null,
  filedTo: null,
  decidedFrom: null,
  decidedTo: null,
  letter: null,
  employer: null,
  firm: null,
  state: null,
  soc: null,
  wageMin: null,
  wageMax: null,
  visa: null,
  sources: [],
  sort: DEFAULT_SORT,
  page: 1,
  per: PER_DEFAULT,
};

/** The earlier case search's outcome words, read as status groups. */
const LEGACY_OUTCOME: Record<string, StatusGroup> = {
  granted: "approved",
  certified: "approved",
  open: "waiting",
  pending: "waiting",
  denied: "denied",
  withdrawn: "withdrawn",
};

/** The shape of a status DOL or USCIS prints: "ANALYST REVIEW", "DETERMINATION ISSUED - DENIED", "CERTIFIED-EXPIRED". */
const STATUS_RE = /^[A-Za-z][A-Za-z0-9 ,.()/'-]{1,79}$/;

const lastDayOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A day, a month or a year as the first (or last) day it covers: "2026-04" from is Apr 1, to is Apr 30; "2025" from is
 * Jan 1, to is Dec 31. Null for anything else, including a day that doesn't exist.
 */
export function dayBound(value: string, end: boolean): string | null {
  const v = value.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= lastDayOf(y, mo) ? v : null;
  }
  m = /^(\d{4})-(\d{2})$/.exec(v);
  if (m) {
    const [y, mo] = [Number(m[1]), Number(m[2])];
    if (mo < 1 || mo > 12) return null;
    return `${y}-${pad(mo)}-${pad(end ? lastDayOf(y, mo) : 1)}`;
  }
  m = /^(\d{4})$/.exec(v);
  if (m) return end ? `${m[1]}-12-31` : `${m[1]}-01-01`;
  return null;
}

function listOf<T extends string>(raw: string | null, allowed: readonly T[], name: string, refused: string[]): T[] {
  if (!raw) return [];
  const out: T[] = [];
  for (const part of raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    if ((allowed as readonly string[]).includes(part)) {
      if (!out.includes(part as T)) out.push(part as T);
    } else {
      refused.push(`"${part}" isn't a ${name} this search knows (${allowed.join(", ")})`);
    }
  }
  return out;
}

function numberOf(raw: string | null, name: string, refused: string[]): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) {
    refused.push(`"${raw}" isn't a ${name} amount`);
    return null;
  }
  return n;
}

function rangeOf(
  fromRaw: string | null,
  toRaw: string | null,
  name: string,
  refused: string[],
): [string | null, string | null] {
  let from: string | null = null;
  let to: string | null = null;
  if (fromRaw) {
    from = dayBound(fromRaw, false);
    if (!from) refused.push(`"${fromRaw}" isn't a ${name} date (a year, a month like 2026-04, or a day like 2026-04-15)`);
  }
  if (toRaw) {
    to = dayBound(toRaw, true);
    if (!to) refused.push(`"${toRaw}" isn't a ${name} date (a year, a month like 2026-04, or a day like 2026-04-15)`);
  }
  if (from && to && from > to) {
    // Given backwards: the earlier day first, each widened to its own end.
    const lo = dayBound(toRaw!, false)!;
    const hi = dayBound(fromRaw!, true)!;
    return [lo, hi];
  }
  return [from, to];
}

/** Read a search from an address. What can't be read is listed in words and left out; the rest still searches. */
export function parseSearch(params: URLSearchParams): { query: SearchQuery; refused: string[] } {
  const refused: string[] = [];
  const get = (k: string) => {
    const v = params.get(k);
    return v === null || v.trim() === "" ? null : v.trim();
  };

  const text = get("q") ?? get("text");
  const programs = listOf(get("programs"), PROGRAMS, "program", refused);

  let groups = listOf(get("groups"), STATUS_GROUPS, "status group", refused);
  const outcome = get("outcome");
  if (outcome && groups.length === 0) {
    const g = LEGACY_OUTCOME[outcome.toLowerCase()];
    if (g) groups = [g];
    else refused.push(`"${outcome}" isn't an outcome this search knows`);
  }

  const [filedFrom, filedTo] = rangeOf(get("filed_from"), get("filed_to"), "filing", refused);
  let [decidedFrom, decidedTo] = rangeOf(get("decided_from"), get("decided_to"), "decision", refused);
  const fy = get("fy");
  if (fy) {
    const m = /^(?:FY)?(\d{4})$/i.exec(fy);
    if (m && !decidedFrom && !decidedTo) {
      decidedFrom = `${Number(m[1]) - 1}-10-01`;
      decidedTo = `${m[1]}-09-30`;
    } else if (!m) {
      refused.push(`"${fy}" isn't a fiscal year (like 2026)`);
    }
  }

  const state = get("state");
  const stateOk = state && /^[A-Za-z]{2}$/.test(state) ? state.toUpperCase() : null;
  if (state && !stateOk) refused.push(`"${state}" isn't a two-letter state`);

  const soc = get("soc");
  const socOk = soc && /^\d{2}-\d{4}/.test(soc) ? soc.slice(0, 7) : null;
  if (soc && !socOk) refused.push(`"${soc}" isn't an occupation code (like 15-1252)`);

  // A status as the agency prints it: letters, digits, spaces and its few marks, never more than its longest name.
  const status = get("status");
  const statusOk = status && STATUS_RE.test(status) ? status.toUpperCase() : null;
  if (status && !statusOk) refused.push(`"${status.slice(0, 40)}" isn't a status this search knows`);

  const letterRaw = get("letter");
  const letter = letterRaw && INITIAL_RE.test(letterRaw.toUpperCase()) ? letterRaw.toUpperCase() : null;
  if (letterRaw && !letter) refused.push(`"${letterRaw.slice(0, 10)}" isn't a first letter (A to Z, or # for a number or symbol)`);

  const sortRaw = get("sort") ?? get("order");
  let sort: Sort = DEFAULT_SORT;
  if (sortRaw) {
    if ((SORTS as readonly string[]).includes(sortRaw)) sort = sortRaw as Sort;
    else refused.push(`"${sortRaw}" isn't a sort this search knows`);
  }

  const page = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(get("page") ?? 1)) || 1));
  const per = Math.min(PER_MAX, Math.max(1, Math.floor(Number(get("per") ?? PER_DEFAULT)) || PER_DEFAULT));

  const query: SearchQuery = {
    text: text ? text.slice(0, TEXT_MAX) : null,
    programs,
    groups,
    status: statusOk,
    filedFrom,
    filedTo,
    decidedFrom,
    decidedTo,
    letter,
    employer: get("employer"),
    firm: get("firm_slug"),
    state: stateOk,
    soc: socOk,
    wageMin: numberOf(get("wage_min"), "wage", refused),
    wageMax: numberOf(get("wage_max"), "wage", refused),
    visa: get("visa"),
    sources: listOf(get("sources"), SOURCES, "source", refused),
    sort,
    page,
    per,
  };
  return { query, refused };
}

/** The shortest address that reads back to the same search: defaults left out, lists comma-joined. */
export function searchToParams(q: SearchQuery): URLSearchParams {
  const out = new URLSearchParams();
  const set = (k: string, v: string | number | null) => {
    if (v !== null && v !== "") out.set(k, String(v));
  };
  set("q", q.text);
  set("letter", q.letter);
  if (q.programs.length) out.set("programs", q.programs.join(","));
  if (q.groups.length) out.set("groups", q.groups.join(","));
  set("status", q.status);
  set("filed_from", q.filedFrom);
  set("filed_to", q.filedTo);
  set("decided_from", q.decidedFrom);
  set("decided_to", q.decidedTo);
  set("employer", q.employer);
  set("firm_slug", q.firm);
  set("state", q.state);
  set("soc", q.soc);
  set("wage_min", q.wageMin);
  set("wage_max", q.wageMax);
  set("visa", q.visa);
  if (q.sources.length) out.set("sources", q.sources.join(","));
  if (q.sort !== DEFAULT_SORT) out.set("sort", q.sort);
  if (q.page !== 1) out.set("page", String(q.page));
  if (q.per !== PER_DEFAULT) out.set("per", String(q.per));
  return out;
}
