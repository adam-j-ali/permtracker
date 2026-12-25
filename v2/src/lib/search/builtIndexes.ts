import "server-only";

import { tableIndexes } from "@/lib/db/tableColumns";

import { bySortIndex, planOtherDate, type IndexTable } from "./plan";
import type { SearchQuery } from "./query";
import type { IndexNames } from "./sortIndexes";

/**
 * Each table's built index names (PRAGMA index_list, held ten minutes), read only when the search needs an index a
 * later build makes (the receipts' own, or a sort's own) or names one (a range on the other date, planOtherDate). Every reader of the case index passes it to searchCases, so a
 * sort whose index isn't built keeps the default order instead of sorting every match.
 */
export async function builtFor(query: SearchQuery, tables: readonly IndexTable[]): Promise<IndexNames | undefined> {
  if (!tables.some((t) => bySortIndex(query, t) || planOtherDate(query, t) !== null)) return undefined;
  const names = await Promise.all(tables.map((t) => tableIndexes(t)));
  return Object.fromEntries(tables.map((t, i) => [t, names[i]!]));
}
