import { ReportedRowsLink } from "@/components/community/ReportedRowsLink";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import type { ReportedStepRow } from "@/lib/db/communityReports";
import { formatInt } from "@/lib/format";
import { shortDate } from "@convex/lib/months";

/**
 * Under a page's reported medians: the newest cases behind them, each finished step with its own days and dates, as
 * the people posted them, then the way to every one in the master search. Nobody checked one, and the words say so.
 */

const TH = "py-1.5 pr-3 text-left font-bold";
const TD = "whitespace-nowrap py-1.5 pr-3 tabular-nums";
const FOLDED = `${TD} hidden sm:table-cell`;
const none = "Not given";
const kindOf = (r: ReportedStepRow) => [r.category, r.premium === "premium" ? "premium" : null].filter(Boolean).join(", ");
/** Reports a page on a phone, where each row is two or three lines. */
const PHONE_ROWS = 4;
/** A wider screen's: the rows sit under medians a reader came for, so the list stays one screen tall. */
const WIDE_ROWS = 10;
/** A row's other columns as a phone's one line under the step: "From Oct 6, 2026, EB-2 NIW, San Fernando Valley". */
const phoneLine = (r: ReportedStepRow) => {
  const from = shortDate(r.started);
  return [from ? `From ${from}` : null, kindOf(r), r.place].filter(Boolean).join(", ");
};

export function ReportedStepRows({ rows, name, all }: {
  rows: readonly ReportedStepRow[];
  /** What the steps are of: "I-485", "H-4". */
  name: string;
  /** The master search's filters for every row like these; left out where no one filter names them. */
  all?: Readonly<Record<string, string>>;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-8">
      <h3 className="font-heading text-xl font-bold">The newest reports, case by case</h3>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>Each row is one step one person finished, with the dates they posted. Nobody checked them.</KeepWhole>
      </p>{" "}
      <PagedTable
        className="mt-4"
        label={`The newest ${name} steps people reported, each with its days and dates`}
        noun="reported steps"
        perPage={WIDE_ROWS}
        phonePerPage={PHONE_ROWS}
        tableClassName="w-full border-collapse text-left text-base"
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        columns={[
          { key: "step", label: "Step", className: TH, keys: rows.map((r) => r.step) },
          { key: "days", label: "Days", className: TH, keys: rows.map((r) => r.days), descending: true },
          { key: "finished", label: "Finished", className: TH, keys: rows.map((r) => r.finished), descending: true, date: true },
          { key: "started", label: "Started", className: TH, keys: rows.map((r) => r.started), descending: true, date: true, fold: true },
          { key: "kind", label: "Category", className: TH, keys: rows.map((r) => kindOf(r) || null), fold: true },
          { key: "place", label: "Office or consulate", className: TH, keys: rows.map((r) => r.place), fold: true },
        ]}
        rows={rows.map((r, i) => (
          // Its place in the list: a report's own id names the post it came from, so it never leaves the server.
          <tr key={i} className="border-b border-border">
            <th scope="row" className={`${TD} text-left font-semibold max-sm:w-full max-sm:whitespace-normal max-sm:align-top`}>
              {keepWhole(r.step)}{" "}
              <span className="block font-normal text-soft sm:hidden">{keepWhole(phoneLine(r))}</span>{" "}
            </th>
            <td className={`${TD} max-sm:align-top`}>{formatInt(r.days)}{" "}</td>
            <td className={`${TD} max-sm:align-top`}>{shortDate(r.finished)}{" "}</td>
            <td className={FOLDED}>{shortDate(r.started)}{" "}</td>
            <td className={FOLDED}>{keepWhole(kindOf(r) || none)}{" "}</td>
            <td className="hidden py-1.5 sm:table-cell">{r.place ?? none}{" "}</td>
          </tr>
        ))}
      />{" "}
      {all ? (
        <ReportedRowsLink set="reported-steps" filters={all}>
          See every reported case and its days
        </ReportedRowsLink>
      ) : null}
    </div>
  );
}
