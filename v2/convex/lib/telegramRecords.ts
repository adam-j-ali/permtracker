/**
 * What a chat asks with /records: one of the monthly lists the site's search holds (ICE detention, border encounters,
 * layoff notices, immigration courts) and, if it likes, which month or year. One reader for both sides: the webhook
 * checks the words before any lookup is charged, and the site reads the figures (src/lib/telegramRecords.ts).
 */
import { monthSaid } from "./telegramApprovals";

export type RecordsList = "detention" | "border" | "layoffs" | "courts";

/* eslint-disable security/detect-unsafe-regex -- every optional word is whole and anchored at a boundary, and the words are 60 characters at most. */
const LISTS: readonly [RecordsList, RegExp][] = [
  ["detention", /\b(?:ice(?: detention)?|detention|detained)\b/i],
  ["border", /\b(?:cbp|border(?: encounters?)?|encounters?)\b/i],
  ["layoffs", /\b(?:warn(?: notices?)?|lay-?offs?(?: notices?)?)\b/i],
  ["courts", /\b(?:immigration )?(?:eoir|courts?)\b/i],
];

export interface RecordsAsk {
  list: RecordsList;
  /** "YYYY-MM", or null for the newest month held. */
  month: string | null;
  /** The courts' fiscal year, or null for the newest. */
  fy: string | null;
}

/** The list and the time the words name, or null when they name no list or a time that can't be read. */
export function readRecordsAsk(words: string, today: string): RecordsAsk | null {
  const named = LISTS.filter(([, re]) => re.test(words));
  if (named.length !== 1) return null;
  const [list, re] = named[0]!;
  const rest = words.replace(re, " ").replace(/\b(?:in|for|during|by month|now)\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!rest) return { list, month: null, fy: null };
  // The courts are counted by fiscal year; the other lists by month.
  if (list === "courts") {
    const fy = /^(?:fy ?|fiscal year )?(20\d\d)$/i.exec(rest)?.[1];
    return fy ? { list, month: null, fy } : null;
  }
  const month = monthSaid(rest, today);
  return month ? { list, month, fy: null } : null;
}
