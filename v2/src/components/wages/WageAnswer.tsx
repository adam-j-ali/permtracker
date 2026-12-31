import { ColumnChart } from "@/components/numbers/ColumnChart";
import { formatDollars, formatInt } from "@/lib/format";
import { BAND_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * The one answer on pay, said then drawn: what half the offers reached, and the offers as columns by wage band with the
 * band holding that figure marked. The wages page shows it on top for every job, and the explorer for a pick.
 */
export function WageAnswer({
  who,
  middle,
  bins,
  binWidth,
  below,
  above,
  nounPlural,
}: {
  /** "Half of PERM jobs". */
  who: string;
  middle: number;
  bins: readonly { from: number; count: number }[];
  binWidth: number;
  /** Offers outside the drawn range: counted and said, never drawn. */
  below: number;
  above: number;
  nounPlural: string;
}) {
  const band = (from: number) => `${formatDollars(from)} to ${formatDollars(from + binWidth)}`;
  return (
    <>
      <h2 className={cn(BAND_TITLE, "max-w-3xl")}>{`${who} offered ${formatDollars(middle)} or more`}</h2>{" "}
      {bins.length > 0 ? (
        <>
          <ColumnChart
            className="mt-5"
            label={`Where the wages land, ${nounPlural} by wage band`}
            unit={nounPlural}
            rowHead="Wage band"
            height="h-44 sm:h-56"
            first={formatDollars(bins[0]!.from)}
            last={formatDollars(bins.at(-1)!.from + binWidth)}
            columns={bins.map((b) => ({
              key: String(b.from),
              value: b.count,
              label: band(b.from),
              tip: `${band(b.from)}\n${formatInt(b.count)} ${nounPlural}`,
              tone: middle >= b.from && middle < b.from + binWidth ? ("green" as const) : ("blue" as const),
            }))}
          />{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            {`Each column is a ${formatDollars(binWidth)} band, and the green one holds the middle.`}
            {below > 0 || above > 0
              ? ` ${formatInt(below + above)} ${nounPlural} sit outside this range and are counted but not drawn, so the axis isn't stretched by a handful of outliers.`
              : null}
          </p>
        </>
      ) : null}
    </>
  );
}
