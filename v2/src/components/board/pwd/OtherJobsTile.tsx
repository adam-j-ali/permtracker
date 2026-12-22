import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { OtherJobsRequests } from "@/lib/pwdBoardMonths";
import { formatMonthShort } from "@/lib/dolFormat";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * The wage requests filed for H-1B, H-1B1 and E-3 jobs (P-200 to P-203), which DOL works apart from PERM's: how many
 * wait, by the month they were filed, and the month DOL's own table says each survey is on. Server component.
 */
export function OtherJobsTile({ jobs, dol, asOf }: {
  jobs: OtherJobsRequests | null;
  /** DOL's H-1B row: the month it is on for each survey. */
  dol: { oews: string | null; own: string | null } | null;
  asOf: string | null;
}) {
  if (!jobs) return null;
  const columns: Column[] = jobs.months.map((m) => ({
    key: m.month,
    value: m.total,
    label: monthYear(m.month) ?? m.month,
    tip: `Filed ${monthYear(m.month)}\n${formatInt(m.total)} filed\n${formatInt(m.total - m.pending)} decided\n${formatInt(m.pending)} still in process`,
    now: m.month === dol?.oews,
    top: m.month === dol?.oews ? "DOL is here" : undefined,
    parts: [
      { value: m.total - m.pending, fill: "bg-data-good-ink", label: "Decided" },
      { value: m.pending, fill: m.pending ? "bg-chart-yellow border-t-2 border-data-warn-ink" : "", label: "Still in process" },
    ],
  }));
  const on = [
    dol?.oews ? `requests filed in ${monthYear(dol.oews)} where the wage comes from its OEWS survey` : null,
    dol?.own ? `${monthYear(dol.own)} where the employer sent its own survey` : null,
  ].filter(Boolean);
  return (
    <Tile
      id="pwd-h1b"
      className="lg:col-span-12"
      figure={formatInt(jobs.pending)}
      claim={<KeepWhole>{"wage requests for H-1B, H-1B1 and E-3 jobs are waiting"}</KeepWhole>}
      sub={
        on.length
          ? `DOL works these apart from PERM's. By its own table it's on ${on.join(", and ")}.`
          : "DOL works these apart from PERM's."
      }
      foot={`By month filed, from our daily check of DOL's case status${asOf ? `, ${longDate(asOf)}` : ""}. The case numbers start P-200 to P-203.`}
    >
      {columns.length > 1 ? (
        <ColumnChart
          label="Wage requests for H-1B, H-1B1 and E-3 jobs by the month they were filed, decided and still in process"
          unit="wage requests"
          first={formatMonthShort(jobs.months[0]!.month) ?? ""}
          last={formatMonthShort(jobs.months.at(-1)!.month) ?? ""}
          height="h-36 sm:h-44"
          topsFrom="sm"
          columns={columns}
        />
      ) : null}
    </Tile>
  );
}
