"use client";

import { useId, type Dispatch, type SetStateAction } from "react";
import { PlusIcon, XIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NaturalizationPath, TripResult } from "@/lib/perm";

import { abroadWords, emptyRow, isBackwards, isComplete, refileWords, VERDICT, type TripRow } from "./trips";

/**
 * The trips as rows, each with what it does under it. `results` is n400TripsCheck's, one per complete row in order;
 * `countries` asks where each trip went, which the form asks and the count doesn't need.
 */
export function TripRows({
  rows,
  setRows,
  results,
  path,
  countries = false,
}: {
  rows: TripRow[];
  setRows: Dispatch<SetStateAction<TripRow[]>>;
  results: readonly TripResult[];
  path: NaturalizationPath;
  countries?: boolean;
}) {
  const base = useId();
  const set = (i: number, k: keyof TripRow, v: string) => setRows((all) => all.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  let done = 0;
  return (
    <>
      <ul className="mt-3 space-y-4">
        {rows.map((t, i) => {
          const r = isComplete(t) ? results[done++] : undefined;
          const again = r ? refileWords(path, r) : null;
          return (
            <li key={i}>
              <div className={`grid grid-cols-1 items-end gap-3 [&>*]:min-w-0 ${countries ? "sm:grid-cols-[1fr_1fr_1fr_auto]" : "sm:grid-cols-[1fr_1fr_auto]"}`}>
                <div>
                  <Label htmlFor={`${base}-l${i}`}>Left the US</Label>{" "}
                  <DateInput id={`${base}-l${i}`} value={t.left} onChange={(e) => set(i, "left", e.target.value)} className="mt-1.5" />
                </div>{" "}
                <div>
                  <Label htmlFor={`${base}-r${i}`}>Came back</Label>{" "}
                  <DateInput id={`${base}-r${i}`} value={t.returned} onChange={(e) => set(i, "returned", e.target.value)} className="mt-1.5" />
                </div>{" "}
                {countries ? (
                  <div>
                    <Label htmlFor={`${base}-c${i}`}>Countries (optional)</Label>{" "}
                    <Input id={`${base}-c${i}`} value={t.countries} maxLength={200} onChange={(e) => set(i, "countries", e.target.value)} className="mt-1.5" />
                  </div>
                ) : null}{" "}
                <button
                  type="button"
                  onClick={() => setRows((all) => (all.length > 1 ? all.filter((_, j) => j !== i) : [emptyRow()]))}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center border-2 border-input sm:w-11"
                  aria-label={`Remove trip ${i + 1}`}
                >
                  <XIcon size={18} weight="bold" aria-hidden="true" />
                  <span className="ml-2 text-sm font-semibold sm:hidden">Remove</span>
                </button>
              </div>{" "}
              {isBackwards(t) ? (
                <p className="mt-2 border-2 border-border bg-soft-bad p-2 text-sm">This trip comes back before it leaves.</p>
              ) : null}{" "}
              {r ? (
                <p className={`mt-2 border-2 border-border p-2 text-sm ${VERDICT[r.verdict].tone}`}>
                  <b className="font-bold tabular-nums">{abroadWords(r)}</b>{" "}
                  <KeepWhole>{VERDICT[r.verdict].words}</KeepWhole>
                  {again ? <KeepWhole>{`. ${again}`}</KeepWhole> : null}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>{" "}
      <button type="button" onClick={() => setRows((all) => [...all, emptyRow()])} className="link mt-3 inline-flex min-h-11 items-center gap-2 font-semibold">
        <PlusIcon size={18} weight="bold" aria-hidden="true" /> Add a trip
      </button>
    </>
  );
}
