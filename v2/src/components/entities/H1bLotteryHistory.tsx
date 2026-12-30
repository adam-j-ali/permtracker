"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import type { LotteryYear } from "@/lib/db/h1bLotteryFoia";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatWholeShare } from "@convex/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * How one employer fared in the H-1B lottery, FY2021 to FY2024: registrations
 * entered, how many were selected, and what became of the petitions. From
 * USCIS's registration records, released to Bloomberg News under FOIA; the
 * loader checked every year against USCIS's published totals before keeping
 * it. Before FY2025 one person could be registered several times, so a
 * registration is not a person.
 */

const SOURCE = "https://github.com/BloombergGraphics/2024-h1b-immigration-data";

export function H1bLotteryHistory({ years, className }: { years: LotteryYear[] | null; className?: string }) {
  if (!years || years.length === 0) return null;
  const peak = Math.max(...years.map((y) => y.registrations), 1);
  return (
    <section className={cn("mt-10 border-2 shadow-hard p-6 sm:p-8 bg-card border-border", className)}>
      <h2 className={CARD_TITLE}><KeepWhole>{"In the H-1B lottery, FY"}</KeepWhole>{years[0]!.fy} to FY{years[years.length - 1]!.fy}</h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Registrations entered and selected, and the petitions that followed. Until FY2025 one person could be registered
        more than once, so a registration isn&apos;t a person.
      </p>{" "}
      <ChartTips label="Lottery registrations by year" className="mt-5">
      <ul className="space-y-3" aria-label="Lottery registrations by year">
        {[...years].reverse().map((y) => {
          const share = formatWholeShare(y.registrations > 0 ? y.selected / y.registrations : 0);
          return (
            <Fragment key={y.fy}>
              {" "}
              <li
                data-tip={`FY${y.fy}\n${formatInt(y.selected)} selected (${share})\n${formatInt(y.registrations - y.selected)} not selected\n${formatInt(y.registrations)} registrations\n${formatInt(y.petitioned)} petitions filed, ${formatInt(y.approved)} approved, ${formatInt(y.denied)} denied`}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-mono text-sm font-bold">FY{y.fy}</span>{" "}
                  <span className="text-sm tabular-nums text-soft">
                    {formatInt(y.selected)} of {formatInt(y.registrations)} selected ({share}), {formatInt(y.petitioned)} petitions filed,{" "}
                    {formatInt(y.approved)} approved, {formatInt(y.denied)} denied
                  </span>
                </span>{" "}
                <span className="mt-1 flex h-3 w-full bg-sage" aria-hidden="true">
                  <span className="h-full bg-primary" style={{ width: `${(y.selected / peak) * 100}%` }} />{" "}
                  <span className="h-full bg-chart-yellow" style={{ width: `${((y.registrations - y.selected) / peak) * 100}%` }} />
                </span>
              </li>
            </Fragment>
          );
        })}
      </ul>
      </ChartTips>{" "}
      {/* The key and the source credit stay open under the bars; how the records were checked and matched is folded. */}
      <p className="mt-3 text-sm text-muted-foreground">
        Green: selected. Yellow: not selected. From USCIS&apos;s registration records, obtained by Bloomberg News under
        FOIA and{" "}
        <a target="_blank" href={SOURCE} rel="noopener noreferrer" className="link">
          published by Bloomberg
        </a>{" "}
        (Apache-2.0).
      </p>{" "}
      <FinePrint summary="How these are matched" className="mt-1">
        <p>
          USCIS queried them in May 2024, and each year matches USCIS&apos;s own registration totals. Matched by
          employer name, like the figures above.
        </p>
      </FinePrint>
    </section>
  );
}
