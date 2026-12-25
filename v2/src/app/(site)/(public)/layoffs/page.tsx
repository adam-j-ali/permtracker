import { KeepWhole } from "@/components/ui/keep-whole";
import type { Metadata } from "next";
import { searchOn } from "@/lib/search/switch";
import { softFail } from "@/lib/softRead";
import Link from "next/link";

import { getFreshness } from "@/lib/db/publicData";
import { matchedWarn, warnIndustries, warnSponsorGroups, warnTotals } from "@/lib/db/warn";
import { packGroups, packNotices } from "@/lib/warnPack";
import { WarnByIndustry } from "@/components/warn/WarnByIndustry";
import { PackedWarnTable } from "@/components/warn/WarnTable";
import { formatInt } from "@/lib/format";
import { WarnOverview } from "@/components/warn/WarnOverview";
import { easternDay } from "@convex/lib/time";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { MoreText } from "@/components/data/MoreText";
import { WARN_STATE_COUNT } from "@/lib/warnStates";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { monthYear } from "@convex/lib/months";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import { formatWholeShare } from "@convex/lib/format";
import { AnswerShare } from "@/components/updates/AnswerShare";

/**
 * WARN layoff notices against the sponsor record. Every row is a filing as
 * the state printed it; a sponsor link means the filer's normalised name
 * equals a PERM employer's merge key, and nothing looser. Forty-seven states
 * and DC are read (scripts/ingest_warn.py and scripts/warn_states.py name the
 * sources), and the page says how they're read and which three states aren't.
 */

const TITLE = "Layoff Notices Against PERM Sponsors";
const DESCRIPTION =
  "WARN Act layoff and closing notices from 47 states and DC, as each state publishes them, matched by name to DOL's PERM employers.";
const PATH = "/layoffs";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/layoffs" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "layoffs");

export const revalidate = 21600;


