"use client";

import { useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";

/** A fold that looks like one: a caret that turns when it opens, the whole line a 44px target. */
export function Fold({
  summary,
  name,
  said,
  filled = false,
  lazy = false,
  children,
}: {
  summary: ReactNode;
  name: string;
  /** What it holds, in a line, while it's shut. */
  said?: string;
  /** It holds something: it opens then, on the first draw or once a record fills it. */
  filled?: boolean;
  /** What it holds is read from the server, so it waits for the fold to be opened once. */
  lazy?: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(filled);
  const [drawn, setDrawn] = useState(!lazy);
  if (filled && !opened) setOpened(true);
  return (
    <details className="group" data-fold={name} open={opened} onToggle={(event) => event.currentTarget.open && setDrawn(true)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 fold-caret" />
        {said ? (
          <span className="min-w-0 py-1">
            {keepWhole(summary)} <span className="block font-normal text-muted-foreground group-open:hidden">{keepWhole(said)}</span>
          </span>
        ) : (
          keepWhole(summary)
        )}
      </summary>
      {drawn ? children : null}
    </details>
  );
}
