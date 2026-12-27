/** The named fields an object holds, and nothing else. One it doesn't hold stays absent: undefined isn't a value Convex sends. */
export function pickFields<T extends object, K extends keyof T>(from: T, fields: readonly K[]): { [P in K]?: T[P] } {
  const out: { [P in K]?: T[P] } = {};
  for (const field of fields) if (from[field] !== undefined) out[field] = from[field];
  return out;
}
