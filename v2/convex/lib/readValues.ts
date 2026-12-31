/**
 * How a value read from a database row, an outside answer or a saved blob is taken. Each name says what it keeps.
 * Shared by the site, Convex and the extension.
 */

/** Null for nothing or an empty string; anything else as text. */
export const textOrNull = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));

/** A string that isn't empty, else null. A number isn't turned into text. */
export const nonEmptyString = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** A string with something besides spaces in it, else null. */
export const nonBlankString = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** A finite number read from a number or its text; null for nothing, an empty string or anything that isn't a number. */
export const finiteNumberOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Null for nothing or an empty string; anything else through `Number`, so text that isn't a number stays NaN. */
export const blankableNumber = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Null for null or undefined only; anything else through `Number`, so an empty string is 0. */
export const numberUnlessNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** A finite number as it stands, else null. Text isn't read as a number. */
export const finiteOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A finite number of zero or more as it stands, else null. */
export const countOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/** A finite number read from a number or its text; 0 for anything else. */
export const numberOrZero = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** A whole number of zero or more. */
export const isNonNegativeInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** An object with keys: not null and not a list. */
export const isPlainObject = <T = Record<string, unknown>>(v: unknown): v is T =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Nothing there: undefined, null or an empty string. */
export const isBlank = (v: unknown): boolean => v === undefined || v === null || v === "";

/** 0 for nothing or an empty string; anything else through `Number`. */
export const blankAsZero = (v: unknown): number => (v === null || v === undefined || v === "" ? 0 : Number(v));

/** A stored JSON object or list; null for nothing, a value of another kind, or text that isn't JSON. */
export function parseJsonObject<T = Record<string, unknown>>(json: string | null | undefined): T | null {
  if (!json) return null;
  try {
    const d = JSON.parse(json) as unknown;
    return d && typeof d === "object" ? (d as T) : null;
  } catch {
    return null;
  }
}
