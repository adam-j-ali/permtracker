"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { premiumUsualFor } from "@/lib/premiumSpeed";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { casePremium, type CasePremiumFacts, type PremiumCountedFrom } from "@/lib/perm";
import { longDate, weekdayName } from "@convex/lib/months";
import { CLOCK_FROM_WORDS, fromThePetition, LATER_I907, PREMIUM_REFUND_ASK } from "@convex/lib/premiumReminder";
import { countWords } from "@convex/lib/format";

/**
 * A premium case's clock on the case itself, for both sides and every form that has premium processing: an I-140, an
 * O-1, an H-1B, an H-2B or an OPT work permit. Where the clock stands from the case's own dates (casePremium, the one
 * rule in convex/lib/perm): USCIS's last day and the business days left, stopped while an evidence request waits for
 * the answer, a new period from the answer, and, once the last day passes with no decision or request on the case, that
 * USCIS owes the premium fee back and how to ask. The reminder email on the last day, and when the fee is owed back,
 * reads the same clock (convex/premiumReminders.ts).
 */

const on = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;

/** The day it counts from, in a sentence, and what's uncertain about it. */
function countedLine(kind: "i140" | "other", from: PremiumCountedFrom, startOpen: boolean): string {
  switch (from) {
    case "answer":
      return "Counted from the day your answer went back. USCIS counts from the day the answer arrives, often a day or two later.";
    case "i907":
      return "Counted from the day USCIS received the I-907.";
    case "clock":
      return "Counted from the day USCIS's premium clock started, which is when USCIS had everything the application needs.";
    default:
      return kind === "i140"
        ? `Counted from the I-140's receipt date, or the filing date while there's none. ${LATER_I907}`
        : `Counted from the petition's filing date.${startOpen ? ` ${LATER_I907}` : ""}`;
  }
}

export interface PremiumWords {
  lead: string;
  /**
   * Whether the fee is owed back, so how to ask for it follows the lead: "if" when the count runs from the petition's own
   * day, which only holds when premium was asked for with it.
   */
  owed: "yes" | "if" | null;
  counted: string;
  /** The I-140 has a sample of how often USCIS meets the clock; the other forms' pages don't yet. */
  sample: boolean;
}

/**
 * What the case's premium clock says on `today`, or null when there's nothing to say. `startOpen` is whether the case
 * may keep the day USCIS received the I-907 on a form other than the I-140 yet (PREMIUM_FORMS_OPEN): while it can't, an
 * O-1's clock counts from its filing with no way to say premium was asked for later, so a day already past claims no
 * refund there.
 */
export function premiumWords(caseData: Record<string, unknown>, today: string, startOpen: boolean): PremiumWords | null {
  const facts = caseData as CasePremiumFacts;
  const premium = casePremium(facts, today);
  if (!premium) return null;
  const { kind, from, missedFrom, clock } = premium;
  const { phase, deadline, daysLeft, periodStart, stoppedOn, days, missed, missedStart } = clock;
  const guessed = kind === "o1" && !facts.premiumStartDate && !startOpen;
  let lead: string | null = null;
  let owed: PremiumWords["owed"] = null;
  let counted = countedLine(kind === "i140" ? "i140" : "other", from, startOpen);
  if (phase === "running" && deadline) {
    const start = from === "answer" && periodStart ? `the day your answer went back, ${longDate(periodStart)}` : CLOCK_FROM_WORDS[from];
    lead = `Premium processing: USCIS approves, denies or asks for evidence by ${on(deadline)}, ${countWords(days, "business day")} from ${start}. ${daysLeft === 0 ? "That's today." : `${countWords(daysLeft ?? 0, "business day")} left.`}`;
  } else if (phase === "stopped" && stoppedOn) {
    lead = `Premium processing's clock is stopped for the request for evidence of ${longDate(stoppedOn)}. A new ${countWords(days, "business day")} start the day USCIS receives the answer.`;
  } else if (missed && missedStart && fromThePetition(missedFrom)) {
    // The fee is owed only if premium was asked for with the petition, and the case doesn't say it was.
    if (guessed) return null;
    owed = "if";
    const waiting = phase === "owed";
    lead = `USCIS's ${countWords(days, "business day")} of premium processing ended on ${on(missed)}, counted from ${CLOCK_FROM_WORDS[missedFrom]}, ${longDate(missedStart)}, ${waiting ? "with no decision or evidence request on this case" : "before USCIS acted"}. If premium was asked for with the petition, the fee ${waiting ? "is" : "was"} owed back (8 CFR 106.4(f)(4)).`;
    counted = LATER_I907;
  } else if (phase === "owed" && deadline) {
    owed = "yes";
    lead = `USCIS's ${countWords(days, "business day")} of premium processing ended on ${on(deadline)} with no decision or evidence request on this case. When that happens, USCIS refunds the premium fee and keeps working the case (8 CFR 106.4(f)(4)), unless it opened a fraud investigation.`;
  } else if (phase === "decided" && missed) {
    owed = "yes";
    lead = `USCIS acted after the ${countWords(days, "business day")} of premium processing ended on ${on(missed)}, so the premium fee was owed back (8 CFR 106.4(f)(4)).`;
    counted = countedLine(kind === "i140" ? "i140" : "other", missedFrom ?? from, startOpen);
  }
  if (!lead) return null;
  return { lead, owed, counted, sample: kind === "i140" };
}

/** When premium I-140s are usually approved, as days for this case: beside the clock, which it never changes. */
function PremiumUsual({ caseData }: { caseData: Record<string, unknown> }) {
  const { figures } = useStepFigures(true, null, null);
  const usual = premiumUsualFor(caseData as CasePremiumFacts, figures?.premiumI140, readerToday());
  if (!usual) return null;
  return (
    <p>
      <KeepWhole>{usual}</KeepWhole>{" "}
      <Link href="/premium-processing#i140-speed" className="link">
        How we know
      </Link>
    </p>
  );
}

export function PremiumNote({
  caseData,
  startOpen = false,
  className,
}: {
  caseData: Record<string, unknown>;
  startOpen?: boolean;
  className?: string;
}) {
  const words = premiumWords(caseData, readerToday(), startOpen);
  if (!words) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      <p className={words.owed === "yes" ? "font-semibold" : undefined}>
        <KeepWhole>{words.lead}</KeepWhole>
      </p>{" "}
      {words.sample ? <PremiumUsual caseData={caseData} /> : null}{" "}
      {words.owed ? (
        <p>
          <KeepWhole>{PREMIUM_REFUND_ASK}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className={words.owed === "if" ? undefined : "text-sm text-muted-foreground"}>
        <KeepWhole>{words.counted}</KeepWhole>
      </p>{" "}
      {words.sample ? (
        <p className="text-sm">
          <Link href="/uscis-processing-times/i-140#premium-sample" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
            <KeepWhole>How often USCIS meets the premium clock</KeepWhole>{" "}
            <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
          </Link>
        </p>
      ) : null}
    </div>
  );
}
