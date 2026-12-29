/**
 * What a law firm asks its client for on a case it shares with them (convex/clientAsks.ts): one line and a day, which
 * the client ticks when it's done. Never a legal deadline, and nothing on the case changes.
 *
 * @module
 */
import type { Doc } from "../_generated/dataModel";
import { outsideTodoWords } from "./calendarNames";
import { isValidISODate } from "./dateValidation";
import { isPlainText } from "./reminderRecipients";
import { MS_PER_DAY } from "./time";

/** Off until the Privacy Policy describes it: the Convex env var CLIENT_ASKS_OPEN; anything but "on" is off. */
export const clientAsksOpen = (): boolean => process.env.CLIENT_ASKS_OPEN === "on";

export const ASK_WORDS_MAX = 200;
/** Asks waiting on one link at once. */
export const ASK_OPEN_MAX = 10;
/** Days a ticked one stays before it's deleted. */
export const ASK_DONE_KEEP_DAYS = 30;
export const ASK_DONE_KEEP_MS = ASK_DONE_KEEP_DAYS * MS_PER_DAY;
export const ASK_YEARS_AHEAD = 2;

/** What's said outside the app of one whose words stay in it. */
export const ASK_OUTSIDE_FALLBACK = "Something your law firm asked for";

export type ClientAsk = NonNullable<Doc<"clientCaseLinks">["asks"]>[number];

/** The words as kept: one line, trimmed. */
export const askWords = (typed: string): string => typed.replace(/\s+/g, " ").trim();

/** The last day an ask may name, from `today` (both "YYYY-MM-DD"). */
export const lastAskDay = (today: string): string => `${Number(today.slice(0, 4)) + ASK_YEARS_AHEAD}${today.slice(4)}`;

/** Why an ask can't be made, or null. `words` as askWords leaves them. */
export function askProblem(words: string, day: string, today: string): string | null {
  if (!words) return "Write what you need.";
  if (words.length > ASK_WORDS_MAX) return `Keep it to ${ASK_WORDS_MAX} characters.`;
  if (!isValidISODate(day)) return "Pick the full date: month, day and year.";
  if (day < today) return "Pick today or a day after it.";
  if (day > lastAskDay(today)) return `Pick a day within ${ASK_YEARS_AHEAD} years.`;
  return null;
}

/** The ones still waiting to be done, soonest first. */
export const openAsks = (row: Pick<Doc<"clientCaseLinks">, "asks">): ClientAsk[] =>
  (row.asks ?? []).filter((a) => a.doneAt === undefined).sort((a, b) => a.day.localeCompare(b.day));

/** The list less the ticked ones whose days are up. */
export const keptAsks = (asks: readonly ClientAsk[], now: number): ClientAsk[] =>
  asks.filter((a) => a.doneAt === undefined || a.doneAt + ASK_DONE_KEEP_MS > now);

/** When the first ticked one is due to go, or undefined while none is ticked: the index the daily purge reads. */
export function askPurgeAt(asks: readonly ClientAsk[]): number | undefined {
  const done = asks.flatMap((a) => (a.doneAt === undefined ? [] : [a.doneAt + ASK_DONE_KEEP_MS]));
  return done.length > 0 ? Math.min(...done) : undefined;
}

/**
 * An ask's words as they may leave the app (the Monday email): the rule a to-do's words follow, and only words that are
 * plain text, so a link, an address or a phone number somebody typed never goes out under our name.
 */
export const outsideAskWords = (c: Pick<Doc<"cases">, "caseBasis" | "otherForm" | "courtHearings">, words: string): string =>
  (isPlainText(words) && outsideTodoWords(c, words)) || ASK_OUTSIDE_FALLBACK;

/** What a calendar calls one, so it's never read as a legal deadline. */
export const askLabel = (words: string): string => `Your law firm asked: ${words}`;
/** Whether a line a page prints is an ask's (askLabel), which the screen-sharing mask blurs. */
export const isAskLabel = (line: string): boolean => line.startsWith(askLabel(""));
