"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, useRef } from "react";

import { clampPage, Pagination, usePageParam, usePerPage } from "@/components/ui/pagination";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { formatShareOf } from "@/lib/format";
import { mixFromCounts } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";

/** One block's card: its name, its case count and its groups' counts (`mixCounts`, src/lib/uscisSample.ts). */
export type WholeBlockRow = readonly [block: string, total: number, counts: readonly number[]];

const WIDE = 24;
const NARROW = 10;
const SIZES = [NARROW, WIDE, 50, 100] as const;

/**
 * The blocks walked whole, one card each, drawn from compact rows a page at a time. A card is about a kilobyte of
 * markup and more blocks are walked every day (559 by Dec 28 2026, a third of the page), so only the page being read
 * is drawn. Every block's link is in the page's list of all blocks, which keeps each row in the HTML.
 */
export function WholeBlockCards({ id, rows }: { id: string; rows: readonly WholeBlockRow[] }) {
  const top = useRef<HTMLUListElement>(null);
  const [asked, setPage] = usePageParam("whole");
  const size = usePerPage({ wide: WIDE, narrow: NARROW, options: SIZES, key: "whole-per", pageKey: "whole" });
  const pageCount = Math.max(1, Math.ceil(rows.length / size.per));
  const page = clampPage(asked, pageCount);
  const start = (page - 1) * size.per;
  return (
    <>
      <ul id={id} ref={top} className="mt-4 grid scroll-mt-24 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        {rows.slice(start, start + size.per).map(([block, total, counts], i) => {
          const mix = mixFromCounts(total, counts);
          const approved = mix.groups.find((g) => g.key === "approved");
          const waiting = mix.groups.find((g) => g.key === "waiting");
          return (
            <Fragment key={block}>
              <li className={cn(page === 1 && size.narrowHidden(i))}>
                <IntentLink href={`/uscis-receipt-blocks/${block}`} className="blk-card">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="blk-id-lg">{block}</span>{" "}
                    <span className="blk-n">{total.toLocaleString("en-US")} cases</span>
                  </span>{" "}
                  <span className="mt-3 block">
                    <BlockMixBar mix={mix} label={`The cases in ${block} by status`} size="sm" />
                  </span>{" "}
                  <span className="mt-2 block text-sm">
                    {approved ? `${formatShareOf(approved.n, total)} approved` : "None approved yet"}
                    {waiting ? `, ${formatShareOf(waiting.n, total)} waiting` : ""}
                  </span>
                </IntentLink>
              </li>{" "}
            </Fragment>
          );
        })}
      </ul>{" "}
      <Pagination page={page} pageCount={pageCount} onPage={setPage} total={rows.length} perPage={size.per} noun="blocks" label="Pages of blocks with every number checked" scrollTo={top} per={size} className="mt-4" />
    </>
  );
}
