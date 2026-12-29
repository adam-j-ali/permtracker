import type { Growth, GrowthDay } from "@convex/lib/growthShape";
import { weekDays } from "@/lib/admin/growth";
import { formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GroupedTable } from "./GroupedTable";
import { Part } from "./Part";

type WeekRow = ReturnType<typeof weekDays>[number] & { key: string; name: string };

const said = (value: number | null) => (value === null ? "Not counted" : formatInt(value));

/** One figure with last week's under it. A day still to come has only last week's. */
const column = (label: string, count: (row: GrowthDay) => number | null) => ({
  label,
  of: ({ row, last }: WeekRow) => (
    <>
      <span className={cn("block", row ? "font-mono text-base font-bold" : "text-muted-foreground")}>{row ? said(count(row)) : "Not yet"}</span>{" "}
      <span className="block text-muted-foreground min-[360px]:whitespace-nowrap">{last ? `was ${said(count(last)).toLowerCase()}` : "was not counted"}</span>
    </>
  ),
});

const GROUPS = [
  { label: "Added", columns: [column("Accounts", (r) => r.accounts.all), column("Cases", (r) => r.cases.all), column("Alerts", (r) => r.alerts.all)] },
  { label: "Who joined", columns: [column("Attorney side", (r) => r.accounts.practice), column("Waiting", (r) => r.accounts.waiting)] },
  {
    label: "Visits",
    columns: [
      column("Case lookups", (r) => r.visits?.lookups ?? null),
      column("Page views", (r) => r.visits?.views ?? null),
    ],
  },
  {
    label: "USCIS receipts",
    columns: [
      column("Receipt lookups", (r) => r.visits?.receiptLookups ?? null),
      column("New receipts typed", (r) => r.receipts?.typed ?? null),
      column("Blocks asked for", (r) => r.receipts?.blocks ?? null),
    ],
  },
];

const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function WeekTable({ growth }: { growth: Growth }) {
  const rows: WeekRow[] = weekDays(growth).map((d, i) => ({ ...d, key: d.day, name: WEEKDAY[i]! }));
  return (
    <Part id="week-h" title="This week, day by day" note="Each figure has last week's under it, for the same weekday. Today is still filling, and last week's beside it is that whole day.">
      <GroupedTable
        label="This week beside last week"
        first="Day"
        noun="days"
        groups={GROUPS}
        rows={rows}
        nameOf={({ day, today, name }) => (
          <span className={today ? "font-bold" : undefined}>
            <span className="block">
              {name.slice(0, 3)}
              <span className="max-lg:sr-only">{name.slice(3)}</span>
            </span>{" "}
            <span className="block whitespace-nowrap text-muted-foreground">{today ? "Today" : formatMonthDay(day)}</span>
          </span>
        )}
      />
    </Part>
  );
}
