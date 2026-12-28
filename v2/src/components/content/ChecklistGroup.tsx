"use client";

import { CaretDownIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { ChecklistTicks, countTicks, type Ticks } from "@/components/content/checklistTicks";
import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";

/**
 * One part of a PrintableChecklist: its picture, its name and how much of it is ticked, with the boxes a tap away. The
 * boxes stay in the served page, a search of the page opens the part that holds the word, and paper prints them all.
 */
export function ChecklistGroup({
  title,
  picture,
  open = false,
  need,
  children,
}: {
  title: string;
  picture: BoldPictureName;
  /** Open when the page loads: the first part, so a reader sees what's inside one. */
  open?: boolean;
  /** How many ticks finish the part, where that's fewer than it lists (three steps out of ten). */
  need?: number;
  children: ReactNode;
}) {
  const group = useRef<HTMLDetailsElement>(null);
  const ticks = useContext(ChecklistTicks);
  const [here, setHere] = useState<Ticks>({ done: 0, total: 0 });

  // The list's own count changes with every tick, clear and restore, so this part counts again then.
  useEffect(() => {
    if (group.current) setHere(countTicks(group.current));
  }, [ticks]);

  const enough = need ?? here.total;
  const finished = here.total > 0 && here.done >= enough;
  return (
    <details ref={group} open={open} className="group border-t border-border last:border-b">
      <summary className="not-prose prose-reset flex cursor-pointer list-none items-center gap-4 py-3 [&::-webkit-details-marker]:hidden">
        <BoldPicture name={picture} framed flat className="w-24 shrink-0" />{" "}
        <span className="min-w-0 flex-1">
          <h3 className="text-lg font-bold leading-snug">{keepWhole(title)}</h3>{" "}
          <span data-screen-only="" className="mt-0.5 flex min-h-6 items-center gap-1.5 text-sm text-soft">
            {finished ? <CheckCircleIcon className="size-4 shrink-0 text-data-good-ink" weight="fill" aria-hidden="true" /> : null}{" "}
            {here.total > 0 ? `${Math.min(here.done, enough)} of ${enough} done` : null}
          </span>
        </span>{" "}
        <CaretDownIcon aria-hidden="true" weight="bold" data-screen-only="" className="size-5 shrink-0 fold-caret" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}
