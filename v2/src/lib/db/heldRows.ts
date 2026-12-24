import "server-only";

import { MS_PER_HOUR, easternDay } from "@/lib/time";

import { rows } from "./client";

/**
 * A statement's rows held for a while under the statement and its arguments, for the master search's counts (the
 * immigration courts', the record lists'): the same view asked again (a ready-made view, a shared link, the next page's
 * count) isn't read again. A failed read is dropped at once, so it's asked again next time, and never held as empty.
 */
export function heldReader({
  ttlMs,
  max,
  deadlineMs,
  withheld,
}: {
  ttlMs: number;
  max: number;
  deadlineMs: number;
  /** "drop": a list of entities, where a withheld one's row is left out rather than masked (client.ts). */
  withheld?: "drop";
}) {
  const held = new Map<string, { at: number; value: Promise<Record<string, unknown>[]> }>();
  const read = (sql: string, args: (string | number)[]): Promise<Record<string, unknown>[]> => {
    const key = `${sql}\u0000${JSON.stringify(args)}`;
    const now = Date.now();
    const got = held.get(key);
    if (got && now - got.at < ttlMs) return got.value;
    const value = rows(sql, args, withheld ? { deadlineMs, withheld } : { deadlineMs });
    held.set(key, { at: now, value });
    value.catch(() => held.delete(key));
    while (held.size > max) held.delete(held.keys().next().value!);
    return value;
  };
  return { read, clear: () => held.clear() };
}

/** How long a filing-day count of the settled months is held. */
const SETTLED_TTL_MS = 6 * MS_PER_HOUR;
const settled = heldReader({ ttlMs: SETTLED_TTL_MS, max: 8, deadlineMs: 20_000 });

/** The first day that isn't settled: the first of the month before last, so two whole months are always read afresh. */
export function settledBefore(now: number): string {
  const [y, m] = easternDay(now).split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10);
}

/**
 * Filings counted by filing day since `from`. A board walks every filing since its first month at each render (520,000
 * LCAs, 349,000 seasonal cases), and only the newest months gain more than a stray case between two renders: the
 * settled months are held for six hours and the rest is read each time. `select` ends before its WHERE and `group`
 * holds what follows it; the condition on filing_date is written here.
 */
export async function filedSinceRows<T>(select: string, group: string, from: string, now: number): Promise<T[]> {
  const cut = settledBefore(now);
  const recent = (since: string) => rows<T>(`${select} WHERE filing_date >= ? ${group}`, [since]);
  if (from >= cut) return recent(from);
  const [older, newer] = await Promise.all([
    settled.read(`${select} WHERE filing_date >= ? AND filing_date < ? ${group}`, [from, cut]),
    recent(cut),
  ]);
  return [...(older as T[]), ...newer];
}

/** For tests: forget the settled months. */
export const clearSettled = (): void => settled.clear();
