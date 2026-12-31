"use client";

/**
 * The RFE page's columns. Client components, so the page's data carries the counts once, never every rect a second time.
 */
import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { twoPlaces } from "@/components/data/linePath";
import { searchRows } from "@/lib/search/rowsHref";
import { formatInt } from "@/lib/format";
import { pct, share } from "@/lib/uscisRfe";
import { MONTH_NAMES } from "@convex/lib/months";

import type { RfeMonthCounts } from "@/components/uscis/RfeByMonthAnswer";

/** A bar's ink cap, in the drawing's own units: the 2px edge the site's column chart gives its soft fills. */
const CAP = 2;

/**
 * H-1B decisions with an RFE, one column a month. The column's height is the
 * share of the month's decisions that had an RFE (blue); the green part at its
 * foot is the ones approved after it. One `<text>` per label with a trailing
 * space inside, because SVG text glues like any text. Drawn for a phone, a
 * tablet and a computer, each shown by the room the box has, so every month
 * fits and its labels stay 14px or more.
 */
export function RfeMonthChart({ months, label }: { months: readonly RfeMonthCounts[]; label: string }) {
  const H = 300, L = 48, R = 8, T = 12, B = 40;
  const points = months.map(([key, completions, rfeCompletions, rfeApproved]) => {
    const [year, month] = key.split("-").map(Number) as [number, number];
    return {
      key,
      month,
      fy: month >= 10 ? year + 1 : year,
      name: `${MONTH_NAMES[month - 1]} ${year}`,
      completions,
      rfeCompletions,
      rfeApproved,
      rfeShare: share(rfeCompletions, completions),
      approvedAfterRfeOfAll: share(rfeApproved, completions),
    };
  });
  const top = Math.max(10, Math.ceil(Math.max(0, ...points.map((p) => (p.rfeShare ?? 0) * 100)) / 10) * 10);
  const plotH = H - T - B;
  const y = (share: number) => twoPlaces(T + (1 - (share * 100) / top) * plotH);
  const ticks = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10);
  const octobers = points.map((p, i) => ({ p, i })).filter(({ p }) => p.month === 10);
  const draw = (W: number, labelEvery: number, box: string) => {
    const bw = (W - L - R) / Math.max(points.length, 1);
    const at = (i: number) => twoPlaces(L + i * bw);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${box}`} role="group" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t / 100)} y2={y(t / 100)} className="stroke-chart-sage" strokeWidth={1} />
            <text x={L - 8} y={twoPlaces(y(t / 100) + 5)} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>{`${t}%`}{" "}</text>
          </g>
        ))}
        {octobers.map(({ p, i }, n) => (
          <g key={`fy-${p.fy}`}>
            <line x1={at(i)} x2={at(i)} y1={T} y2={H - B} className="stroke-chart-sage" strokeWidth={1} />
            {n % labelEvery === 0 ? <text x={twoPlaces(L + i * bw + 3)} y={H - 14} className="fill-muted-foreground font-mono" fontSize={14}>{`FY${String(p.fy).slice(2)}`}{" "}</text> : null}
          </g>
        ))}
        {points.map((p, i) => {
          const share = p.rfeShare ?? 0;
          const ok = p.approvedAfterRfeOfAll ?? 0;
          const x = twoPlaces(L + i * bw + 0.5);
          const w = twoPlaces(Math.max(bw - 1, 1));
          const tip = [
            p.name,
            `${pct(p.rfeShare)} of ${formatInt(p.completions)} decisions had an RFE`,
            p.rfeCompletions > 0
              ? `${formatInt(p.rfeApproved)} of those ${formatInt(p.rfeCompletions)} were approved (${pct(p.rfeApproved / p.rfeCompletions)})`
              : "none had an RFE",
          ].join("\n");
          return (
            <ChartHit key={p.key} tip={tip} x={at(i)} width={twoPlaces(bw)} y={T} height={plotH}>
              <rect x={x} y={y(share)} width={w} height={twoPlaces((share * 100 * plotH) / top)} className="fill-chart-blue" />
              <rect x={x} y={y(ok)} width={w} height={twoPlaces((ok * 100 * plotH) / top)} className="fill-chart-green" />
              {/* Ink caps: the soft fills sit near 1.2:1 on paper, under WCAG 1.4.11's 3:1 for a mark; the caps pass. */}
              {share > 0 ? <rect x={x} y={y(share)} width={w} height={CAP} className="fill-data-info-ink" /> : null}
              {ok > 0 ? <rect x={x} y={y(ok)} width={w} height={CAP} className="fill-data-good-ink" /> : null}
            </ChartHit>
          );
        })}
      </svg>
    );
  };
  return (
    <ChartTips label={label} className="@container">
      {draw(300, Math.max(1, Math.ceil(octobers.length / 5)), "@[34rem]:hidden")}{" "}
      {draw(540, Math.max(1, Math.ceil(octobers.length / 10)), "hidden @[34rem]:block @[47rem]:hidden")}{" "}
      {draw(760, 1, "hidden @[47rem]:block")}
    </ChartTips>
  );
}

/** A fiscal year's decisions, those with an RFE, the share of those approved, and how many months are held (12 when whole). */
export type RfeYearCounts = [fy: number, decided: number, rfe: number, approvedAfterRfe: number | null, months: number];

/** One visa's RFE share by fiscal year, on the scale every card shares. `search` opens each year's months in the search. */
export function RfeYearBars({ label, visa, years, top, search }: { label: string; visa: string; years: RfeYearCounts[]; top: number; search: boolean }) {
  const W = 320, H = 96, B = 22;
  const bw = W / Math.max(years.length, 1);
  return (
    <ChartTips label={`${label}: RFE share by fiscal year`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="group" aria-label={`${label}: RFE share by fiscal year`}>
        {years.map(([fy, completions, rfeCompletions, approvedAfterRfe, held], i) => {
          const rfeShare = share(rfeCompletions, completions);
          const h = top > 0 ? twoPlaces(((H - B) * (rfeShare ?? 0)) / top) : 0;
          const x = twoPlaces(i * bw + 1);
          const w = twoPlaces(Math.max(bw - 2, 1));
          const tip = [
            `${label}, FY${fy}${held === 12 ? "" : ` (${held} months)`}`,
            `${pct(rfeShare)} of ${formatInt(completions)} decisions had an RFE`,
            rfeCompletions > 0 ? `${pct(approvedAfterRfe)} of those approved` : "none had an RFE",
          ].join("\n");
          return (
            <ChartHit key={fy} tip={tip} href={search ? searchRows("uscis-i129-rfe", { visa, fy: String(fy) }) : undefined} opens={`${label} months in FY${fy}`} x={twoPlaces(i * bw)} width={twoPlaces(bw)} y={0} height={H - B}>
              <rect x={x} y={twoPlaces(H - B - h)} width={w} height={h} className="fill-chart-blue" />
              {h > 0 ? <rect x={x} y={twoPlaces(H - B - h)} width={w} height={CAP} className="fill-data-info-ink" /> : null}
            </ChartHit>
          );
        })}
        {years.length > 0 ? (
          <>
            <text x={0} y={H - 4} className="fill-muted-foreground font-mono" fontSize={14}>{`FY${years[0]![0]}`}{" "}</text>
            <text x={W} y={H - 4} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>{`FY${years[years.length - 1]![0]}`}{" "}</text>
          </>
        ) : null}
      </svg>
    </ChartTips>
  );
}
