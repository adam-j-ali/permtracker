/**
 * The master search page's address (U1, Dec 2026): the search itself (query.ts) and how the page shows it.
 *
 * OWNS: the view (a list, or bars by period), the period's grain, the date it counts by and the comparison; reading
 * the addresses the earlier searches wrote (/case-search's form, its links from the employer, law firm, wage and stage
 * pages, and /perm-cases' lists) as the same search; the address of the route for each view; the chips a search
 * shows, each with the search left once it's removed; the words for every value; the example searches; and where a
 * typed case number or receipt goes. A plain module: the page reads it in the browser, the tests on their own.
 */

import { groupLabel } from "./words";
import { OTHER_INITIAL } from "@/lib/employerInitial";
import { caseHref } from "@/lib/caseLinks";
import { searchStageFromSlug } from "@/lib/searchStages";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { formatDollars } from "@/lib/format";
import { prettyStatus } from "@/lib/statusTone";
import { shortDate, MONTH_ABBR } from "@convex/lib/months";
import { PRESETS, type Preset } from "./compare";
import { COURT_DIMS, COURT_KEYS, COURTS_PROGRAM, courtFilterLabel, EMPTY_COURT, type NameDim } from "./courts";
import { EMPTY_RECORDS, filterWords, RECORD_SET_KEYS, recordKeys, recordSet, startRecords } from "./records";
import { I140_CENTERS, PREMIUM_LABEL } from "./reportPlaces";
import { GRAINS, type Grain } from "./periods";
import { idOf, type Lens } from "./plan";
import {
  dayBound,
  EMPTY_QUERY,
  parseSearch,
  PROGRAMS,
  searchToParams,
  SLUG_RE,
  sortFor,
  type Program,
  type SearchQuery,
  type Sort,
  type Source,
  type StatusGroup,
} from "./query";
import { FIND_PATH, SEARCH_PATH } from "./paths";

// FIND_PATH: where the homepage's one box sends a line (src/app/find/route.ts reads it, src/lib/search/find.ts answers).
export { FIND_PATH, SEARCH_PATH };

export type ViewMode = "list" | "period";

export interface SearchView {
  mode: ViewMode;
  grain: Grain;
  lens: Lens;
  compare: Preset | null;
  /** A day inside the period a comparison centres on; null for the period holding today. */
  focus: string | null;
}

export const DEFAULT_VIEW: SearchView = { mode: "list", grain: "month", lens: "filed", compare: null, focus: null };

/**
 * The programs a visitor can pick: every one, the USCIS receipts our sample checked among them (Dec 9 2026). A typed
 * receipt still opens its own lookup.
 */
export const PICKABLE_PROGRAMS: readonly Program[] = PROGRAMS;

export const PROGRAM_LABEL: Record<Program, string> = {
  perm: "PERM",
  pwd: "Wage requests",
  lca: "H-1B LCAs",
  h2a: "H-2A",
  h2b: "H-2B",
  cw1: "CW-1",
  uscis: "USCIS receipts",
  report: "Reported timelines",
};

/** The immigration courts, picked beside DOL's programs (src/lib/search/courts.ts). */
export const COURTS_LABEL = "Immigration court decisions";

/** One case's program, as a row names it. */
export const PROGRAM_ONE: Record<Program, string> = {
  perm: "PERM",
  pwd: "Wage request",
  lca: "H-1B LCA",
  h2a: "H-2A",
  h2b: "H-2B",
  cw1: "CW-1",
  uscis: "USCIS receipt",
  report: "Reported timeline",
};

export { GROUP_LABEL } from "./words";

/** The order a status mix is drawn in, the good news first and the cases still waiting last. */
export const GROUP_ORDER: readonly StatusGroup[] = ["approved", "denied", "withdrawn", "closed", "other", "waiting"];

/** Every source a case can be held in, as a row's tag says it. */
export const SOURCE_LABEL: Record<Source, string> = {
  file: "DOL's file",
  history: "DOL's older files",
  live: "DOL's live record",
  posting: "Job posting",
  sample: "USCIS sample",
  report: "Reported",
  app: "Saved case",
};

