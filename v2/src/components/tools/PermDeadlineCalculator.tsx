"use client";

/**
 * PERM deadline calculator.
 *
 * The one tool here that is not a forecast. Everything on the other two pages
 * is a prediction over DOL's queue and is wrong by some margin every time;
 * these dates are 20 CFR 656 arithmetic, and a wrong one is a bug rather than
 * a miss.
 *
 * It runs the same functions the tracker itself runs. This directory is the
 * single source of truth for PERM date math precisely so a public calculator
 * and a paying user's case can never drift apart.
 */

import { useId, useMemo, useState } from "react";
import {
  ArrowSquareOutIcon,
  CalendarCheckIcon,
  CalendarPlusIcon, PrinterIcon,
  CopyIcon,
  InfoIcon,
  WarningIcon,
} from "@phosphor-icons/react";

import { NO_SUNDAY_PAPER_LABEL, NO_SUNDAY_PAPER_RULE } from "@/lib/perm";
import {
  SHUTDOWN_ANNOUNCED,
  SHUTDOWN_QUOTE,
  SHUTDOWN_SOURCE_URL,
} from "@/lib/permShutdown2025";
import { formatAsOf } from "@/lib/dolFormat";
import { analytics } from "@/lib/analytics";
import { deadlinesIcs, deadlinesText, downloadIcs, icsStamp } from "@/lib/deadlineExport";
import { cleanCarried } from "@/lib/carriedCase";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { permDeadlines, type PermDeadlines } from "@/lib/permDeadlines";
import { DateInput } from "@/components/forms/DateInput";
import { DeadlineWindowDiagram } from "./DeadlineWindowDiagram";
import { DateRuler, type RulerMark } from "./DateRuler";
import { ExampleLine } from "./ExampleLine";
import { SaveDatesAsCase } from "./SaveDatesAsCase";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { shortDayOf } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

export interface PermDeadlineCalculatorProps {
  className?: string;
  /** What saving the dates as a case brings (savedCaseReminders). */
  offer?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The dates the line is drawn from before the reader types their own; every other date on it comes from the rules. */
const EXAMPLE = { pwdDate: "2026-01-15", firstRecruitment: "2026-02-01", lastRecruitment: "2026-03-01" };

/** The deadlines as one dated line: from the wage determination to the day the filing window closes (the last date
 *  until recruitment gives one), each one between ticked and named. A date past the close is in the list below. */
function DeadlineLine({ pwdDate, rows }: { pwdDate: string; rows: PermDeadlines["rows"] }) {
  const end = rows.find((r) => r.short === "Window closes") ?? rows[rows.length - 1]!;
  const marks: RulerMark[] = rows.filter((r) => r !== end).map((r) => ({ at: r.date, label: r.short, tone: r.short === "File from" ? "good" : "ink" }));
  return (
    <DateRuler className="mt-4" from={pwdDate} to={end.date} fromLabel="Wage decided" toLabel={end.short} marks={marks} emptyHint="No dates to draw" />
  );
}

export function PermDeadlineCalculator({ className, offer }: PermDeadlineCalculatorProps) {
  const pwdId = useId();
  const recruitId = useId();
  const lastRecruitId = useId();

  const [pwdDate, setPwdDate] = useState("");
  const [firstRecruitment, setFirstRecruitment] = useState("");
  const [lastRecruitment, setLastRecruitment] = useState("");
  // A rural area with no Sunday newspaper: the ads may then run on any day (lib/perm/recruitment/adChoices.ts).
  const [noSundayPaper, setNoSundayPaper] = useState(false);
  const noSundayId = useId();
  // Which dates the last copy was of, so "Copied" never describes older dates.
  const [copied, setCopied] = useState<{ key: string; ok: boolean; text: string } | null>(null);
  const inputKey = `${pwdDate}|${firstRecruitment}|${lastRecruitment}|${noSundayPaper}`;

  const result = useMemo(
    () => permDeadlines({ pwdDate, firstRecruitment, lastRecruitment, noSundayPaper }),
    [pwdDate, firstRecruitment, lastRecruitment, noSundayPaper],
  );

  const example = useMemo(() => permDeadlines(EXAMPLE)!, []);
  const theirs = result !== null && result.rows.length > 0;

  // FOR FIRMS THAT KEEP CASES ELSEWHERE (plain Salesforce, a spreadsheet),
  // where someone works these dates out by hand and types them in: the dates
  // leave the page as text to paste, or as a calendar file (src/lib/deadlineExport.ts).
  const exportInputs = {
    pwdDate,
    firstRecruitment: DATE_RE.test(firstRecruitment) ? firstRecruitment : undefined,
    lastRecruitment: DATE_RE.test(lastRecruitment) ? lastRecruitment : undefined,
  };
  async function copyDates() {
    if (!result) return;
    const text = deadlinesText(result.rows, exportInputs, result.warnings, new Date().toLocaleDateString("en-CA"));
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // No clipboard (an older browser, a refused permission): the text is
      // shown below to select by hand instead.
    }
    setCopied({ key: inputKey, ok, text });
    analytics.capture("deadline_calculator_export", { kind: "copy", ok, dates: result.rows.length });
  }
  function downloadCalendar() {
    if (!result) return;
    const ics = deadlinesIcs(result.rows, exportInputs, icsStamp());
    downloadIcs(ics, "perm-deadlines.ics");
    analytics.capture("deadline_calculator_export", { kind: "calendar", dates: result.rows.length });
  }
  const copyState = copied && copied.key === inputKey ? copied : null;
  // What "Save as a case" carries into the app: the entered dates, cleaned
  // the same way the app reads them back.
  const carried = cleanCarried({ pwd: pwdDate, first: firstRecruitment, last: lastRecruitment });

