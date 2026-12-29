"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { n400EligibilityLines } from "@convex/lib/naturalization";
import { N400EditionNote } from "@/components/tools/N400EditionNote";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "./SavedFactAsk";

/**
 * Under a naturalization road's first step until the N-400 is filed: the first day the person can file, what it's
 * counted from, and the public calculator that counts it the same way (one rule, convex/lib/naturalization.ts).
 * Nothing until the day can be known.
 */
export function N400EligibilityNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = n400EligibilityLines(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <N400EditionNote />{" "}
      <p>
        <Link href="/tools/n400-early-filing" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the day is counted <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>{" "}
        <Link href="/tools/n400-physical-presence" className="link inline-flex min-h-11 items-center gap-1 font-semibold sm:ml-4">
          Count your days outside the US <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>{" "}
      <SavedFactAsk uses={["n400"]} />
    </div>
  );
}
