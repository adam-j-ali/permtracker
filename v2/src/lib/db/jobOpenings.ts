import "server-only";

import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { rows } from "./client";
import type { EmployerMatch } from "./employerSlugs";

/** A job on the list an employer's own site links to (scripts/ingest_job_boards.py). */
export interface JobOpening {
  title: string;
  place: string | null;
  /** The day it was posted, where the list says. */
  posted: string | null;
  url: string;
  /** What the posting's own words say about visa sponsorship, or null. */
  sponsor: "yes" | "no" | null;
  readDay: string;
}

/** A list read longer ago than this isn't shown as open. */
export const OPEN_FOR_DAYS = 3;
/** Rows one page carries: the whole list travels with the page. */
const SHOWN = 100;

/** The employer's openings, US places first and newest first, and how many there are in all. A failed read throws. */
export async function jobOpenings(match: Pick<EmployerMatch, "where" | "args">, today: string): Promise<{ openings: JobOpening[]; total: number }> {
  const got = await rows<Record<string, unknown>>(
    `SELECT title, place, posted, url, sponsor, read_day, COUNT(*) OVER () AS total FROM job_openings
      WHERE (${match.where}) AND read_day >= ? ORDER BY us DESC, posted DESC, title LIMIT ?`,
    [...match.args, dayFromNumber(dayNumber(today) - OPEN_FOR_DAYS), SHOWN],
  );
  const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  return {
    total: Number(got[0]?.total ?? 0),
    openings: got.map((r) => ({
      title: String(r.title),
      place: text(r.place),
      posted: text(r.posted),
      url: String(r.url),
      sponsor: r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : null,
      readDay: String(r.read_day),
    })),
  };
}
