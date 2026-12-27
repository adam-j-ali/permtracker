import { Fragment, type ReactNode } from "react";
import Link from "next/link";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { shareMark } from "@/components/ui/share-mark";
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
  /** The page of the cases it counts: the part opens it, and so does its name in the list. */
  href?: string;
  /** Under its name in the list: what it holds, a margin, a mark for the reader's own part. */
  note?: ReactNode;
  /** Its own readout, for a part with more to say than its figure and share. */
  tip?: string;
}

const SIZE = 200;
const OUTER = 97;
const INNER = 60;

const at = (r: number, turn: number): string => {
  const a = (turn - 0.25) * 2 * Math.PI;
  return `${(SIZE / 2 + r * Math.cos(a)).toFixed(2)} ${(SIZE / 2 + r * Math.sin(a)).toFixed(2)}`;
};

/** A chart ground's class as the colour an SVG fills with: "bg-chart-red" to "var(--chart-red)". */
export const groundColor = (tone: string): string => `var(--${tone.replace(/^bg-/, "")})`;

/** A circle in two arcs, since one can't end where it starts. The inner one runs the other way, which cuts the hole. */
const circle = (r: number, sweep: 0 | 1): string => `M ${at(r, 0)} A ${r} ${r} 0 1 ${sweep} ${at(r, 0.5)} A ${r} ${r} 0 1 ${sweep} ${at(r, 0)} Z`;

/** One part of the ring from `from` to `to`, in turns. A part that is the whole has no seam: a line across it reads as a split. */
export function slice(from: number, to: number): string {
  if (to - from >= 0.9999) return `${circle(OUTER, 1)} ${circle(INNER, 0)}`;
  const big = to - from > 0.5 ? 1 : 0;
  return `M ${at(OUTER, from)} A ${OUTER} ${OUTER} 0 ${big} 1 ${at(OUTER, to)} L ${at(INNER, to)} A ${INNER} ${INNER} 0 ${big} 0 ${at(INNER, from)} Z`;
}

/** The middle of a ring or a gauge: the whole in one figure, sized to fit, and the word for it. */
export function RingFigure({ figure, words }: { figure: string; words: string }): ReactNode {
  const size = figure.length <= 3 ? "text-3xl" : figure.length <= 6 ? "text-2xl" : figure.length <= 9 ? "text-xl" : "text-lg";
  return (
    <>
      <span className={cn("whitespace-nowrap font-heading font-bold leading-none tabular-nums", size)}>{figure}</span>{" "}
      <span className="mt-1 text-sm leading-tight text-soft">{keepWhole(words)}</span>
    </>
  );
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
  shares = false,
  of,
  zeros = false,
  className,
}: {
  parts: readonly RingPart[];
  /** What the ring shows, for the keyboard's focus. */
  label: string;
  /** The middle: the whole, in one figure and a word. */
  children: ReactNode;
  /** A part's figure in words: "182 days". */
  say?: (value: number) => string;
  /** Each part's share in the list, ahead of its figure: for a chart whose shares are the answer. */
  shares?: boolean;
  /** What a share is out of, where the page's own total isn't exactly the parts' sum (DOL's boxes overlap by a few). */
  of?: number;
  /** Keep a part that counted nothing in the list, where none is an answer ("Protection granted, 0"). */
  zeros?: boolean;
  className?: string;
}): ReactNode {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((sum, p) => sum + p.value, 0);
  if (total === 0) return null;
  const whole = of ?? total;
  const listed = zeros ? parts : shown;
  const before = (n: number) => shown.slice(0, n).reduce((sum, p) => sum + p.value, 0) / total;
  // The figures stand as columns: every one gets the width of the longest, a comma or a point being half a digit.
  const ch = (text: string) => text.length - (text.match(/[,.]/g)?.length ?? 0) / 2;
  const sayWidth = { minWidth: `${Math.max(...listed.map((p) => ch(say(p.value))))}ch` };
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
                data-tip={p.tip ?? `${p.label}\n${say(p.value)}\n${formatShareOf(p.value, whole)} of the whole`}
                data-href={p.href}
                data-open={p.href ? p.label : undefined}
                className={p.href ? "cursor-pointer" : undefined}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-[21%] flex flex-col items-center justify-center text-center">{children}</div>
        </div>
      </ChartTips>{" "}
      <ul className="min-w-0 space-y-2">
        {listed.map((p) => (
          <Fragment key={p.key}>
            {" "}
            <li className="flex items-baseline gap-2.5 text-base">
              <span aria-hidden="true" className="size-4 shrink-0 translate-y-0.5 border-2 border-foreground" style={{ background: p.rest ? "var(--muted)" : p.color }} />{" "}
              <span className="min-w-0 flex-1 leading-tight">
                {p.href ? (
                  <Link href={p.href} className="link py-3">
                    {keepWhole(p.label)}
                  </Link>
                ) : (
                  <KeepWhole>{p.label}</KeepWhole>
                )}
                {p.note ? <span className="mt-0.5 block text-sm text-soft">{keepWhole(p.note)}</span> : null}
              </span>{" "}
              {shares ? (
                <>
                  <span className="whitespace-nowrap font-bold tabular-nums">{p.value > 0 ? shareMark(p.value, whole) : null}</span>{" "}
                </>
              ) : null}
              <span className={cn("whitespace-nowrap tabular-nums", shares ? "text-right text-soft" : "font-bold")} style={shares ? sayWidth : undefined}>{say(p.value)}</span>
            </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
