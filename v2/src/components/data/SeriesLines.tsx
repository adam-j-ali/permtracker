"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "@phosphor-icons/react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * Two to four counts over the same weeks or months, as lines on one scale from zero: the scale down the left, the dates
 * under it, and the amounts in rows under their own dates, so nothing needs a hover to be read. The key is the switches:
 * each count goes on or off, and the scale follows what's left. A count is told by its mark's shape as well as its colour.
 *
 * Each date is one full-height target: hover or tap reads every count there, a click opens the page behind it (`href`).
 * Every date is drawn at every width. Where they can't all be named, the names and amounts stand under every second,
 * third or later one, counted back from the newest. The labels are page text, so they stay their size on a phone.
 */
export interface SeriesPoint {
  key: string;
  /** The date in full, for the readout: "December 21, 2026". */
  label: string;
  /** The same date under the plot: "Dec 21". */
  tick: string;
  href?: string;
  /** Null where nothing was printed for this date: the line starts or ends there, never at zero. */
  values: Readonly<Record<string, number | null>>;
}

export interface SeriesDef {
  key: string;
  label: string;
  look: "blue" | "yellow" | "purple" | "green";
}

const LINE: Record<SeriesDef["look"], { ink: string; mark: string }> = {
  blue: { ink: "text-data-info-ink", mark: "rounded-full" },
  yellow: { ink: "text-data-warn-ink", mark: "" },
  purple: { ink: "text-data-purple-ink", mark: "rotate-45" },
  green: { ink: "text-data-good-ink", mark: "border-4" },
};

/** Room for one date: "11/25/24", or an amount, and a gap. */
const SLOT = 64;
/** Marks nearer than this cover the line, so only the named dates keep theirs. */
const MARK_ROOM = 20;
/** The plot's width before it's measured: a phone's, so the first paint never prints one name over another. */
const PHONE_PLOT = 270;

/** How far a name's middle stays from the plot's ends. */
const EDGE = SLOT / 2 - 4;
/** A name or an amount under its own date, held inside the plot at either end. */
const under = (x: number) => ({ left: `clamp(${EDGE}px, ${x}%, calc(100% - ${EDGE}px))` });

/** The dates with room for their names in a plot `room` pixels wide, chosen back from the newest. */
export function namedDates(n: number, room: number): number[] {
  const at = (i: number) => Math.min(room - EDGE, Math.max(EDGE, ((i + 0.5) / n) * room));
  const kept: number[] = [];
  for (let i = n - 1; i >= 0; i--) if (!kept.length || at(kept[0]!) - at(i) >= SLOT) kept.unshift(i);
  return kept;
}

/** The scale's top and its step: at most four lines above zero, on round numbers. */
export function scaleFor(max: number): { top: number; step: number } {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000];
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  const step = steps.find((s) => max / s <= 4) ?? [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => max / s <= 4)!;
  return { top: Math.max(step, Math.ceil(max / step) * step), step };
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** An amount short enough for its place: from `from` up it reads "98.3K", under it in full. The hover and the table always give it whole. */
const short = (n: number, from: number) => (n >= from ? compact.format(n) : n.toLocaleString("en-US"));

function Mark({ look, className }: { look: SeriesDef["look"]; className?: string }) {
  return <span aria-hidden="true" className={cn("block size-3 border-2 border-foreground bg-current", LINE[look].ink, LINE[look].mark, className)} />;
}

