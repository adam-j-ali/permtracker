"use client";

import { useMemo } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ChartTips } from "@/components/data/ChartTips";
import { ROW_LINK } from "@/components/entities/caseRows";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PagedTable } from "@/components/ui/paged-table";
import { LinkPending } from "@/components/ui/pending-link";

/**
 * One of ICE's top-200 lists, a page at a time: 25 rows on a wide screen, 10 on a phone, with the pager and the
 * rows-per-page choice under it.
 *
 * A client component on purpose: a server component's whole rendered tree goes into the page's data a second time,
 * while a client component's props go in once, as plain data. Rendered on the server, /opt-employers was 3.3 MB, 2 MB
 * of it that data (Oct 21 2026). And only the page on screen is drawn: all eight lists drawn whole were 1,604 table
 * rows, 1.2 MB of the page's 1.58 MB of HTML (Nov 23 2026), where Googlebot reads only a page's first 2 MB (Google's
 * Googlebot page, updated Feb 3 2026). Every rank stays a pager away.
 */

export interface SevpTableRow {
  rank: number;
  employer: string;
  total: number;
  opt: number | null;
  stemOpt: number | null;
}

/** A row as sent: `[rank, employer, total, opt, stemOpt]`, so a page carrying eight lists names no field 1,600 times. */
export type PackedSevpRow = readonly [rank: number, employer: string, total: number, opt: number | null, stemOpt: number | null];

const fmt = (n: number | null) => (n === null ? "" : formatInt(n));

export function SevpRowsTable({
  opt,
  rows: packed,
  label,
}: {
  /** The OPT and STEM OPT list (three counts) rather than CPT (one). */
  opt: boolean;
  /** The whole list, in ICE's order. */
  rows: readonly PackedSevpRow[];
  /** What the list is ("ICE's top employers for CPT, 2024"), for the chart's tab stop and the pager. */
  label: string;
}) {
  const rows: SevpTableRow[] = useMemo(() => packed.map(([rank, employer, total, o, stemOpt]) => ({ rank, employer, total, opt: o, stemOpt })), [packed]);
  // Every bar is drawn against the list's leader, whichever page is showing.
  const lead = rows[0]?.total || 1;
  return (
    <div>
      {/* The tooltip sits outside the scrolling table, which would clip it. */}
      <ChartTips label={label}>
        <PagedTable
          label={opt ? "Employers of OPT and STEM OPT students" : "Employers of CPT students"}
          boxClassName="border-t-2 border-[var(--object-border)] bg-card"
          tableClassName={cn("w-full text-left text-base", opt ? "min-w-[560px]" : "sm:min-w-[560px]")}
          headClassName="border-b-2 border-border bg-sage"
          bodyClassName="tabular-nums"
          noun="employers"
          pagerLabel={label}
          drawPageOnly
          columns={[
            { label: "#", sortLabel: "Rank", className: "w-12 px-3 py-2 font-bold", keys: rows.map((r) => r.rank) },
            { label: "Employer, as ICE names it", className: "px-3 py-2 font-bold", keys: rows.map((r) => r.employer) },
            { label: opt ? "OPT or STEM OPT" : "CPT", className: "px-3 py-2 text-right font-bold", keys: rows.map((r) => r.total), descending: true },
            ...(opt
              ? [
                  { label: "OPT", className: "px-3 py-2 text-right font-bold", keys: rows.map((r) => r.opt), descending: true },
                  { label: "STEM OPT", className: "px-3 py-2 text-right font-bold", keys: rows.map((r) => r.stemOpt), descending: true },
                ]
              : []),
          ]}
          rows={rows.map((r) => (
                // The whole row reads its figures: the bar alone is a few pixels tall, with the name's link just over it.
                <tr
                  key={r.rank}
                  className="border-b border-border last:border-b-0"
                  data-tip={[
                    r.employer,
                    `#${r.rank} of ${rows.length}`,
                    `${fmt(r.total)} ${opt ? "OPT or STEM OPT" : "CPT"}`,
                    opt && r.opt !== null ? `${fmt(r.opt)} OPT` : null,
                    opt && r.stemOpt !== null ? `${fmt(r.stemOpt)} STEM OPT` : null,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                >
                  <td className="px-3 py-2 font-mono text-sm">{r.rank}{" "}</td>
                  <th scope="row" className="px-3 py-2 font-normal">
                    <IntentLink href={`/perm-employers?q=${encodeURIComponent(r.employer)}`} className={ROW_LINK}>
                      {r.employer}
                      <LinkPending />
                    </IntentLink>{" "}
                    {/* The counts sit to the right, off a phone's screen; the
                        total is printed by the bar there too. */}
                    <span className="mt-1 flex max-w-[12rem] items-center gap-2 sm:max-w-xs" aria-hidden="true">
                      <span className="block h-2 min-w-0 flex-1 bg-sage">
                        <span className="block h-full bg-primary" style={{ width: `${Math.max(1, (r.total / lead) * 100)}%` }} />
                      </span>{" "}
                      <span className="shrink-0 text-sm font-bold tabular-nums sm:hidden">{fmt(r.total)}</span>
                    </span>{" "}
                  </th>
                  <td className="px-3 py-2 text-right font-bold">{fmt(r.total)}{" "}</td>
                  {opt ? <td className="px-3 py-2 text-right">{fmt(r.opt)}{" "}</td> : null}
                  {opt ? <td className="px-3 py-2 text-right">{fmt(r.stemOpt)}{" "}</td> : null}
                </tr>
              ))}
        />
      </ChartTips>
    </div>
  );
}
