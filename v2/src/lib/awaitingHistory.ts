/** The held counts of approved petitions waiting for a visa number, packed to travel in a page's data. */
export interface AwaitingHistory {
  /** The counts' days, oldest first. */
  asOfs: string[];
  /** "India|EB2", each cell once. */
  keys: string[];
  /** A row a day, a count per key; null where USCIS's table had no such cell. */
  counts: (number | null)[][];
}

export function packAwaiting(rows: readonly { asOf: string; country: string; category: string; count: number }[]): AwaitingHistory {
  const asOfs = [...new Set(rows.map((r) => r.asOf))].sort();
  const keys = [...new Set(rows.map((r) => `${r.country}|${r.category}`))];
  const counts: (number | null)[][] = asOfs.map(() => keys.map(() => null));
  for (const r of rows) counts[asOfs.indexOf(r.asOf)]![keys.indexOf(`${r.country}|${r.category}`)] = r.count;
  return { asOfs, keys, counts };
}
