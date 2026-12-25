"use client";

import { useState, type ReactNode } from "react";

import { EntityStateMap } from "@/components/entities/EntityStateMap";
import { DataView } from "@/components/tools/DataView";
import { StatePayList } from "@/components/tools/StatePayList";
import { LadderTable } from "@/components/wages/LadderTable";
import type { MapEra } from "@/lib/stateMap";
import { stateName } from "@/lib/usStateNames";
import type { Ladder } from "@/lib/wageLadder";
import { cn } from "@/lib/utils";

/**
 * Where a job is filed and what each state pays, as one figure: the map counts its filings, the bars beside it are the
 * pay, and a state picked on either is marked on both. `places` (the busiest states and cities) keeps its place beside
 * the map. A job without a map still shows its bars, which pick nothing then.
 */
export function JobStates({ eras, pay, places }: { eras: MapEra[]; pay: Ladder[]; places?: ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  const map = eras.length > 0;
  return (
    <>
      <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:[&>*:only-child]:col-span-2">
        {map ? <EntityStateMap eras={eras} label="Filings by worksite state" picked={picked} onPick={setPicked} /> : null}
        {places}
      </div>{" "}
      {pay.length >= 2 ? (
        <div className={cn((map || places) && "mt-10")}>
          <h3 className="mb-2 font-heading text-xl font-bold">What each state pays</h3>{" "}
          <DataView
            label="What each state pays"
            chart={
              <StatePayList
                states={pay}
                unit="certified cases"
                picked={picked}
                onPick={map ? (s) => setPicked((p) => (p === s ? null : s)) : undefined}
              />
            }
            table={<LadderTable ladders={pay.map((l) => ({ ...l, label: stateName(l.key) }))} subjectLabel="State" />}
          />
        </div>
      ) : null}
    </>
  );
}
