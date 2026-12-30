"use client";

import { Fragment, type ReactNode } from "react";

import { LongNote } from "@/components/data/MoreText";
import { IntentLink } from "@/components/ui/intent-link";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PeerEntity {
  slug: string;
  name: string;
  rank: number;
  total: number;
  certified: number;
  denied: number;
  medianDays: number | null;
  medianAnnualWage: number | null;
  state: string | null;
}

/**
 * Comparable entities, as real links.
 *
 * The highest-value module on these pages and the one that stops them being
 * 16,210 orphans: a visitor who reached one sponsor almost always wants the
 * next one along. Peers are chosen by rank, and rank is assigned by volume, so
 * the nearest ranks are the entities filing at a similar rate.
 */
export function PeerList({
  heading,
  note,
  items,
  hrefBase,
  unit,
  className,
  self,
}: {
  /** The page's own subject: each row then draws its count as a bar, with this one's first and marked. */
  self?: { label: string; total: number };
  heading: string;
  note: ReactNode;
  items: PeerEntity[];
  /** e.g. "/perm-employers". */
  hrefBase: string;
  unit: string;
  className?: string;
}) {
  if (items.length === 0) return null;
  const most = self ? Math.max(self.total, ...items.map((p) => p.total)) : 0;
  const bar = (n: number, fill: string) => (
    <span aria-hidden="true" className="col-start-2 col-end-[-1] block h-2 w-full bg-sage">
      <span className={cn("block h-full min-w-[3px]", fill)} style={{ width: `${(n / most) * 100}%` }} />
    </span>
  );
  return (
    <section className={className}>
      <h3 className="font-heading text-lg font-bold">{heading}</h3>{" "}
      <LongNote note={note} className="mt-1" />{" "}
      {/* One row per peer: its rank, its name, its count. A row, not a card, so six of them read as one ranked list. */}
      <ul className="mt-3 list-none divide-y divide-border/60 border-y-2 border-border p-0">
        {self ? (
          <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 bg-tint py-2 pr-2">
            <span />{" "}
            <span className="text-base font-bold">{self.label}</span>{" "}
            <span className="whitespace-nowrap font-mono text-sm font-bold tabular-nums">{`${formatInt(self.total)} ${unit}`}</span>{" "}
            {bar(self.total, "bg-primary")}
          </li>
        ) : null}{" "}
        {items.map((p) => (
          // React renders array items with nothing between them, so the
          // separator has to be part of each iteration or every row's text
          // glues to the next one for anything walking the DOM.
          <Fragment key={p.slug}>
            {" "}
            <li className="min-w-0">
              <IntentLink
                href={`${hrefBase}/${p.slug}`}
                className="group grid min-h-11 grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 py-2 no-underline hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]"
              >
                <span className="font-mono text-sm tabular-nums text-muted-foreground">#{formatInt(p.rank)}</span>{" "}
                <span className="min-w-0 text-base font-semibold leading-snug group-hover:underline">
                  {p.name}
                  {p.state ? <span className="font-normal text-muted-foreground">{`, ${p.state}`}</span> : null}
                </span>{" "}
                {/* Two halves that each stay whole and may wrap between them: on a 320px phone the line ran 7px past the screen. */}
                <span className="col-start-2 font-mono text-sm tabular-nums text-muted-foreground sm:col-start-3 sm:whitespace-nowrap sm:text-right">
                  <span className="whitespace-nowrap">{`${formatInt(p.total)} ${unit},`}</span>{" "}
                  <span className="whitespace-nowrap">{p.denied > 0 ? `${formatInt(p.denied)} denied` : "none denied"}</span>
                </span>{" "}
                {self ? bar(p.total, "bg-data-info") : null}
              </IntentLink>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
