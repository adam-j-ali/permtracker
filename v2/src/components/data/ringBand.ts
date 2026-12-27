/**
 * The shape a ring and a half ring are drawn from: one band around a middle, from one turn to another. Turns run
 * clockwise from the top, 1 being all the way round, so a half ring opening downwards runs from -0.25 to 0.25.
 */
import { twoPlaces } from "@/components/data/linePath";

export interface BandShape {
  mid: { x: number; y: number };
  outer: number;
  inner: number;
}

/** The ink line around every part. */
export const BAND_OUTLINE = 1.75;

/** The ground of a part that is none of the named ones, and of what a half ring has left. */
export const PLAIN = "var(--muted)";

/** Past this the two ends meet, and an arc can't end where it starts. */
const ALL_THE_WAY = 0.9999;

const at = ({ mid }: BandShape, r: number, turn: number): string => {
  const a = (turn - 0.25) * 2 * Math.PI;
  return `${twoPlaces(mid.x + r * Math.cos(a))} ${twoPlaces(mid.y + r * Math.sin(a))}`;
};

/** A circle in two arcs. The inner one runs the other way, which cuts the hole. */
const circle = (s: BandShape, r: number, sweep: 0 | 1): string =>
  `M ${at(s, r, 0)} A ${r} ${r} 0 1 ${sweep} ${at(s, r, 0.5)} A ${r} ${r} 0 1 ${sweep} ${at(s, r, 0)} Z`;

/** The band from `from` to `to`. One that is the whole has no seam: a line across it reads as a split. */
export function bandPath(s: BandShape, from: number, to: number): string {
  if (to - from >= ALL_THE_WAY) return `${circle(s, s.outer, 1)} ${circle(s, s.inner, 0)}`;
  const big = to - from > 0.5 ? 1 : 0;
  return `M ${at(s, s.outer, from)} A ${s.outer} ${s.outer} 0 ${big} 1 ${at(s, s.outer, to)} L ${at(s, s.inner, to)} A ${s.inner} ${s.inner} 0 ${big} 0 ${at(s, s.inner, from)} Z`;
}
