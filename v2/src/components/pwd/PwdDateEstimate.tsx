"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useEffect, useId, useRef, useState } from "react";

import { ExpectedSign, stageFill } from "@/components/data/ExpectedSign";
import { DateInput } from "@/components/forms/DateInput";
import { CaseFinder } from "@/components/tools/CaseFinder";
import { DateRuler } from "@/components/tools/DateRuler";
import { Label } from "@/components/ui/label";
import { formatInt } from "@/lib/format";
import { estimatePwdDay } from "@/lib/perm";
import { pwdTestedLine, type PwdDayData } from "@/lib/pwdDay";
import { easternDay } from "@/lib/time";
import { expectedStage, pwdExpected } from "@convex/lib/expectedStage";
import { longDate, monthYear, weekdayName } from "@convex/lib/months";
import { useShareFilingMonth } from "@/components/queue/PickedFilingMonth";
import { NextTool } from "@/components/tools/NextTool";

/** Where the page's month alert sits, for the estimate's next step. */
export const WAGE_ALERT_ID = "wage-alert";

/** This estimate is the wage request's, so its finder looks through wage requests alone. */
const WAGE_REQUESTS = ["pwd"] as const;

/**
 * When might a wage request filed on a given day be decided? The same
 * estimate the case page gives a P- number (estimatePwdDay: the PERM requests
 * still in process filed before it, over DOL's measured pace a working day),
 * for someone who knows the day it was filed and not its number. Nothing is
 * sent anywhere: the queue is in the page.
 */
export function PwdDateEstimate({
  data,
  filedByDay = [],
}: {
  data: PwdDayData;
  /** Every request filed each day (our check's document), for "N of that day's requests are decided". */
  filedByDay?: readonly (readonly [string, number])[];
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [filed, setFiled] = useState("");
  // A link can carry the day (?filed=2026-08-20), so a reply in a group opens straight on its answer. Read after the
  // first render, never on the server: the page is cached and the same for everyone.
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get("filed") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    setFiled(day);
    root.current?.scrollIntoView({ block: "start" });
  }, []);
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(filed);
  // Read only once a day is picked: the page is cached, and a day computed in
  // the first render could differ between the server and the reader.
  const today = ok ? easternDay() : "";
  const future = ok && filed > today;
  useShareFilingMonth(ok && !future ? filed.slice(0, 7) : null);
  const est = ok && !future ? estimatePwdDay({ filingDate: filed, today, queue: data.queue, measuredRange: data.measuredRange }) : null;
  const dated = est && est.kind === "estimate" ? est : null;
  const expected = dated && pwdExpected(dated);
  const stage = expectedStage(expected, today);
  // That day's requests: how many were filed and how many DOL has finished.
  const sameDay = ok ? filedByDay.find(([d]) => d === filed)?.[1] ?? null : null;
  const waitingThatDay = ok ? data.queue.byDay.find(([d]) => d === filed)?.[1] ?? 0 : 0;
  const decidedThatDay = sameDay !== null ? Math.max(0, sameDay - waitingThatDay) : null;
  // None of that day's requests is still in process, so there's nothing left to estimate.
  const finished = Boolean(dated?.passed && sameDay && waitingThatDay === 0);

  return (
    <div ref={root} className="scroll-mt-24">
      <Label htmlFor={id}>The day the wage request was filed</Label>{" "}
      <DateInput id={id} value={filed} onChange={(e) => setFiled(e.target.value)} className="mt-1.5 max-w-xs" />{" "}
      {/* No number: the employer's name and the day above find the request itself, with DOL's status for it. */}
      <CaseFinder className="mt-5" programs={WAGE_REQUESTS} day={ok ? filed : ""} onDay={setFiled} source="pwd-day-estimate" />{" "}
      <div aria-live="polite" className="mt-5">
        {future ? (
          <p className="text-base text-soft">That day hasn&apos;t come yet. Pick the day it was filed.</p>
        ) : est && est.kind === "refused" ? (
          <p className="text-base text-soft">{est.detail} The estimate comes back with the next check.</p>
        ) : dated ? (
          <>
            <p className="font-heading text-3xl font-bold leading-tight">
              {finished ? "That day's requests are all decided" : dated.passed ? "DOL has reached that day" : `Around ${weekdayName(dated.date)}, ${longDate(dated.date)}`}
            </p>{" "}
            {finished ? null : <ExpectedSign w={dated.passed ? null : expected} stage={stage} today={today} className="mt-2" />}{" "}
            <p className="mt-2 text-base text-soft">
              {finished
                ? "Yours should be too. Find it above by the employer's name, or ask whoever filed it for the determination."
                : dated.passed
                  ? "DOL has decided most of the requests filed around that day. One still waiting may have an RFI or another review."
                  : `Most likely between ${longDate(dated.earliest)} and ${longDate(dated.latest)}. ${formatInt(dated.requestsAhead)} requests filed before it are still waiting, and DOL finishes about ${formatInt(Math.round(dated.pace))} a working day.`}
            </p>{" "}
            {sameDay !== null && sameDay > 0 && decidedThatDay !== null ? (
              <p className="mt-2 text-base">
                {finished
                  ? `DOL finished all ${formatInt(sameDay)} requests filed that day.`
                  : `${formatInt(decidedThatDay)} of the ${formatInt(sameDay)} requests filed that day are decided.`}
              </p>
            ) : null}{" "}
            {/* Counting down to a date makes sense only while DOL hasn't passed the day. */}
            {dated.passed ? null : (
              <>
                <DateRuler
                  className="mt-5"
                  from={filed}
                  to={dated.date}
                  fromLabel="Filed"
                  toLabel="Estimate"
                  today={today}
                  leftWord="to go"
                  leftFill={stageFill(stage)}
                  emptyHint="Pick the day it was filed"
                  // The ruler ends at the estimate, so only the earliest date sits on it; the latest is in the sentence above.
                  marks={[{ at: dated.earliest, label: "Earliest" }]}
                />
                {/* The month is already carried into the alert lower down, so it asks only for the email. */}
                <NextTool href={`#${WAGE_ALERT_ID}`}>{`Email me when DOL reaches ${monthYear(filed.slice(0, 7))}`}</NextTool>
              </>
            )}
          </>
        ) : (
          <DateRuler from={null} to={null} fromLabel="Filed" toLabel="Estimate" emptyHint="Pick the day it was filed" />
        )}
      </div>{" "}
      {data.tested ? (
        <p className="mt-4 text-base leading-relaxed text-soft">
          {pwdTestedLine(data.tested)}{" "}
          <IntentLink href="/estimate-scorecard" className="link">
            How we check
          </IntentLink>
        </p>
      ) : null}{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        It&apos;s an estimate from DOL&apos;s recent pace. It isn&apos;t a promise. Have the number?{" "}
        <IntentLink href="/perm-case-status" className="link">
          Check the request itself
        </IntentLink>
        .
      </p>
    </div>
  );
}
