import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { LineReplay } from "@/lib/n400Line";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/** A past answer within this many months of what happened counts as close. */
const CLOSE_MONTHS = 2;
const PHONE_ROWS = 5;

const wait = (months: number) => (months < 1 ? "Under a month" : Math.round(months) === 1 ? "1 month" : `${Math.round(months)} months`);
/** It's already run past the day it gave, by more than a close answer would. */
const early = (r: LineReplay) => (r.took ?? r.since) - r.said > CLOSE_MONTHS;

/** What the past answers add up to: how many came close, and the day from which it said too soon. */
export function replayVerdict(replays: readonly LineReplay[]): string {
  const settled = replays.filter((r) => r.took !== null || early(r));
  const close = settled.filter((r) => !early(r) && Math.abs(r.took! - r.said) <= CLOSE_MONTHS).length;
  const firstLate = settled.findIndex((r, i) => settled.slice(i).every(early));
  const counted = `It came within ${CLOSE_MONTHS} months of what happened ${close} of the ${settled.length} times we can check.`;
  return firstLate < 0
    ? counted
    : `${counted} From ${longDate(settled[firstLate]!.on)} on it said too soon, because decisions slowed down. That's why the answer above gives three speeds.`;
}

const column = (label: string, right: boolean, keys: PagedColumn["keys"], date = false): PagedColumn => ({
  label, keys, date, descending: true, className: cn("px-3 py-3 text-sm font-bold", right && "text-right"),
});

/** The same sum from each past quarter's end, beside how long half of those people really waited. */
export function N400Replays({ replays, place }: { replays: readonly LineReplay[]; place: string }) {
  const rows = [...replays].reverse();
  return (
    <>
      <p className="mt-2 max-w-3xl text-lg leading-relaxed">{replayVerdict(replays)}</p>{" "}
      <PagedTable
        label={`What this sum would have said for ${place}, and what happened`}
        caption={<caption className="sr-only">{`For someone who filed on each day in ${place}: the wait this sum would have given, and the wait half of them had`}</caption>}
        className="mt-4 max-w-3xl"
        boxClassName="border-t-2 border-[var(--object-border)]"
        tableClassName="w-full border-collapse text-left text-base"
        headClassName="dark border-b border-black bg-[#141414] text-foreground"
        bodyClassName="bg-card"
        noun="past quarters"
        phonePerPage={PHONE_ROWS}
        columns={[
          column("Filed on", false, rows.map((r) => r.on), true),
          column("It would have said", true, rows.map((r) => r.said)),
          column("Half were decided in", true, rows.map((r) => r.took)),
        ]}
        rows={rows.map((r) => (
          <tr key={r.on} className="border-t-2 border-border/30">
            <th scope="row" className="px-3 py-3 font-semibold">{longDate(r.on)}{" "}</th>
            <td className="px-3 py-3 text-right tabular-nums">{wait(r.said)}{" "}</td>
            <td className="px-3 py-3 text-right font-bold tabular-nums">{r.took === null ? `Not yet, after ${wait(r.since)}` : wait(r.took)}{" "}</td>
          </tr>
        ))}
      />{" "}
      <FinePrint summary="How this check is done" className="mt-3">
        <p>
          <KeepWhole>
            {"Each row stands on that day with only the counts USCIS had by then, and uses the speed of the 12 months before it. What happened comes from the decisions USCIS counted afterwards. How early some people are decided is measured today, because our own checks began in November 2026."}
          </KeepWhole>
        </p>
      </FinePrint>
    </>
  );
}
