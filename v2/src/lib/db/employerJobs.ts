/**
 * What one employer offered H-1B workers for one job, from `lca_employer_jobs` (scripts/build_lca_employer_jobs.py):
 * certified LCAs with a usable wage, per employer page and job group, for each fiscal year and for the newest three
 * together (`fy` 0). The employer pages, the job pages, /wages/lca and the assistant all read it here.
 */
import "server-only";

import { cache } from "react";

import { rows } from "./client";
import { tableColumns } from "./tableColumns";

const TABLE = "lca_employer_jobs";
/** The newest three fiscal years held, taken together. */
export const RECENT = 0;
/** The most rows one page lists: the rest are in the LCA search. */
const LISTED = 50;

export interface EmployerJob {
  slug: string;
  name: string;
  soc: string;
  title: string;
  fyFrom: number;
  fyTo: number;
  n: number;
  p25: number;
  p50: number;
  p75: number;
}

const COLUMNS = "slug, name, soc, title, fy_from, fy_to, n, p25, p50, p75";

async function read(where: string, args: (string | number)[], limit: number): Promise<EmployerJob[]> {
  // Before the table's first build a page draws nothing rather than failing.
  if (!(await tableColumns(TABLE)).has("p50")) return [];
  const found = await rows<Record<string, unknown>>(
    `SELECT ${COLUMNS} FROM ${TABLE} WHERE ${where} ORDER BY n DESC, slug, soc LIMIT ${limit}`,
    args,
  );
  return found.map((r) => ({
    slug: String(r.slug),
    name: String(r.name),
    soc: String(r.soc),
    title: String(r.title),
    fyFrom: Number(r.fy_from),
    fyTo: Number(r.fy_to),
    n: Number(r.n),
    p25: Number(r.p25),
    p50: Number(r.p50),
    p75: Number(r.p75),
  }));
}

/** One employer page's jobs, most LCAs first. */
export const employerJobs = cache((slug: string) => read("slug = ? AND fy = ?", [slug, RECENT], LISTED));

/** The employers that offered one job (its SOC group), most LCAs first. */
export const jobEmployers = cache((soc: string) => read("soc = ? AND fy = ?", [soc, RECENT], LISTED));

/** One employer and job, for one fiscal year or the newest three; null with too few LCAs for a figure. */
export async function employerJob(slug: string, soc: string, fy: number = RECENT): Promise<EmployerJob | null> {
  const [row] = await read("slug = ? AND soc = ? AND fy = ?", [slug, soc, fy], 1);
  return row ?? null;
}
