/** Whether the National Visa Center is getting faster or slower: this week's days behind against a month ago's. */
import type { FigureTrend } from "@/components/data/FigureRow";
import { daysBetween } from "@convex/lib/time";
import { formatDays } from "@/lib/format";
import type { NvcWeek } from "@/lib/nvcTimes";

/** State's page moves a day or two on its own between weeks; less than this is no change. */
const SAME_WITHIN = 3;

/** `weeks` newest first. Null until there's a reading three to six weeks back to compare with. */
export function nvcDirection(weeks: readonly NvcWeek[]): FigureTrend | null {
  const now = weeks[0];
  if (!now) return null;
  const before = weeks
    .slice(1)
    .map((w) => ({ ...w, away: Math.abs(daysBetween(w.asOf, now.asOf) - 28), back: daysBetween(w.asOf, now.asOf) }))
    .filter((w) => w.back >= 21 && w.back <= 42)
    .sort((a, b) => a.away - b.away)[0];
  if (!before) return null;
  const moved = now.lag - before.lag;
  if (Math.abs(moved) < SAME_WITHIN) return { text: "About the same as a month ago", dir: "level", tone: "neutral" };
  const by = formatDays(Math.abs(moved));
  return moved < 0
    ? { text: `${by} faster than a month ago`, dir: "down", tone: "good" }
    : { text: `${by} slower than a month ago`, dir: "up", tone: "bad" };
}
