import { useId } from "react";

import { cn } from "@/lib/utils";

const COLS = 20;
const CELL = 10;
const INK = "#141414";
/** One small person, head and shoulders, in a 10 by 10 cell. */
const HEAD = { cx: 5, cy: 2.9, r: 1.8 };
const BODY = "M1.9 9.1V7.8a3.1 3.1 0 0 1 6.2 0v1.3Z";

/** The cells from `from` up to `to`, counted along the rows, as at most three rectangles. */
export function cellRects(from: number, to: number): { x: number; y: number; w: number; h: number }[] {
  const rects = [];
  for (let at = from; at < to; ) {
    const col = at % COLS;
    const whole = col === 0 ? Math.floor((to - at) / COLS) : 0;
    const cells = whole ? whole * COLS : Math.min(COLS - col, to - at);
    rects.push({ x: col * CELL, y: Math.floor(at / COLS) * CELL, w: (whole ? COLS : cells) * CELL, h: (whole || 1) * CELL });
    at += cells;
  }
  return rects;
}

/**
 * A share as a hundred people: the approved ones first, then any whose case ended another way, the rest still waiting.
 * The words beside it carry the number; this shows its size.
 */
export function HundredPeople({ approved, ended = 0, label, className }: { approved: number; ended?: number; label: string; className?: string }) {
  const id = useId();
  const groups = [
    { key: "approved", fill: "fill-chart-green", from: 0, to: approved },
    { key: "ended", fill: "fill-chart-red", from: approved, to: approved + ended },
    { key: "waiting", fill: "fill-chart-yellow", from: approved + ended, to: 100 },
  ].filter((g) => g.to > g.from);
  return (
    <svg viewBox={`0 0 ${COLS * CELL} ${(100 / COLS) * CELL}`} role="img" aria-label={label} className={cn("block h-auto w-full", className)}>
      <defs>
        {groups.map((g) => (
          <pattern key={g.key} id={`${id}${g.key}`} width={CELL} height={CELL} patternUnits="userSpaceOnUse">
            <g className={g.fill} stroke={INK} strokeWidth={0.7} strokeLinejoin="round">
              <path d={BODY} />
              <circle {...HEAD} />
            </g>
          </pattern>
        ))}
      </defs>
      {groups.flatMap((g) => cellRects(g.from, g.to).map((r) => <rect key={`${g.key}${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${id}${g.key})`} />))}
    </svg>
  );
}
