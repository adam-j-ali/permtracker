/**
 * The receipt numbers the sample checked in one block (/uscis-receipt-blocks/[block]/numbers): what the address asks
 * for (a status group, a form, a column to sort on and its direction, the page and its size), the address of any
 * other view, each filter's choices counted, and the statement that reads one page. Pure, so the page, the read and
 * their tests share one rule.
 *
 * Every filter and every order covers the whole block, never the page on screen: the statement narrows and orders
 * inside the block's receipt range (the table's primary key), and only then takes a page. Ties fall back to the
 * receipt number, which is unique, so paging through any order lists each number exactly once.
 *
 * The address keeps the names the page has always read (`?page=`, `?per=`, `?at=`) and the shared list names for the
 * rest (`?group=`, `?form=`, `?sort=`, `?dir=`, src/lib/lists/tableAddress.ts), so a link written before the filters
 * opens as it did.
 */
import { readTableView, tableViewPatch, type TableAddressShape } from "@/lib/lists/tableAddress";
import { BLOCK_MIX_GROUPS, BLOCK_NUMBERS_PER, SAMPLE_GROUP_WORD, sampleFormParam, sampleGroupParam, type BlockMixGroup } from "@/lib/uscisSample";

export const BLOCK_NUMBER_SORTS = ["receipt", "form", "status", "since", "checked"] as const;
export type BlockNumberSort = (typeof BLOCK_NUMBER_SORTS)[number];

/** The list's columns, in the table's order: the header's words, and which read newest first on the first press. */
export const BLOCK_NUMBER_COLUMNS: readonly { key: BlockNumberSort; label: string; descFirst?: boolean }[] = [
  { key: "receipt", label: "Receipt number" },
  { key: "form", label: "Form" },
  { key: "status", label: "Last status we saw" },
  { key: "since", label: "We first saw it", descFirst: true },
  { key: "checked", label: "We last checked it", descFirst: true },
];

const SHAPE: TableAddressShape = {
  prefix: "",
  sortKeys: BLOCK_NUMBER_SORTS,
  descFirst: (k) => BLOCK_NUMBER_COLUMNS.some((c) => c.key === k && c.descFirst),
  facetKeys: ["group", "form"],
  sizes: BLOCK_NUMBERS_PER,
  initialSort: "receipt",
  initialDesc: false,
};

export interface BlockNumbersAsk {
  /** A sample group (SAMPLE_GROUP_WORD's keys), or null for every status. */
  group: string | null;
  form: string | null;
  sort: BlockNumberSort;
  desc: boolean;
  /** 1-based. */
  page: number;
  per: number;
  /** The reader's own number, drawn in ink, when the address names one. */
  at: string | null;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** The address read: an unknown group, form, sort or size is the list's default, never an error. */
export function readBlockNumbersAsk(q: Query): BlockNumbersAsk {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) search.set(k, first(v));
  const view = readTableView(search.toString(), SHAPE);
  const at = first(q.at).trim().toUpperCase();
  return {
    group: sampleGroupParam(view.facets.group),
    form: sampleFormParam(view.facets.form),
    sort: view.sort as BlockNumberSort,
    desc: view.desc,
    page: view.page + 1,
    per: view.per ?? BLOCK_NUMBERS_PER[0],
    at: /^[A-Z]{3}\d{10}$/.test(at) ? at : null,
  };
}

/** The address of the block's list with `change` applied: only what differs from the defaults, a new choice at page 1. */
export function blockNumbersHref(block: string, ask: BlockNumbersAsk, change: Partial<BlockNumbersAsk>): string {
  const next = { ...ask, ...change };
  if (!("page" in change)) next.page = 1;
  const patch = tableViewPatch(
    {
      sort: next.sort,
      desc: next.desc,
      page: next.page - 1,
      per: next.per === BLOCK_NUMBERS_PER[0] ? null : next.per,
      facets: { ...(next.group ? { group: next.group } : {}), ...(next.form ? { form: next.form } : {}) },
    },
    SHAPE,
  );
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v);
  if (next.at) p.set("at", next.at);
  const s = p.toString();
  return `/uscis-receipt-blocks/${block}/numbers${s ? `?${s}` : ""}`;
}

