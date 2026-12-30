/**
 * Keeps an assistant's answer small enough to be read: an app saves a very large tool result to a file instead of
 * showing it to the model. Only the connector at /mcp shortens; /v1 always answers whole.
 *
 * Long lists are cut, never figures: first dated series to their newest twelve, then a long table to the newest
 * periods of each of its rows' subjects, then the heaviest list by half until the answer fits. What says where a
 * figure came from is never cut, and what was cut is said beside the data.
 */

/** The most characters an answer's data takes, by operation; the rest answer within the default. */
export const ANSWER_LIMIT = 24_000;
const RECEIPT_LIMIT = 11_000;
const LIMITS: Readonly<Record<string, number>> = { getReceiptBlocks: RECEIPT_LIMIT, getReceiptBlock: RECEIPT_LIMIT, getReceiptMonths: RECEIPT_LIMIT };

const SERIES_KEPT = 12;
const FEWEST_KEPT = 3;
/** Keys of a series over time, one row per value. */
const SERIES_KEYS = ["month", "day", "date", "week", "quarter", "fy", "fiscalYear", "year", "asOf"] as const;
/** Keys a list is in order of, so its newest end is the one kept. A receipt block's number rises with time. */
const ORDER_KEYS = [...SERIES_KEYS, "block"] as const;
/** What says where figures came from, or what's missing from them, is never cut. */
const NEVER_CUT = /(^|\.)(sources?|official|links|caveats|notes?|missing|unreadable|refused|^posts)$/;
/** Newest periods kept of each subject in a long table, tried in turn. */
const PERIODS_KEPT = [8, 4, 2, 1];
/** The most left-out rows named beside a list. */
const NAMED = 150;

export interface Cut {
  path: string;
  kept: number;
  of: number;
  newest: boolean;
  /** Addresses or ids of the rows left out, when they're few enough to name. */
  left?: string[];
}

interface Found {
  list: unknown[];
  pattern: string;
  bytes: number;
  set: (next: unknown[]) => void;
}

const size = (v: unknown) => JSON.stringify(v)?.length ?? 0;

/** The key a list is in order of, and whether it rises, or null when it isn't a series. */
function orderOf(list: readonly unknown[], keys: readonly string[] = ORDER_KEYS): { key: string; rising: boolean } | null {
  const first = list[0] as Record<string, unknown> | null;
  const last = list[list.length - 1] as Record<string, unknown> | null;
  if (!first || !last || typeof first !== "object") return null;
  const key = keys.find((k) => first[k] != null && last[k] != null && first[k] !== last[k]);
  return key ? { key, rising: compare(first[key], last[key]) < 0 } : null;
}

const compare = (a: unknown, b: unknown) => String(a).localeCompare(String(b), "en", { numeric: true });

function isSeries(list: readonly unknown[]): boolean {
  const order = orderOf(list, SERIES_KEYS);
  return order !== null && new Set(list.map((r) => (r as Record<string, unknown>)[order.key])).size === list.length;
}

function listsIn(node: unknown, pattern: string, out: Found[]): void {
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    const at = Array.isArray(node) ? `${pattern}[]` : pattern ? `${pattern}.${k}` : k;
    if (NEVER_CUT.test(at)) continue;
    if (Array.isArray(v)) {
      out.push({ list: v, pattern: at, bytes: size(v), set: (next) => void ((node as Record<string, unknown>)[k] = next) });
    }
    listsIn(v, at, out);
  }
}

/** Cut every list of one pattern to `keep` of its length, saying so once. */
function cut(lists: readonly Found[], keep: (length: number) => number, cuts: Map<string, Cut>): void {
  for (const f of lists) {
    const n = keep(f.list.length);
    if (n >= f.list.length) continue;
    const order = orderOf(f.list);
    const next = order?.rising ? f.list.slice(-n) : f.list.slice(0, n);
    f.set(next);
    note(cuts, f, next, order !== null);
  }
}

function note(cuts: Map<string, Cut>, f: Found, next: readonly unknown[], newest: boolean): void {
  const was = cuts.get(f.pattern);
  const namesOf = (rows: readonly unknown[]) =>
    rows.map((r) => (r as { slug?: unknown; id?: unknown } | null) ?? {}).map((r) => r.slug ?? r.id).filter((s): s is string => typeof s === "string");
  const stayed = new Set(namesOf(next));
  const left = [...new Set([...(was?.left ?? []), ...namesOf(f.list).filter((s) => !stayed.has(s))])];
  cuts.set(f.pattern, { path: f.pattern, kept: Math.max(next.length, 0), of: Math.max(f.list.length, was?.of ?? 0), newest, ...(left.length ? { left } : {}) });
}

/** A long table of periods keeps each subject's newest `keep` of them, so no subject drops out. */
function newestPeriods(f: Found, keep: number, cuts: Map<string, Cut>): void {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of f.list as Record<string, unknown>[]) {
    const subject = JSON.stringify([row.table, row.breakdown, row.item, row.item2, row.measure, row.span]);
    groups.set(subject, [...(groups.get(subject) ?? []), row]);
  }
  const kept = new Set([...groups.values()].flatMap((rows) => [...rows].sort((a, b) => compare(b.period, a.period)).slice(0, keep)));
  const next = f.list.filter((r) => kept.has(r as Record<string, unknown>));
  if (next.length === f.list.length) return;
  f.set(next);
  note(cuts, f, next, true);
}

