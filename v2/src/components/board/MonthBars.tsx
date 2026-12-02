"use client";

import Link from "next/link";
import { Fragment, useState } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ChoiceRow } from "@/components/ui/choice-row";
import { changeText, type BoardBar, type BoardCompare, type BoardGrain, type BoardLens } from "@/lib/boardMonths";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthDay } from "@convex/lib/months";

/**
 * The PERM board's period bars: every filing month (or quarter, or fiscal year) and how its cases stand now, or what
 * DOL decided in each, with each period set against the one before or the same one a year earlier. The figures are
 * worked out on the server (src/lib/boardMonths.ts); this part only switches between them.
 *
 * Status colours are the site's: certified green, denied red, withdrawn purple, still waiting yellow. The lime column
 * is where DOL is now (filed) or the period still running (decided), the chart's "now". A filing month's column opens
 * the month's own page, its days and its cases.
 */

export interface MonthBarsProps {
  bars: Readonly<Record<BoardLens, Readonly<Record<BoardGrain, readonly BoardBar[]>>>>;
}

const LENS_OPTIONS = [
  { value: "filed", label: "Filed in" },
  { value: "decided", label: "Decided in" },
] as const;
const GRAIN_OPTIONS = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "fy", label: "Fiscal year" },
] as const;
const COMPARE_OPTIONS = [
  { value: "previous", label: "The period before" },
  { value: "last-year", label: "A year earlier" },
] as const;

const FILL = {
  certified: "bg-data-good-ink",
  denied: "bg-data-bad-ink",
  withdrawn: "bg-data-purple-ink",
  waiting: "bg-chart-yellow border-t-2 border-data-warn-ink",
} as const;

const KEY: { key: keyof typeof FILL; text: string; lenses: readonly BoardLens[] }[] = [
  { key: "certified", text: "Certified", lenses: ["filed", "decided"] },
  { key: "denied", text: "Denied", lenses: ["filed", "decided"] },
  { key: "withdrawn", text: "Withdrawn", lenses: ["filed", "decided"] },
  { key: "waiting", text: "Still waiting", lenses: ["filed"] },
];

const GRAIN_WORD: Record<BoardGrain, string> = { month: "month", quarter: "quarter", fy: "fiscal year" };

/** The other period a bar is set against, under the compare choice. */
function againstOf(b: BoardBar, compare: BoardCompare) {
  return compare === "previous" ? b.previous : b.lastYear;
}

/** "1,234 decided, +12% on Oct 2026": a bar's figure and its change, in words. */
export function barReadout(b: BoardBar, lens: BoardLens, compare: BoardCompare): string {
  const what = lens === "filed" ? `${formatInt(b.total)} filed, ${formatInt(b.waiting)} still waiting` : `${formatInt(b.total)} decided`;
  const through = b.through ? ` through ${monthDay(b.through) ?? b.through}` : "";
  const other = againstOf(b, compare);
  const change = other ? `, ${changeText(b.total, other.total)} on ${other.label} (${formatInt(other.total)})` : "";
  return `${b.label}${through}: ${what}${change}`;
}

function columnsOf(bars: readonly BoardBar[], lens: BoardLens, compare: BoardCompare): Column[] {
  return bars.map((b) => {
    const other = againstOf(b, compare);
    const lines = [b.label + (b.current ? (lens === "filed" ? ", still taking filings" : ", so far") : "")];
    if (b.front) lines.push("DOL is deciding this month");
    lines.push(`${formatInt(b.certified)} certified`, `${formatInt(b.denied)} denied`, `${formatInt(b.withdrawn)} withdrawn`);
    if (lens === "filed") lines.push(`${formatInt(b.waiting)} still waiting`);
    if (other) lines.push(`${changeText(b.total, other.total)} on ${other.label}`);
    const parts = [
      { value: b.certified, fill: FILL.certified, label: "Certified" },
      { value: b.denied, fill: FILL.denied, label: "Denied" },
      { value: b.withdrawn, fill: FILL.withdrawn, label: "Withdrawn" },
      ...(lens === "filed" ? [{ value: b.waiting, fill: FILL.waiting, label: "Still waiting" }] : []),
    ];
    return {
      key: b.key,
      value: b.total,
      label: b.label,
      tip: lines.join("\n"),
      now: lens === "filed" ? b.front : b.current,
      partial: b.current,
      href: b.href ?? undefined,
      top: b.front ? "DOL is here" : undefined,
      mark: other?.total,
      parts,
    };
  });
}

