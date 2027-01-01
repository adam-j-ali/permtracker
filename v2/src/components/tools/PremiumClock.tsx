"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CheckIcon, LinkIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { ChoiceRow } from "@/components/ui/choice-row";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { patchAddress } from "@/hooks/useUrlSearchParams";
import { CLOSED_BY_ORDER_LINE, I140_PREMIUM_BUSINESS_DAYS, PREMIUM_BUSINESS_DAYS, premiumDeadline, type I140PremiumClass } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";
import { businessDays } from "@/lib/premiumSpeed";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The day USCIS must act on a premium I-140 (or, on the premium page, any form) by, from the day it received the I-907 (or the answer to its request for
 * evidence, which starts a new period). The rule is premiumDeadline in convex/lib/perm; this file only renders,
 * with the parts the RFI deadline tool uses. For an I-140 with the 15-day clock it leads with when most are approved
 * (`usual`, the middle half of the business days counted in lib/premiumSpeed.ts), then the last day.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const CLASSES = [
  { value: "standard", label: `Most classifications: ${I140_PREMIUM_BUSINESS_DAYS.standard} business days` },
  {
    value: "e13OrNiw",
    label: `EB-1C or a national interest waiver: ${I140_PREMIUM_BUSINESS_DAYS.e13OrNiw} business days`,
  },
] as const satisfies readonly { value: I140PremiumClass; label: string }[];

/** On the premium processing page, every form's period is a choice; on the I-140's tools, only its two classes. */
const EVERY_FORM = [
  { value: "standard", label: `${I140_PREMIUM_BUSINESS_DAYS.standard} days: most I-140s` },
  { value: "i129", label: `${PREMIUM_BUSINESS_DAYS["I-129"]} days: an I-129` },
  { value: "thirty", label: `${PREMIUM_BUSINESS_DAYS["I-765"]} days: an I-539 or a student's I-765` },
  { value: "e13OrNiw", label: `${I140_PREMIUM_BUSINESS_DAYS.e13OrNiw} days: an EB-1C or NIW I-140` },
] as const;
type Period = (typeof EVERY_FORM)[number]["value"];
const daysOf = (p: Period) => (p === "thirty" ? PREMIUM_BUSINESS_DAYS["I-765"] : p === "i129" ? PREMIUM_BUSINESS_DAYS["I-129"] : I140_PREMIUM_BUSINESS_DAYS[p]);
const isPeriod = (v: string | null): v is Period => EVERY_FORM.some((o) => o.value === v);

