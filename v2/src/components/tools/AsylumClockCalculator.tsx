"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { AsylumCourtClockNote } from "@/components/cases/detail/AsylumCourtClockNote";
import { CourtCountNote } from "@/components/tools/CourtCountNote";
import { CourtHearingsInput, blankHearing, type CourtDays } from "@/components/tools/CourtHearingsInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ASYLUM_RULES, COURT_ANNUAL_FEE, annualFeeDue, asylumClock, renewFrom } from "@/lib/asylumClock";
import {
  ANNUAL_FEE_DUE_LEAD,
  ANNUAL_FEE_DUE_TAIL,
  ASYLUM_CLOCK_NOTES,
  RESTARTS,
  USCIS_CLOCK,
  clockMarks,
  datedDay,
  renewalWords,
  runningLines,
  stoppedWords,
  type DayLine,
} from "@/lib/asylumClockWords";
import { shortDayOf } from "@convex/lib/months";
import { asylumCourtClock } from "@/lib/asylumCourtClock";
import { readerToday } from "@/lib/readerToday";
import { asylumCourtProblems } from "@convex/lib/asylumCourt";

/**
 * The asylum work permit clock: when Form I-765 may be filed and a card issued. The rules and their sources are in
 * src/lib/asylumClock.ts, and a court case's count from its hearings in asylumCourtClock.ts; this file asks where the application was filed, when, and what the clock says, and draws it.
 * Nothing typed here leaves the reader's browser.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INPUT =
  "mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const WHERE = [
  { value: "uscis", label: "With USCIS (an asylum office)" },
  { value: "court", label: "In immigration court" },
] as const;

const READING = [
  { value: "count", label: "Count from the filing date" },
  // A case filed with USCIS has hearings too once it's referred to court.
  { value: "hearings", label: "Count from my court hearings" },
  { value: "running", label: "Running, at a number of days" },
  { value: "stopped", label: "Stopped, at a number of days" },
] as const;

const RECOMMENDED = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
] as const;

/**
 * The clock the ruler draws before anything is typed: filed on a fixed day, never stopped, read a month later. The
 * days are fixed so the page reads the same tomorrow, and the same rules as the form work them out.
 */
const EXAMPLE = { filedOn: "2026-03-02", today: "2026-04-01" };

const exampleClock = () => clockMarks(EXAMPLE.filedOn, asylumClock(EXAMPLE), EXAMPLE.today);

type Where = (typeof WHERE)[number]["value"];
type Reading = (typeof READING)[number]["value"];

/** One sentence, its day in bold. */
function Sentence({ line }: { line: DayLine }) {
  return (
    <>
      <KeepWhole>{line.lead}</KeepWhole>
      {line.day ? <b className="font-bold">{datedDay(line.day)}</b> : null}
      {line.tail ? <KeepWhole>{line.tail}</KeepWhole> : null}
    </>
  );
}

function Renewal({ words: { head, body } }: { words: { head: string | null; body: string } }) {
  return (
    <p className="mt-3 text-base leading-relaxed">
      {head ? (
        <>
          <b className="font-bold">
            <KeepWhole>{head}</KeepWhole>
          </b>{" "}
        </>
      ) : null}
      <KeepWhole>{body}</KeepWhole>
    </p>
  );
}

