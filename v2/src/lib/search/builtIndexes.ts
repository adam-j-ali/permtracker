import "server-only";

import { tableColumns, tableIndexes } from "@/lib/db/tableColumns";

import type { IndexTable } from "./plan";
import { slimOf } from "./slim";
import type { IndexNames } from "./sortIndexes";

/**
 * What each table has of the parts a later build makes (scripts/build_case_index.py --indexes), by name: its indexes,
 * its slim table, and what its counts table counts by ("case_search_counts.visa_class"). Each PRAGMA is held ten
 * minutes. Every reader of the case index passes it to the search, so a list or a count whose part isn't built yet is
 * read another way, never sorted or counted through a part that isn't there.
 */
export async function builtFor(tables: readonly IndexTable[]): Promise<IndexNames> {
  const parts = await Promise.all(
    tables.map(async (table) => {
      const [indexes, slim, counted] = await Promise.all([tableIndexes(table), tableColumns(slimOf(table)), tableColumns(`${table}_counts`)]);
      return [table, new Set([...indexes, ...(slim.size ? [slimOf(table)] : []), ...[...counted].map((c) => `${table}_counts.${c}`)])] as const;
    }),
  );
  return Object.fromEntries(parts);
}
