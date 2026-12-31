import { SplitBar } from "@/components/data/FigureVisual";
import { monthProgress, progressShare, PROGRESS_PART_WORD, PROGRESS_PARTS, type MonthProgress, type ProgressPart, type SampleMonthsDoc } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { monthWords } from "@convex/lib/months";

/** How many filing months are drawn on each side of the one the reader opened. */
const EACH_SIDE = 2;

const TONE = { approved: "good", closed: "bad", withdrawn: "withdrawn", open: "wait" } as const satisfies Record<ProgressPart, string>;

/** The months around a marked one that the sample holds a figure for, oldest first; empty where it holds none. */
function around(doc: SampleMonthsDoc, form: string, month: string): MonthProgress[] {
  const rows = monthProgress(doc, form, Number.POSITIVE_INFINITY).filter((r) => r.counted > 0);
  const at = rows.findIndex((r) => r.month === month);
  // Rows run newest first.
  return at < 0 ? [] : rows.slice(Math.max(0, at - EACH_SIDE), at + EACH_SIDE + 1).reverse();
}

/** The marked filing month beside its neighbours: where each one's cases stand, one bar a month. */
export function NearMonths({ doc, form, month, className }: { doc: SampleMonthsDoc; form: string; month: string; className?: string }) {
  const rows = around(doc, form, month);
  if (rows.length < 2) return null;
  return (
    <div className={className}>
      <ul className="space-y-1">
        {rows.map((r) => {
          const words = PROGRESS_PARTS.map((k) => `${progressShare(r[k], r.counted)} ${PROGRESS_PART_WORD[k].toLowerCase()}`).join(", ");
          return (
            <li key={r.month} className={cn("grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-2 border-l-4 pl-2 text-base", r.month === month ? "border-primary font-bold" : "border-transparent")}>
              <span>{monthWords(r.month)}</span>{" "}
              <SplitBar
                className={cn("max-w-none", r.month === month && "h-5")}
                parts={PROGRESS_PARTS.map((k) => ({ value: r[k], tone: TONE[k] }))}
                label={`Filed in ${monthWords(r.month)}: ${words}`}
              />{" "}
            </li>
          );
        })}
      </ul>{" "}
      {/* The colours, once: the status code the whole site uses. */}
      <p className="mt-2 flex flex-wrap gap-x-3 text-sm">
        {(["approved", "closed", "withdrawn", "open"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={cn("size-3 border border-input", { approved: "bg-data-good", closed: "bg-data-bad", withdrawn: "bg-chart-purple", open: "bg-data-warn" }[k])} />{" "}
            <span>{PROGRESS_PART_WORD[k]}</span>{" "}
          </span>
        ))}
      </p>
    </div>
  );
}
