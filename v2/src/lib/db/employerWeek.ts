import "server-only";

import {
  BULK_WRITE_ROWS,
  DIRECT_SOURCE,
  EXPIRY_FROM,
  EXPIRY_TO,
  groupCaseMoves,
  realCaseMoves,
  type CaseMoveGroup,
} from "@/lib/employerCaseMoves";
import { dolDayBounds, dolDayOf } from "@/lib/dolDay";
import { weekOfMoves } from "@/lib/employerWeek";

import { rows } from "./client";

/**
 * One employer's PERM cases that changed status in the last seven days, for its own page: the "every case" follow's
 * list, on the page itself, with the same filters and sentences (src/lib/employerCaseMoves.ts).
 *
 * ONE READ SERVES EVERY EMPLOYER. The window holds about 6,000 changes over 2,900 employers (under a second on
 * production, Dec 22 2026), so it's read whole and kept in this process until the record gains a change or DOL's day
 * turns. The newest change is one index seek, asked on every render: a page expired because a case moved must never
 * redraw itself from the list as it stood before the move.
 */
export interface EmployerWeek {
  /** The first and last day the list covers, DOL's days. */
  from: string;
  to: string;
  groups: CaseMoveGroup[];
}

let held: { newest: number; to: string; bySlug: Promise<Map<string, CaseMoveGroup[]>> } | null = null;

async function readWindow(since: number): Promise<Map<string, CaseMoveGroup[]>> {
  const [bulk, moved] = await Promise.all([
    rows<{ at: number | string }>(
      "SELECT changed_at AS at FROM perm_case_events WHERE changed_at >= ? GROUP BY changed_at HAVING COUNT(*) > ?",
      [since, BULK_WRITE_ROWS],
    ),
    rows<{ slug: string | null; case_number: string; at: number | string; f: string; t: string; filed: string | null; title: string | null }>(
      `SELECT COALESCE(l.employer_slug, p.employer_slug) AS slug, e.case_number AS case_number, e.changed_at AS at,
              e.from_status AS f, e.to_status AS t, c.filing_date AS filed, c.job_title AS title
         FROM perm_case_events e
         JOIN perm_case_status c ON c.case_number = e.case_number
         LEFT JOIN perm_live_recent l ON l.case_number = e.case_number
         LEFT JOIN perm_cases p ON p.case_number = e.case_number
        WHERE e.changed_at >= ? AND e.source = ? AND NOT (e.from_status = ? AND e.to_status = ?)`,
      [since, DIRECT_SOURCE, EXPIRY_FROM, EXPIRY_TO],
    ),
  ]);
  const moves = realCaseMoves(
    moved.map((r) => ({
      slug: r.slug ?? "",
      caseNumber: r.case_number,
      at: Number(r.at),
      from: r.f ?? "",
      to: r.t ?? "",
      filed: r.filed || null,
      jobTitle: r.title?.trim() || null,
    })),
    new Set(bulk.map((r) => Number(r.at))),
  );
  const bySlug = new Map<string, typeof moves>();
  for (const m of moves) {
    const list = bySlug.get(m.slug);
    if (list) list.push(m);
    else bySlug.set(m.slug, [m]);
  }
  return new Map([...bySlug].map(([slug, list]) => [slug, groupCaseMoves(list)]));
}

export async function getEmployerWeek(slug: string, now: number = Date.now()): Promise<EmployerWeek> {
  const { from, to } = weekOfMoves(dolDayOf(now));
  const [last] = await rows<{ at: number | string | null }>("SELECT MAX(changed_at) AS at FROM perm_case_events");
  const newest = Number(last?.at ?? 0);
  if (!held || held.newest !== newest || held.to !== to) {
    held = { newest, to, bySlug: readWindow(dolDayBounds(from)!.lo) };
  }
  const mine = held;
  try {
    return { from, to, groups: (await mine.bySlug).get(slug) ?? [] };
  } catch (error) {
    // A failed read is never kept: the next page asks again.
    if (held === mine) held = null;
    throw error;
  }
}
