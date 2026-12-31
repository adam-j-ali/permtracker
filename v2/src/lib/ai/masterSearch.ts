/**
 * The assistant's master search. Every list the site's search holds (DOL's cases, USCIS receipts, the cases people
 * share, the immigration courts and each record list) is found from plain words, then filtered, counted, compared or
 * read by period through the site's own search route, asked in this process: its filters, its withheld names, its
 * deadlines and its words for what it can't do are the ones a visitor gets, and nothing here plans a read.
 *
 * USCIS receipts answer in counts alone, never the numbers themselves: a reply is written by a model we don't run.
 */
import "server-only";

import { z } from "zod";

import { longDate } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import { searchAddress } from "@/lib/api/recordReads";
import { PROGRAM_LABEL } from "@/lib/search/address";
import { PRESETS } from "@/lib/search/compare";
import { COURT_DIMS, COURT_PARAM, courtValueLabel, NAME_DIMS } from "@/lib/search/courts";
import { GRAINS } from "@/lib/search/periods";
import { PROGRAMS, STATUS_GROUPS } from "@/lib/search/query";
import { groupable, HINT, recordSet, type RecordSet } from "@/lib/search/records";
import { RECORD_SETS } from "@/lib/search/recordSets";
import { timeDateOf } from "@/lib/search/recordTime";

/** Rows one answer hands the model: enough to name the first few, small enough to leave it room for the reply. */
const ROWS = 10;
/** Lists named for one question. */
const LISTS = 6;
/** A list sent by name is read when its words fit at least this share as well as the best list's do. */
const NEAR_ENOUGH = 0.35;
/** Choices written out for a filter, and once a value was wrong; a longer list is counted. */
const CHOICES = 14;
const CHOICES_AFTER_A_MISS = 60;
/** The newest periods of a count by period. */
const PERIODS = 36;
/** Values of a count by one field. */
const VALUES = 25;

export const MasterSearchInputSchema = z.object({
  about: z.string().max(200).optional().describe('To find the list: what they want to know, in a few plain words, like "I-130s waiting by field office". The answer is the lists that fit, with their fields. Start here unless you know the list: it costs one short read.'),
  list: z.string().max(60).optional().describe(`The list to read. Cases: ${PROGRAMS.join(", ")} (report is people's own shared cases) and courts. Records: ${RECORD_SETS.map((s) => s.key).join(", ")}.`),
  words: z.string().max(80).optional().describe("Names to match: an employer, a law firm, a job title, a court."),
  filters: z.string().max(600).optional().describe("Filters as a query string, from the list's own fields: state=CA&fy=2026. A range of days or numbers is 2026-01..2026-06 or 10.."),
  by: z.string().max(120).optional().describe("Count by these fields instead of listing rows, comma-joined."),
  period: z.enum(GRAINS).optional().describe("Count by period instead of listing rows."),
  compare: z.enum(PRESETS).optional().describe("Compare two periods instead."),
  dates: z.enum(["filed", "decided"]).optional().describe("Which day a DOL or USCIS case is counted by."),
  sort: z.string().max(60).optional().describe("A field with -asc or -desc."),
  page: z.number().int().min(1).max(100).optional(),
});
export type MasterSearchInput = z.infer<typeof MasterSearchInputSchema>;

// ── The lists that aren't record sets, described as those are ───────────────

interface Described {
  key: string;
  name: string;
  /** Words it's also asked for by. */
  also: string;
  filters: Record<string, string>;
  countBy: readonly string[];
}

