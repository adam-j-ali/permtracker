import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { BuildingsIcon, FilesIcon, ScalesIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { DataProvenance } from "@/components/data/DataProvenance";
import { EmptyState } from "@/components/data/EmptyState";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { ROW_LINK } from "@/components/entities/caseRows";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { PagedTable } from "@/components/ui/paged-table";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { SITE_URL } from "@/lib/constants/site";
import { getFirmRanks, getFirmRanksSummary } from "@/lib/db/firmRanks";
import { firstThatFits } from "@/lib/describe";
import { yearOnYear } from "@/lib/yearOnYear";
import {
  BARS_SHOWN,
  NATION,
  certifiedShare,
  filingSplit,
  firmRanksAnswer,
  firmRanksAsOf,
  firmRanksWhere,
  firstRankedYear,
  lastYearWords,
  ordinal,
  rankedStates,
  shownYear,
  type FirmPlaceTotals,
  type FirmProgram,
  type FirmRankRow,
  type FirmRanksSummary,
} from "@/lib/firmRanks";
import { formatInt, formatShareOf } from "@/lib/format";
import { placeName, stateSlug } from "@/lib/h1bRanks";
import { openGraphBase } from "@/lib/openGraphBase";
import { pageDate } from "@/lib/pageDates";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";
import { AnswerShare } from "@/components/updates/AnswerShare";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases", "lca-disclosure"] as const;

/**
 * /law-firm-rankings and /law-firm-rankings/<state>: the busiest immigration law
 * firms in DOL's files, PERM decisions and certified H-1B LCAs, each for its
 * newest finished fiscal year. Reads `firm_ranks` and
 * perm_docs['firm_ranks_summary'] (scripts/build_firm_ranks.py, after each PERM
 * and LCA load). Firms only, never a person; volume, outcomes and pace, never a grade.
 */

export const FIRM_RANKS_PATH = "/law-firm-rankings";

const PROGRAM = {
  perm: {
    title: "PERM labor certifications",
    noun: "PERM decisions",
    unit: "decisions",
    countedAt: "where the job is",
  },
  lca: {
    title: "H-1B labor condition applications",
    noun: "certified H-1B LCAs",
    unit: "LCAs",
    countedAt: "where the job is",
  },
} as const;

const FAQS = [
  {
    q: "How are the firms ranked?",
    a: "By how many cases DOL decided with the firm named on them, in one fiscal year (October to September). PERM counts every decision: certified, denied or withdrawn. H-1B counts certified LCAs for the H-1B class. Each firm's spellings in DOL's files count as one firm.",
  },
  {
    q: "Is a busier firm a better firm?",
    a: "No. The rankings show how much each firm filed, how its PERM cases ended and how long they took. They say nothing about service, price or fit, and a smaller firm may suit a case better. Nothing here is a rating.",
  },
  {
    q: "Why does a state's ranking differ from the country's?",
    a: "A state's ranking counts only the cases for jobs in that state, so a national firm ranks by the work it files there. A firm's own page shows all of its filings.",
  },
  {
    q: "Why are individual attorneys not listed?",
    a: "DOL's files name the law firm, and this site names firms only. Each firm's page lists its filings, employers and outcomes.",
  },
];

function title(state: string) {
  return state === NATION ? "Top Immigration Law Firms by Year and State" : `Top Immigration Law Firms in ${placeName(state)}`;
}

function pathOf(state: string) {
  return state === NATION ? FIRM_RANKS_PATH : `${FIRM_RANKS_PATH}/${stateSlug(state)}`;
}

export async function firmRanksMetadata(state: string): Promise<Metadata> {
  const summary = await getFirmRanksSummary();
  const t = title(state);
  const path = pathOf(state);
  const name = state === NATION ? "the country" : placeName(state);
  let lead = "";
  const fy = summary ? shownYear(summary, "perm") : null;
  if (summary && fy !== null) {
    const top = (await getFirmRanks("perm", fy, state).catch(softFail("FirmRankingsPage.getFirmRanks", [])))[0];
    if (top) lead = `${top.name} led ${name} in FY${fy} with ${formatInt(top.filings)} PERM decisions.`;
  }
  const description = firstThatFits([
    `${lead} The 100 busiest immigration law firms in ${name} each year, by PERM decisions and H-1B LCAs, from DOL's files.`,
    `${lead} The busiest immigration law firms in ${name}, by PERM and H-1B, from DOL.`,
    `The busiest immigration law firms in ${name} each fiscal year, by PERM decisions and certified H-1B LCAs, from DOL's own files.`,
  ]);
  const titleField = `${t} | PERM Tracker`.length > 60 ? { absolute: t } : t;
  return {
    title: titleField,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBase, title: `${t} | PERM Tracker`, description, url: path },
  };
}

