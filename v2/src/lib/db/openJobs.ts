import "server-only";

import { openJobsSql, type OpenJobsFilters, type Says } from "@/lib/openJobs";
import { withheldBySlug } from "@/lib/privacy/withheld";
import { LIST_EMPLOYER_SQL, employersOfLists, type ListEmployer } from "@convex/lib/jobEmployers";
import { jobPlaces, type JobPlace } from "@convex/lib/jobMatch";

import { rows } from "./client";

export type OpenJobEmployer = ListEmployer;

export interface OpenJob {
  title: string;
  /** Where it's open, each with its own posting. */
  places: JobPlace[];
  posted: string | null;
  says: Says;
  readDay: string;
  employer: OpenJobEmployer;
}

export interface OpenJobs {
  jobs: OpenJob[];
  total: number;
  employers: number;
  /** How many jobs each answer on sponsorship would leave, with the title and place as chosen. */
  bySays: Record<Says, number>;
  /** The newest day a list behind these jobs was read. A job on a list read earlier says its own. */
  read: string | null;
}

const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

async function employersByList(): Promise<Map<string, OpenJobEmployer>> {
  const [listed, mains] = await Promise.all(LIST_EMPLOYER_SQL.map((sql) => rows<Record<string, unknown>>(sql)));
  return employersOfLists(listed!, mains!, (slug) => withheldBySlug("employer", slug) !== null);
}

/** One page of open jobs with its counts; null before the job lists have a table. A failed read throws. */
export async function openJobs(f: OpenJobsFilters, today: string): Promise<OpenJobs | null> {
  try {
    const employers = await employersByList();
    const q = openJobsSql(f, today, [...employers.keys()]);
    const [counts, page] = await Promise.all([rows<Record<string, unknown>>(q.counts, q.countArgs), rows<Record<string, unknown>>(q.page, q.pageArgs)]);
    const bySays: Record<Says, number> = { yes: 0, no: 0, unsaid: 0 };
    const hiring = new Set<string>();
    let read: string | null = null;
    for (const r of counts) {
      const employer = employers.get(`${r.system}/${r.board}`);
      if (!employer) continue;
      const yes = Number(r.yes);
      const no = Number(r.no);
      const here = { yes, no, unsaid: Number(r.n) - yes - no };
      for (const k of ["yes", "no", "unsaid"] as const) bySays[k] += here[k];
      if (f.says && here[f.says] === 0) continue;
      hiring.add(employer.slug);
      const newest = String(r.newest);
      if (read === null || newest > read) read = newest;
    }
    return {
      total: f.says ? bySays[f.says] : bySays.yes + bySays.no + bySays.unsaid,
      employers: hiring.size,
      bySays,
      read,
      jobs: page.map((r) => ({
        title: String(r.title),
        places: jobPlaces(r.places),
        posted: text(r.posted),
        says: r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : "unsaid",
        readDay: String(r.read_day),
        employer: employers.get(`${r.system}/${r.board}`)!,
      })),
    };
  } catch (e) {
    if (/no such (?:table|index)/i.test(String(e))) return null;
    throw e;
  }
}

/** Whether there's a list of open jobs to offer: false until the first one is read. */
export async function hasOpenJobs(): Promise<boolean> {
  try {
    return (await rows("SELECT 1 AS one FROM job_lists WHERE listed = 1 LIMIT 1")).length > 0;
  } catch (e) {
    if (/no such table/i.test(String(e))) return false;
    throw e;
  }
}
