"use client";

import { CompareBox, type Compared } from "./CompareBox";
import { GROUP_FILL, type CompareWire } from "./searchParts";
import { GROUP_ORDER, type SearchView } from "@/lib/search/address";
import { PRESETS, type Preset } from "@/lib/search/compare";
import type { SeriesPoint } from "@/lib/search/engine";
import type { Program } from "@/lib/search/query";
import { groupLabel } from "@/lib/search/words";

export { changeWords } from "./CompareBox";

/** DOL's cases compared to before: the two periods' totals and each status's. */
export function ComparePanel({
  view,
  onView,
  points,
  answer,
  failed,
  programs = [],
  presets = PRESETS,
}: {
  presets?: readonly Preset[];
  /** The programs picked, so each status reads in their own word. */
  programs?: readonly Program[];
  view: SearchView;
  onView: (next: SearchView) => void;
  /** The bars' periods, to centre the comparison on one of them. */
  points: SeriesPoint[] | undefined;
  answer: CompareWire | undefined;
  failed: boolean;
}) {
  const compared: Compared | undefined = answer && {
    label: answer.label,
    toDate: answer.toDate,
    base: answer.base,
    against: answer.against,
    change: answer.change.total,
    rows: GROUP_ORDER.filter((g) => answer.base.counts[g] > 0 || answer.against.counts[g] > 0).map((g) => ({
      key: g,
      label: groupLabel(g, programs),
      fill: GROUP_FILL[g],
      base: answer.base.counts[g],
      against: answer.against.counts[g],
      change: answer.change.byGroup[g],
    })),
  };
  return (
    <CompareBox
      presets={presets}
      value={view.compare && presets.includes(view.compare) ? view.compare : null}
      onCompare={(compare) => onView({ ...view, compare })}
      periods={[...(points ?? [])].reverse().map((p) => ({ start: p.period.start, label: p.label }))}
      focus={view.focus}
      onFocus={(focus) => onView({ ...view, focus })}
      currentLabel="The one under way now"
      answer={compared}
      failed={failed}
      rowHeading="Status"
    />
  );
}
