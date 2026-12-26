import "server-only";

import { openJobsSql, type OpenJobsFilters, type Says } from "@/lib/openJobs";
import { withheldBySlug } from "@/lib/privacy/withheld";

import { rows } from "./client";

export interface OpenJobEmployer {
  slug: string;
  name: string;
  /** PERM filings in the last 12 months, and the newest on record. */
  recent: number;
  latestFiled: string | null;
}

export interface OpenJob {
  title: string;
  /** The place as the posting prints it. */
  place: string | null;
  /** State codes the place names; none when it doesn't make one clear. */
  states: string[];
  remote: boolean;
  /** Whether the place is in the United States: null when the posting doesn't settle it. */
  us: boolean | null;
  posted: string | null;
  url: string;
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
  /** The oldest and newest day the lists behind these jobs were read. */
  read: { from: string; to: string } | null;
}

const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

/**
 * The employer behind each job list: the one it belongs to first, when that one has filed PERM and isn't debarred. A
 * list any of whose employers is withheld at its own request is left out whole, since a job's title or link could name
 * it. So the lists are read on their own too: a statement naming the page map leaves a withheld row out unseen.
 */
async function employersByList(): Promise<Map<string, OpenJobEmployer>> {
  const [listed, mains] = await Promise.all([
    rows<Record<string, unknown>>("SELECT system, board, employer_slug FROM job_lists WHERE listed = 1"),
    rows<Record<string, unknown>>(
      `SELECT l.system, l.board, i.slug, i.name, i.perm_recent, i.latest_filed
         FROM job_lists l JOIN employer_page_map m ON m.source_slug = l.employer_slug JOIN sponsor_index i INDEXED BY sponsor_index_find ON i.slug = m.page_slug
        WHERE l.listed = 1 AND l.main = 1 AND i.debarred = 0`,
    ),
  ]);
  const out = new Map<string, OpenJobEmployer>();
  for (const r of mains) {
    out.set(`${r.system}/${r.board}`, { slug: String(r.slug), name: String(r.name), recent: Number(r.perm_recent ?? 0), latestFiled: text(r.latest_filed) });
  }
  for (const r of listed) if (withheldBySlug("employer", String(r.employer_slug))) out.delete(`${r.system}/${r.board}`);
  return out;
}

/** One page of open jobs with its counts; null before the job lists have a table. A failed read throws. */
export async function openJobs(f: OpenJobsFilters, today: string): Promise<OpenJobs | null> {
  try {
    const employers = await employersByList();
    const q = openJobsSql(f, today, [...employers.keys()]);
    const [counts, page] = await Promise.all([rows<Record<string, unknown>>(q.counts, q.countArgs), rows<Record<string, unknown>>(q.page, q.pageArgs)]);
    const bySays: Record<Says, number> = { yes: 0, no: 0, unsaid: 0 };
    const hiring = new Set<string>();
    const days: string[] = [];
    for (const r of counts) {
      const employer = employers.get(`${r.system}/${r.board}`);
      if (!employer) continue;
      const yes = Number(r.yes);
      const no = Number(r.no);
      const here = { yes, no, unsaid: Number(r.n) - yes - no };
      for (const k of ["yes", "no", "unsaid"] as const) bySays[k] += here[k];
      if (f.says && here[f.says] === 0) continue;
      hiring.add(employer.slug);
      days.push(String(r.oldest), String(r.newest));
    }
    days.sort();
    return {
      total: f.says ? bySays[f.says] : bySays.yes + bySays.no + bySays.unsaid,
      employers: hiring.size,
      bySays,
      read: days.length ? { from: days[0]!, to: days.at(-1)! } : null,
      jobs: page.map((r) => {
        const marks = String(r.states).split(",").filter(Boolean);
        return {
          title: String(r.title),
          place: text(r.place),
          states: marks.filter((m) => m !== "remote"),
          remote: marks.includes("remote"),
          us: r.us === null ? null : Number(r.us) === 1,
          posted: text(r.posted),
          url: String(r.url),
          says: r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : "unsaid",
          readDay: String(r.read_day),
          employer: employers.get(`${r.system}/${r.board}`)!,
        };
      }),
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
