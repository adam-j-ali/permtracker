import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { CountryMonth, N400Line, N400Quarter } from "@/lib/n400Line";
import { estimateN400Line } from "@/lib/n400Line";
import { nearlyAllDecided, rangeWords } from "@/lib/n400Words";
import { cn } from "@/lib/utils";
import { monthYear, shiftMonth } from "@convex/lib/months";

/** Filing months shown past the one the office is halfway through, going back. */
const BEFORE_FRONT = 3;
const PHONE_MONTHS = 6;

interface MonthRow {
  month: string;
  line: N400Line;
}

/** Each filing month still being decided here, oldest first, worked out for the middle of the month. */
export function openMonths(quarters: readonly N400Quarter[], country: readonly CountryMonth[]): MonthRow[] {
  const newest = country.at(-1)?.month;
  const now = newest ? estimateN400Line(quarters, country, `${newest}-15`) : null;
  if (!newest || !now) return [];
  const rows: MonthRow[] = [];
  for (let month = shiftMonth(now.front, -BEFORE_FRONT); month <= newest; month = shiftMonth(month, 1)) {
    const line = estimateN400Line(quarters, country, `${month}-15`);
    if (line && !nearlyAllDecided(line)) rows.push({ month, line });
  }
  return rows;
}

const yearHalf = (line: N400Line) => line.speeds.find((s) => s.key === "year")?.half ?? null;
const percent = (share: number) => (share < 0.01 ? "Under 1%" : `${Math.round(share * 100)}%`);

const column = (label: string, right: boolean, keys: PagedColumn["keys"], more: Partial<PagedColumn> = {}): PagedColumn => ({
  label, keys, descending: true, className: cn("px-3 py-3 text-sm font-bold", right && "text-right"), ...more,
});

/** When each filing month is likely decided at one place: who's done already, the last year's speed, and the spread. */
export function N400Months({ rows, place }: { rows: readonly MonthRow[]; place: string }) {
  if (rows.length === 0) return null;
  return (
    <PagedTable
      label={`N-400s in ${place}, by the month they were filed`}
      caption={<caption className="sr-only"><KeepWhole>{`When N-400s in ${place} are likely decided, by the month they were filed`}</KeepWhole></caption>}
      className="mt-4"
      boxClassName="border-t-2 border-[var(--object-border)]"
      tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
      headClassName="dark border-b border-black bg-[#141414] text-foreground"
      bodyClassName="bg-card"
      noun="filing months"
      phonePerPage={PHONE_MONTHS}
      columns={[
        column("Filed in", false, rows.map((r) => r.month), { date: true }),
        column("Decided already", true, rows.map((r) => r.line.done)),
        column("Half of the rest by", true, rows.map((r) => yearHalf(r.line)), { date: true }),
        column("Fastest to slowest", true, undefined, { fold: true }),
      ]}
      rows={rows.map(({ month, line }) => {
        const half = yearHalf(line);
        return (
          <tr key={month} className="border-t-2 border-border/30">
            <th scope="row" className="px-3 py-3 font-semibold">
              {monthYear(month)}{" "}
              <span className="mt-1 block text-sm font-normal text-muted-foreground sm:hidden">{rangeWords(line)}</span>{" "}
            </th>
            <td className="px-3 py-3 text-right tabular-nums max-sm:align-top">{percent(line.done)}{" "}</td>
            <td className="px-3 py-3 text-right font-bold tabular-nums max-sm:align-top">{half ? monthYear(half) : "Over ten years"}{" "}</td>
            <td className="hidden px-3 py-3 text-right sm:table-cell">{rangeWords(line)}{" "}</td>
          </tr>
        );
      })}
    />
  );
}
