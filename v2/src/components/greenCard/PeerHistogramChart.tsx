import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { formatInt } from "@/lib/format";
import type { PeerBar, PeerHistogram } from "@/lib/greenCard/pictures";

/**
 * How long people's same step took, as bars a reader already knows: one bar per span of days, its height the people who
 * took that long, the person's own bar in lime (lime marks you). The answer comes first in one sentence; each bar's tip
 * and the table under it carry the exact counts.
 */
export function PeerHistogramChart({ h, days, step }: { h: PeerHistogram; days: number; step: string | null }) {
  const span = (b: PeerBar) => (b.to === null ? `${formatInt(b.from)} days or more` : `${formatInt(b.from)} to ${formatInt(b.to)} days`);
  const columns: Column[] = h.bars.map((b) => ({
    key: String(b.from),
    label: span(b),
    value: b.n,
    now: b.you,
    tip: [span(b), `${formatInt(b.n)} ${b.n === 1 ? "person" : "people"}`, ...(b.you ? [`You're here, at day ${formatInt(days)}`] : [])].join("\n"),
  }));
  const last = h.bars[h.bars.length - 1]!;
  return (
    <div className="mt-4">
      <p className="text-base font-semibold" data-answer="">
        {h.words}
      </p>{" "}
      <ColumnChart
        className="mt-3"
        columns={columns}
        label={`How long ${step ?? "this step"} took for ${formatInt(h.total)} people, in days from filing`}
        first="Day 0"
        last={`${formatInt(last.from)}+ days`}
        unit="people"
        showMax={false}
      />{" "}
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-4 border-2 border-foreground bg-primary" /> You
        </span>{" "}
        <span>Each bar: people who took that many days</span>
      </p>
    </div>
  );
}