/**
 * The list a group of a block's status bar opens: the block's numbers at that status, in one form when the bar draws
 * one. Undefined for "Other outcomes", which gathers several statuses, so no one list holds it.
 */
export function blockGroupHref(block: string, mixGroup: BlockMixGroup["key"], form?: string): string | undefined {
  const from = BLOCK_MIX_GROUPS.find((g) => g.key === mixGroup)?.from ?? [];
  if (from.length !== 1) return undefined;
  return blockNumbersHref(block, readBlockNumbersAsk({}), { group: from[0], form: form ?? null });
}

/** The block's checked numbers counted by status group and form (one row each pair), as the read gives them. */
export interface BlockCount {
  grp: string;
  form: string | null;
  n: number;
}

/**
 * Each filter's choices counted with the other filter applied, so a choice's count is what picking it lists: the
 * groups in the site's status order, the forms busiest first. `total` is what the address's filters keep, `all` the
 * block's every checked number.
 */
export function blockNumbersFacets(counts: readonly BlockCount[], ask: Pick<BlockNumbersAsk, "group" | "form">) {
  const group = new Map<string, number>();
  const form = new Map<string, number>();
  let total = 0;
  let all = 0;
  for (const c of counts) {
    all += c.n;
    const groupOk = !ask.group || c.grp === ask.group;
    const formOk = !ask.form || c.form === ask.form;
    if (groupOk && formOk) total += c.n;
    if (formOk) group.set(c.grp, (group.get(c.grp) ?? 0) + c.n);
    if (groupOk && c.form) form.set(c.form, (form.get(c.form) ?? 0) + c.n);
  }
  const order = Object.keys(SAMPLE_GROUP_WORD);
  const rank = (g: string) => (order.includes(g) ? order.indexOf(g) : order.length);
  return {
    total,
    all,
    groups: [...group].map(([grp, n]) => ({ grp, n })).sort((a, b) => rank(a.grp) - rank(b.grp) || a.grp.localeCompare(b.grp)),
    forms: [...form].map(([f, n]) => ({ form: f, n })).sort((a, b) => b.n - a.n || a.form.localeCompare(b.form)),
  };
}

/**
 * One page of the block's numbers, filtered and ordered by the database: bound parameters for every value the address
 * gave, and an order drawn only from this module's own columns. A form the sample couldn't read sorts last either way.
 * `block` may be any receipt range (convex/lib/receiptSlices.ts): the statement reads the numbers that start with it.
 */
export function blockNumbersStatement(
  block: string,
  ask: Pick<BlockNumbersAsk, "group" | "form" | "sort" | "desc" | "page" | "per">,
): { sql: string; args: (string | number)[] } {
  const where = ["receipt >= ?", "receipt < ?"];
  const args: (string | number)[] = [block, `${block}~`];
  if (ask.group) {
    where.push("grp = ?");
    args.push(ask.group);
  }
  if (ask.form) {
    where.push("form = ?");
    args.push(ask.form);
  }
  const dir = ask.desc ? "DESC" : "ASC";
  const groups = Object.keys(SAMPLE_GROUP_WORD);
  const order: Record<BlockNumberSort, string> = {
    receipt: `receipt ${dir}`,
    form: `form IS NULL, form ${dir}, receipt`,
    status: `CASE grp ${groups.map((_, i) => `WHEN ? THEN ${i}`).join(" ")} ELSE ${groups.length} END ${dir}, status ${dir}, receipt`,
    since: `since_on ${dir}, receipt`,
    checked: `checked_on ${dir}, receipt`,
  };
  if (ask.sort === "status") args.push(...groups);
  args.push(ask.per, Math.max(0, ask.page - 1) * ask.per);
  return {
    sql: `SELECT receipt, form, grp, status, checked_on, since_on FROM uscis_sample_cases
      WHERE ${where.join(" AND ")} ORDER BY ${order[ask.sort]} LIMIT ? OFFSET ?`,
    args,
  };
}