export function AsylumClockCalculator() {
  const ids = { filed: useId(), filedHint: useId(), days: useId(), ends: useId(), endsHint: useId() };
  const [where, setWhere] = useState<Where>("uscis");
  const [filed, setFiled] = useState("");
  const [reading, setReading] = useState<Reading>("count");
  const [cardEnds, setCardEnds] = useState("");
  const [daysText, setDaysText] = useState("");
  const [recommended, setRecommended] = useState<"no" | "yes">("no");
  const [court, setCourt] = useState<CourtDays>(() => ({ hearings: [blankHearing()], decidedOn: "", remandedOn: "" }));
  const today = useMemo(() => readerToday(), []);
  const example = useMemo(() => exampleClock(), []);
  const showExample = !filed && daysText === "" && reading === "count";
  const byHearings = reading === "hearings";
  const inCourt = where === "court" || byHearings;

  const typed = daysText.trim() === "" ? null : Number(daysText);
  // The count from the hearings, and what's wrong with the days typed for it.
  const problem =
    byHearings && DATE_RE.test(filed)
      ? asylumCourtProblems({ i589FilingDate: filed, asylumJudgeDecisionDate: court.decidedOn, asylumRemandDate: court.remandedOn }, today)[0]?.message ?? null
      : null;
  // With no hearing and no decision there's nothing to count from: a full count would read as a clock nothing stopped.
  const heard = court.hearings.some((h) => DATE_RE.test(h.date)) || DATE_RE.test(court.decidedOn);
  const courtClock = useMemo(
    () =>
      byHearings && heard && !problem && DATE_RE.test(filed)
        ? asylumCourtClock({
            filedOn: filed,
            today,
            hearings: court.hearings.filter((h) => DATE_RE.test(h.date)),
            decidedOn: court.decidedOn,
            remandedOn: court.remandedOn,
          })
        : null,
    [byHearings, heard, problem, filed, today, court],
  );
  const r = useMemo(() => {
    if (!DATE_RE.test(filed)) return null;
    if (courtClock) return courtClock.state === "counted" ? courtClock.clock : null;
    if (problem || byHearings) return null;
    if ((reading === "running" || reading === "stopped") && typed === null) return null;
    return asylumClock({
      filedOn: filed,
      today,
      daysSoFar: reading === "running" ? typed : null,
      stoppedAt: reading === "stopped" ? typed : null,
      recommendedApproval: where === "uscis" && recommended === "yes",
    });
  }, [filed, reading, typed, today, where, recommended, courtClock, problem, byHearings]);
  const ok = r && !r.error ? r : null;
  const feeDue = ok ? annualFeeDue(filed, today) : null;
  const renewal = DATE_RE.test(cardEnds) ? renewFrom(cardEnds) : null;
  const error = problem ?? r?.error;
  const { applyOn, cardOn } = ok ? clockMarks(filed, ok, today) : { applyOn: null, cardOn: null };
  const noDayYet = !DATE_RE.test(filed)
    ? "Enter your filing date"
    : error
      ? "Check the days above"
      : courtClock?.state === "missing"
        ? "Add each hearing's code"
        : ok?.daysToCard === 0
          ? `The ${ASYLUM_RULES.cardAfterDays} days have run`
          : ok || courtClock
            ? "No day while the clock is stopped"
            : "Enter the days on the clock";

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <ChoiceRow
          label="Where you first filed your asylum application"
          labelClassName="block text-sm font-semibold leading-none"
          className="sm:col-span-2"
          options={WHERE}
          value={where}
          onChange={setWhere}
        />{" "}
        <div>
          <Label htmlFor={ids.filed}>Filing date</Label>{" "}
          <DateInput id={ids.filed} value={filed} onChange={(e) => setFiled(e.target.value)} aria-describedby={ids.filedHint} className="mt-1.5" />{" "}
          <p id={ids.filedHint} data-card-hide className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {where === "uscis"
                ? "The day USCIS received your complete Form I-589, on its receipt notice."
                : "The day you filed your complete Form I-589 with the court, or lodged it at the window or by mail."}
            </KeepWhole>
          </p>
        </div>{" "}
        {where === "uscis" && !byHearings ? (
          <ChoiceRow
            label="Did USCIS send a recommended approval?"
            labelClassName="block text-sm font-semibold leading-none"
            options={RECOMMENDED}
            value={recommended}
            onChange={setRecommended}
          />
        ) : null}{" "}
        <ChoiceRow
          label="What your clock says"
          labelClassName="block text-sm font-semibold leading-none"
          className="sm:col-span-2"
          options={READING}
          value={reading}
          onChange={setReading}
        />{" "}
        {reading === "running" || reading === "stopped" ? (
          <div>
            <Label htmlFor={ids.days}>Days on the clock</Label>{" "}
            <input
              id={ids.days}
              type="number"
              inputMode="numeric"
              min={0}
              value={daysText}
              onChange={(e) => setDaysText(e.target.value)}
              className={INPUT}
            />
          </div>
        ) : null}{" "}
        {byHearings ? (
          <div className="sm:col-span-2">
            <CourtHearingsInput value={court} onChange={setCourt} today={today} idBase={ids.days} />
          </div>
        ) : null}
      </div>{" "}
      {/* data-card-hide: left off the social card, so its frame reaches the dates the tool draws. */}
      {inCourt ? null : (
        <p data-card-hide className="mt-4 text-sm leading-relaxed text-muted-foreground">
          <KeepWhole>{USCIS_CLOCK}</KeepWhole>
        </p>
      )}{" "}
      {error ? (
        <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      ) : null}{" "}
      {showExample ? (
        <p data-card-hide className="mt-6 text-base leading-relaxed text-soft">
          <KeepWhole>{`For example: a complete application received ${shortDayOf(EXAMPLE.filedOn)} and a clock that never stopped. You could file Form I-765 from ${datedDay(example.applyOn!)}, and USCIS could issue the card from ${datedDay(example.cardOn!)}. This holds only if nothing stops the clock. Enter your filing date and this becomes yours.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <DateRuler
        className={showExample ? "mt-3" : "mt-6"}
        remind="Asylum work permit"
        from={showExample ? EXAMPLE.filedOn : ok ? filed : null}
        to={showExample ? example.cardOn : cardOn}
        fromLabel="Filed"
        toLabel="A card can be issued from"
        // The example has no today: nothing on it counts down.
        today={showExample ? undefined : today}
        leftWord="to go"
        marks={(showExample ? example.applyOn : applyOn) ? [{ at: (showExample ? example.applyOn : applyOn)!, label: "File the I-765 from", tone: "good" as const }] : []}
        emptyHint={noDayYet}
      />{" "}
      <div aria-live="polite">
        {courtClock ? <AsylumCourtClockNote clock={courtClock} className="mt-4" onCalculator /> : null}{" "}
        {!courtClock && ok?.running ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            <p>
              {runningLines(ok, today)[0].map((l) => (
                <Sentence key={l.lead} line={l} />
              ))}
            </p>{" "}
            <p>
              <Sentence line={runningLines(ok, today)[1]} />
            </p>
          </div>
        ) : null}{" "}
        {!courtClock && ok && !ok.running ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            <p>
              <KeepWhole>{stoppedWords(ok)}</KeepWhole>
            </p>{" "}
            <p className="text-soft">{RESTARTS[where]}</p>
          </div>
        ) : null}
      </div>{" "}
      {inCourt ? <CourtCountNote remanded={byHearings && court.remandedOn !== ""} className="mt-3 text-sm leading-relaxed text-muted-foreground" /> : null}{" "}
      {ok && feeDue ? (
        <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />{" "}
          {inCourt ? (
            <span>
              <KeepWhole>{COURT_ANNUAL_FEE}</KeepWhole>
            </span>
          ) : (
            <span>
              <KeepWhole>{ANNUAL_FEE_DUE_LEAD}</KeepWhole>
              <b className="font-bold">{datedDay(feeDue)}</b>
              <KeepWhole>{ANNUAL_FEE_DUE_TAIL}</KeepWhole>
            </span>
          )}
        </p>
      ) : null}{" "}
      <div className="mt-6 border-t-2 border-border pt-5">
        <div className="max-w-sm">
          <Label htmlFor={ids.ends}>Work permit&apos;s end date, if you have one</Label>{" "}
          <DateInput id={ids.ends} value={cardEnds} onChange={(e) => setCardEnds(e.target.value)} aria-describedby={ids.endsHint} className="mt-1.5" />{" "}
          <p id={ids.endsHint} data-card-hide className="mt-1 text-sm text-muted-foreground">
            The date printed on the card
          </p>
        </div>{" "}
        <div aria-live="polite">
          {renewal ? <Renewal words={renewalWords(cardEnds, renewal, today)} /> : null}
        </div>
      </div>{" "}
      <div className="mt-4">
        <RuleNotes items={[...ASYLUM_CLOCK_NOTES]} />
      </div>
    </div>
  );
}
