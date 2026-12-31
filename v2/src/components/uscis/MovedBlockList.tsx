"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { formatInt } from "@/lib/format";
import { mixFromCounts } from "@/lib/uscisSample";

/**
 * One block in the day's moves: its name, the cases that changed, what most of them changed to, and the changed cases'
 * total and counts by group (`mixCounts`, src/lib/uscisSample.ts).
 */
export type MovedBlockRow = readonly [block: string, moves: number, lead: string, total: number, counts: readonly number[]];

/**
 * The blocks where the most moved, drawn from compact rows. Every row stays in the server's HTML (`ListPages` hides
 * the pages not being read), and the page's data holds the numbers once, not each row's markup a second time.
 */
export function MovedBlockList({ id, rows }: { id: string; rows: readonly MovedBlockRow[] }) {
  return (
    <ul id={id} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
      {rows.map(([block, moves, lead, total, counts]) => (
        <li key={block} className="flex flex-col gap-1">
          {" "}
          <IntentLink href={`/uscis-receipt-blocks/${block}`} className="blk-row flex-1">
            {block}{" "}
            <span className="blk-meta">{`${formatInt(moves)} changed, ${lead}`}</span>
          </IntentLink>{" "}
          <BlockMixBar mix={mixFromCounts(total, counts)} label={`${block}: the ${formatInt(moves)} cases that changed status`} size="sm" />
        </li>
      ))}
    </ul>
  );
}
