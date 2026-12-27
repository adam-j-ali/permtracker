/**
 * A watched receipt's dated history from USCIS's case status API, as POST /uscis-watched/history takes it (plan N27,
 * "E and L, from USCIS's official API"). The API gives every status with its day (`hist_case_status`) and, for a service
 * center number, the day the newest one was set (`modifiedDate`; an IOE number's answer leaves both dates out). It never
 * gives a case's basis, priority date or office, so it can't split employment-based I-485s from family ones.
 *
 * Only for receipts people signed up to watch: USCIS's API terms allow consented users' numbers, never the sample.
 */
import type { HistoryEntry } from "@convex/lib/uscisWatch";

import type { UscisCaseStatus } from "./torchClient";

/** Every dated status in an API answer, oldest first, each once; the newest status too when the answer dates it. */
export function historyEntries(status: UscisCaseStatus): HistoryEntry[] {
  const all: HistoryEntry[] = status.history.map((h) => ({ date: h.date, text: h.text }));
  const newestDay = status.modifiedAt ? status.modifiedAt.slice(0, 10) : null;
  if (newestDay && status.statusText) all.push({ date: newestDay, text: status.statusText });
  const seen = new Set<string>();
  return all
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.text.trim() !== "")
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((e) => {
      const key = `${e.date}|${e.text.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