export function MonthBars({ bars }: MonthBarsProps) {
  const [lens, setLens] = useState<BoardLens>("filed");
  const [grain, setGrain] = useState<BoardGrain>("month");
  const [compare, setCompare] = useState<BoardCompare>("previous");
  const shown = bars[lens][grain];
  const columns = columnsOf(shown, lens, compare);
  // The newest whole period leads the readout: one still running is read beside it, never instead of it.
  const newestWhole = [...shown].reverse().find((b) => !b.current) ?? null;
  const running = shown.at(-1)?.current ? shown.at(-1)! : null;
  const unit = lens === "filed" ? "Cases filed" : "Cases decided";

  return (
    <div>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <ChoiceRow label="Count cases by when they were" options={LENS_OPTIONS} value={lens} onChange={setLens} />{" "}
        <ChoiceRow label="Period" options={GRAIN_OPTIONS} value={grain} onChange={setGrain} />{" "}
        <ChoiceRow label="Set each against" options={COMPARE_OPTIONS} value={compare} onChange={setCompare} />
      </div>{" "}
      {shown.length ? (
        <>
          <ColumnChart
            className="mt-6"
            label={`PERM cases by the ${GRAIN_WORD[grain]} they were ${lens === "filed" ? "filed" : "decided"} in, by how they stand`}
            unit={unit}
            first={shown[0]!.label}
            last={shown.at(-1)!.label}
            height="h-40 sm:h-52"
            topsFrom="sm"
            columns={columns}
            markKey={compare === "previous" ? `The ${GRAIN_WORD[grain]} before` : "A year earlier"}
            partialKey={lens === "filed" ? "Still taking filings" : "So far"}
          />{" "}
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {KEY.filter((k) => k.lenses.includes(lens)).map((k) => (
              <Fragment key={k.key}>
                {" "}
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn("inline-block size-3", FILL[k.key])} />
                  {k.text}
                </li>
              </Fragment>
            ))}
          </ul>{" "}
          <div className="mt-5 space-y-1 text-base">
            {newestWhole ? <p className="font-semibold">{barReadout(newestWhole, lens, compare)}</p> : null}{" "}
            {running ? <p className="text-soft">{barReadout(running, lens, compare)}</p> : null}{" "}
            {lens === "filed" && grain === "month" ? (
              <p className="text-sm text-soft">Each filing month opens its own page: its days, every status and its cases.</p>
            ) : null}
          </div>{" "}
          <details className="group mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold underline decoration-2 underline-offset-4">
              {`Every ${GRAIN_WORD[grain]} in a table`}
            </summary>{" "}
            <ScrollBox label={`PERM cases by ${GRAIN_WORD[grain]}`} className="mt-3">
              <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-foreground">
                    <th scope="col" className="py-2 pr-3">{GRAIN_WORD[grain].replace(/^./, (c) => c.toUpperCase())}{" "}</th>
                    <th scope="col" className="py-2 pr-3 text-right">{unit}{" "}</th>
                    <th scope="col" className="py-2 pr-3 text-right">Certified{" "}</th>
                    <th scope="col" className="py-2 pr-3 text-right">Denied{" "}</th>
                    <th scope="col" className="py-2 pr-3 text-right">Withdrawn{" "}</th>
                    {lens === "filed" ? <th scope="col" className="py-2 pr-3 text-right">Still waiting{" "}</th> : null}
                    <th scope="col" className="py-2 text-right">{compare === "previous" ? "Against the one before" : "Against a year earlier"}{" "}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...shown].reverse().map((b) => {
                    const other = againstOf(b, compare);
                    return (
                      <tr key={b.key} className="border-b border-border">
                        <th scope="row" className="py-2 pr-3 font-semibold">
                          {b.href ? (
                            <Link href={b.href} className="link inline-flex min-h-11 items-center">
                              {b.label}
                            </Link>
                          ) : (
                            b.label
                          )}
                          {b.current ? <span className="font-normal text-soft">{lens === "filed" ? " (still taking filings)" : " (so far)"}</span> : null}{" "}
                        </th>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatInt(b.total)}{" "}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatInt(b.certified)}{" "}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatInt(b.denied)}{" "}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatInt(b.withdrawn)}{" "}</td>
                        {lens === "filed" ? <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatInt(b.waiting)}{" "}</td> : null}
                        <td className="py-2 text-right">{other ? `${changeText(b.total, other.total)} on ${other.label}` : "Not on record"}{" "}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollBox>
          </details>
        </>
      ) : (
        <p className="mt-6 text-base text-soft">Nothing on record for this view yet.</p>
      )}
    </div>
  );
}
