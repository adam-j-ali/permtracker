/**
 * What one employer offered H-1B workers for one job, from `lca_employer_jobs` (scripts/build_lca_employer_jobs.py):
 * certified LCAs with a usable wage, per employer page and job group, for each fiscal year and for the newest three
 * together (`fy` 0). The employer pages, the job pages, the salary lookup, /wages/lca and the assistant all read it
 * here.
 */
import "server-only";

import { cache } from "react";

import { withheldBySlug } from "@/lib/privacy/withheld";
import { rows } from "./client";
import { pageForSpelling } from "./employerSlugs";
import { getEntityBySlug } from "./publicData";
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

/**
 * The page a typed or shared employer slug reads: a spelling's slug leads to its page. Null for a withheld employer,
 * which every reader of this table answers as it answers a slug nobody holds, before anything of it is read.
 */
export async function employerJobsPage(employer: string): Promise<string | null> {
  if (withheldBySlug("employer", employer)) return null;
  const page = (await pageForSpelling(employer))?.page ?? employer;
  return withheldBySlug("employer", page) ? null : page;
}

/** One employer page's jobs, most LCAs first. */
export const employerJobs = cache((slug: string, fy: number = RECENT) => read("slug = ? AND fy = ?", [slug, fy], LISTED));

/** The employers that offered one job (its SOC group), most LCAs first. */
export const jobEmployers = cache((soc: string) => read("soc = ? AND fy = ?", [soc, RECENT], LISTED));

/** One employer and job, for one fiscal year or the newest three; null with too few LCAs for a figure. */
export async function employerJob(slug: string, soc: string, fy: number = RECENT): Promise<EmployerJob | null> {
  const [row] = await read("slug = ? AND soc = ? AND fy = ?", [slug, soc, fy], 1);
  return row ?? null;
}

/** What the salary lookup answers for a picked employer, and a job where one is picked. */
export interface SalaryPick {
  /** The page slug read; null for a withheld employer, which reads as one nobody holds. */
  slug: string | null;
  /** The employer's name, from the table or its page; null when neither holds one. */
  name: string | null;
  jobs: EmployerJob[];
  /** The picked job's row; null with too few LCAs for a figure, or no job picked. */
  pair: EmployerJob | null;
}

export async function salaryPick(employer: string, soc: string | null, fy: number): Promise<SalaryPick> {
  const slug = await employerJobsPage(employer);
  if (slug === null) return { slug, name: null, jobs: [], pair: null };
  const [jobs, pair] = await Promise.all([employerJobs(slug, fy), soc ? employerJob(slug, soc, fy) : null]);
  const name = (pair ?? jobs[0])?.name ?? (await getEntityBySlug("employer", slug))?.name ?? null;
  return { slug, name, jobs, pair };
}
