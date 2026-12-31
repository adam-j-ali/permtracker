import {
  RUNGS,
  isComplete,
  moneyShort,
  payTip,
  type Ladder,
} from "@/lib/wageLadder";
import { hardlyDiffer } from "@/lib/flatSeries";
import { formatDollars } from "@/lib/format";
import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * One subject's middle wage in each fiscal year, a column a year from $0, the newest in lime.
 *
 * A median per year answers "did pay move". The whole ladder per year answers
 * "which part of it moved", and those are different: Software Developers'
 * median rose 5.2% across FY2024 to FY2026 while the 95th rose 8.5% and the
 * 90th did not move at all. The top stretched; the middle drifted.
 *
 * THE POPULATION GUARD IS NOT OPTIONAL. `perm_wage_stats` cells are counted
 * per year, and some occupations change size by an order of magnitude between
 * them: Meat, Poultry and Fish Cutters go from 756 certified cases in FY2024
 * to 6,165 in FY2025, and its median falls 10.7% over the same span. Reading
 * that as a pay cut is the mistake. When the count moves this much the
 * component says so instead of describing the shift as if the same population
 * had been measured twice.
 */

/** Above this ratio between the largest and smallest year, say so. */
export const COMPOSITION_RATIO = 2;

/** The four figures in everyday words, lowest first. */
const FOUR = { p10: "1 in 10 paid under", p50: "Half paid over", p90: "1 in 10 paid over", p95: "1 in 20 paid over" } as const;

/** Years this alike would be a row of equal columns: the sentence and the four figures say it, and no chart is drawn. */
export const drawsYears = (years: Ladder[]) => !hardlyDiffer(years.filter(isComplete).map((l) => l.p50 as number));

export interface PayByYearProps {
  /** Oldest first. Years with an incomplete ladder are dropped. */
  years: Ladder[];
  /** What one row's count counts. */
  unit?: string;
  className?: string;
}

export function PayByYear({
  years,
  unit = "certified cases",
  className,
}: PayByYearProps) {
  const drawable = years.filter(isComplete);
  if (drawable.length < 2) return null;

  const first = drawable[0]!;
  const last = drawable[drawable.length - 1]!;
  const counts = drawable.map((l) => l.count);
  const ratio = Math.max(...counts) / Math.max(1, Math.min(...counts));
  const composition = ratio >= COMPOSITION_RATIO;

  const move = (r: (typeof RUNGS)[number]) => {
    const a = first[r] as number;
    const b = last[r] as number;
    return a > 0 ? ((b - a) / a) * 100 : null;
  };

  return (
    <div className={className}>
      <p className="text-base font-semibold" data-answer="">
        <KeepWhole>{`The middle wage was ${formatDollars(last.p50 as number)} in ${last.label}, against ${formatDollars(first.p50 as number)} in ${first.label}.`}</KeepWhole>
      </p>{" "}
      {drawsYears(years) ? (
        <ColumnChart
          className="mt-3 max-w-xl"
          tone="green"
          label="The middle wage by fiscal year"
          unit="Middle wage in dollars"
          showMax={false}
          nameEach
          columns={drawable.map((l) => ({
            key: l.key,
            label: l.label,
            value: l.p50 as number,
            top: drawable.length > 4 ? moneyShort(l.p50 as number) : formatDollars(l.p50 as number),
            now: l === last,
            tip: payTip(l, unit),
          }))}
        />
      ) : null}{" "}

      {/* Rung by rung, so a reader can see which part of the distribution
          actually moved rather than inferring it from two medians. */}
      <dl className="mt-6 grid [&>*]:min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(FOUR) as (keyof typeof FOUR)[]).map((r) => {
          const pct = move(r);
          return (
            <div key={r} className="bg-sage p-3">
              <dt className="text-sm font-bold text-muted-foreground">
                {FOUR[r]}
              </dt>{" "}
              <dd className="mt-1 font-heading text-lg font-bold tabular-nums">
                {formatDollars(last[r] as number)}
              </dd>{" "}
              {/* No second line at all when the change cannot be computed. A
                  placeholder glyph in a numeric column reads as a value. */}
              {pct === null ? null : (
                <dd className="mt-0.5 font-mono text-sm tabular-nums text-muted-foreground">
                  <KeepWhole>{`${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% since ${first.label}`}</KeepWhole>
                </dd>
              )}
            </div>
          );
        })}{" "}
      </dl>

      {/* A warning that the years count different groups changes how the ladder reads, so it stays open; the plain
          note on how each year is counted is folded. */}
      {composition ? (
        <p className="mt-4 border-2 border-data-warn bg-data-warn/8 p-3 text-sm leading-relaxed text-soft">
          <b className="font-bold text-data-warn-ink">
            These years aren&apos;t measuring the same group of filings.
          </b>{" "}
          The count moves by {ratio.toFixed(1)} times between the largest year
          and the smallest, so a change in the ladder is at least partly a
          change in which employers filed. It isn&apos;t only a change in what the
          work pays. Read the shape of each year, because the difference between years can mislead.
        </p>
      ) : (
        <FinePrint summary="How each year is counted" className="mt-4">
          <p>
            Each column is that fiscal year&apos;s certified filings, counted on
            their own, so a year resting on far fewer cases is a thinner
            measurement than one with more.
          </p>
        </FinePrint>
      )}
    </div>
  );
}
