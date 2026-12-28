"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { calculateRFIDueDate, RFI_DUE_DAYS } from "@/lib/perm";
import { daysBetween } from "@/lib/time";
import { weekdayName } from "@convex/lib/months";
import { readerToday } from "@/lib/readerToday";

/**
 * The RFI and audit response deadline, from the date on DOL's letter.
 *
 * The letter's date, the 30 days drawn as a ruler, and the count of days left. The regulation counts
 * from the date of the letter, not the day it was opened, so the label says
 * so. A due day the letter prints replaces the 30 days: an RFI has no number of days in the rule (20 CFR 656.20(d)). The canonical calculator does the arithmetic; this file only renders.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The due day's weekday, with no time zone arithmetic. */
const WEEKDAY = (iso: string) => weekdayName(iso) ?? "";

export function RfiDeadlineCalculator() {
  const letterId = useId();
  const dueId = useId();
  const [letter, setLetter] = useState("");
  const [named, setNamed] = useState("");
  const today = useMemo(() => readerToday(), []);

  const result = useMemo(() => {
    if (!DATE_RE.test(letter)) return null;
    try {
      const byLetter = DATE_RE.test(named) && named > letter;
      const counted = calculateRFIDueDate(letter);
      const due = byLetter ? named : counted;
      const left = daysBetween(today, due);
      const weekday = WEEKDAY(due);
      const weekend = weekday === "Saturday" || weekday === "Sunday";
      return { due, left, weekday, weekend, byLetter, later: due > counted, early: DATE_RE.test(named) && named <= letter };
    } catch {
      return null;
    }
  }, [letter, named, today]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={letterId}>Date on DOL&apos;s letter</Label>{" "}
          <DateInput id={letterId} value={letter} onChange={(e) => setLetter(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">The date printed on the RFI or audit letter. The day it was opened doesn&apos;t count here.</p>
        </div>{" "}
        <div>
          <Label htmlFor={dueId}>Due day the letter prints (optional)</Label>{" "}
          <DateInput id={dueId} value={named} onChange={(e) => setNamed(e.target.value)} minDate={letter || undefined} error={!!result?.early} aria-describedby={`${dueId}-says`} className="mt-1.5" />{" "}
          <p id={`${dueId}-says`} className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {result?.early
              ? "The due day has to be after the letter's date, so the 30 days are counted instead."
              : result?.byLetter && result.later
                ? `That's more than ${RFI_DUE_DAYS} days after the letter's date. Check it against the letter.`
                : "If the letter names its own day, that's the one that counts."}
          </p>
        </div>
      </div>{" "}

      <DateRuler
        className="mt-6"
        remind="PERM request for information"
        from={result ? letter : null}
        to={result ? result.due : null}
        fromLabel="Date on DOL's letter"
        toLabel={result?.byLetter ? "Response due (the letter's day)" : `Response due (day ${RFI_DUE_DAYS})`}
        today={today}
        emptyHint="Enter the letter's date"
      />{" "}

      {result ? (
        <div className="mt-4">
          {result.weekend ? (
            <p className="mb-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
              <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {result.byLetter ? "The letter's day" : "The 30th day"} is a {result.weekday}. The
              regulation doesn&apos;t move a deadline that lands on a weekend, so send the response before it.
            </p>
          ) : null}{" "}
          {result.left < 0 ? (
            <p className="mb-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
              <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> An application with no response is
              denied under 20 CFR 656.20, and the attorney of record should already be in contact with the Certifying Officer.
            </p>
          ) : null}{" "}
          <RuleNotes
            items={[
              "20 CFR 656.20(a)(2): the audit letter sets a date 30 days from the date of the letter.",
              "20 CFR 656.20(d): a request for information has no set number of days. DOL's letter prints the day.",
              "20 CFR 656.20: an application whose employer doesn't respond is denied, and the employer may be placed in supervised recruitment for up to two years.",
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}
