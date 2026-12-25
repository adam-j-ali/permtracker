"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { I751_WINDOW_PAGE, i751WindowLines } from "@convex/lib/i751Road";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * Under an I-751 road's first step until the I-751 is filed: when the 90 days to file open, how many are left, or that
 * they've passed, and the public calculator that counts them the same way (one rule, convex/lib/i751Road.ts). Nothing
 * until the day the conditional card ends is in. `client` words it for the person managing the case.
 */
export function I751WindowNote({ caseData, client = false, className }: { caseData: Record<string, unknown>; client?: boolean; className?: string }): ReactNode {
  const lines = i751WindowLines(caseData, readerToday(), (d) => longDate(d) ?? d, client);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <p>
        <Link href={I751_WINDOW_PAGE} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the 90 days are counted <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
