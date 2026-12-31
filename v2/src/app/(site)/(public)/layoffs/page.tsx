import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import type { Metadata } from "next";
import { searchOn } from "@/lib/search/switch";
import { softFail } from "@/lib/softRead";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { getFreshness } from "@/lib/db/publicData";
import { getLayoffTwoYears } from "@/lib/db/layoffTwoYears";
import { LayoffTwoYearsSection } from "@/components/layoffs/LayoffTwoYearsSection";
import { TWO_YEARS_PATH } from "@/lib/layoffTwoYears";
import { matchedWarn, warnFiled, warnIndustries, warnSponsorGroups, warnTotals } from "@/lib/db/warn";
import { packGroups, packNotices } from "@/lib/warnPack";
import { FILED_CAVEAT, filedThroughLine, type WarnFiled } from "@/lib/warnFiled";
import { WarnByIndustry } from "@/components/warn/WarnByIndustry";
import { PackedWarnTable } from "@/components/warn/WarnTable";
import { formatInt } from "@/lib/format";
import { WarnOverview } from "@/components/warn/WarnOverview";
import { easternDay } from "@convex/lib/time";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { FactRows } from "@/components/data/FactRows";
import { MoreText } from "@/components/data/MoreText";
import { WARN_STATE_COUNT } from "@/lib/warnStates";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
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


/** The counts for the listed notices only: the page carries no employer it doesn't show. */
function filedFor(filed: WarnFiled | null, notices: { employerSlug: string | null }[]): WarnFiled["filed"] | undefined {
  if (!filed) return undefined;
  return Object.fromEntries(notices.flatMap((n) => (n.employerSlug && filed.filed[n.employerSlug] ? [[n.employerSlug, filed.filed[n.employerSlug]!]] : [])));
}

export default async function LayoffsPage() {
  const [matched, groups, totals, industries, freshness] = await Promise.all([matchedWarn(), warnSponsorGroups(), warnTotals(), warnIndustries(), getFreshness().catch(softFail("layoffs/page.getFreshness", {} as Record<string, { asOf: string | null } | undefined>))]);
  const asOf = freshness["warn-notices"]?.asOf ?? null;
  const filed = await warnFiled().catch(softFail("layoffs/page.warnFiled", null));
  const twoYears = await getLayoffTwoYears().catch(softFail("layoffs/page.getLayoffTwoYears", null));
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
        </MoreText>{" "}
        <NextTool href="/tools/job-change-check">What a layoff does to my green card</NextTool>{" "}
        {twoYears ? (
          <p className="mt-3">
            <IntentLink href={TWO_YEARS_PATH} className="link inline-flex min-h-11 items-center font-bold">
              Who filed PERM within two years of a layoff
            </IntentLink>
          </p>
        ) : null}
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
            <p className="mb-4 text-base text-muted-foreground">
              {matched.length < totals.matched
                ? `The table holds the newest ${formatInt(matched.length)} of the ${formatInt(totals.matched)} notices matched to a sponsor, out of ${formatInt(totals.notices)} held across ${WARN_STATE_COUNT - 1} states and DC. Its search and filters read those.`
                : `The table lists every one of the ${formatInt(matched.length)} notices matched to a sponsor, out of ${formatInt(totals.notices)} held across ${WARN_STATE_COUNT - 1} states and DC.`}
            </p>{" "}
            {filed ? <p className="mb-4 max-w-3xl text-base text-muted-foreground">{`${FILED_CAVEAT} ${filedThroughLine(filed.through)}`}</p> : null}{" "}
            <PackedWarnTable notices={packNotices(matched)} filed={filedFor(filed, matched)} />
      </section>
      ) : null}

      {industries.sectors.length > 0 ? (
        <PhonePart
          shutOn="both"
          title="Notices by industry"
          line={(() => {
            const top = industries.sectors.reduce((a, x) => (x.notices > a.notices ? x : a));
            return `${top.name} leads, with ${formatInt(top.notices)} notices.`;
          })()}
        >
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
          <SearchParamsBoundary>
            <WarnByIndustry totals={{ sectors: industries.sectors, unclassified: industries.unclassified, named: industries.named, states: industries.states }} byMonth={industries.byMonth} notices={totals.notices} asOf={asOf} />
          </SearchParamsBoundary>
          </div>
        </PhonePart>
      ) : null}{" "}

      {twoYears ? <LayoffTwoYearsSection doc={twoYears} /> : null}{" "}

      <section className="mt-10 max-w-3xl">
        <h2 className={SECTION_TITLE}>Laid off on a work visa: up to 60 days</h2>{" "}
        <FactRows
          className="mt-4"
          rows={[
            { label: "Who", body: <KeepWhole>{"People in H-1B, H-1B1, L-1, O-1, TN, E-1, E-2 or E-3 status, and their dependents."}</KeepWhole> },
            { label: "How long", body: "Up to 60 days in a row, or until the authorized stay ends if that's sooner. DHS can shorten it." },
            { label: "When it starts", body: "After the job ends, so the day on a WARN notice isn't its first day." },
            {
              label: "How often",
              body: (
                <>
                  Once in each authorized period.{" "}
                  <a href="https://www.ecfr.gov/current/title-8/section-214.1#p-214.1(l)(2)" className="link" target="_blank" rel="noopener">
                    Read the rule, 8 CFR 214.1(l)(2)
                  </a>
                  .
                </>
              ),
            },
          ]}
        />{" "}
        <p className="mt-3">
          <IntentLink href="/tools/job-change-check" className="link inline-flex min-h-11 items-center font-bold">
            See your last day and what a layoff does to your green card
          </IntentLink>
        </p>
      </section>

      <section className="mt-10 max-w-3xl">
        <h2 className={SECTION_TITLE}>What&apos;s read, and what isn&apos;t</h2>{" "}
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
            A new notice can take longer to show here for some states: about a day for Louisiana and Texas, about a month
            for Missouri and Nevada, and a few months for New Mexico. Texas&apos;s
            open data portal, last updated in July 2026, fills in its earlier years. California&apos;s earlier years come from the
            yearly PDFs on its WARN page, and New York&apos;s from the lists it printed for 2023, 2024 and January to March
            2025, which give no worker count.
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
