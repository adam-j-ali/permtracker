"use client";

import Link from "next/link";
import { Fragment } from "react";

import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { formatShareOf } from "@/lib/format";
import { mixFromCounts } from "@/lib/uscisSample";

/** One block's card: its name, its case count and its groups' counts (`mixCounts`, src/lib/uscisSample.ts). */
export type WholeBlockRow = readonly [block: string, total: number, counts: readonly number[]];

/**
 * The blocks walked whole, one card each, drawn from compact rows. Drawn on the server, each of the 214 cards went into
 * /uscis-receipt-blocks twice, as HTML and again as the element tree with its bar's every segment, and the page passed
 * its 1.5 MB budget (Dec 14 2026). The HTML is the server's, card for card, so ListPages pages it as before.
 */
export function WholeBlockCards({ id, rows }: { id: string; rows: readonly WholeBlockRow[] }) {
  return (
    <ul id={id} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
      {rows.map(([block, total, counts]) => {
        const mix = mixFromCounts(total, counts);
        const approved = mix.groups.find((g) => g.key === "approved");
        const waiting = mix.groups.find((g) => g.key === "waiting");
        return (
          <Fragment key={block}>
            <li>
              <Link href={`/uscis-receipt-blocks/${block}`} className="blk-card">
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
              </Link>
            </li>{" "}
          </Fragment>
        );
      })}
    </ul>
  );
}
