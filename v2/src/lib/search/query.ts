/**
 * The master search's query (U1, Dec 2026): what every list, board, the API and the assistants ask the case index.
 *
 * OWNS: the query's shape, reading it from an address, and writing it back as the shortest address that reads the
 * same, so any search can be shared and old addresses keep meaning what they meant (q, text, outcome, order and fy
 * from the earlier case search). It knows nothing about SQL or indexes: src/lib/search/plan.ts turns a query into a
 * read. Any filter works on its own; nothing here asks for an employer first.
 */
import { RECEIVED_DAYS_ON } from "./receivedDays";
import { I140_CENTER_IDS, PLACE_RE, PREMIUM_IDS, REPORT_PLACES_ON, type I140Center, type Premium } from "./reportPlaces";
import { INITIAL_RE } from "@/lib/employerInitial";
import { visaAsPrinted } from "@/lib/lcaProfile";
import { blockOfInput } from "@convex/lib/receiptBlocks";
import { CASE_DAYS_PARAM, COURTS_PROGRAM, EMPTY_COURT, readCourtAsk, writeCourtAsk, type CourtAsk } from "./courts";
import { SEARCH_TEXT_MAX } from "./limits";
import { batchParam, NUMBERS_MAX, NUMBERS_TEXT_MAX, readNumbers } from "./numbers";
import { EMPTY_RECORDS, readRecordAsk, RECORD_SET_KEYS, writeRecordAsk, type Hidden, type RecordAsk } from "./records";

export const PROGRAMS = ["perm", "pwd", "lca", "h2a", "h2b", "cw1", "uscis", "report"] as const;
export type Program = (typeof PROGRAMS)[number];

/** One rule for what a status means, shared with the index (scripts/data/status_groups.json). */
export const STATUS_GROUPS = ["waiting", "approved", "denied", "withdrawn", "closed", "other"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

export const SOURCES = ["file", "history", "live", "posting", "sample", "report", "app"] as const;
export type Source = (typeof SOURCES)[number];

/**
 * Every column's two orders (Dec 9 2026): the dates, the wage, the days, and each field a row shows, the case number,
 * its status, the employer, the job, the occupation, the worksite, the law firm and the visa class, and a USCIS
 * receipt's form and the day it last moved. Each is read through an index on its own column (plan.ts SORT_COLUMNS),
 * never by sorting a page in the browser.
 */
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
  "case-asc",
  "case-desc",
  "status-asc",
  "status-desc",
  "job-asc",
  "job-desc",
  "occupation-asc",
  "occupation-desc",
  "state-asc",
  "state-desc",
  "firm-asc",
  "firm-desc",
  "visa-asc",
  "visa-desc",
  "form-asc",
  "form-desc",
  "moved-desc",
  "moved-asc",
  "received-desc",
  "received-asc",
] as const;
export type Sort = (typeof SORTS)[number];
export const DEFAULT_SORT: Sort = "filed-desc";

/**
 * The order a search is listed in when nobody picked one: newest decision first where it asks about decision days and no
 * filing days, else newest filing first. Dec 22 2026, live: "USCIS approved in November" in filing order opened all
 * 13,733 matches to sort them and passed the 20 s limit; in decision order it reads one page of the date's own index.
 */
export const sortFor = (q: Pick<SearchQuery, "decidedFrom" | "decidedTo" | "filedFrom" | "filedTo" | "receivedFrom" | "receivedTo">): Sort =>
  (q.decidedFrom || q.decidedTo) && !(q.filedFrom || q.filedTo || q.receivedFrom || q.receivedTo) ? "decided-desc" : DEFAULT_SORT;

/** `next`, its order following its dates while the reader hasn't picked one: `was` is the search it was changed from. */
export const keepSortFitting = (was: SearchQuery, next: SearchQuery): SearchQuery =>
  next.sort === was.sort && was.sort === sortFor(was) ? { ...next, sort: sortFor(next) } : next;

