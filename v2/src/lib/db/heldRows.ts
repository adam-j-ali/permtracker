import "server-only";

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