/**
 * A firm's name as its link. Inline, so a long name wraps beside its rank; the
 * vertical padding makes each line a 44px target on a phone without moving the text.
 */
const FIRM_LINK = "link py-[10px] sm:py-0";

function firmName(r: FirmRankRow, className: string = FIRM_LINK) {
  return r.linked ? (
    <IntentLink href={`/perm-attorneys/${r.slug}`} className={className}>
      {r.name}
    </IntentLink>
  ) : (
    r.name
  );
}

function subLine(program: FirmProgram, r: FirmRankRow): string {
  const parts: string[] = [];
  const clients = `${formatInt(r.employers)} employer${r.employers === 1 ? "" : "s"}`;
  if (program === "perm") {
    parts.push(clients);
    if (certifiedShare(r) !== null) parts.push(`${formatShareOf(r.certified, r.certified + r.denied)} certified`);
  } else {
    parts.push(`${formatInt(r.positions)} positions for ${clients}`);
  }
  parts.push(lastYearWords(r.prevRank));
  return parts.join(", ");
}

function bars(program: FirmProgram, list: readonly FirmRankRow[]): BarRow[] {
  return list.slice(0, BARS_SHOWN).map((r) => ({
    key: r.slug,
    label: (
      <>
        <span className="mr-1.5 font-mono tabular-nums text-muted-foreground">{r.rank}</span> {firmName(r)}
      </>
    ),
    sub: subLine(program, r),
    value: r.filings,
    text: formatInt(r.filings),
    tone: r.rank === 1 ? "primary" : "blue",
    tip: [
      `${ordinal(r.rank)}: ${r.name}`,
      `${formatInt(r.filings)} ${PROGRAM[program].noun}`,
      subLine(program, r),
      r.medianDays !== null ? `Typically ${formatInt(Math.round(r.medianDays))} days from filing to certification` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  }));
}

function Split({ program, totals, fy, place }: { program: FirmProgram; totals: FirmPlaceTotals; fy: number; place: string }) {
  const s = filingSplit(totals);
  return (
    <RingChart
      label={`Who filed the ${PROGRAM[program].noun} in ${place}, FY${fy}`}
      shares
      className="mt-8 max-w-2xl"
      parts={[
        { key: "top10", label: "The ten busiest firms", value: s.top10, color: "var(--chart-orange)" },
        { key: "others", label: "Every other firm", value: s.others, color: "var(--chart-blue)" },
        { key: "unnamed", label: "No law firm named", value: s.unnamed, color: "var(--chart-sage)" },
      ]}
    >
      <RingFigure figure={formatInt(s.all)} words={program === "perm" ? "decisions" : "LCAs"} />
    </RingChart>
  );
}

/**
 * The span of the busiest firms' median waits, said once. No claim that they're
 * alike: in the country they sit close, in one state they can be months apart.
 */
function WaitSpread({ list }: { list: readonly FirmRankRow[] }) {
  const days = list.map((r) => r.medianDays).filter((d): d is number => d !== null).map(Math.round);
  if (days.length < 2) return null;
  const lo = Math.min(...days);
  const hi = Math.max(...days);
  return (
    <p className="mt-6 max-w-2xl border-l-4 border-chart-blue bg-sage p-4 text-base leading-relaxed">
      The {days.length} busiest firms&apos; cases typically waited {formatInt(lo)} to {formatInt(hi)} days
      from filing to certification. Tap or hover over a firm for its own.
    </p>
  );
}

async function Ranking({ program, state, summary }: { program: FirmProgram; state: string; summary: FirmRanksSummary }) {
  const fy = shownYear(summary, program);
  if (fy === null) return null;
  const totals = summary.programs[program]?.years?.[String(fy)]?.places?.[state];
  const lastYear = summary.programs[program]?.years?.[String(fy - 1)]?.places?.[state];
  const list = await getFirmRanks(program, fy, state);
  const place = state === NATION ? "the country" : placeName(state);
  const p = PROGRAM[program];
  if (!totals || list.length === 0) {
    return (
      <PageSection id={program} title={`${p.title}, FY${fy}`}>
        <EmptyState
          title={`No firm to rank here for FY${fy}`}
          heading="h3"
          icon={<ScalesIcon weight="bold" />}
          action={
            state === NATION
              ? { href: "/perm-attorneys", label: "See every PERM law firm" }
              : { href: FIRM_RANKS_PATH, label: "See the whole country's ranking" }
          }
        >
          No law firm filed {keepWhole(p.noun)} for jobs in {place} in FY{fy}. A firm shows here once DOL&apos;s files name one.
        </EmptyState>
      </PageSection>
    );
  }
  const rest = list.slice(BARS_SHOWN);
  const totalsOf = (
    <>
      {/* Three figures. The busiest firm is the page's answer line and the first bar below, so it isn't a fourth
          figure, and lime stays on the action. */}
      <FigureRow>
        <Figure kind="measured"
          label={`${p.noun[0]!.toUpperCase()}${p.noun.slice(1)} naming a firm`}
          icon={<FilesIcon weight="bold" className="text-primary-text" />}
          trend={yearOnYear(totals.filings, lastYear?.filings, fy - 1)}
          value={formatInt(totals.filings)}
        />{" "}
        <Figure kind="measured"
          label="Law firms that filed them"
          icon={<ScalesIcon weight="bold" className="text-primary-text" />}
          trend={yearOnYear(totals.firms, lastYear?.firms, fy - 1)}
          value={formatInt(totals.firms)}
        />{" "}
        <Figure kind="measured"
          label="Naming no law firm"
          icon={<BuildingsIcon weight="bold" className="text-primary-text" />}
          trend={yearOnYear(totals.unnamed, lastYear?.unnamed, fy - 1)}
          value={formatInt(totals.unnamed)}
          note="The employer filed it itself"
        />
      </FigureRow>{" "}
      <Split program={program} totals={totals} fy={fy} place={place} />
    </>
  );
  return (
    <PageSection
      id={program}
      title={
        <>
          {keepWhole(p.title)}
          <span data-fy>, FY{fy}</span>
        </>
      }
      lede={`October ${fy - 1} to September ${fy}, counted ${p.countedAt}.`}
      // The page answers with the PERM ranking first; the second program's waits behind its own leader.
      foldOnPhone={program === "lca"}
      foldOnWide={program === "lca"}
      foldLine={program === "lca" && list[0] ? `${list[0].name} leads, with ${formatInt(list[0].filings)}.` : undefined}
    >
      {/* A state's own page leads with who files the most; the year's totals follow there. */}
      {state === NATION ? totalsOf : null}{" "}
      <BarRows id={`busiest-firms-${program}`} label={`The busiest law firms by ${p.noun}, FY${fy}, ${place}`} rows={bars(program, list)} className="mt-8" />{" "}
      <ListPages listId={`busiest-firms-${program}`} total={Math.min(BARS_SHOWN, list.length)} perPage={BARS_SHOWN} phonePerPage={8} paramKey={`firms-${program}`} noun="firms" />{" "}
      {state === NATION ? null : <div className="mt-8">{totalsOf}</div>}{" "}
      {program === "perm" ? <WaitSpread list={list.slice(0, BARS_SHOWN)} /> : null}{" "}
      {rest.length > 0 ? (
        <FinePrint summary={`Ranks ${BARS_SHOWN + 1} to ${list.length}`} className="mt-6">
          <PagedTable
            label={`Law firms ranked ${BARS_SHOWN + 1} to ${list.length}`}
            boxClassName="border-2 border-border"
            tableClassName="w-full min-w-[34rem] border-collapse text-left text-sm"
            noun="law firms"
            caption={
              <caption className="sr-only">
                Law firms ranked {BARS_SHOWN + 1} to {list.length} by {p.noun}, FY{fy}, {place}{" "}
              </caption>
            }
            sortParam={`firms-${program}`}
            headClassName="border-b-2 border-border"
            columns={[
              { key: "rank", label: "Rank", className: "p-2.5 text-right font-semibold", keys: rest.map((r) => r.rank) },
              { key: "firm", label: "Law firm", className: "p-2.5 font-semibold", keys: rest.map((r) => r.name) },
              {
                key: "filings",
                label: program === "perm" ? "Decisions" : "LCAs",
                className: "p-2.5 text-right font-semibold",
                keys: rest.map((r) => r.filings),
                descending: true,
              },
              { key: "employers", label: "Employers", className: "p-2.5 text-right font-semibold", keys: rest.map((r) => r.employers), descending: true },
              ...(program === "perm"
                ? [{ key: "days", label: "Typical days", className: "p-2.5 text-right font-semibold", keys: rest.map((r) => r.medianDays) }]
                : []),
              // A firm with no filings the year before has no rank then, and goes last either way.
              { key: "before", label: "The year before", className: "p-2.5 text-right font-semibold", keys: rest.map((r) => r.prevRank) },
            ]}
            rows={rest.map((r) => (
                  <tr key={r.slug} className="border-b border-border/40 last:border-b-0">
                    <td className="p-2.5 text-right font-mono tabular-nums">{r.rank}{" "}</td>
                    <th scope="row" className="p-2.5 font-semibold">
                      {firmName(r, ROW_LINK)}{" "}
                    </th>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatInt(r.filings)}{" "}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatInt(r.employers)}{" "}</td>
                    {program === "perm" ? (
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {r.medianDays === null ? "Too few" : formatInt(Math.round(r.medianDays))}{" "}
                      </td>
                    ) : null}
                    <td className="p-2.5 text-right tabular-nums">{r.prevRank === null ? "No filings" : ordinal(r.prevRank)}{" "}</td>
                  </tr>
                ))}
          />
        </FinePrint>
      ) : null}
    </PageSection>
  );
}

