import { FoldCaret } from "@/components/data/Fold";
import type { CheckRow } from "@/lib/scorecard/checks";

/**
 * Every estimate the site gives and how its own check came out, one row each: what's estimated, how it held, and
 * what it was checked on. A list, not a table, so a phone stacks each row whole. Blocks only, never `<p>`: inside an
 * article the prose rules reach into not-prose parts.
 */
export function EstimateChecksList({ rows, className = "", foldBasis = false }: {
  rows: CheckRow[];
  className?: string;
  /** What each was checked on sits behind a line that says so, the estimate and its result staying in view. */
  foldBasis?: boolean;
}) {
  if (!rows.length) {
    return (
      <div className={`border-2 border-border bg-card p-5 text-base leading-relaxed ${className}`}>
        The checks haven&apos;t stored a result to show right now.
      </div>
    );
  }
  return (
    <ul id="estimate-checks" role="list" className={`divide-y-2 divide-border border-2 border-border bg-card ${className}`}>
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-1 gap-x-6 gap-y-1 px-4 py-2.5 sm:p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <div className="font-heading text-base font-bold leading-snug">{`${r.estimate} `}</div>{" "}
          <div className="font-heading text-lg font-bold tabular-nums md:text-right">{`${r.result} `}</div>{" "}
          {foldBasis ? (
            <details className="group/fold md:col-span-2">
              <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold">
                What it was checked on <FoldCaret />
              </summary>
              <div className="text-sm leading-relaxed text-soft">{`${r.basis} `}</div>
            </details>
          ) : (
            <div className="text-sm leading-relaxed text-soft md:col-span-2">{`${r.basis} `}</div>
          )}
        </li>
      ))}
    </ul>
  );
}
