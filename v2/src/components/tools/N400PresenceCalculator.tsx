"use client";

import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { formatInt } from "@/lib/format";
import { n400FilingDay } from "@/lib/n400FilingDayCarry";
import {
  n400FirstFilingDay,
  n400TripsCheck,
  NATURALIZATION_RESIDENCE_YEARS,
  type NaturalizationPath,
  type Trip,
  type TripsCheck,
} from "@/lib/perm";
import { CARD_TITLE } from "@/lib/pageTitle";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

import { PasteTrips } from "./n400/PasteTrips";
import { TripBar } from "./n400/TripBar";
import { TripList } from "./n400/TripList";
import { TripRows } from "./n400/TripRows";
import { countable, emptyRow, formTrips, type TripRow } from "./n400/trips";

/**
 * Days in and out of the US against the N-400's presence and continuous residence rules. Every count is
 * n400TripsCheck's (convex/lib/perm); this asks for the trips and draws the answer. Nothing typed leaves the page.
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
  const [rows, setRows] = useState<TripRow[]>([emptyRow()]);

  const path: NaturalizationPath = chosenPath ?? (carriedPath || "five");
  const carried = carriedDay > today ? carriedDay : "";
  const filingOn = chosenDay ?? (carried || today);
  const { done, clash } = useMemo(() => countable(rows), [rows]);
  const check = useMemo(
    () => (clash || !DATE_RE.test(filingOn) ? null : n400TripsCheck({ path, filingOn, trips: done })),
    [path, filingOn, done, clash],
  );

  const add = (trips: Trip[]) =>
    setRows((all) => [...all.filter((t) => t.left || t.returned), ...trips.map((t) => ({ ...t, countries: "" }))]);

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
          <DateInput id={filingId} value={filingOn} onChange={(e) => setDay(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {carried && filingOn === carried ? (
              <KeepWhole>{"Your first day to file, from the early filing calculator."}</KeepWhole>
            ) : (
              <Link href="/tools/n400-early-filing" className="link">
                Not sure of your day? Find the first day you can file
              </Link>
            )}
          </p>
        </div>
      </div>{" "}
      <div aria-live="polite" className="mt-6">
        {check && done.length > 0 ? <Answer check={check} path={path} filingOn={filingOn} trips={done} /> : null}{" "}
        {!check || done.length === 0 ? (
          <p className="border-2 border-dashed border-input p-4 text-lg">
            <KeepWhole>{clash ?? "Add a trip and your days in the US show here."}</KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      <h2 className={cn(CARD_TITLE, "mt-6")}>Your trips abroad</h2>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>{"The day you leave and the day you come back count as days in the US. Nothing you type is sent or saved, and analytics can't see it."}</KeepWhole>
      </p>{" "}
      <PasteTrips onTrips={add} />{" "}
      <TripRows rows={rows} setRows={setRows} results={check?.trips ?? []} path={path} countries />{" "}
      {check && done.length > 0 ? <TripList trips={formTrips(done, check.periodStart, filingOn)} filingOn={filingOn} /> : null}
    </div>
  );
}

/** The verdict first: enough days or not, what a long trip does, and the first day the listed trips allow. */
function Answer({ check, path, filingOn, trips }: { check: TripsCheck; path: NaturalizationPath; filingOn: string; trips: TripRow[] }) {
  const broken = check.trips.some((t) => t.verdict === "breaks");
  const presumed = check.trips.some((t) => t.verdict === "presumed");
  const blocked = broken || !check.presenceMet;
  const first = useMemo(
    () => (blocked ? n400FirstFilingDay({ path, from: filingOn, trips }) : null),
    [blocked, path, filingOn, trips],
  );
  const clear = useMemo(
    () => (presumed || broken ? n400FirstFilingDay({ path, from: filingOn, trips, unpresumed: true }) : null),
    [presumed, broken, path, filingOn, trips],
  );
  const headline = broken
    ? "A trip of a year or more breaks your residence"
    : !check.presenceMet
      ? `${formatInt(check.needDays - check.presentDays)} days short`
      : presumed
        ? "Enough days, and a long trip to explain"
        : "Enough days, and no trip over 180 days";
  return (
    <>
      <div className={cn("border-2 border-border p-4", blocked ? "bg-soft-bad" : presumed ? "bg-soft-wait" : "bg-soft-good")}>
        <p className="font-heading text-2xl font-bold sm:text-3xl">{headline}</p>{" "}
        <p className="mt-1 text-lg">
          <b className="font-bold tabular-nums">{formatInt(check.presentDays)}</b>
          <KeepWhole>{` days in the US of the ${formatInt(check.needDays)} you need, counted from ${longDate(check.periodStart)} to the day before you file.`}</KeepWhole>
        </p>{" "}
        {first ? (
          <p className="mt-2 text-lg">
            <KeepWhole>{"The first day your trips allow, with no more of them: "}</KeepWhole>
            <b className="font-bold">{longDate(first)}</b>.
          </p>
        ) : null}{" "}
        {clear && clear !== (first ?? filingOn) ? (
          <p className="mt-2 text-base">
            <KeepWhole>{`First day with no long trip left to explain: ${longDate(clear)}.`}</KeepWhole>
          </p>
        ) : null}{" "}
        {presumed || broken ? (
          <p className="mt-2 text-base">
            <KeepWhole>{"A trip over six months is worth a lawyer's look before you file."}</KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      <TripBar check={check} filingOn={filingOn} />
    </>
  );
}
