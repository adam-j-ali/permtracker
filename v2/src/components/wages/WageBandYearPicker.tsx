"use client";

import { FoldedFigures } from "@/components/ui/phone-table";
import { Fragment, useState } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ChoiceBox } from "@/components/ui/time-frame";
import { formatInt } from "@/lib/format";
import { worstBand, type WageBandRate, type WageBandSeries } from "@/lib/wageLadder";
import { cn } from "@/lib/utils";

/** The bar scale for a set of years: its highest rate. */
const scaleOf = (bands: readonly WageBandRate[]) => Math.max(1, ...bands.map((b) => b.deniedPct ?? 0));

const POOLED = "pooled";

/**
 * The denial rate at each wage band, one set of bars: the recent years together first, or any one fiscal year. The
 * recent years share one scale, and DOL's older files another, since their wages are as offered then and their rates
 * run higher. Each band's cases and margin are in its readout and in the table under the bars.
 */
export function WageBandYearPicker({ years, pooled, pooledName }: { years: readonly WageBandSeries[]; pooled: readonly WageBandRate[]; pooledName: string }) {
  const [picked, setPicked] = useState(POOLED);
  const year = years.find((s) => s.fiscalYear === picked);
  const bands = year?.bands ?? pooled;
  const name = year ? `FY${year.fiscalYear}` : pooledName;
  const recent = years.filter((s) => !s.history);
  const older = years.filter((s) => s.history);
  const max = scaleOf(year?.history ? older.flatMap((s) => s.bands) : [...recent.flatMap((s) => s.bands), ...pooled]);
  const worst = worstBand([...bands]);
  return (
    <div>
      <div className="flex">
        <ChoiceBox wide label="Decided in" value={year ? picked : POOLED} onChange={setPicked}>
          <option value={POOLED}>{`${pooledName} together`}</option>
          {[...years].reverse().map((s) => (
            <option key={s.fiscalYear} value={s.fiscalYear}>{`FY${s.fiscalYear}`}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {worst ? (
        <p className="mt-4 text-base font-semibold" data-answer="" aria-live="polite">
          {`In ${name}, jobs offering ${worst.band.toLowerCase()} were denied most, ${worst.deniedPct!.toFixed(1)}% of the time.`}
        </p>
      ) : null}{" "}
      <ChartTips label={`Denial rate by wage band, ${name}`} className="mt-4 max-w-3xl">
        <ul className="space-y-3">
          {bands.map((b) => (
            <Fragment key={b.from}>
              {" "}
              <li
                data-tip={[
                  `${name}: ${b.band}`,
                  b.deniedPct === null ? "Rate withheld, too few decided cases" : `${b.deniedPct.toFixed(2)}% denied`,
                  `${formatInt(b.denied)} denied of ${formatInt(b.decided)} decided`,
                  b.interval ? `95% interval ${b.interval.lo.toFixed(2)} to ${b.interval.hi.toFixed(2)}%` : null,
                ]
                  .filter(Boolean)
                  .join("\n")}
              >
                <span className="flex items-baseline justify-between gap-x-3 text-base">
                  <span className="min-w-0 font-semibold">{b.band}</span>{" "}
                  <span className="shrink-0 font-bold tabular-nums">{b.deniedPct === null ? "withheld" : `${b.deniedPct.toFixed(1)}%`}</span>
                </span>{" "}
                <span aria-hidden="true" className="mt-1 block h-4 bg-sage">
                  {b.deniedPct === null ? null : (
                    <span className={cn("block h-full bg-chart-red", b.deniedPct > 0 && "border-r-[3px] border-data-bad-ink")} style={{ width: `${Math.min(100, (b.deniedPct / max) * 100)}%` }} />
                  )}
                </span>
              </li>
            </Fragment>
          ))}
        </ul>
      </ChartTips>{" "}
      {year?.history ? (
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Wages are as offered that year, with no adjustment for inflation, so a band holds a different part of the
          year&apos;s range than it does today. The older years&apos; bars share a scale of their own.
        </p>
      ) : null}{" "}
      <FinePrint summary="The cases and the margin behind each rate" className="mt-3">
        <ScrollBox cue label={`Denied and decided cases by wage band, ${name}`}>
          <table className="w-full sm:min-w-[440px] text-left text-sm">
            <caption className="sr-only">{`Denied and decided cases by wage band, ${name}`}</caption>
            <thead className="border-b-2 border-border">
              <tr>
                <th scope="col" className="py-2 pr-3 font-bold">Wage offered{" "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold max-sm:hidden">Denied{" "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold">Decided{" "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold">Rate{" "}</th>
                <th scope="col" className="py-2 text-right font-bold max-sm:hidden">95% interval{" "}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {bands.map((b) => (
                <tr key={b.from} className="border-b border-border/25 max-sm:[&>td]:align-top">
                  <th scope="row" className="py-1.5 pr-3 font-normal max-sm:align-top">
                    {b.band}{" "}
                    <FoldedFigures across
                      wrap
                      items={[
                        { key: "denied", label: "Denied", value: formatInt(b.denied) },
                        { key: "interval", label: "95% interval", value: b.interval ? `${b.interval.lo.toFixed(2)} to ${b.interval.hi.toFixed(2)}%` : null },
                      ]}
                    />
                  </th>
                  <td className="py-1.5 pr-3 text-right max-sm:hidden">{formatInt(b.denied)}{" "}</td>
                  <td className="py-1.5 pr-3 text-right">{formatInt(b.decided)}{" "}</td>
                  <td className="py-1.5 pr-3 text-right">{b.deniedPct === null ? "Withheld" : `${b.deniedPct.toFixed(2)}%`}{" "}</td>
                  <td className="py-1.5 text-right max-sm:hidden">{b.interval ? `${b.interval.lo.toFixed(2)} to ${b.interval.hi.toFixed(2)}%` : ""}{" "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      </FinePrint>
    </div>
  );
}
