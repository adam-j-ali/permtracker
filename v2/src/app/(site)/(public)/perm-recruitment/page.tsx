import type { Metadata } from "next";
import { NextTool } from "@/components/tools/NextTool";
import { MoreText } from "@/components/data/MoreText";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { longDate } from "@convex/lib/months";
import { FILING_WINDOW_CLOSE_DAYS, FILING_WINDOW_WAIT_DAYS } from "@convex/lib/perm/constants";
import { BarRows } from "@/components/data/BarRows";
import { StepTimeline } from "@/components/recruitment/StepTimeline";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { getRecruitmentSummary, type Paper } from "@/lib/db/recruitment";
import { getAllPwdLink } from "@/lib/db/pwdLinks";
import { softFail } from "@/lib/softRead";
import { formatInt, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { LEAD_BANDS, NOTICE_METHODS, RECRUITMENT_STEPS } from "@/lib/recruitmentRecord";
import { withSocialCard } from "@/lib/socialCard";
import { stateName } from "@/lib/usStateNames";
import { StepBothSources } from "@/components/community/StepBothSources";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { roadAuthHref } from "@/lib/carriedCase";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { SITE_URL } from "@/lib/constants/site";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * Where and when PERM employers recruit, nationally: DOL's Form 9089 Section H
 * over every decided case filed on its current form, from
 * perm_docs['recruitment_summary']. Each employer's, law firm's and job's own
 * figures are on its page (`RecruitmentMix`).
 */

const TITLE = "PERM Recruitment: Ads, Steps and Timing";
const DESCRIPTION =
  "Where PERM employers advertise and how far ahead of filing they recruit: Sunday ads, newspapers by state, extra steps and the notice, from DOL's records.";
const PATH = "/perm-recruitment";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "perm-recruitment",
);

// Rebuilt with each quarterly disclosure load, which expires the page.
export const revalidate = 604800;

