/**
 * The reader's own receipt number, carried from the box or lookup it was typed in to a block's list, so its row can be
 * marked. It lives in this page's memory alone: never in an address, an event, a request or the browser's storage, and
 * a reload or a closed tab forgets it.
 */

const WHOLE = /^[A-Z]{3}\d{10}$/;
let last: string | null = null;

/** Keeps the number the reader just looked up; anything that isn't one whole number forgets the last. */
export function rememberReceipt(input: string): void {
  const r = input.replace(/[\s-]/g, "").toUpperCase();
  last = WHOLE.test(r) ? r : null;
}

export const rememberedReceipt = (): string | null => last;
