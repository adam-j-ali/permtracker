import { WaitTrendWindows } from "@/components/numbers/WaitTrendWindows";
import { monthSeries, type WaitTrend } from "@/lib/pwdNow";
import { packTrend } from "@/lib/waitTrendPack";

/**
 * How long each month's decisions waited, as a line (the median, filing to
 * decision: a level that moves, where a column's height would read as an
 * amount), from build_wait_trends.py. A month with no reading breaks the line
 * and keeps an empty outline, never a zero: October 2025 was the federal shutdown, and
 * the months between DOL's last published file and our own check's dated
 * months have no measurement yet. The newest month's point is lime; one
 * still under way is hollow.
 *
 * THREE FISCAL YEARS AT A TIME. The PERM trend runs from FY2015 (DOL's older
 * files), about 145 months, too many to tap apart on a phone. So a long trend shows its newest window
 * first, with a row of choices for each earlier one (`waitWindows`), every
 * window on one scale so they compare; each window is in the page, the ones
 * not picked hidden. A trend of a few years (the wage requests', from FY2024)
 * stays one chart.
 */
export function WaitTrendChart({
  trend,
  noun,
  label,
  idBase = "wait-trend",
}: {
  trend: WaitTrend;
  noun: string;
  label: string;
  /** Prefixes each window's id; unique on the page. */
  idBase?: string;
}) {
  return (
    <WaitTrendWindows
      packed={packTrend(monthSeries(trend))}
      filesEnd={trend.filesThrough.slice(0, 7)}
      noun={noun}
      label={label}
      idBase={idBase}
    />
  );
}