/** The heaviest pattern that can still be cut; a list inside its items goes first when it's most of the weight. */
function heaviest(found: readonly Found[]): string | null {
  const weight = new Map<string, number>();
  for (const f of found) if (f.list.length > FEWEST_KEPT) weight.set(f.pattern, (weight.get(f.pattern) ?? 0) + f.bytes);
  let pick = [...weight].sort((a, b) => b[1] - a[1])[0];
  while (pick) {
    const [pattern, bytes] = pick;
    const inner = [...weight].filter(([p, b]) => p.startsWith(`${pattern}[]`) && b > bytes / 2).sort((a, b) => b[1] - a[1])[0];
    if (!inner) return pattern;
    pick = inner;
  }
  return null;
}

interface Post {
  slug: string;
  scheduling?: Record<string, { asPrinted?: string } | null> | null;
  issuedLast12Months?: number | null;
}

const without = (node: unknown, key: string) => (node ? Object.fromEntries(Object.entries(node).filter(([k]) => k !== key)) : node);

/**
 * Directories keep every entry and slim each one: the record lists to their fields' keys (they hold no figure, and a
 * list's read names its source), the consulates to each line's printed month and the year's visas.
 */
const SLIMMED: Readonly<Record<string, { to: (data: Record<string, unknown>) => Record<string, unknown>; said: string }>> = {
  listRecordLists: {
    said: "Each list's fields are given by key alone.",
    to: (data) => ({
      lists: (data.lists as { list: string; name: string; fields: { key: string }[] }[]).map((l) => ({ list: l.list, name: l.name, fields: l.fields.map((f) => f.key).join(", ") })),
    }),
  },
  listConsulates: {
    said: "Each consulate is given by its printed lines and visas of the last 12 months, and by slug answers whole. Refusal grounds, work visas by consulate and the 75-country months are left to their pages.",
    to: ({ workVisaPosts: _workVisaPosts, refusalsWorldwide, seventyFiveCountries, ...data }) => ({
      ...data,
      refusalsWorldwide: without(refusalsWorldwide, "grounds"),
      seventyFiveCountries: without(seventyFiveCountries, "months"),
      posts: (data.posts as Post[] | undefined)?.map((p) => ({
        slug: p.slug,
        ...Object.fromEntries(Object.entries(p.scheduling ?? {}).map(([line, at]) => [line, at?.asPrinted ?? null])),
        issuedLast12Months: p.issuedLast12Months ?? null,
      })),
    }),
  },
};

export function compact(operation: string, data: Record<string, unknown>): { data: Record<string, unknown>; cuts: Cut[]; slimmed: string | null } {
  const limit = LIMITS[operation] ?? ANSWER_LIMIT;
  const cuts = new Map<string, Cut>();
  if (size(data) <= limit) return { data, cuts: [], slimmed: null };
  const slim = SLIMMED[operation];
  const out = structuredClone(slim ? slim.to(data) : data);
  const find = () => {
    const found: Found[] = [];
    listsIn(out, "", found);
    return found;
  };

  const series = find()
    .filter((f) => f.list.length > SERIES_KEPT && isSeries(f.list))
    .sort((a, b) => b.bytes - a.bytes);
  for (const pattern of new Set(series.map((f) => f.pattern))) {
    if (size(out) <= limit) break;
    cut(find().filter((f) => f.pattern === pattern && isSeries(f.list)), () => SERIES_KEPT, cuts);
  }
  for (const keep of PERIODS_KEPT) {
    if (size(out) <= limit) break;
    for (const f of find()) if ((f.list[0] as { period?: unknown } | null)?.period != null) newestPeriods(f, keep, cuts);
  }
  while (size(out) > limit) {
    const found = find();
    const pattern = heaviest(found);
    if (!pattern) break;
    cut(found.filter((f) => f.pattern === pattern), (n) => (n > FEWEST_KEPT ? Math.max(FEWEST_KEPT, Math.ceil(n / 2)) : n), cuts);
  }
  return { data: out, cuts: [...cuts.values()], slimmed: slim?.said ?? null };
}

/** The sentence beside a shortened answer: what's short, and where the whole of it is. */
export function shortenedWords(cuts: readonly Cut[], whole: string, slimmed: string | null = null): string {
  const parts = cuts.map((c) => `${c.path.replaceAll("[]", "")} (${c.kept} of ${c.of}${c.newest ? ", the newest" : ""})`);
  const named = cuts.flatMap((c) => (c.left && c.left.length <= NAMED ? [` Left out of ${c.path.replaceAll("[]", "")}: ${c.left.join(", ")}.`] : []));
  const short = parts.length ? `Some lists are shortened here: ${parts.join("; ")}.` : "This answer is shortened.";
  return `${short}${slimmed ? ` ${slimmed}` : ""} A narrower argument returns one part in full, and the whole answer is at ${whole} with a free key.${named.join("")}`;
}
