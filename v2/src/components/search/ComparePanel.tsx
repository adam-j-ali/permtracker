"use client";

import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from "@phosphor-icons/react";

import { GROUP_FILL, type CompareWire } from "./searchParts";
import { ChoiceRow } from "@/components/ui/choice-row";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatInt } from "@/lib/format";
import { GROUP_ORDER, PRESET_LABEL, type SearchView } from "@/lib/search/address";
import { PRESETS, type Change, type Preset } from "@/lib/search/compare";
import type { SeriesPoint } from "@/lib/search/engine";
import { shortDate } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import type { Program } from "@/lib/search/query";
import { groupLabel } from "@/lib/search/words";

/**
 * Compare to before: one tap for the comparisons people make (the period before, a year earlier, the last 30 days,
 * the fiscal year to date, a filing period against the one before at the same age), centred on any period of the
 * bars, and the answer as two figures with the change between them: a number, a percent and the two periods named.
 */

/** "+412 (+12.3%)", "−5 (−2.0%)", "No change", "+3 (none before)". */
export function changeWords(c: Change): string {
  if (c.direction === "same") return "No change";
  const sign = c.delta > 0 ? "+" : "−";
  const pct = c.pct === null ? "none before" : `${sign}${Math.abs(c.pct).toFixed(1)}%`;
  return `${sign}${formatInt(Math.abs(c.delta))} (${pct})`;
}

function ChangeMark({ c }: { c: Change }) {
  const Icon = c.direction === "up" ? ArrowUpIcon : c.direction === "down" ? ArrowDownIcon : MinusIcon;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono tabular-nums">
      <Icon aria-hidden="true" className="size-4" weight="bold" />
      <span>{changeWords(c)}</span>
    </span>
  );
}

const PRESET_OPTIONS = [{ value: "none", label: "Off" }, ...PRESETS.map((p) => ({ value: p, label: PRESET_LABEL[p] }))];

export function ComparePanel({
  view,
  onView,
  points,
  answer,
  failed,
  programs = [],
}: {
  /** The programs picked, so each status reads in their own word. */
  programs?: readonly Program[];
  view: SearchView;
  onView: (next: SearchView) => void;
  /** The bars' periods, to centre the comparison on one of them. */
  points: SeriesPoint[] | undefined;
  answer: CompareWire | undefined;
  failed: boolean;
}) {
  const focusable = [...(points ?? [])].reverse();
  const centred = view.compare && view.compare !== "last-30" && view.compare !== "fy-to-date";
  return (
    <section aria-labelledby="compare-heading" className="mt-10">
      <h3 id="compare-heading" className="font-heading text-xl font-bold">
        Compare to before
      </h3>{" "}
      <ChoiceRow<string>
        label="Compare with"
        className="mt-3"
        options={PRESET_OPTIONS}
        value={view.compare ?? "none"}
        onChange={(v) => onView({ ...view, compare: v === "none" ? null : (v as Preset) })}
      />{" "}
      {centred && focusable.length > 0 ? (
        <label className="mt-4 block max-w-xs text-sm font-semibold">
          The period to compare{" "}
          <select
            value={view.focus ?? ""}
            onChange={(e) => onView({ ...view, focus: e.target.value || null })}
            className="mt-1 block h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">The one under way now</option>
            {focusable.map((p) => (
              <option key={p.period.start} value={p.period.start}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}{" "}
      {view.compare === null ? null : failed ? (
        <p role="alert" className="mt-4 text-base">
          This comparison couldn&apos;t be counted just now. Try again in a moment.
        </p>
      ) : !answer ? (
        <p className="mt-4 text-base text-soft" aria-live="polite">
          Counting both periods…
        </p>
      ) : (
        <div className="mt-5 bg-tint p-4 sm:p-6" aria-live="polite">
          <p className="font-heading text-lg font-bold">{answer.label}</p>{" "}
          <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
            <p>
              <span className="block text-sm text-soft">
                {answer.base.label}
                {answer.base.asOf ? `, as of ${shortDate(answer.base.asOf)}` : ""}
              </span>{" "}
              <span className="font-mono text-3xl font-bold tabular-nums">{formatInt(answer.base.total)}</span>
            </p>{" "}
            <p>
              <span className="block text-sm text-soft">
                {answer.against.label}
                {answer.against.asOf ? `, as of ${shortDate(answer.against.asOf)}` : ""}
              </span>{" "}
              <span className="font-mono text-3xl font-bold tabular-nums text-soft">{formatInt(answer.against.total)}</span>
            </p>{" "}
            <p className="text-lg">
              <span className="sr-only">Change: </span>
              <ChangeMark c={answer.change.total} />
            </p>
          </div>{" "}
          {answer.toDate ? <p className="mt-2 text-sm text-soft">Both periods are counted to the same point, since this one is still under way.</p> : null}
          <ScrollBox label={`${answer.label}, by status`} className="mt-4">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{`${answer.label}, by status`}</caption>
            <thead className="border-b-2 border-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 text-left">
                  Status{" "}
                </th>
                <th scope="col" className="px-2 py-2 text-right">
                  {answer.base.label}{" "}
                </th>
                <th scope="col" className="px-2 py-2 text-right">
                  {answer.against.label}{" "}
                </th>
                <th scope="col" className="py-2 pl-2 text-right">
                  Change{" "}
                </th>
              </tr>
            </thead>
            <tbody>
              {GROUP_ORDER.filter((g) => answer.base.counts[g] > 0 || answer.against.counts[g] > 0).map((g) => (
                <tr key={g} className="border-b border-border">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden="true" className={cn("size-3 border border-foreground", GROUP_FILL[g])} />
                      {groupLabel(g, programs)}
                    </span>{" "}
                  </th>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{formatInt(answer.base.counts[g])}{" "}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{formatInt(answer.against.counts[g])}{" "}</td>
                  <td className="py-2 pl-2 text-right">
                    <ChangeMark c={answer.change.byGroup[g]} />{" "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollBox>
        </div>
      )}
    </section>
  );
}
