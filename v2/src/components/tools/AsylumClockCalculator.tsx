"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ANNUAL_FEE, ASYLUM_RULES, annualFeeDue, asylumClock } from "@/lib/asylumClock";
import { readerToday } from "@/lib/readerToday";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The asylum work permit clock: when Form I-765 may be filed and a card issued. The rules and their sources are in
 * src/lib/asylumClock.ts; this file asks where the application was filed, when, and what the clock says, and draws it.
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

const WHERE_TO_READ: Record<Where, string> = {
  uscis:
    "USCIS's Case Status Online, with your I-589 receipt number, says whether the clock is stopped, and the days on it when it stopped.",
  court:
    "The immigration court's automated line, 800-898-7180 (TDD 800-828-1120), gives the days on your clock. USCIS says you can rely on " +
    "that count unless you lodged your application at the court or your case came back from the Board of Immigration Appeals.",
};

export function AsylumClockCalculator() {
  const ids = { filed: useId(), filedHint: useId(), days: useId() };
  const [where, setWhere] = useState<Where>("uscis");
  const [filed, setFiled] = useState("");
  const [reading, setReading] = useState<Reading>("count");
  const [daysText, setDaysText] = useState("");
  const [recommended, setRecommended] = useState<"no" | "yes">("no");
  const today = useMemo(() => readerToday(), []);

  const typed = daysText.trim() === "" ? null : Number(daysText);
  const r = useMemo(() => {
    if (!DATE_RE.test(filed)) return null;
    if (reading !== "count" && typed === null) return null;
    return asylumClock({
      filedOn: filed,
      today,
      daysSoFar: reading === "running" ? typed : null,
      stoppedAt: reading === "stopped" ? typed : null,
      recommendedApproval: where === "uscis" && recommended === "yes",
    });
  }, [filed, reading, typed, today, where, recommended]);
  const ok = r && !r.error ? r : null;
  const feeDue = ok ? annualFeeDue(filed, today) : null;

  return (
    <div className="object p-5 sm:p-8">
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
        {where === "uscis" ? (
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
        {reading !== "count" ? (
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
        ) : null}
      </div>{" "}
      {/* data-card-hide: left off the social card, so its frame reaches the dates the tool draws. */}
      <p data-card-hide className="mt-4 text-sm leading-relaxed text-muted-foreground">
        <KeepWhole>{WHERE_TO_READ[where]}</KeepWhole>
      </p>{" "}
      {r?.error ? (
        <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {r.error}
        </p>
      ) : null}{" "}
      <DateRuler
        className="mt-6"
        from={ok ? filed : null}
        to={ok?.cardOn ?? null}
        fromLabel="Filed"
        toLabel="A card can be issued from"
        today={today}
        leftWord="to go"
        marks={ok?.applyOn && ok.cardOn && ok.applyOn !== ok.cardOn ? [{ at: ok.applyOn, label: "File the I-765 from", tone: "good" as const }] : []}
        emptyHint="Enter the day your application was filed"
      />{" "}
      <div aria-live="polite">
        {ok && ok.running ? (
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
        {ok && !ok.running ? (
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
      {ok && feeDue ? (
        <p className="mt-4 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />{" "}
          <span>
            <KeepWhole>{"The annual asylum fee next falls due on "}</KeepWhole>
            <b className="font-bold">{dated(feeDue)}</b>
            <KeepWhole>
              {`, if the application is still pending: $${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}, paid by the principal applicant ` +
                `only. USCIS sends a notice. Unpaid ${ASYLUM_RULES.feeNoticeDays} days after it, the application is rejected and the clock stops.`}
            </KeepWhole>
          </span>
        </p>
      ) : null}{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            `8 CFR 208.7(a)(1)(i): Form I-765 may be filed no earlier than ${ASYLUM_RULES.applyAfterDays} days after a complete asylum application is received. An application rejected as incomplete never starts the clock.`,
            `8 CFR 208.7(a)(1)(v): USCIS has ${ASYLUM_RULES.decideWithinDays} days to decide the I-765, and no card is issued before ${ASYLUM_RULES.cardAfterDays} days after the asylum application was filed.`,
            "8 CFR 208.7(a)(2): any delay you ask for or cause isn't counted, a missed fingerprint appointment without good cause included. A missed interview or hearing can bar a work permit unless you show exceptional circumstances (8 CFR 208.7(a)(4)).",
            "The clock counts calendar days. Neither the regulation nor USCIS says calendar or business days in so many words.",
            "A 365-day wait was proposed on Feb 23, 2026 (91 FR 8616). It isn't final, so the 150 and 180 days still apply.",
            `The annual asylum fee: 91 FR 22952 (Apr 29, 2026) and 8 CFR 208.3(c)(6). The $${ANNUAL_FEE.dollars} is USCIS's figure for fiscal year ${ANNUAL_FEE.fiscalYear} (91 FR 62540, ${longDate(ANNUAL_FEE.setOn)}).`,
          ]}
        />
      </div>
    </div>
  );
}
