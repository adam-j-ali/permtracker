"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { I751_RULES } from "@/lib/calculatorRules";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { I751_FILING_WINDOW_DAYS, i751FilingWindow } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The 90 days to file the I-751, from the date under "Card expires" on a two-year green card. The rule is
 * i751FilingWindow in convex/lib/perm; this file asks for the date and draws the window.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;

export function I751WindowCalculator() {
  const ids = { expires: useId(), hint: useId() };
  const [expires, setExpires] = useState("");
  const today = useMemo(() => readerToday(), []);

  const r = useMemo(() => {
    if (!DATE_RE.test(expires)) return null;
    try {
      return i751FilingWindow({ cardExpires: expires, today });
    } catch {
      return null;
    }
  }, [expires, today]);
  const lastWeekday = r ? weekdayName(r.lastDay) : null;

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={ids.expires}>Card expires</Label>{" "}
          <DateInput id={ids.expires} value={expires} onChange={(e) => setExpires(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
          <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
            The date under &ldquo;Card expires&rdquo; on the two-year green card: two years after &ldquo;Resident since.&rdquo;
          </p>
        </div>
      </div>{" "}
      <DateRuler
        className="mt-6"
        remind="I-751"
        from={r ? r.opens : null}
        to={r ? r.lastDay : null}
        fromLabel="Window opens"
        toLabel="Last day to file"
        today={today}
        leftWord="left to file"
        inclusive
        emptyHint="Enter the date the card expires"
      />{" "}
      <div aria-live="polite">
        {r ? (
          <p className="mt-4 text-base leading-relaxed">
            <KeepWhole>{"File the I-751 from "}</KeepWhole>
            <b className="font-bold">{dated(r.opens)}</b> to <b className="font-bold">{dated(r.lastDay)}</b>, the day before the card expires
            <KeepWhole>
              {r.stage === "early"
                ? `. The window hasn't opened yet. A joint petition has to arrive inside these ${I751_FILING_WINDOW_DAYS} days.`
                : r.stage === "open"
                  ? `. The window is open now.`
                  : `. The window has closed. A late petition needs a written explanation, and USCIS excuses it only for good cause.`}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      {r && (lastWeekday === "Saturday" || lastWeekday === "Sunday") ? (
        <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />{" "}
          <KeepWhole>{`The last day is a ${lastWeekday}. USCIS counts a petition as filed the day it arrives, so send it in time to arrive before the weekend.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <div className="mt-4">
        <RuleNotes
          items={I751_RULES}
        />
      </div>
    </div>
  );
}