  return (
    <div className={cn("object", className)}>
      <div className="grid grid-cols-1 border-b-2 border-border [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div data-answer className="p-6 sm:p-8 lg:col-start-2 lg:row-start-1 lg:border-l-2 lg:border-border">
        {/* data-embed-hide: the embed's own title bar already says this. */}
        <div data-embed-hide className="flex items-center gap-3">
          <CalendarCheckIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />{" "}
          <h2 className={SECTION_TITLE}>
            Your PERM deadlines
          </h2>
        </div>{" "}
        {theirs ? (
          <p className="mt-2 text-base leading-relaxed text-soft">From your dates.</p>
        ) : (
          <ExampleLine className="mt-2">{`a wage decided ${shortDayOf(EXAMPLE.pwdDate)} and recruitment from ${shortDayOf(EXAMPLE.firstRecruitment)} to ${shortDayOf(EXAMPLE.lastRecruitment)}. Enter your prevailing wage determination date and this becomes yours.`}</ExampleLine>
        )}{" "}
        <DeadlineLine pwdDate={theirs ? pwdDate : EXAMPLE.pwdDate} rows={theirs ? result.rows : example.rows} />
      </div>{" "}

      <div className="border-t-2 border-border p-6 sm:p-8 lg:col-start-1 lg:row-start-1 lg:border-t-0">
        <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={pwdId} className="text-sm font-bold">
              Prevailing wage determination date
            </Label>
            {/* The shared DateInput, not a raw <input type="date">. It carries
                min-w-0 on the control and its wrapper, which is what stops a
                date field overflowing its grid track on iOS, where the
                intrinsic width is wider than on Blink. */}
            <DateInput
              id={pwdId}
              value={pwdDate}
              onChange={(e) => setPwdDate(e.target.value)}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor={recruitId} className="text-sm font-bold">
              First recruitment step{" "}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            {/* The shared DateInput, not a raw <input type="date">. It carries
                min-w-0 on the control and its wrapper, which is what stops a
                date field overflowing its grid track on iOS, where the
                intrinsic width is wider than on Blink. */}
            <DateInput
              id={recruitId}
              value={firstRecruitment}
              onChange={(e) => setFirstRecruitment(e.target.value)}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor={lastRecruitId} className="text-sm font-bold">
              Last recruitment step{" "}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            {/* The shared DateInput, not a raw <input type="date">. It carries
                min-w-0 on the control and its wrapper, which is what stops a
                date field overflowing its grid track on iOS, where the
                intrinsic width is wider than on Blink. */}
            <DateInput
              id={lastRecruitId}
              value={lastRecruitment}
              onChange={(e) => setLastRecruitment(e.target.value)}
              className="mt-2"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Needed for the date the filing window opens. Use the last day of the job order, the newspaper ads and
              the notice. An extra step counts from the day it began. Leave out the last one to begin.
            </p>
          </div>
          <div className="flex items-start gap-3 sm:col-span-2">
            <Checkbox
              id={noSundayId}
              checked={noSundayPaper}
              onCheckedChange={(checked) => setNoSundayPaper(checked === true)}
              aria-describedby={`${noSundayId}-rule`}
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label htmlFor={noSundayId} className="cursor-pointer text-sm font-bold leading-snug">
                {NO_SUNDAY_PAPER_LABEL}
              </Label>{" "}
              <p id={`${noSundayId}-rule`} className="text-sm text-muted-foreground">
                {NO_SUNDAY_PAPER_RULE}
              </p>
            </div>
          </div>
        </div>
      </div>
      </div>{" "}

      {result && result.warnings.length > 0 ? (
        // Warnings sit ABOVE the dates: a date computed from suspect input
        // must not read as more authoritative than the doubt about the input.
        <div
          className="border-b-2 border-border bg-tint p-6 sm:p-8"
          role="alert"
        >
          {result.warnings.map((w) => (
            <div key={w} className="flex items-start gap-3 [&+&]:mt-4">
              <WarningIcon
                className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
                aria-hidden="true"
              />{" "}
              <p className="text-base font-bold leading-relaxed">{w}</p>
            </div>
          ))}
        </div>
      ) : null}{" "}

      {result && result.shutdownRecruitmentEnd ? (
        // Under the warnings, above the dates. It qualifies a date this tool
        // prints, so a reader has to meet it before the date, but it is a
        // citation rather than an alarm and it is not styled as one.
        <div className="border-b-2 border-border bg-muted p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <InfoIcon
              className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
              aria-hidden="true"
            />{" "}
            <div>
              <p className="font-heading text-lg font-bold leading-tight">
                This recruitment expired during the 2025 shutdown, and DOL took
                filings on it anyway
              </p>{" "}
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                Recruitment from this date stops supporting a filing on{" "}
                {formatAsOf(result.shutdownRecruitmentEnd)}. DOL shut down on 1 October 2025 and FLAG was
                offline for 33 days. On 5 November 2025 it said, for recruitment or a wage determination that
                expired between 1 October and 2 November 2025:
              </p>{" "}
              {/* A framed excerpt rather than a single lime rule down one
                  side. The methodology page already uses that treatment for
                  its list of refusals, and giving a QUOTATION the identical
                  one makes an assertion and a citation look like one thing.
                  This is a pasted fragment of someone else's document, so it
                  gets the system's own bordered surface and the quote marks
                  carry the rest. */}
              <blockquote className="hang-quote mt-3 bg-tint p-4 text-base leading-relaxed border-2 border-border">
                &ldquo;{SHUTDOWN_QUOTE}&rdquo;
                <cite className="mt-2 block text-sm font-bold not-italic text-muted-foreground">
                  Office of Foreign Labor Certification, {formatAsOf(SHUTDOWN_ANNOUNCED)}
                </cite>
              </blockquote>{" "}
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                FLAG shows a warning on such a filing and accepts it, and a denial on those grounds can go back
                to the Certifying Officer. The dates below still follow 20 CFR 656, and the exception covers only that
                33-day window.
              </p>{" "}
              <a
                href={SHUTDOWN_SOURCE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="link mt-3 inline-flex min-h-[44px] items-center gap-1 text-sm"
              >
                DOL&apos;s announcement
                <ArrowSquareOutIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      ) : null}{" "}

      {result && result.diagram && DATE_RE.test(pwdDate) ? (
        <PhonePart title="How the windows overlap" shutOn="both" className="border-b-2 border-border px-6 sm:px-8">
          <div className="pb-6 sm:pb-8">
            <DeadlineWindowDiagram
              pwdDate={pwdDate}
              pwdExpiration={result.diagram.pwdExpiration}
              firstRecruitment={DATE_RE.test(firstRecruitment) ? firstRecruitment : undefined}
              lastRecruitment={DATE_RE.test(lastRecruitment) ? lastRecruitment : undefined}
              windowOpens={result.diagram.windowOpens}
              windowCloses={result.diagram.windowCloses}
              isPwdLimited={result.diagram.isPwdLimited}
            />
          </div>
        </PhonePart>
      ) : null}{" "}

      {result && result.rows.length > 0 ? (
        <div className="divide-y divide-border">
          {result.rows.map((row) => (
            <div key={row.label} className="p-6 sm:p-8">
              <p className="text-sm font-bold text-muted-foreground">
                {keepWhole(row.label)}
              </p>{" "}
              <p className="mt-2 font-heading text-2xl font-bold leading-none sm:text-3xl">
                {formatAsOf(row.date)}
              </p>{" "}
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{row.detail}</p>
            </div>
          ))}
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={copyDates}>
                <CopyIcon aria-hidden="true" />
                Copy all dates
              </Button>{" "}
              <Button
                type="button"
                variant="outline"
                onClick={downloadCalendar}
                disabled={result.warnings.length > 0}
                aria-describedby={result.warnings.length > 0 ? `${pwdId}-cal-note` : undefined}
              >
                <CalendarPlusIcon aria-hidden="true" />
                Add to calendar
              </Button>{" "}
              <Button type="button" variant="outline" onClick={() => window.print()} className="print:hidden">
                <PrinterIcon aria-hidden="true" />
                Print or save as PDF
              </Button>
            </div>{" "}
            <p className="mt-3 text-sm text-muted-foreground" role="status">
              {copyState?.ok
                ? `Copied ${result.rows.length} ${result.rows.length === 1 ? "date" : "dates"}, ready to paste.`
                : copyState
                  ? "This browser didn't allow copying. Select the text below and copy it."
                  : result.warnings.length > 0
                    ? ""
                    : "The calendar file works in Outlook, Google and Apple Calendar, with a reminder a week before each date."}
            </p>{" "}
            {result.warnings.length > 0 ? (
              <p id={`${pwdId}-cal-note`} className="mt-1 text-sm text-muted-foreground">
                Fix the dates flagged above to add them to a calendar. A copy carries the warning with it.
              </p>
            ) : null}{" "}
            {copyState && !copyState.ok ? (
              <textarea
                readOnly
                value={copyState.text}
                aria-label="Your PERM deadlines as text"
                className="mt-3 h-48 w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base"
                onFocus={(e) => e.currentTarget.select()}
              />
            ) : null}
          </div>
        </div>
      ) : null}{" "}

      {result && carried ? <SaveDatesAsCase dates={carried} headingId={`${pwdId}-save`} offer={offer} /> : null}

      <div className="border-t-2 border-border bg-muted p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <WarningIcon
            className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-base leading-relaxed text-muted-foreground">
            This works out the standard windows and isn’t legal advice.
            Professional roles need three additional recruitment steps beyond
            the ones listed here, and supervised recruitment runs on a different
            set of rules entirely.
          </p>
        </div>
      </div>
    </div>
  );
}
