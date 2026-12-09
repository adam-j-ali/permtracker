import { bulletinsOf, type BulletinLine } from "@/lib/bulletinLineHistory";
import { bulletinLineOf, casePriorityDate, estimatePriorityDate } from "@/lib/perm";

type LineCase = Parameters<typeof bulletinLineOf>[0] & Parameters<typeof casePriorityDate>[0];

/**
 * Whether a green card case's priority date is current on the newest bulletin's Final Action chart, read by the
 * central calculator (estimatePriorityDate) over the line the case is in, as the case page's bulletin card reads it.
 * The Final Action chart is the one that says a visa is available. Null when it can't be read: no priority date, no
 * line, a line that isn't this case's, or no cutoff printed for it.
 */
export function finalActionCurrent(c: LineCase, line: BulletinLine | null): boolean | null {
  const at = bulletinLineOf(c);
  const priority = casePriorityDate(c);
  if (!at || !priority || !line) return null;
  if (line.set !== at.set || line.category !== at.category || line.country !== at.country) return null;
  const reading = estimatePriorityDate({
    priorityDate: priority.date,
    category: at.category,
    country: at.country,
    chart: "finalAction",
    bulletins: bulletinsOf(line),
  });
  return reading.latest ? reading.isCurrent : null;
}
