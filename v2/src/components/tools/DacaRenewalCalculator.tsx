"use client";

import { useId, useMemo, useState } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { readerToday } from "@/lib/readerToday";
import { dacaRenewalLines, dacaRenewalWindow } from "@convex/lib/daca";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * When to file a DACA renewal, from the day the reader's DACA ends: the window USCIS recommends (convex/lib/daca.ts,
 * the same rule the DACA road reads), drawn as a ruler, and the road's own sentences for where the reader stands
 * today. Nothing typed here leaves the reader's browser.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;

export function DacaRenewalCalculator() {
  const ids = { ends: useId(), hint: useId() };
  const [ends, setEnds] = useState("");
  const today = useMemo(() => readerToday(), []);
  const facts = DATE_RE.test(ends) ? { dacaExpirationDate: ends } : null;
  const w = facts ? dacaRenewalWindow(facts, today) : null;
  const lines = facts ? dacaRenewalLines(facts, today, dated) : [];

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={ids.ends}>The day your DACA ends</Label>{" "}
          <DateInput id={ids.ends} value={ends} onChange={(e) => setEnds(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
          <p id={ids.hint} data-card-hide className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>{"The expiration date on your current Form I-797 DACA approval notice."}</KeepWhole>
          </p>
        </div>
      </div>{" "}
      <DateRuler
        className="mt-6"
        from={w?.opens ?? null}
        to={w?.closes ?? null}
        fromLabel="Recommended window opens"
        toLabel="File your renewal by"
        today={today}
        emptyHint="Enter the day your DACA ends"
      />{" "}
      <div aria-live="polite">
        {lines.length > 0 ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            {lines.map((line) => (
              <p key={line}>
                <KeepWhole>{line}</KeepWhole>
              </p>
            ))}
          </div>
        ) : null}
      </div>{" "}
      <p data-card-hide className="mt-4 text-sm leading-relaxed text-muted-foreground">
        <KeepWhole>
          {"USCIS recommends filing 120 to 150 days before your DACA ends. Nothing you type here leaves your browser."}
        </KeepWhole>
      </p>
    </div>
  );
}
