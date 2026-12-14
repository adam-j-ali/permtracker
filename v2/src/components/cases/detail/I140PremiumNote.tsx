"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";
import { i140PremiumClock, isEbCategory, petitionFormOf, type PremiumI140Dates } from "@/lib/perm";
import { longDate, weekdayName } from "@convex/lib/months";
import { PREMIUM_REFUND_ASK } from "@convex/lib/premiumReminder";

/**
 * A premium I-140's clock on the case itself, for both sides: the waiting side's road (its petition step) and the
 * attorney side's I-140 tab. Where the clock stands from the case's own dates (i140PremiumClock, the one rule in
 * convex/lib/perm): USCIS's last day and the business days left, stopped while an evidence request waits for the
 * answer, a new period from the answer, and, once the last day passes with no decision or request on the case, that
 * USCIS owes the premium fee back and how to ask. The reminder email on the last day, and when the fee is owed back,
 * reads the same clock (convex/premiumReminders.ts).
 */

const on = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;
const bdays = (n: number) => `${formatInt(n)} business ${n === 1 ? "day" : "days"}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === "string" && ISO.test(v) ? v : null);

/** The fields the clock reads, picked from a case of any shape (the road's loose record, the case page's typed one). */
export function premiumDatesOf(c: Record<string, unknown>): PremiumI140Dates {
  const rfe = Array.isArray(c.rfeEntries) ? (c.rfeEntries as Record<string, unknown>[]) : [];
  return {
    i140PremiumProcessing: c.i140PremiumProcessing === true,
    i140I907ReceivedDate: str(c.i140I907ReceivedDate),
    i140ReceiptDate: str(c.i140ReceiptDate),
    i140FilingDate: str(c.i140FilingDate),
    i140ApprovalDate: str(c.i140ApprovalDate),
    i140DenialDate: str(c.i140DenialDate),
    ebCategory: typeof c.ebCategory === "string" ? c.ebCategory : null,
    i140Category: typeof c.i140Category === "string" ? c.i140Category : null,
    rfeEntries: rfe
      .filter((e) => str(e.receivedDate))
      .map((e) => ({
        receivedDate: e.receivedDate as string,
        responseSubmittedDate: str(e.responseSubmittedDate),
        form: typeof e.form === "string" ? e.form : null,
      })),
  };
}

const ASK = PREMIUM_REFUND_ASK;
const FROM =
  "Counted from the I-140's receipt date, or its filing date while there's none. If premium processing was asked for after filing, add the day USCIS received the I-907 to the case and the count runs from it.";
const FROM_I907 = "Counted from the day USCIS received the I-907.";
const RESTARTED =
  "Counted from the day your answer went back. USCIS counts from the day it receives it, often a day or two later.";

export function I140PremiumNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const dates = premiumDatesOf(caseData);
  // An EB-4's I-360 or an EB-5's I-526 has no premium processing (8 CFR 106.4(c)).
  if (petitionFormOf({ ebCategory: isEbCategory(dates.ebCategory) ? dates.ebCategory : undefined }) !== "I-140") return null;
  const clock = i140PremiumClock(dates, readerToday());
  if (!clock) return null;
  const { phase, deadline, daysLeft, restarts, stoppedOn, days, late, periodStart } = clock;
  let lead: string | null = null;
  let owed = false;
  if (phase === "running" && deadline) {
    const from =
      restarts > 0 && periodStart
        ? `the day your answer went back, ${longDate(periodStart)}`
        : dates.i140I907ReceivedDate
          ? "the day USCIS received the I-907"
          : "the receipt date";
    lead = `Premium processing: USCIS approves, denies or asks for evidence by ${on(deadline)}, ${bdays(days)} from ${from}. ${daysLeft === 0 ? "That's today." : `${bdays(daysLeft ?? 0)} left.`}`;
  } else if (phase === "stopped" && stoppedOn) {
    lead = `Premium processing's clock is stopped for the request for evidence of ${longDate(stoppedOn)}. A new ${bdays(days)} start the day USCIS receives the answer.`;
  } else if (phase === "owed" && deadline) {
    owed = true;
    lead = `USCIS's ${bdays(days)} of premium processing ended on ${on(deadline)} with no decision or evidence request on this case. When that happens, USCIS refunds the premium fee and keeps working the case (8 CFR 106.4(f)(4)), unless it opened a fraud investigation.`;
  } else if (phase === "decided" && late && deadline) {
    owed = true;
    lead = `USCIS acted after its premium clock ran out on ${on(deadline)}, so the premium fee was owed back (8 CFR 106.4(f)(4)).`;
  }
  if (!lead) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      <p className={owed ? "font-semibold" : undefined}>
        <KeepWhole>{lead}</KeepWhole>
      </p>{" "}
      {owed ? (
        <p>
          <KeepWhole>{ASK}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className="text-sm text-muted-foreground">
        <KeepWhole>{restarts > 0 ? RESTARTED : dates.i140I907ReceivedDate ? FROM_I907 : FROM}</KeepWhole>
      </p>{" "}
      <p className="text-sm">
        <Link href="/uscis-processing-times/i-140#premium-sample" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          <KeepWhole>How often USCIS meets the premium clock</KeepWhole>{" "}
          <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
