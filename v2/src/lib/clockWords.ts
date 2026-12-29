/** Waits and hours in words, for the pages about waiting at a border or an airport. */

/** "no wait", "5 minutes", "1 hour 10 minutes". */
export function waitWords(minutes: number): string {
  if (minutes === 0) return "no wait";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, one: string) => (n === 0 ? "" : `${n} ${one}${n === 1 ? "" : "s"}`);
  return [part(h, "hour"), part(m, "minute")].filter(Boolean).join(" ");
}

/** "midnight", "noon", "3 PM", kept on one line. */
export const hourWords = (hour: number): string =>
  hour === 0 ? "midnight" : hour === 12 ? "noon" : `${hour % 12}\u00a0${hour < 12 ? "AM" : "PM"}`;

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
/** The days of a weekday, Sunday being 0. */
export const weekdayWords = (weekday: number): string => WEEKDAYS[weekday]!;
