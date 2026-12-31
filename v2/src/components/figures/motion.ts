/** Where a sweep that swings between two days stands: the angle whose cosine gives `day`, on the way there or back. */
export function swingAngle(day: number, direction: 1 | -1, middle: number, reach: number): number {
  const base = Math.acos(Math.min(1, Math.max(-1, (middle - day) / reach)));
  return direction > 0 ? base : 2 * Math.PI - base;
}

/** Smoothstep: eases in and out over 0 to 1, flat outside it. */
export const smoothstep = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
