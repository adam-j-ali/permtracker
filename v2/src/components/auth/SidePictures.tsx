"use client";

import type { ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * Small drawings of what each side of the app holds, for the sign-up question's two choices: the road to a green card
 * with the person's place marked, and a case manager's deadline board. Decorative: the choice's own words say it.
 */

/** Five stops on one line: two done, the person's own (marked, a pin above it), two ahead. */
export function MiniRoad({ className }: { className?: string }): ReactNode {
  const stops = ["done", "done", "you", "ahead", "ahead"] as const;
  return (
    <span aria-hidden="true" className={cn("flex w-full items-center", className)}>
      {stops.map((s, i) => (
        <span key={i} className={cn("flex items-center", i > 0 && "flex-1")}>
          {i > 0 ? <span className={cn("h-0.5 flex-1", s === "ahead" ? "bg-foreground/35" : "bg-foreground")} /> : null}
          <span className="relative flex">
            {s === "you" ? (
              <span className="absolute -top-3 left-1/2 size-0 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-foreground" />
            ) : null}
            <span
              className={cn(
                "flex size-4 items-center justify-center border-2 border-foreground",
                s === "done" && "bg-foreground text-background",
                s === "you" && "size-5 bg-primary",
                s === "ahead" && "bg-card",
              )}
            >
              {s === "done" ? <CheckIcon className="size-2.5" weight="bold" /> : null}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Three deadlines, each on its colour: overdue, this week, later. */
export function MiniBoard({ className }: { className?: string }): ReactNode {
  const rows = [
    { tone: "bg-data-bad", bar: "w-3/5", days: "2 d" },
    { tone: "bg-data-warn", bar: "w-4/5", days: "7 d" },
    { tone: "bg-data-good", bar: "w-1/2", days: "90 d" },
  ];
  return (
    <span aria-hidden="true" className={cn("flex w-full flex-col gap-1.5", className)}>
      {rows.map((r) => (
        <span key={r.days} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 shrink-0 border border-foreground", r.tone)} />{" "}
          <span className="flex-1">
            <span className={cn("block h-1.5 bg-foreground/70", r.bar)} />
          </span>{" "}
          <span className="font-mono text-sm leading-none">{r.days}</span>
        </span>
      ))}
    </span>
  );
}
