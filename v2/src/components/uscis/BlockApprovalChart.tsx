"use client";

import { useState, useSyncExternalStore } from "react";
import { formatWholeShare } from "@/lib/format";

import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { ChoiceRow } from "@/components/ui/choice-row";
import type { ChartSeries } from "@/lib/uscisSample";
import { wilsonInterval } from "@convex/lib/wilson";

const noSubscribe = () => () => {};


/** A phone draws at most this many dots; a longer series pools neighbouring blocks, so every block still shows. */
const PHONE_DOTS = 30;
const PHONE_W = 300;

interface Dot {
  block: string;
  last: string;
  counted: number;
  count: number;
  share: number;
  low: number;
  high: number;
}

/** Runs of neighbouring blocks, pooled: their cases added up, with the margin of the pooled share. */
function pooled(pts: Dot[]): Dot[] {
  const size = Math.ceil(pts.length / PHONE_DOTS);
  if (size <= 1) return pts;
  const out: Dot[] = [];
  for (let i = 0; i < pts.length; i += size) {
    const run = pts.slice(i, i + size);
    const counted = run.reduce((n, p) => n + p.counted, 0);
    const count = run.reduce((n, p) => n + p.count, 0);
    const margin = wilsonInterval(count, counted);
    out.push({
      block: run[0]!.block,
      last: run[run.length - 1]!.block,
      counted,
      count,
      share: counted ? count / counted : 0,
      low: margin ? margin.lo / 100 : 0,
      high: margin ? margin.hi / 100 : 0,
    });
  }
  return out;
}

/**
 * The approved share of each receipt block, one form at a time: a dot per block with its margin drawn as a line, and a
 * mark after the last block where the sample saw an approval. A dot opens its block's page. `highlight` rings one block
 * (the block page's own, which opens nothing).
 */
