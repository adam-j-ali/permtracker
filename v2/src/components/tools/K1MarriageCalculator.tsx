"use client";

import { useId, useMemo, useState } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { K1_MARRIAGE_DAYS, k1MarriageDeadline } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The last day a K-1 can marry the citizen who petitioned, from the day of entry. The rule is k1MarriageDeadline in
 * convex/lib/perm; this file asks for the day and draws the 90 days. Nothing entered here is kept.
 */
export default function K1MarriageCalculator() {
  const ids = { entered: useId(), hint: useId() };
  const [entered, setEntered] = useState("");
  const today = useMemo(() => readerToday(), []);
  const r = useMemo(() => {
    try {
      return entered ? k1MarriageDeadline({ entered, today }) : null;
    } catch {
      return null;
    }
  }, [entered, today]);

  return (
    <div className="not-prose object my-6 p-5 sm:p-8">
      <div className="max-w-sm">
        <Label htmlFor={ids.entered}><KeepWhole>{"Day you entered on the K-1"}</KeepWhole></Label>{" "}
        <DateInput id={ids.entered} value={entered} onChange={(e) => setEntered(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
        <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
          <KeepWhole>{"The admission date on your I-94."}</KeepWhole>
        </p>
      </div>{" "}
      <DateRuler
        className="mt-6"
        remind="K-1 visa"
        from={r ? entered : null}
        to={r ? r.marryBy : null}
        fromLabel="Entered"
        toLabel="Marry by"
        today={today}
        leftWord="left to marry"
        inclusive
        emptyHint="Enter the day of entry"
      />{" "}
      <div aria-live="polite">
        {r ? (
          <p className="mt-4 text-base leading-relaxed">
            {r.stage === "open" ? "Marry by " : "The day to marry by was "}
            <b className="font-bold">{`${weekdayName(r.marryBy)}, ${longDate(r.marryBy)}`}</b>
            <KeepWhole>
              {r.stage === "open"
                ? ". If the “admit until” date on your I-94 is earlier, go by that one. The I-485 can be filed after the wedding."
                : `. K-1 status ends after ${K1_MARRIAGE_DAYS} days and can't be extended, so talk to an immigration attorney now.`}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            "INA 214(d)(1): if the marriage to the citizen who petitioned doesn't happen within three months after admission, the K-1 and any K-2 children have to leave.",
            "8 CFR 214.2(k)(6)(ii): the green card can be applied for after a valid marriage to that citizen within 90 days of admission.",
            "The rules don't say whether the day you entered is the first of the 90. It's counted here as day one, which gives the earlier day.",
          ]}
        />
      </div>
    </div>
  );
}
