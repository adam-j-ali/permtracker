import type { Growth, GrowthDay } from "@convex/lib/growthShape";
import { ScrollBox } from "@/components/ui/scroll-box";
import { weekDays } from "@/lib/admin/growth";
import { formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Part } from "./Part";

const COLUMNS: ReadonlyArray<{ label: string; of: (row: GrowthDay) => number | null }> = [
  { label: "Accounts", of: (r) => r.accounts.all },
  { label: "Attorney side", of: (r) => r.accounts.practice },
  { label: "Waiting", of: (r) => r.accounts.waiting },
  { label: "Cases", of: (r) => r.cases.all },
  { label: "Alerts confirmed", of: (r) => r.alerts.all },
  { label: "Case lookups", of: (r) => r.visits?.lookups ?? null },
  { label: "Receipt lookups", of: (r) => r.visits?.receiptLookups ?? null },
  { label: "Page views", of: (r) => r.visits?.views ?? null },
];

const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const said = (value: number | null) => (value === null ? "Not counted" : formatInt(value));

export function WeekTable({ growth }: { growth: Growth }) {
  return (
    <Part id="week-h" title="This week, day by day" note="Each figure has last week's under it, for the same weekday. Today is still filling, and last week's beside it is that whole day.">
      <ScrollBox label="This week beside last week">
        <table className="pin-first w-full min-w-[58rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-3 font-bold">
                {"Day "}
              </th>
              {COLUMNS.map((c) => (
                <th key={c.label} scope="col" className="py-2 pr-3 text-right font-bold">
                  {`${c.label} `}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekDays(growth).map(({ day, today, row, last }, i) => (
              <tr key={day} className="border-b border-border/40">
                <th scope="row" className={cn("py-2 pr-3 font-normal whitespace-nowrap", today && "font-bold")}>
                  <span className="block">{today ? `${WEEKDAY[i]} (today) ` : `${WEEKDAY[i]} `}</span>{" "}
                  <span className="block text-muted-foreground">{formatMonthDay(day)}</span>
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.label} className="py-2 pr-3 text-right tabular-nums">
                    <span className="block font-mono text-base font-bold">{row ? said(c.of(row)) : "Not yet"}</span>{" "}
                    <span className="block text-muted-foreground">{`was ${last ? said(c.of(last)).toLowerCase() : "not counted"} `}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </Part>
  );
}
