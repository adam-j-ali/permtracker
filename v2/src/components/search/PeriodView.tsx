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

/** What the two dates are for a search of receipts alone: the month USCIS received one, the day the sample saw it decided. */
const RECEIPT_DATES: Record<Lens, { choice: string; verb: string }> = {
  filed: { choice: "Received", verb: "Received in" },
  decided: { choice: "Seen decided", verb: "Seen decided in" },
};
const CASE_DATES: Record<Lens, { choice: string; verb: string }> = {
  filed: { choice: "Filed", verb: LENS_LABEL.filed },
  decided: { choice: "Decided", verb: LENS_LABEL.decided },
};

export function PeriodView({
  points,
  failed,
  view,
  onView,
  onPick,
  note,
  marked,
  programs = [],
  grain,
  grains = GRAINS,
  receipts = null,
}: {
  /** The bars' grain: the view's, or months where dates go no finer. */
  grain?: Grain;
  grains?: readonly Grain[];
  /** The USCIS sample's receipts are among what's counted, or all of it. */
  receipts?: "only" | "some" | null;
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
  const dates = receipts === "only" ? RECEIPT_DATES : CASE_DATES;
  const shown = grain ?? view.grain;
  const sample = receipts
    ? "USCIS receipts are the ones our sample checked: counted by the month USCIS received each, or by the day the sample first saw it decided."
    : null;
  const said = [note, sample].filter(Boolean).join(" ") || undefined;
  return (
    <PeriodBars
      title="Cases by period"
      controls={
        <>
          <ChoiceRow<Lens>
            label="Count by the day each case was"
            options={(["filed", "decided"] as const).map((l) => ({ value: l, label: dates[l].choice }))}
            value={view.lens}
            onChange={(lens) => onView({ ...view, lens })}
          />{" "}
          <ChoiceRow<Grain>
            label="One bar per"
            options={grains.map((g) => ({ value: g, label: GRAIN_LABEL[g] }))}
            value={shown}
            onChange={(g) => onView({ ...view, grain: g })}
          />
        </>
      }
      points={points?.map((p) => ({ ...p, parts: legend.map((g) => ({ ...g, n: p.counts[g.key] })) }))}
      failed={failed}
      failedWords="The bars couldn't be counted just now. Try again in a moment, or pick a longer period."
      emptyWords={`No case in this search has a ${receipts === "only" ? (filed ? "received" : "seen decision") : filed ? "filing" : "decision"} date to count by.`}
      legend={legend}
      noun="cases"
      verb={dates[view.lens].verb}
      grain={shown}
      onPick={onPick}
      note={said}
      currentNote={`The hatched bar is the period still under way: its count grows as ${receipts === "only" ? "our sample checks more receipts" : filed ? "new filings show up in DOL's record" : "DOL decides more cases"}.`}
      marked={marked}
    />
  );
}
