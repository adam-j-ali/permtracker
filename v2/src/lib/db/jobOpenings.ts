import "server-only";

import { JOB_PLACES, ONE_JOB, OPEN_FOR_DAYS, jobPlaces, type JobPlace } from "@convex/lib/jobMatch";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { rows } from "./client";
import type { EmployerMatch } from "./employerSlugs";

/** A job on the list an employer's own site links to (scripts/ingest_job_boards.py). */
export interface JobOpening {
  title: string;
  /** Where it's open, each with its own posting. */
  places: JobPlace[];
  /** The day it was posted, where the list says. */
  posted: string | null;
  /** What the posting's own words say about visa sponsorship, or null. */
  sponsor: "yes" | "no" | null;
  readDay: string;
  /** The list's own name for itself ("Everpure" for Pure Storage). */
  list: string;
}

/** Rows one page carries: the whole list travels with the page. */
const SHOWN = 100;

/**
 * The employer's openings, US places first and newest first, and how many there are in all. A page can stand for two
 * spellings that share a list, so the lists are found first and each job comes once. A failed read throws.
 */
export async function jobOpenings(match: Pick<EmployerMatch, "where" | "args">, today: string): Promise<{ openings: JobOpening[]; total: number }> {
  const got = await rows<Record<string, unknown>>(
    `WITH lists AS (SELECT system, board, MIN(name) AS name FROM job_lists WHERE (${match.where}) AND listed = 1 GROUP BY system, board)
     SELECT o.title, o.posted, o.sponsor, MIN(o.read_day) AS read_day, MIN(l.name) AS list, ${JOB_PLACES}, COUNT(*) OVER () AS total
       FROM lists l JOIN job_openings o ON o.system = l.system AND o.board = l.board
      WHERE o.open = 1 AND o.read_day >= ?
      GROUP BY ${ONE_JOB}
      ORDER BY MIN(CASE o.us WHEN 1 THEN 0 WHEN 0 THEN 2 ELSE 1 END), o.posted DESC, o.title LIMIT ?`,
    [...match.args, dayFromNumber(dayNumber(today) - OPEN_FOR_DAYS), SHOWN],
  );
  const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  return {
    total: Number(got[0]?.total ?? 0),
    openings: got.map((r) => ({
      title: String(r.title),
      places: jobPlaces(r.places),
      posted: text(r.posted),
      sponsor: r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : null,
      readDay: String(r.read_day),
      list: String(r.list),
    })),
  };
}
