/**
 * A "contains" search in SQL: LIKE, with its two wildcards escaped so a typed
 * `%` or `_` matches itself instead of widening the search, and the escape
 * character escaped first, or it would eat the escapes that follow. The
 * pattern and its ESCAPE clause are one rule, so they live together.
 */

export const LIKE_ESCAPE = "ESCAPE '\\'";

export function likeContains(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * The same contains test in JS, for sample rows that stand in for a LIKE read (the API sandbox answers as the API's
 * name search does): the needle as one run of letters, case aside. The site's own lists keep rows by hasEveryWord.
 */
export function likeMatches(text: string, needle: string): boolean {
  return text.toLowerCase().includes(needle.toLowerCase());
}
