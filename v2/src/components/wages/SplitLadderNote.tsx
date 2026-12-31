import { isComplete, widestStep, type Ladder, type Rung } from "@/lib/wageLadder";
import { formatDollars } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MoreText } from "@/components/data/MoreText";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Names the ladders with the widest jump between two neighbouring rungs.
 *
 * A ladder whose rungs climb evenly describes one population. A ladder with a
 * jump in the middle describes two, and its median lands inside the jump where
 * hardly anybody is. Georgia is the clearest: the 25th sits at $24,360, the
 * median at $30,202 and the 75th at $100,000, so the median describes neither
 * the poultry plants nor the Atlanta software offices.
 *
 * WHERE THE THRESHOLD COMES FROM, BECAUSE IT IS A JUDGEMENT AND NOT A LAW.
 * Measured over the 49 states carrying a full ladder, the widest adjacent-rung
 * ratio runs from 1.44 to 3.31. It is a continuum with no natural break, so
 * any cut is a choice. 2.0 admits 26 of 49, which is more than half and
 * therefore says nothing. 2.5 admits five (GA 3.31, NC 3.24, AR 2.81, MO 2.72,
 * PA 2.71) and sits in the largest gap in that part of the range, between
 * PA at 2.71 and Montana at 2.43. California, a wide but single distribution,
 * measures 2.00 and is correctly excluded.
 *
 * The states are found by measurement rather than kept in a list, so the
 * sentence stays true after the next quarterly ingest instead of quietly
 * naming whichever states happened to qualify when it was written.
 */

/** A rung in everyday words, as the sentence says it: "between the middle wage and the wage 1 in 4 is over". */
const RUNG_WORDS: Record<Rung, string> = {
  p5: "the wage 1 in 20 is under",
  p10: "the wage 1 in 10 is under",
  p25: "the wage 1 in 4 is under",
  p50: "the middle wage",
  p75: "the wage 1 in 4 is over",
  p90: "the wage 1 in 10 is over",
  p95: "the wage 1 in 20 is over",
};

/** Below this the rungs climb evenly enough that a median describes the set. */
export const SPLIT_RATIO = 2.5;

export function SplitLadderNote({
  ladders,
  className,
  limit = 3,
}: {
  ladders: Ladder[];
  className?: string;
  limit?: number;
}) {
  const split = ladders
    .filter(isComplete)
    .map((l) => ({ ladder: l, step: widestStep(l) }))
    .filter(
      (x): x is { ladder: Ladder; step: NonNullable<ReturnType<typeof widestStep>> } =>
        x.step !== null && x.step.ratio >= SPLIT_RATIO,
    )
    .sort((a, b) => b.step.ratio - a.step.ratio)
    .slice(0, limit);

  if (split.length === 0) return null;
  const first = split[0]!;

  return (
    <MoreText gist={"In a few rows the middle wage fits neither group of jobs."}>
      <p className={cn("text-sm leading-relaxed text-muted-foreground", className)}>
        In a few rows the pay jumps instead of climbing, which is what two groups of jobs
        sharing one row looks like. {keepWhole(first.ladder.label)} rises{" "}
        {first.step.ratio.toFixed(1)} times between {RUNG_WORDS[first.step.from]} and{" "}
        {RUNG_WORDS[first.step.to]}, from{" "}
        {formatDollars(first.ladder[first.step.from] as number)} to{" "}
        {formatDollars(first.ladder[first.step.to] as number)}
        {split.length > 1 ? (
          <>
            , and{" "}
            {split
              .slice(1)
              .map((s) => s.ladder.label)
              .join(" and ")}{" "}
            jump too
          </>
        ) : null}
        . The middle wage of such a row falls in or beside the jump, so few of its filings offer it.
      </p>
    </MoreText>
  );
}
