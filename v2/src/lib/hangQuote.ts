/**
 * An opening double quote mark hangs in the margin, so every line of a quotation starts on one edge: the paragraph's
 * first line steps back by the mark's width (`.hang-quote` and `[data-hang-quote]` in globals.css). Only a double
 * mark: a single one is half as wide, and a leading ' is as often an apostrophe ('90s) as a quote.
 */
export const HANG_QUOTE_CLASS = "hang-quote";

/** True when the text, after any leading space, opens with a double quote mark (curly or straight). */
export function opensWithQuote(text: string | null | undefined): boolean {
  return /^\s*["“]/.test(text ?? "");
}
