/**
 * How the reviews page lays its cards out in rows (ReviewCarousel). A plain module, because the server page reads
 * IN_ROWS_MAX too, and a constant exported from a "use client" file reaches a server component as a client
 * reference, not a number.
 */

/** From this many reviews the rows drift; fewer sit still. */
export const DRIFT_FROM = 4;

/** The most reviews the rows hold; past it the page lists the others below them. */
export const IN_ROWS_MAX = 36;

/** One row, then a second from 12 reviews and a third from 24 (each row then holds at least 6), never more. */
export function rowsFor(count: number): number {
  return count >= 24 ? 3 : count >= 12 ? 2 : 1;
}

/** Newest first, dealt across the rows in turn, so every row opens with a recent review. */
export function dealRows<T>(items: T[], rows: number): T[][] {
  const out = Array.from({ length: Math.max(1, rows) }, () => [] as T[]);
  items.forEach((item, i) => out[i % out.length]!.push(item));
  return out;
}

/**
 * Reviews with words go first, then ratings with no words, each group in the order given (newest first), so a
 * rating alone never takes the place of an older review someone wrote (owner, Nov 2 2026). The homepage's three
 * and the list under the rows take their reviews through this.
 */
export function wordsFirst<T extends { text: string }>(reviews: readonly T[]): T[] {
  const said = reviews.filter((r) => r.text.trim() !== "");
  return [...said, ...reviews.filter((r) => r.text.trim() === "")];
}

/** A review long enough to tell a reader something; "Nice" is counted in the rating and listed on /reviews. */
const SENTENCE_LENGTH = 40;

/** The newest reviews that say something, whatever they rated, then the shorter ones, then the ratings alone. */
export function sentencesFirst<T extends { text: string }>(reviews: readonly T[]): T[] {
  const long = (r: T) => r.text.trim().length >= SENTENCE_LENGTH;
  return [...reviews.filter(long), ...wordsFirst(reviews.filter((r) => !long(r)))];
}

/**
 * Which reviews the rows hold and which the list under them holds, so /reviews shows each one once: the rows take
 * the written ones (newest first, up to IN_ROWS_MAX) and the list takes every other, written ones past the cap
 * first. With nothing written, the rows take the newest ratings, so they're never empty.
 */
export function splitForRows<T extends { text: string }>(reviews: readonly T[]): { rows: T[]; rest: T[] } {
  const written = reviews.filter((r) => r.text.trim() !== "");
  const rows = (written.length ? written : reviews).slice(0, IN_ROWS_MAX);
  const held = new Set<T>(rows);
  return { rows, rest: wordsFirst(reviews.filter((r) => !held.has(r))) };
}