/** The sources a visitor can pick: a saved case is never listed. */
export const PICKABLE_SOURCES: readonly Source[] = ["file", "history", "live", "posting", "sample", "report"];

export const SORT_LABEL: Record<Sort, string> = {
  "filed-desc": "Newest filing first",
  "filed-asc": "Oldest filing first",
  "decided-desc": "Newest decision first",
  "decided-asc": "Oldest decision first",
  "wage-desc": "Highest wage first",
  "wage-asc": "Lowest wage first",
  "days-asc": "Quickest decision first",
  "days-desc": "Slowest decision first",
  "employer-asc": "Employer, A to Z",
  "employer-desc": "Employer, Z to A",
  "case-asc": "Case number, lowest first",
  "case-desc": "Case number, highest first",
  "status-asc": "Status, A to Z",
  "status-desc": "Status, Z to A",
  "job-asc": "Job title, A to Z",
  "job-desc": "Job title, Z to A",
  "occupation-asc": "Occupation code, lowest first",
  "occupation-desc": "Occupation code, highest first",
  "state-asc": "Worksite state, A to Z",
  "state-desc": "Worksite state, Z to A",
  "firm-asc": "Law firm, A to Z",
  "firm-desc": "Law firm, Z to A",
  "visa-asc": "Visa class, A to Z",
  "visa-desc": "Visa class, Z to A",
  "form-asc": "USCIS form, A to Z",
  "form-desc": "USCIS form, Z to A",
  "received-desc": "Newest received day first",
  "received-asc": "Oldest received day first",
  "moved-desc": "Newest status change first",
  "moved-asc": "Oldest status change first",
};

export const GRAIN_LABEL: Record<Grain, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  quarter: "Quarter",
  fy: "Fiscal year",
  year: "Year",
};

export const LENS_LABEL: Record<Lens, string> = { filed: "Filed in", decided: "Decided in" };

export const PRESET_LABEL: Record<Preset, string> = {
  previous: "The period before",
  "last-year": "A year earlier",
  "last-30": "Last 30 days",
  "fy-to-date": "Fiscal year to date",
  cohort: "At the same age",
};

function oneOf<T extends string>(raw: string | null, allowed: readonly T[], what: string, refused: string[]): T | null {
  if (!raw) return null;
  if ((allowed as readonly string[]).includes(raw)) return raw as T;
  refused.push(`"${raw.slice(0, 40)}" isn't a ${what} this search has`);
  return null;
}

/** The view part of an address: anything it can't read is named and left at its default. */
export function readView(params: URLSearchParams): { view: SearchView; refused: string[] } {
  const refused: string[] = [];
  const get = (k: string) => params.get(k)?.trim() || null;
  const mode = oneOf(get("view"), ["list", "period"] as const, "view", refused) ?? DEFAULT_VIEW.mode;
  const grain = oneOf(get("grain"), GRAINS, "period", refused) ?? DEFAULT_VIEW.grain;
  const lens = oneOf(get("lens"), ["filed", "decided"] as const, "date to count by", refused) ?? DEFAULT_VIEW.lens;
  const compare = oneOf(get("compare"), PRESETS, "comparison", refused);
  const focusRaw = get("focus");
  const focus = focusRaw ? dayBound(focusRaw, false) : null;
  if (focusRaw && !focus) refused.push(`"${focusRaw.slice(0, 40)}" isn't a day, a month or a year`);
  return { view: { mode, grain, lens, compare, focus }, refused };
}

/** The /perm-cases list's outcome words, which it wrote as `status`. */
const LIST_OUTCOME: Record<string, StatusGroup> = { certified: "approved", denied: "denied", withdrawn: "withdrawn" };
/** Filters the earlier search had that this one doesn't, named when a link carries them. */
const RETIRED: Record<string, string> = {
  naics: "An industry",
  city: "A city",
  cit: "The worker's citizenship",
  bcountry: "The worker's country of birth",
  edu: "The worker's education",
  jobedu: "The job's education",
  wsrc: "Where an LCA's wage came from",
};