const DAYS = "a day, month or year";
const DOL_FILTERS = {
  employer: "an employer's name",
  firm: "a law firm's name, on decided cases in DOL's files alone",
  groups: STATUS_GROUPS.join(", "),
  status: "DOL's own status words",
  filed_from: DAYS,
  filed_to: DAYS,
  decided_from: DAYS,
  decided_to: DAYS,
  fy: "fiscal year decided",
  state: "two letters",
  soc: "job code, like 15-1252",
  wage_min: "dollars a year",
  wage_max: "dollars a year",
  changed_from: "the status a case left",
  changed_to: "the status it moved to",
  changed_start: DAYS,
  changed_end: DAYS,
};
const DOL_COUNTS = ["status_group", "state", "soc_group", "visa_class", "changed_from", "changed_to"] as const;
const PERM_COUNTS = [...DOL_COUNTS, "country"] as const;
const DOL_ALSO = "case cases dol employer law firm job title worksite state wage denied certified filed decided";

const CASES: readonly Described[] = [
  ...PROGRAMS.filter((p) => p !== "uscis" && p !== "report").map((key) => ({
    key,
    name: PROGRAM_LABEL[key],
    also: DOL_ALSO,
    filters: key === "pwd" ? { ...DOL_FILTERS, visa: "visa class", expires_from: DAYS, expires_to: DAYS } : { ...DOL_FILTERS, visa: "visa class held when filed (NOT IN USA is a worker still abroad, EWI one who entered without inspection)", ...(key === "perm" ? { country: "the worker's country of citizenship, by name" } : {}) },
    countBy: key === "perm" ? PERM_COUNTS : DOL_COUNTS,
  })),
  {
    key: "uscis",
    name: "USCIS receipts our sample checked, as counts",
    also: "uscis receipt receipts sample form center block approved rfe status i130 i140 i485 i765 i131 n400 i129 i539 i751",
    filters: {
      form: "I-485",
      center: "the receipt's first three letters",
      block: "a receipt block",
      groups: STATUS_GROUPS.join(", "),
      status: "USCIS's own status words",
      received_from: "a month, 2026-04",
      received_to: "a month",
      moved_from: DAYS,
      moved_to: DAYS,
    },
    countBy: ["status_group", "form", "center", "status"],
  },
  {
    key: "report",
    name: PROGRAM_LABEL.report,
    also: "community shared reported people timelines cases office consulate premium",
    filters: { place: "an office or consulate, by name", i140_center: "NSC or TSC", premium: "yes or no", form: "I-485", groups: STATUS_GROUPS.join(", ") },
    countBy: ["status_group", "form", "status"],
  },
  {
    key: "courts",
    name: "Immigration court decisions, as counts",
    also: "immigration court judge asylum removal deportation nationality represented detained outcome eoir",
    filters: Object.fromEntries(COURT_DIMS.map((d) => [COURT_PARAM[d], "a code; names and codes come back when words are sent"])),
    countBy: COURT_DIMS,
  },
];

// ── Finding the list ─────────────────────────────────────────────────────────

const LITTLE = new Set("a an and are as at be by can did do does for from get give has have how i in is it its long many me most much my no of on or our show take takes tell that the their them there these they this to was were what when where which who will with you your average time".split(" "));
/** Short words people type for a longer one the lists use. */
const MEANS: Readonly<Record<string, string>> = {
  fo: "office",
  ead: "i765 work permit",
  aos: "i485",
  naturalization: "n400",
  citizenship: "n400 citizens",
  rfe: "evidence rfe",
  processing: "posted times",
  wait: "waiting pending times",
  backlog: "pending waiting backlog",
  sponsor: "employers sponsors",
  lawyer: "firm",
  attorney: "firm",
  company: "employer",
  wage: "wage wages",
  salary: "wage wages",
  spouse: "relatives family",
  community: "report people",
  silent: "account updates",
  petition: "petition i140 i130 i129",
  fta0: "account updates code",
  detention: "ice detention",
};

const stem = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** The words of a line, with a form's name kept whole ("I-130" is "i130"). */
export function wordsOf(line: string): string[] {
  const whole = line.toLowerCase().replace(/\b([a-z]{1,3})-(\d{1,4}[a-z]{0,2})\b/g, "$1$2");
  return (whole.match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !LITTLE.has(w)).map(stem);
}

