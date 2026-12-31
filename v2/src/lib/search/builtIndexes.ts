import "server-only";

import { tableColumns, tableIndexes } from "@/lib/db/tableColumns";

import type { IndexTable } from "./plan";
import { PACKED_RECEIPTS } from "./receipts";
import { slimOf } from "./slim";
import type { IndexNames } from "./sortIndexes";

/**
 * What each table has of the parts a later build makes (scripts/build_case_index.py --indexes), by name: its indexes,
 * its slim table and that one's columns, and what its two counts tables count by ("case_search_counts.visa_class").
 * Each PRAGMA is held ten minutes. Every reader of the case index passes it to the search, so a list or a count whose
 * part isn't built yet is read another way, never sorted or counted through a part that isn't there.
 */
export async function builtFor(tables: readonly IndexTable[]): Promise<IndexNames> {
  const parts = await Promise.all(
    tables.map(async (table) => {
      const columnsOf = async (name: string) => [...(await tableColumns(name))].map((c) => `${name}.${c}`);
      const [indexes, slim, ...counted] = await Promise.all([tableIndexes(table === "uscis_receipts" ? PACKED_RECEIPTS : table), tableColumns(slimOf(table)), columnsOf(`${table}_counts`), columnsOf(`${table}_daily`)]);
      return [table, new Set([...indexes, ...(slim.size ? [slimOf(table), ...[...slim].map((c) => `${slimOf(table)}.${c}`)] : []), ...counted.flat()])] as const;
    }),
  );
  return Object.fromEntries(parts);
}