/**
 * An address the earlier searches wrote, in this search's names: the filing and decision months (`from`, `to`,
 * `dfrom`, `dto`, `filed`), the wage (`wmin`, `wmax`), the seasonal programs, a law firm's page or words, a job
 * title, a review stage, /perm-cases' outcome words and its case box. An occupation named by its page stays as it is
 * (`carried`): only the server knows its job code. What this search can't hold is named.
 */
export function fromOldAddress(params: URLSearchParams): { params: URLSearchParams; carried: URLSearchParams; refused: string[] } {
  const out = new URLSearchParams(params);
  const carried = new URLSearchParams();
  const refused: string[] = [];
  const has = (k: string) => (out.get(k) ?? "").trim() !== "";
  const move = (from: string, to: string) => {
    const v = out.get(from);
    out.delete(from);
    if (v && v.trim() && !has(to)) out.set(to, v.trim());
  };
  const words: string[] = [];

  move("from", "filed_from");
  move("to", "filed_to");
  move("dfrom", "decided_from");
  move("dto", "decided_to");
  move("wmin", "wage_min");
  move("wmax", "wage_max");
  const filed = out.get("filed");
  out.delete("filed");
  if (filed && !has("filed_from") && !has("filed_to")) {
    out.set("filed_from", filed);
    out.set("filed_to", filed);
  }
  // A board's filing month table opens that month's filings (`?month=2026-08#browse`), as its list's month picker did.
  const month = out.get("month")?.trim();
  out.delete("month");
  if (month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) refused.push(`"${month.slice(0, 40)}" isn't a month (like 2026-08)`);
    else if (!has("filed_from") && !has("filed_to")) {
      out.set("filed_from", month);
      out.set("filed_to", month);
    }
  }
  const typedCase = out.get("case");
  out.delete("case");
  if (typedCase?.trim() && !has("q") && !has("text")) out.set("q", typedCase.trim());
  // The live list's own box kept its recent searches as `live=`; the decided list's name search said which names it
  // read (`field=attorney`), and the words now read every name.
  const live = out.get("live");
  out.delete("live");
  if (live?.trim() && !has("q") && !has("text")) out.set("q", live.trim());
  out.delete("field");

  const programs = out.get("programs");
  if (programs) {
    const list = programs.split(",").flatMap((x) => (x.trim().toLowerCase() === "seasonal" ? ["h2a", "h2b", "cw1"] : [x.trim()]));
    out.set("programs", [...new Set(list)].join(","));
  }

  const firm = out.get("firm")?.trim();
  out.delete("firm");
  if (firm) {
    if (SLUG_RE.test(firm) && !has("firm_slug")) out.set("firm_slug", firm);
    else if (!SLUG_RE.test(firm)) words.push(firm);
  }
  const title = out.get("title")?.trim();
  out.delete("title");
  if (title) words.push(title);

  const occupation = out.get("occupation")?.trim();
  out.delete("occupation");
  if (occupation && !has("soc")) {
    if (/^\d{2}-\d{4}/.test(occupation)) out.set("soc", occupation);
    else carried.set("occupation", occupation);
  }

  const stage = out.get("stage")?.trim();
  out.delete("stage");
  if (stage) {
    const found = searchStageFromSlug(stage);
    if (found) {
      if (!has("programs")) out.set("programs", found.program === "seasonal" ? "h2a,h2b,cw1" : found.program);
      if (!has("status")) out.set("status", found.status);
    } else {
      refused.push(`"${stage.slice(0, 40)}" isn't a review stage this search knows`);
    }
  }

  const status = out.get("status")?.trim() ?? "";
  if (LIST_OUTCOME[status]) {
    out.delete("status");
    if (!has("groups")) out.set("groups", LIST_OUTCOME[status]!);
  }

  for (const [key, what] of Object.entries(RETIRED)) {
    if (has(key)) refused.push(`${what} isn't a filter in this search, so it was left out`);
    out.delete(key);
  }

  if (words.length) {
    const typed = (out.get("q") ?? out.get("text") ?? "").trim();
    out.delete("text");
    out.set("q", [typed, ...words].filter(Boolean).join(" "));
  }
  return { params: out, carried, refused };
}

