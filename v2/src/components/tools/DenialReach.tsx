"use client";

import { useMemo } from "react";

import { formatInt } from "@/lib/format";
import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { keepWhole } from "@/components/ui/keep-whole";


/** A header cell of this table. */
const REACH_HEAD = "p-3 text-sm font-bold max-sm:px-2";
/**
 * Rate against reach: the half of a denial factor a ranking by rate leaves out.
 *
 * A factor can carry the highest denial rate and be so rare that it explains almost none of the denials, so each row
 * prints both shares side by side: of decided cases, and of all denials. They're never multiplied into one "expected
 * denials" figure, which would read as a prediction. A table, because comparing the two shares is reading two numbers;
 * the denial rates beside it are the picture.
 */

export interface ReachRow {
  label: string;
  /** Optional one-line explanation of the bucket. */
  note?: string;
  decided: number;
  denied: number;
}

export interface DenialReachProps {
  rows: ReachRow[];
  /** Every decided case in the corpus, the denominator for reach. */
  totalDecided: number;
  /** Every denial in the corpus, the denominator for the share of denials. */
  totalDenied: number;
  unitLabel: string;
  caption: string;
  className?: string;
}

interface Computed extends ReachRow {
  reach: number;
  share: number;
}

function pct(n: number): string {
  return n >= 10 ? `${n.toFixed(0)}%` : `${n.toFixed(1)}%`;
}

export function DenialReach({
  rows,
  totalDecided,
  totalDenied,
  unitLabel,
  caption,
  className,
}: DenialReachProps) {
  const computed = useMemo<Computed[]>(
    () =>
      rows.map((r) => ({
        ...r,
        reach: totalDecided > 0 ? (r.decided / totalDecided) * 100 : 0,
        share: totalDenied > 0 ? (r.denied / totalDenied) * 100 : 0,
      })),
    [rows, totalDecided, totalDenied],
  );

  return (
    <PagedTable
      label={caption}
      className={className}
      tableClassName="w-full border-t-2 border-[var(--object-border)] text-left text-sm"
      caption={<caption className="sr-only">{caption}</caption>}
      headClassName="dark border-b border-black bg-[#141414] text-foreground"
      bodyClassName="bg-card"
      noun="rows"
      columns={[
        { label: unitLabel, className: REACH_HEAD, keys: computed.map((c) => c.label) },
        { label: "Decided", className: `${REACH_HEAD} text-right`, keys: computed.map((c) => c.decided), descending: true, fold: true },
        { label: "Denied", className: `${REACH_HEAD} text-right`, keys: computed.map((c) => c.denied), descending: true, fold: true },
        { label: "Share of cases", className: `${REACH_HEAD} text-right`, keys: computed.map((c) => c.reach), descending: true },
        { label: "Share of denials", className: `${REACH_HEAD} text-right`, keys: computed.map((c) => c.share), descending: true },
      ]}
      rows={computed.map((c) => (
            <tr key={c.label} className="border-t border-border/40">
              <td className="p-3 font-bold max-sm:w-full max-sm:px-2 max-sm:align-top">
                {keepWhole(c.label)}{" "}
                {c.note ? <p className="mt-1 text-sm font-normal text-muted-foreground">{keepWhole(c.note)}</p> : null}{" "}
                {/* A phone shows the two shares, which the module is about; the counts print under the name. */}
                <FoldedFigures
                  items={[
                    { key: "decided", label: "Decided", value: formatInt(c.decided) },
                    { key: "denied", label: "Denied", value: formatInt(c.denied) },
                  ]}
                />
              </td>
              <td className="hidden p-3 text-right tabular-nums sm:table-cell">{formatInt(c.decided)}{" "}</td>
              <td className="hidden p-3 text-right tabular-nums sm:table-cell">{formatInt(c.denied)}{" "}</td>
              <td className="p-3 text-right tabular-nums max-sm:px-2 max-sm:align-top">{pct(c.reach)}{" "}</td>
              <td className="p-3 text-right font-bold tabular-nums max-sm:px-2 max-sm:align-top">{pct(c.share)}{" "}</td>
            </tr>
          ))}
    />
  );
}
