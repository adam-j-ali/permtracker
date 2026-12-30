"use client";

/**
 * A signed-in person's own bulletin lines (category, country and priority date, src/lib/search/ownNumbers.ts) on the
 * public bulletin tools: `OwnLines` as a row of choices that fill a tool's boxes, and `OwnLineLinks` to open the
 * place-in-line page on one of them. Each draws nothing until the lines arrive, so a signed-out visitor's page is the
 * page it always was, and everything shown is marked `data-private`.
 */

import * as React from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { OWN_CASES_HEADING, OWN_CLICK_UNREAD, useOwnNumbers } from "@/components/search/useOwnNumbers";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { placeInLineHref, placeLineName } from "@/lib/placeInLine";
import type { OwnLine } from "@/lib/search/ownNumbers";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/** "EB-2 India". */
export function ownLineName(l: Pick<OwnLine, "category" | "country">): string {
  return placeLineName(l.category, l.country);
}

/** "Priority date March 3, 2021, Acme Robotics": what tells two of a person's lines apart. */
export function ownLineNote(l: OwnLine): string {
  const day = longDate(l.priorityDate);
  return [day ? `Priority date ${day}` : "No priority date yet", l.label].filter(Boolean).join(", ");
}

/**
 * The person's own bulletin lines as a row of choices: a tap puts the line (and its priority date) in the boxes
 * beside it, and the tool answers from them. Lime marks the one the boxes hold now.
 */
export function OwnLines({
  onPick,
  isPicked,
  categories,
  withDateOnly = false,
  className,
}: {
  onPick: (line: OwnLine) => void;
  /** Whether the boxes hold this line now. */
  isPicked?: (line: OwnLine) => boolean;
  /** The categories the tool answers for; a line in any other is left out. */
  categories?: readonly string[];
  /** Only lines with a priority date: for a tool that can't answer without one. */
  withDateOnly?: boolean;
  className?: string;
}) {
  const own = useOwnNumbers();
  const headingId = React.useId();
  const lines = (own?.lines ?? []).filter(
    (l) => (!categories || categories.includes(l.category)) && (!withDateOnly || l.priorityDate !== null),
  );
  if (lines.length === 0) return null;
  return (
    <div role="group" aria-labelledby={headingId} className={className}>
      <span id={headingId} className="block text-sm font-bold">
        {OWN_CASES_HEADING}
      </span>{" "}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {lines.map((l) => {
          const picked = isPicked?.(l) ?? false;
          return (
            <button
              key={`${l.category}|${l.country}|${l.priorityDate ?? ""}`}
              type="button"
              aria-pressed={picked}
              onClick={() => onPick(l)}
              className={cn(choiceVariants({ on: picked }), OWN_CLICK_UNREAD, "h-auto flex-col items-start py-2 text-left")}
            >
              <span className="font-semibold" data-private>
                {keepWhole(ownLineName(l))}
              </span>{" "}
              <span className="text-sm" data-private>
                {keepWhole(ownLineNote(l))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The person's own lines as links to the place-in-line page, opened on each line and its priority date. */
export function OwnLineLinks({ className }: { className?: string }) {
  const own = useOwnNumbers();
  const headingId = React.useId();
  const lines = own?.lines ?? [];
  if (lines.length === 0) return null;
  return (
    <nav aria-labelledby={headingId} className={className}>
      <p id={headingId} className="text-sm font-bold">
        {OWN_CASES_HEADING}
      </p>{" "}
      <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
        {lines.map((l) => (
          <li key={`${l.category}|${l.country}|${l.priorityDate ?? ""}`}>
            <IntentLink
              href={placeInLineHref({ category: l.category, country: l.country, priorityDate: l.priorityDate ?? "" })}
              prefetch={false}
              className={`${OWN_CLICK_UNREAD} object group flex min-h-11 items-start justify-between gap-3 p-3 hover:bg-tint`}
            >
              <span className="min-w-0" data-private>
                <span className="block font-semibold group-hover:underline">{keepWhole(ownLineName(l))}</span>{" "}
                <span className="block text-sm text-soft">{keepWhole(ownLineNote(l))}</span>
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-primary-text" />
            </IntentLink>{" "}
          </li>
        ))}
      </ul>
    </nav>
  );
}
