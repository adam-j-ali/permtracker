import { isSlice, sliceOfInput } from "@convex/lib/receiptSlices";

/**
 * The range of receipts a receipt cut to 7 to 12 characters names, a masked ending ("IOE0000000XXX") read as the
 * characters before it; only USCIS's own office letters count (convex/lib/receiptSlices.ts). Null for a whole receipt
 * (it opens its own record) and for anything else. The homepage's box (find.ts) and the header palette both read it.
 */
export function receiptRangeOf(input: string): string | null {
  const line = input.trim();
  if (!/^[A-Za-z]{3}[\s-]*\d/.test(line)) return null;
  const range = sliceOfInput(line);
  return range && isSlice(range) ? range : null;
}
