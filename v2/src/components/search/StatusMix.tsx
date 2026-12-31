"use client";

import { CheckIcon } from "@phosphor-icons/react";

import { LiveTag } from "@/components/data/LiveTag";
import { choiceVariants } from "@/components/ui/choice";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInt, formatShareOf } from "@/lib/format";
import { checkedLabel } from "@/lib/time";
import { GROUP_FILL } from "./searchParts";
import { GROUP_ORDER } from "@/lib/search/address";
import type { StatusGroup } from "@/lib/search/query";
import { cn } from "@/lib/utils";
import type { Program } from "@/lib/search/query";
import { groupLabel } from "@/lib/search/words";

/** The statuses nearly every search holds: their room is kept while the counts load, so the cases under them don't jump. */
const USUAL: readonly StatusGroup[] = ["approved", "denied", "withdrawn", "waiting"];

/**
 * The answer first: how many cases match, and where they stand, as one bar.
 *
 * The bar is every status of the cases the other filters leave, so a search narrowed to "Denied" still shows what
 * share of the whole that is: the statuses asked for are drawn solid and named with a tick, the rest faded. Each name
 * under the bar is also the way to pick or drop that status, with its count, so the picture is the filter.
 */
export function StatusMix({
  total,
  counts,
  picked,
  onToggle,
  busy = false,
  updatedAt = null,
  programs = [],
}: {
  /** Cases matching the whole search; null while it's being counted. */
  total: number | null;
  /** Each status's cases within every other filter. */
  counts: Partial<Record<StatusGroup, number>> | null;
  picked: readonly StatusGroup[];
  onToggle: (group: StatusGroup) => void;
  busy?: boolean;
  /** When the case index was last brought up to date (ms); said under the count, so no status reads fresher than it is. */
  updatedAt?: number | null;
  /** The programs picked, so each status reads in their own word ("Determined" for wage requests). */
  programs?: readonly Program[];
}) {
  const shown = GROUP_ORDER.filter((g) => (counts?.[g] ?? 0) > 0 || picked.includes(g));
  const whole = shown.reduce((s, g) => s + (counts?.[g] ?? 0), 0);
  const on = (g: StatusGroup) => picked.length === 0 || picked.includes(g);
  const loading = busy && counts === null;
  // While they're counted, every usual status holds its room beside the picked ones, which are already buttons.
  const listed = loading ? GROUP_ORDER.filter((g) => picked.includes(g) || USUAL.includes(g)) : shown;
  const pickedTotal = picked.reduce((s, g) => s + (counts?.[g] ?? 0), 0);
  return (
    <section aria-label="How many cases match, by status" aria-busy={busy || undefined}>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-mono text-4xl font-bold tabular-nums sm:text-5xl">{total === null ? "…" : formatInt(total)}</span>{" "}
        <span className="text-lg text-soft">{total === 1 ? "case matches" : "cases match"}</span>
      </p>{" "}
      {updatedAt ? (
        <p className="mt-1 text-sm text-soft">
          <LiveTag at={updatedAt} className="mr-2" />
          Statuses as of {checkedLabel(updatedAt)}
        </p>
      ) : busy || total === null ? (
        <Skeleton variant="line" className="mt-1 h-5 w-56" />
      ) : null}{" "}
      {loading ? <Skeleton className="mt-4 h-7 w-full" /> : null}{" "}
      {whole > 0 ? (
        <div aria-hidden="true" className="mt-4 flex h-7 w-full overflow-hidden border-2 border-input bg-muted">
          {shown.map((g) => {
            const n = counts?.[g] ?? 0;
            return n > 0 ? (
              <div
                key={g}
                className={cn(GROUP_FILL[g], "h-full border-r-2 border-input last:border-r-0", !on(g) && "opacity-30")}
                style={{ width: `${(n / whole) * 100}%` }}
              />
            ) : null;
          })}
        </div>
      ) : null}{" "}
      {picked.length > 0 && whole > 0 ? (
        <p className="mt-2 text-sm text-soft">
          {`${formatShareOf(pickedTotal, whole)} of the ${formatInt(whole)} cases the other filters match.`}
        </p>
      ) : picked.length > 0 && loading ? (
        <Skeleton variant="line" className="mt-2 h-5 w-72 max-w-full" />
      ) : null}{" "}
      {listed.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Pick or drop a status">
          {listed.map((g) => {
            const pickedHere = picked.includes(g);
            if (loading && !pickedHere)
              return (
                <li key={g} aria-hidden="true">
                  <Skeleton className="choice h-auto w-auto border-border/25 px-3 text-transparent">
                    <span className="size-3.5 shrink-0" /> <span>{groupLabel(g, programs)}</span> <span className="font-mono">00,000</span>
                  </Skeleton>{" "}
                </li>
              );
            return (
              <li key={g}>
                <button
                  type="button"
                  aria-pressed={pickedHere}
                  onClick={() => onToggle(g)}
                  className={cn(choiceVariants({ on: pickedHere }), "px-3")}
                >
                  <span aria-hidden="true" className={cn("size-3.5 shrink-0 border border-foreground", GROUP_FILL[g])} />{" "}
                  <span>{groupLabel(g, programs)}</span>{" "}
                  <span className={cn("font-mono tabular-nums", loading && "invisible")}>{loading ? "00,000" : formatInt(counts?.[g] ?? 0)}</span>
                  {pickedHere ? <CheckIcon aria-hidden="true" className="size-4" weight="bold" /> : null}
                </button>{" "}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
