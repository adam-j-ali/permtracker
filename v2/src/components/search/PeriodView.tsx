"use client";

import { PeriodBars } from "./PeriodBars";
import { GROUP_FILL } from "./searchParts";
import { ChoiceRow } from "@/components/ui/choice-row";
import { GRAIN_LABEL, GROUP_ORDER, LENS_LABEL, type SearchView } from "@/lib/search/address";
import type { SeriesPoint } from "@/lib/search/engine";
import { GRAINS, type Grain, type Period } from "@/lib/search/periods";
import type { Lens } from "@/lib/search/plan";
import type { Program } from "@/lib/search/query";
import { groupLabel } from "@/lib/search/words";

export { tickAt, tickOf } from "./PeriodBars";

/** DOL's cases as bars: each period split by status, counted by the day the cases were filed or decided. */

const LENS_OPTIONS = (["filed", "decided"] as const).map((l) => ({ value: l, label: LENS_LABEL[l] }));
const GRAIN_OPTIONS = GRAINS.map((g) => ({ value: g, label: GRAIN_LABEL[g] }));

export function PeriodView({
  points,
  failed,
  view,
  onView,
  onPick,
  note,
  marked,
  programs = [],
}: {
  /** The programs picked, so each status reads in their own word. */
  programs?: readonly Program[];
  points: SeriesPoint[] | undefined;
  failed: boolean;
  view: SearchView;
  onView: (next: SearchView) => void;
  /** List one period's cases. */
  onPick: (period: Period) => void;
  note?: string;
  marked?: { base: string; against: string } | null;
}) {
  const legend = GROUP_ORDER.map((g) => ({ key: g, label: groupLabel(g, programs), fill: GROUP_FILL[g] }));
  const filed = view.lens === "filed";
  return (
    <PeriodBars
      title="Cases by period"
      controls={
        <>
          <ChoiceRow<Lens>
            label="Count by the day each case was"
            options={LENS_OPTIONS.map((o) => ({ ...o, label: o.value === "filed" ? "Filed" : "Decided" }))}
            value={view.lens}
            onChange={(lens) => onView({ ...view, lens })}
          />{" "}
          <ChoiceRow<Grain> label="One bar per" options={GRAIN_OPTIONS} value={view.grain} onChange={(grain) => onView({ ...view, grain })} />
        </>
      }
      points={points?.map((p) => ({ ...p, parts: legend.map((g) => ({ ...g, n: p.counts[g.key] })) }))}
      failed={failed}
      failedWords="The bars couldn't be counted just now. Try again in a moment, or pick a longer period."
      emptyWords={`No case in this search has a ${filed ? "filing" : "decision"} date to count by.`}
      legend={legend}
      noun="cases"
      verb={filed ? "Filed in" : "Decided in"}
      grain={view.grain}
      onPick={onPick}
      note={note}
      currentNote={`The hatched bar is the period still under way: its count grows as ${filed ? "new filings show up in DOL's record" : "DOL decides more cases"}.`}
      marked={marked}
    />
  );
}
