/**
 * The figures in a bot's answer, underlined: a count, a wait, a share, a month. Telegram reads `<u>`, so the numbers a
 * reader came for stand out of the sentence around them.
 *
 * Left alone: a number inside a name (I-485, H-1B, EB-2, 221(g), a case number), a year or a weekday's date by itself,
 * and the day a reading was taken ("as of December 9, 2026"), which says how fresh the answer is.
 *
 * An alert goes as plain text, so its underlines travel beside it as Telegram's own entities (`answerEntities`): the
 * status or cutoff on its "Now:" line, and the figures of an alert made of them (a block's news, a queue's month).
 *
 * Plain module: Convex sends with it and the unit project tests it.
 */
import { MONTH_NAMES } from "./months";

const MONTH = `(?:${MONTH_NAMES.join("|")})`;
const NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const UNIT = String.raw`(?:%| (?:business |calendar )?(?:day|week|month|year|hour)s?\b)`;

/** In reading order: what's kept plain comes first, so its digits are spent before the figures are looked for. */
// eslint-disable-next-line security/detect-non-literal-regexp -- built from this file's own words, never input
const TOKEN = new RegExp(
  [
    // How fresh the reading is, and a weekday's own date: plain.
    String.raw`(?<plain>(?:[Aa]s of|[Cc]heck of|[Cc]hecked on|[Uu]pdated|[Rr]ecorded) ${MONTH} \d{1,2}(?:, \d{4})?|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, ${MONTH} \d{1,2}(?:, \d{4})?|\b${MONTH} \d{1,2}\b(?!, \d{4})|(?<![\d,.])(?:19|20)\d{2}(?![\d,.]*\d)(?!${UNIT}))`,
    // A date or a month.
    String.raw`(?<date>\b${MONTH} (?:\d{1,2}, )?\d{4}\b)`,
    // "9 in 10", "8 to 10 months", "$120,000", "43%", "97 days", "228".
    String.raw`(?<figure>(?<![\w$.,-])\$?${NUMBER}(?:(?: in | to )\$?${NUMBER})?${UNIT}?(?![\w(-]))`,
  ].join("|"),
  "g",
);

/** One line of an answer, already safe for Telegram's HTML, with its figures underlined. */
export function underlineFigures(safe: string): string {
  return safe.replace(TOKEN, (all: string, plain: string | undefined) => (plain ? all : `<u>${all}</u>`));
}

export interface UnderlineEntity {
  type: "underline";
  /** In UTF-16 units, as Telegram counts and as a JavaScript string is indexed. */
  offset: number;
  length: number;
}

/** What a plain-text alert underlines: what comes after "Now: ", and with `figures` every figure in it. */
export function answerEntities(text: string, figures = false): UnderlineEntity[] {
  const now = [...text.matchAll(/^Now: (.+)$/gm)].map((m) => ({ type: "underline" as const, offset: m.index + 5, length: m[1]!.length }));
  if (!figures) return now;
  const inNow = (at: number) => now.some((e) => at >= e.offset && at < e.offset + e.length);
  const counted = [...text.matchAll(TOKEN)].filter((m) => !m[1] && !inNow(m.index)).map((m) => ({ type: "underline" as const, offset: m.index, length: m[0].length }));
  // Telegram reads at most 100 entities in a message.
  return [...now, ...counted].sort((a, b) => a.offset - b.offset).slice(0, 100);
}
