"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { n400TripsCheck, N400_PRESENCE_DAYS, type NaturalizationPath } from "@/lib/perm";
import { longDate } from "@convex/lib/months";

import { TripRows } from "./n400/TripRows";
import { countable, emptyRow, type TripRow } from "./n400/trips";

/**
 * The person's trips abroad held against the N-400's presence and residence rules (n400TripsCheck in convex/lib/perm),
 * for the filing day the calculator above worked out. Nothing leaves the page.
 */
export function N400TripsCheck({ path, filingOn }: { path: NaturalizationPath; filingOn: string }) {
  const [rows, setRows] = useState<TripRow[]>([emptyRow()]);
  const { done, clash } = useMemo(() => countable(rows), [rows]);
  const check = useMemo(() => (clash ? null : n400TripsCheck({ path, filingOn, trips: done })), [path, filingOn, done, clash]);

  return (
    <div className="ph-no-capture mt-6 border-t-2 border-border pt-5" data-ph-no-capture>
      <h3 className="font-heading text-lg font-bold">Your trips abroad</h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>{`Counted for filing on ${longDate(filingOn)}. The day you leave and the day you come back count as days in the US.`}</KeepWhole>
      </p>{" "}
      <TripRows rows={rows} setRows={setRows} results={check?.trips ?? []} path={path} />{" "}
      <div aria-live="polite">
        {clash ? <p className="mt-4 border-2 border-border bg-soft-bad p-3 text-base">{clash}</p> : null}
        {check && done.length > 0 ? (
          <p className={`mt-4 border-2 border-border p-3 text-base ${check.presenceMet ? "" : "bg-soft-bad"}`}>
            <b className="font-bold tabular-nums">{formatInt(check.presentDays)}</b>
            <KeepWhole>{` of ${formatInt(check.periodDays)} days in the US since ${longDate(check.periodStart)}: `}</KeepWhole>
            <KeepWhole>
              {check.presenceMet
                ? `enough, you need ${formatInt(N400_PRESENCE_DAYS[path])}.`
                : `${formatInt(check.needDays - check.presentDays)} short of the ${formatInt(check.needDays)} you need. A later filing day counts a later stretch.`}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      <p className="mt-3 text-sm">
        <Link href="/tools/n400-physical-presence" className="link inline-flex min-h-11 items-center">
          Paste your list and find the first day your trips allow
        </Link>
      </p>
    </div>
  );
}
