/**
 * Number formatting shared by the site, its emails and the mail Convex
 * renders. Pure functions with no Convex imports, so a page, a component and
 * a Convex action all print the same figure the same way.
 *
 * src/ imports these through `@/lib/format`; anything Convex bundles (Convex
 * functions, src/emails and the src/lib modules they import) imports this
 * file by relative path.
 */

/**
 * 14386 to "14,386": US digit grouping. Meant for whole numbers; a fraction
 * prints as is, to at most three places.
 */
export function formatInt(n: number): string {
  return n.toLocaleString("en-US");
}

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** 1094 to "1.1K", 999 to "999": a count shortened to fit a small space. Say the full count beside it for a reader. */
export function formatCompact(n: number): string {
  return COMPACT.format(n);
}

/** 0.4237 with 1 digit to "42.4%": a ratio as a percent, to `digits` places. */
export function formatPercent(ratio: number, digits: number): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

/**
 * An approval rate, always to one place, as every page prints it, and never a clean "100.0%" or "0.0%" that the record
 * doesn't have: 2,999 of 3,000 is "over 99.9%".
 */
export function formatApprovalRate(ratio: number): string {
  const text = formatPercent(ratio, 1);
  if (ratio < 1 && text === "100.0%") return "over 99.9%";
  if (ratio > 0 && text === "0.0%") return "under 0.1%";
  return text;
}

/**
 * A share of a whole: "42%" from 10% up, "3.4%" below, so a small share never
 * rounds to a misleading "0%" and a large one carries no false precision.
 */
export function formatShare(ratio: number): string {
  return formatPercent(ratio, ratio >= 0.1 ? 0 : 1);
}

/**
 * `n` of `total` as a share that never rounds to a clean 0% or 100% the counts
 * don't have: 1 of 5,172 is "under 0.1%", and 5,170 of 5,172 "over 99%".
 */
export function formatShareOf(n: number, total: number): string {
  const text = formatShare(n / total);
  if (n > 0 && /^0(\.0)?%$/.test(text)) return "under 0.1%";
  if (n < total && /^100%$/.test(text)) return "over 99%";
  return text;
}

/**
 * A share as a whole number ("42%"), for a sample's shares and an axis: never a clean 0% or 100% the counts don't have,
 * so 3 in 1,000 is "under 1%" and 998 in 1,000 "over 99%".
 */
export function formatWholeShare(ratio: number): string {
  const whole = Math.round(ratio * 100);
  if (whole === 0 && ratio > 0) return "under 1%";
  if (whole === 100 && ratio < 1) return "over 99%";
  return `${whole}%`;
}

/** 1 to "1 day", 1200 to "1,200 days". */
export function formatDays(n: number): string {
  return `${formatInt(n)} ${n === 1 ? "day" : "days"}`;
}

/** 139026.51 to "$139,027". Whole dollars: a wage published to the cent is not a fact. */
export function formatDollars(n: number): string {
  return `$${formatInt(Math.round(n))}`;
}

/** The words with their first letter as a capital, to start a sentence or stand alone. */
export function upperFirst(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The words and a period, unless they end in one: a sentence that ends on "Acme, Inc." has its period. */
export const fullStop = (words: string): string => (words.endsWith(".") ? words : `${words}.`);

/**
 * Words set inside a sentence: the first letter lowercased, unless they open with a name written in capitals. "Green
 * card" becomes "green card" and "A job fair" becomes "a job fair"; "K-1 visa", "I-485" and "USCIS" stay as they are, and so does a lone letter ("U visa").
 */
export function lowerFirst(words: string): string {
  return /^(?:[A-Z][A-Z0-9-]|[B-Z]\b)/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1);
}

/** "a", "a and b", "a, b and c". */
export function andWords(parts: readonly string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** A count with its word: "1 case", "2,104 cases". */
export const countWords = (n: number, one: string, many = `${one}s`): string => `${formatInt(n)} ${n === 1 ? one : many}`;

/** `countWords` with the figure as it is, ungrouped: "1200 days". */
export const plainCountWords = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Whole dollars by the currency format, so a negative amount reads "-$5". */
export const formatUsdWhole = (v: number): string =>
  v.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Whole dollars, or "n/a" where there is no figure. */
export const formatDollarsOrNa = (n: number | null | undefined): string =>
  n === null || n === undefined ? "n/a" : formatDollars(n);

/** A ratio as a whole percent, or a dash where there is none. */
export const formatPercentOrDash = (ratio: number | null): string => (ratio === null ? "-" : `${Math.round(ratio * 100)}%`);

/** The four characters that end markup early; an apostrophe stays, for text and double-quoted attributes. */
export const escapeMarkup = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 23rd, 31st. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}
