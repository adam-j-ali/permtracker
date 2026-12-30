import type { ReactNode } from "react";

import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { COUNTRY_LABEL, summariseMoves, type SameMonthMove } from "@/lib/bulletinNext";
import type { CountryKey, Cutoff } from "@/lib/perm";
import { MONTH_NAMES } from "@convex/lib/months";

const monthName = (n: number): string => MONTH_NAMES[n - 1] ?? `month ${n}`;

/**
 * What every earlier bulletin for one calendar month did, a fold for each category and a row for each country. The
 * employment and family bulletin pages both draw it from `sameMonthMoves`.
 */

export function cutoffLabel(c: Cutoff | null): string {
  if (!c) return "not listed";
  if (c.kind === "current") return "Current";
  if (c.kind === "unavailable") return "Unavailable";
  const [y, m, d] = c.iso.split("-");
  return `${monthName(Number(m)).slice(0, 3)} ${Number(d)}, ${y}`;
}

/**
 * Whether a cell prints the cutoff under the move: only when the line has a date
 * the move doesn't already name. "current" over "Current", and "opened at Jun 1,
 * 2022" over the same date, said it twice in every cell.
 */
export function datedMove(m: SameMonthMove): boolean {
  return m.to?.kind === "date" && m.kind !== "opened" && m.kind !== "retrogressed-from-current";
}

export function moveLabel(m: SameMonthMove): string {
  switch (m.kind) {
    case "advanced": return `+${m.movedDays} days`;
    case "retrogressed": return `${m.movedDays} days`;
    case "held": return "held";
    case "opened": return `opened at ${cutoffLabel(m.to)}`;
    case "shut": return "unavailable";
    case "current": return "current";
    case "went-current": return "went current";
    case "retrogressed-from-current": return `left current for ${cutoffLabel(m.to)}`;
    case "unavailable": return "unavailable";
    default: return "not listed";
  }
}

/**
 * A row's moves, "2024 +61 days, 2025 held": plain text, each move held whole by its no-break spaces (a span a move
 * was 1,900 elements on /visa-bulletin, and as many again in the page's data). A move that names a date is wider than
 * a 320px phone's column, so it alone keeps a span, which `.move-list` lets wrap there.
 */
function movesList(moves: readonly SameMonthMove[]): ReactNode[] {
  const out: ReactNode[] = [];
  let run = "";
  moves.forEach((m, i) => {
    const text = `${m.bulletinMonth.slice(0, 4)} ${moveLabel(m)}`;
    if (i > 0) run += ", ";
    if (m.kind === "opened" || m.kind === "retrogressed-from-current") {
      out.push(run, <span key={m.bulletinMonth}>{text}</span>);
      run = "";
    } else run += text.replaceAll(" ", "\u00a0");
  });
  out.push(run);
  return out;
}

export interface EarlierMonthSection {
  key: string;
  label: string;
  rows: readonly {
    country: CountryKey;
    cutoff: Cutoff | null;
    moves: readonly SameMonthMove[];
    ahead?: { low: number; high: number; exact: boolean } | null;
  }[];
}

export function EarlierMonthFolds({
  sections,
  month,
  newest,
  showAhead = false,
}: {
  sections: readonly EarlierMonthSection[];
  /** The calendar month compared, by name. */
  month: string;
  /** The newest bulletin, by name, whose cutoffs head the table. */
  newest: string;
  /** The line ahead of each cutoff, which only the employment categories publish. */
  showAhead?: boolean;
}) {
  // One fold per category: ten tables open ran the page past 10,000px, and a reader comes for one. The rows
  // stay in the HTML.
  return (
    <div className="mt-6 border-border bg-card border">
      {sections.map((s) => (
        <details key={s.key} className="group border-b-2 border-border last:border-b-0">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 hover:bg-sage-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6 [&::-webkit-details-marker]:hidden">
            <h3 className="font-heading text-lg font-bold tracking-tight">{keepWhole(s.label)}</h3>{" "}
            <span className="flex items-center gap-3">
              <span className="whitespace-nowrap font-mono text-sm text-muted-foreground">{s.rows.length} {s.rows.length === 1 ? "country" : "countries"}</span>{" "}
              <CaretDownIcon className="h-5 w-5 shrink-0 text-primary fold-caret" aria-hidden="true" />
            </span>
          </summary>{" "}
          <ScrollBox cue label={`${s.label} in earlier bulletins`} className="overscroll-x-none border-t border-border/40 p-2 sm:p-4">
            <table className="w-full border-t-2 border-[var(--object-border)] text-sm xl:min-w-[720px]">
              <thead className="dark border-b border-black bg-[#141414] text-foreground">
                <tr>
                  <th className="px-2 py-3 text-left text-sm sm:p-3">Country{" "}</th>
                  <th className="px-2 py-3 text-left text-sm sm:p-3">Cutoff, {newest}{" "}</th>
                  <th className="p-3 text-left text-sm max-sm:hidden">Earlier {month}s{" "}</th>
                  <th className="p-3 text-left text-sm max-sm:hidden">Each one{" "}</th>
                  {showAhead ? <th className="p-3 text-left text-sm max-sm:hidden">Ahead of the cutoff{" "}</th> : null}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r) => {
                  const sum = summariseMoves(r.moves);
                  const summary = sum.count === 0 ? (
                          <span className="text-muted-foreground">none held</span>
                        ) : (
                          <>
                            <span className="font-semibold">{sum.count}</span>
                            {", "}
                            {sum.advanced} advanced, {sum.held} unchanged, {sum.retrogressed} back
                            {sum.count - sum.advanced - sum.held - sum.retrogressed > 0 ? `, ${sum.count - sum.advanced - sum.held - sum.retrogressed} other` : ""}
                            {" "}
                            {sum.medianDays !== null ? (
                              <span className="block text-sm text-muted-foreground">median {sum.medianDays > 0 ? "+" : ""}{sum.medianDays} days, range {sum.minDays} to {sum.maxDays}</span>
                            ) : null}
                          </>
                        );
                  const moves = movesList(r.moves);
                  const ahead = r.ahead ? (
                          <span className="font-mono">{r.ahead.exact ? r.ahead.low.toLocaleString("en-US") : `${r.ahead.low.toLocaleString("en-US")} to ${r.ahead.high.toLocaleString("en-US")}`}</span>
                        ) : (
                          <span className="text-muted-foreground">{r.cutoff?.kind === "current" ? "no cutoff" : "not published"}</span>
                        );
                  return (
                    <tr key={r.country} className="border-t-2 border-border align-top">
                      <td className="px-2 py-3 font-semibold sm:p-3">
                        {COUNTRY_LABEL[r.country]}{" "}
                        <FoldedFigures
                          wrap
                          className="font-normal"
                          items={[
                            { key: "earlier", label: `Earlier ${month}s`, value: <span>{summary}</span> },
                            { key: "moves", label: "Each one", value: <span className="move-list font-mono">{moves}</span> },
                            { key: "ahead", label: "Ahead of the cutoff", value: showAhead ? ahead : null },
                          ]}
                        />
                      </td>
                      <td className="px-2 py-3 font-mono sm:p-3">{cutoffLabel(r.cutoff)}{" "}</td>
                      <td className="p-3 max-sm:hidden">
                        {summary}
                      {" "}</td>
                      <td className="move-list p-3 font-mono text-sm leading-relaxed max-sm:hidden">
                        {moves}
                      {" "}</td>
                      {showAhead ? (
                      <td className="p-3 max-sm:hidden">
                        {ahead}
                      {" "}</td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollBox>
        </details>
      ))}
      </div>
  );
}
