import "server-only";

import { entityHref } from "@/lib/entityPayload";
import { isWithheldQuery, parseWithheldEnv } from "@/lib/privacy/withheld";
import {
  fieldOf,
  readRecordPage,
  recordSet,
  RECORD_SET_KEYS,
  sortOf,
  type Hidden,
  type RecordAnswer,
  type RecordAsk,
  type RecordSet,
} from "@/lib/search/records";

import { heldReader } from "./heldRows";
import { linkTargets } from "./entityLinks";

/**
 * The master search's record lists as read from the site's database (src/lib/search/records.ts plans them;
 * src/lib/search/recordSets.ts declares them). Through the site's own client, so a name withheld at its owner's
 * request is masked here as on every page.
 *
 * An answer is held for ANSWER_TTL_MS under its own statement, so the same view asked again (a link, the next page's
 * count) isn't read again; the tables change at most once a night. Each row links to its page: a set's own slug, a
 * ranking's only where it has a page (`linked`), and a printed spelling through the nightly map (linkTargets). A failed
 * read throws, never an empty answer.
 */

const ANSWER_TTL_MS = 10 * 60_000;
const ANSWERS_HELD = 300;
/** A read the page can't live without, but a slow one mustn't hold a read slot for the full 20 s. */
const READ_DEADLINE_MS = 12_000;

// A list of employers or law firms is a list of entities: a withheld one's row is left out, never shown masked
// (as the A to Z pages and the name suggestions do). Totals and counts by group carry no name and stay whole.
const answers = heldReader({ ttlMs: ANSWER_TTL_MS, max: ANSWERS_HELD, deadlineMs: READ_DEADLINE_MS, withheld: "drop" });

/**
 * The search asks by a withheld entity's real name or slug: the box's words, a name field's letters, or a page. It
 * then answers "no match", never the next-closest rows, as the name suggestions and the case search do.
 */
export function withheldAsked(set: RecordSet, ask: RecordAsk, text: string | null): boolean {
  // A field naming the other kind (a firm's employers) is asked of that kind's list.
  for (const f of set.fields) {
    if (f.kind === "text" && f.names && (ask.filters[f.key] ?? []).some((v) => isWithheldQuery(f.names!, v))) return true;
  }
  const kind = set.family === "firm" ? "attorney" : "employer";
  const asked = [
    text,
    ...set.fields.filter((f) => (f.kind === "text" && f.words) || f.kind === "page").flatMap((f) => ask.filters[f.key] ?? []),
  ];
  return asked.some((v) => !!v && isWithheldQuery(kind, v));
}

/** The bound field's newest value (a set read a few years at a time opens on its newest), or null. */
async function newestOf(set: RecordSet): Promise<number | null> {
  if (!set.bound) return null;
  const f = fieldOf(set, set.bound.field)!;
  // One MAX alone, which SQLite answers from the index its table leads with; MIN and MAX together walk the table.
  const got = await answers.read(`SELECT MAX(${f.sql}) AS v FROM ${set.table}`, []);
  const v = Number(got[0]?.v);
  return Number.isFinite(v) && got[0]?.v !== null ? v : null;
}

/** Each row's page: its own slug, a ranking's where it has one, a printed spelling's through the nightly map. */
async function linked(set: RecordSet, answer: RecordAnswer): Promise<RecordAnswer> {
  if (answer.group.length) return answer;
  const slugOf = (r: RecordAnswer["rows"][number]) => {
    const s = r.values[set.link.slug];
    return typeof s === "string" && s ? s : null;
  };
  if (set.link.mapped) {
    const targets = await linkTargets(set.link.kind, answer.rows.map(slugOf));
    return {
      ...answer,
      rows: answer.rows.map((r) => {
        const page = targets.get(slugOf(r) ?? "");
        return page ? { ...r, href: entityHref(set.link.kind, page) } : r;
      }),
    };
  }
  return {
    ...answer,
    rows: answer.rows.map((r) => {
      const slug = slugOf(r);
      const ok = slug && (!set.link.linked || r.values.linked === 1);
      return ok ? { ...r, href: entityHref(set.link.kind, slug) } : r;
    }),
  };
}

/** An answer with nothing in it, read from nothing. */
function noMatch(set: RecordSet, ask: RecordAsk, page: number, per: number): RecordAnswer {
  return { set: set.key, group: [...ask.group], sort: sortOf(set, ask), page, per, refused: [], rows: [], groups: 0, total: { n: 0, sums: {} } };
}

/** One page of a search's set, with its count, totals and each row's page. */
export async function readRecords(ask: RecordAsk, text: string | null, page: number, per: number): Promise<RecordAnswer> {
  const set = recordSet(ask.set);
  if (!set) throw new Error(`No set is called "${ask.set}"`);
  if (withheldAsked(set, ask, text)) return noMatch(set, ask, page, per);
  const newest = await newestOf(set);
  return linked(set, await readRecordPage(ask, text, page, per, answers.read, newest, HIDDEN));
}

/** A name as the masker compares it: case and spacing don't count (convex/lib/withheldNames.ts squash). */
const squash = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Every withheld entity by kind, every slug and spelling, from the same settings as the read layer's masker. A part
 * of a name or its words in another order ("smith law" in a withheld "Smith Law Group") can match one without naming
 * it whole, which the name gate can't see: so every statement a view runs (rows, totals, groups, the file) leaves its
 * rows out, and nothing in the answer says one matched. A firm's employers are matched one by one, a hidden one never.
 */
export const HIDDEN: Hidden = (() => {
  const of = (kind: "employer" | "firm") => {
    const entries = parseWithheldEnv(process.env).filter((e) => e.kind === kind);
    return {
      slugs: [...new Set(entries.flatMap((e) => [e.slug, ...e.slugs].map((s) => s.toLowerCase())))],
      names: [...new Set(entries.flatMap((e) => [e.name, ...e.names].map(squash)))],
    };
  };
  return { employer: of("employer"), attorney: of("firm") };
})();

/** Forget every held answer (tests). */
export function resetRecordCachesForTests(): void {
  answers.clear();
}

/** The set a missing table belongs to (before its loader's first run): said in words, never "nothing". */
export function recordsMissing(err: unknown): RecordSet | null {
  const m = err instanceof Error ? /no such table: (\w+)/.exec(err.message) : null;
  if (!m) return null;
  return RECORD_SET_KEYS.map((k) => recordSet(k)!).find((s) => s.table === m[1]) ?? null;
}

