import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { BAND_OUTLINE, bandPath, type BandShape } from "@/components/data/ringBand";
import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { shareMark } from "@/components/ui/share-mark";
import { formatInt, formatShareOf } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface RingPart {
  key: string;
  label: string;
  value: number;
  /** A CSS colour: a chart ground (`var(--chart-blue)`), or `var(--primary)` for the reader's own. Left out where the
   *  part carries no meaning a colour should say: it takes the next of `PART_COLORS`. */
  color?: string;
  /** Under its name in the list: what it holds, a margin, a mark for the reader's own part. */
  note?: ReactNode;
  /** Its own readout, for a part with more to say than its figure and share. */
  tip?: string;
}

const SIZE = 200;
const RING: BandShape = { mid: { x: SIZE / 2, y: SIZE / 2 }, outer: 97, inner: 60 };

/** One part of a ring from `from` to `to`, in turns. */
export const slice = (from: number, to: number): string => bandPath(RING, from, to);

/** A chart ground's class as the colour an SVG fills with: "bg-chart-red" to "var(--chart-red)". */
export const groundColor = (tone: string): string => `var(--${tone.replace(/^bg-/, "")})`;

/** The most parts a ring shows: a sixth is too thin to tell from its neighbours. */
const MOST_PARTS = 5;

/** The colours of parts that carry no meaning of their own, in the order they're taken: never green or red, which do. */
export const PART_COLORS = ["var(--chart-orange)", "var(--chart-sage)", "var(--chart-blue)", "var(--chart-yellow)", "var(--chart-purple)"] as const;

/** Each part's own figure in a line, for the note under one that holds several: "Relief granted 25, Protection granted 0". */
export const figuresOf = (parts: readonly Pick<RingPart, "label" | "value">[], say: (value: number) => string = formatInt): string =>
  parts.map((p) => `${p.label}\u00a0${say(p.value).replaceAll(" ", "\u00a0")}`).join(", ");

/**
 * Parts held to what a ring can show: past five, the smallest are one part, named by how many it holds ("3 other
 * stages"), with each one's own figure under it.
 */
export function joinSmallest(parts: readonly RingPart[], noun: string, say?: (value: number) => string): readonly RingPart[] {
  if (parts.length <= MOST_PARTS) return parts;
  const kept = new Set([...parts].sort((a, b) => b.value - a.value).slice(0, MOST_PARTS - 1));
  const joined = parts.filter((p) => !kept.has(p));
  // A colour no kept part takes: the first of the meaningless ones, by the same order the ring paints them.
  const taken = new Set(parts.filter((p) => kept.has(p)).map((p, i) => p.color ?? PART_COLORS[i % PART_COLORS.length]));
  return [
    ...parts.filter((p) => kept.has(p)),
    {
      key: "joined",
      label: `${joined.length} other ${noun}`,
      value: joined.reduce((sum, p) => sum + p.value, 0),
      color: PART_COLORS.find((c) => !taken.has(c)) ?? PART_COLORS[0],
      note: figuresOf(joined, say),
    },
  ];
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
 * list is the data; a part under a pointer or a finger says its own figure. Five parts at most (`joinSmallest` holds a
 * longer list to them), and never a series over time: that's a line or bars.
 */
export function RingChart({
  parts,
  label,
  children,
  say = formatInt,
  shares = false,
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
  /** Keep a part that counted nothing in the list, where none is an answer ("Protection granted, 0"). */
  zeros?: boolean;
  className?: string;
}): ReactNode {
  const painted = parts.map((p, i) => ({ ...p, fill: p.color ?? PART_COLORS[i % PART_COLORS.length] }));
  const shown = painted.filter((p) => p.value > 0);
  const total = shown.reduce((sum, p) => sum + p.value, 0);
  if (total === 0) return null;
  const listed = zeros ? painted : shown;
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
                style={{ fill: p.fill, stroke: "var(--foreground)" }}
                strokeWidth={BAND_OUTLINE}
                strokeLinejoin="round"
                data-tip={p.tip ?? `${p.label}\n${say(p.value)}\n${formatShareOf(p.value, total)} of the whole`}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-[21%] flex flex-col items-center justify-center text-center">{children}</div>
        </div>
      </ChartTips>{" "}
      {/* A figure stays by its words, however wide the page. */}
      <ul className="min-w-0 max-w-md space-y-2">
        {listed.map((p) => (
          <Fragment key={p.key}>
            {" "}
            <li className="flex flex-wrap items-baseline gap-x-2.5 text-base">
              <span aria-hidden="true" className="size-4 shrink-0 translate-y-0.5 border-2 border-foreground" style={{ background: p.fill }} />{" "}
              <span className="min-w-0 flex-1 leading-tight">
                <KeepWhole>{p.label}</KeepWhole>
              </span>{" "}
              {shares ? (
                <>
                  <span className="whitespace-nowrap font-bold tabular-nums">{p.value > 0 ? shareMark(p.value, total) : null}</span>{" "}
                </>
              ) : null}
              <span className={cn("whitespace-nowrap tabular-nums", shares ? "text-right text-soft" : "font-bold")} style={shares ? sayWidth : undefined}>{say(p.value)}</span>
              {/* Under the whole row, from the label's edge: a figure in it never breaks for want of width. */}
              {p.note ? (
                <>
                  {" "}
                  <span className="mt-0.5 basis-full pl-6.5 text-sm leading-tight text-soft">{keepWhole(p.note)}</span>
                </>
              ) : null}
            </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
