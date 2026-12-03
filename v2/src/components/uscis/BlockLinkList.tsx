"use client";

import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";

/** One block's link: its name and the words beside it. */
export type BlockLinkRow = readonly [block: string, meta: string];

/**
 * A long list of receipt block links, drawn from compact rows. Drawn on the server, each of /uscis-receipt-blocks' 964
 * rows went into the page twice, once as HTML and once as the element tree the browser reads, and the page passed its
 * 1.5 MB budget (Dec 3 2026). Here the rows travel once as pairs of strings, and the HTML still holds every link, so
 * ListPages pages them as before.
 */
export function BlockLinkList({ id, rows, metaRight = false }: { id: string; rows: readonly BlockLinkRow[]; metaRight?: boolean }) {
  return (
    <ul id={id} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
      {rows.map(([block, meta]) => (
        <li key={block}>
          {" "}
          <Link href={`/uscis-receipt-blocks/${block}`} className="blk-row">
            <span className="blk-id">{block}</span>{" "}
            <span className={metaRight ? "blk-meta-r" : "blk-meta"}>{keepWhole(meta)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
