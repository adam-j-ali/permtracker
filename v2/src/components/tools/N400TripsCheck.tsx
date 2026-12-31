"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useMemo, useState } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { n400FirstFilingDay, n400TripsCheck, type NaturalizationPath, type Trip, type TripsCheck } from "@/lib/perm";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { longDate, shortDayOf } from "@convex/lib/months";

import { AnswerJump } from "./AnswerJump";
import { PasteTrips } from "./n400/PasteTrips";
import { TripBar } from "./n400/TripBar";
import { TripList } from "./n400/TripList";
import { TripRows } from "./n400/TripRows";
import { countable, emptyRow, formTrips, type TripRow } from "./n400/trips";

/** Where the trips calculator's answer sits: above the form, and a line under the form links back to it. */
const ANSWER_ID = "n400-presence-answer";

/**
 * The count the trips calculator shows before anyone types a trip: two short trips and a filing day, all fixed so the
 * page reads the same tomorrow, counted by n400TripsCheck under whichever rule is chosen. It is never part of the
 * reader's own list.
 */
const EXAMPLE_FILING = "2026-10-01";
const EXAMPLE_TRIPS: readonly Trip[] = [
  { left: "2024-06-01", returned: "2024-07-15" },
  { left: "2025-01-10", returned: "2025-02-20" },
];

/**
 * The person's trips abroad held against the N-400's presence and residence rules (n400TripsCheck in convex/lib/perm),
 * for one filing day. Short, under the early filing calculator: the rows and the count. `full`, on the trips
 * calculator: the answer first, the years as a bar, a pasted list, countries, and the list the form asks for.
 * Nothing leaves the page.
 */
export function N400TripsCheck({ path, filingOn, full = false }: { path: NaturalizationPath; filingOn: string; full?: boolean }) {
  const [rows, setRows] = useState<TripRow[]>([emptyRow()]);
  const { done, clash } = useMemo(() => countable(rows), [rows]);
  const check = useMemo(
    () => (clash || !filingOn ? null : n400TripsCheck({ path, filingOn, trips: done })),
    [path, filingOn, done, clash],
  );
  const counted = check && done.length > 0 ? check : null;
  const untouched = rows.every((r) => !r.left && !r.returned && !r.countries);
  const add = (trips: Trip[]) =>
    setRows((all) => [...all.filter((t) => t.left || t.returned), ...trips.map((t) => ({ ...t, countries: "" }))]);

  const answer = (
    <div id={full ? ANSWER_ID : undefined} tabIndex={full ? -1 : undefined} data-answer={full ? "" : undefined} aria-live="polite" className={full ? "mt-6" : "mt-4"}>
      {counted ? <Answer check={counted} path={path} filingOn={filingOn} trips={done} full={full} /> : null}{" "}
      {clash ? <p className="border-2 border-border bg-soft-bad p-3 text-base">{clash}</p> : null}{" "}
      {full && untouched ? <Example path={path} /> : null}
    </div>
  );

  return (
    <div className={cn("ph-no-capture", !full && "mt-6 border-t-2 border-border pt-5")} data-ph-no-capture>
      {full ? answer : null}{" "}
      {full ? (
        <h2 className={cn(CARD_TITLE, "mt-6")}>Your trips abroad</h2>
      ) : (
        <h3 className="font-heading text-lg font-bold">Your trips abroad</h3>
      )}{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>
          {full
            ? "The day you leave and the day you come back count as days in the US. Nothing you type is sent or saved, and analytics can't see it."
            : `Counted for filing on ${longDate(filingOn)}. The day you leave and the day you come back count as days in the US.`}
        </KeepWhole>
      </p>{" "}
      {full ? <PasteTrips onTrips={add} /> : null}{" "}
      <TripRows rows={rows} setRows={setRows} results={check?.trips ?? []} path={path} countries={full} />{" "}
      {full ? null : answer}{" "}
      {full && counted ? (
        <AnswerJump to={ANSWER_ID} className={cn("mt-3 lg:hidden", verdictOf(counted).box)}>{`${verdictOf(counted).headline}. See how`}</AnswerJump>
      ) : null}{" "}
      {full ? (
        counted ? <TripList trips={formTrips(done, counted.periodStart, filingOn)} filingOn={filingOn} /> : null
      ) : (
        <p className="mt-3 text-sm">
          <IntentLink href="/tools/n400-physical-presence" className="link inline-flex min-h-11 items-center">
            Paste your list and find the first day your trips allow
          </IntentLink>
        </p>
      )}
    </div>
  );
}

/** The two example trips' answer, drawn by the same parts as the reader's own. */
function Example({ path }: { path: NaturalizationPath }) {
  const check = useMemo(() => n400TripsCheck({ path, filingOn: EXAMPLE_FILING, trips: EXAMPLE_TRIPS }), [path]);
  const trips = EXAMPLE_TRIPS.map((t) => `${shortDayOf(t.left)} to ${shortDayOf(t.returned)}`).join(" and ");
  return (
    <>
      <p className="mb-3 text-base leading-relaxed text-soft">
        <KeepWhole>{`For example: filing on ${shortDayOf(EXAMPLE_FILING)}, with trips from ${trips}. This holds only if there were no other trips in those years. Add your own and this becomes yours.`}</KeepWhole>
      </p>{" "}
      <Answer check={check} path={path} filingOn={EXAMPLE_FILING} trips={EXAMPLE_TRIPS} full />
    </>
  );
}

/** The answer's one line and its status colour. */
function verdictOf(check: TripsCheck): { headline: string; box: string } {
  const broken = check.trips.some((t) => t.verdict === "breaks");
  const presumed = check.trips.some((t) => t.verdict === "presumed");
  const short = check.needDays - check.presentDays;
  const headline = broken
    ? "A trip of a year or more breaks your residence"
    : !check.presenceMet
      ? `${formatInt(short)} ${short === 1 ? "day" : "days"} short`
      : presumed
        ? "Enough days, and a long trip to explain"
        : "Enough days, and no trip over 180 days";
  return { headline, box: broken || !check.presenceMet ? "bg-soft-bad" : presumed ? "bg-soft-wait" : "bg-soft-good" };
}

/** The verdict first: enough days or not and what a long trip does; in full, the first day the listed trips allow. */
function Answer({
  check,
  path,
  filingOn,
  trips,
  full,
}: {
  check: TripsCheck;
  path: NaturalizationPath;
  filingOn: string;
  trips: readonly Trip[];
  full: boolean;
}) {
  const broken = check.trips.some((t) => t.verdict === "breaks");
  const presumed = check.trips.some((t) => t.verdict === "presumed");
  const blocked = broken || !check.presenceMet;
  const first = useMemo(
    () => (full && blocked ? n400FirstFilingDay({ path, from: filingOn, trips }) : null),
    [full, blocked, path, filingOn, trips],
  );
  const clear = useMemo(
    () => (full && (presumed || broken) ? n400FirstFilingDay({ path, from: filingOn, trips, unpresumed: true }) : null),
    [full, presumed, broken, path, filingOn, trips],
  );
  const { headline, box } = verdictOf(check);
  return (
    <>
      <div className={cn("border-2 border-border", full ? "p-4" : "p-3", box)}>
        <p className={cn("font-heading font-bold", full ? "text-2xl sm:text-3xl" : "text-lg")}>{headline}</p>{" "}
        <p className={cn("mt-1", full ? "text-lg" : "text-base")}>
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
      {full ? <TripBar check={check} filingOn={filingOn} /> : null}
    </>
  );
}
