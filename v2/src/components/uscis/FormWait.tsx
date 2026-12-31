"use client";

import { useState } from "react";

import { ChoiceBox } from "@/components/ui/time-frame";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { WaitLine } from "@/components/uscis/OfficeWait";
import { DAYS_PER_MONTH } from "@convex/lib/time";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";

/** One kind of case USCIS posts a time for: its 8-in-10 months, from the quickest office to the slowest. */
export interface WaitChoice {
  key: string;
  label: string;
  from: number;
  to: number;
  text: string;
}

const PREMIUM = "premium";

/**
 * A form's answer: how long it takes, one bar from the day of filing (USCIS's own half-way figure, then its posted 8 in
 * 10), and a picker for the reader's own kind of case where USCIS posts more than one.
 */
export function FormWait({
  called,
  half,
  posted,
  choices,
  premiumDays,
  waiting,
  when,
}: {
  /** The form in the words people use for it. */
  called: string;
  /** USCIS's figure half its decisions beat, in months, with who it counts. */
  half: { months: number; says: string } | null;
  /** Its posted 8 in 10 over every kind and office, where it posts one. */
  posted: WaitChoice | null;
  choices: readonly WaitChoice[];
  premiumDays: number | null;
  /** Who isn't in these figures: the cases still waiting. */
  waiting: string | null;
  when: string;
}) {
  const [picked, setPicked] = useState("");
  const premium = picked === PREMIUM && premiumDays !== null;
  const mine = choices.find((c) => c.key === picked) ?? null;
  const most = mine ?? posted;
  const figure = premium ? `${premiumDays} business days` : mine ? mine.text : half ? monthsPhrase(half.months) : (posted?.text ?? null);
  if (!figure) return null;
  const says = premium
    ? "With premium processing, USCIS decides or asks for more within this, or returns the premium fee."
    : mine
      ? "8 in 10 cases like this were decided within this."
      : (half?.says ?? "8 in 10 were decided within this.");
  const options = choices.length > 1 || premiumDays !== null;
  return (
    <div className="object p-4 sm:p-6" data-form-answer="">
      <p className="text-base font-semibold text-soft">{keepWhole(called)}</p>{" "}
      <p className="mt-1 font-heading text-6xl font-bold leading-none sm:text-7xl">{figure}</p>{" "}
      <p className="mt-3 max-w-2xl text-lg leading-snug" role="status">
        <KeepWhole>{says}</KeepWhole>
      </p>{" "}
      {premium ? null : (
        <WaitLine
          wait={{
            people: !mine && half ? { median: half.months * DAYS_PER_MONTH, p25: null, p75: null, n: 0, open: 0, windowDays: null } : null,
            posted: most ? { months: most.to, yearAgo: null, on: "", everyOffice: false } : null,
          }}
          waited={null}
          halfFrom="uscis"
          halfFigure={half ? monthsPhrase(half.months) : undefined}
          mostWords={most && most.from !== most.to ? "8 in 10, slowest office" : "8 in 10, says USCIS"}
        />
      )}{" "}
      {options ? (
        <div className="mt-2 max-w-md">
        <ChoiceBox label="Your case" value={picked} onChange={setPicked}>
          <option value="">Every kind together </option>
          {choices.map((c) => (
            <option key={c.key} value={c.key}>{`${c.label} `}</option>
          ))}
          {premiumDays !== null ? <option value={PREMIUM}>Filed with premium processing </option> : null}
        </ChoiceBox>
        </div>
      ) : null}{" "}
      {waiting ? (
        <p className="mt-4 border-l-4 border-primary pl-3 text-base leading-relaxed">
          <KeepWhole>{waiting}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className="mt-3 text-sm text-soft">
        <KeepWhole>{when}</KeepWhole>
      </p>
    </div>
  );
}
