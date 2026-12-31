import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { WageAxis, niceStep } from "@/components/wages/WageAxis";
import { formatDollars } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Pay, as money: one green bar a row from $0 to the row's middle wage, on a dollar scale printed under the set, each
 * figure printed on its row. The rest of a row's percentiles are in its readout and in the table beside it. A picked
 * row (the state a map beside the list is on) is lime. Waits have their own bar (WaitBars).
 */

export interface PayBar {
  key: string;
  label: string;
  /** Said after the name: "12,345 cases". */
  note?: string;
  pay: number;
  /** The readout, lines split by "\n". */
  tip: string;
  /** Where the row's name leads. Not with `onPick`: the row is a button then. */
  href?: string | null;
}

/** The end of the dollar scale: the next round step past the highest pay. */
export function payScaleEnd(most: number): number {
  const step = niceStep(most, 4);
  return Math.ceil(most / step) * step;
}

export function PayBars({
  rows,
  label,
  most,
  picked = null,
  onPick,
  className,
}: {
  rows: readonly PayBar[];
  label: string;
  /** The highest pay of the whole set, where `rows` is one page of it: every page keeps one scale. */
  most?: number;
  picked?: string | null;
  /** Makes each row a button. */
  onPick?: (key: string) => void;
  className?: string;
}) {
  const top = payScaleEnd(Math.max(most ?? 0, ...rows.map((r) => r.pay)));
  if (rows.length === 0 || top <= 0) return null;
  return (
    <div className={className}>
      <ChartTips label={label}>
        <ol className="grid grid-cols-1 gap-2">
          {rows.map((r) => {
            const on = r.key === picked;
            const row = (
              <>
                <span className="flex items-baseline justify-between gap-x-3 text-sm leading-snug">
                  <span className="min-w-0">
                    {r.href && !onPick ? (
                      <IntentLink href={r.href} className="link py-3.5 font-semibold sm:py-0">
                        {keepWhole(r.label)}
                      </IntentLink>
                    ) : (
                      <span className="font-semibold">{keepWhole(r.label)}</span>
                    )}
                    {r.note ? <span className="text-soft">{`, ${r.note}`}</span> : null}
                  </span>{" "}
                  <span className="shrink-0 font-bold tabular-nums">{formatDollars(r.pay)}</span>
                </span>{" "}
                <span aria-hidden="true" className="mt-0.5 block h-4 w-full bg-sage">
                  <span
                    className={cn("block h-full border-r-[3px]", on ? "border-foreground bg-primary" : "border-data-good-ink bg-chart-green")}
                    style={{ width: `${Math.round(Math.max(1, (r.pay / top) * 100) * 10) / 10}%` }}
                  />
                </span>
              </>
            );
            return (
              <Fragment key={r.key}>
                {" "}
                <li data-tip={r.tip}>
                  {onPick ? (
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onPick(r.key)}
                      className="block min-h-11 w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {row}
                    </button>
                  ) : (
                    row
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </ChartTips>
      <WageAxis domain={[0, top]} ticks={4} className="mt-2" />
    </div>
  );
}
