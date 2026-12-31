import { IntentLink } from "@/components/ui/intent-link";

import { MIN_DECIDED_FOR_BAND_RATE, fiscalYearSpan, reversals, worstBand, type WageBandRate, type WageBandSeries } from "@/lib/wageLadder";
import { MoreText } from "@/components/data/MoreText";
import { WageBandYearPicker } from "./WageBandYearPicker";

/**
 * Denial rate by wage band, at the resolution the data actually supports.
 *
 * AN EARLIER VERSION OF THIS COMPONENT SHIPPED A FINDING THAT WAS A BINNING
 * ARTEFACT, and the retraction is the reason it now looks like this. With five
 * wide bands the pooled corpus reads 5.22 / 5.21 / 2.88 / 2.04 / 1.47 and each
 * fiscal year appeared to tell a tidy story, including "FY2024 falls at every
 * step". At eleven bands over the same cases, FY2024 goes 9.47% then 12.18%:
 * it does not fall at every step, it never did, and the claim was a property of
 * where the edges were drawn rather than of the filings.
 *
 * WHAT SURVIVES EVERY RESOLUTION, and is therefore all this figure claims:
 *   - the rate broadly falls as the wage rises, roughly 5% to roughly 1.4%
 *   - it does not fall smoothly, at any binning tried
 *   - the top is not the floor: over $160k is higher than $130k-$160k in
 *     each of FY2024 to FY2026 (1.63 vs 1.37, 0.91 vs 0.74, 2.38 vs 2.11), on
 *     tens of thousands of cases each, which a single "over $130k" band erases
 *
 * THE OLDER FILES' YEARS (FY2008 to FY2023, `history` on the series) are choices of the same picker on a scale of their
 * own: their wages are as offered then, so a band holds a different part of each year's range, and their rates would
 * otherwise set the scale the recent years are read on. The pooled set pools the recent years only, and its name says
 * which.
 *
 * NO CAUSE IS OFFERED, and the reason is the same one the site gives for
 * refusing a blended risk score: wage, occupation and employer are entangled,
 * the low bands are dominated by particular occupations, and nothing here can
 * separate them. Naming a cause would be narrating a story over a correlation.
 */

export interface DenialByWageBandProps {
  /** Per-year series at FINE resolution, oldest first. */
  byYear: WageBandSeries[];
  /** The pooled window across every year, at FINE resolution. */
  pooled: WageBandRate[];
  className?: string;
}

export function DenialByWageBand({ byYear, pooled, className }: DenialByWageBandProps) {
  const pooledName = fiscalYearSpan(byYear.filter((s) => !s.history).map((s) => s.fiscalYear)) ?? "Recent years";

  const known = pooled.filter((b) => b.deniedPct !== null);
  const lowest = known[0];
  const highest = known[known.length - 1];
  const peak = worstBand(pooled);
  const bumps = reversals(pooled);

  return (
    <div className={className}>
      {/* The reading goes ABOVE the drawing. A reader who forms an impression
          from the bars first and meets the caveat afterwards has already been
          misled, which is exactly how the retracted version worked. */}
      <MoreText gist={"Denials fall as the offered wage rises."}>
        <p className="text-base leading-relaxed text-soft">
          The denial rate broadly falls as the offered wage rises
          {lowest && highest ? (
            <>
              , from {(lowest.deniedPct as number).toFixed(1)}% in the{" "}
              {lowest.band.toLowerCase()} band to{" "}
              {(highest.deniedPct as number).toFixed(1)}% in the{" "}
              {highest.band.toLowerCase()} band
            </>
          ) : null}
          . It doesn&apos;t fall smoothly.{" "}
          {peak ? (
            <>
              The highest rate here is {peak.band.toLowerCase()} at{" "}
              {(peak.deniedPct as number).toFixed(2)}%. That band isn&apos;t the bottom of the
              range.{" "}
            </>
          ) : null}
          {bumps.length > 0 ? (
            <>
              {bumps.length === 1 ? "One pair of neighbouring bands goes" : `${bumps.length} pairs of neighbouring bands go`}{" "}
              the wrong way.{" "}
            </>
          ) : null}
          Where those bumps sit moves with the band edges, so no cause is offered
          for them: wage, occupation and employer are entangled here and nothing
          separates them.
        </p>
      </MoreText>{" "}
      <div className="mt-6">
        <WageBandYearPicker years={byYear} pooled={pooled} pooledName={pooledName} />
      </div>{" "}
      {/* The denominator changes how every rate reads, so it stays visible. */}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Withdrawn cases are excluded, because a withdrawal is the employer stopping.
        It isn&apos;t a decision going against anyone. A band with fewer than{" "}
        {MIN_DECIDED_FOR_BAND_RATE.toLocaleString("en-US")} decided cases is
        withheld rather than drawn.
      </p>{" "}
      <p className="mt-2">
        <IntentLink href="/perm-denial-risk" className="link inline-flex min-h-11 items-center font-semibold">
          Denial rates by job, state and what was declared
        </IntentLink>
      </p>
    </div>
  );
}
