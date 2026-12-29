/** One list's filters by field; several words of one field are each their own value (a word may hold a comma). */
export type RowFilters = Readonly<Record<string, string | readonly string[]>>;

/** The master search, filtered to one of its lists: the rows a page's figure is drawn from, to sort, group and download. */
export function searchRows(set: string, filters: RowFilters = {}): string {
  const params = new URLSearchParams({ programs: set });
  for (const [k, v] of Object.entries(filters)) for (const one of [v].flat()) params.append(`${set}.${k}`, one);
  return `/case-search?${params}`;
}

/**
 * Whether filtering a list by this name brings back that name alone. A text filter matches each word anywhere inside a
 * value, so "Niger" also brings Nigeria's rows: a mark for such a name opens nothing, its rows wouldn't add up to it.
 */
export function onlyName(name: string, names: readonly string[]): boolean {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return !names.some((o) => o.toLowerCase() !== name.toLowerCase() && words.every((w) => o.toLowerCase().includes(w)));
}
