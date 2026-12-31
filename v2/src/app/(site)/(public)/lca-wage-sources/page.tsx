import { FoldedFigures } from "@/components/ui/phone-table";
import { longDate } from "@convex/lib/months";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { ColumnChart } from "@/components/numbers/ColumnChart";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { buttonVariants } from "@/components/ui/button";
import { formatInt, formatShare } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getWageSources } from "@/lib/db/wageSources";
import { splitYears } from "@/lib/wageSourceYears";
import { entityHref } from "@/lib/entityPayload";
import { ROW_LINK } from "@/components/entities/caseRows";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";
import { AnswerShare } from "@/components/updates/AnswerShare";

/**
 * Where an H-1B's prevailing wage comes from. Under 20 CFR 655.731(a)(2) a
 * union contract's rate applies where one covers the occupation; otherwise the
 * employer picks the source, and DOL's LCA file says which one each
 * application used: OES, a private survey (with its publisher and name), or
 * a union contract. Read from perm_docs['lca_wage_sources'], rebuilt nightly.
 */

const TITLE = "H-1B Prevailing Wage Sources";
const DESCRIPTION =
  "Where H-1B prevailing wages come from: OES, private salary surveys or union contracts, plus the survey firms and the employers that use them most.";
const PATH = "/lca-wage-sources";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "lca-wage-sources");

export const revalidate = 86400;

const KIND_LABEL: Record<string, string> = {
  OES: "OES (DOL's wage data)",
  Survey: "A private salary survey",
  CBA: "A union contract",
  SCA: "A Service Contract Act wage",
  DBA: "A Davis-Bacon Act wage",
  Other: "Not stated",
};
const KINDS = ["OES", "Survey", "CBA", "SCA", "DBA", "Other"] as const;
/** A row's count drawn against the largest in its list; the number is printed beside the name. */
function Share({ of, most }: { of: number; most: number }) {
  return (
    <span aria-hidden="true" className="mt-1 block h-3 w-full bg-tint">
      <span className="block h-full bg-chart-blue" style={{ width: `${(of / most) * 100}%` }} />
    </span>
  );
}

/** A publisher's other names as employers typed them, one of each: case, punctuation and the company's ending don't make a new one. */
function otherNames(name: string, spellings: readonly string[]): string[] {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(inc|llc|llp|plc|lp|co|corp)\b/g, " ").replace(/\s+/g, " ").trim();
  const seen = new Set([key(name)]);
  return spellings.filter((s) => !seen.has(key(s)) && seen.add(key(s)));
}

