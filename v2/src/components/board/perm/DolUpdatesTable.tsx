import { PagedTable } from "@/components/ui/paged-table";
import { formatMonth } from "@/lib/dolFormat";
import type { DolUpdateRow } from "@/lib/dolUpdates";
import { longDate } from "@convex/lib/months";
import { DOL_PROCESSING_TIMES_URL } from "@convex/lib/dolProcessingTimes";

/**
 * Every update DOL made to its processing-times page, newest first (src/lib/dolUpdates.ts): the date DOL printed,
 * the filing months its queues were working, its analyst review average, and where the reading came from: our own
 * reading of DOL's page from Aug 20 2026, the Internet Archive's copy of it before.
 */
export function DolUpdatesTable({ rows, className }: { rows: readonly DolUpdateRow[]; className?: string }) {
  const month = (m: string | null) => (m ? (formatMonth(m) ?? m) : "Not printed");
  return (
    <PagedTable
      className={className}
      label="Every DOL update to its PERM processing times"
      noun="updates"
      tableClassName="w-full min-w-[40rem] border-collapse text-left tabular-nums"
      caption={<caption className="sr-only">Every update DOL made to its PERM processing times, newest first</caption>}
      sortParam="updates"
      headClassName="border-b-2 border-border text-sm text-muted-foreground"
      columns={[
        { key: "date", label: "DOL's date", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.asOf), descending: true },
        { key: "analyst", label: "Analyst review was working", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.analystMonth), descending: true },
        { key: "audit", label: "Audit review", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.auditMonth), descending: true },
        { key: "average", label: "Average days", className: "py-1.5 pr-3 font-bold", keys: rows.map((r) => r.averageDays), descending: true },
        { key: "source", label: "Read from", className: "py-1.5 font-bold", keys: rows.map((r) => (r.archivedFrom ? "DOL's page, archived" : "Our reading of DOL's page")) },
      ]}
      rows={rows.map((r) => (
        <tr key={r.asOf} className="border-b border-border/60">
          <th scope="row" className="whitespace-nowrap py-2.5 pr-3 align-top text-base font-bold">
            {longDate(r.asOf) ?? r.asOf}{" "}
          </th>
          <td className="py-2.5 pr-3 align-top">{month(r.analystMonth)}{" "}</td>
          <td className="py-2.5 pr-3 align-top">{month(r.auditMonth)}{" "}</td>
          <td className="py-2.5 pr-3 align-top">
            {r.averageDays === null ? "Not printed" : `${r.averageDays.toLocaleString("en-US")} days`}{" "}
            {r.averageMonth || r.averageWindow ? (
              <span className="block text-sm text-muted-foreground">
                {r.averageWindow ? `over the ${r.averageWindow.toLowerCase()}` : `decided in ${month(r.averageMonth)}`}{" "}
              </span>
            ) : null}
          </td>
          <td className="py-2.5 align-top text-sm">
            <a
              href={r.archivedFrom ?? DOL_PROCESSING_TIMES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="link"
            >
              {r.archivedFrom ? "DOL's page, archived" : "Our reading of DOL's page"}
            </a>{" "}
          </td>
        </tr>
      ))}
    />
  );
}
