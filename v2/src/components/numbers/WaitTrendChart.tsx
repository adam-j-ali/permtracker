import { WaitTrendWindows } from "@/components/numbers/WaitTrendWindows";
import { monthSeries, type WaitTrend } from "@/lib/pwdNow";
import { packTrend } from "@/lib/waitTrendPack";

/**
 * How long each month's decisions waited, one column a month (the median,
 * filing to decision), from build_wait_trends.py. A month with no reading is
 * an empty outline, never a zero: October 2025 was the federal shutdown, and
 * the months between DOL's last published file and our own check's dated
 * months have no measurement yet. The newest month is lime; one still under
 * way is hatched.
 *
 * THREE FISCAL YEARS AT A TIME. The PERM trend runs from FY2015 (DOL's older
 * files), about 145 months, and one column a month with 3px gaps runs off a
 * 375px phone past about a hundred. So a long trend shows its newest window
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
