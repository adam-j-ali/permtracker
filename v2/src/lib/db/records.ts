import "server-only";

import { crossingBySlug, crossingHref } from "@/lib/borderWaits";
import { postSlug } from "@convex/lib/consularReport";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { entityHref } from "@/lib/entityPayload";
import { periodOf, type Grain } from "@/lib/search/periods";
import { isWithheldQuery, nocase, parseWithheldEnv } from "@/lib/privacy/withheld";
import {
  fieldOf,
  pageRecords,
  planRecords,
  readRecordPage,
  recordSet,
  RECORD_SET_KEYS,
  setsForPage,
  sourceOf,
  unquoted,
  type Hidden,
  type RecordAnswer,
  type RecordAsk,
  type RecordRow,
  type RecordSet,
  type RowPage,
} from "@/lib/search/records";
import { recordCompare, recordSeries, timeDateOf, type CompareRequest, type Held, type RecordCompare, type RecordSeries } from "@/lib/search/recordTime";
import { easternDay } from "@/lib/time";
import { softFail } from "@/lib/softRead";
import { FORM_PAGES } from "@/lib/uscisForms";
import { officeHref, officePlace, USCIS_OFFICES } from "@/lib/uscisOffices";

import { heldReader } from "./heldRows";
import { linkTargets } from "./entityLinks";

/**
 * The master search's record lists as read from the site's database (src/lib/search/records.ts plans them;
 * src/lib/search/recordSets.ts declares them). Through the site's own client, so a name withheld at its owner's
 * request is masked here as on every page.
 *
 * An answer is held for ANSWER_TTL_MS under its own statement, so the same view asked again (a link, the next page's
 * count) isn't read again; the tables change at most once a night. Each row links to its page: a set's own slug, a
 * ranking's only where it has a page (`linked`), a printed spelling through the nightly map (linkTargets), and a row of
 * figures to the page that holds them (a USCIS form's, an office's, a bulletin month's: ROW_PAGES). A failed read
 * throws, never an empty answer.
 */

const ANSWER_TTL_MS = 10 * 60_000;
const ANSWERS_HELD = 300;
/** A read the page can't live without, but a slow one mustn't hold a read slot for the full 20 s. */
const READ_DEADLINE_MS = 12_000;

// A list of employers or law firms is a list of entities: a withheld one's row is left out, never shown masked
// (as the A to Z pages and the name suggestions do). Totals and counts by group carry no name and stay whole.
const answers = heldReader({ ttlMs: ANSWER_TTL_MS, max: ANSWERS_HELD, deadlineMs: READ_DEADLINE_MS, withheld: "drop" });
// Figures that name no one (a bulletin's cutoffs, USCIS's counts) read through the client's usual masking.
const figures = heldReader({ ttlMs: ANSWER_TTL_MS, max: ANSWERS_HELD, deadlineMs: READ_DEADLINE_MS });
const readerOf = (set: RecordSet) => (set.family ? answers.read : figures.read);

/** Words nothing is called: each as long as the one it stands for and more, so a read with them costs what any unknown name's does. */
const nobody = (v: string) => v.replace(/[a-z0-9]+/gi, (word) => `${"q".repeat(word.length)}zqx`);

/**
 * The search asks by a withheld entity's real name or slug: the box's words, a name field's letters, or a page. It is
 * then read as a name nobody has, so the answer, its dates, its notes and the time it takes are an unknown name's, the
 * database never sees the name, and nothing says a removal happened. Any other search comes back as it was.
 */
export function asNobody(set: RecordSet, ask: RecordAsk, text: string | null): { ask: RecordAsk; text: string | null } {
  const own = set.family === "firm" ? "attorney" : "employer";
  const filters = Object.fromEntries(
    Object.entries(ask.filters).map(([key, values]) => {
      const f = fieldOf(set, key);
      // A field naming the other kind (a firm's employers) is asked of that kind's list.
      const kind = f?.kind === "text" && f.names ? f.names : set.family && f && ((f.kind === "text" && f.words) || f.kind === "page") ? own : null;
      return [key, kind ? values.map((v) => (isWithheldQuery(kind, unquoted(v) ?? v) ? nobody(v) : v)) : values];
    }),
  );
  return { ask: { ...ask, filters }, text: set.family && text && isWithheldQuery(own, text) ? nobody(text) : text };
}

