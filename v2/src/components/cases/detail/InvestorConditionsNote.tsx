"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { investorConditionsLines, investorConditionsWindow } from "@/lib/investorConditions";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * On an EB-5 case once residence begins: the 90 days to file the I-829 (src/lib/investorConditions.ts), how long USCIS
 * takes with one, and where its receipt gets an alert. Nothing for any other category, or past the anniversary.
 */
export function InvestorConditionsNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const window = investorConditionsWindow(caseData, readerToday());
  if (!window) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {investorConditionsLines(window, (d) => longDate(d) ?? d).map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <p className="flex flex-wrap gap-x-5">
        <Link href="/uscis-processing-times/i-829" className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>How long an I-829 takes</KeepWhole>
        </Link>{" "}
        <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>Get emails about an I-829 receipt</KeepWhole>
        </Link>
      </p>
    </div>
  );
}
