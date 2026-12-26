import { Fragment, type ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * What a table does where a phone has no room for some of its columns: their figures print under the row's name
 * (FoldedFigures) and their sorts move to a box above the table (PhoneSortBox), so no figure and no sort is lost.
 */

/** The Sort box's words for a column in one direction. */
export function sortWords(label: string, desc: boolean, kind: "date" | "number" | "text"): string {
  if (kind === "date") return `${label}, ${desc ? "newest" : "oldest"} first`;
  if (kind === "number") return `${label}, ${desc ? "highest" : "lowest"} first`;
  return `${label}, ${desc ? "Z to A" : "A to Z"}`;
}

/**
 * Each folded column's figure, named, below `sm` only: on a line of its own, or sharing lines with `wrap`. A row
 * direction is never spelled `flex-row`: globals.css has its own rule of that name, which would show this block on a
 * wide screen.
 *
 * `across`: in a narrow name column a label and its figure part onto two lines. This holds each on one line, running
 * under the row's other cells: the block claims no width of its own, so the column stays as it was. Only where every
 * other cell a phone shows holds one short line (nothing is covered) and the longest "label: value" still fits the
 * table at 320.
 */
export function FoldedFigures({
  items,
  wrap,
  across,
  className,
}: {
  items: readonly { key: string; label: string; value: ReactNode }[];
  wrap?: boolean;
  across?: boolean;
  className?: string;
}) {
  return (
    <>
      {/* The space keeps the row's name apart from the first label where the two are read as one line of text. */}{" "}
      <span data-folded="" className={cn("folded sm:hidden", across ? "w-0 flex-col" : wrap ? "flex-wrap gap-x-4" : "flex-col", className)}>
        {items.map(({ key, label, value }) =>
          value === null || value === undefined || value === false || value === "" ? null : (
            <Fragment key={key}>
              <span className={across ? "whitespace-nowrap" : undefined}>
                <span className="text-muted-foreground">{keepWhole(label)}:</span>{" "}
                {keepWhole(value)}
              </span>{" "}
            </Fragment>
          ),
        )}
      </span>
    </>
  );
}

/** The phone's way to sort by a column whose header isn't on screen. */
export function PhoneSortBox({
  value,
  onChange,
  onFocus,
  options,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  options: readonly { value: string; words: string }[];
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-[44px] w-full min-w-0 items-center gap-2 border-2 border-input bg-card px-3 focus-within:ring-2 focus-within:ring-primary shadow-hard-sm sm:hidden",
        className,
      )}
    >
      <span className="text-sm font-bold text-muted-foreground">
        Sort
      </span>{" "}
      <select
        value={value}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 min-w-0 max-w-full flex-1 truncate bg-transparent text-base outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{`${o.words} `}</option>
        ))}
      </select>
    </label>
  );
}
