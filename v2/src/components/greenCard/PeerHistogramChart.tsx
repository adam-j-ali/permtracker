import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { formatInt } from "@/lib/format";
import type { PeerBar, PeerHistogram } from "@/lib/greenCard/pictures";

/**
 * How long people's same step took, as bars a reader already knows: one bar per span of days, its height the people who
 * took that long, the person's own bar in lime (lime marks you). The answer comes first in one sentence; each bar's tip
 * and the table under it carry the exact counts.
 */
export function PeerHistogramChart({ h, days, step, of = "people", since = "filing", answered = false }: { h: PeerHistogram; days: number; step: string | null; /** Whose days: people who reported theirs, or DOL's cases. */ of?: "people" | "cases"; /** The day the count starts on. */ since?: string; /** The caller has already said the answer. */ answered?: boolean }) {
  const one = of === "cases" ? "case" : "person";
  const span = (b: PeerBar) => (b.to === null ? `${formatInt(b.from)} days or more` : `${formatInt(b.from)} to ${formatInt(b.to)} days`);
  const columns: Column[] = h.bars.map((b) => ({
    key: String(b.from),
    label: span(b),
    value: b.n,
    now: b.you,
    ...(b.you ? { top: "You" } : {}),
    tip: [span(b), `${formatInt(b.n)} ${b.n === 1 ? one : of}`, ...(b.you ? [`You're here, at day ${formatInt(days)}`] : [])].join("\n"),
  }));
  const last = h.bars[h.bars.length - 1]!;
  return (
    <div className={answered ? "mt-1" : "mt-4"}>
      {answered ? null : (
        <p className="text-base font-semibold" data-answer="">
          {h.words}
        </p>
      )}{" "}
      <ColumnChart
        className="mt-3"
        columns={columns}
        label={`How long ${step ?? "this step"} took for ${formatInt(h.total)} ${of}, in days from ${since}`}
        first="Day 0"
        last={`${formatInt(last.from)}+ days`}
        unit={of}
        showMax={false}
      />{" "}
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-4 border-2 border-foreground bg-primary" /> You
        </span>{" "}
        <span>{`Each bar: ${of} ${of === "cases" ? "that" : "who"} took that many days`}</span>
      </p>
    </div>
  );
}