/** A list's words: its names weigh most, then its shelf and fields, then its choices. */
let kept: { key: string; words: Map<string, number> }[] | null = null;
function indexed() {
  if (kept) return kept;
  const add = (m: Map<string, number>, line: string, weight: number) => {
    for (const w of wordsOf(line)) m.set(w, Math.max(m.get(w) ?? 0, weight));
  };
  const ofSet = (s: RecordSet) => {
    const m = new Map<string, number>();
    add(m, `${s.key.replaceAll("-", " ")} ${s.label} ${s.many}`, 4);
    add(m, `${s.key} ${s.label}`, 4);
    add(m, s.shelf, 1.5);
    for (const f of s.fields) {
      add(m, f.label, 1.5);
      if (f.choices && Object.keys(f.choices).length <= 80) add(m, Object.values(f.choices).join(" "), 1);
    }
    return { key: s.key, words: m };
  };
  const ofCases = (c: Described) => {
    const m = new Map<string, number>();
    add(m, c.name, 4);
    add(m, c.also, 1.5);
    return { key: c.key, words: m };
  };
  kept = [...CASES.map(ofCases), ...RECORD_SETS.map(ofSet)];
  return kept;
}

/** How well each list fits a question, best first: a word few lists hold counts for more than one they all hold. */
function scoresFor(about: string): { key: string; score: number }[] {
  const lists = indexed();
  const asked = [...new Set(wordsOf(about).flatMap((w) => [w, ...(MEANS[w] ? wordsOf(MEANS[w]) : [])]))];
  const rare = new Map(asked.map((w) => [w, Math.log(1 + lists.length / (1 + lists.filter((l) => l.words.has(w)).length))]));
  return lists
    .map((l) => ({ key: l.key, score: asked.reduce((sum, w) => sum + (l.words.get(w) ?? 0) * rare.get(w)!, 0) }))
    .filter((l) => l.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** The lists that fit a question, best first. */
export const listsFor = (about: string): string[] => scoresFor(about).slice(0, LISTS).map((l) => l.key);

function describe(key: string, choices = CHOICES): Record<string, unknown> {
  const c = CASES.find((x) => x.key === key);
  if (c) return { list: c.key, name: c.name, filters: c.filters, countBy: c.countBy.join(",") };
  const set = recordSet(key)!;
  const fields = set.fields.filter((f) => f.kind !== "page");
  return {
    list: set.key,
    name: set.label,
    source: set.source,
    fields: Object.fromEntries(
      fields.map((f) => {
        const all = Object.entries(f.choices ?? {});
        const says = all.length && all.length <= choices ? all.map(([v, l]) => (v === l ? v : `${v} (${l})`)).join(", ") : all.length ? `one of ${all.length} codes, like ${all[0]![0]}` : HINT[f.kind];
        return [f.key, `${f.label}: ${says}`];
      }),
    ),
    countBy: fields.filter(groupable).map((f) => f.key).join(","),
    sort: "a field with -asc or -desc",
  };
}

/** The filters that name nothing in a DOL, USCIS, shared or court list: the search passes over a name it doesn't know. */
function unknownFilters(key: string, typed: URLSearchParams): string[] {
  const known = CASES.find((c) => c.key === key)?.filters ?? {};
  return [...new Set(typed.keys())].filter((k) => !Object.hasOwn(known, k)).map((k) => `"${k.slice(0, 40)}" isn't a filter of this list, so it was left out`);
}

// ── Asking the site's search ─────────────────────────────────────────────────

/** The route's own words, which no filter may set. */
const NOT_FILTERS = ["view", "format", "page", "per", "programs", "field", "grain", "preset", "lens", "focus"] as const;

const isBlank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const slim = (row: unknown) => (row && typeof row === "object" && !Array.isArray(row) ? Object.fromEntries(Object.entries(row).filter(([, v]) => !isBlank(v))) : row);
/** A share or an average to three places: the rest of its digits say nothing to a reader. */
const rounded = <T>(value: T): T => JSON.parse(JSON.stringify(value), (_, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)) as T;

/** Court rows with each court, judge, nationality and case type by name: the search answers its own codes. */
async function namedCourtRows(rows: unknown[]): Promise<unknown[]> {
  const { courtNames } = await import("@/lib/db/eoirDecisions");
  const { names } = await courtNames();
  const nameOf = new Map(names.map((n) => [`${n.dim} ${n.code}`, n.name]));
  return rows.map((row) => {
    const key = (row as { key?: Record<string, string> }).key;
    if (!key) return row;
    const said = Object.entries(key).map(([dim, code]) => [dim, (NAME_DIMS as readonly string[]).includes(dim) ? courtValueLabel(dim as (typeof NAME_DIMS)[number], code, nameOf.get(`${dim} ${code}`)) : code]);
    return { ...(row as object), key: Object.fromEntries(said) };
  });
}

/** What the search route answered, cut to what a reply needs. */
function answerOf(body: Record<string, unknown>, counted: boolean): Record<string, unknown> {
  const { rows, points, values, query, names, refused: _said, ...rest } = body as { rows?: unknown[]; points?: unknown[]; values?: unknown[]; query?: string; names?: unknown[]; refused?: unknown };
  return {
    ...(slim(rest) as Record<string, unknown>),
    ...(rows && !counted ? { rows: rows.slice(0, ROWS).map(slim) } : {}),
    ...(points ? { periods: points.slice(-PERIODS).map(slim) } : {}),
    ...(values ? { values: values.slice(0, VALUES) } : {}),
    ...(names ? { names: names.slice(0, VALUES).map(slim) } : {}),
    page: `${SITE_URL}/case-search${query ? `?${query}` : ""}`,
  };
}

/** Filters as they're sent: an "&" inside a value ("BERNSEN & LOEWY") is part of it unless a field's name follows. */
const filtersOf = (said: string | undefined): URLSearchParams => new URLSearchParams((said ?? "").replace(/&(?![a-z][\w-]*=)/gi, "%26"));

/** The boxes a DOL list takes a name in, each keyed on the page its words mean: whose names, and how a reply calls one. */
const NAMED_BOXES = { employer: { kind: "employer", noun: "employer" }, firm: { kind: "attorney", noun: "law firm" } } as const;

/** Each name box's words turned into the page they mean, the way the site's own boxes do; `missing` names one that means none. */
async function withNames(filters: URLSearchParams): Promise<{ filters: URLSearchParams; named: Record<string, string>; missing: string | null }> {
  const named: Record<string, string> = {};
  for (const [box, { kind, noun }] of Object.entries(NAMED_BOXES)) {
    const words = filters.get(box)?.trim();
    if (!words) continue;
    // Loaded when a name is asked for: the names are half a million rows held in memory.
    const { nameCandidates } = await import("@/lib/db/nameSuggest");
    const [top] = await nameCandidates(kind, words, 1);
    if (!top) return { filters, named, missing: `No ${noun} goes by "${words.slice(0, 60)}".` };
    filters.set(box, top.slug);
    named[box] = top.name;
  }
  return { filters, named, missing: null };
}

/** With a law firm asked for: how far the files that name firms run, or null for a list with no such day. */
async function firmsThrough(list: string): Promise<string | null> {
  const { filesThrough } = await import("@/lib/db/filesThrough");
  const day = await filesThrough(list as Parameters<typeof filesThrough>[0]);
  return day && `DOL names a law firm only in its files, which run through ${longDate(day)}. Newer decisions and open cases aren't in this count: say so when they ask past that day.`;
}

/** The longest code EOIR gives a court, a judge or a country. */
const CODE_LENGTH = 3;

/** The address one ask makes, and whether its rows may be shown. */
export function addressFor({ sort: sortSaid, ...ask }: MasterSearchInput & { list: string }): { params: URLSearchParams; refused: string[]; counted: boolean } {
  // "-employees" is how most searches write "highest first".
  const sort = sortSaid?.trim().replace(/^-(\w+)$/, "$1-desc").replace(/^\+(\w+)$/, "$1-asc");
  const refused: string[] = [];
  const typed = filtersOf(ask.filters);
  // The view, the page and its size are the ask's own, never a filter's.
  for (const k of NOT_FILTERS) typed.delete(k);
  const view = (name: string, params: URLSearchParams, counted = false) => {
    params.set("view", name);
    if (ask.period) params.set("grain", ask.period);
    if (ask.compare) params.set("preset", ask.compare);
    if (ask.dates) params.set("lens", ask.dates);
    if (ask.words) params.set("q", ask.words);
    params.set("per", String(ROWS));
    if (ask.page) params.set("page", String(ask.page));
    return { params, refused, counted };
  };
  const set = recordSet(ask.list);
  if (set) {
    if (ask.by) typed.set("by", ask.by);
    if (sort) typed.set("sort", sort);
    return view(ask.compare ? "record-compare" : ask.period ? "record-series" : "records", searchAddress(set, typed, refused));
  }
  refused.push(...unknownFilters(ask.list, typed));
  const firm = typed.get("firm");
  if (firm) typed.set("firm_slug", firm);
  typed.delete("firm");
  typed.set("programs", ask.list);
  if (ask.list === "courts") {
    // A court, judge or country is asked for by name, and the search takes its own codes: words are sent as words ("~").
    for (const dim of NAME_DIMS) {
      const said = typed.get(dim);
      if (said && said.length > CODE_LENGTH && !said.startsWith("~")) typed.set(dim, `~${said}`);
    }
    if (sort) typed.set("court_sort", sort);
    if (ask.by) typed.set("group_by", ask.by);
    return view(ask.words && !ask.by ? "court-names" : "courts", typed);
  }
  if (sort) typed.set("sort", sort);
  // One field at a time: the site's case search counts by one filter within the others.
  const by = ask.by?.split(",")[0]?.trim();
  if (by) typed.set("field", by);
  return view(by ? "facets" : ask.compare ? "compare" : ask.period ? "series" : "list", typed, ask.list === "uscis");
}

const UNREAD = "The search couldn't be read just now.";

/** Whether an answer found nothing: a list's total is a number, a record's holds `n`, the courts' holds `decisions`. */
function foundNothing(total: unknown): boolean {
  const n = total && typeof total === "object" ? ((total as { n?: unknown }).n ?? (total as { decisions?: unknown }).decisions) : total;
  return n === 0;
}

type SearchRoute = (request: Request) => Promise<Response>;
const NEWEST_KEPT_MS = 60 * 60_000;
const newestKept = new Map<string, { at: number; newest: string | null }>();

/**
 * The newest day or month a list holds, so "last month" of a table its publisher has let fall behind is answered with
 * the month it stops at. Null for a list with no date, and for one read a few values of something else at a time (a
 * letter): a list read by its own date opens on its newest.
 */
async function newestIn(set: RecordSet, get: SearchRoute): Promise<string | null> {
  const time = timeDateOf(set, {});
  if (!time || (set.bound && set.bound.field !== time.field.key)) return null;
  const kept = newestKept.get(set.key);
  if (kept && Date.now() - kept.at < NEWEST_KEPT_MS) return kept.newest;
  const params = searchAddress(set, new URLSearchParams({ sort: `${time.field.key}-desc` }), []);
  params.set("view", "records");
  params.set("per", "1");
  const res = await get(new Request(`${SITE_URL}/api/search?${params}`));
  if (!res.ok) return null;
  const { rows } = (await res.json()) as { rows?: { values?: Record<string, unknown> }[] };
  const value = rows?.[0]?.values?.[time.field.key];
  const newest = typeof value === "string" || typeof value === "number" ? String(value) : null;
  newestKept.set(set.key, { at: Date.now(), newest });
  return newest;
}

/** `ip` is the visitor's address, which the route counts these reads against, with the searches they make on the site. */
export async function masterSearch(ask: MasterSearchInput, ip: string | null): Promise<Record<string, unknown>> {
  const known = ask.list ? (CASES.some((c) => c.key === ask.list) || recordSet(ask.list) ? ask.list : null) : null;
  if (!known) {
    const found = listsFor(ask.about ?? ask.list?.replaceAll("-", " ") ?? "");
    if (found.length === 0) return { found: false, message: "No list fits those words.", suggestion: "Ask again with other words for the same thing, or answer from another tool." };
    return { lists: found.map(describe), suggestion: "Ask again with one list, its filters, and by, period or compare." };
  }
  // A list sent with words that fit others and not it: a guess at the name, so the lists that do fit are given.
  const scores = ask.about ? scoresFor(ask.about) : [];
  if (scores.length > 0 && (scores.find((l) => l.key === known)?.score ?? 0) < scores[0]!.score * NEAR_ENOUGH) {
    return { error: `Not read: "${known}" isn't a list those words fit.`, lists: scores.slice(0, 3).map((l) => describe(l.key)), suggestion: "Ask again with the list that fits. To read the one you sent, leave about out." };
  }
  const { filters, named, missing } = recordSet(known) ? { filters: filtersOf(ask.filters), named: {}, missing: null } : await withNames(filtersOf(ask.filters));
  if (missing) return { error: missing, suggestion: "Ask them for the name as DOL prints it, or look it up with the employer and law firm search." };
  const { params, refused, counted } = addressFor({ ...ask, filters: String(filters), list: known });
  // Loaded when asked for: the search's engine is no part of a reply that doesn't search.
  const { GET } = await import("@/app/api/search/route");
  const res = await GET(new Request(`${SITE_URL}/api/search?${params}`, { headers: ip ? { "x-real-ip": ip } : {} }));
  const body = (await res.json()) as Record<string, unknown>;
  // Another list doesn't hold the same figure: one question went through six of them and ran out of time.
  if (res.status >= 500) return { error: String(body.error ?? UNREAD), suggestion: "Narrow it once if it says to. Otherwise say it couldn't be read and give the search page: don't look for the same figure in another list." };
  if (!res.ok) return { error: String(body.error ?? UNREAD), fields: describe(known), suggestion: "Fix what it names and ask again, or tell the person." };
  const said = [...refused, ...((body.refused as string[] | undefined) ?? [])];
  // A filter that wasn't used would leave a figure for more than was asked, so none is given: the ask is made again.
  if (said.some((s) => s.includes("left out")))
    return { error: "Not answered: a filter wasn't understood, and without it the figure would cover more than was asked.", why: said, fields: describe(known, CHOICES_AFTER_A_MISS), suggestion: "Correct the filter and ask again." };
  const answer = rounded(answerOf(known === "courts" && Array.isArray(body.rows) ? { ...body, rows: await namedCourtRows(body.rows) } : body, counted));
  const set = recordSet(known);
  const newest = set ? await newestIn(set, GET) : null;
  const firms = "firm" in named ? await firmsThrough(known) : null;
  return {
    source: set?.source ?? "PERM Tracker's search",
    ...(newest ? { newestThisRecordHolds: newest } : {}),
    ...(Object.keys(named).length ? { named } : {}),
    ...(firms ? { firms } : {}),
    ...answer,
    ...(said.length ? { note: said.join(". ") } : {}),
    ...(foundNothing(body.total) ? { suggestion: "Nothing here matches. Say the search found none for those exact filters, never that none exist, and name what may be spelled another way or past the newest day this record holds." } : {}),
    ...(counted && !ask.by && !ask.period && !ask.compare ? { rows: "The numbers themselves are on the page." } : {}),
  };
}
