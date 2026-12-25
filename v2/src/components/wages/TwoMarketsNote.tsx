import { isComplete, overlaps, type Ladder } from "@/lib/wageLadder";
import { formatDollars } from "@/lib/format";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The separation claim, stated only when the numbers still support it.
 *
 * A sentence like "the lowest-paid software developers out-earn the
 * highest-paid meat cutters" is true today and is a property of the current
 * disclosure window, not a law. So it is MEASURED at render time from the
 * ladders being drawn: the highest and lowest median in the set, `overlaps`
 * to check the two distributions really are disjoint, and the ratio computed
 * rather than typed. When a future ingest makes them overlap, the paragraph
 * says so instead of repeating a claim that stopped being true.
 */
export function TwoMarketsNote({
  ladders,
  className,
}: {
  ladders: Ladder[];
  className?: string;
}) {
  const drawable = ladders.filter(isComplete);
  if (drawable.length < 2) return null;
  const sorted = [...drawable].sort(
    (a, b) => (a.p50 as number) - (b.p50 as number),
  );
  const low = sorted[0]!;
  const high = sorted[sorted.length - 1]!;
  const disjoint = !overlaps(low, high);
  const floor = low.p95 as number;
  const ratio = floor > 0 ? (high.p5 as number) / floor : null;

  return (
    <p className={cn("text-sm leading-relaxed text-muted-foreground", className)}>
      {disjoint && ratio !== null ? (
        <>
          The two ends don&apos;t meet. {keepWhole(high.label)} open at{" "}
          {formatDollars(high.p5 as number)} on the 5th percentile, which is{" "}
          {ratio.toFixed(1)} times what {low.label.toLowerCase()} reach at the
          95th ({formatDollars(floor)}). There&apos;s no wage at which those two
          populations overlap, and they run through the same federal process at
          the same time.
        </>
      ) : (
        <>
          The highest-paid and lowest-paid occupations in this set now overlap:{" "}
          {keepWhole(high.label)} start at {formatDollars(high.p5 as number)} on the 5th percentile
          against {formatDollars(low.p95 as number)} at the 95th for{" "}
          {low.label.toLowerCase()}.
        </>
      )}
    </p>
  );
}