export default async function LayoffsPage() {
  const [matched, groups, totals, industries, freshness] = await Promise.all([matchedWarn(), warnSponsorGroups(), warnTotals(), warnIndustries(), getFreshness().catch(softFail("layoffs/page.getFreshness", {} as Record<string, { asOf: string | null } | undefined>))]);
  const asOf = freshness["warn-notices"]?.asOf ?? null;
  // The answer: sponsors' notices dated in the newest month held. A date still ahead isn't the newest month.
  const thisMonth = easternDay().slice(0, 7);
  const newestMonth = groups.map((g) => g.month.slice(0, 7)).filter((m) => m <= thisMonth).sort().at(-1) ?? null;
  const newest = groups.filter((g) => g.month.slice(0, 7) === newestMonth);
  const newestNotices = newest.reduce((n, g) => n + g.notices, 0);
  const newestEmployees = newest.reduce((n, g) => n + g.employees, 0);

  const answer = newestMonth && asOf ? `PERM sponsors have ${formatInt(newestNotices)} layoff ${newestNotices === 1 ? "notice" : "notices"} dated ${monthYear(newestMonth)}${newestEmployees > 0 ? `, naming ${formatInt(newestEmployees)} employees` : ""}, as of ${formatAsOf(asOf)}.` : null;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="belongings" />{" "}
        <h1 className={PAGE_TITLE}>Layoff notices against sponsors</h1>{" "}
        {answer ? (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-foreground" data-answer="">
            {answer}
          </p>
        ) : null}{" "}
        {answer ? <AnswerShare line={answer} path="/layoffs" /> : null}{" "}
        <MoreText gist={"WARN asks 60 days' notice. These notices are the only public record of a layoff itself."} className="mt-4">
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
          The WARN Act makes an employer file 60 days&apos; notice of a mass layoff or closing with the state, and some
          states publish the filings.
        </p>{" "}
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            DOL&apos;s PERM files hold only the employer&apos;s yes or no on a layoff in the
            job&apos;s occupation in the six months before it filed (see{" "}
            <Link href="/perm-layoff-disclosures" className="underline underline-offset-4">
              layoffs reported on PERM
            </Link>
            ), so these notices are the only public record of the layoff itself: when, where and how many. Each row is a
            filing as the state printed it.
          </p>
        </MoreText>
      </header>

      <section className="mt-8" data-answer="" aria-label="The notices held">
        <FigureRow>
          <Figure
            kind="official"
            label={`Notices held${asOf ? `, to ${formatAsOf(asOf)}` : ""}`}
            value={formatInt(totals.notices)}
          />{" "}
          <Figure
            kind="measured"
            label="Filed by a PERM sponsor"
            value={formatInt(totals.matched)}
            visual={
              totals.notices > 0 ? (
                <SplitBar
                  parts={[
                    { value: totals.matched, tone: "info" },
                    { value: totals.notices - totals.matched, tone: "none" },
                  ]}
                  label={`${formatWholeShare(totals.matched / totals.notices)} of the notices held were filed by a PERM sponsor`}
                />
              ) : undefined
            }
            note={totals.notices > 0 ? `${formatWholeShare(totals.matched / totals.notices)} of the notices held` : undefined}
          />{" "}
          <Figure kind="official" label="Employees in those notices" value={formatInt(totals.employees)} />
        </FigureRow>
      </section>

      {matched.length > 0 ? (
        <SearchParamsBoundary>
          <WarnOverview groups={packGroups(groups)} tableHoldsAll={matched.length >= totals.matched} thisMonth={thisMonth} search={searchOn()} />
        </SearchParamsBoundary>
      ) : null}{" "}

      {matched.length > 0 ? (
        <section className="mt-10">
            {matched.length < totals.matched ? (
              <p className="mb-4 text-base text-muted-foreground">
                {`The table holds the newest ${formatInt(matched.length)} of ${formatInt(totals.matched)} sponsor notices. Its search and filters read those.`}
              </p>
            ) : null}{" "}
            <PackedWarnTable notices={packNotices(matched)} />
        <p className="mt-4 text-sm text-muted-foreground">
          {matched.length < totals.matched
            ? `The table lists the newest ${matched.length.toLocaleString("en-US")} of the ${totals.matched.toLocaleString("en-US")} notices matched to a sponsor,`
            : `The table lists every one of the ${matched.length.toLocaleString("en-US")} notices matched to a sponsor,`}{" "}
          out of {totals.notices.toLocaleString("en-US")} held across {WARN_STATE_COUNT - 1} states and DC. Search by
          employer, site or county, filter by state, kind, size or year, and sort on any column.
        </p>
      </section>
      ) : null}

      {industries.sectors.length > 0 ? (
        <SearchParamsBoundary>
          <WarnByIndustry totals={{ sectors: industries.sectors, unclassified: industries.unclassified, named: industries.named, states: industries.states }} byMonth={industries.byMonth} notices={totals.notices} asOf={asOf} />
        </SearchParamsBoundary>
      ) : null}{" "}

      <section className="mt-10 max-w-3xl">
        <h2 className="font-heading text-2xl font-bold">Laid off on a work visa: up to 60 days</h2>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          <KeepWhole>
            {"A person in H-1B, H-1B1, L-1, O-1, TN, E-1, E-2 or E-3 status can stay up to 60 days in a row after the " +
              "job ends, or until their authorized stay ends if that's sooner. It covers their dependents too, and it " +
              "can be used once in each authorized period. DHS can shorten it. The count starts after the job ends, " +
              "so the day on a WARN notice isn't its first day."}
          </KeepWhole>{" "}
          <a href="https://www.ecfr.gov/current/title-8/section-214.1#p-214.1(l)(2)" className="link" target="_blank" rel="noopener">
            Read the rule, 8 CFR 214.1(l)(2)
          </a>
          .
        </p>{" "}
        <p className="mt-3">
          <Link href="/tools/job-change-check" className="link inline-flex min-h-11 items-center font-bold">
            See your last day and what a layoff does to your green card
          </Link>
        </p>
      </section>

      <section className="mt-10 max-w-3xl">
        <h2 className="font-heading text-2xl font-bold">What&apos;s read, and what isn&apos;t</h2>{" "}
        <MoreText gist={"Forty-seven states and DC are read. A sponsor with layoffs in the other three isn't cleared here."} className="mt-3">
          <p className="text-base leading-relaxed text-soft">
            Forty-seven states and the District of Columbia are read, each from the record it publishes, and each
            refreshes on its own. Most post a spreadsheet, a list or a page a year. A few print their notices in a PDF,
            and five share one job-center search. Notices from 2019 on are kept, or from whenever a state&apos;s record
            begins. New Jersey and Pennsylvania print only the month a notice was posted, so the month is shown.
            Oklahoma and Minnesota print no worker count, and Hawaii&apos;s notices before August 2026 and West
            Virginia&apos;s outside the list it compiled for 2022 to 2024 are letters, so those rows carry no count.
            Each state&apos;s newest notice is
            checked against its own budget, so a source going quiet shows up as a stale date and never as a silent zero.
          </p>{" "}
          <p className="mt-3 text-base leading-relaxed text-soft">
            Louisiana and New Mexico ask automated readers to stay off their files, Missouri puts a browser check in
            front of its pages, and Nevada&apos;s site and the Texas agency&apos;s spreadsheet turn scripts away. Those
            are read from the Internet Archive&apos;s copies (the public library of web pages), so nothing is asked of
            the state&apos;s own site. A copy is only as new as the Archive&apos;s latest visit: about daily for
            Louisiana and Texas, about monthly for Missouri and Nevada, and a few times a year for New Mexico. Texas&apos;s
            open data portal, last updated in July 2026, fills in its earlier years.
          </p>{" "}
          <p className="mt-3 text-base leading-relaxed text-soft">
            Three states aren&apos;t read, because none publishes a list. Arkansas keeps its notices confidential under
            state law, and New Hampshire&apos;s and Wyoming&apos;s agencies post none. A sponsor with layoffs in those
            states, or before the window read here, isn&apos;t cleared by this page. Matching means the filer&apos;s
            normalised name equals a PERM employer&apos;s, the same rule that groups DOL&apos;s own spellings of one
            company. A subsidiary filing under its own name doesn&apos;t match its parent, on purpose.
          </p>
        </MoreText>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          A notice isn&apos;t a finding about a PERM.{" "}
          <Link href="/guides/employer-layoffs-and-your-perm" className="link">
            The layoffs guide
          </Link>{" "}
          covers what a layoff does to a filing, and to a pending case.
        </p>
      </section>
    </div>
  );
}
