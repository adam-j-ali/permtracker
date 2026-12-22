"use client";

import type { ReactNode } from "react";
import { CheckIcon, FlagIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * The sign-up question's two pictures, pieces of the app drawn at a size whose words can be read: the green card road
 * with the person on it, and a case manager's deadlines by how close they are. Pictures, so their colours are the light
 * theme's by value (GreenCardCollage's rule) and stay put when the tile is picked. Decorative: each choice's own words
 * say what it is.
 */

const NODE = "flex shrink-0 items-center justify-center border-2 border-[#141414]";

/** Two steps done in green, the person's own in lime under its flag, one still ahead. */
export function MiniRoad({ className }: { className?: string }): ReactNode {
  return (
    <span aria-hidden="true" className={cn("@container relative flex h-full w-full flex-col justify-end bg-[#EDF2E9] pb-4", className)}>
      <span className="mb-2 self-center whitespace-nowrap border-2 border-[#141414] bg-[#2ECC40] px-1.5 text-sm font-bold leading-snug text-[#141414]">
        <FlagIcon weight="fill" className="mr-1 hidden size-3 align-[-1px] @[9rem]:inline" />
        You&apos;re here
      </span>{" "}
      <span className="flex items-center px-1.5 @[9rem]:px-3">
        <span className={cn(NODE, "size-5 bg-[#8FD694] text-[#141414] @[9rem]:size-6")}>
          <CheckIcon className="size-3.5" weight="bold" />
        </span>{" "}
        <span className="h-[3px] flex-1 bg-[#141414]" />{" "}
        <span className={cn(NODE, "size-5 bg-[#8FD694] text-[#141414] @[9rem]:size-6")}>
          <CheckIcon className="size-3.5" weight="bold" />
        </span>{" "}
        <span className="h-[3px] flex-1 bg-[#141414]" />{" "}
        <span className={cn(NODE, "size-7 @[9rem]:size-8 bg-[#2ECC40] shadow-[3px_3px_0_0_#141414]")}>
          <span className="size-2.5 bg-[#141414]" />
        </span>{" "}
        <span className="h-[3px] flex-1 bg-[#141414]/25" />{" "}
        <span className={cn(NODE, "size-5 bg-white @[9rem]:size-6")} />
      </span>
    </span>
  );
}

/** Three deadlines as the board sorts them: past in red, this week in yellow, later in blue, each with its days. */
export function MiniBoard({ className }: { className?: string }): ReactNode {
  const rows = [
    { tone: "bg-[#E05A44]", what: "RFI", days: "late" },
    { tone: "bg-[#E8A33D]", what: "PERM", days: "3 d" },
    { tone: "bg-[#2563EB]", what: "I-140", days: "21 d" },
  ];
  return (
    <span aria-hidden="true" className={cn("flex h-full w-full flex-col justify-center gap-1.5 bg-[#F4F4F2] px-1 min-[360px]:px-2 sm:px-3", className)}>
      {rows.map((r) => (
        <span key={r.what} className="flex items-stretch border-2 border-[#141414] bg-white text-sm leading-none text-[#141414]">
          <span className={cn("w-1.5 shrink-0 min-[360px]:w-2 border-r-2 border-[#141414]", r.tone)} />{" "}
          <span className="flex min-w-0 flex-1 items-center justify-between gap-1 px-1 py-1 min-[360px]:gap-1.5 min-[360px]:px-1.5 sm:px-2">
            <span className="truncate font-semibold">{r.what}</span>{" "}
            <span className="shrink-0 font-mono font-bold">{r.days}</span>
          </span>{" "}
        </span>
      ))}
    </span>
  );
}
