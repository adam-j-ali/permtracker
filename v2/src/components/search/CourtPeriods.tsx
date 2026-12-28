"use client";

import { CompareBox, type Compared } from "./CompareBox";
import { PeriodBars } from "./PeriodBars";
import type { CourtWire } from "./searchParts";
import { keepWhole } from "@/components/ui/keep-whole";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { apiUrl, type SearchView } from "@/lib/search/address";
import { change } from "@/lib/search/compare";
import { MEASURE_LABEL, type CourtRow } from "@/lib/search/courts";
import { periodLabel, periodOf, type Period } from "@/lib/search/periods";
import { PER_MAX, type SearchQuery } from "@/lib/search/query";
import { shortDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * The court decisions over time: a bar a fiscal year and two fiscal years side by side, counted from the same counts
 * as the court view. EOIR's counts hold whole years, so a part year is drawn as still growing and never compared.
 */

/** Each figure the comparison shows, read from a year's sums. */
const FIGURES: readonly { key: string; label: string; of: (r: CourtRow) => number }[] = [
  { key: "decisions", label: MEASURE_LABEL.decisions, of: (r) => r.decisions },
  { key: "removed", label: MEASURE_LABEL.removed, of: (r) => r.outcomes.removal },
  { key: "relief_or_protection", label: MEASURE_LABEL.relief_or_protection, of: (r) => r.outcomes.relief + r.outcomes.protection },
  { key: "voluntary_departure", label: MEASURE_LABEL.voluntary_departure, of: (r) => r.outcomes.voluntary_departure },
  { key: "terminated", label: MEASURE_LABEL.terminated, of: (r) => r.outcomes.terminated },
  { key: "in_absentia", label: MEASURE_LABEL.in_absentia, of: (r) => r.removedInAbsentia },
];

const yearOf = (fy: number) => periodOf(`${fy}-09-30`, "fy");

export function CourtPeriods({
  query,
  view,
  onChange,
  heading,
}: {
  query: SearchQuery;
  view: SearchView;
  onChange: (query: SearchQuery, view: SearchView) => void;
  heading?: React.ReactNode;
}) {
  const asked: SearchQuery = { ...query, page: 1, per: PER_MAX, court: { ...query.court, group: ["fy"], sort: { key: "fy", dir: "asc" } } };
  const answer = usePublicQuery<CourtWire>(apiUrl("courts", asked));
  const data = answer.data;
  const whole = data?.fy ?? null;
  const rows = (data?.rows ?? []).filter((r) => r.key.fy);
  const byFy = new Map(rows.map((r) => [Number(r.key.fy), r]));
  const points = rows.map((r) => {
    const fy = Number(r.key.fy);
    const period = yearOf(fy);
    return { period, label: periodLabel(period), current: whole !== null && fy > whole, parts: [{ key: "decisions", label: MEASURE_LABEL.decisions, fill: "bg-chart-blue", n: r.decisions }], total: r.decisions };
  });
  const full = points.filter((p) => !p.current);
  const on = view.compare === "previous";
  const focusFy = view.focus ? Number(periodOf(view.focus, "fy").end.slice(0, 4)) : whole;
  const base = focusFy !== null && (whole === null || focusFy <= whole) ? byFy.get(focusFy) : undefined;
  const before = base && focusFy !== null ? byFy.get(focusFy - 1) : undefined;
  const comparison: Compared | undefined =
    on && base && before && focusFy !== null
      ? {
          label: `${periodLabel(yearOf(focusFy))} vs ${periodLabel(yearOf(focusFy - 1))}`,
          toDate: false,
          base: { label: periodLabel(yearOf(focusFy)), total: base.decisions },
          against: { label: periodLabel(yearOf(focusFy - 1)), total: before.decisions },
          change: change(base.decisions, before.decisions),
          rows: FIGURES.map((f) => ({ key: f.key, label: f.label, base: f.of(base), against: f.of(before), change: change(f.of(base), f.of(before)) })),
        }
      : undefined;
  const listYear = (p: Period) =>
    onChange({ ...query, page: 1, court: { ...query.court, filters: { ...query.court.filters, fy: [p.end.slice(0, 4)] } } }, { ...view, mode: "list", compare: null, focus: null });

  return (
    <section aria-labelledby="court-periods-heading" className="scroll-mt-24">
      <h2 id="court-periods-heading" className={cn(SECTION_TITLE, !heading && "sr-only")}>
        Court decisions by fiscal year
      </h2>{" "}
      {heading}{" "}
      <div className="mt-6">
        <PeriodBars
          title="Court decisions by fiscal year"
          controls={<p className="text-sm text-soft">EOIR&apos;s counts are kept by the fiscal year a case was decided, October to September.</p>}
          points={data ? points : undefined}
          failed={answer.failed}
          failedWords={answer.failure?.message ?? "The court decisions couldn't be counted just now."}
          emptyWords="No court decision matches this search."
          legend={[]}
          noun="decisions"
          verb="Decided in"
          grain="fy"
          onPick={listYear}
          note={data?.asOf ? `From EOIR's case file dated ${shortDate(data.asOf)}.` : undefined}
          currentNote="The hatched bar is a fiscal year EOIR's file doesn't cover to its end: its count is still growing."
          marked={comparison && focusFy !== null ? { base: yearOf(focusFy).start, against: yearOf(focusFy - 1).start } : null}
        />
      </div>{" "}
      <CompareBox
        presets={["previous"]}
        value={on ? "previous" : null}
        onCompare={(next) => onChange(query, { ...view, compare: next })}
        periods={[...full].reverse().map((p) => ({ start: p.period.start, label: p.label }))}
        focus={view.focus}
        onFocus={(focus) => onChange(query, { ...view, focus })}
        currentLabel="The newest whole year"
        answer={comparison}
        unavailable={data && !comparison ? "Two whole years of this search aren't held, so there is nothing to compare." : undefined}
        failed={answer.failed}
        rowHeading="Figure"
      />
      {data && on && !comparison ? <p className="mt-2 text-sm text-soft">Two whole years of this search aren&apos;t held, so there is nothing to compare.</p> : null}
      <p className="mt-6 max-w-3xl text-sm text-soft">{keepWhole("From EOIR's monthly case file, counted by the decisions it records.")}</p>
    </section>
  );
}
