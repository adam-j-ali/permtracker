/** The master search, filtered to one of its lists: the rows a page's figure is drawn from, to sort, group and download. */
export function searchRows(set: string, filters: Readonly<Record<string, string>> = {}): string {
  const params = new URLSearchParams({ programs: set });
  for (const [k, v] of Object.entries(filters)) params.set(`${set}.${k}`, v);
  return `/case-search?${params}`;
}
