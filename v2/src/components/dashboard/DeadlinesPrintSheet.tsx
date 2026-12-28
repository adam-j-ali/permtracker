import type { DeadlineItem } from "@convex/lib/dashboardTypes";
import { caseTitle, shownWorker } from "@convex/lib/caseLabel";
import { formatDeadlineDate } from "@/components/cases/case-card.utils";
import { keepWhole } from "@/components/ui/keep-whole";

/** What's overdue and what's due in the next seven days, on paper, with a box to tick. Only ever printed. */
export function DeadlinesPrintSheet({ items, printedOn }: { items: readonly DeadlineItem[]; printedOn: string }) {
  return (
    <>
      <h1 className="text-xl font-bold">Deadlines this week</h1>{" "}
      <p className="mt-1 text-xs">Printed {printedOn} from permtracker.app</p>{" "}
      <table className="mt-4 w-full text-left text-sm">
        <thead>
          <tr className="border-b-2 border-black">
            <th scope="col" className="w-8 py-1"><span className="sr-only">Done</span></th>
            <th scope="col" className="py-1 pr-3">Due</th>
            <th scope="col" className="py-1 pr-3">Case</th>
            <th scope="col" className="py-1">What</th>
          </tr>
        </thead>
        <tbody>
          {items.map((d) => {
            const name = caseTitle({ roadName: d.roadName, employerName: d.employerName, beneficiaryIdentifier: d.beneficiaryName }, d.ownTitle);
            const who = [d.positionTitle, shownWorker(d.beneficiaryName)].filter((s) => s && s !== name).join(", ");
            return (
              <tr key={`${d.caseId}-${d.type}-${d.dueDate}-${d.noteId ?? ""}`} className="break-inside-avoid border-b border-black/30 align-top">
                <td className="py-1.5"><span aria-hidden="true" className="inline-block size-3.5 border border-black" /></td>
                <td className="py-1.5 pr-3 font-semibold tabular-nums">{d.daysUntil < 0 ? `${formatDeadlineDate(d.dueDate)}, overdue` : formatDeadlineDate(d.dueDate)}</td>
                <td className="py-1.5 pr-3" data-private>
                  <span className="block font-semibold">{name}</span>{" "}
                  {who ? <span className="block text-xs">{who}</span> : null}
                </td>
                <td className="py-1.5" data-private={d.noteId ? true : undefined}>{keepWhole(d.label)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
