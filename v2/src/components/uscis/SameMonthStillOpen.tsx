import { IntentLink } from "@/components/ui/intent-link";

import { getSampleMonths } from "@/lib/db/uscisSample";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { monthProgress, progressShare } from "@/lib/uscisSample";
import { longDate } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { wilsonInterval } from "@convex/lib/wilson";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE } from "@/lib/pageTitle";

/** Fewer checked cases than this say nothing about a month. */
const MIN_CHECKED = 30;

/**
 * Under an I-130 receipt's result: how many of the cases our sample checked from the same filing month are still open.
 * A count over a sample, with its margin unless the month was counted whole, and never a place in line. A failed read,
 * or a month with too few checked cases, shows nothing.
 */
export async function SameMonthStillOpen({ form, month }: { form: string; month: string }) {
  const doc = await getSampleMonths().catch(softFail("SameMonthStillOpen", null));
  const row = doc ? monthProgress(doc, form, 120).find((r) => r.month === month) : undefined;
  if (!doc || !row || row.counted < MIN_CHECKED) return null;
  const open = Math.round(row.open * row.counted);
  const range = row.full ? null : wilsonInterval(row.open * row.counted, row.counted);
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="same-month-title">
      <h2 id="same-month-title" className={CARD_TITLE}>
        {`Cases filed the same month: ${formatMonth(month) ?? month}`}
      </h2>{" "}
      <p className="mt-3 font-heading text-3xl font-bold tabular-nums">{progressShare(row.open, row.counted)} still open</p>{" "}
      <p className="mt-2 text-base leading-relaxed">
        {`${range ? "About " : ""}${formatInt(open)} of the ${formatInt(row.counted)} ${form}s our sample checked from that month`}
        {range ? `, 95% range ${Math.round(range.lo)}% to ${Math.round(range.hi)}%` : ""}
        {`, as of ${longDate(doc.as_of) ?? doc.as_of}. It's a sample of ${withIoeNumbers("cases")}, not every case, and USCIS doesn't decide in filing order.`}
      </p>{" "}
      <p className="mt-2 text-base">
        <IntentLink href="/uscis-processing-times/i-130#sample" className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>{"Every filing month for the I-130"}</KeepWhole>
        </IntentLink>
      </p>
    </section>
  );
}