/**
 * The value a set read a few values at a time opens on: its bound's own (`open`, a first letter), else the bound
 * field's newest (a year, a posting day); null when there's no bound or none is held.
 */
async function newestOf(set: RecordSet): Promise<number | string | null> {
  if (!set.bound) return null;
  if (set.bound.open !== undefined) return set.bound.open;
  const f = fieldOf(set, set.bound.field)!;
  // One MAX alone, which SQLite answers from the index its table leads with; MIN and MAX together walk the table. A
  // "+" that keeps the field's filter off that index (for another's) would keep the MAX off it too, so it's dropped.
  const col = f.sql.startsWith("+") ? f.sql.slice(1) : f.sql;
  const got = await readerOf(set)(`SELECT MAX(${col}) AS v FROM ${sourceOf(set)}`, []);
  const raw = got[0]?.v;
  if (raw === null || raw === undefined || raw === "") return null;
  if (f.kind === "date" || (f.kind === "choice" && !f.numeric)) return String(raw);
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

/** A USCIS form's page ("I-485" to /uscis-processing-times/i-485), for the forms that have one. */
const FORM_HREF: ReadonlyMap<string, string> = new Map(FORM_PAGES.map((p) => [p.form.toUpperCase(), `/uscis-processing-times/${p.slug}`]));

/** A USCIS office's page by the name a reported case prints ("San Jose, California", scripts/lib_reported_steps.py). */
const OFFICE_HREF: ReadonlyMap<string, string | null> = new Map(USCIS_OFFICES.map((o) => [officePlace(o), officeHref(o.code)]));

/** A row's page drawn from its own values, by the kind its set names (records.ts RowPage). */
const ROW_PAGES: Record<RowPage, (v: RecordRow["values"]) => string | null> = {
  // An employment chart's month has its own page; the family charts are read on one page.
  "bulletin-month": (v) => {
    const month = typeof v.month === "string" ? v.month.slice(0, 7) : "";
    if (!ISO_MONTH_RE.test(month)) return null;
    return v.family === "family" ? "/visa-bulletin/family" : `/visa-bulletin/${month}`;
  },
  "uscis-form": (v) => FORM_HREF.get(String(v.form ?? "").toUpperCase()) ?? null,
  "border-crossing": (v) => (crossingBySlug(String(v.crossing ?? "")) ? crossingHref(String(v.crossing)) : null),
  "uscis-office": (v) => (typeof v.code === "string" ? officeHref(v.code) : null),
  // The office a reported case names, else its consulate.
  "reported-place": (v) =>
    OFFICE_HREF.get(String(v.office ?? "")) ?? (typeof v.consulate === "string" && v.consulate ? `/consular-posts/${postSlug(v.consulate)}` : null),
};

/** Each row's page: its own slug, a ranking's where it has one, a printed spelling's through the nightly map. */
async function linked(set: RecordSet, answer: RecordAnswer): Promise<RecordAnswer> {
  if (answer.group.length) return answer;
  const rowLink = set.rowLink;
  if (rowLink) {
    return {
      ...answer,
      rows: answer.rows.map((r) => {
        const href = "path" in rowLink ? rowLink.path : ROW_PAGES[rowLink.to](r.values);
        return href ? { ...r, href } : r;
      }),
    };
  }
  const link = set.link;
  if (!link) return answer;
  const slugOf = (r: RecordAnswer["rows"][number]) => {
    const s = r.values[link.slug];
    return typeof s === "string" && s ? s : null;
  };
  if (link.mapped) {
    const targets = await linkTargets(link.kind, answer.rows.map(slugOf));
    return {
      ...answer,
      rows: answer.rows.map((r) => {
        const page = targets.get(slugOf(r) ?? "");
        return page ? { ...r, href: entityHref(link.kind, page) } : r;
      }),
    };
  }
  return {
    ...answer,
    rows: answer.rows.map((r) => {
      const slug = slugOf(r);
      const ok = slug && (!link.linked || r.values.linked === 1);
      return ok ? { ...r, href: entityHref(link.kind, slug) } : r;
    }),
  };
}

/** One page of a search's set, with its count, totals and each row's page. */
export async function readRecords(typed: RecordAsk, typedText: string | null, page: number, per: number): Promise<RecordAnswer> {
  const set = recordSet(typed.set);
  if (!set) throw new Error(`No set is called "${typed.set}"`);
  const { ask, text } = asNobody(set, typed, typedText);
  if (set.index && !(await indexExists(set.index))) throw new NotBuiltYet(set);
  try {
    const newest = await newestOf(set);
    return await linked(set, await readRecordPage(ask, text, page, per, readerOf(set), newest, HIDDEN));
  } catch (e) {
    // A column the set's loader adds on its next run: the list is being added. Any other missing column is a fault.
    const m = e instanceof Error ? /no such column: ([\w.]+)/.exec(e.message) : null;
    if (m && set.pending?.includes(m[1]!.split(".").pop()!)) throw new NotBuiltYet(set);
    throw e;
  }
}

/**
 * The first day and the newest day a list's rows reach by the date counted by, no later than today: a bar or a
 * comparison ends where the data does, and says so. Each is one MIN or MAX of the bare column, which an index leading
 * with it answers without walking the table.
 */
async function heldOf(set: RecordSet, ask: RecordAsk): Promise<Held> {
  const { field, finest } = timeDateOf(set, ask)!;
  const col = field.sql.startsWith("+") ? field.sql.slice(1) : field.sql;
  const today = easternDay();
  // Today as the column writes a day: a fiscal year, a month, or the day.
  const now = finest === "fy" ? Number(periodOf(today, "fy").end.slice(0, 4)) : field.stored === "month" ? today.slice(0, 7) : today;
  const from = `FROM ${sourceOf(set)} WHERE ${set.base ? `${set.base} AND ` : ""}${col} <> ''`;
  const read = readerOf(set);
  const [low, high] = await Promise.all([
    read(`SELECT MIN(${col}) AS v ${from}`, []),
    read(`SELECT MAX(${col}) AS v ${from} AND ${col} <= ?`, [now]),
  ]);
  const day = (v: unknown, end: boolean): string | null => {
    if (v === null || v === undefined || v === "") return null;
    if (finest === "fy") return periodOf(`${Number(v)}-09-30`, "fy")[end ? "end" : "start"];
    const text = String(v);
    // A month printed alone, or a month's data: its first day, or its last.
    return finest === "month" || text.length === 7 ? periodOf(`${text.slice(0, 7)}-01`, "month")[end ? "end" : "start"] : text.slice(0, 10);
  };
  const asOf = day(high[0]?.v, true);
  return { since: day(low[0]?.v, false), asOf: asOf && asOf > today ? today : asOf };
}

/** A list with its dates: none for one without a time view, or one still being added. */
async function timeReadable(ask: RecordAsk): Promise<RecordSet> {
  const set = recordSet(ask.set);
  if (!set?.time) throw new NoTimeView();
  if (set.index && !(await indexExists(set.index))) throw new NotBuiltYet(set);
  return set;
}

/** A list's bars by period. */
export async function readRecordSeries(typed: RecordAsk, typedText: string | null, grain: Grain): Promise<RecordSeries> {
  const set = await timeReadable(typed);
  const { ask, text } = asNobody(set, typed, typedText);
  return recordSeries(ask, text, grain, await heldOf(set, ask), readerOf(set), HIDDEN);
}

/** Two periods of a list and the change between them. */
export async function readRecordCompare(typed: RecordAsk, typedText: string | null, request: CompareRequest): Promise<RecordCompare> {
  const set = await timeReadable(typed);
  const { ask, text } = asNobody(set, typed, typedText);
  return recordCompare(ask, text, request, await heldOf(set, ask), readerOf(set), HIDDEN);
}

/** A list that has no time view to read. */
export class NoTimeView extends Error {
  constructor() {
    super("This list has no dates to count by");
  }
}

/** Lists asked at once for one page: each is a short read by its index, and a page's reader shares the read slots. */
const LISTS_AT_ONCE = 4;

/**
 * The lists holding an employer's or a law firm's page, each with how many of its rows (Dec 26 2026): what the search
 * offers under a name, so it never opens an empty list. One that couldn't be read says so with no count (`n` null),
 * never that it holds nothing.
 */
export async function listsHolding(family: "employer" | "firm", slug: string): Promise<{ key: string; n: number | null }[]> {
  const sets = setsForPage(family);
  const out: { key: string; n: number | null }[] = [];
  for (let i = 0; i < sets.length; i += LISTS_AT_ONCE) {
    const some = sets.slice(i, i + LISTS_AT_ONCE);
    const counts = await Promise.all(some.map((set) => rowsHeld(set, slug).catch(softFail(`records.${set.key}`, null))));
    some.forEach((set, j) => {
      if (counts[j] !== 0) out.push({ key: set.key, n: counts[j]! });
    });
  }
  return out;
}

/** A page's rows in one list, as its button opens it; 0 for a withheld name and for a list still being added. */
async function rowsHeld(set: RecordSet, slug: string): Promise<number> {
  const { ask } = asNobody(set, pageRecords(set.key, slug), null);
  if (set.index && !(await indexExists(set.index))) return 0;
  const plan = planRecords(ask, null, 1, 1, await newestOf(set), HIDDEN);
  if (plan.empty) return 0;
  return Number((await readerOf(set)(plan.countSql, plan.countArgs))[0]?.n ?? 0);
}

/** Whether an index exists: one read of the schema, held like any answer. */
async function indexExists(name: string): Promise<boolean> {
  return (await figures.read("SELECT 1 AS ok FROM sqlite_master WHERE type = 'index' AND name = ?", [name])).length > 0;
}

/** A list read before its loader wrote a column it reads, or before the index its reads need exists. */
class NotBuiltYet extends Error {
  constructor(readonly set: RecordSet) {
    super(`${set.table} lacks a column or an index its reads need`);
  }
}

/**
 * A spelling as the statements compare it, in lower case: the search by NOCASE and the record lists by LOWER(TRIM()),
 * each of which folds ASCII capitals alone, never a space or an accented capital. So it's kept as printed, its ASCII
 * capitals folded, beside a full lower-case copy for a database whose LOWER folds every capital. The refresh puts every
 * printed spelling the masker takes in the lists (scripts/lib_withheld.py widened), so the statements find them all.
 */
const spellings = (s: string) => [nocase(s), s.trim().toLowerCase()];

/**
 * Every withheld entity by kind, every slug and spelling, from the same settings as the read layer's masker. A part
 * of a name or its words in another order ("smith law" in a withheld "Smith Law Group") can match one without naming
 * it whole, which the name gate can't see: so every statement a view runs (rows, totals, groups, the file) leaves its
 * rows out, and nothing in the answer says one matched. A firm's employers are matched one by one, a hidden one never.
 * The case search's lists sorted by a name read the same lists, with an employer's own case numbers (the masker masks
 * those by number alone; /api/search).
 */
export const HIDDEN: Hidden = (() => {
  const of = (kind: "employer" | "firm") => {
    const entries = parseWithheldEnv(process.env).filter((e) => e.kind === kind);
    return {
      slugs: [...new Set(entries.flatMap((e) => [e.slug, ...e.slugs].map((s) => s.toLowerCase())))],
      names: [...new Set(entries.flatMap((e) => [e.name, ...e.names].flatMap(spellings)))],
      cases: kind === "employer" ? [...new Set(entries.flatMap((e) => e.cases))] : [],
    };
  };
  return { employer: of("employer"), attorney: of("firm") };
})();

/** Forget every held answer (tests). */
export function resetRecordCachesForTests(): void {
  answers.clear();
  figures.clear();
}

/**
 * The set a missing table belongs to (before its loader's first run), or whose loader hasn't yet added a column it
 * reads, or whose index isn't made yet: said in words, never "nothing".
 */
export function recordsMissing(err: unknown): RecordSet | null {
  if (err instanceof NotBuiltYet) return err.set;
  const m = err instanceof Error ? /no such table: (\w+)/.exec(err.message) : null;
  if (!m) return null;
  return RECORD_SET_KEYS.map((k) => recordSet(k)!).find((s) => s.table === m[1]) ?? null;
}