export const TEXT_MAX = SEARCH_TEXT_MAX;
export const PER_DEFAULT = 25;
export const PER_MAX = 100;
export const PAGE_MAX = 1000;
/** Values one filter takes at most (every state is 56): a longer list is cut here and the cut said in words. */
export const LIST_MAX = 60;

export interface SearchQuery {
  /** Words: a case number, a receipt, an employer, a law firm or a job title. */
  text: string | null;
  /**
   * DOL case numbers and USCIS receipts, exactly these cases (Dec 2 2026; receipts Dec 9): a list pasted or sent, a
   * case number in DOL's dashed form and a receipt as USCIS prints it, each once, at most NUMBERS_MAX
   * (src/lib/search/numbers.ts). Null is no list. An empty list is one given with nothing readable in it, which matches
   * no case, never every case. A list of one is still a list: one number typed as the words opens its case.
   */
  numbers: string[] | null;
  programs: Program[];
  groups: StatusGroup[];
  /** Statuses in the agency's own words, upper case ("ANALYST REVIEW"): review stages, exactly. Any of them. */
  statuses: string[];
  filedFrom: string | null;
  filedTo: string | null;
  decidedFrom: string | null;
  decidedTo: string | null;
  /** The days a wage determination expires, worked out from its decision day (wageExpiry.ts). */
  expiresFrom: string | null;
  expiresTo: string | null;
  /**
   * Employers whose name starts with any of these: A to Z, or "#" for a number or symbol, the month pages' first-letter
   * grid (src/lib/employerInitial.ts). Dec 2 2026: their links carried one to /perm-cases, which this search now draws.
   */
  letters: string[];
  /** Employer pages' slugs, law firms' slugs: exact, from picked suggestions. Any of them. */
  employers: string[];
  firms: string[];
  /** Two-letter states; the first 7 characters of SOC codes. Any of them. */
  states: string[];
  socs: string[];
  wageMin: number | null;
  wageMax: number | null;
  /** Visa classes held when filed ("H-1B"), as the file prints them. Any of them. */
  visas: string[];
  /**
   * "Changed from" and "changed to" (Dec 2 2026): cases DOL's live record saw move from any of these statuses, to any
   * of these, within the change's days (Eastern). Either side alone, or both; the days alone find any move in them.
   * The record dates moves from Aug 30 2026 (scripts/build_case_index.py MOVE_SOURCES).
   */
  changedFrom: string[];
  changedTo: string[];
  changedStart: string | null;
  changedEnd: string | null;
  /**
   * A USCIS receipt's own filters (Dec 9 2026), each alone or with the rest: the form ("I-485"), the service center or
   * prefix (the receipt's first three letters, "IOE", "EAC"), the receipt block (convex/lib/receiptBlocks.ts),
   * the months USCIS received it ("2026-04", both ends whole months), and the days its status last moved. USCIS
   * publishes no employer, law firm, worksite or wage for a receipt, so none is ever matched against one.
   */
  forms: string[];
  centers: string[];
  blocks: string[];
  receivedFrom: string | null;
  receivedTo: string | null;
  /** The days USCIS received it, from its own "Case Was Received" (receivedDays.ts). */
  receivedDayFrom: string | null;
  receivedDayTo: string | null;
  movedFrom: string | null;
  movedTo: string | null;
  /**
   * A reported case's own filters (reportPlaces.ts): the USCIS office or consulate it names, by any part of the name,
   * its I-140's service center, and whether a petition of it was premium.
   */
  place: string | null;
  i140Centers: I140Center[];
  premium: Premium[];
  sources: Source[];
  sort: Sort;
  page: number;
  per: number;
  /**
   * The immigration courts' decisions (Dec 14 2026): picked as "courts" in `programs`, beside DOL's programs or alone,
   * with their own grouping, filters and order (src/lib/search/courts.ts). The words and the page are the search's.
   */
  court: CourtAsk;
  /**
   * A list of records (Dec 14 2026): employers or law firms as rows, picked by its name in `programs`, beside DOL's
   * programs or alone, with its own filters, grouping and order (src/lib/search/records.ts). The words and the page
   * are the search's.
   */
  records: RecordAsk;
  /**
   * The server's own, never read from an address: the entities withheld at their owners' request (src/lib/db/records.ts
   * HIDDEN), which a view with words or a first letter, and a list sorted by their name, leave out (plan.ts whereOf).
   * Left out, nothing is.
   */
  withheld?: Hidden;
}

