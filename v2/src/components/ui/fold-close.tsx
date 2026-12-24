"use client";

import { CaretUpIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * The end of an open fold: a button that shuts it and goes back to its title. A long part had nothing at its foot, so a
 * reader on a phone couldn't tell where it stopped and the page went on. Its title is the bar at the top
 * (`.fold-live` in globals.css).
 */
export function FoldClose({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        const fold = event.currentTarget.closest("details");
        const summary = fold?.querySelector("summary");
        if (!fold || !summary) return;
        fold.open = false;
        // At once: a smooth scroll back over a part ten screens long is a ride past everything in between.
        summary.scrollIntoView({ block: "start", behavior: "instant" });
        summary.focus({ preventScroll: true });
      }}
      className={cn(
        "mt-6 flex min-h-12 w-full items-center justify-center gap-2 border-2 border-foreground bg-background px-4 text-base font-semibold hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <CaretUpIcon weight="bold" aria-hidden="true" className="size-4 shrink-0" />
      <span>Close this part</span>
    </button>
  );
}
