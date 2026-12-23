/**
 * Which of the person's numbers show another status than the last day they looked (the home's "Today" card). The last
 * reading stays in the browser, numbers and statuses both as one-way marks, by the same two-reading rule as the
 * figures' moves (./sinceLastLook.ts). No day is worked out here.
 */

import type { HomeNumber } from "./home";
import { sinceLastLook, type Seen } from "./sinceLastLook";

/** FNV-1a: a short one-way mark, so the store never holds a number or a status as written. */
function mark(text: string): number {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The numbers whose status moved, and what to keep for the next look. A number seen for the first time hasn't moved. */
export function changedSince(numbers: readonly HomeNumber[], seen: Seen, today: string): { changed: HomeNumber[]; next: Seen | null } {
  const known = numbers.filter((n) => !!n.status);
  if (known.length === 0) return { changed: [], next: null };
  const values = Object.fromEntries(known.map((n) => [mark(n.number).toString(36), mark(n.status!)]));
  const { baseline, next } = sinceLastLook(seen, today, values);
  const changed = baseline
    ? known.filter((n) => {
        const before = baseline.values[mark(n.number).toString(36)];
        return before !== undefined && before !== mark(n.status!);
      })
    : [];
  return { changed, next };
}
