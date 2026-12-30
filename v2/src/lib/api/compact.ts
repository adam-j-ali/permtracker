/**
 * Keeps an assistant's answer small enough to be read: an app saves a very large tool result to a file instead of
 * showing it to the model. Only the connector at /mcp shortens; /v1 always answers whole.
 *
 * Long lists are cut, never figures: first dated series to their newest twelve, then the heaviest list by half until
 * the answer fits. What was cut is said beside the data.
 */

/** The most characters an answer's data takes, by operation; the rest answer within the default. */
export const ANSWER_LIMIT = 24_000;
const RECEIPT_LIMIT = 11_000;
const LIMITS: Readonly<Record<string, number>> = { getReceiptBlocks: RECEIPT_LIMIT, getReceiptBlock: RECEIPT_LIMIT, getReceiptMonths: RECEIPT_LIMIT };

const SERIES_KEPT = 12;
const FEWEST_KEPT = 3;
/** Keys a list is in order of, so its newest end is the one kept. A receipt block's number rises with time. */
const ORDER_KEYS = ["month", "day", "date", "week", "quarter", "fy", "fiscalYear", "year", "asOf", "block"] as const;

export interface Cut {
  path: string;
  kept: number;
  of: number;
  newest: boolean;
}

interface Found {
  list: unknown[];
  pattern: string;
  bytes: number;
  set: (next: unknown[]) => void;
}

const size = (v: unknown) => JSON.stringify(v)?.length ?? 0;

/** The key a list is in order of, and whether it rises, or null when it isn't a series. */
function orderOf(list: readonly unknown[]): { rising: boolean } | null {
  const first = list[0] as Record<string, unknown> | null;
  const last = list[list.length - 1] as Record<string, unknown> | null;
  if (!first || !last || typeof first !== "object") return null;
  const key = ORDER_KEYS.find((k) => first[k] != null && last[k] != null && first[k] !== last[k]);
  return key ? { rising: String(first[key]).localeCompare(String(last[key]), "en", { numeric: true }) < 0 } : null;
}

function listsIn(node: unknown, pattern: string, out: Found[]): void {
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    const at = Array.isArray(node) ? `${pattern}[]` : pattern ? `${pattern}.${k}` : k;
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
    f.set(order?.rising ? f.list.slice(-n) : f.list.slice(0, n));
    const was = cuts.get(f.pattern);
    cuts.set(f.pattern, { path: f.pattern, kept: Math.max(n, was?.kept ?? 0), of: Math.max(f.list.length, was?.of ?? 0), newest: order !== null });
  }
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

/** The record lists' own catalogue keeps every list and field, by key alone. */
function fieldKeys(data: Record<string, unknown>): Record<string, unknown> {
  const lists = data.lists as { list: string; name: string; fields: { key: string }[] }[];
  return { lists: lists.map((l) => ({ list: l.list, name: l.name, fields: l.fields.map((f) => f.key).join(", ") })) };
}

export function compact(operation: string, data: Record<string, unknown>): { data: Record<string, unknown>; cuts: Cut[] } {
  const limit = LIMITS[operation] ?? ANSWER_LIMIT;
  const cuts = new Map<string, Cut>();
  if (size(data) <= limit) return { data, cuts: [] };
  if (operation === "listRecordLists") return { data: fieldKeys(data), cuts: [] };
  const out = structuredClone(data);
  const find = () => {
    const found: Found[] = [];
    listsIn(out, "", found);
    return found;
  };

  const series = find()
    .filter((f) => f.list.length > SERIES_KEPT && orderOf(f.list))
    .sort((a, b) => b.bytes - a.bytes);
  for (const pattern of new Set(series.map((f) => f.pattern))) {
    if (size(out) <= limit) break;
    cut(find().filter((f) => f.pattern === pattern && orderOf(f.list)), () => SERIES_KEPT, cuts);
  }
  while (size(out) > limit) {
    const found = find();
    const pattern = heaviest(found);
    if (!pattern) break;
    cut(found.filter((f) => f.pattern === pattern), (n) => (n > FEWEST_KEPT ? Math.max(FEWEST_KEPT, Math.ceil(n / 2)) : n), cuts);
  }
  return { data: out, cuts: [...cuts.values()] };
}

/** The sentence beside a shortened answer: what's short, and where the whole of it is. */
export function shortenedWords(cuts: readonly Cut[], whole: string): string {
  const parts = cuts.map((c) => `${c.path.replaceAll("[]", "")} (${c.kept} of ${c.of}${c.newest ? ", the newest" : ""})`);
  return `Some lists are shortened here: ${parts.join("; ")}. A narrower argument returns one part in full, and the whole answer is at ${whole} with a free key.`;
}
