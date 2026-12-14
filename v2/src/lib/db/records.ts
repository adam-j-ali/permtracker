import "server-only";

import { entityHref } from "@/lib/entityPayload";
import { isWithheldQuery, parseWithheldEnv, type WithheldEntry } from "@/lib/privacy/withheld";
import {
  fieldOf,
  planRecords,
  readRecordPage,
  recordSet,
  RECORD_SET_KEYS,
  sortOf,
  type RecordAnswer,
  type RecordAsk,
  type RecordSet,
} from "@/lib/search/records";

import { LIKE_ESCAPE, likeContains } from "./like";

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
  if (await withheldMatched(set, ask, text, newest)) return noMatch(set, ask, page, per);
  return linked(set, await readRecordPage(ask, text, page, per, answers.read, newest));
}

/** Every withheld entry, read from the same settings as the read layer's masker. */
const WITHHELD: readonly WithheldEntry[] = parseWithheldEnv(process.env);
/** A name as the masker compares it: case and spacing don't count. */
const squash = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const holes = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/**
 * Words asked of a list (the box's, or a text filter's letters) can match a withheld entity without naming it whole
 * ("smith law" in a withheld "Smith Law Group"), which the name gate can't see. The read layer drops its row, but the
 * totals and the counts by group would still hold it, and say it's there. So a view with words is first asked, over
 * exactly the rows it matches, whether any is a withheld entity's own (by any slug or spelling the masker knows) or
 * names one in a field of the other kind (a firm's employers): then it answers "no match", counts and file included.
 */
export async function withheldMatched(set: RecordSet, ask: RecordAsk, text: string | null, newest: number | null): Promise<boolean> {
  const worded = !!text?.trim() || set.fields.some((f) => f.kind === "text" && (ask.filters[f.key]?.length ?? 0) > 0);
  if (!worded || !WITHHELD.length) return false;
  const kindOf = (k: "employer" | "attorney") => (k === "attorney" ? "firm" : "employer");
  const own = WITHHELD.filter((e) => e.kind === kindOf(set.family === "firm" ? "attorney" : "employer"));
  const parts: string[] = [];
  const args: (string | number)[] = [];
  if (own.length) {
    const slugs = [...new Set(own.flatMap((e) => e.slugs))];
    const names = [...new Set(own.flatMap((e) => e.names.map(squash)))];
    parts.push(`${set.link.slug} IN (${holes(slugs.length)})`, `LOWER(TRIM(${fieldOf(set, set.title)!.sql})) IN (${holes(names.length)})`);
    args.push(...slugs, ...names);
  }
  for (const f of set.fields) {
    if (f.kind !== "text" || !f.names || !(ask.filters[f.key]?.length)) continue;
    for (const name of new Set(WITHHELD.filter((e) => e.kind === kindOf(f.names!)).flatMap((e) => e.names))) {
      parts.push(`${f.sql} LIKE ? ${LIKE_ESCAPE}`);
      args.push(likeContains(name));
    }
  }
  if (!parts.length) return false;
  const plan = planRecords(ask, text, 1, 1, newest);
  if (plan.empty) return false;
  const where = [...plan.conditions, `(${parts.join(" OR ")})`].join(" AND ");
  // A count alone, so the answer carries no name for the read layer to drop.
  const got = await answers.read(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${set.table} WHERE ${where} LIMIT 1) AS hit`, [
    ...plan.conditionArgs,
    ...args,
  ]);
  return Number(got[0]?.n ?? 0) > 0;
}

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
