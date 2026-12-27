import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatShareOf } from "@convex/lib/format";
import { cn } from "@/lib/utils";

export interface RingPart {
  key: string;
  label: string;
  value: number;
  /** A CSS colour: a chart ground (`var(--chart-blue)`), or `var(--primary)` for the reader's own. */
  color: string;
  /** Time or cases that belong to none of the named parts: drawn on the plain ground. */
  rest?: boolean;
}

const SIZE = 200;
const OUTER = 97;
const INNER = 60;

const at = (r: number, turn: number): string => {
  const a = (turn - 0.25) * 2 * Math.PI;
  return `${(SIZE / 2 + r * Math.cos(a)).toFixed(2)} ${(SIZE / 2 + r * Math.sin(a)).toFixed(2)}`;
};

/** One part of the ring from `from` to `to`, in turns. A whole ring is drawn as two halves: an arc can't end where it starts. */
function slice(from: number, to: number): string {
  if (to - from >= 0.9999) return `${slice(0, 0.5)} ${slice(0.5, 0.9998)}`;
  const big = to - from > 0.5 ? 1 : 0;
  return `M ${at(OUTER, from)} A ${OUTER} ${OUTER} 0 ${big} 1 ${at(OUTER, to)} L ${at(INNER, to)} A ${INNER} ${INNER} 0 ${big} 0 ${at(INNER, from)} Z`;
}

/**
 * Parts of one whole as a ring, with the whole in its middle and a list beside it that carries every figure: for a
 * handful of parts whose shares are the answer (where the days went, how the cases stand). The ring is a picture, so the
 * list is the data; a part under a pointer or a finger says its own figure. Five or six parts at most, and never a
 * series over time: that's a line or bars.
 */
export function RingChart({
  parts,
  label,
  children,
  say = (n) => n.toLocaleString("en-US"),
  className,
}: {
  parts: readonly RingPart[];
  /** What the ring shows, for the keyboard's focus. */
  label: string;
  /** The middle: the whole, in one figure and a word. */
  children: ReactNode;
  /** A part's figure in words: "182 days". */
  say?: (value: number) => string;
  className?: string;
}): ReactNode {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((sum, p) => sum + p.value, 0);
  if (total === 0) return null;
  const before = (n: number) => shown.slice(0, n).reduce((sum, p) => sum + p.value, 0) / total;
  const drawn = shown.map((p, i) => ({ ...p, from: before(i), to: before(i + 1) }));
  return (
    <div className={cn("grid grid-cols-1 items-center gap-5 min-[420px]:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-7", className)}>
      <ChartTips label={label} className="mx-auto w-full max-w-44">
        <div className="relative">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block h-auto w-full" aria-hidden="true">
            {drawn.map((p) => (
              <path
                key={p.key}
                d={slice(p.from, p.to)}
                style={{ fill: p.rest ? "var(--muted)" : p.color, stroke: "var(--foreground)" }}
                strokeWidth={1.75}
                strokeLinejoin="round"
                data-tip={`${p.label}\n${say(p.value)}\n${formatShareOf(p.value, total)} of the whole`}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-[21%] flex flex-col items-center justify-center text-center">{children}</div>
        </div>
      </ChartTips>{" "}
      <ul className="min-w-0 space-y-2">
        {shown.map((p) => (
          <Fragment key={p.key}>
            {" "}
            <li className="flex items-baseline gap-2.5 text-base">
              <span aria-hidden="true" className="size-4 shrink-0 translate-y-0.5 border-2 border-foreground" style={{ background: p.rest ? "var(--muted)" : p.color }} />{" "}
              <span className="min-w-0 flex-1 leading-tight">
                <KeepWhole>{p.label}</KeepWhole>
              </span>{" "}
              <span className="whitespace-nowrap font-bold tabular-nums">{say(p.value)}</span>
            </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