export function SeriesLines({
  points,
  series,
  label,
  unit,
  counts,
  className,
}: {
  points: readonly SeriesPoint[];
  series: readonly SeriesDef[];
  /** What the chart shows, for a screen reader. */
  label: string;
  /** The scale's name, over it: "Days behind". */
  unit: string;
  /** What an amount counts, for one and for more: ["day behind", "days behind"]. Words, since a page can't hand over a function. */
  counts: readonly [string, string];
  className?: string;
}) {
  const amount = (n: number) => `${n.toLocaleString("en-US")} ${counts[n === 1 ? 0 : 1]}`;
  const [off, setOff] = useState<readonly string[]>([]);
  const shown = series.filter((s) => !off.includes(s.key));
  const { top, step } = scaleFor(Math.max(1, ...points.flatMap((p) => shown.map((s) => p.values[s.key] ?? 0))));
  const n = points.length;
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(PHONE_PLOT);
  useEffect(() => {
    const plot = box.current;
    if (!plot || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => {
      if (plot.clientWidth > 0) setRoom(plot.clientWidth);
    });
    watch.observe(plot);
    return () => watch.disconnect();
  }, []);
  const named = namedDates(n, room).map((i) => ({ p: points[i]!, i }));
  const crowded = room / n < MARK_ROOM;
  const value = (i: number, key: string) => points[i]?.values[key] ?? null;
  /** A lone date has no line to be seen by, so it keeps its mark. */
  const hasMark = (i: number, key: string) =>
    !crowded || named.some((d) => d.i === i) || (value(i - 1, key) === null && value(i + 1, key) === null);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => (1 - v / top) * 100;
  const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  return (
    <div className={className}>
      <div role="group" aria-label="What the chart shows" className="flex flex-wrap gap-2">
        {series.map((s) => {
          const on = !off.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              // The last one stays on: an empty chart says nothing.
              disabled={on && shown.length === 1}
              onClick={() => setOff(on ? [...off, s.key] : off.filter((k) => k !== s.key))}
              className={cn(
                "inline-flex min-h-11 items-center gap-2.5 border-2 px-3 text-base font-semibold",
                on ? "border-foreground bg-card" : "border-border bg-muted text-muted-foreground",
              )}
            >
              <Mark look={s.look} className={on ? undefined : "opacity-40"} /> {s.label}
              {on ? <CheckIcon weight="bold" aria-hidden="true" className="size-4" /> : null}
            </button>
          );
        })}
      </div>{" "}
      <p className="mt-4 text-sm text-soft">{unit}</p>{" "}
      <div className="mt-2 grid grid-cols-[2.75rem_minmax(0,1fr)]">
        <div aria-hidden="true" className="text-sm tabular-nums text-soft">
          <div className="relative h-56">
            {lines.map((v) => (
              <span key={v} className="absolute right-2 -translate-y-1/2" style={{ top: `${y(v)}%` }}>
                {short(v, 1000)}{" "}
              </span>
            ))}
          </div>
          <div className="h-9" />
          {shown.map((s) => (
            <div key={s.key} className="border-t border-foreground/20">
              <span className="flex h-9 items-center">
                <Mark look={s.look} />
              </span>
            </div>
          ))}
        </div>{" "}
        <ChartTips label={label}>
          <div ref={box} className="relative">
            <div className="relative h-56">
              {lines.map((v) => (
                <span key={v} aria-hidden="true" className={cn("absolute inset-x-0 border-t", v === 0 ? "border-t-2 border-foreground" : "border-foreground/20")} style={{ top: `${y(v)}%` }} />
              ))}
              <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                {shown.map((s) => (
                  <path
                    key={s.key}
                    d={path(points, s.key, x, y)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    className={LINE[s.look].ink}
                  />
                ))}
              </svg>
              {points.flatMap((p, i) =>
                shown.map((s) => {
                  const v = p.values[s.key];
                  return v === null || v === undefined || !hasMark(i, s.key) ? null : (
                    <span key={`${p.key}-${s.key}`} className="absolute -ml-1.5 -mt-1.5" style={{ left: `${x(i)}%`, top: `${y(v)}%` }}>
                      <Mark look={s.look} />
                    </span>
                  );
                }),
              )}
            </div>
            <div aria-hidden="true" className="relative h-9">
              {named.map(({ p, i }) => (
                <span key={p.key} className="absolute inset-y-0 flex -translate-x-1/2 items-center whitespace-nowrap text-sm text-soft" style={under(x(i))}>
                  {p.tick}{" "}
                </span>
              ))}
            </div>
            {shown.map((s) => (
              <div key={s.key} aria-hidden="true" className="border-t border-foreground/20">
                <div className="relative h-9">
                  {named.map(({ p, i }) => (
                    <span
                      key={p.key}
                      className={cn("absolute inset-y-0 flex -translate-x-1/2 items-center whitespace-nowrap text-base font-bold tabular-nums", LINE[s.look].ink)}
                      style={under(x(i))}
                    >
                      {p.values[s.key] === null || p.values[s.key] === undefined ? "" : short(p.values[s.key]!, 10_000)}{" "}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {/* One target a date, over the lines and the amounts under them. */}
            <div className="absolute inset-0 flex">
              {points.map((p) => (
                <span
                  key={p.key}
                  data-tip={[p.label, ...shown.map((s) => `${s.label}: ${p.values[s.key] === null || p.values[s.key] === undefined ? "not given" : amount(p.values[s.key]!)}`)].join("\n")}
                  data-href={p.href}
                  data-open={p.href ? p.label : undefined}
                  className={cn("min-w-0 flex-1", p.href && "cursor-pointer")}
                />
              ))}
            </div>
          </div>
        </ChartTips>
      </div>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Date{" "}</th>
              {series.map((s) => (
                <th key={s.key} scope="col">{s.label}{" "}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.key}>
                <th scope="row">{keepWhole(p.label)}{" "}</th>
                {series.map((s) => (
                  <td key={s.key}>{p.values[s.key] === null || p.values[s.key] === undefined ? "Not given" : amount(p.values[s.key]!)}{" "}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const two = (v: number) => Math.round(v * 100) / 100;

/** The line through the dates that have a value; a date with none breaks it. */
function path(points: readonly SeriesPoint[], key: string, x: (i: number) => number, y: (v: number) => number): string {
  let pen = false;
  return points
    .flatMap((p, i) => {
      const v = p.values[key];
      if (v === null || v === undefined) {
        pen = false;
        return [];
      }
      const to = `${pen ? "L" : "M"}${two(x(i))} ${two(y(v))}`;
      pen = true;
      return [to];
    })
    .join(" ");
}
