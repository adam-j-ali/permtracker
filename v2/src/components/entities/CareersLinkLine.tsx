"use client";

import { useSyncExternalStore } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { dayNumber, easternDay } from "@convex/lib/time";

const noChange = () => () => {};

/**
 * The day printed is the day the link was checked. The page is kept after it's drawn, so the reader's own day
 * drops a link unchecked for more than fourteen days (SHOWN_FOR_DAYS in src/lib/db/careersLink.ts).
 */
export function CareersLinkLine({ url, seenDay, drawnOn, className }: { url: string; seenDay: string; drawnOn: string; className?: string }) {
  const today = useSyncExternalStore(noChange, () => easternDay(), () => drawnOn);
  if (dayNumber(today) - dayNumber(seenDay) > 14) return null;
  return (
    <p className={className ?? "mt-8"}>
      <a href={url} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center gap-1.5 text-base font-semibold">
        Careers page on the employer&apos;s own site
        <span className="sr-only"> (opens in a new tab)</span>
        <ArrowSquareOutIcon aria-hidden="true" weight="bold" className="size-4" />
      </a>{" "}
      <span className="block text-sm text-muted-foreground">{`Checked ${longDate(seenDay)}.`}</span>
    </p>
  );
}
