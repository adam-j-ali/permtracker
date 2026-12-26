"use client";

import { useId, useMemo, useState } from "react";
import { PlusIcon, XIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { n400TripsCheck, N400_PRESENCE_DAYS, type NaturalizationPath, type Trip, type TripResult } from "@/lib/perm";
import { longDate } from "@convex/lib/months";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Each verdict's words and status colour: red breaks, yellow waits on evidence, none when the trip changes nothing. */
const VERDICT: Record<TripResult["verdict"], { words: string; tone: string }> = {
  fine: { words: "Doesn't break your residence", tone: "" },
  presumed: { words: "Over 180 days: USCIS presumes a break unless you show you kept your home here", tone: "bg-soft-wait" },
  breaks: { words: "A year or more: breaks your residence unless an approved N-470 kept it", tone: "bg-soft-bad" },
  outside: { words: "Before the years USCIS counts", tone: "" },
};

const n = (x: number) => x.toLocaleString("en-US");

/**
 * The person's trips abroad held against the N-400's presence and residence rules (n400TripsCheck in convex/lib/perm),
 * for the filing day the calculator above worked out. Nothing leaves the page.
 */
export function N400TripsCheck({ path, filingOn }: { path: NaturalizationPath; filingOn: string }) {
  const base = useId();
  const [trips, setTrips] = useState<Trip[]>([{ left: "", returned: "" }]);
  const done = trips.filter((t) => DATE_RE.test(t.left) && DATE_RE.test(t.returned) && t.returned >= t.left);
  const check = useMemo(() => {
    try {
      return n400TripsCheck({ path, filingOn, trips: done });
    } catch {
      return null;
    }
  }, [path, filingOn, done]);
  const set = (i: number, k: keyof Trip, v: string) => setTrips((all) => all.map((t, j) => (j === i ? { ...t, [k]: v } : t)));

  return (
    <div className="mt-6 border-t-2 border-border pt-5">
      <h3 className="font-heading text-lg font-bold">Your trips abroad</h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>{`Counted for filing on ${longDate(filingOn)}. The day you leave and the day you come back count as days in the US.`}</KeepWhole>
      </p>{" "}
      <ul className="mt-3 space-y-3">
        {trips.map((t, i) => (
          <li key={i} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto] [&>*]:min-w-0">
            <div>
              <Label htmlFor={`${base}-l${i}`}>Left the US</Label>{" "}
              <DateInput id={`${base}-l${i}`} value={t.left} onChange={(e) => set(i, "left", e.target.value)} className="mt-1.5" />
            </div>{" "}
            <div>
              <Label htmlFor={`${base}-r${i}`}>Came back</Label>{" "}
              <DateInput id={`${base}-r${i}`} value={t.returned} onChange={(e) => set(i, "returned", e.target.value)} className="mt-1.5" />
            </div>{" "}
            <button
              type="button"
              onClick={() => setTrips((all) => (all.length > 1 ? all.filter((_, j) => j !== i) : [{ left: "", returned: "" }]))}
              className="inline-flex min-h-11 min-w-11 items-center justify-center border-2 border-input sm:w-11"
              aria-label={`Remove trip ${i + 1}`}
            >
              <XIcon size={18} weight="bold" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>{" "}
      <button
        type="button"
        onClick={() => setTrips((all) => [...all, { left: "", returned: "" }])}
        className="link mt-3 inline-flex min-h-11 items-center gap-2 font-semibold"
      >
        <PlusIcon size={18} weight="bold" aria-hidden="true" /> Add a trip
      </button>{" "}
      {check && done.length > 0 ? (
        <div aria-live="polite" className="mt-4">
          <p className={`p-3 text-base border-2 border-border ${check.presenceMet ? "" : "bg-soft-bad"}`}>
            <b className="font-bold tabular-nums">{n(check.presentDays)}</b>
            <KeepWhole>{` of ${n(check.periodDays)} days in the US since ${longDate(check.periodStart)}: `}</KeepWhole>
            <KeepWhole>
              {check.presenceMet
                ? `enough, you need ${n(N400_PRESENCE_DAYS[path])}.`
                : `${n(check.needDays - check.presentDays)} short of the ${n(check.needDays)} you need. A later filing day counts a later stretch.`}
            </KeepWhole>
          </p>{" "}
          <ul className="mt-3 space-y-2 text-sm">
            {check.trips.map((t, i) => (
              <li key={i} className={`p-2 border-2 border-border ${VERDICT[t.verdict].tone}`}>
                <span className="font-mono font-bold">{`${longDate(t.left)} to ${longDate(t.returned)}`}</span>{" "}
                <span>{`${n(t.daysAbroad)} days abroad. `}</span>{" "}
                <KeepWhole>{VERDICT[t.verdict].words}</KeepWhole>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
