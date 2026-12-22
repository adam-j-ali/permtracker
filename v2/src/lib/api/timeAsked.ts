/**
 * The API's `time` parameter: the words that refuse one, and the months a pick counts where figures are held by
 * the month. Apart from the reads, so the sandbox and the OpenAPI document can use it without reaching the database.
 */
import { timeFrameKey, timeFrameMonths, type TimeFrame } from "@/lib/timeFrame";

export const TIME_WORDS = "time must be 1, 2, 3, 6 or 12 (the last so many months), a month like 2026-11, two days like 2026-07-01..2026-09-30, or all.";

/**
 * A time pick over figures held by the month, from `first` to `newest`: the months it counts, or why none. A month or
 * range wholly outside what's held is refused, never answered with a different month.
 */
export function monthsAsked(pick: TimeFrame, first: string, newest: string): { time: string; months: { from: string; to: string } } | string {
  const asked =
    pick.kind === "month" ? [pick.month, pick.month] : pick.kind === "range" ? [pick.from.slice(0, 7), pick.to.slice(0, 7)] : null;
  if (asked && (asked[1]! < first || asked[0]! > newest)) return `The months held run from ${first} to ${newest}.`;
  return { time: timeFrameKey(pick), months: timeFrameMonths(pick, newest, first) };
}
