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
import { ANNUAL_FEE, ASYLUM_RULES, COURT_ANNUAL_FEE, FEE_PENALTIES_ON_HOLD, annualFeeDue, asylumClock, clockDays, renewFrom } from "@/lib/asylumClock";
import { asylumCourtClock } from "@/lib/asylumCourtClock";
import { readerToday } from "@/lib/readerToday";
import { daysBetween } from "@/lib/time";
import { asylumCourtProblems } from "@convex/lib/asylumCourt";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The asylum work permit clock: when Form I-765 may be filed and a card issued. The rules and their sources are in
 * src/lib/asylumClock.ts, and a court case's count from its hearings in asylumCourtClock.ts; this file asks where the application was filed, when, and what the clock says, and draws it.
 * Nothing typed here leaves the reader's browser.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;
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

type Where = (typeof WHERE)[number]["value"];
type Reading = (typeof READING)[number]["value"];

/** What restarts a stopped clock, in each office's own words (the USCIS notice of 8/2026; EOIR OPPM 25-01). */
const RESTARTS: Record<Where, string> = {
  uscis:
    "A clock USCIS stopped for a delay you caused restarts when you go to the appointment it was waiting for: the rescheduled " +
    "fingerprint visit or interview, or the interview at your new asylum office. A missed decision pick-up stays stopped until " +
    "your first immigration court hearing.",
  court:
    "A court clock stopped at a hearing restarts at your next hearing, if the reason the judge records for that hearing is one " +
    "that runs the clock. A delay caused by the government or the court runs it; asking for more time to prepare, or to find a " +
    "lawyer, stops it.",
};

const USCIS_CLOCK =
  "USCIS's Case Status Online, with your I-589 receipt number, says whether the clock is stopped, and the days on it when it stopped.";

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
  // Day 150 and day 180. Once passed, the day is known only where nothing ever stopped the clock since the filing day.
  const neverStopped = !!ok?.running && ok.days === daysBetween(filed, today);
  const reached = ok?.running && (neverStopped || ok.daysToCard > 0) ? clockDays(ok, today) : null;
  const applyOn = !reached ? null : reached.applyOn >= today && ok?.canApplyNow ? today : neverStopped || reached.applyOn > today ? reached.applyOn : null;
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
      <DateRuler
        className="mt-6"
        remind="Asylum work permit"
        from={ok ? filed : null}
        to={reached?.cardOn ?? null}
        fromLabel="Filed"
        toLabel="A card can be issued from"
        today={today}
        leftWord="to go"
        marks={applyOn ? [{ at: applyOn, label: "File the I-765 from", tone: "good" as const }] : []}
        emptyHint={noDayYet}
      />{" "}
      <div aria-live="polite">
        {courtClock ? <AsylumCourtClockNote clock={courtClock} className="mt-4" onCalculator /> : null}{" "}
        {!courtClock && ok?.running ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            <p>
              <KeepWhole>{`Your clock is at ${ok.days} days. `}</KeepWhole>
              {ok.canApplyNow ? (
                <KeepWhole>{"You can file Form I-765 for a work permit now."}</KeepWhole>
              ) : (
                <>
                  <KeepWhole>{"You can file Form I-765 from "}</KeepWhole>
                  <b className="font-bold">{dated(ok.applyOn ?? today)}</b>
                  <KeepWhole>{`, in ${ok.daysToApply} days.`}</KeepWhole>
                </>
              )}
            </p>{" "}
            <p>
              {ok.daysToCard === 0 ? (
                <KeepWhole>
                  {`The 180 days have run, so USCIS can issue the card, and has ${ASYLUM_RULES.decideWithinDays} days to decide once the I-765 is filed.`}
                </KeepWhole>
              ) : (
                <>
                  <KeepWhole>{"USCIS can issue the card from "}</KeepWhole>
                  <b className="font-bold">{dated(ok.cardOn ?? today)}</b>
                  <KeepWhole>{`, if the clock keeps running: ${ok.daysToCard} days from today.`}</KeepWhole>
                </>
              )}
            </p>
          </div>
        ) : null}{" "}
        {!courtClock && ok && !ok.running ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            <p>
              <KeepWhole>
                {ok.daysToCard === 0
                  ? `Your clock stopped at ${ok.days} days, past the 180. USCIS can issue the card once it decides the I-765.`
                  : `Your clock is stopped at ${ok.days} days. Once it restarts, ` +
                    (ok.daysToApply === 0
                      ? `you can file Form I-765 at once, and a card can be issued ${ok.daysToCard} days later.`
                      : `it's ${ok.daysToApply} days to filing Form I-765 and ${ok.daysToCard} to a card.`)}
              </KeepWhole>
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
              <KeepWhole>{"The annual asylum fee next falls due on "}</KeepWhole>
              <b className="font-bold">{dated(feeDue)}</b>
              <KeepWhole>
                {`, if the application is still pending: $${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}, paid by the principal applicant ` +
                  `only. USCIS sends a notice, and you have ${ASYLUM_RULES.feeNoticeDays} days from its date to pay. ${FEE_PENALTIES_ON_HOLD}`}
              </KeepWhole>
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
          {renewal ? (
            <p className="mt-3 text-base leading-relaxed">
              {cardEnds < today ? (
                <KeepWhole>{`This card ended on ${dated(cardEnds)}. A renewal doesn't extend it, so working again waits for the new card, unless your status itself lets you work.`}</KeepWhole>
              ) : (
                <>
                  <b className="font-bold">
                    <KeepWhole>{renewal <= today ? "You can file the renewal now." : `USCIS suggests filing the renewal from ${dated(renewal)}.`}</KeepWhole>
                  </b>{" "}
                  <KeepWhole>
                    {`${renewal <= today ? `USCIS suggests filing up to ${ASYLUM_RULES.renewWithinDays} days before the card ends.` : `That's ${ASYLUM_RULES.renewWithinDays} days before the card ends.`} A renewal doesn't extend the card, so it's good through ${dated(cardEnds)}.`}
                  </KeepWhole>
                </>
              )}
            </p>
          ) : null}
        </div>
      </div>{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            `8 CFR 208.7(a)(1)(i): Form I-765 may be filed no earlier than ${ASYLUM_RULES.applyAfterDays} days after a complete asylum application is received. An application rejected as incomplete never starts the clock.`,
            `8 CFR 208.7(a)(1)(v): USCIS has ${ASYLUM_RULES.decideWithinDays} days to decide the I-765, and no card is issued before ${ASYLUM_RULES.cardAfterDays} days after the asylum application was filed.`,
            "8 CFR 208.7(a)(2): any delay you ask for or cause isn't counted, a missed fingerprint appointment without good cause included. A missed interview or hearing can bar a work permit unless you show exceptional circumstances (8 CFR 208.7(a)(4)).",
            "The clock counts calendar days. Neither the regulation nor USCIS says calendar or business days in so many words.",
            "A 365-day wait was proposed on Feb 23, 2026 (91 FR 8616). It isn't final, so the 150 and 180 days still apply.",
            `The annual asylum fee: 91 FR 22952 (Apr 29, 2026) and 8 CFR 208.3(c)(6). The $${ANNUAL_FEE.dollars} is USCIS's figure for fiscal year ${ANNUAL_FEE.fiscalYear} (91 FR 62540, ${longDate(ANNUAL_FEE.setOn)}). The penalties for not paying are on hold: Venezuelan Association of Massachusetts v. USCIS, 1:26-cv-13038 (D. Mass. Aug 5, 2026).`,
          ]}
        />
      </div>
    </div>
  );
}