export async function FirmRankingsPage({ state }: { state: string }) {
  const summary = await getFirmRanksSummary();
  const path = pathOf(state);
  const name = placeName(state);
  const heading = state === NATION ? "Law firm rankings: the busiest immigration law firms" : `The busiest immigration law firms in ${name}`;
  const states = summary ? rankedStates(summary) : [];
  const updated = pageDate(state === NATION ? FIRM_RANKS_PATH : `${FIRM_RANKS_PATH}/[state]`, { firms: firmRanksAsOf(summary) });
  // The years the rankings hold, read from the builder's summary, so the label is never older or newer than the data.
  const permFrom = summary ? firstRankedYear(summary, "perm") : null;
  const lcaFrom = summary ? firstRankedYear(summary, "lca") : null;
  const from = [permFrom, lcaFrom].filter((y): y is number => y !== null);
  const since = (fy: number | null) => (fy === null ? "DOL" : `DOL, FY${fy} on`);
  // The answer line: the busiest firm for each program here. The rankings below read the same cached lists.
  const lead = async (program: FirmProgram) => {
    const fy = summary ? shownYear(summary, program) : null;
    if (fy === null) return { fy, top: null };
    const list = await getFirmRanks(program, fy, state).catch(softFail("FirmRankingsPage.answer", []));
    return { fy, top: list[0] ?? null };
  };
  const [permLead, lcaLead] = await Promise.all([lead("perm"), lead("lca")]);
  const answer = firmRanksAnswer(permLead, lcaLead);

  const schemas: object[] = [
    datasetSchemaFor(SITE_URL, DATASETS, {
      name: state === NATION ? "Top immigration law firms by fiscal year and state" : `Top immigration law firms in ${name}`,
      description: `Law firms ranked by PERM decisions (${since(permFrom)}) and by certified H-1B Labor Condition Applications (${since(lcaFrom)}), with outcomes, employers and typical days to certify.`,
      url: `${SITE_URL}${path}`,
      ...(from.length ? { temporalCoverage: `${Math.min(...from) - 1}-10-01/..` } : {}),
      variableMeasured: ["PERM decisions", "Certified share", "Typical days to certify", "Certified H-1B LCAs", "Positions"],
    }),
    getFAQPageSchema(FAQS),
  ];
  if (state !== NATION) schemas.push(breadcrumbSchema(path, name));

  return (
    <>
      <SiteBreadcrumbs date={updated} />
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        {schemas.map((s, i) => (
          <JsonLdScript key={i} schema={s} />
        ))}
        <header className="max-w-3xl">
          <PagePicture name="podium" />{" "}
          <h1 className={PAGE_TITLE}>{keepWhole(heading)}</h1>{" "}
          {answer ? <p className="mt-4 text-lg font-semibold leading-relaxed text-foreground" data-answer="">{answer}</p> : null}{" "}
          {answer ? <AnswerShare line={answer} path={path} /> : null}{" "}
          {/* 25 words with a three-word place, so it holds the page shape even when the answer above can't be read and
              this is the opening line. The firm-named rule is in the method note and the FAQ. */}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            <KeepWhole>
              {`Ranked by the PERM and H-1B cases DOL decided ${firmRanksWhere(state)}, from DOL's files. Each firm ` +
                "links to its full record."}
            </KeepWhole>
          </p>{" "}
          {/* This page's readers are mostly firms, so its step beside the answer is theirs; the frame's case box ends it. */}
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
            <span>Do you file PERM cases?</span>{" "}
            <Link href="/for-attorneys" className={buttonVariants()}>
              See the free deadline tracker
            </Link>
          </p>
        </header>{" "}
        {/* The way in comes first: another state's ranking is one press away, before the figures. */}
        {states.length > 0 ? (
          <ChapterFold
            summary={state === NATION ? "Rankings for one state" : "Rankings for another state"}
            hint={`Every state with ranked firms, ${formatInt(states.length)} in all`}
            className="mt-6"
          >
            <ul aria-label="Rankings by state" className="flex flex-wrap gap-2">
              {state !== NATION ? (
                <li>
                  <Link href={FIRM_RANKS_PATH} className={buttonVariants({ variant: "outline", size: "default" })}>
                    Whole country
                  </Link>{" "}
                </li>
              ) : null}
              {[...states]
                .sort((a, b) => (US_STATE_NAMES[a] ?? a).localeCompare(US_STATE_NAMES[b] ?? b))
                .map((code) => (
                  <Fragment key={code}>
                    <li>
                      {code === state ? (
                        <span aria-current="page" className={choiceVariants({ on: true })}>
                          {US_STATE_NAMES[code]}
                        </span>
                      ) : (
                        <IntentLink href={`${FIRM_RANKS_PATH}/${stateSlug(code)}`} className={choiceVariants()}>
                          {US_STATE_NAMES[code]}
                        </IntentLink>
                      )}{" "}
                    </li>
                  </Fragment>
                ))}
            </ul>
          </ChapterFold>
        ) : null}{" "}
        {summary ? (
          <>
            <Ranking program="perm" state={state} summary={summary} />{" "}
            <Ranking program="lca" state={state} summary={summary} />
          </>
        ) : (
          <EmptyState
            title="The rankings will show here"
            picture="practice"
            action={{ href: "/perm-attorneys", label: "See every PERM law firm" }}
            className="mt-8"
          >
            They&apos;re built from DOL&apos;s PERM and LCA files after each load. Meanwhile the law firm list ranks every
            firm by its PERM filings.
          </EmptyState>
        )}{" "}
        <section className="mt-12">
          <h2 className={SECTION_TITLE}>FAQs</h2>
          <FaqList items={FAQS} openFirst={false} />
        </section>{" "}
        <FinePrint summary="How these are counted" className="mt-8">
          <p>
            PERM counts every case DOL decided in the fiscal year with the firm named on it: certified, denied or withdrawn.
            The certified share leaves withdrawals out, because a withdrawal isn&apos;t a decision on the case. Days to
            certify run from filing to certification, shown when a firm has ten or more certifications. A case counts in
            the state of its job. Where DOL&apos;s older files print no worksite, it counts in the employer&apos;s state.
          </p>{" "}
          <p>
            <KeepWhole>
              {"H-1B counts certified LCAs for the H-1B class only (H-1B1 and E-3 left out), in the state of the " +
                "job. Positions are the workers each LCA covers. An LCA comes before the petition, and not every " +
                "LCA becomes one."}
            </KeepWhole>
          </p>{" "}
          <p>
            &quot;The year before&quot; is the firm&apos;s rank among every firm with filings there that year. Cases that
            name no law firm were filed by the employer itself: they&apos;re in the split above and ranked nowhere.
          </p>
        </FinePrint>{" "}
        <nav aria-label="Related" className="mt-8 flex flex-wrap gap-x-6 text-base">
          <IntentLink href="/perm-attorneys" className="link inline-flex min-h-11 items-center">
            Every PERM law firm
          </IntentLink>{" "}
          <IntentLink href="/blog/what-law-firm-volume-tells-you" className="link inline-flex min-h-11 items-center">
            What a law firm&apos;s PERM volume tells you
          </IntentLink>{" "}
          <IntentLink href="/h1b-employers" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Top H-1B employers"}</KeepWhole>
          </IntentLink>{" "}
          <IntentLink href="/sponsor-finder" className="link inline-flex min-h-11 items-center">
            Find a green card sponsor
          </IntentLink>{" "}
          <PendingLink href="/case-search" className="link inline-flex min-h-11 items-center">
            Search a firm&apos;s filings
          </PendingLink>
        </nav>{" "}
        <DataProvenance datasets={DATASETS} />
      </div>
    </>
  );
}
