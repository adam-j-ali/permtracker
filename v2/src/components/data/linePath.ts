/** To two places: more digits in a drawing are page weight nobody can see. */
export const twoPlaces = (n: number): number => Math.round(n * 100) / 100;

/** A line through the points in order; null is a period with no reading, and breaks it. */
export function linePath(points: readonly ({ x: number; y: number } | null)[]): string {
  return points
    .flatMap((p, i) => (p ? [`${points[i - 1] ? "L" : "M"}${twoPlaces(p.x)} ${twoPlaces(p.y)}`] : []))
    .join(" ");
}
