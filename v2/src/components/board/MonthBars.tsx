"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, useState, useSyncExternalStore } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { ChoiceRow } from "@/components/ui/choice-row";
import { FoldedFigures } from "@/components/ui/phone-table";
import { changeText, type BoardBar, type BoardCompare, type BoardGrain, type BoardLens } from "@/lib/boardMonths";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthDay } from "@convex/lib/months";
import { FoldCaret } from "@/components/data/Fold";

/**
 * A board's period bars: every filing month (or quarter, or fiscal year) and how its cases stand now, or what the
 * agency decided in each, with each period set against the one before or the same one a year earlier. The figures are
 * worked out on the server (src/lib/boardMonths.ts for PERM, src/lib/pwdBoardMonths.ts for wage requests); this part
 * only switches between them. The scheme names the board's record and the parts each bar is split into: PERM's three
 * outcomes, or a wage request's decided and still waiting where DOL's service gives no split.
 *
 * Status colours are the site's: certified green, denied red, withdrawn purple, still waiting yellow. The lime column
 * is where DOL is now (filed) or the period still running (decided), the chart's "now". A filing month's column opens
 * the month's own page, its days and its cases, where the board has month pages.
 */

/** A part a bar is split into: a field of the bar (src/lib/boardMonths.ts). */
export type BarPart = "certified" | "denied" | "withdrawn" | "decided" | "waiting";

export interface MonthBarsScheme {
  /** The record, for the chart's and the table's names: "PERM cases", "PERM wage requests". */
  nouns: string;
  /** The parts each lens splits a bar into, bottom first, with their names. */
  parts: Readonly<Record<BoardLens, readonly { key: BarPart; text: string }[]>>;
  /** Each lens's count in a table heading: "Cases filed", "Determinations". */
  units: Readonly<Record<BoardLens, string>>;
  /** The decided lens's figure in a sentence: "decided", "determinations". */
  decidedWord: string;
  /** Each filing month has its own page to open. */
  monthPages: boolean;
  /** The chart's key for a period no record counts. */
  gapKey?: string;
  /** Said under the decided lens: where its record ends. */
  decidedNote?: string;
  /** The lenses the chart offers, both when left out; with one, there's nothing to switch and no switch. */
  lenses?: readonly BoardLens[];
  /** The periods the chart offers, all three when left out. */
  grains?: readonly BoardGrain[];
  /** The agency the lime bar marks ("DOL is here"), DOL when left out. */
  agency?: string;
  /** What a filing month's own page holds, said under the bars when each month has one. */
  monthPagesNote?: string;
}

/** The PERM board's scheme, the default. */
export const PERM_SCHEME: MonthBarsScheme = {
  nouns: "PERM cases",
  parts: {
    filed: [
      { key: "certified", text: "Certified" },
      { key: "denied", text: "Denied" },
      { key: "withdrawn", text: "Withdrawn" },
      { key: "waiting", text: "Still waiting" },
    ],
    decided: [
      { key: "certified", text: "Certified" },
      { key: "denied", text: "Denied" },
      { key: "withdrawn", text: "Withdrawn" },
    ],
  },
  units: { filed: "Cases filed", decided: "Cases decided" },
  decidedWord: "decided",
  monthPages: true,
};

