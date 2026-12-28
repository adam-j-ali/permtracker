import "server-only";

import { tableColumns, tableIndexes } from "@/lib/db/tableColumns";
import { softFail } from "@/lib/softRead";

import { bySortIndex, groupsHoldDays, planNewestWords, planOtherDate, type IndexTable } from "./plan";
import type { SearchQuery } from "./query";
import type { IndexNames } from "./sortIndexes";

/**
 * Each table's built index names (PRAGMA index_list, held ten minutes), read only when the search needs an index a
 * later build makes (the receipts' own, or a sort's own), names one (a range on the other date, planOtherDate) or reads
 * its matches' filing days (planNewestWords, whose column is told by its own mark). Every reader of the case index
 * passes it to searchCases, so a sort whose index isn't built keeps the default order instead of sorting every match.
 */
export async function builtFor(query: SearchQuery, tables: readonly IndexTable[]): Promise<IndexNames | undefined> {
  if (!tables.some((t) => bySortIndex(query, t) || planOtherDate(query, t) !== null || planNewestWords(query, t))) return undefined;
  const names = await Promise.all(
    tables.map(async (t) => {
      const asksDays = planNewestWords(query, t) !== null;
      const [indexes, groups] = await Promise.all([
        tableIndexes(t),
        // The walk down the dates answers without the column.
        asksDays ? tableColumns(`${t}_groups`).catch(softFail("search.groupDays", null)) : null,
      ]);
      return groups?.has("filed") ? new Set([...indexes, groupsHoldDays(t)]) : indexes;
    }),
  );
  return Object.fromEntries(tables.map((t, i) => [t, names[i]!]));
}
