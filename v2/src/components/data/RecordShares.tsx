import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * What one search reaches, drawn as one bar: each program's filings as its share of the whole, then each program's
 * count and case-number prefixes, linked to the page that lists only it. Two by two on a phone and four across from
 * there up, so it stays on the search's first screen. The bar is hidden from a screen reader: the counts say it.
 */

export interface RecordShare {
  key: string;
  label: string;
  /** The case-number prefixes that mark this program, as DOL prints them. */
  prefixes: string[];
  n: number | null;
  href: string;
  /** A fill for the bar and the row's square. */
  swatch: string;
}

export function RecordShares({ rows, className }: { rows: RecordShare[]; className?: string }) {
  const counted = rows.filter((r): r is RecordShare & { n: number } => r.n !== null && r.n > 0);
  const total = counted.reduce((sum, r) => sum + r.n, 0);
  return (
    <section aria-labelledby="record-shares" className={className}>
      <h2 id="record-shares" className="text-base font-bold leading-tight">
        {total > 0 && counted.length === rows.length ? `${formatInt(total)} filings in four programs` : "Four programs in one search"}
      </h2>{" "}
      {total > 0 ? (
        <div aria-hidden="true" className="mt-2 flex h-5 border border-input">
          {counted.map((r) => (
            <span
              key={r.key}
              className={cn("h-full border-r-2 border-border last:border-r-0", r.swatch)}
              // A floor of 2% keeps the smallest program a visible sliver.
              style={{ width: `${Math.max(2, (r.n / total) * 100)}%` }}
            />
          ))}
        </div>
      ) : null}{" "}
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-4">
        {rows.map((r) => (
          <Fragment key={r.key}>
            {" "}
            <li className="min-w-0">
              <IntentLink href={r.href} className="group block min-h-11 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn("size-3.5 shrink-0 border border-input", r.swatch)} />{" "}
                  <span className="text-sm font-semibold underline decoration-1 underline-offset-4 group-hover:decoration-2">{keepWhole(r.label)}</span>
                </span>{" "}
                <span className="mt-0.5 block font-heading text-xl font-bold tabular-nums">{r.n === null ? "Not counted now" : formatInt(r.n)}</span>{" "}
                <span className="block font-mono text-sm text-muted-foreground">{keepWhole(r.prefixes.join(", "))}</span>
              </IntentLink>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