export function PremiumClock({
  everyForm = false,
  usual = null,
  inAddress = false,
}: {
  everyForm?: boolean;
  /** The first and last business day most 15-day I-140s are approved on; null leaves the likely days out. */
  usual?: readonly [number, number] | null;
  /** Keep the day and the form in the page's address (?received=2026-12-28#clock), with a button that copies it. */
  inAddress?: boolean;
}) {
  const receivedId = useId();
  const hintId = useId();
  const [received, setReceived] = useState("");
  const [cls, setCls] = useState<Period>("standard");
  const today = useMemo(() => readerToday(), []);
  const [copied, setCopied] = useState(false);
  // The address is read after mount, so the page stays static, and written only once it has been read.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!inAddress) return;
    const q = new URLSearchParams(window.location.search);
    const [day, form] = [q.get("received"), q.get("form")];
    if (day && DATE_RE.test(day)) setReceived(day);
    if (isPeriod(form)) setCls(form);
    setReady(true);
  }, [inAddress]);

  useEffect(() => {
    if (!ready) return;
    patchAddress({ received: DATE_RE.test(received) ? received : null, form: received && cls !== "standard" ? cls : null });
  }, [ready, received, cls]);

  const copy = async () => {
    const url = new URL(window.location.href);
    url.hash = "clock";
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const due = useMemo(() => {
    if (!DATE_RE.test(received)) return null;
    try {
      return premiumDeadline(received, daysOf(cls));
    } catch {
      return null;
    }
  }, [received, cls]);
  const days = daysOf(cls);
  const likely = due && usual && cls === "standard" ? { from: premiumDeadline(received, usual[0]), to: premiumDeadline(received, usual[1]) } : null;

  return (
    <div className="object mt-6 p-5 sm:p-6">
      <h3 className="font-heading text-lg font-bold">
        <KeepWhole>{"When USCIS must act"}</KeepWhole>
      </h3>{" "}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={receivedId}>The day USCIS received it</Label>{" "}
          <DateInput
            id={receivedId}
            value={received}
            onChange={(e) => setReceived(e.target.value)}
            aria-describedby={hintId}
            className="mt-1.5"
          />{" "}
          <p id={hintId} className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {cls === "standard"
                ? "The I-907's receipt date, or the day USCIS received your answer to its request for evidence, " +
                  "which starts a new count."
                : "The day USCIS had everything it needs to decide: the filing, its fees and the I-907, usually " +
                  "the I-907's receipt date (8 CFR 106.4(f)(2)), or the day it received your answer to a request " +
                  "for evidence, which starts a new count."}
            </KeepWhole>
          </p>
        </div>{" "}
        <ChoiceRow
          label={everyForm ? "Your form" : "Classification"}
          labelClassName="block text-sm font-semibold leading-none"
          className="sm:col-span-2"
          options={everyForm ? EVERY_FORM : CLASSES}
          value={cls}
          onChange={setCls}
        />
      </div>{" "}
      <DateRuler
        className="mt-6"
        remind="Premium processing"
        from={due ? received : null}
        to={due}
        fromLabel="USCIS received it"
        toLabel={`USCIS acts by (business day ${days})`}
        today={today}
        band={likely ? { ...likely, label: "Most are approved" } : null}
        emptyHint="Enter the day USCIS received the form"
        // The count under the ruler is calendar days; the deadline is business days.
        leftWord="left on the calendar"
      />{" "}
      <div aria-live="polite">
        {likely && usual ? (
          <p className="mt-4 text-base leading-relaxed">
            <b className="font-bold">
              {longDate(likely.from)} to {longDate(likely.to)}
            </b>
            <KeepWhole>{`: most I-140s like this are approved then, ${businessDays(usual[0], usual[1])} in. If USCIS asks for evidence, a new count starts the day it gets the answer.`}</KeepWhole>
          </p>
        ) : null}{" "}
        {due ? (
          <p className="mt-4 text-base leading-relaxed">
            <b className="font-bold">
              {weekdayName(due)}, {longDate(due)}
            </b>
            <KeepWhole>
              {": by then USCIS approves, denies, or sends a request for evidence or a notice of intent to deny. " +
                "If it does none of these, it refunds the premium fee."}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      {inAddress && due ? (
        <Button type="button" variant="outline" className="mt-4 min-h-11" onClick={copy}>
          {copied ? <CheckIcon className="size-4" weight="bold" aria-hidden="true" /> : <LinkIcon className="size-4" weight="bold" aria-hidden="true" />}
          <span aria-live="polite">{copied ? "Link copied" : "Copy a link with this date"}</span>
        </Button>
      ) : null}{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            "USCIS, How Do I Request Premium Processing? (last reviewed November 10, 2026): 15 business days for most I-140 classifications, 45 for E13 multinational executives and managers and E21 national interest waivers, from the day USCIS receives a properly completed I-907.",
            "A request for evidence or a notice of intent to deny stops the count. A new period begins the day USCIS receives the response.",
            "Business days leave out weekends and federal holidays. " +
              CLOSED_BY_ORDER_LINE +
              " Neither does a day federal offices close for weather, and no calculator can know one in advance.",
            "Proposed, not in force: on December 15, 2026, DHS proposed 30 business days for E11 and E12 petitions, a clock that starts only once every prerequisite is in, and a biometrics or interview notice counting as USCIS acting (Federal Register document 2026-25482; comments due by February 16, 2027). This clock follows today's rule.",
          ]}
        />
      </div>
    </div>
  );
}
