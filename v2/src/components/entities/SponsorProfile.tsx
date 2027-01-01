"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { factSentence, partBasis, partRank, partValue, type SponsorFact, type SponsorPart } from "@/lib/sponsorProfile";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * How a sponsor compares, part by part: each figure with what it counts, and
 * where it stands among the sponsors with enough cases for the figure to mean
 * something, in words. A share draws itself on a 0 to 100 bar; a count has no
 * whole to be a part of, so it has no bar (a bar of the rank sat a third full
 * under a rate of 9%). Then the facts on its record, each a sentence with a date.
 *
 * NO SINGLE SCORE. The parts measure different things (an approval rate, a
 * volume, a mix of hires), and a blend of them would read as a precision the
 * data can't support; the same reason /perm-denial-risk refuses one. Plain
 * server markup; absent when the sponsor has no part and no fact.
 */

/** The parts that are a share of something, by the colour each draws in: approved is green. */
const SHARES: Partial<Record<SponsorPart["id"], string>> = {
  perm_rate: "bg-chart-green border-data-good-ink",
  uscis_rate: "bg-chart-green border-data-good-ink",
  transfer_share: "bg-chart-blue border-data-info-ink",
  senior_share: "bg-chart-blue border-data-info-ink",
};

export function SponsorProfile({
  parts,
  facts,
  className = "mt-10",
}: {
  parts: readonly SponsorPart[];
  facts: readonly SponsorFact[];
  className?: string;
}) {
  if (parts.length === 0 && facts.length === 0) return null;
  return (
    <section className={className} aria-labelledby="sponsor-profile">
      <h3 id="sponsor-profile" className="font-heading text-lg font-bold">
        How this sponsor ranks
      </h3>{" "}

      {parts.length ? (
        <ChartTips label="How this sponsor ranks on each part">
        <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 [&>*]:min-w-0">
          {parts.map((p) => {
            const share = SHARES[p.id];
            return (
              <Fragment key={p.id}>
                {" "}
                <li>
                  <p className="text-sm font-bold">{keepWhole(p.label)}</p>{" "}
                  <p className="mt-0.5">
                    <span className="font-heading text-2xl font-bold tabular-nums">{partValue(p)}</span>{" "}
                    <span className="text-sm text-muted-foreground">{keepWhole(partBasis(p))}</span>
                  </p>{" "}
                  {share ? (
                    <div aria-hidden="true" className="mt-2 h-3 bg-sage" data-tip={`${p.label}\n${partValue(p)} ${partBasis(p)}`}>
                      <div className={cn("h-full", p.value > 0 && "border-r-[3px]", share)} style={{ width: `${Math.min(100, Math.max(0, p.value * 100))}%` }} />
                    </div>
                  ) : null}{" "}
                  <p className="mt-1 text-sm text-muted-foreground">{keepWhole(partRank(p))}</p>
                </li>
              </Fragment>
            );
          })}
        </ul>
        </ChartTips>
      ) : null}{" "}
      {facts.length ? (
        <div className="mt-5 border-t-2 border-border pt-3">
          <h3 className="text-sm font-bold">Also on record</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
            {facts.map((f, i) => (
              <Fragment key={`${f.id}-${i}`}>
                {" "}
                <li>{factSentence(f)}</li>
              </Fragment>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
