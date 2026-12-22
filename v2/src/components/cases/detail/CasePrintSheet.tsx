import { caseSheet, type SheetLine } from "@/lib/caseSheet";
import { keepWhole } from "@/components/ui/keep-whole";
import { caseSubtitle, caseTitle } from "@convex/lib/caseLabel";
import { fmtISODate } from "./case-detail-utils";

/** One case on one page, for the file (src/lib/caseSheet.ts). Only ever printed. */
export function CasePrintSheet({ caseData, today }: { caseData: Record<string, unknown>; today: string }) {
  const { numbers, groups, deadlines } = caseSheet(caseData, today);
  const lines = (rows: SheetLine[], day: boolean) => (
    <dl>
      {rows.map((r, i) => (
        <div key={`${r.label}-${i}`} className="flex justify-between gap-3 border-b border-black/20 py-0.5">
          <dt>{keepWhole(r.label)}</dt>{" "}
          <dd className="font-semibold tabular-nums" data-private={day ? undefined : true}>{day ? fmtISODate(r.value) : r.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      <h1 className="text-xl font-bold" data-private>{caseTitle(caseData)}</h1>{" "}
      <p data-private>{caseSubtitle(caseData)}</p>{" "}
      <p className="mt-1 text-xs">Printed {fmtISODate(today)} from permtracker.app</p>{" "}
      <div className="mt-4 columns-2 gap-8 text-xs">
        {deadlines.length ? (
          <section className="mb-4 break-inside-avoid">
            <h2 className="mb-1 text-sm font-bold">Deadlines</h2>{" "}
            <dl>
              {deadlines.map((d, i) => (
                <div key={`${d.label}-${i}`} className="flex justify-between gap-3 border-b border-black/20 py-0.5">
                  <dt>{keepWhole(d.label)}</dt>{" "}
                  <dd className="text-right font-semibold tabular-nums">{d.daysUntil < 0 ? `${fmtISODate(d.date)}, overdue` : fmtISODate(d.date)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}{" "}
        {numbers.length ? (
          <section className="mb-4 break-inside-avoid">
            <h2 className="mb-1 text-sm font-bold">Case numbers</h2> {lines(numbers, false)}
          </section>
        ) : null}{" "}
        {groups.map((g) => (
          <section key={g.title} className="mb-4 break-inside-avoid">
            <h2 className="mb-1 text-sm font-bold">{keepWhole(g.title)}</h2> {lines(g.dates, true)}
          </section>
        ))}
      </div>
    </>
  );
}
