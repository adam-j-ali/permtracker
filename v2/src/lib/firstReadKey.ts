/**
 * The server's first reads of a signed-in page (lib/firstReads.ts) and the one rule for when a part may show one
 * (useFirstQuery): until that query's own live answer has arrived, and to the person it was read for. A first read is shown once; after that the page waits on the browser's own query.
 */
export interface FirstReads {
  /** Whose words these are. */
  readonly owner: string;
  /** The Eastern day the page was drawn on (useReaderDay). */
  readonly day: string;
  readonly values: Readonly<Record<string, unknown>>;
}

export const firstReadKey = (name: string, args: unknown = {}): string => `${name}:${JSON.stringify(args ?? {})}`;

// Kept beside the object, not in a component: a remount, or a page Next brings back on Back, hands over the same one.
const spent = new WeakMap<FirstReads, Set<string>>();

/** The live answer has arrived: the first read is done with for good. */
export function spendFirstRead(reads: FirstReads, name: string): void {
  spent.set(reads, (spent.get(reads) ?? new Set()).add(name));
}

/** `me`: the live signed-in person's id, null for nobody, undefined while unread. */
export function firstValue(reads: FirstReads | null, name: string, me: string | null | undefined): unknown {
  if (!reads || spent.get(reads)?.has(name)) return undefined;
  if (me !== undefined && me !== reads.owner) return undefined;
  return reads.values[name];
}
