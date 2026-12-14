"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { CAP_GAP_PAGE, H1B_LOTTERY_PAGE, optClockLines } from "@convex/lib/optRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/** The OPT clock's sentences (convex/lib/optRoad.ts optClockLines), the first one stronger. Nothing without them. */
export function OptClockLines({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = optClockLines(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}
    </div>
  );
}

/**
 * The cap-gap in one sentence (8 CFR 214.2(f)(5)(vii)(A), as convex/lib/optRoad.ts quotes it), and where to go next:
 * the cap-gap and OPT days calculator, the H-1B lottery's odds, and the person's own H-1B when they keep one.
 */
export function OptCapGapNote({ visaHref, className }: { visaHref?: string | null; className?: string }): ReactNode {
  const links: { href: string; words: string }[] = [
    ...(visaHref ? [{ href: visaHref, words: "Your H-1B" }] : []),
    { href: CAP_GAP_PAGE, words: "Cap-gap and OPT days" },
    { href: H1B_LOTTERY_PAGE, words: "H-1B lottery odds" },
  ];
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      <p>
        <KeepWhole>
          An H-1B cap petition filed on time to change your status can carry your OPT past its end, to April 1 of the
          H-1B&apos;s fiscal year or its start date if that comes first. That&apos;s the cap-gap.
        </KeepWhole>
      </p>{" "}
      <ul className="flex flex-wrap gap-x-6">
        {links.map((l) => (
          <li key={l.href}>
            {" "}
            <Link href={l.href} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
              <KeepWhole>{l.words}</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Under an OPT road's period: the unemployment days used and left, the day it ends, and the cap-gap. */
export function OptPeriodNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  return (
    <div className={cn("space-y-3", className)}>
      <OptClockLines caseData={caseData} />{" "}
      <OptCapGapNote />
    </div>
  );
}
