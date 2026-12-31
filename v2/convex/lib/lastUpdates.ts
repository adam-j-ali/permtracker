/**
 * The newest USCIS account update on each of a firm's cases, from what the firm saved itself and what a client chose to
 * show it (convex/firmUpdates.ts). Pure.
 */
import type { UscisUpdateFilter } from "./caseListTypes";
import { daysBetween } from "./time";

export interface UpdateSeen {
  on: string;
  meaning: string;
  silent: boolean;
}

export interface LastUpdate {
  /** The newest update's day, or null when an account is saved or shown and lists none. */
  lastOn: string | null;
  /** Whether that day held only a silent update. */
  silent: boolean;
  /** How many in the last 7 and 30 days. */
  week: number;
  month: number;
  from: "firm" | "client" | "both";
  /** The newest the firm saved itself, the only day an export carries. */
  savedOn: string | null;
}

/** `saved` and `shown` are each null when that side has no account for the case; one thing on one day counts once. */
export function lastUpdate(saved: readonly UpdateSeen[] | null, shown: readonly UpdateSeen[] | null, today: string): LastUpdate {
  const known = new Set((saved ?? []).map((u) => `${u.on}|${u.meaning}`));
  const all = [...(saved ?? []), ...(shown ?? []).filter((u) => !known.has(`${u.on}|${u.meaning}`))];
  const newest = (list: readonly UpdateSeen[]) => list.reduce<string | null>((day, u) => (day === null || u.on > day ? u.on : day), null);
  const lastOn = newest(all);
  const within = (days: number) => all.filter((u) => daysBetween(u.on, today) < days).length;
  return {
    lastOn,
    silent: lastOn !== null && all.every((u) => u.on !== lastOn || u.silent),
    week: within(7),
    month: within(30),
    from: saved && shown ? "both" : shown ? "client" : "firm",
    savedOn: newest(saved ?? []),
  };
}

/** Whether a case passes the list's filter; "none" is every case with no update saved or shown. */
export function matchesUpdates(u: LastUpdate | undefined, filter: UscisUpdateFilter): boolean {
  if (filter === "none") return !u?.lastOn;
  return (filter === "week" ? u?.week : u?.month) ? true : false;
}
