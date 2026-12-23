"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { K1_MARRY_PAGE, k1MarryLines } from "@convex/lib/k1Road";
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * Under a K-1 road's wedding step: the day to marry by, the days left or that it has passed, and the public calculator
 * that counts them the same way (one rule, convex/lib/k1Road.ts). Nothing until the day of entry is in.
 */
export function K1MarryNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = k1MarryLines(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <p>
        <Link href={K1_MARRY_PAGE} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the 90 days are counted <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