/** The whole address: the search, how it's shown, and what only the server can read. */
export function readAddress(params: URLSearchParams): {
  query: SearchQuery;
  view: SearchView;
  refused: string[];
  carried: URLSearchParams;
} {
  const old = fromOldAddress(params);
  const search = parseSearch(old.params);
  const view = readView(params);
  return { query: search.query, view: view.view, refused: [...old.refused, ...search.refused, ...view.refused], carried: old.carried };
}

/** The shortest address ("?..." or "") that reads back to this search shown this way. */
export function addressOf(query: SearchQuery, view: SearchView): string {
  const out = searchToParams(query);
  if (view.mode !== DEFAULT_VIEW.mode) out.set("view", view.mode);
  if (view.grain !== DEFAULT_VIEW.grain) out.set("grain", view.grain);
  if (view.lens !== DEFAULT_VIEW.lens) out.set("lens", view.lens);
  if (view.compare) out.set("compare", view.compare);
  if (view.focus) out.set("focus", view.focus);
  const s = out.toString();
  return s ? `?${s}` : "";
}

/**
 * Every key the search reads from an address, the earlier searches' names included. The rest belong to the page the
 * search sits on (a board's period pick, `pick`, `at`, `vs`, `other`; the seasonal board's `program`), and the search
 * never writes over them.
 */
export const SEARCH_KEYS: ReadonlySet<string> = new Set([
  // The search (query.ts parseSearch).
  "q", "text", "numbers", "programs", "groups", "outcome", "status", "filed", "filed_from", "filed_to", "decided",
  "decided_from", "decided_to", "expires", "expires_from", "expires_to", "fy", "state", "soc", "letter", "employer", "firm_slug", "wage_min", "wage_max", "visa",
  "changed_from", "changed_to", "changed_start", "changed_end", "sources", "sort", "order", "page", "per",
  // A USCIS receipt's own filters (Dec 9 2026).
  "form", "center", "block", "received", "received_from", "received_to", "received_day", "received_day_from", "received_day_to", "moved", "moved_from", "moved_to",
  // A reported case's own filters (reportPlaces.ts).
  "place", "i140_center", "premium",
  // How it's shown (readView).
  "view", "grain", "lens", "compare", "focus",
  // The immigration courts' grouping, filters and order (courts.ts).
  ...COURT_KEYS,
  // Each list of records' filters, grouping and order, prefixed by the list's name (records.ts).
  ...RECORD_SET_KEYS.flatMap((k) => recordKeys(recordSet(k)!)),
  // The earlier searches' names (fromOldAddress), the retired filters among them.
  "from", "to", "dfrom", "dto", "wmin", "wmax", "case", "firm", "title", "occupation", "stage", "month", "live", "field",
  ...Object.keys(RETIRED),
]);

/** This search's address on a page that has keys of its own: the search's, then every key of the page's, as it was. */
export function addressWithPage(current: URLSearchParams, query: SearchQuery, view: SearchView): string {
  const out = new URLSearchParams(addressOf(query, view).slice(1));
  for (const [k, v] of current) if (!SEARCH_KEYS.has(k)) out.append(k, v);
  const s = out.toString();
  return s ? `?${s}` : "";
}

export type ApiView =
  | "list" | "series" | "facets" | "compare" | "courts" | "court-cases" | "court-names" | "records" | "record-series" | "record-compare";

