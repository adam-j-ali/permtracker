import { useId } from "react";
import { cn } from "@/lib/utils";
import { shortDate, monthDay } from "@convex/lib/months";
import {
  ChartHoverLayer,
  type HoverPoint,
} from "@/components/tools/ChartHoverLayer";
import { evenTickIndices, tickAnchor } from "@/components/tools/chartTicks";
import { OpenAtEnd } from "@/components/ui/open-at-end";
import { formatInt } from "@/lib/format";
import { packRows } from "@/lib/packRows";

/**
 * One count over days, as a line: the analyst-review queue at the end of each
 * day, for one. Drawn in SVG with the site's hover and keyboard readout
 * (`ChartHoverLayer`) and the same figures in a table for screen readers.
 *
 * THE AXIS DOESN'T START AT ZERO. A line shows change, and a queue of 80,000
 * that moved by 1,500 is a flat line on a zero axis. The scale runs from just
 * under the lowest day to just over the highest, and its labels say so; the
 * newest point, when it's today's live count, is drawn lime (lime marks now).
 *
 * THE LABELS ARE PAGE TEXT, NOT SVG TEXT. SVG text shrinks with the drawing, so on a phone the axis read at 9 to 12px;
 * these are 14px wherever the chart is. The value labels sit in a column pinned to the left edge, so they stay in view
 * while a wide chart scrolls sideways; the date labels run under the plot.
 *
 * THE LINE IS WRITTEN ONCE for the phone's drawing and the wide one: its x is the point's place in the list, and each
 * drawing stretches it to its own width. The stroke is kept from stretching and sized from the drawing's width.
 */

const WIDE = 720;
/** The phone's drawing: close to the width it's shown at, so the line isn't flattened. */
const NARROW = 300;
const H = 220;
const PAD_L = 8;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 8;
/** Where a date label hangs from its point: the first from its left, the last from its right, the rest centred. */
const ANCHOR = {
  start: "translate-x-0",
  middle: "-translate-x-1/2",
  end: "-translate-x-full",
} as const;
/** Space above and below the line, as a share of its range. */
const HEADROOM = 0.12;

export interface LinePoint {
  date: string;
  value: number;
}

