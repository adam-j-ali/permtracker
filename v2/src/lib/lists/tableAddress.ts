/**
 * A table's view in the address: its sort and direction, its filters, its page, its rows a page and its search, so a
 * reload, a shared link and the Back button land on the view the reader was looking at.
 *
 * Every name is optional and every value is checked: a sort the table doesn't have, a page size it doesn't offer or a
 * page that isn't a whole number reads as the table's own default, so an address written before a column was renamed
 * still opens the table. A filter is kept as written; on a list without that value it matches nothing, and the table
 * says so, which is the honest answer to the address.
 *
 * Two tables on one page each take a prefix ("exits" reads `exits-sort`, `exits-page`), so neither reads the other's.
 * A table's own default view writes nothing, so the address stays as short as the reader left it.
 */

export interface TableView {
  sort: string;
  desc: boolean;
  /** 0-based. */
  page: number;
  /** The rows a page the reader picked, or null for the screen's default. */
  per: number | null;
  /** Filter key to the value picked. */
  facets: Record<string, string>;
  q: string;
}

export interface TableAddressShape {
  /** "" for a page's one table; a word for each of two or more, which every name then starts with. */
  prefix: string;
  sortKeys: readonly string[];
  /** Which sorts read largest or newest first on the first press (numbers, dates). */
  descFirst: (key: string) => boolean;
  facetKeys: readonly string[];
  /** The page sizes the table offers; 0 is every row on one page, written `all`. */
  sizes: readonly number[];
  initialSort: string;
  /** The direction the initial sort opens in. */
  initialDesc: boolean;
}

/** A value read from the address is never longer than this; a longer one is no value the table offers. */
const VALUE_MAX = 200;

/** The address names a table reads, for its sort, direction, page, rows a page, search and each filter. */
export function tableParamNames(prefix: string, facetKeys: readonly string[]) {
  const n = (k: string) => (prefix ? `${prefix}-${k}` : k);
  return {
    sort: n("sort"),
    dir: n("dir"),
    page: n("page"),
    per: n("per"),
    q: n("q"),
    facet: Object.fromEntries(facetKeys.map((k) => [k, n(k)])) as Record<string, string>,
  };
}

export function readTableView(search: string, shape: TableAddressShape): TableView {
  const p = new URLSearchParams(search);
  const names = tableParamNames(shape.prefix, shape.facetKeys);
  const get = (k: string) => {
    const v = (p.get(k) ?? "").trim();
    return v.length > 0 && v.length <= VALUE_MAX ? v : "";
  };
  const asked = get(names.sort);
  const sort = asked && shape.sortKeys.includes(asked) ? asked : shape.initialSort;
  const dir = get(names.dir);
  const desc = dir === "asc" ? false : dir === "desc" ? true : sort === shape.initialSort ? shape.initialDesc : shape.descFirst(sort);
  const pageNo = Number(get(names.page));
  const page = Number.isInteger(pageNo) && pageNo >= 1 ? pageNo - 1 : 0;
  const perRaw = get(names.per);
  const perNo = perRaw === "all" ? 0 : Number(perRaw);
  const per = perRaw && shape.sizes.includes(perNo) ? perNo : null;
  const facets: Record<string, string> = {};
  for (const key of shape.facetKeys) {
    const v = get(names.facet[key]!);
    if (v) facets[key] = v;
  }
  return { sort, desc, page, per, facets, q: get(names.q) };
}

/**
 * The address change for a new view, in the names `readTableView` reads. Only the parts given are written; a part
 * equal to the table's default is removed, never written out.
 */
export function tableViewPatch(view: Partial<TableView>, shape: TableAddressShape): Record<string, string | null> {
  const names = tableParamNames(shape.prefix, shape.facetKeys);
  const out: Record<string, string | null> = {};
  if (view.sort !== undefined || view.desc !== undefined) {
    const sort = view.sort ?? shape.initialSort;
    const desc = view.desc ?? (sort === shape.initialSort ? shape.initialDesc : shape.descFirst(sort));
    const isDefault = sort === shape.initialSort && desc === shape.initialDesc;
    out[names.sort] = isDefault || sort === shape.initialSort ? null : sort;
    out[names.dir] = isDefault ? null : desc ? "desc" : "asc";
  }
  if (view.page !== undefined) out[names.page] = view.page > 0 ? String(view.page + 1) : null;
  if (view.per !== undefined) out[names.per] = view.per === null ? null : view.per === 0 ? "all" : String(view.per);
  if (view.facets !== undefined) {
    for (const key of shape.facetKeys) out[names.facet[key]!] = view.facets[key] || null;
  }
  if (view.q !== undefined) out[names.q] = view.q.trim() || null;
  return out;
}

/** Whether the address asks for anything but the table's opening view: then the table reads its whole list at once. */
export function isOpeningView(view: TableView, shape: TableAddressShape): boolean {
  return (
    view.sort === shape.initialSort &&
    view.desc === shape.initialDesc &&
    view.page === 0 &&
    Object.keys(view.facets).length === 0 &&
    view.q === ""
  );
}
