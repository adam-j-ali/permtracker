"use client";

import type { ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * Small pieces of the app itself for the sign-up question's two choices, drawn at a size whose words can be read: the
 * green card road with the person's step lit, and two of a case manager's deadlines. Decorative: the choice's own words
 * say what it is.
 */

/** The road's first steps: two done in ink, the person's own in lime, with its "You're here". */
export function MiniRoad({ className }: { className?: string }): ReactNode {
  return (
    <span aria-hidden="true" className={cn("flex h-full w-full flex-col justify-center gap-2 border-2 border-foreground bg-card px-2.5", className)}>
      <span className="flex items-center">
        <span className="flex size-5 items-center justify-center bg-foreground text-background">
          <CheckIcon className="size-3" weight="bold" />
        </span>{" "}
        <span className="h-0.5 flex-1 bg-foreground" />{" "}
        <span className="flex size-5 items-center justify-center bg-foreground text-background">
          <CheckIcon className="size-3" weight="bold" />
        </span>{" "}
        <span className="h-0.5 flex-1 bg-foreground" />{" "}
        <span className="flex size-6 items-center justify-center border-2 border-foreground bg-primary">
          <span className="size-2 bg-foreground" />
        </span>{" "}
        <span className="h-0.5 flex-1 bg-foreground/25" />{" "}
        <span className="size-5 border-2 border-foreground/40 bg-card" />
      </span>{" "}
      <span className="self-center bg-primary px-1.5 text-sm font-semibold leading-snug text-primary-foreground">You&apos;re here</span>
    </span>
  );
}

/** Two deadlines as the board shows them: what's due, and in how many days, on the colour of how close it is. */
export function MiniBoard({ className }: { className?: string }): ReactNode {
  const rows = [
    { tone: "bg-data-bad", what: "RFI", days: "7 d" },
    { tone: "bg-data-warn", what: "I-140", days: "14 d" },
  ];
  return (
    <span aria-hidden="true" className={cn("flex h-full w-full flex-col justify-center gap-1.5 border-2 border-foreground bg-card px-2.5", className)}>
      {rows.map((r) => (
        <span key={r.what} className="flex items-center gap-2 text-sm leading-none">
          <span className={cn("size-2.5 shrink-0 border border-foreground", r.tone)} />{" "}
          <span className="flex-1 truncate font-semibold">{r.what}</span>{" "}
          <span className="font-mono">{r.days}</span>
        </span>
      ))}
    </span>
  );
}
