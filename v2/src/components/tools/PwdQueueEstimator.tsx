"use client";

/**
 * Prevailing wage determination queue estimator.
 *
 * The headline here is a COUNT, not a forecast, and that is the point. DOL
 * publishes how many PWD requests are still pending per month of receipt, so
 * "15,193 requests are ahead of yours" is a checkable fact rather than a
 * model. The wait that count implies needs a drain rate DOL does not publish,
 * and that stays blank until it can be measured from DOL's own figures over
 * time rather than filled in with something plausible.
 */

import { useShareFilingMonth } from "@/components/queue/PickedFilingMonth";
import { useCallback, useId, useMemo, useState } from "react";
import { ScalesIcon as Scale } from "@phosphor-icons/react";

import { estimatePwdDetermination, type PwdBacklogMonth } from "@/lib/perm";
import { formatInt } from "@/lib/format";
import type { PwdDayData } from "@/lib/pwdDay";
import { formatMonth } from "@/lib/dolFormat";
import { expectedStage, pwdExpected } from "@convex/lib/expectedStage";
import { longDate } from "@convex/lib/months";
import { PwdBacklogChart } from "@/components/tools/PwdBacklogChart";
import { Label } from "@/components/ui/label";
import { CaveatFold } from "@/components/ui/note";
import { cn } from "@/lib/utils";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ExpectedSign } from "@/components/data/ExpectedSign";
import { SplitBar } from "@/components/data/FigureVisual";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

export interface PwdQueueEstimatorProps {
  frontier: { oewsMonth: string | null; nonOewsMonth: string | null } | null;
  backlog: readonly PwdBacklogMonth[];
  asOf: string | null;
  clearancePerMonth: number | null;
  /** Where our own daily check of DOL's case status puts the line (src/lib/pwdLine.ts), which DOL's table trails. */
  measured?: { day: string; asOf: string } | null;
  /**
   * Our daily count of the requests in process, by filing day, and DOL's pace (getPwdDayData). With it the estimated
   * determination is the day rule's (estimatePwdDay), as on the case page and /pwd-cases; without it, or when it's
   * too old, DOL's month table at its clearance rate stands in.
   */
  dayData?: PwdDayData | null;
  /** The page's Eastern day when it rendered (easternDay), so the server's HTML and the browser agree. */
  today?: string | null;
  className?: string;
}

