"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { n400FilingDay } from "@/lib/n400FilingDayCarry";
import { NATURALIZATION_RESIDENCE_YEARS, type NaturalizationPath } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";

import { N400TripsCheck } from "./N400TripsCheck";

/**
 * The trips calculator's own rule and filing day, over the full trip check (N400TripsCheck), which does the counting
 * and draws the answer. A day the early filing calculator worked out is taken from this tab.
 */

const PATHS = [
  { value: "five", label: `${NATURALIZATION_RESIDENCE_YEARS.five} years as a permanent resident` },
  { value: "three", label: `${NATURALIZATION_RESIDENCE_YEARS.three} years, married to a U.S. citizen` },
] as const satisfies readonly { value: NaturalizationPath; label: string }[];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const never = () => () => {};

export function N400PresenceCalculator() {
  const filingId = useId();
  // Read in the browser only: the page is built once, days before it's read.
  const today = useSyncExternalStore(never, () => readerToday(), () => "");
  const carriedDay = useSyncExternalStore(never, () => n400FilingDay.read()?.day ?? "", () => "");
  const carriedPath = useSyncExternalStore<NaturalizationPath | "">(never, () => n400FilingDay.read()?.path ?? "", () => "");
  const [chosenPath, setPath] = useState<NaturalizationPath | null>(null);
  const [chosenDay, setDay] = useState<string | null>(null);
  const path: NaturalizationPath = chosenPath ?? (carriedPath || "five");
  const carried = carriedDay > today ? carriedDay : "";
  const typed = chosenDay ?? (carried || today);
  const filingOn = DATE_RE.test(typed) ? typed : "";

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <ChoiceRow
          label="Which rule you apply under"
          labelClassName="block text-sm font-semibold leading-none"
          className="sm:col-span-2"
          options={PATHS}
          value={path}
          onChange={setPath}
        />{" "}
        <div>
          <Label htmlFor={filingId}>The day you&apos;ll file</Label>{" "}
          <DateInput id={filingId} value={typed} onChange={(e) => setDay(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {carried && typed === carried ? (
              <KeepWhole>{"Your first day to file, from the early filing calculator."}</KeepWhole>
            ) : (
              <Link href="/tools/n400-early-filing" className="link">
                Not sure of your day? Find the first day you can file
              </Link>
            )}
          </p>
        </div>
      </div>{" "}
      <N400TripsCheck path={path} filingOn={filingOn} full />
    </div>
  );
}
