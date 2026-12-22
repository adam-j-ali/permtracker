/**
 * The seven days an employer page's list of changed cases covers, ending on DOL's own day `today`.
 *
 * Never before the day after HISTORY_FROM: the record's first sweeps say where every case stood, never when it moved.
 */
import { addDays, format, parseISO } from "date-fns";

import { HISTORY_FROM } from "@/lib/statusHistory";

export function weekOfMoves(today: string): { from: string; to: string } {
  const day = (iso: string, n: number) => format(addDays(parseISO(iso), n), "yyyy-MM-dd");
  const week = day(today, -6);
  const first = day(HISTORY_FROM, 1);
  return { from: week < first ? first : week, to: today };
}
