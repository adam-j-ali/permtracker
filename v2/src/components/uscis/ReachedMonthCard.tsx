import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatWholeShare } from "@/lib/format";
import type { DecidedMonth } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";


/**
 * One form's "which receipt month USCIS has reached" (`decidedThrough`): the newest month whose cases the sample
 * checked are at least half decided, its share with the range (or, for a month checked number by number, the count's
 * own share), the month after, and the blocks that month's online cases fell in. The blocks page shows one per common
 * form; the signed-in app shows the one for each receipt's form.
 */
export function ReachedMonthCard({
  form,
  name,
  reached,
  next,
  blocks,
}: {
  form: string;
  /** The form as people say it ("I-485, green card"). */
  name: string;
  reached: DecidedMonth;
  next: DecidedMonth | null;
  blocks: [string, string] | null;
}) {
  return (
    <div className="border-2 border-border bg-card p-5">
      <p className="text-sm font-bold text-muted-foreground">
        <KeepWhole>{name}</KeepWhole>
      </p>{" "}
      <p className="mt-2 font-heading text-3xl font-bold leading-none">{monthYear(reached.month)}</p>{" "}
      <p className="mt-2 text-base">
        {reached.full
          ? `${formatWholeShare(reached.decided)} decided, of ${formatInt(reached.counted)} cases, every one checked.`
          : `${formatWholeShare(reached.decided)} decided (${formatWholeShare(reached.low)} to ${formatWholeShare(reached.high)}), of ${formatInt(reached.counted)} cases checked.`}
      </p>{" "}
      {next ? (
        <p className="mt-1 text-base text-muted-foreground">
          {`${monthYear(next.month)}: ${formatWholeShare(next.decided)} decided, of ${formatInt(next.counted)}.`}
        </p>
      ) : null}{" "}
      {blocks ? (
        <p className="mt-2 text-base">
          <Link href={`/uscis-receipt-blocks/${blocks[0]}#form=${form}`} className="link font-bold inline-flex min-h-11 items-center">
            {blocks[0] === blocks[1] ? `Its block, ${blocks[0]}` : `Its blocks, ${blocks[0]} to ${blocks[1]}`}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
