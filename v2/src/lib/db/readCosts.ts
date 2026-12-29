/**
 * How long each statement has been holding a database reader, so the pool can tell a slow read before it starts one
 * (localReads.ts startSpare): while slow ones hold every reader, a spare one takes the quick reads alone.
 */

/** A read expected to hold its reader this long is slow: a page's own reads take 1 to 60 ms. */
export const SLOW_READ_MS = 200;
/** The newest reads count most: a statement that was slow through one bad minute is quick again after a few good ones. */
const NEWEST_SHARE = 0.3;
/** Statements remembered; the longest unread goes first. */
const STATEMENTS_MAX = 1000;

export class ReadCosts {
  private readonly usual = new Map<string, number>();

  /** Whether a statement is expected to be slow. One never read before isn't. */
  slow(shape: string): boolean {
    return (this.usual.get(shape) ?? 0) >= SLOW_READ_MS;
  }

  /** Whether a statement was read before and is usually quick. */
  quick(shape: string): boolean {
    return (this.usual.get(shape) ?? SLOW_READ_MS) < SLOW_READ_MS;
  }

  /** One finished read of a statement. */
  note(shape: string, heldMs: number): void {
    const before = this.usual.get(shape);
    this.usual.delete(shape);
    if (this.usual.size >= STATEMENTS_MAX) this.usual.delete(this.usual.keys().next().value!);
    this.usual.set(shape, before === undefined ? heldMs : before + (heldMs - before) * NEWEST_SHARE);
  }
}