export function PwdQueueEstimator({
  frontier,
  backlog,
  asOf,
  clearancePerMonth,
  measured,
  dayData,
  today,
  className,
}: PwdQueueEstimatorProps) {
  const selectId = useId();

  // Options come from DOL's own backlog months plus a little headroom, rather
  // than a fixed range: the backlog is the only place a request can be.
  const options = useMemo(() => {
    const months = [...backlog.map((b) => b.receiptMonth)].sort().reverse();
    return months.map((m) => ({ value: m, label: formatMonth(m) || m }));
  }, [backlog]);

  const [month, setMonth] = useState<string>(
    () => options[0]?.value || "2026-01",
  );

  // The month the reader picks here (never the one the box opens on) carries into the alert under it.
  const [chosen, setChosen] = useState<string | null>(null);
  useShareFilingMonth(chosen);

  // A month picked before the page's script has loaded stays in the box, but
  // React doesn't read a select's value back when it takes the page over, so
  // the answer kept describing the first month while the box showed another,
  // and picking that month again changed nothing (the month
  // couldn't be changed at first, then it could). When the box first mounts,
  // take the month it already shows.
  const adoptShownMonth = useCallback((node: HTMLSelectElement | null) => {
    const shown = node ? node.value : "";
    if (!shown) return;
    setMonth((m) => (m === shown ? m : shown));
    if (shown !== node!.options[0]?.value) setChosen(shown);
  }, []);

  // THE WAGE-REQUEST ESTIMATE (D6, estimatePwdDetermination): a request filed in the middle of the month picked, or
  // today if that's still to come, dated by the day rule (the requests in process filed before it over DOL's pace a
  // working day); DOL's month table at its clearance rate only when our count is missing or stale. The table's own
  // counts head the card either way.
  const middle = `${month}-15`;
  const filedOn = today && middle > today ? today : middle;
  const { day: dated, table: estimate, fallbackMonth } = useMemo(
    () =>
      estimatePwdDetermination({
        filingDate: filedOn,
        today: today || "",
        day: dayData && today ? { queue: dayData.queue, measuredRange: dayData.measuredRange } : null,
        table: { frontierMonth: frontier ? frontier.oewsMonth : null, backlog, asOf: asOf || "", clearancePerMonth },
      }),
    [filedOn, today, dayData, frontier, backlog, asOf, clearancePerMonth],
  );

  if (backlog.length === 0 || !estimate) {
    return (
      <div className={cn("object p-6", className)}>
        <p className="text-base leading-relaxed">
          DOL&apos;s prevailing wage figures are being fetched. Until they land,{" "}
          <a
            href="https://flag.dol.gov/processingtimes"
            className="link"
            target="_blank"
            rel="noopener noreferrer"
          >
            DOL publishes them directly
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <div className={cn("object", className)}>
      <div className="border-b-2 border-border p-6 sm:p-8">
        {/* The icon sits beside the heading only. Wrapping the copy in
            the icon flex indented it 36px against the form below, which
            reads as the inputs sticking out to the left. */}
        <div className="flex items-center gap-3">
          <Scale className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <h2 className={SECTION_TITLE}>
            How long is the prevailing wage queue?
          </h2>
        </div>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"Pick the month DOL received your ETA-9141. The number of requests ahead of yours is DOL's own " +
              "published count."}
          </KeepWhole>
        </p>

        <div className="mt-6">
          <Label htmlFor={selectId} className="text-sm font-bold">
            Month DOL received your wage request
          </Label>
          <select
            ref={adoptShownMonth}
            id={selectId}
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setChosen(e.target.value);
            }}
            className={`mt-2 block w-full sm:max-w-xs ${FIELD_BOX}`}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Soft green, the colour the backlog chart gives the months ahead of
          yours (round 3, Oct 15 2026). */}
      <div className="border-b-2 border-border bg-soft-good p-6 sm:p-8">
        <p className="text-sm font-bold text-muted-foreground">
          {asOf ? `Requests ahead of yours, DOL's count of ${longDate(asOf)}` : "Requests ahead of yours"}
        </p>{" "}
        <p className="mt-2 font-heading text-4xl font-bold leading-none sm:text-5xl">
          {estimate.requestsAhead.toLocaleString("en-US")}
        </p>{" "}
        <SplitBar
          className="mt-3"
          parts={[
            { value: estimate.requestsAhead, tone: "wait" },
            { value: estimate.totalPending - estimate.requestsAhead, tone: "none" },
          ]}
          label={`${estimate.requestsAhead.toLocaleString("en-US")} of ${estimate.totalPending.toLocaleString("en-US")} pending requests are ahead of yours`}
        />{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Still pending from months before {formatMonth(month)}, out of{" "}
          {estimate.totalPending.toLocaleString("en-US")} pending in total.
          {estimate.requestsSameMonth > 0 ? (
            <>
              {" "}
              Another {estimate.requestsSameMonth.toLocaleString("en-US")} were
              received the same month; DOL doesn’t publish where a case sits
              within a month.
            </>
          ) : null}
        </p>
        {measured ? (
          <p className="mt-3 text-sm text-muted-foreground">
            By our check of DOL&apos;s case status on {longDate(measured.asOf)}, DOL is deciding
            requests filed {longDate(measured.day)}. The count above is DOL&apos;s own table.
          </p>
        ) : null}
        {frontier && frontier.oewsMonth ? (
          <p className="mt-3 text-sm text-muted-foreground">
            DOL&apos;s table says it&apos;s issuing determinations for requests received{" "}
            {formatMonth(frontier.oewsMonth)} where the wage comes from the OEWS
            survey
            {frontier.nonOewsMonth
              ? `, and ${formatMonth(frontier.nonOewsMonth)} where it doesn't`
              : ""}
            {asOf ? `, as of ${longDate(asOf) ?? asOf}` : ""}.
          </p>
        ) : null}
      </div>

      {/* The count above says how many. This says where they sit, which is the
          part that changes what someone expects: DOL has nearly cleared
          everything before March and then it jumps by an order of magnitude. */}
      <div className="border-b-2 border-border p-6 sm:p-8">
        <h3 className="font-heading text-lg font-bold">Where the backlog sits</h3>{" "}
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Every month DOL still has prevailing wage requests pending for, and how
          many.
        </p>
        <PwdBacklogChart
          backlog={backlog}
          selectedMonth={month}
          className="mt-6"
        />
      </div>

      {dated ? (
        <div className="border-b-2 border-border p-6 sm:p-8">
          <p className="text-sm font-bold text-muted-foreground">
            Estimated determination
          </p>{" "}
          <p className="mt-2 font-heading text-3xl font-bold leading-none sm:text-4xl">
            {dated.passed ? "DOL has reached that day" : `Around ${longDate(dated.date)}`}
          </p>{" "}
          <ExpectedSign w={dated.passed ? null : pwdExpected(dated)} stage={expectedStage(pwdExpected(dated), today || "")} today={today || ""} className="mt-3" />{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            {`For a request filed ${longDate(filedOn)}${filedOn === middle ? ", the middle of the month" : ""}: `}
            {dated.passed
              ? "DOL has decided most of the requests filed around that day. "
              : `most likely between ${longDate(dated.earliest)} and ${longDate(dated.latest)}. `}
            {`${formatInt(dated.requestsAhead)} filed before it were still waiting on ${longDate(dayData!.queue.asOf)}, by our check of DOL's case status, ` +
              `and DOL finishes about ${formatInt(Math.round(dated.pace))} a working day.`}
          </p>
        </div>
      ) : fallbackMonth ? (
        <div className="border-b-2 border-border p-6 sm:p-8">
          <p className="text-sm font-bold text-muted-foreground">
            Estimated determination
          </p>{" "}
          <p className="mt-2 font-heading text-3xl font-bold leading-none sm:text-4xl">
            {formatMonth(fallbackMonth)}
          </p>{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            At the {Math.round(clearancePerMonth || 0).toLocaleString("en-US")}{" "}
            requests a month DOL has been clearing. Our daily count, which dates a request by its day, isn&apos;t
            available right now, so this reads DOL&apos;s month table instead.
          </p>
        </div>
      ) : null}

      {/* The site's caveat fold: what the estimate can't say sits one tap away, under the figures. */}
      <div className="p-6 sm:p-8">
        <CaveatFold title="What this can’t tell you">
          <ul className="mt-3 space-y-2">
            {estimate.caveats.map((c) => (
              <li key={c} className="text-base leading-relaxed">
                {keepWhole(c)}{" "}
              </li>
            ))}
          </ul>
        </CaveatFold>
      </div>
    </div>
  );
}