/** The route's address for one view of a search; `carried` holds what the server reads (an occupation's page). */
export function apiUrl(view: ApiView, query: SearchQuery, extra: Record<string, string> = {}, carried?: URLSearchParams): string {
  const out = searchToParams(query);
  for (const [k, v] of carried ?? []) out.set(k, v);
  if (view !== "list") out.set("view", view);
  for (const [k, v] of Object.entries(extra)) out.set(k, v);
  const s = out.toString();
  return s ? `/api/search?${s}` : "/api/search";
}

/** A typed case number's page, or a receipt's lookup; null for anything else. */
export function targetFor(text: string): string | null {
  const id = idOf(text.trim() || null);
  if (!id) return null;
  return id.kind === "receipt" ? `/uscis-case-status?receipt=${encodeURIComponent(id.caseNumber)}` : caseHref(id.caseNumber);
}

export interface Chip {
  id: string;
  label: string;
  /** The search with this filter taken off, from its first page. */
  without: SearchQuery;
}

/** Names the page knows for the search's exact filters, by slug or job code (from its rows or the occupation list). */
export interface ChipNames {
  employers?: Record<string, string>;
  firms?: Record<string, string>;
  socs?: Record<string, string>;
  /** The courts', judges', nationalities', case types' and custody codes' names. */
  courts?: Partial<Record<NameDim, Record<string, string>>>;
  /** A list of records' picked pages by name, by slug (an employer's, a law firm's). */
  pages?: Record<string, string>;
}

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** A range in words: a whole month, year or fiscal year by its name, else its ends. */
export function rangeWords(from: string | null, to: string | null): string {
  if (from && to) {
    const [fy, fm] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
    if (from.endsWith("-01") && to === `${from.slice(0, 7)}-${lastDay(fy, fm)}`) return `in ${MONTH_ABBR[fm - 1]} ${fy}`;
    if (from.endsWith("-01-01") && to === `${from.slice(0, 4)}-12-31`) return `in ${fy}`;
    if (from.endsWith("-10-01") && to === `${fy + 1}-09-30`) return `in FY${fy + 1}`;
    if (from === to) return `on ${shortDate(from)}`;
    return `${shortDate(from)} to ${shortDate(to)}`;
  }
  if (from) return `from ${shortDate(from)}`;
  return `through ${shortDate(to)}`;
}

/** A list of case numbers in words: "12 case numbers", "1 case number", "No case numbers". */
export function caseNumbersWords(n: number): string {
  if (n === 0) return "No case numbers";
  return `${n} ${n === 1 ? "case number" : "case numbers"}`;
}

/** A list's chip in words, its USCIS receipts counted apart: "2 case numbers and 1 receipt", "3 receipts". */
export function listWords(numbers: readonly string[]): string {
  const receipts = numbers.filter((n) => /^[A-Z]{3}\d{10}$/.test(n)).length;
  const cases = numbers.length - receipts;
  if (receipts === 0) return caseNumbersWords(cases);
  const r = `${receipts} ${receipts === 1 ? "receipt" : "receipts"}`;
  return cases === 0 ? r : `${caseNumbersWords(cases)} and ${r}`;
}