export interface MonthBarsProps {
  bars: Readonly<Record<BoardLens, Readonly<Record<BoardGrain, readonly BoardBar[]>>>>;
  scheme?: MonthBarsScheme;
  /**
   * What each bar is set against when the chart opens: the period before, or (for a record that follows the seasons,
   * where a month is unlike the one before it) the same period a year earlier.
   */
  initialCompare?: BoardCompare;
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

/** Each part's fill, in the site's one status code: the bars, the keys and any chart that splits a count alike. */
export const PART_FILL: Record<BarPart, string> = {
  certified: "bg-data-good-ink",
  denied: "bg-data-bad-ink",
  withdrawn: "bg-data-purple-ink",
  // Decided with no split by outcome: the good green, as a wage request's determinations are drawn everywhere.
  decided: "bg-data-good-ink",
  waiting: "bg-chart-yellow border-t-2 border-data-warn-ink",
};

const GRAIN_WORD: Record<BoardGrain, string> = { month: "month", quarter: "quarter", fy: "fiscal year" };

/** The other period a bar is set against, under the compare choice. */
function againstOf(b: BoardBar, compare: BoardCompare) {
  return compare === "previous" ? b.previous : b.lastYear;
}

/** "Not counted: Oct 2025": the months a bar's total runs short of. */
const uncountedText = (b: BoardBar) => (b.uncounted?.length ? `Not counted: ${b.uncounted.join(", ")}` : null);

/** "1,234 decided, +12% on Oct 2026": a bar's figure and its change, in words. */
export function barReadout(b: BoardBar, lens: BoardLens, compare: BoardCompare, scheme: MonthBarsScheme = PERM_SCHEME): string {
  if (b.gap) return `${b.label}: not counted`;
  const what = lens === "filed" ? `${formatInt(b.total)} filed, ${formatInt(b.waiting)} still waiting` : `${formatInt(b.total)} ${scheme.decidedWord}`;
  const through = b.through ? ` through ${monthDay(b.through) ?? b.through}` : "";
  const other = againstOf(b, compare);
  const change = other ? `, ${changeText(b.total, other.total)} on ${other.label} (${formatInt(other.total)})` : "";
  const short = uncountedText(b);
  return `${b.label}${through}: ${what}${change}${short ? `. ${short}` : ""}`;
}

function columnsOf(bars: readonly BoardBar[], lens: BoardLens, compare: BoardCompare, scheme: MonthBarsScheme): Column[] {
  const parts = scheme.parts[lens];
  return bars.map((b) => {
    const other = againstOf(b, compare);
    const lines = [b.label + (b.current ? (lens === "filed" ? ", still taking filings" : ", so far") : "")];
    if (b.gap) {
      lines.push(scheme.gapKey ?? "Not counted");
      return { key: b.key, value: 0, label: b.label, tip: lines.join("\n"), gap: true };
    }
    if (b.front) lines.push(`${scheme.agency ?? "DOL"} is deciding this month`);
    for (const p of parts) lines.push(`${formatInt(b[p.key])} ${p.text.toLowerCase()}`);
    const short = uncountedText(b);
    if (short) lines.push(short);
    if (other) lines.push(`${changeText(b.total, other.total)} on ${other.label}`);
    return {
      key: b.key,
      value: b.total,
      label: b.label,
      tip: lines.join("\n"),
      now: lens === "filed" ? b.front : b.current,
      partial: b.current,
      href: b.href ?? undefined,
      top: b.front ? `${scheme.agency ?? "DOL"} is here` : undefined,
      mark: other?.total,
      // A part with none draws nothing: the waiting part's ink cap alone read as a sliver still waiting.
      parts: parts.map((p) => ({ value: b[p.key], fill: b[p.key] ? PART_FILL[p.key] : "", label: p.text })),
    };
  });
}

const never = () => () => {};

/** The chart's figures as a table, newest first, sortable on every column. */
function MonthTable({
  shown,
  parts,
  folds,
  unit,
  grain,
  lens,
  compare,
  scheme,
  againstLabel,
}: {
  shown: readonly BoardBar[];
  parts: MonthBarsScheme["parts"][BoardLens];
  folds: (key: BarPart) => boolean;
  unit: string;
  grain: BoardGrain;
  lens: BoardLens;
  compare: BoardCompare;
  scheme: MonthBarsScheme;
  againstLabel: string;
}) {
  const newestFirst = [...shown].reverse();
  const grainName = GRAIN_WORD[grain].replace(/^./, (c) => c.toUpperCase());
  const figure = (read: (b: BoardBar) => number) => newestFirst.map((b) => (b.gap ? null : read(b)));
  const columns: PagedColumn[] = [
    { label: grainName, className: "py-2 pr-3", keys: newestFirst.map((b) => b.key), descending: true, date: true },
    { label: unit, className: "py-2 pr-3 text-right", keys: figure((b) => b.total), descending: true },
    ...parts.map((k) => ({
      label: k.text,
      className: "py-2 pr-3 text-right",
      keys: figure((b) => b[k.key]),
      descending: true,
      fold: folds(k.key),
    })),
    {
      label: againstLabel,
      className: "py-2 text-right",
      // The change the column prints, as a share of the period it's set against.
      keys: newestFirst.map((b) => {
        const other = againstOf(b, compare);
        return b.gap || !other?.total ? null : (b.total - other.total) / other.total;
      }),
      descending: true,
      fold: true,
    },
  ];
  return (
    <PagedTable
      label={`${scheme.nouns} by ${GRAIN_WORD[grain]}`}
      className="mt-3"
      tableClassName="w-full border-collapse text-left text-sm sm:min-w-[36rem]"
      headClassName="border-b-2 border-foreground"
      // The cells are styled by `.mbt` (globals.css).
      bodyClassName="mbt"
      noun={`${GRAIN_WORD[grain]}s`}
      columns={columns}
      rows={newestFirst.map((b) => {
        const other = againstOf(b, compare);
        const against = other ? `${changeText(b.total, other.total)} on ${other.label}` : (uncountedText(b) ?? "Not on record");
        return (
          <tr key={b.key}>
            <th scope="row">
              {b.href ? (
                <IntentLink href={b.href} className="link inline-flex min-h-11 items-center">
                  {b.label}
                </IntentLink>
              ) : (
                b.label
              )}
              {b.current ? <span className="font-normal text-soft">{lens === "filed" ? " (still taking filings)" : " (so far)"}</span> : null}{" "}
              <FoldedFigures
                wrap
                items={[
                  ...parts.filter((k) => folds(k.key)).map((k) => ({ key: k.key, label: k.text, value: b.gap ? "" : formatInt(b[k.key]) })),
                  { key: "against", label: againstLabel, value: against },
                ]}
              />
            </th>
            <td>{b.gap ? "Not counted" : formatInt(b.total)}{" "}</td>
            {parts.map((k) => (
              <td key={k.key} className={folds(k.key) ? "max-sm:hidden" : undefined}>
                {b.gap ? "" : formatInt(b[k.key])}{" "}
              </td>
            ))}
            <td>
              {against}{" "}
            </td>
          </tr>
        );
      })}
    />
  );
}

export function MonthBars({ bars, scheme = PERM_SCHEME, initialCompare = "previous" }: MonthBarsProps) {
  const lensOptions = LENS_OPTIONS.filter((o) => !scheme.lenses || scheme.lenses.includes(o.value));
  const grainOptions = GRAIN_OPTIONS.filter((o) => !scheme.grains || scheme.grains.includes(o.value));
  const [lens, setLens] = useState<BoardLens>(lensOptions[0]?.value ?? "filed");
  const [grain, setGrain] = useState<BoardGrain>(grainOptions[0]?.value ?? "month");
  const [compare, setCompare] = useState<BoardCompare>(initialCompare);
  const shown = bars[lens][grain];
  // The readout's words join once the page is running: a hover needs that anyway, and the server's HTML stays short.
  const live = useSyncExternalStore(never, () => true, () => false);
  const columns = columnsOf(shown, lens, compare, scheme).map((c) => (live ? c : { ...c, tip: "" }));
  const parts = scheme.parts[lens];
  // The newest whole period leads the readout: one still running is read beside it, never instead of it.
  const newestWhole = [...shown].reverse().find((b) => !b.current) ?? null;
  const running = shown.at(-1)?.current ? shown.at(-1)! : null;
  const unit = scheme.units[lens];
  const againstLabel = compare === "previous" ? "Against the one before" : "Against a year earlier";
  // A phone shows the period, its count and what still waits; the other figures print under the period.
  const folds = (key: BarPart) => key !== "waiting";

  return (
    <div>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        {lensOptions.length > 1 ? (
          <ChoiceRow label="Count cases by when they were" options={lensOptions} value={lens} onChange={setLens} />
        ) : null}{" "}
        <ChoiceRow label="Period" options={grainOptions} value={grain} onChange={setGrain} />{" "}
        <ChoiceRow label="Set each against" options={COMPARE_OPTIONS} value={compare} onChange={setCompare} />
      </div>{" "}
      {shown.length ? (
        <>
          <ColumnChart
            className="mt-6"
            label={`${scheme.nouns} by the ${GRAIN_WORD[grain]} they were ${lens === "filed" ? "filed" : "decided"} in, by how they stand`}
            unit={unit}
            first={shown[0]!.label}
            last={shown.at(-1)!.label}
            height="h-40 sm:h-52"
            fitTops
            columns={columns}
            markKey={compare === "previous" ? `The ${GRAIN_WORD[grain]} before` : "A year earlier"}
            partialKey={lens === "filed" ? "Still taking filings" : "So far"}
            {...(scheme.gapKey ? { gapKey: scheme.gapKey } : {})}
          />{" "}
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {parts.map((k) => (
              <Fragment key={k.key}>
                {" "}
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn("inline-block size-3", PART_FILL[k.key])} />
                  {k.text}
                </li>
              </Fragment>
            ))}
          </ul>{" "}
          <div className="mt-5 space-y-1 text-base">
            {newestWhole ? <p className="font-semibold">{barReadout(newestWhole, lens, compare, scheme)}</p> : null}{" "}
            {running ? <p className="text-soft">{barReadout(running, lens, compare, scheme)}</p> : null}{" "}
            {lens === "filed" && grain === "month" && scheme.monthPages ? (
              <p className="text-sm text-soft">
                {scheme.monthPagesNote ?? "Each filing month opens its own page: its days, every status and its cases."}
              </p>
            ) : null}{" "}
            {lens === "decided" && scheme.decidedNote ? <p className="text-sm text-soft">{scheme.decidedNote}</p> : null}
          </div>{" "}
          <details className="group/fold group mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold underline decoration-2 underline-offset-4 gap-1.5">
              {`Every ${GRAIN_WORD[grain]} in a table`}
              {" "}
              <FoldCaret />
            </summary>{" "}
            <MonthTable key={`${lens}-${grain}-${compare}`} shown={shown} parts={parts} folds={folds} unit={unit} grain={grain} lens={lens} compare={compare} scheme={scheme} againstLabel={againstLabel} />
          </details>
        </>
      ) : (
        <p className="mt-6 text-base text-soft">Nothing on record for this view yet.</p>
      )}
    </div>
  );
}