export function LineChart({
  points,
  label,
  noun,
  nowLabel,
  className,
  format = (v: number) => formatInt(Math.round(v)),
  dateLabel,
  axisDateLabel,
  valueName,
  axisFormat,
  minWidth,
  xTicks = 6,
  surface = "page",
}: {
  points: readonly LinePoint[];
  /** What the chart shows: the summary, the slider's name and the table caption. */
  label: string;
  /** The value's noun for the readout, "cases". */
  noun: string;
  /** When the newest point is a live reading rather than a day's end, what to call it ("Now"). */
  nowLabel?: string;
  className?: string;
  /** How a value reads on the axis, the readout and the table: a count by default; a date for a line of dates. */
  format?: (v: number) => string;
  /** How a point's day reads on the axis and readout: month and day by default (a month for a monthly line). */
  dateLabel?: (date: string) => string;
  /** A shorter form for the dates under the axis, when `dateLabel`'s run into each other; a "\n" stacks two lines. */
  axisDateLabel?: (date: string) => string;
  /** The table's heading for the values, when the noun isn't one ("Cutoff"). */
  valueName?: string;
  /** A shorter form for the axis's three labels, when `format`'s is too long for the margin ("Jan '13"). */
  axisFormat?: (v: number) => string;
  /** The narrowest the chart draws before it scrolls sideways, for a chart in a narrow column. Left out, the chart
   * is drawn twice, each to its own width, so the whole range shows on a phone. */
  minWidth?: string;
  /** How many dates the bottom axis names at most; fewer for a narrow chart. */
  xTicks?: number;
  /** What's behind the chart, so the pinned value labels cover the line with the same colour as it scrolls. */
  surface?: "page" | "card";
}) {
  const lineId = useId();
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max(1, (hi - lo) * HEADROOM);
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  const plotH = H - PAD_T - PAD_B;
  const y = (v: number) => PAD_T + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  // A flat or narrow line names each value once: the middle only where it reads apart from both ends.
  const onAxis = axisFormat ?? format;
  const mid = (lo + hi) / 2;
  const yTicks = lo === hi ? [lo] : onAxis(mid) === onAxis(lo) || onAxis(mid) === onAxis(hi) ? [lo, hi] : [lo, mid, hi];
  // The value labels' column is as wide as the longest of them, so the line has the rest.
  const labels = `calc(${Math.max(...yTicks.map((v) => onAxis(v).length))}ch + 1rem)`;
  const last = points.length - 1;
  const dayName = (p: LinePoint, i: number) =>
    i === last && nowLabel
      ? nowLabel
      : dateLabel
        ? dateLabel(p.date)
        : (shortDate(p.date) ?? p.date);
  const said = (v: number) => (noun ? `${format(v)} ${noun}` : format(v));

  const line = points.map((p, i) => `${i},${y(p.value).toFixed(1)}`).join(" ");
  const tenth = (n: number) => Math.round(n * 10) / 10;

  // One drawing at width `W`, naming at most `named` dates. The first one drawn holds the line's points.
  const plot = (W: number, named: number, box: string, holdsLine: boolean) => {
    const plotW = W - PAD_L - PAD_R;
    const x = (i: number) => PAD_L + (i * plotW) / (points.length - 1);
    const ticks = evenTickIndices(points.length, named);
    const hover: HoverPoint[] = points.map((p, i) => ({
      x: tenth(x(i)),
      y: tenth(y(p.value)),
      label: dayName(p, i),
      value: said(p.value),
    }));
    return (
      <OpenAtEnd className={cn("-mx-1 px-1", box)}>
        <div className={minWidth}>
          <div className="flex">
            <div
              aria-hidden="true"
              className={cn(
                "relative sticky -left-1 z-10 -ml-1 shrink-0 pl-1 font-mono text-sm",
                surface === "card" ? "bg-card" : "bg-background",
              )}
              style={{ width: labels }}
            >
              {yTicks.map((v) => (
                <span
                  key={v}
                  className="absolute right-2 -translate-y-1/2 whitespace-nowrap font-mono text-sm text-muted-foreground"
                  style={{ top: `${(y(v) / H) * 100}%` }}
                >
                  {`${onAxis(v)} `}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1 [container-type:inline-size]">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="block h-auto w-full"
              role="group"
              aria-label={`${label}: ${format(points[0]!.value)} on ${dayName(points[0]!, 0)}, ${format(points[last]!.value)} ${nowLabel ? nowLabel.toLowerCase() : `on ${dayName(points[last]!, last)}`}.`}
            >
              {yTicks.map((v) => (
                <line
                  key={v}
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={y(v)}
                  y2={y(v)}
                  stroke="var(--border)"
                  strokeWidth={1}
                  opacity={0.35}
                />
              ))}
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={PAD_T + plotH}
                y2={PAD_T + plotH}
                stroke="var(--input)"
                strokeWidth={2}
              />
              {holdsLine ? (
                <defs>
                  <polyline id={lineId} points={line} vectorEffect="non-scaling-stroke" />
                </defs>
              ) : null}
              <use
                href={`#${lineId}`}
                transform={`translate(${PAD_L} 0) scale(${plotW / last} 1)`}
                fill="none"
                stroke="var(--data-warn-ink)"
                strokeLinejoin="round"
                style={{ strokeWidth: `${(250 / W).toFixed(4)}cqw` }}
              />
              {nowLabel ? (
                <circle
                  cx={x(last)}
                  cy={y(points[last]!.value)}
                  r="6"
                  fill="var(--primary)"
                  stroke="var(--foreground)"
                  strokeWidth="2"
                />
              ) : null}
              <ChartHoverLayer
                points={packRows(hover)}
                plot={{ x: PAD_L, y: PAD_T, width: plotW, height: plotH }}
                label={`${label}. Use the arrow keys to step through the days.`}
              />
            </svg>
            </div>
          </div>
          <div aria-hidden="true" className="flex">
            {/* The same pinned column under the plot, so no date shows below a part of the line the labels cover. */}
            <div
              className={cn(
                "sticky -left-1 z-10 -ml-1 shrink-0 font-mono text-sm",
                surface === "card" ? "bg-card" : "bg-background",
              )}
              style={{ width: labels }}
            />
            <div className={cn("relative min-w-0 flex-1", ticks.some((i) => axisDateLabel?.(points[i]!.date).includes("\n")) ? "h-12" : "h-7")}>
              {ticks.map((i, n) => (
                <span
                  key={i}
                  className={cn(
                    "absolute top-1 whitespace-pre font-mono text-sm text-muted-foreground",
                    n === ticks.length - 1 && "text-right",
                    ANCHOR[tickAnchor(n, ticks.length)],
                  )}
                  style={{ left: `${(x(i) / W) * 100}%` }}
                >
                  {`${i === last && nowLabel ? nowLabel : axisDateLabel ? axisDateLabel(points[i]!.date) : dateLabel ? dateLabel(points[i]!.date) : (monthDay(points[i]!.date) ?? points[i]!.date)} `}
                </span>
              ))}
            </div>
          </div>
        </div>
      </OpenAtEnd>
    );
  };

  return (
    <div className={className}>
      {minWidth ? (
        plot(WIDE, xTicks, "", true)
      ) : (
        <>
          {plot(NARROW, Math.min(xTicks, 2), "sm:hidden", true)}{" "}
          {plot(WIDE, xTicks, "hidden sm:block", false)}
        </>
      )}
      {/* sr-only on a <table> can't shrink it below its content; a div can. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Day </th>
              <th scope="col">{`${valueName ?? (noun ? `${noun[0]!.toUpperCase()}${noun.slice(1)}` : "Value")} `}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={p.date}>
                <td>{`${dayName(p, i)} `}</td>
                <td>{`${format(p.value)} `}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