/** Each filter the search holds, as a chip in words, with the search left once it's removed. */
export function chipsOf(q: SearchQuery, names: ChipNames): Chip[] {
  const chips: Chip[] = [];
  const add = (id: string, label: string, over: Partial<SearchQuery>) => chips.push({ id, label, without: { ...q, ...over, page: 1 } });
  if (q.text) add("text", `Words: ${q.text}`, { text: null });
  // A list of case numbers is one chip, taken off whole: its numbers are the search's rows.
  if (q.numbers !== null) add("numbers", listWords(q.numbers), { numbers: null });
  for (const p of q.programs) add(`program:${p}`, PROGRAM_LABEL[p], { programs: q.programs.filter((x) => x !== p) });
  for (const g of q.groups) add(`group:${g}`, groupLabel(g, q.programs), { groups: q.groups.filter((x) => x !== g) });
  const drop = <K extends keyof SearchQuery>(key: K, v: string) =>
    ({ [key]: (q[key] as readonly string[]).filter((x) => x !== v) }) as Partial<SearchQuery>;
  for (const st of q.statuses) add(`status:${st}`, `Status: ${prettyStatus(st)}`, drop("statuses", st));
  if (q.filedFrom || q.filedTo) add("filed", `Filed ${rangeWords(q.filedFrom, q.filedTo)}`, { filedFrom: null, filedTo: null });
  if (q.decidedFrom || q.decidedTo) add("decided", `Decided ${rangeWords(q.decidedFrom, q.decidedTo)}`, { decidedFrom: null, decidedTo: null });
  if (q.expiresFrom || q.expiresTo) add("expires", `Wage expires ${rangeWords(q.expiresFrom, q.expiresTo)}`, { expiresFrom: null, expiresTo: null });
  for (const l of q.letters) add(`letter:${l}`, `Employers from ${l === OTHER_INITIAL ? "0-9 and symbols" : l}`, drop("letters", l));
  for (const e of q.employers) add(`employer:${e}`, `Employer: ${names.employers?.[e] ?? e}`, drop("employers", e));
  for (const f of q.firms) add(`firm:${f}`, `Law firm: ${names.firms?.[f] ?? f}`, drop("firms", f));
  for (const st of q.states) add(`state:${st}`, US_STATE_NAMES[st] ?? st, drop("states", st));
  for (const c of q.socs) add(`soc:${c}`, `Occupation: ${names.socs?.[c] ? `${names.socs[c]} (${c})` : c}`, drop("socs", c));
  if (q.wageMin !== null || q.wageMax !== null) {
    const words =
      q.wageMin !== null && q.wageMax !== null
        ? `${formatDollars(q.wageMin)} to ${formatDollars(q.wageMax)}`
        : q.wageMin !== null
          ? `from ${formatDollars(q.wageMin)}`
          : `up to ${formatDollars(q.wageMax!)}`;
    add("wage", `Wage ${words} a year`, { wageMin: null, wageMax: null });
  }
  for (const v of q.visas) add(`visa:${v}`, `Visa: ${v}`, drop("visas", v));
  for (const st of q.changedFrom) add(`changed_from:${st}`, `Changed from ${prettyStatus(st)}`, drop("changedFrom", st));
  for (const st of q.changedTo) add(`changed_to:${st}`, `Changed to ${prettyStatus(st)}`, drop("changedTo", st));
  if (q.changedStart || q.changedEnd) {
    const when =
      q.changedStart && q.changedEnd
        ? rangeWords(q.changedStart, q.changedEnd)
        : q.changedStart
          ? `since ${shortDate(q.changedStart)}`
          : `by ${shortDate(q.changedEnd!)}`;
    add("changed", `Changed ${when}`, { changedStart: null, changedEnd: null });
  }
  for (const f of q.forms) add(`form:${f}`, `Form: ${f}`, drop("forms", f));
  for (const c of q.centers) add(`center:${c}`, `Receipts starting ${c}`, drop("centers", c));
  for (const b of q.blocks) add(`block:${b}`, `Receipt block: ${b}`, drop("blocks", b));
  if (q.receivedFrom || q.receivedTo) add("received", `Received ${monthRangeWords(q.receivedFrom, q.receivedTo)}`, { receivedFrom: null, receivedTo: null });
  if (q.receivedDayFrom || q.receivedDayTo) add("received-day", `Received by USCIS ${rangeWords(q.receivedDayFrom, q.receivedDayTo)}`, { receivedDayFrom: null, receivedDayTo: null });
  if (q.movedFrom || q.movedTo) add("moved", `Status changed ${rangeWords(q.movedFrom, q.movedTo)}`, { movedFrom: null, movedTo: null });
  if (q.place) add("place", `Reported at: ${q.place}`, { place: null });
  for (const c of q.i140Centers) add(`i140-center:${c}`, `I-140 at the ${I140_CENTERS[c]} Service Center`, drop("i140Centers", c));
  for (const p of q.premium) add(`premium:${p}`, PREMIUM_LABEL[p], drop("premium", p));
  for (const s of q.sources) add(`source:${s}`, `Source: ${SOURCE_LABEL[s]}`, { sources: q.sources.filter((x) => x !== s) });
  // The courts: taking the program off takes its filters with it; each filter's value comes off alone.
  if (q.court.on) add(`program:${COURTS_PROGRAM}`, COURTS_LABEL, { court: EMPTY_COURT });
  for (const dim of COURT_DIMS) {
    for (const v of q.court.filters[dim]) {
      add(`court:${dim}:${v}`, courtFilterLabel(dim, v, names.courts ?? {}), {
        court: { ...q.court, filters: { ...q.court.filters, [dim]: q.court.filters[dim].filter((x) => x !== v) } },
      });
    }
  }
  const { cases } = q.court;
  if (cases.from || cases.to) {
    add("court-days", `${cases.kind === "waiting" ? "Hearing" : "Decided"} ${rangeWords(cases.from, cases.to)}`, {
      court: { ...q.court, cases: { ...cases, from: null, to: null } },
    });
  }
  // A list of records: taking it off takes its filters with it; each filter's value comes off alone.
  const set = recordSet(q.records.set);
  if (set) {
    add(`program:${set.key}`, set.label, { records: EMPTY_RECORDS });
    for (const f of set.fields) {
      for (const v of q.records.filters[f.key] ?? []) {
        const rest = (q.records.filters[f.key] ?? []).filter((x) => x !== v);
        const filters = { ...q.records.filters };
        if (rest.length) filters[f.key] = rest;
        else delete filters[f.key];
        const words = f.kind === "page" ? `${f.label}: ${names.pages?.[v] ?? v}` : filterWords(set, f, v);
        add(`records:${f.key}:${v}`, words, { records: { ...q.records, filters } });
      }
    }
  }
  return chips;
}

