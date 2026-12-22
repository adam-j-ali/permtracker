"use client";


import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { formatMonth } from "@/lib/dolFormat";
import type { DolUpdateRow } from "@/lib/dolUpdates";
import { longDate } from "@convex/lib/months";
import { DOL_PROCESSING_TIMES_URL } from "@convex/lib/dolProcessingTimes";

/**
 * Every update DOL made to its processing-times page, newest first (src/lib/dolUpdates.ts): the date DOL printed,
 * the filing months its queues were working, its analyst review average, and where the reading came from: our own
 * reading of DOL's page from Aug 20 2026, the Internet Archive's copy of it before.
 *
 * A client component so the page carries each row once as facts, not a second time as drawn cells: about 90 rows of
 * them were 120 KB of the page's data.
 */
export function DolUpdatesTable({ rows, className }: { rows: readonly DolUpdateRow[]; className?: string }) {
  const month = (m: string | null) => (m ? (formatMonth(m) ?? m) : "Not printed");
  return (
    <PagedTable
      className={className}
      label="Every DOL update to its PERM processing times"
      noun="updates"
      tableClassName="w-full border-collapse text-left tabular-nums sm:min-w-[40rem]"
      caption={<caption className="sr-only">Every update DOL made to its PERM processing times, newest first</caption>}
      sortParam="updates"
      headClassName="border-b-2 border-border text-sm text-muted-foreground"
      columns={[
        { key: "date", label: "DOL's date", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.asOf), descending: true },
        { key: "analyst", label: "Analyst review was working", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.analystMonth), descending: true },
        { key: "audit", label: "Audit review", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.auditMonth), descending: true, fold: true },
        { key: "average", label: "Average days", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.averageDays), descending: true, fold: true },
        { key: "source", label: "Read from", className: "py-1.5 font-bold", keys: rows.map((r) => (r.archivedFrom ? "DOL's page, archived" : "Our reading of DOL's page")), fold: true },
      ]}
      rows={rows.map((r) => {
        const average = r.averageDays === null ? "Not printed" : `${r.averageDays.toLocaleString("en-US")} days`;
        const over = r.averageWindow ? `over the ${r.averageWindow.toLowerCase()}` : r.averageMonth ? `decided in ${month(r.averageMonth)}` : null;
        const source = (
          <a href={r.archivedFrom ?? DOL_PROCESSING_TIMES_URL} target="_blank" rel="noopener noreferrer" className="link">
            {r.archivedFrom ? "DOL's page, archived" : "Our reading of DOL's page"}
          </a>
        );
        return (
          <tr key={r.asOf} className="border-b border-border/60">
            <th scope="row" className="py-2.5 pr-3 align-top text-base font-bold max-sm:w-full sm:whitespace-nowrap">
              {longDate(r.asOf) ?? r.asOf}{" "}
              {/* A phone shows the date and analyst review; the other columns print under the date. */}
              <FoldedFigures
                items={[
                  { key: "audit", label: "Audit review", value: month(r.auditMonth) },
                  { key: "average", label: "Average days", value: over ? `${average}, ${over}` : average },
                  { key: "source", label: "Read from", value: source },
                ]}
              />
            </th>
            <td className="whitespace-nowrap py-2.5 pr-3 align-top">{month(r.analystMonth)}{" "}</td>
            <td className="hidden py-2.5 pr-3 align-top sm:table-cell">{month(r.auditMonth)}{" "}</td>
            <td className="hidden py-2.5 pr-3 align-top sm:table-cell">
              {average}{" "}
              {over ? <span className="block text-sm text-muted-foreground">{over}{" "}</span> : null}
            </td>
            <td className="hidden py-2.5 align-top text-sm sm:table-cell">{source}{" "}</td>
          </tr>
        );
      })}
    />
  );
}