export default async function LcaWageSourcesPage() {
  const doc = await getWageSources();
  const { shown: years, pending } = splitYears(doc?.years ?? []);
  const latest = years[years.length - 1];

  const answer = latest
    ? `In FY${latest.fy}, ${formatShare(latest.OES / latest.total)} of LCAs set their prevailing wage from DOL's OES data and ${formatShare(latest.Survey / latest.total)} from a private salary survey.`
    : "Each H-1B labor condition application names where its prevailing wage came from: DOL's OES data, a private survey or a union contract.";
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header className="max-w-3xl">
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}><KeepWhole>{"H-1B wage sources: where prevailing wages come from"}</KeepWhole></h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer={latest ? "" : undefined}>
          {keepWhole(answer)}
        </p>{" "}
        {latest ? <AnswerShare line={answer} path="/lca-wage-sources" /> : null}{" "}
        <Link href="/tools/compare-my-offer" className={buttonVariants({ size: "lg", className: "mt-4" })}>
          Compare my offer
        </Link>{" "}
        {latest ? (
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            A union contract&apos;s rate applies where one covers the job. Otherwise the employer picks the source, and
            DOL&apos;s file says which.
          </p>
        ) : null}
      </header>

      {!doc ? (
        <p className="mt-8 bg-sage p-5 text-base border-2 border-border">These figures are being built. Try again tomorrow.</p>
      ) : (
        <>
          <section className="mt-10" aria-labelledby="by-year">
            <h2 id="by-year" className={SECTION_TITLE}>Private surveys, by fiscal year</h2>{" "}
            {latest ? (
              <p className="mt-2 text-lg leading-relaxed">
                {`${formatShare(latest.Survey / latest.total)} of LCAs used a private salary survey in FY${latest.fy}${
                  years.length > 1 ? `, against ${formatShare(years[0]!.Survey / years[0]!.total)} in FY${years[0]!.fy}` : ""
                }.`}
              </p>
            ) : null}{" "}
            {years.length > 1 ? (
              <ColumnChart
                className="mt-4"
                label="Share of LCAs whose prevailing wage came from a private salary survey, by fiscal year"
                unit="Private survey share"
                format={(n) => formatShare(n / 100)}
                showMax={false}
                first={`FY${years[0]!.fy}`}
                last={`FY${latest!.fy}`}
                columns={years.map((y) => ({
                  key: String(y.fy),
                  // ColumnChart's scale never goes under 1, so the share travels out of 100.
                  value: (100 * y.Survey) / y.total,
                  label: `FY${y.fy}`,
                  top: formatShare(y.Survey / y.total),
                  tip: `FY${y.fy}: ${formatShare(y.Survey / y.total)} used a private survey\n${formatInt(y.Survey)} of ${formatInt(y.total)} LCAs`,
                }))}
              />
            ) : null}{" "}
            {pending.length > 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {pending.length === 1 ? `FY${pending[0]} appears` : `FY${pending[0]} to FY${pending[pending.length - 1]} appear`}{" "}
                once this site has read the wage source on most of {pending.length === 1 ? "its" : "their"} LCAs.
              </p>
            ) : null}{" "}
            <FinePrint summary="Every source, by fiscal year" className="mt-4">
              <ScrollBox label="Prevailing wage sources by fiscal year">
                <table className="w-full sm:min-w-[640px] border-collapse text-left text-base">
                  <caption className="sr-only">Prevailing wage sources by fiscal year </caption>
                  <thead>
                    <tr className="border-b-2 border-border text-sm">
                      <th scope="col" className="py-1.5 pr-3 font-bold">Fiscal year </th>
                      {KINDS.map((k) => (
                        <th key={k} scope="col" className={`py-1.5 pr-3 font-bold ${KINDS.indexOf(k) > 1 ? "max-sm:hidden" : ""}`}>{`${KIND_LABEL[k]} `}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {years.map((y) => (
                      <tr key={y.fy} className="border-b border-border max-sm:[&>td]:align-top">
                        <th scope="row" className="py-1.5 pr-3 font-semibold max-sm:align-top min-[360px]:max-sm:w-1/2">
                          {`FY${y.fy} `}
                          <FoldedFigures across wrap className="font-normal" items={KINDS.slice(2).map((k) => ({ key: k, label: KIND_LABEL[k] ?? k, value: formatInt(y[k]) }))} />
                        </th>
                        {KINDS.map((k) => (
                          <td key={k} className={`py-1.5 pr-3 tabular-nums ${KINDS.indexOf(k) > 1 ? "max-sm:hidden" : ""}`}>{`${formatInt(y[k])} `}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            </FinePrint>
          </section>

          <section className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0" aria-label="Surveys">
            <div>
              <h2 className={SECTION_TITLE}>Survey publishers</h2>{" "}
              <ol id="survey-publishers" className="mt-3 divide-y divide-border/60">
                {doc.publishers.map((p) => (
                  <Fragment key={p.name}>
                    {" "}
                    <li className="flex flex-wrap items-baseline gap-x-3 py-2 text-base">
                      <span className="min-w-0 flex-1">
                        <span className="font-bold">{keepWhole(p.name)}</span>{" "}
                        {otherNames(p.name, p.spellings).length > 0 ? (
                          <span className="block text-sm text-muted-foreground">{`also ${otherNames(p.name, p.spellings).join("; ")}`}</span>
                        ) : null}
                      </span>{" "}
                      <span className="ml-auto font-mono text-sm tabular-nums">{formatInt(p.n)}</span>{" "}
                      <Share of={p.n} most={Math.max(...doc.publishers.map((x) => x.n))} />
                    </li>
                  </Fragment>
                ))}
              </ol>{" "}
              <ListPages listId="survey-publishers" total={doc.publishers.length} perPage={doc.publishers.length} phonePerPage={6} paramKey="publishers" noun="publishers" />
            </div>{" "}
            <div>
              <h2 className={SECTION_TITLE}>Surveys named</h2>{" "}
              <ol id="surveys-named" className="mt-3 divide-y divide-border/60">
                {doc.surveys.slice(0, 15).map((s) => (
                  <Fragment key={s.name}>
                    {" "}
                    <li className="flex flex-wrap items-baseline gap-x-3 py-2 text-base">
                      <span className="min-w-0 flex-1">{keepWhole(s.name)}</span>{" "}
                      <span className="ml-auto font-mono text-sm tabular-nums">{formatInt(s.n)}</span>{" "}
                      <Share of={s.n} most={Math.max(...doc.surveys.map((x) => x.n))} />
                    </li>
                  </Fragment>
                ))}
              </ol>{" "}
              <ListPages listId="surveys-named" total={Math.min(doc.surveys.length, 15)} perPage={15} phonePerPage={6} paramKey="surveys" noun="surveys" />
            </div>
          </section>

          <section className="mt-12" aria-labelledby="employers">
            <h2 id="employers" className={SECTION_TITLE}>Employers that use private surveys most</h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              LCAs whose prevailing wage came from a private survey, and that count&apos;s share of the employer&apos;s
              LCAs with a wage source on file.
            </p>
            <ol id="survey-employers" className="mt-3 max-w-3xl divide-y divide-border/60">
              {doc.employers.map((e) => (
                <Fragment key={e.slug ?? e.name}>
                  {" "}
                  <li className="flex flex-wrap items-baseline gap-x-3 py-2 text-base">
                    {e.slug ? (
                      <IntentLink href={entityHref("employer", e.slug)} className={`${ROW_LINK} min-w-0 flex-1`}>
                        {e.name}
                      </IntentLink>
                    ) : (
                      <span className="min-w-0 flex-1">{e.name}</span>
                    )}{" "}
                    <span className="ml-auto font-mono text-sm tabular-nums">
                      {`${formatInt(e.survey)} (${formatShare(e.survey / e.lcas)})`}
                    </span>{" "}
                    <Share of={e.survey} most={Math.max(...doc.employers.map((x) => x.survey))} />
                  </li>
                </Fragment>
              ))}
            </ol>{" "}
            <ListPages listId="survey-employers" total={doc.employers.length} perPage={doc.employers.length} phonePerPage={6} paramKey="employers" noun="employers" />
          </section>

          <FinePrint summary="What this counts" className="mt-10">
            <p>
              Where a union contract covers the occupation, its rate is the prevailing wage. Otherwise, under 20 CFR
              655.731(a)(2), an employer &quot;is not required to use any specific methodology to determine
              the prevailing wage and may utilize a wage obtained from an OFLC NPC (OES), an independent authoritative
              source, or other legitimate sources of wage data.&quot; DOL&apos;s LCA file records the choice: the OES year,
              or the other source with the survey&apos;s publisher and name as the employer typed them. Spellings of one
              publisher are grouped (Radford, an Aon company, keeps its own line). These count {formatInt(doc.rows)} LCAs
              whose wage source this site has read so far, decided through {longDate(doc.asOf) ?? doc.asOf}. The count grows as older quarters
              are read.
            </p>
          </FinePrint>
        </>
      )}

      <DataProvenance datasets={["lca-disclosure"]} />
    </div>
  );
}
