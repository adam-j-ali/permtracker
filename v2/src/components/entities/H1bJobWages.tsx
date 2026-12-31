import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { CASE_SEARCH_PATH } from "@/lib/caseSearchPlan";
import { employerJobs, jobEmployers, type EmployerJob } from "@/lib/db/employerJobs";
import { employerMatch } from "@/lib/db/employerSlugs";
import { entityHref } from "@/lib/entityPayload";
import { formatDollars, formatInt } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";
import { LIST_MAX } from "@/lib/search/query";
import { softFail } from "@/lib/softRead";
import { MIN_FOR_EMPLOYER_JOB } from "@/lib/wageStats";
import { cn } from "@/lib/utils";

/**
 * What one employer offered H-1B workers for one job, listed two ways (lib/db/employerJobs.ts): an employer's page
 * lists its jobs, a job's page lists the employers that offered it. Both draw nothing when no pair has enough LCAs.
 */

interface Line {
  key: string;
  href: string;
  label: string;
  row: EmployerJob;
}

function WageList({ id, heading, intro, lines, noun, paramKey, after, className }: {
  id: string;
  heading: string;
  intro: string;
  lines: Line[];
  noun: string;
  paramKey: string;
  /** What isn't listed, in words. */
  after: string;
  className?: string;
}) {
  return (
    <section className={cn("border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6", className)}>
      <h3 className={CARD_TITLE}>
        <KeepWhole>{heading}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 max-w-3xl text-base text-soft">{keepWhole(intro)}</p>{" "}
      <ul id={id} className="mt-4 divide-y-2 divide-border border-y-2 border-border">
        {lines.map(({ key, href, label, row }) => (
          <li key={key}>
            <IntentLink href={href} className="group grid min-h-11 grid-cols-1 gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <span className="link min-w-0 text-base font-bold group-hover:text-primary">{keepWhole(label)}</span>{" "}
              <span className="font-mono text-base font-bold tabular-nums sm:text-right">{formatDollars(row.p50)} middle</span>{" "}
              <span className="text-sm text-muted-foreground">{formatInt(row.n)} LCAs</span>{" "}
              <span className="font-mono text-sm tabular-nums text-muted-foreground sm:text-right">
                half: {formatDollars(row.p25)} to {formatDollars(row.p75)}
              </span>
            </IntentLink>
          </li>
        ))}
      </ul>
      <ListPages listId={id} total={lines.length} perPage={10} phonePerPage={5} paramKey={paramKey} noun={noun} />{" "}
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
        {keepWhole(`Offers written on the forms, never what anyone was paid. One LCA counts once, whatever number of workers it names. ${after}`)}
      </p>
    </section>
  );
}

const yearsOf = (row: EmployerJob): string => `FY${row.fyFrom} to FY${row.fyTo}`;

/** The LCA search for this employer and job: its own spellings, or its name where they're too many to list. */
async function lcaListHref(slug: string, name: string): Promise<(soc: string) => string> {
  const match = await employerMatch(slug).catch(softFail("H1bJobWages.employerMatch", null));
  const spellings = match && match.basis !== "prefix" && match.args.length <= LIST_MAX ? match.args : null;
  return (soc) => {
    const q = new URLSearchParams({ programs: "lca" });
    if (spellings) for (const s of spellings) q.append("employer", s);
    else q.set("q", name);
    q.set("soc", soc);
    return `${CASE_SEARCH_PATH}?${q}`;
  };
}

/** This employer's jobs, most LCAs first, each opening its LCAs. */
export async function EmployerJobWages({ slug, name, className }: { slug: string; name: string; className?: string }) {
  const jobs = await employerJobs(slug).catch(softFail("H1bJobWages.employerJobs", []));
  if (jobs.length === 0) return null;
  const href = await lcaListHref(slug, name);
  return (
    <WageList
      id="h1b-jobs"
      className={className}
      heading="H-1B salary by job"
      intro={`${name} offered a middle wage of ${formatDollars(jobs[0]!.p50)} a year for ${jobs[0]!.title}, the job with the most certified H-1B LCAs, ${yearsOf(jobs[0]!)}. Pick a job to see its LCAs.`}
      lines={jobs.map((row) => ({ key: row.soc, href: href(row.soc), label: row.title, row }))}
      noun="jobs"
      paramKey="h1bjobs"
      after={`Jobs with fewer than ${MIN_FOR_EMPLOYER_JOB} aren't listed.`}
    />
  );
}

/** The employers that offered this job (its SOC group), most LCAs first, each opening its page. */
export async function JobEmployerWages({ soc, job, className }: { soc: string; job: string; className?: string }) {
  const employers = await jobEmployers(soc).catch(softFail("H1bJobWages.jobEmployers", []));
  if (employers.length === 0) return null;
  return (
    <WageList
      id="h1b-employers-of-job"
      className={className}
      heading="H-1B salary by employer"
      intro={`What employers offered for ${job} on certified H-1B LCAs, ${yearsOf(employers[0]!)}, a year, most LCAs first.`}
      lines={employers.map((row) => ({ key: row.slug, href: entityHref("employer", row.slug), label: row.name, row }))}
      noun="employers"
      paramKey="h1bemployers"
      after={`The ${employers.length} with the most LCAs are listed, and none with fewer than ${MIN_FOR_EMPLOYER_JOB}.`}
    />
  );
}