function PaperList({ papers, className, id }: { papers: Paper[]; className?: string; id?: string }) {
  return (
    <ol id={id} className={className}>
      {papers.map((p, i) => (
        <Fragment key={p.key}>
          {" "}
          <li className="flex items-baseline gap-3 py-2 text-base">
            <span className="w-6 shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground">{`${i + 1} `}</span>{" "}
            <span className="min-w-0">{keepWhole(p.label)}</span>{" "}
            <span className="ml-auto font-mono text-sm tabular-nums">{formatInt(p.n)}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

export default async function PermRecruitmentPage() {
  const [doc, wage] = await Promise.all([
    getRecruitmentSummary(),
    getAllPwdLink().catch(softFail("perm-recruitment/page.getAllPwdLink", null)),
  ]);
  const n = (rows: { id: string; n: number }[], id: string) => rows.find((r) => r.id === id)?.n ?? 0;
  const sunday = doc ? (doc.sundayEdition.Y ?? 0) : 0;
  const sundayKnown = doc ? sunday + (doc.sundayEdition.N ?? 0) : 0;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      {doc ? (
        <JsonLdScript
          schema={datasetSchemaFor(SITE_URL, ["perm-cases"], {
            name: "How PERM employers recruit: ads, newspapers and extra steps",
            description: DESCRIPTION,
            url: `${SITE_URL}${PATH}`,
          })}
        />
      ) : null}
      <div className="pt-10 sm:pt-12" />
      <header className="max-w-3xl">
        <PagePicture name="news" />{" "}
        <h1 className={PAGE_TITLE}>PERM recruitment: where employers recruit, and when</h1>{" "}
        {doc?.lead.firstStep ? (
          <p className="mt-4 text-lg leading-relaxed text-foreground" data-answer="">
            {`Half of PERM cases started recruiting at least ${doc.lead.firstStep.p50} days before filing.`}
          </p>
        ) : null}{" "}
        {doc?.lead.firstStep && doc.asOf ? (
          <AnswerShare
            line={`Half of PERM cases started recruiting at least ${doc.lead.firstStep.p50} days before filing, on DOL's record through ${longDate(doc.asOf)}.`}
            path="/perm-recruitment"
          />
        ) : null}{" "}
        {/* A phone keeps what the figures cover one tap away, so they're on the first screen. */}
        <PhoneFold phoneOnly plain className="mt-2" title={<span className="font-bold">What these figures cover</span>}>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            {doc
              ? `From the ${formatInt(doc.cases)} decided PERM cases filed on DOL's current form${doc.asOf ? `, through ${longDate(doc.asOf)}` : ""}: the newspapers, the additional steps and the notice of filing.`
              : "From DOL's own record of each PERM case's recruitment: the newspapers, the additional steps, the notice of filing and the timing."}
          </p>{" "}
          {doc ? (
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              It also shows how long before filing the recruiting began.
            </p>
          ) : null}
        </PhoneFold>
      </header>

      {!doc ? (
        <p className="mt-8 border-2 border-border bg-sage p-5 text-base">These figures are being built. Try again tomorrow.</p>
      ) : (
        <>
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-y-2 border-border py-5 lg:grid-cols-4" data-answer="">
            {[
              { value: doc.lead.firstStep ? `${doc.lead.firstStep.p50} days` : "None", label: "typical time from the first step to filing" },
              { value: formatShareOf(sunday, sundayKnown), label: "said the newspaper was a Sunday edition" },
              { value: formatShareOf(n(doc.steps, "job_search_website"), doc.cases), label: "used a job search website" },
              { value: formatShareOf(n(doc.notice, "posted"), doc.cases), label: "posted the notice at the workplace" },
            ].map((f) => (
              // The figure reads first on screen; the label stays first for a screen reader.
              <div key={f.label} className="flex flex-col-reverse justify-end">
                <dt className="text-base text-muted-foreground">{keepWhole(f.label)}</dt>{" "}
                <dd className="font-heading text-3xl font-bold tabular-nums">{f.value}</dd>
              </div>
            ))}
          </dl>{" "}
          <NextTool href="/tools/perm-deadline-calculator">Work out my filing window</NextTool>

          <section className="mt-12" aria-labelledby="timing">
            <h2 id="timing" className={SECTION_TITLE}>How long before filing</h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              {`The job order and the two Sunday ads must run ${FILING_WINDOW_WAIT_DAYS} to ${FILING_WINDOW_CLOSE_DAYS} days before filing `}
              (<span className="whitespace-nowrap">20 C.F.R. § 656.17(e)</span>).
            </p>
            <StepTimeline lead={doc.lead} />{" "}
            {wage ? (
              <MoreText gist={`From wage determination to filing: typically ${formatInt(wage.pwdToPerm.p50)} days.`} className="mt-6">
                <p className="text-base leading-relaxed">
                {`From the wage determination to the PERM filing typically took ${formatInt(wage.pwdToPerm.p50)} days, across the ${formatInt(wage.linked)} cases DOL's two files join. Half took ${formatInt(wage.pwdToPerm.p25)} to ${formatInt(wage.pwdToPerm.p75)} days. Those wage determinations were issued from ${longDate(wage.window.from)} to ${longDate(wage.window.to)}. An employer's or law firm's own figure is on its page once 10 of its cases join.`}
              </p>
              </MoreText>
            ) : null}
            <h3 className="mt-10 font-heading text-lg font-bold">When the first step ran</h3>{" "}
            <BarRows
              className="mt-4 max-w-3xl"
              label="Cases by days from the first step to filing"
              // Every list here is of shares, so a full bar is every case, not the biggest row.
              max={doc.leadBands.reduce((a, r) => a + r.n, 0)}
              rows={LEAD_BANDS.map((b) => {
                const v = n(doc.leadBands, b.id);
                const total = doc.leadBands.reduce((a, r) => a + r.n, 0);
                return { key: b.id, label: `${b.label} before filing`, value: v, text: formatShareOf(v, total), tone: "blue" as const };
              })}
            />{" "}
            <p className="mt-6 max-w-3xl text-base leading-relaxed">
              What this timing means for a case:{" "}
              <Link href="/guides/how-long-perm-recruitment-stays-valid" className="link font-bold">
                how long recruitment stays valid
              </Link>
              ,{" "}
              <Link href="/guides/waiting-on-your-green-card" className="link font-bold">
                where recruitment sits in the whole green card wait
              </Link>{" "}
              and{" "}
              <Link href="/blog/perm-processing-times-2026" className="link font-bold">
                how long PERM takes in 2026
              </Link>
              .
            </p>{" "}
            <p className="mt-4 max-w-3xl text-base leading-relaxed">
              Is it your own green card?{" "}
              <Link href={roadAuthHref("/signup", null)} className="link font-bold">
                Put your employer&apos;s recruitment days on your case
              </Link>{" "}
              and see the first and last day your PERM can be filed.
            </p>
          </section>

          <section className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-2 [&>*]:min-w-0" aria-label="Steps and notice">
            <div>
              <PhoneFold
                anchored
                row
                title={
                  <hgroup className="min-w-0 flex-1">
                    <h2 id="additional-steps" className={`scroll-mt-32 ${SECTION_TITLE}`}>Additional steps</h2>{" "}
                    <p className="mt-1 text-base leading-snug text-soft sm:hidden">{(() => { const top = [...RECRUITMENT_STEPS].sort((a, b) => n(doc.steps, b.id) - n(doc.steps, a.id))[0]!; return `${top.label}: ${formatShareOf(n(doc.steps, top.id), doc.cases)}, the most used`; })()}</p>
                  </hgroup>
                }
              >
              <p className="mt-2 text-base text-muted-foreground">
                A professional job needs three of these beyond the job order and the ads. Share of cases using each.
              </p>
              <BarRows
                className="mt-4"
                label="Share of cases using each additional step"
                max={doc.cases}
                rows={[...RECRUITMENT_STEPS]
                  .map((s) => ({ s, v: n(doc.steps, s.id) }))
                  .sort((a, b) => b.v - a.v)
                  .map(({ s, v }) => ({ key: s.id, label: s.label, value: v, text: formatShareOf(v, doc.cases) }))}
              />
              </PhoneFold>
            </div>{" "}
            <div>
              <PhoneFold
                anchored
                row
                title={
                  <hgroup className="min-w-0 flex-1">
                    <h2 id="notice-of-filing" className={`scroll-mt-32 ${SECTION_TITLE}`}>Notice of filing</h2>{" "}
                    <p className="mt-1 text-base leading-snug text-soft sm:hidden">{(() => { const top = [...NOTICE_METHODS].sort((a, b) => n(doc.notice, b.id) - n(doc.notice, a.id))[0]!; return `${top.label}: ${formatShareOf(n(doc.notice, top.id), doc.cases)}, the most used`; })()}</p>
                  </hgroup>
                }
              >
              <p className="mt-2 text-base text-muted-foreground">How the notice reached the workers. A case can use several.</p>
              <BarRows
                className="mt-4"
                label="Share of cases using each notice method"
                max={doc.cases}
                rows={[...NOTICE_METHODS]
                  .map((m) => ({ m, v: n(doc.notice, m.id) }))
                  .sort((a, b) => b.v - a.v)
                  .map(({ m, v }) => ({ key: m.id, label: m.label, value: v, text: formatShareOf(v, doc.cases), tone: "green" as const }))}
              />
              </PhoneFold>
            </div>
          </section>

          <PhonePart shutOn="both" title="The newspapers" line={doc.papers[0] ? `${doc.papers[0].label} leads, named on ${formatInt(doc.papers[0].n)} cases.` : "Every paper named for a print ad, and each state's."} className="mt-10">
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
          <section className="mt-12" aria-labelledby="papers">
            <h2 id="papers" className={SECTION_TITLE}>The newspapers</h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              Cases naming each paper for their print ads, one count per paper per case.
            </p>
            <PaperList id="newspapers" papers={doc.papers} className="mt-4 columns-1 gap-10 divide-y divide-border/60 md:columns-2 [&>li]:break-inside-avoid" />{" "}
            <ListPages listId="newspapers" total={doc.papers.length} perPage={25} phonePerPage={10} paramKey="papers" noun="newspapers" />{" "}
            <h3 className="mt-10 font-heading text-lg font-bold">By state</h3>{" "}
            <ul id="papers-by-state" className="mt-3 grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
              {Object.entries(doc.byState)
                .sort(([a], [b]) => stateName(a).localeCompare(stateName(b)))
                .map(([st, papers]) => (
                <Fragment key={st}>
                  {" "}
                  <li>
                    <details className="group/fold border-b border-border/60">
                      <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-base">
                        <span className="font-semibold">{stateName(st)}</span>{" "}
                        <span className="ml-auto min-w-0 text-right text-sm text-muted-foreground">{papers[0]?.label ?? ""}</span>
                        {" "}
                        <FoldCaret />
                      </summary>
                      <PaperList papers={papers} className="pb-3" />
                    </details>
                  </li>
                </Fragment>
              ))}
            </ul>{" "}
            <ListPages
              listId="papers-by-state"
              total={Object.keys(doc.byState).length}
              perPage={60}
              phonePerPage={10}
              paramKey="states"
              noun="states"
            />
          </section>
          </div>
          </PhonePart>{" "}

          <section className="mt-12 max-w-3xl" aria-labelledby="more">
            <h2 id="more" className={SECTION_TITLE}>The rules, step by step</h2>{" "}
            <ul className="mt-3 space-y-1 text-base">
              <li>
                <IntentLink href="/guides/perm-recruitment-checklist" className="link inline-flex min-h-11 items-center">
                  PERM recruitment requirements checklist
                </IntentLink>
              </li>{" "}
              <li>
                <IntentLink href="/guides/perm-sunday-ads-additional-recruitment-steps" className="link inline-flex min-h-11 items-center">
                  Sunday ads and additional recruitment steps
                </IntentLink>
              </li>{" "}
              <li>
                <IntentLink href="/guides/how-long-perm-recruitment-stays-valid" className="link inline-flex min-h-11 items-center">
                  How long recruitment stays valid
                </IntentLink>
              </li>{" "}
              <li>
                <IntentLink href="/guides/perm-notice-of-filing-sample" className="link inline-flex min-h-11 items-center">
                  The notice of filing, with a sample
                </IntentLink>
              </li>
            </ul>
          </section>

          <FinePrint summary="How these are counted" className="mt-10">
            <p>
              {`DOL's PERM disclosure files print each case's recruitment as the employer entered it on Form 9089 Section H: the job order's dates, the two print ads with their papers and dates, the additional steps and how the notice of filing was given. Only the form in use since June 2023 carries this, so the figures cover the ${formatInt(doc.cases)} decided cases filed on it. A case still waiting at DOL isn't in the files.`}
            </p>{" "}
            <p>
              {`Newspaper names are grouped across ${formatInt(doc.paperSpellings)} spellings ("The Seattle Times" and "Seattle Times" are one paper), and a case naming one paper for both ads counts once. Days before filing run from each step's start to the date DOL received the case. Each employer's, law firm's and job's own figures are on its page.`}
            </p>
          </FinePrint>
        </>
      )}

      <StepBothSources here="/perm-recruitment" groups={["pwd", "perm"]} foldOnPhone foldOnWide />{" "}
      <GuidesFor page="/perm-recruitment" skip={["how-long-perm-recruitment-stays-valid", "perm-sunday-ads-additional-recruitment-steps"]} />{" "}
      <DataProvenance datasets={["perm-cases"]} />
    </div>
  );
}
