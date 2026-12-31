"use client";

import { useId, useMemo, useState } from "react";
import { ArrowSquareOutIcon, WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { ExampleLine } from "@/components/tools/ExampleLine";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ANNUAL_FEE, ANNUAL_FEE_PAY, ASYLUM_RULES, COURT_ANNUAL_FEE, annualFeeDue, annualFeeLastDue } from "@/lib/asylumClock";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { longDate, weekdayName } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/**
 * When the annual asylum fee next falls due, from the day the I-589 was filed, and where to pay it. The rule is
 * annualFeeDue in src/lib/asylumClock.ts. A case in court gets no day: the judge or the Board sets it in an order.
 * Nothing typed here leaves the reader's browser.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const WHERE = [
  { value: "uscis", label: "USCIS" },
  { value: "court", label: "Immigration court or the BIA" },
] as const;
type Where = (typeof WHERE)[number]["value"];

/** The last day the current amount is known for: H.R. 1 changes it each fiscal year. */
const AMOUNT_UNTIL = `${ANNUAL_FEE.fiscalYear}-09-30`;

/**
 * The fee the tool shows before anything is typed: a filing day after October 1, 2024, read on a fixed day, so the page
 * reads the same tomorrow. annualFeeDue and annualFeeLastDue work it out, as they do for a typed day.
 */
const EXAMPLE = { filedOn: "2025-03-14", today: "2026-10-15" };

const exampleFee = () => ({ next: annualFeeDue(EXAMPLE.filedOn, EXAMPLE.today), last: annualFeeLastDue(EXAMPLE.filedOn, EXAMPLE.today) });

export function AnnualAsylumFeeCheck() {
  const ids = { filed: useId(), hint: useId() };
  const [where, setWhere] = useState<Where>("uscis");
  const [filed, setFiled] = useState("");
  const today = useMemo(() => readerToday(), []);
  const typed = DATE_RE.test(filed);
  const since = typed ? daysBetween(filed, today) : Number.NaN;
  const error = typed && Number.isNaN(since) ? "That isn't a real day." : since < 0 ? "The filing date is after today." : null;
  const ok = where === "uscis" && typed && !error;
  const next = ok ? annualFeeDue(filed, today) : null;
  const last = ok ? annualFeeLastDue(filed, today) : null;
  const example = useMemo(() => exampleFee(), []);
  const showExample = where === "uscis" && !filed;

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <ChoiceRow
          label="Who has your case now?"
          labelClassName="block text-sm font-semibold leading-none"
          options={WHERE}
          value={where}
          onChange={setWhere}
        />{" "}
        {where === "uscis" ? (
          <div>
            <Label htmlFor={ids.filed}>Day you filed for asylum</Label>{" "}
            <DateInput id={ids.filed} value={filed} onChange={(e) => setFiled(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
            <p id={ids.hint} data-card-hide className="mt-1 text-sm text-muted-foreground">
              <KeepWhole>{"The received date on your Form I-589 receipt notice."}</KeepWhole>
            </p>
          </div>
        ) : null}
      </div>{" "}
      <div aria-live="polite" className="mt-6">
        {error ? (
          <p className="flex items-start gap-2 border-2 border-border bg-tint p-3 text-base">
            <WarningIcon size={18} weight="bold" className="mt-1 shrink-0" aria-hidden="true" /> {error}
          </p>
        ) : null}{" "}
        {where === "court" ? (
          <div className="space-y-2 text-base leading-relaxed">
            <p className="font-heading text-2xl font-bold leading-snug">Your judge or the Board sets the day, in a written order.</p>{" "}
            <p>
              <KeepWhole>{COURT_ANNUAL_FEE}</KeepWhole>
            </p>
          </div>
        ) : null}{" "}
        {showExample ? (
          <div className="space-y-2 text-base leading-relaxed">
            <ExampleLine>{`on ${longDate(EXAMPLE.today)}, for someone who filed on ${longDate(EXAMPLE.filedOn)}. Enter your day and this becomes yours.`}</ExampleLine>{" "}
            <p className="font-heading text-2xl font-bold leading-snug">{`In this example, the next fee falls due on ${weekdayName(example.next)}, ${longDate(example.next)}.`}</p>{" "}
            <p>
              <KeepWhole>{`It's $${ANNUAL_FEE.dollars}, only if the application is still pending then. USCIS sends a notice, and there are ${ASYLUM_RULES.feeNoticeDays} days from its date to pay.`}</KeepWhole>
            </p>
          </div>
        ) : null}{" "}
        {next ? (
          <div className="space-y-2 text-base leading-relaxed">
            <p className="font-heading text-2xl font-bold leading-snug">
              {next === today ? "Your fee falls due today." : `Your next fee falls due on ${weekdayName(next)}, ${longDate(next)}.`}
            </p>{" "}
            <p>
              <KeepWhole>
                {next <= AMOUNT_UNTIL
                  ? `It's $${ANNUAL_FEE.dollars}, if your application is still pending then. USCIS sends a notice, and you have ${ASYLUM_RULES.feeNoticeDays} days from its date to pay.`
                  : `It's owed if your application is still pending then. USCIS changes the amount each year, and your notice will say what you owe. You have ${ASYLUM_RULES.feeNoticeDays} days from its date to pay.`}
              </KeepWhole>
            </p>{" "}
            {last && last !== next ? (
              <p>
                <KeepWhole>{`Your last one fell due on ${longDate(last)}. If USCIS sent a notice for it and you haven't paid, you still can.`}</KeepWhole>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>{" "}
      {where === "uscis" ? (
        <DateRuler
          className="mt-6"
          remind="Annual asylum fee"
          from={showExample ? (example.last ?? EXAMPLE.filedOn) : next ? (last ?? filed) : null}
          to={showExample ? example.next : next}
          fromLabel={(showExample ? example.last : last) ? "Last due" : "Filed"}
          toLabel="Next due"
          // The example has no today: nothing on it counts down.
          today={showExample ? undefined : today}
          leftWord="to go"
          emptyHint={error ? "Check the day above" : "Enter the day you filed"}
        />
      ) : null}{" "}
      <a
        href={ANNUAL_FEE_PAY[where]}
        target="_blank"
        rel="noopener"
        className={cn(buttonVariants({ size: "lg" }), BUTTON_WRAPS, "mt-6")}
      >
        {where === "uscis" ? "Pay on USCIS's site" : "Open the courts' payment portal"}{" "}
        <ArrowSquareOutIcon weight="bold" aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}
