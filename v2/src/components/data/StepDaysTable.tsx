import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { StepDayRow } from "@/lib/caseStepEstimates";

/**
 * A pending step's days to read at a glance: the person's days so far beside the day half the people who reported the
 * step were done by, and the day the slowest quarter went past. On the green card home and on the case's own page.
 */
export function StepDaysTable({ rows, caption, whose = "You", className = "mt-4" }: { rows: readonly Pick<StepDayRow, "name" | "days" | "median" | "p75">[]; caption: string; whose?: string; className?: string }) {
  return (
    <table className={`${className} w-full border-collapse text-left text-sm`}>
      <caption className="pb-1 text-left text-sm text-muted-foreground">
        <KeepWhole>{caption}</KeepWhole>
      </caption>
      <thead>
        <tr className="border-b-2 border-foreground">
          <th scope="col" className="py-1.5 pr-3 font-semibold">
            Step{" "}
          </th>
          <th scope="col" className="py-1.5 pr-3 text-right font-semibold">
            {whose}{" "}
          </th>
          <th scope="col" className="py-1.5 pr-3 text-right font-semibold">
            Typical{" "}
          </th>
          <th scope="col" className="py-1.5 text-right font-semibold">
            Slower quarter{" "}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-b border-border">
            <th scope="row" className="py-1.5 pr-3 font-normal">
              <KeepWhole>{r.name}</KeepWhole>{" "}
            </th>
            <td className="py-1.5 pr-3 text-right font-mono font-semibold">{`${formatInt(r.days)} so far`}{" "}</td>
            <td className="py-1.5 pr-3 text-right font-mono">{formatInt(r.median)}{" "}</td>
            <td className="py-1.5 text-right font-mono">{`${formatInt(r.p75)} or more`}{" "}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
