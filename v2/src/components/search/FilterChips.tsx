"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { XIcon } from "@phosphor-icons/react";

import { chipsOf, type ChipNames } from "@/lib/search/address";
import { EMPTY_QUERY, type SearchQuery } from "@/lib/search/query";
import { formatInt } from "@/lib/format";

/** The chips that carry a count of cases, by the chip's id. */
const COUNTED = /^(program|group):/;

/**
 * The filters a search holds, each a chip that takes it off in one press, with the cases each value holds where the
 * counts are known, and one press to clear them all. The sort and the page size stay: they aren't filters.
 */
export function FilterChips({
  query,
  names,
  counts = {},
  counting = false,
  onChange,
}: {
  query: SearchQuery;
  names: ChipNames;
  /** Cases per chip, by the chip's id ("program:perm", "group:approved"), where a count is known. */
  counts?: Record<string, number>;
  /** The counts are still being asked for: each program and status chip keeps a count's room. */
  counting?: boolean;
  onChange: (next: SearchQuery) => void;
}) {
  const chips = chipsOf(query, names);
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul className="flex flex-wrap gap-2" aria-label="Filters on this search">
        {chips.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onChange(c.without)}
              className="inline-flex min-h-11 items-center gap-2 border-2 border-foreground bg-tint px-3 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* The name says what a press does and holds every word on the chip (WCAG 2.5.3). */}
              <span>
                <span className="sr-only">Remove</span>{" "}
                {keepWhole(c.label)}
              </span>{" "}
              {counts[c.id] !== undefined ? (
                <span className="font-mono tabular-nums text-soft">{formatInt(counts[c.id]!)}</span>
              ) : counting && COUNTED.test(c.id) ? (
                <span aria-hidden="true" className="invisible font-mono">00,000</span>
              ) : null}{" "}
              <XIcon aria-hidden="true" className="size-4" weight="bold" />
            </button>{" "}
          </li>
        ))}
      </ul>{" "}
      {chips.length > 1 ? (
        <button
          type="button"
          onClick={() => onChange({ ...EMPTY_QUERY, sort: query.sort, per: query.per })}
          className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}
