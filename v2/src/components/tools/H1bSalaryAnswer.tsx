import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { EmployerJobList, lcaListHref, yearsOf } from "@/components/entities/H1bJobWages";
import { buttonVariants } from "@/components/ui/button";
import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import type { EmployerJob, SalaryPick } from "@/lib/db/employerJobs";
import { entityHref } from "@/lib/entityPayload";
import { formatDollars, formatInt } from "@/lib/format";
import { salaryHref, SALARY_ANSWER_ID } from "@/lib/h1bSalaryPick";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { MIN_FOR_EMPLOYER_JOB, reportability } from "@/lib/wageStats";
import { cn } from "@/lib/utils";

/**
 * The salary lookup's answer for a picked employer: with a job, what it offered for it beside what every employer
 * offered for it; alone, its jobs. It names what a figure covers, and never shows one for a filter it didn't use.
 */

/**
 * The same job in one fiscal year, this employer beside every employer: the two cover the same year, or they aren't
 * set against each other.
 */
export interface YearBeside {
  own: EmployerJob;
  n: number;
  p50: number | null;
}

const BOX = "scroll-mt-24 border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6";

export function H1bSalaryAnswer({ pick, employer, soc, jobTitle, state, fy, beside }: {
  pick: SalaryPick;
  /** The slug asked for, as the address holds it. */
  employer: string;
  soc: string | null;
  /** The picked job's name. */
  jobTitle: string | null;
  /** A state in the address, which these figures don't use. */
  state: boolean;
  /** The fiscal year picked, or 0 for the newest three together. */
  fy: number;
  beside: YearBeside | null;
}) {
  const { pair, jobs, name } = pick;
  const wholeCountry = state ? "These figures cover every state: one employer's LCAs aren't split by state here." : null;
  const inYear = fy ? ` in FY${fy}` : "";

  if (!soc && name && pick.slug && jobs.length > 0) {
    return (
      <div id={SALARY_ANSWER_ID} className="scroll-mt-24">
        {wholeCountry ? <p className="mb-3 text-base text-soft">{wholeCountry}</p> : null}{" "}
        <EmployerJobList as="h2" jobs={jobs} slug={pick.slug} name={name} hrefFor={(job) => salaryHref({ employer: pick.slug, soc: job })} />
      </div>
    );
  }

  if (!pair) {
    const who = name ?? "That employer";
    return (
      <section id={SALARY_ANSWER_ID} className={BOX}>
        <h2 className={SECTION_TITLE}>
          <KeepWhole>{"No H-1B salary figure"}</KeepWhole>
        </h2>{" "}
        <p className="mt-3 max-w-3xl text-base text-soft">
          {keepWhole(`${who} has fewer than ${MIN_FOR_EMPLOYER_JOB} certified LCAs with a usable wage${soc ? ` for ${jobTitle ?? soc}` : " for any one job"}${inYear}, so there's no middle wage to show.`)}
        </p>{" "}
        <Link href={lcaListHref(pick.slug ?? employer, soc)} className={cn(buttonVariants(), "mt-4")}>
          <KeepWhole>{"See the LCAs"}</KeepWhole>
        </Link>
      </section>
    );
  }

  const compared = beside && beside.p50 !== null && reportability(beside.n).showMiddle ? { ...beside, p50: beside.p50 } : null;
  const gap = compared ? compared.own.p50 - compared.p50 : null;
  const verdict =
    compared && gap !== null
      ? `In ${yearsOf(compared.own)}, ${gap === 0 ? "the same as" : `${formatDollars(Math.abs(gap))} ${gap > 0 ? "above" : "below"}`} the middle across all employers`
      : null;
  const bars = compared
    ? [
        { label: compared.own.name, value: compared.own.p50, n: compared.own.n, fill: gap! < 0 ? "bg-data-warn" : "bg-data-good" },
        { label: "All employers", value: compared.p50, n: compared.n, fill: "bg-data-info" },
      ]
    : [];
  const top = Math.max(...bars.map((bar) => bar.value));

  return (
    <section id={SALARY_ANSWER_ID} className={BOX}>
      <h2 className={SECTION_TITLE}>
        <KeepWhole>{`${pair.title} pay at ${pair.name}`}</KeepWhole>
      </h2>{" "}
      {verdict ? (
        <p className={cn("mt-3 text-xl font-bold", gap! < 0 ? "text-data-warn-ink" : "text-data-good-ink")}>{keepWhole(verdict)}</p>
      ) : null}{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed" data-answer="">
        {keepWhole(
          `The middle yearly wage ${pair.name} offered for ${pair.title} on ${formatInt(pair.n)} certified H-1B LCAs, ${yearsOf(pair)}, is ${formatDollars(pair.p50)}. Half of the offers were between ${formatDollars(pair.p25)} and ${formatDollars(pair.p75)}.`,
        )}
      </p>{" "}
      {compared ? (
        <h3 className={cn(CARD_TITLE, "mt-5")}>{`${yearsOf(compared.own)}, side by side`}</h3>
      ) : null}{" "}
      <ul className="mt-3 space-y-4">
        {bars.map((bar) => (
          <li key={bar.fill}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-base">
              <span className="min-w-0 font-bold [overflow-wrap:anywhere]">{keepWhole(bar.label)}</span>{" "}
              <span className="font-mono text-xl font-bold tabular-nums">{formatDollars(bar.value)}</span>
            </p>{" "}
            <span aria-hidden="true" className="mt-1 block h-4 border-2 border-border bg-background">
              <span className={cn("block h-full", bar.fill)} style={{ width: `${(bar.value / top) * 100}%` }} />
            </span>{" "}
            <p className="mt-1 text-sm text-muted-foreground">{formatInt(bar.n)} LCAs</p>
          </li>
        ))}
      </ul>{" "}
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        {keepWhole(["These are offers written on DOL's forms, never what anyone was paid.", wholeCountry].filter(Boolean).join(" "))}
      </p>{" "}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link href={lcaListHref(pair.slug, pair.soc)} className={buttonVariants()}>
          <KeepWhole>{"See these LCAs"}</KeepWhole>
        </Link>{" "}
        <IntentLink href={entityHref("employer", pair.slug)} className="link inline-flex min-h-11 items-center text-base">
          {keepWhole(`Every filing by ${pair.name}`)}
        </IntentLink>
      </div>
    </section>
  );
}
