import { ChartHit, hitSpan } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { MiddleHalfBar } from "@/components/community/MiddleHalfBar";
import { cn } from "@/lib/utils";
import { formatInt, formatWholeShare } from "@convex/lib/format";

/**
 * The small picture inside a summary figure: what the number measures, drawn.
 *
 * A figure that moves gets a spark line, and a figure that is a share of
 * something gets a split bar. Neither stands alone: the figure's chip and its
 * note say the same thing in words, so a spark line without tips is hidden from
 * a screen reader and the split bar carries one sentence as its name.
 */

/**
 * A line of how a figure has moved, oldest first, with the newest point marked. No axes: the number above is the
 * scale. With `label` and a tip for every value, each point reads out on hover, tap or arrow key.
 */
export function Spark({ values, className, label, tips }: { values: readonly number[]; className?: string; label?: string; tips?: readonly string[] }) {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return null;
  const w = 120;
  const h = 32;
  const pad = 4;
  const min = Math.min(...clean);
  const span = Math.max(...clean) - min || 1;
  const pts = clean.map((v, i) => ({
    x: pad + (i * (w - 2 * pad)) / (clean.length - 1),
    y: h - pad - ((v - min) / span) * (h - 2 * pad),
  }));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1]!;
  const read = label && tips && tips.length === values.length && clean.length === values.length ? { label, tips } : null;
  const svg = (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      {...(read ? { role: "group", "aria-label": read.label } : { "aria-hidden": true, focusable: false })}
      className={cn("block max-w-full overflow-visible", className)}
    >
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {/* "Now": the one lime mark, with an ink edge so it reads on paper (lime alone is 2:1). */}
      <circle cx={last.x} cy={last.y} r="3.5" fill="var(--primary)" stroke="currentColor" strokeWidth="1.5" />
      {read
        ? pts.map((p, i) => (
            <ChartHit key={i} tip={read.tips[i]!} {...hitSpan(i, pts.length, (n) => pts[n]!.x, 0, w)} y={0} height={h} cx={p.x} cy={p.y} r={3.5} />
          ))
        : null}
    </svg>
  );
  return read ? (
    <ChartTips label={read.label} className="w-fit max-w-full">
      {svg}
    </ChartTips>
  ) : (
    svg
  );
}

const PART = {
  good: "bg-data-good",
  wait: "bg-data-warn",
  bad: "bg-data-bad",
  withdrawn: "bg-chart-purple",
  info: "bg-data-info",
  /** Several outcomes counted together, as a block's status bar draws them. */
  mixed: "bg-chart-sage",
  none: "bg-data-none",
} as const;

export interface SplitPart {
  value: number;
  tone: keyof typeof PART;
}

/**
 * One bar cut by share, in the site's status colours (certified green, denied red,
 * waiting yellow, withdrawn purple; blue for a plain share). `label` is the whole picture in a sentence, read in place of the bar.
 * A part too small to see still gets 2px, so "some" never draws as "none".
 */
export function SplitBar({ parts, label, className }: { parts: readonly SplitPart[]; label: string; className?: string }) {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((n, p) => n + p.value, 0);
  if (total <= 0) return null;
  return (
    <div role="img" aria-label={label} className={cn("flex h-3 w-full max-w-[12rem] gap-px border-2 border-border bg-border", className)}>
      {shown.map((p, i) => (
        <span key={i} className={cn("block h-full min-w-[2px]", PART[p.tone])} style={{ flexGrow: p.value, flexBasis: 0 }} />
      ))}
    </div>
  );
}

/**
 * A wait on one scale from day zero: the middle half as a band, the median as a tick, and everyone's median as a ring
 * where there's one to set it against. The figure's note says the same numbers in words.
 */
export function SpreadBar({ p25, median, p75, everyone, max }: { p25: number; median: number; p75: number; everyone?: number; max?: number }) {
  // Cards read side by side share one `max`, so their bars compare.
  const top = Math.max(max ?? 0, p75, everyone ?? 0, 1) * 1.1;
  return (
    <span className="block w-full max-w-[12rem]">
      <MiddleHalfBar
        s={{ p25, median, p75 }}
        pct={(d) => `${((d / top) * 100).toFixed(1)}%`}
        marks={everyone === undefined ? [] : [{ name: "Everyone's median", days: everyone, value: `${formatInt(everyone)} days`, kind: "measured" }]}
      />
    </span>
  );
}

/**
 * How much of one filing month DOL has decided (green) and how much still waits (yellow), with the share in words
 * under it. `caption={false}` draws the bar alone, for a figure whose note already says the share. The caller
 * checks there are cases first: a figure with nothing to draw passes no picture at all.
 */
export function DecidedShare({
  monthName,
  decided,
  pending,
  caption = true,
}: {
  monthName: string;
  decided: number;
  pending: number;
  caption?: boolean;
}) {
  const all = decided + pending;
  if (all <= 0) return null;
  const done = formatWholeShare(decided / all);
  return (
    <>
      <SplitBar
        parts={[
          { value: decided, tone: "good" },
          { value: pending, tone: "wait" },
        ]}
        label={`${done} of the cases filed in ${monthName} are decided and ${formatWholeShare(pending / all)} are still waiting`}
      />{" "}
      {caption ? <span className="mt-1.5 block text-sm font-semibold">{done} decided </span> : null}
    </>
  );
}
