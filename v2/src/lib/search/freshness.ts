import "server-only";

import { rows } from "@/lib/db/client";

/**
 * When the case index behind the full search was last brought up to date (Dec 2 2026): the newest clean run of its
 * 15-minute catch-up or its nightly full build (scripts/build_case_index.py, which records both in ingest_runs). The
 * search's answers carry it, so a status is never shown as fresher than the index that holds it.
 *
 * One small read a minute per server copy, not one a search. A record that can't be read is null: the search still
 * answers and says nothing about its time, and the next minute asks again. A failed read is never a time.
 */

export const INDEX_RUNS = ["build_case_index.py", "build_case_index.py --changed-since-hours"] as const;
const TTL_MS = 60_000;

let kept: { askedAt: number; at: number | null } | null = null;

export async function indexUpdatedAt(now: number = Date.now()): Promise<number | null> {
  if (kept && now - kept.askedAt < TTL_MS) return kept.at;
  try {
    const got = await rows<{ at: number | string | null }>(
      "SELECT MAX(finished_at) AS at FROM ingest_runs WHERE script IN (?, ?) AND status = 'ok'",
      [...INDEX_RUNS],
    );
    const raw = got[0]?.at;
    const at = raw === null || raw === undefined ? null : Number(raw);
    kept = { askedAt: now, at: at !== null && Number.isFinite(at) ? at : null };
    return kept.at;
  } catch (e) {
    console.warn(`[search] the index's last update couldn't be read: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    return null;
  }
}