export function BlockApprovalChart({ series, highlight }: { series: ChartSeries[]; highlight?: string }) {
  const [form, setForm] = useState(series[0]?.form ?? "");
  // False in the server's HTML and the first client render: a tip shows only with JavaScript, so its words join in the
  // browser, and the dots are styled by one rule each (`.blk-dots`, globals.css). Both keep the page's weight down.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false);
  const s = series.find((x) => x.form === form) ?? series[0];
  if (!s) return null;
  const pts: Dot[] = s.points.map(([block, counted, count, share, low, high]) => ({ block, last: block, counted, count, share, low, high }));
  const step = 10;
  const L = 48, R = 12, T = 12, B = 44, H = 300;
  const W = Math.max(640, L + R + pts.length * step);
  const plotH = H - T - B;
  // Tenths of a unit: a margin's ends at full float precision were a fifth of each point's markup.
  const y = (v: number) => Math.round((T + (1 - v) * plotH) * 10) / 10;
  const x = (i: number) => L + i * step + step / 2;
  const stopAt = s.stopAfter ? pts.findIndex((p) => p.block === s.stopAfter) : -1;
  const few = pooled(pts);
  const size = Math.ceil(pts.length / Math.max(1, few.length));
  const step2 = (PHONE_W - L - R) / Math.max(1, few.length);
  const x2 = (i: number) => Math.round((L + i * step2 + step2 / 2) * 10) / 10;
  const holds = (d: Dot, block: string | undefined) => !!block && block >= d.block && block <= d.last;
  const label = `${s.form}: share approved in each receipt block`;
  const every = Math.max(1, Math.ceil(pts.length / 8));
  return (
    <div>
      {series.length > 1 ? (
        <ChoiceRow
          label="Form"
          options={series.map((x) => ({ value: x.form, label: x.form }))}
          value={s.form}
          onChange={setForm}
        />
      ) : null}{" "}
      {few.length < pts.length ? (
        <p className="mt-3 text-sm text-muted-foreground sm:hidden">{`Each dot here pools ${size} neighbouring blocks.`}</p>
      ) : null}{" "}
      <ChartTips label={label} scroll="" className="mt-4">
        <svg viewBox={`0 0 ${PHONE_W} ${H}`} className="blk-dots w-full sm:hidden" role="group" aria-label={label}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1={L} x2={PHONE_W - R} y1={y(t)} y2={y(t)} className="stroke-chart-sage" strokeWidth={1} />
              <text x={L - 8} y={y(t) + 5} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>
                {formatWholeShare(t)}
              </text>
            </g>
          ))}
          {stopAt >= 0 && stopAt < pts.length - 1 ? (
            <g>
              <line x1={L + (Math.floor(stopAt / size) + 1) * step2} x2={L + (Math.floor(stopAt / size) + 1) * step2} y1={T} y2={H - B} className="stroke-data-warn-ink" strokeWidth={2} strokeDasharray="4 4" />
              <text x={L + (Math.floor(stopAt / size) + 1) * step2 - 6} y={T + 14} textAnchor="end" className="fill-data-warn-ink font-mono" fontSize={14}>
                last approval
              </text>
            </g>
          ) : null}
          {[0, few.length - 1].map((i) => (
            <text key={`p-${i}`} x={i === 0 ? L : PHONE_W - R} y={H - 16} textAnchor={i === 0 ? "start" : "end"} className="fill-muted-foreground font-mono" fontSize={14}>
              {i === 0 ? few[0]!.block.slice(3) : few[i]!.last.slice(3)}
            </text>
          ))}
          {few.map((d, i) => {
            const name = d.block === d.last ? `Block ${d.block}` : `Blocks ${d.block} to ${d.last}`;
            const mine = holds(d, highlight);
            return (
              <ChartHit
                key={d.block}
                href={d.block === d.last && !mine ? `/uscis-receipt-blocks/${d.block}` : undefined}
                tip={!live ? "" : `${name}\n${d.count} of ${d.counted} sampled ${s.form} cases approved (${formatWholeShare(d.share)})\n95% margin: ${formatWholeShare(d.low)} to ${formatWholeShare(d.high)}${s.stopAfter && holds(d, s.stopAfter) && stopAt < pts.length - 1 ? "\nNo approvals seen after this run" : ""}`}
                x={L + i * step2}
                width={step2}
                y={T}
                height={plotH}
              >
                <line x1={x2(i)} x2={x2(i)} y1={y(d.high)} y2={y(d.low)} />
                <circle cx={x2(i)} cy={y(d.share)} r={mine ? 5 : 3} className={d.count > 0 ? undefined : "fill-muted-foreground"} />
                {mine ? <circle cx={x2(i)} cy={y(d.share)} r={8} className="fill-none stroke-foreground" strokeWidth={2} /> : null}
              </ChartHit>
            );
          })}
        </svg>{" "}
        <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: W }} className="blk-dots hidden w-full sm:block" role="group" aria-label={label}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="stroke-chart-sage" strokeWidth={1} />
              <text x={L - 8} y={y(t) + 5} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>
                {formatWholeShare(t)}
              </text>
            </g>
          ))}
          {stopAt >= 0 && stopAt < pts.length - 1 ? (
            <g>
              <line
                x1={x(stopAt) + step / 2}
                x2={x(stopAt) + step / 2}
                y1={T}
                y2={H - B}
                className="stroke-data-warn-ink"
                strokeWidth={2}
                strokeDasharray="4 4"
              />
              <text x={x(stopAt) + step / 2 + 6} y={T + 14} className="fill-data-warn-ink font-mono" fontSize={14}>
                no approvals seen after this
              </text>
            </g>
          ) : null}
          {pts.map((p, i) =>
            i % every === 0 ? (
              <text key={`l-${p.block}`} x={x(i)} y={H - 16} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={14}>
                {p.block.slice(3)}
              </text>
            ) : null,
          )}
          {pts.map((p, i) => {
            const tip = [
              `Block ${p.block}`,
              `${p.count} of ${p.counted} sampled ${s.form} cases approved (${formatWholeShare(p.share)})`,
              `95% margin: ${formatWholeShare(p.low)} to ${formatWholeShare(p.high)}`,
            ].join("\n");
            const mine = p.block === highlight;
            return (
              <ChartHit key={p.block} tip={live ? tip : ""} href={mine ? undefined : `/uscis-receipt-blocks/${p.block}`} x={L + i * step} width={step} y={T} height={plotH}>
                <line x1={x(i)} x2={x(i)} y1={y(p.high)} y2={y(p.low)} />
                <circle cx={x(i)} cy={y(p.share)} r={mine ? 6 : 4} className={p.count > 0 ? undefined : "fill-muted-foreground"} />
                {mine ? <circle cx={x(i)} cy={y(p.share)} r={9} className="fill-none stroke-foreground" strokeWidth={2} /> : null}
              </ChartHit>
            );
          })}
        </svg>
      </ChartTips>
    </div>
  );
}
