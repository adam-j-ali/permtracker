"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { H4_EAD_PAGE, h4RenewalLines } from "@convex/lib/h4Road";
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * Under an H-4 road's renewal: when it can be filed, what the card allows until then and after, and the public page on
 * H-4 work permits (one rule, convex/lib/h4Road.ts). Nothing until the day the card ends is in.
 */
export function H4RenewalNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = h4RenewalLines(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <p>
        <Link href={H4_EAD_PAGE} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          <KeepWhole>H-4 work permits and renewals</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