/** The search asks for DOL's cases: a DOL program is picked, or neither the courts nor a list of records is picked alone. */
export const dolAsked = (q: Pick<SearchQuery, "programs" | "court" | "records">): boolean =>
  q.programs.length > 0 || (!q.court.on && !q.records.set);

export const EMPTY_QUERY: SearchQuery = {
  text: null,
  numbers: null,
  programs: [],
  groups: [],
  statuses: [],
  filedFrom: null,
  filedTo: null,
  decidedFrom: null,
  decidedTo: null,
  expiresFrom: null,
  expiresTo: null,
  letters: [],
  employers: [],
  firms: [],
  states: [],
  socs: [],
  wageMin: null,
  wageMax: null,
  visas: [],
  changedFrom: [],
  changedTo: [],
  changedStart: null,
  changedEnd: null,
  forms: [],
  centers: [],
  blocks: [],
  receivedFrom: null,
  receivedTo: null,
  receivedDayFrom: null,
  receivedDayTo: null,
  movedFrom: null,
  movedTo: null,
  place: null,
  i140Centers: [],
  premium: [],
  sources: [],
  sort: DEFAULT_SORT,
  page: 1,
  per: PER_DEFAULT,
  court: EMPTY_COURT,
  records: EMPTY_RECORDS,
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
const STATUS_RE = /^[A-Za-z][A-Za-z0-9 .()/'-]{1,79}$/;
/** An employer's or a law firm's page slug: lower-case letters and digits, joined by hyphens. */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$/;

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

/**
 * A filter that takes several values: comma-joined in one parameter or the parameter repeated, each value read by
 * `read` (null refuses it, in words), duplicates dropped, at most LIST_MAX kept.
 */
function valuesOf(
  params: URLSearchParams,
  key: string,
  read: (v: string) => string | null,
  refusal: (v: string) => string,
  refused: string[],
): string[] {
  const out: string[] = [];
  for (const raw of params.getAll(key)) {
    for (const part of raw.split(",").map((v) => v.trim()).filter(Boolean)) {
      const v = read(part);
      if (v === null) refused.push(refusal(part.slice(0, 40)));
      else if (!out.includes(v)) out.push(v);
    }
  }
  if (out.length > LIST_MAX) {
    refused.push(`Only the first ${LIST_MAX} values of "${key}" are used`);
    return out.slice(0, LIST_MAX);
  }
  return out;
}

/** The most pieces of a list one refusal names; the rest are counted. */
const NAMED_MAX = 10;

/** The longest piece of a name shown back as left out. */
export const LEFT_SHOWN = 60;

/** The names of a pasted list that weren't one employer (find.ts namesTarget), said in words. */
function leftOut(params: URLSearchParams, refused: string[]): void {
  const left = params.getAll("left").map((v) => v.replace(/\s+/g, " ").trim().slice(0, LEFT_SHOWN)).filter(Boolean);
  if (left.length === 1) refused.push(`"${left[0]}" isn't the name of one employer this search knows, so it was left out`);
  if (left.length > 1) refused.push(`${left.length} names aren't the name of one employer this search knows, so they were left out: ${named(left, true)}`);
}

/** Up to NAMED_MAX of `items`, quoted when they're what was typed, then how many more. */
function named(items: readonly string[], quoted: boolean): string {
  const shown = items.slice(0, NAMED_MAX).map((v) => (quoted ? `"${v}"` : v)).join(", ");
  return items.length > NAMED_MAX ? `${shown}, and ${items.length - NAMED_MAX} more` : shown;
}

/**
 * The `numbers` filter: every value of the parameter read as one list (numbers.ts), case numbers and receipts in the
 * order given, what it can't use named in words. Null when the address has no list; an empty list when it has one with
 * nothing readable, which matches no case.
 */
function numbersOf(params: URLSearchParams, refused: string[]): string[] | null {
  if (!params.has("numbers")) return null;
  const read = readNumbers(params.getAll("numbers").join(","));
  const { listed, unread } = read;
  if (unread.length === 1) {
    refused.push(`"${unread[0]}" isn't a case number (like G-100-26125-868956) or a receipt, so it was left out`);
  }
  if (unread.length > 1) {
    refused.push(
      `${unread.length} entries aren't case numbers (like G-100-26125-868956) or receipts, so they were left out: ${named(unread, true)}`,
    );
  }
  if (read.cut) refused.push(`The list was too long to read whole, so only its first ${NUMBERS_TEXT_MAX} characters were read`);
  const over = listed.slice(NUMBERS_MAX);
  if (over.length) {
    const many = over.length === 1 ? "1 was" : `${over.length} were`;
    refused.push(`Only the first ${NUMBERS_MAX} case numbers and receipts are searched, so ${many} left out: ${named(over, false)}`);
  }
  if (listed.length === 0) {
    refused.push(unread.length > 0 ? "None of the case numbers could be read, so no case is listed" : "No case numbers were given, so no case is listed");
  }
  return listed.slice(0, NUMBERS_MAX);
}

/** A USCIS form as USCIS names it ("I-485", "I-129F", "N-400"), upper case, or null. */
export const FORM_RE = /^[A-Z]{1,3}-\d{1,4}[A-Z]{0,2}$/;
/** A receipt's first three letters: IOE or a service center's (EAC, WAC, LIN, SRC, NBC, MSC, YSC). */
export const CENTER_RE = /^[A-Z]{3}$/;

/**
 * A month for a receipt's received range: "2026-04" as itself, a day as its month, a year as its January (from) or its
 * December (to). Null for anything else.
 */
export function monthBound(value: string, end: boolean): string | null {
  const day = dayBound(value, end);
  return day ? day.slice(0, 7) : null;
}

/** The received range: whole months, the earlier first. */
function monthsOf(fromRaw: string | null, toRaw: string | null, refused: string[]): [string | null, string | null] {
  const read = (raw: string | null, end: boolean) => {
    if (!raw) return null;
    const m = monthBound(raw, end);
    if (!m) refused.push(`"${raw.slice(0, 40)}" isn't a month USCIS received a case (like 2026-04)`);
    return m;
  };
  const from = read(fromRaw, false);
  const to = read(toRaw, true);
  // Given backwards: the earlier first, each widened to its own end (a year from is its January, to its December).
  return from && to && from > to ? [monthBound(toRaw!, false), monthBound(fromRaw!, true)] : [from, to];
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

/** The words a search looks up: letters and digits alone, from the text the planner keeps (TEXT_MAX). */
export const searchWords = (text: string): string[] =>
  text.slice(0, TEXT_MAX).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Read a search from an address. What can't be read is listed in words and left out; the rest still searches. */
export function parseSearch(params: URLSearchParams): { query: SearchQuery; refused: string[] } {
  const refused: string[] = [];
  const get = (k: string) => {
    const v = params.get(k);
    return v === null || v.trim() === "" ? null : v.trim();
  };

  const typed = get("q") ?? get("text");
  // Words holding two or more case numbers are that list (a box sent before its page's code loaded, an old link),
  // read whole before the words' cap; a list given as `numbers` wins.
  const listed = typed && !params.has("numbers") ? batchParam(typed) : null;
  // Punctuation alone names no case: searched as words it read every table and timed out. Read as the planner reads
  // it, so nothing past the cap can stand in for a word.
  const wordless = typed !== null && !listed && searchWords(typed).length === 0;
  if (wordless) refused.push(`"${typed.slice(0, 40)}" has no words to search for, so it was left out`);
  const text = wordless ? null : typed;
  // The courts and the lists of records are picked in the same list as DOL's programs, and read apart (courts.ts,
  // records.ts).
  const programParts = (get("programs") ?? "").split(",").map((s) => s.trim());
  const courtsPicked = programParts.some((s) => s.toLowerCase() === COURTS_PROGRAM);
  const setsPicked = programParts.map((s) => s.toLowerCase()).filter((s) => RECORD_SET_KEYS.includes(s));
  const programs = listOf(
    programParts.filter((s) => s.toLowerCase() !== COURTS_PROGRAM && !RECORD_SET_KEYS.includes(s.toLowerCase())).join(",") || null,
    PROGRAMS,
    "program",
    refused,
  );

  let groups = listOf(get("groups"), STATUS_GROUPS, "status group", refused);
  const outcome = get("outcome");
  if (outcome && groups.length === 0) {
    const g = LEGACY_OUTCOME[outcome.toLowerCase()];
    if (g) groups = [g];
    else refused.push(`"${outcome}" isn't an outcome this search knows`);
  }

  // `filed` and `decided` name one year, month or day for both ends: the short form searchToParams writes.
  const filedOne = get("filed");
  const decidedOne = get("decided");
  const [filedFrom, filedTo] = rangeOf(get("filed_from") || filedOne, get("filed_to") || filedOne, "filing", refused);
  let [decidedFrom, decidedTo] = rangeOf(get("decided_from") || decidedOne, get("decided_to") || decidedOne, "decision", refused);
  const expiresOne = get("expires");
  const [expiresFrom, expiresTo] = rangeOf(get("expires_from") || expiresOne, get("expires_to") || expiresOne, "wage expiry", refused);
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

  const values = (key: string, read: (v: string) => string | null, refusal: (v: string) => string) =>
    valuesOf(params, key, read, refusal, refused);
  const states = values("state", (v) => (/^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : null), (v) => `"${v}" isn't a two-letter state`);
  const socs = values("soc", (v) => (/^\d{2}-\d{4}/.test(v) ? v.slice(0, 7) : null), (v) => `"${v}" isn't an occupation code (like 15-1252)`);
  // A status as the agency prints it: letters, digits, spaces and its few marks, never more than its longest name.
  const statusWords = (key: string) => values(key, (v) => (STATUS_RE.test(v) ? v.toUpperCase() : null), (v) => `"${v}" isn't a status this search knows`);
  const statuses = statusWords("status");
  const letters = values(
    "letter",
    (v) => (INITIAL_RE.test(v.toUpperCase()) ? v.toUpperCase() : null),
    (v) => `"${v.slice(0, 10)}" isn't a first letter (A to Z, or # for a number or symbol)`,
  );
  const slugs = (key: string, noun: string) => values(key, (v) => (SLUG_RE.test(v) ? v : null), (v) => `"${v}" isn't ${noun} this search knows`);
  const employers = slugs("employer", "an employer");
  leftOut(params, refused);
  const firms = slugs("firm_slug", "a law firm");
  const changedFrom = statusWords("changed_from");
  let changedTo = statusWords("changed_to");
  if (changedFrom.length === 1 && changedTo.length === 1 && changedFrom[0] === changedTo[0]) {
    refused.push(`A case can't change from ${changedFrom[0]!.toLowerCase()} to the same status, so "changed to" was left out`);
    changedTo = [];
  }
  const [changedStart, changedEnd] = rangeOf(get("changed_start"), get("changed_end"), "change", refused);
  const visas = values("visa", (v) => (/^[A-Za-z0-9][A-Za-z0-9 .()/'-]{0,39}$/.test(v) ? visaAsPrinted(v) : null), (v) => `"${v}" isn't a visa class`);
  // A receipt's own filters (Dec 9 2026).
  const forms = values("form", (v) => (FORM_RE.test(v.toUpperCase()) ? v.toUpperCase() : null), (v) => `"${v}" isn't a USCIS form (like I-485)`);
  const centers = values(
    "center",
    (v) => (CENTER_RE.test(v.toUpperCase()) ? v.toUpperCase() : null),
    (v) => `"${v}" isn't a receipt's three letters (like IOE or EAC)`,
  );
  const blocks = values("block", (v) => blockOfInput(v), (v) => `"${v}" isn't a receipt block (like IOE09366 or EAC359021)`);
  const receivedOne = get("received");
  const [receivedFrom, receivedTo] = monthsOf(get("received_from") || receivedOne, get("received_to") || receivedOne, refused);
  const dayOne = RECEIVED_DAYS_ON ? get("received_day") : null;
  const [receivedDayFrom, receivedDayTo] = RECEIVED_DAYS_ON
    ? rangeOf(get("received_day_from") || dayOne, get("received_day_to") || dayOne, "received", refused)
    : [null, null];
  const movedOne = get("moved");
  const [movedFrom, movedTo] = rangeOf(get("moved_from") || movedOne, get("moved_to") || movedOne, "move", refused);

  const courtDaysOne = get(CASE_DAYS_PARAM);
  const courtDays = rangeOf(get(`${CASE_DAYS_PARAM}_from`) || courtDaysOne, get(`${CASE_DAYS_PARAM}_to`) || courtDaysOne, "court", refused);

  // Read only once the server's table can answer them, so an address never fails a search whole.
  const placeRaw = REPORT_PLACES_ON ? get("place") : null;
  const place = placeRaw && PLACE_RE.test(placeRaw) ? placeRaw : null;
  if (placeRaw && !place) refused.push(`"${placeRaw.slice(0, 60)}" isn't an office's or a consulate's name`);
  const i140Centers = !REPORT_PLACES_ON
    ? []
    : (values(
        "i140_center",
        (v) => I140_CENTER_IDS.find((c) => c === v.toUpperCase()) ?? null,
        (v) => `"${v}" isn't a service center this search knows (${I140_CENTER_IDS.join(", ")})`,
      ) as I140Center[]);

  let wageMin = numberOf(get("wage_min"), "wage", refused);
  let wageMax = numberOf(get("wage_max"), "wage", refused);
  // Given backwards: the smaller first, as a range of days is read.
  if (wageMin !== null && wageMax !== null && wageMin > wageMax) [wageMin, wageMax] = [wageMax, wageMin];

  const sortRaw = get("sort") ?? get("order");
  let sort: Sort = sortFor({ decidedFrom, decidedTo, filedFrom, filedTo, receivedFrom, receivedTo });
  if (sortRaw) {
    if ((SORTS as readonly string[]).includes(sortRaw) && (RECEIVED_DAYS_ON || !sortRaw.startsWith("received-"))) sort = sortRaw as Sort;
    else refused.push(`"${sortRaw}" isn't a sort this search knows`);
  }

  const page = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(get("page") ?? 1)) || 1));
  const per = Math.min(PER_MAX, Math.max(1, Math.floor(Number(get("per") ?? PER_DEFAULT)) || PER_DEFAULT));

  const query: SearchQuery = {
    text: text && !listed ? text.slice(0, TEXT_MAX) : null,
    numbers: numbersOf(listed ? new URLSearchParams({ numbers: listed }) : params, refused),
    programs,
    groups,
    statuses,
    filedFrom,
    filedTo,
    decidedFrom,
    decidedTo,
    expiresFrom,
    expiresTo,
    letters,
    employers,
    firms,
    states,
    socs,
    wageMin,
    wageMax,
    visas,
    changedFrom,
    changedTo,
    changedStart,
    changedEnd,
    forms,
    centers,
    blocks,
    receivedFrom,
    receivedTo,
    receivedDayFrom,
    receivedDayTo,
    movedFrom,
    movedTo,
    place,
    i140Centers,
    premium: listOf(REPORT_PLACES_ON ? get("premium") : null, PREMIUM_IDS, "premium answer", refused),
    sources: listOf(get("sources"), SOURCES, "source", refused),
    sort,
    page,
    per,
    court: readCourtAsk(params, courtsPicked, courtDays, refused),
    records: readRecordAsk(params, setsPicked, refused),
  };
  return { query, refused };
}

/** The shortest address that reads back to the same search: defaults left out, lists comma-joined. */
/** "2026", "2026-11" or "2026-11-05" when [from, to] is exactly that year, month or day; else null. */
export function wholeSpan(from: string | null, to: string | null): string | null {
  if (!from || !to) return null;
  if (from === to) return from;
  const f = /^(\d{4})-(\d{2})-01$/.exec(from);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to);
  if (!f || !t || f[1] !== t[1]) return null;
  if (f[2] === "01" && t[2] === "12" && t[3] === "31") return f[1]!;
  const last = new Date(Date.UTC(Number(t[1]), Number(t[2]), 0)).getUTCDate();
  return f[2] === t[2] && Number(t[3]) === last ? `${f[1]}-${f[2]}` : null;
}

export function searchToParams(q: SearchQuery): URLSearchParams {
  const out = new URLSearchParams();
  const set = (k: string, v: string | number | null) => {
    if (v !== null && v !== "") out.set(k, String(v));
  };
  const many = (k: string, v: readonly string[]) => {
    if (v.length) out.set(k, v.join(","));
  };
  // A whole year, month or day is one parameter (`decided=2026-11`): the page check holds every address on a page to
  // three, and a step page's "every case decided in November" link had four (Dec 3 2026).
  const span = (name: string, from: string | null, to: string | null) => {
    const one = wholeSpan(from, to);
    if (one) out.set(name, one);
    else {
      set(`${name}_from`, from);
      set(`${name}_to`, to);
    }
  };
  set("q", q.text);
  // A list is written even when nothing in it could be read: an empty list matches no case, and reads back as one.
  if (q.numbers !== null) out.set("numbers", q.numbers.join(","));
  many("letter", q.letters);
  many("programs", [...q.programs, ...(q.court.on ? [COURTS_PROGRAM] : []), ...(q.records.set ? [q.records.set] : [])]);
  many("groups", q.groups);
  many("status", q.statuses);
  span("filed", q.filedFrom, q.filedTo);
  span("decided", q.decidedFrom, q.decidedTo);
  span("expires", q.expiresFrom, q.expiresTo);
  many("employer", q.employers);
  many("firm_slug", q.firms);
  many("state", q.states);
  many("soc", q.socs);
  set("wage_min", q.wageMin);
  set("wage_max", q.wageMax);
  many("visa", q.visas);
  many("changed_from", q.changedFrom);
  many("changed_to", q.changedTo);
  set("changed_start", q.changedStart);
  set("changed_end", q.changedEnd);
  many("form", q.forms);
  many("center", q.centers);
  many("block", q.blocks);
  if (q.receivedFrom && q.receivedFrom === q.receivedTo) out.set("received", q.receivedFrom);
  else {
    set("received_from", q.receivedFrom);
    set("received_to", q.receivedTo);
  }
  span("received_day", q.receivedDayFrom, q.receivedDayTo);
  span("moved", q.movedFrom, q.movedTo);
  set("place", q.place);
  many("i140_center", q.i140Centers);
  many("premium", q.premium);
  many("sources", q.sources);
  if (q.sort !== sortFor(q)) out.set("sort", q.sort);
  if (q.page !== 1) out.set("page", String(q.page));
  if (q.per !== PER_DEFAULT) out.set("per", String(q.per));
  writeCourtAsk(q.court, out);
  span(CASE_DAYS_PARAM, q.court.cases.from, q.court.cases.to);
  writeRecordAsk(q.records, out);
  return out;
}
