"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { formatInt, formatWholeShare } from "@/lib/format";
import type { DecidedMonth } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";
import { SplitBar } from "@/components/data/FigureVisual";


/**
 * One form's "which receipt month USCIS has reached" (`decidedThrough`): the newest month whose cases the sample
 * checked are at least half decided, its share with the range (or, for a month checked number by number, the count's
 * own share), the month after, and the blocks that month's IOE numbers fell in. The blocks page shows one per common
 * form; the signed-in app shows the one for each receipt's form. A client part, so a page's data holds its figures
 * rather than the card's markup a second time.
 */
export function ReachedMonthCard({
  form,
  name,
  reached,
  next,
  blocks,
  compact = false,
}: {
  form: string;
  /** The form as people say it ("I-485, green card"). */
  name: string;
  reached: DecidedMonth;
  next: DecidedMonth | null;
  blocks: [string, string] | null;
  /** On a phone, the form and its month only, the rest one tap away. */
  compact?: boolean;
}) {
  const head = (
    <span className="min-w-0">
      <span className="block text-sm font-bold text-muted-foreground">
        <KeepWhole>{name}</KeepWhole>
      </span>{" "}
      <span className={`block font-heading font-bold leading-none ${compact ? "mt-1 text-2xl sm:mt-2 sm:text-3xl" : "mt-2 text-3xl"}`}>{monthYear(reached.month)}</span>
    </span>
  );
  const rest = (
    <>
      <SplitBar
        parts={[
          { value: reached.decided, tone: "good" },
          { value: 1 - reached.decided, tone: "wait" },
        ]}
        label={`${formatWholeShare(reached.decided)} of the ${monthYear(reached.month)} cases checked are decided`}
        className="mt-3"
      />{" "}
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
          <IntentLink href={`/uscis-receipt-blocks/${blocks[0]}#form=${form}`} className="link font-bold inline-flex min-h-11 items-center">
            {blocks[0] === blocks[1] ? `Its block, ${blocks[0]}` : `Its blocks, ${blocks[0]} to ${blocks[1]}`}
          </IntentLink>
        </p>
      ) : null}
    </>
  );
  return (
    <div className={compact ? "border-2 border-border bg-card px-4 py-3 sm:p-5" : "border-2 border-border bg-card p-5"}>
      {compact ? (
        <PhoneFold plain title={head}>
          {rest}
        </PhoneFold>
      ) : (
        <>
          {head} {rest}
        </>
      )}
    </div>
  );
}
