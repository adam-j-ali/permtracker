import { useId } from "react";

import { IntentLink } from "@/components/ui/intent-link";
import { DatabaseIcon } from "@phosphor-icons/react/ssr";

import { TrendChip } from "@/components/data/FigureRow";
import { cn } from "@/lib/utils";

import type { RecordFigure } from "@/lib/recordCounts";
import { MONTH_ABBR } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The record behind the site, set as a ledger inside the About column.
 *
 * One rule per row: the count, what it is, and the date it is true for
 * ("through" a published file's last decision, "checked" on the day the
 * sweep last asked DOL, "newest" for the bulletin archive). It is a table
 * because the content is tabular, and it sits in the same measure as the
 * prose above it rather than in a wider band of cards. A figure with no date
 * is not rendered at all. Plain server markup, so it reads before hydration.
 */

function dateLabel(iso: string): string {
  const y = iso.slice(0, 4);
  const m = MONTH_ABBR[Number(iso.slice(5, 7)) - 1] ?? "";
  const d = iso.length >= 10 ? ` ${Number(iso.slice(8, 10))}` : "";
  return `${m}${d} ${y}`;
}

function asOfLine(f: RecordFigure): string {
  if (f.asOfKind === "checked") return `checked ${dateLabel(f.asOf)}`;
  if (f.asOfKind === "newest") return `newest ${dateLabel(f.asOf)}`;
  if (f.asOfKind === "asOf") return `as of ${dateLabel(f.asOf)}`;
  if (f.asOfKind === "updated") return `updated ${dateLabel(f.asOf)}`;
  return `through ${dateLabel(f.asOf)}`;
}

export function RecordStrip({
  record,
  className = "mt-10",
  label = "Built on the government's own records",
  foldedOnPhone = false,
  tiles = false,
}: {
  record: RecordFigure[];
  className?: string;
  /** The band's words: what this ledger counts on the page it sits on. */
  label?: string;
  /** Inside a phone's fold, whose title already names it: the band shows from a tablet up. */
  foldedOnPhone?: boolean;
  /** Each count as its own tile, two across on a phone, for a page where the counts are the picture. */
  tiles?: boolean;
}) {
  // A page can hold two strips, one for each group.
  const labelId = useId();
  if (record.length === 0) return null;
  return (
    // An object with its own ink band (round 3, Oct 15 2026: the sentence that
    // introduced it read as a stray line, so the ledger names itself).
    <section aria-labelledby={labelId} className={cn("object", className)} data-answer="">
      {/* A label, not a heading: the ledger sits under an h1 on some pages and
          an h2 on others, and a fixed level would skip one. */}
      <p
        id={labelId}
        className={cn(
          "flex items-center gap-2 border-b-2 border-black bg-[#141414] px-5 py-3 font-heading text-base font-bold text-white",
          foldedOnPhone && "max-sm:sr-only",
        )}
      >
        <DatabaseIcon aria-hidden="true" weight="bold" className="size-5 text-[#2ECC40]" />
        {keepWhole(label)}
      </p>{" "}
      <dl className={tiles ? cn("grid grid-cols-2 [&>*]:min-w-0", record.length === 3 ? "lg:grid-cols-3" : record.length % 5 === 0 ? "lg:grid-cols-5" : "lg:grid-cols-4") : "px-5"}>
        {record.map((f) => (
          <div
            // Several figures may point at one section (the policy page sends
            // three at #register), so the key is the pair, not the route alone.
            key={`${f.href} ${f.label}`}
            className={
              tiles
                ? "flex flex-col gap-1 border-b-2 border-r-2 border-border p-3 [&:last-child:nth-child(odd)]:col-span-2 lg:[&:last-child:nth-child(odd)]:col-span-1"
                : "grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-0.5 border-b-2 border-border py-3 last:border-b-0 sm:grid-cols-[8rem_minmax(0,1fr)_auto]"
            }
          >
            <dt className="font-heading text-xl font-bold tabular-nums tracking-tight sm:text-2xl">
              {f.value.toLocaleString("en-US")}
            </dt>{" "}
            <dd className="text-base leading-snug">
              <IntentLink href={f.href} className="link inline-flex min-h-11 items-center sm:min-h-0">
                {keepWhole(f.label)}
              </IntentLink>
              {f.trend ? (
                <>
                  {" "}
                  <TrendChip trend={f.trend} className="mt-1.5 flex w-fit" />
                </>
              ) : null}
            </dd>{" "}
            <dd className={cn("font-mono text-sm text-muted-foreground", tiles ? "mt-auto" : "col-start-2 sm:col-start-auto sm:whitespace-nowrap sm:text-right")}>
              {asOfLine(f)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
