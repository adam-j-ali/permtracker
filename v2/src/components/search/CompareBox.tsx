"use client";

import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from "@phosphor-icons/react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatInt } from "@/lib/format";
import { PRESET_LABEL } from "@/lib/search/address";
import type { Change, Preset } from "@/lib/search/compare";
import { shortDate } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import { FIELD_BOX } from "@/lib/fieldBox";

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

function ChangeMark({ c }: { c: Change | null }) {
  if (!c) return <span className="text-soft">Not published</span>;
  const Icon = c.direction === "up" ? ArrowUpIcon : c.direction === "down" ? ArrowDownIcon : MinusIcon;
  // On a phone the share drops under the count, so the change stays in the table without a sideways scroll.
  return (
    <span className="inline-flex items-center justify-end gap-1 font-mono tabular-nums">
      <Icon aria-hidden="true" className="size-4" weight="bold" />
      <span>{changeWords(c)}</span>
    </span>
  );
}

const figure = (n: number | null) => (n === null ? "Not published" : formatInt(n));

export interface ComparedSide {
  label: string;
  asOf?: string;
  total: number | null;
}

export interface ComparedRow {
  key: string;
  label: string;
  /** The swatch beside the row's name, where the row has a colour. */
  fill?: string;
  base: number | null;
  against: number | null;
  change: Change | null;
}

export interface Compared {
  label: string;
  toDate: boolean;
  base: ComparedSide;
  against: ComparedSide;
  change: Change | null;
  rows: readonly ComparedRow[];
  /** Said under the two figures: what a reader has to know about them. */
  note?: string;
}

export function CompareBox({
  presets,
  value,
  onCompare,
  periods,
  focus,
  onFocus,
  currentLabel,
  answer,
  failed,
  rowHeading,
  unavailable,
}: {
  presets: readonly Preset[];
  value: Preset | null;
  onCompare: (next: Preset | null) => void;
  /** The bars' periods, newest first, to centre the comparison on one of them. */
  periods: readonly { start: string; label: string }[];
  focus: string | null;
  onFocus: (next: string | null) => void;
  /** The choice that centres on the newest period. */
  currentLabel: string;
  answer: Compared | undefined;
  failed: boolean;
  /** The table's first column ("Status", "Figure"). */
  rowHeading: string;
  /** Why there's nothing to compare, once the figures are in. */
  unavailable?: string;
}) {
  const options = [{ value: "none", label: "Off" }, ...presets.map((p) => ({ value: p, label: PRESET_LABEL[p] }))];
  const centred = value && value !== "last-30" && value !== "fy-to-date";
  return (
    <section aria-labelledby="compare-heading" className="mt-10">
      <h3 id="compare-heading" className="font-heading text-xl font-bold">
        Compare to before
      </h3>{" "}
      <ChoiceRow<string>
        label="Compare with"
        className="mt-3"
        options={options}
        value={value ?? "none"}
        onChange={(v) => onCompare(v === "none" ? null : (v as Preset))}
      />{" "}
      {centred && periods.length > 0 ? (
        <label className="mt-4 block max-w-xs text-sm font-semibold">
          The period to compare{" "}
          <select value={focus ?? ""} onChange={(e) => onFocus(e.target.value || null)} className={`mt-1 block w-full ${FIELD_BOX}`}>
            <option value="">{currentLabel}</option>
            {periods.map((p) => (
              <option key={p.start} value={p.start}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}{" "}
      {value === null ? null : failed ? (
        <p role="alert" className="mt-4 text-base">
          This comparison couldn&apos;t be counted just now. Try again in a moment.
        </p>
      ) : unavailable ? (
        <p className="mt-4 text-base text-soft">{unavailable}</p>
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
              <span className="font-mono text-3xl font-bold tabular-nums">{figure(answer.base.total)}</span>
            </p>{" "}
            <p>
              <span className="block text-sm text-soft">
                {answer.against.label}
                {answer.against.asOf ? `, as of ${shortDate(answer.against.asOf)}` : ""}
              </span>{" "}
              <span className="font-mono text-3xl font-bold tabular-nums text-soft">{figure(answer.against.total)}</span>
            </p>{" "}
            <p className="text-lg">
              <span className="sr-only">Change: </span>
              <ChangeMark c={answer.change} />
            </p>
          </div>{" "}
          {answer.toDate ? <p className="mt-2 text-sm text-soft">Both periods are counted to the same point, since this one is still under way.</p> : null}
          {answer.note ? <p className="mt-2 text-sm text-soft">{answer.note}</p> : null}
          {answer.rows.length > 0 ? (
            <ScrollBox label={`${answer.label}, by ${rowHeading.toLowerCase()}`} className="mt-4">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">{`${answer.label}, by ${rowHeading.toLowerCase()}`}</caption>
                <thead className="border-b-2 border-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-2 text-left">
                      {rowHeading}{" "}
                    </th>
                    <th scope="col" className="px-1 py-2 text-right sm:px-2">
                      {answer.base.label}{" "}
                    </th>
                    <th scope="col" className="px-1 py-2 text-right sm:px-2">
                      {answer.against.label}{" "}
                    </th>
                    <th scope="col" className="py-2 pl-2 text-right">
                      Change{" "}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {answer.rows.map((r) => (
                    <tr key={r.key} className="border-b border-border">
                      <th scope="row" className="py-2 pr-2 text-left font-normal">
                        <span className="inline-flex items-center gap-2">
                          {r.fill ? <span aria-hidden="true" className={cn("size-3 border border-foreground", r.fill)} /> : null}
                          {r.label}
                        </span>{" "}
                      </th>
                      <td className="px-1 py-2 text-right sm:px-2 font-mono tabular-nums">{figure(r.base)}{" "}</td>
                      <td className="px-1 py-2 text-right sm:px-2 font-mono tabular-nums">{figure(r.against)}{" "}</td>
                      <td className="py-2 pl-2 text-right">
                        <ChangeMark c={r.change} />{" "}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>
          ) : null}
        </div>
      )}
    </section>
  );
}