/** A received range in words: "in Apr 2026", "Jan 2026 to Apr 2026", "from Jan 2026", "through Apr 2026". */
export function monthRangeWords(from: string | null, to: string | null): string {
  const name = (m: string) => `${MONTH_ABBR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  if (from && to) return from === to ? `in ${name(from)}` : `${name(from)} to ${name(to)}`;
  if (from) return `from ${name(from)}`;
  return `through ${name(to!)}`;
}

/** A search the page offers to run in one tap. */
export interface Example {
  label: string;
  href: string;
}

const example = (label: string, over: Partial<SearchQuery>, view: Partial<SearchView> = {}): Example => ({
  label,
  href: `${SEARCH_PATH}${addressOf({ ...EMPTY_QUERY, sort: sortFor({ ...EMPTY_QUERY, ...over }), ...over }, { ...DEFAULT_VIEW, ...view }) || "?"}`,
});

/** One tap each, certified PERM filed from April 2026 first. Fixed dates, so a link means the same on any day. */
export const EXAMPLES: readonly Example[] = [
  example("Certified PERM cases filed from April 2026", { programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01" }),
  example("PERM cases filed each week", { programs: ["perm"] }, { mode: "period", grain: "week" }),
  example("PERM cases still waiting, oldest filing first", { programs: ["perm"], groups: ["waiting"], sort: "filed-asc" }),
  example("Denied PERM cases, newest decision first", { programs: ["perm"], groups: ["denied"], sort: "decided-desc" }),
  example("Highest-paid certified H-1B LCAs", { programs: ["lca"], groups: ["approved"], sort: "wage-desc" }),
  example("Wage requests filed each month", { programs: ["pwd"] }, { mode: "period", grain: "month", lens: "filed" }),
  example("Immigration court decisions, judge by judge", { court: { ...EMPTY_COURT, on: true, group: ["judge"] } }),
  example("H-1B approvals by employer, USCIS's own count", { records: startRecords("h1b-approvals") }),
  // Both charts: the page check reads three query parameters at most.
  example("EB-2 India in every visa bulletin", {
    records: { ...startRecords("bulletin-cutoffs"), filters: { category: ["EB2"], country: ["india"] } },
  }),
];
