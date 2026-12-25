/** How close the smallest of a few figures may come to the largest before bars of them all look alike. */
const FLAT_WITHIN = 0.1;

/** Whether figures differ too little to draw: the smallest within a tenth of the largest. They're said in a sentence instead. */
export function hardlyDiffer(values: readonly number[]): boolean {
  const most = Math.max(...values);
  return values.length > 1 && most > 0 && Math.min(...values) >= most * (1 - FLAT_WITHIN);
}
