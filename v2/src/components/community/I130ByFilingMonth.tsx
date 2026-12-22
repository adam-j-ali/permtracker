import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import type { I130Month } from "@/lib/reportedSummary";
import { longDate } from "@convex/lib/months";

/**
 * The I-130s people reported, by the month they filed: for a family petition that's the priority date's month. Each bar
 * is the share approved so far, and the day half were approved is named only once half are, so a new month is never
 * described by its quickest approvals.
 */
export function I130ByFilingMonth({ months, asOf }: { months: readonly I130Month[]; asOf: string }) {
  if (months.length === 0) return null;
  const rows = [...months].reverse().map((m) => ({
    key: m.month,
    label: formatMonth(m.month) ?? m.month,
    sub: m.halfDays === null ? undefined : `Half approved within ${formatInt(m.halfDays)} days`,
    value: m.approved / m.people,
    text: m.approved === 0 ? `None yet, of ${formatInt(m.people)}` : `${formatShareOf(m.approved, m.people)} approved, ${formatInt(m.approved)} of ${formatInt(m.people)}`,
    tone: "green" as const,
  }));
  return (
    <div className="mt-8" id="i130-by-month">
      <h3 className="font-heading text-xl font-bold">
        <KeepWhole>{"I-130s approved so far, by the month they were filed"}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>
          {`The month you filed is your priority date's month. As of ${longDate(asOf) ?? asOf}, from people's own reports, months with 5 or more. Most filed the I-485 too, and few say which family category they're in. A report nobody updated counts as still open.`}
        </KeepWhole>
      </p>{" "}
      <BarRows rows={rows} max={1} inline label="Share of reported I-130s approved, by filing month" className="mt-4" />
    </div>
  );
}
