/**
 * /border-encounters: CBP's encounters at the borders, month by month since October 2020, by border region and by
 * group, with each citizenship's and state's last 12 months, from CBP's own encounter files
 * (perm_docs['cbp_encounters'], scripts/ingest_cbp_encounters.py). Counts of events; no person is named.
 */
import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { CalendarBlankIcon, FlagIcon, MapPinIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { FactRows } from "@/components/data/FactRows";
import { BarRows, StackedBar, type BarRow } from "@/components/data/BarRows";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { Sparkline } from "@/components/data/Sparkline";
import { EncountersByMonth } from "@/components/data/MonthSeriesPlate";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { BORDER_ENCOUNTERS_PATH, cbpYearEarlier, countryName, regionName } from "@/lib/cbpEncounters";
import { stateName } from "@/lib/usStateNames";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getCbpByLaw, getCbpEncounters } from "@/lib/db/cbpEncounters";
import { shareTrend } from "@/lib/figureTrend";
import { formatInt, formatShare } from "@/lib/format";
import { ICE_DETENTION_PATH } from "@/lib/iceDetention";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { monthYear } from "@convex/lib/months";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

// CBP posts each month's file a few weeks after the month ends; the stored figures are read again daily.
export const revalidate = 86400;

const TITLE = "Border Encounters by Month and Country";
const DESCRIPTION =
  "CBP's encounters at the US borders each month since October 2020, by border, group, country and state, from CBP's own files.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: BORDER_ENCOUNTERS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: BORDER_ENCOUNTERS_PATH },
  },
  "border-encounters",
);

const monthName = (key: string) => monthYear(key) ?? key;
/** The groups' grounds, the largest first. */
/** Each region's fill in the stacked columns, bottom first. */
const REGION_FILLS: [string, string][] = [
  ["Southwest Land Border", "bg-chart-yellow"],
  ["Northern Land Border", "bg-chart-blue"],
  ["Other", "bg-chart-green"],
];

export default async function BorderEncountersPage() {
  const [doc, byLaw] = await Promise.all([
    getCbpEncounters(),
    // A failed read loses only the law's breakdown.
    getCbpByLaw().catch(softFail("border-encounters.byLaw", [] as { law: string; n: number }[])),
  ]);
  if (!doc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>Border encounters</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The encounter figures from CBP&apos;s files aren&apos;t in yet.</p>
      </div>
    );
  }
  const last = doc.months[doc.months.length - 1]!;
  const before = cbpYearEarlier(doc, last.month);
  const change = before ? (last.total - before.total) / before.total : null;
  const southwest = last.regions["Southwest Land Border"] ?? 0;
  const year = doc.months.slice(-12);
  const yearTotal = year.reduce((a, m) => a + m.total, 0);
  const groups = new Map<string, number>();
  for (const m of year) for (const [g, n] of Object.entries(m.groups)) groups.set(g, (groups.get(g) ?? 0) + n);
  const groupParts = [...groups.entries()].sort((a, b) => b[1] - a[1]).map(([g, n]) => ({ key: g, label: g, value: n }));
  const children = (groups.get("Unaccompanied children") ?? 0) + (groups.get("Families (adults and children together)") ?? 0);
  const top = doc.citizenship[0];
  // Each share against the same share a year before: the month against that month, the 12 months against the 12 before.
  const southwestBefore = before && before.total ? (before.regions["Southwest Land Border"] ?? 0) / before.total : null;
  const prior = doc.months.slice(-24, -12);
  const priorTotal = prior.reduce((a, m) => a + m.total, 0);
  const priorChildren = prior.reduce((a, m) => a + (m.groups["Unaccompanied children"] ?? 0) + (m.groups["Families (adults and children together)"] ?? 0), 0);
  const childrenBefore = prior.length === 12 && priorTotal && priorChildren ? priorChildren / priorTotal : null;
  // A row opens the search's counts for the same 12 months.
  const rowsOf = (field: "citizenship" | "state", name: string, names: readonly string[]) =>
    searchOn() && onlyName(name, names)
      ? searchRows("cbp-encounters", { [field]: name, month: `${year[0]!.month}..${last.month}` })
      : undefined;
  const citizenships = doc.citizenship.map((c) => c.name);
  const states = doc.states.map((s) => s.state);
  const countryRows: BarRow[] = doc.citizenship.map((c) => ({
    key: c.name,
    href: rowsOf("citizenship", c.name, citizenships),
    label: <span className="font-semibold">{countryName(c.name)}</span>,
    sub: `${formatShare(c.n / yearTotal)} of the year's encounters`,
    value: c.n,
    text: formatInt(c.n),
    tone: "blue",
  }));
  const stateRows: BarRow[] = doc.states.map((s) => ({
    key: s.state,
    href: rowsOf("state", s.state, states),
    label: <span className="font-semibold">{stateName(s.state)}</span>,
    value: s.n,
    text: formatInt(s.n),
    tone: "yellow",
  }));
  const trail = doc.months.slice(-24);
  const lawTotal = byLaw.reduce((a, r) => a + r.n, 0);
  const dataset = datasetSchemaFor(SITE_URL, ["cbp-encounters"], {
    name: "US border encounters by month",
    description: DESCRIPTION,
    url: `${SITE_URL}${BORDER_ENCOUNTERS_PATH}`,
    dateModified: doc.read_on,
    variableMeasured: ["Encounters", "Encounters by border region", "Encounters by group", "Encounters by citizenship"],
  });

  const answer = `CBP recorded ${formatInt(last.total)} encounters at the borders in ${monthName(last.month)}${
            change !== null ? `, ${formatShare(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than a year earlier` : ""
          }. ${formatInt(southwest)} were at the southwest border.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>Border encounters</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {answer}
        </p>{" "}
        <AnswerShare line={answer} path="/border-encounters" />{" "}
        <NextTool href="/immigration-courts">Find an immigration court</NextTool>
      </header>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label="Encounters"
          icon={<CalendarBlankIcon weight="bold" />}
          value={formatInt(last.total)}
          note={`in ${monthName(last.month)}`}
          visual={trail.length > 1 ? <Sparkline points={trail.map((m) => m.total)} label="Encounters each month" tips={trail.map((m) => `${monthYear(m.month) ?? m.month}\n${formatInt(m.total)} encounters`)} tone="neutral" surface="ink" className="mt-2 h-10" /> : undefined}
          trend={
            change !== null && before
              ? {
                  text: `${formatShare(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than in ${monthName(before.month)}`,
                  dir: change > 0 ? "up" : change < 0 ? "down" : "level",
                  tone: "info",
                }
              : undefined
          }
        />{" "}
        <Figure
          kind="measured"
          label="At the southwest border"
          icon={<MapPinIcon weight="bold" className="text-primary-text" />}
          value={formatShare(last.total ? southwest / last.total : 0)}
          note={`of the encounters in ${monthName(last.month)}`}
          trend={last.total && before && southwestBefore !== null ? shareTrend(southwest / last.total, southwestBefore, `in ${monthName(before.month)}`) : undefined}
        />{" "}
        <Figure
          kind="measured"
          label="Children and families"
          icon={<UsersThreeIcon weight="bold" className="text-primary-text" />}
          value={formatShare(yearTotal ? children / yearTotal : 0)}
          note="of the last 12 months' encounters: unaccompanied children and families together"
          trend={yearTotal && childrenBefore !== null ? shareTrend(children / yearTotal, childrenBefore, "in the 12 months before") : undefined}
        />{" "}
        {top ? (
          <Figure
            kind="measured"
            label="Most encounters, by citizenship"
            icon={<FlagIcon weight="bold" className="text-primary-text" />}
            value={countryName(top.name)}
            note={`${formatInt(top.n)} in the last 12 months`}
          />
        ) : null}
      </FigureRow>{" "}
      <SearchParamsBoundary>
        <EncountersByMonth
          title="Encounters each month, by where they happened"
          caption="An encounter is one event: a person met twice counts twice. The southwest and northern borders count both the Border Patrol between the ports of entry and CBP's officers at them; airports and seaports are CBP's officers alone."
          source="CBP nationwide encounters"
          months={doc.months.map((m) => [m.month, m.total, ...REGION_FILLS.map(([r]) => m.regions[r] ?? 0)])}
          regions={REGION_FILLS.map(([r, fill]) => [regionName(r), fill])}
          searchable={searchOn()}
        />
      </SearchParamsBoundary>{" "}
      {groupParts.length ? (
        <FigurePlate
          title="Who CBP encountered, the last 12 months"
          subject={`${formatInt(yearTotal)} encounters`}
          caption="CBP's own groups: single adults, families (adults and children encountered together), unaccompanied children and accompanied minors."
          source="CBP nationwide encounters"
          className="mt-10"
        >
          <RingChart
            label="CBP encounters by group over the last 12 months"
            shares
            className="max-w-2xl"
            parts={groupParts}
          >
            <RingFigure figure={formatInt(yearTotal)} words="encounters" />
          </RingChart>
        </FigurePlate>
      ) : null}{" "}
      {byLaw.length > 1 ? (
        <FigurePlate
          title="The law CBP used"
          subject={`${formatInt(lawTotal)} encounters since ${monthName(doc.months[0]!.month)}`}
          caption="Title 8 is CBP's immigration authority. Title 42 expulsions, in the interest of public health, ran from March 21, 2020 to May 11, 2023."
          source="CBP nationwide encounters"
          className="mt-10"
        >
          <StackedBar
            label={`CBP encounters since ${monthName(doc.months[0]!.month)} by the law used`}
            segments={byLaw.map((r) => ({ key: r.law, label: r.law, value: r.n }))}
            tones={["bg-chart-blue", "bg-chart-yellow"]}
          />{" "}
          <p className="mt-3 text-sm">
            <a href="https://www.cbp.gov/newsroom/stats/nationwide-encounters" target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center sm:min-h-0">
              CBP&apos;s definitions of each
            </a>
          </p>
        </FigurePlate>
      ) : null}{" "}
      <section aria-labelledby="countries-title" className="mt-12">
        <h2 id="countries-title" className={SECTION_TITLE}>
          Encounters by citizenship
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {`The last 12 months, ${monthName(year[0]!.month)} to ${monthName(last.month)}, the most first. CBP groups the countries it lists fewer of under Other.`}
        </p>{" "}
        <BarRows inline rows={countryRows} id="cbp-countries" label="CBP encounters by citizenship over the last 12 months" className="mt-5" />{" "}
        <ListPages listId="cbp-countries" total={countryRows.length} perPage={25} phonePerPage={10} noun="countries" />
      </section>{" "}
      <section aria-labelledby="states-title" className="mt-12">
        <h2 id="states-title" className={SECTION_TITLE}>
          Encounters by state
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          The last 12 months, by the state CBP records the encounter in, the most first.
        </p>{" "}
        <BarRows inline rows={stateRows} id="cbp-states" label="CBP encounters by state over the last 12 months" className="mt-5" />{" "}
        <ListPages listId="cbp-states" total={stateRows.length} perPage={25} phonePerPage={10} noun="states" />
      </section>{" "}
      <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
        <h2 id="how-title" className={CARD_TITLE}>
          Where these come from
        </h2>{" "}
        <FactRows
          className="mt-3 mb-3"
          rows={[
            {
              label: "Source",
              body: (
                <>
                  <KeepWhole>{`CBP's own counts, from the encounter files on`}</KeepWhole>{" "}
                  <a href={doc.source} target="_blank" rel="noopener noreferrer" className="link">
                    its Nationwide Encounters page
                  </a>
                  .
                </>
              ),
            },
            {
              label: "The word",
              body: (
                <IntentLink href="/blog/what-counts-as-a-border-encounter" className="link">
                  What counts as a border encounter
                </IntentLink>
              ),
            },
            {
              label: "Waits now",
              body: (
                <IntentLink href="/border-wait-times" className="link">
                  How long the wait is at each land crossing
                </IntentLink>
              ),
            },
            { label: "Updates", body: "Each file covers four fiscal years, and CBP revises a year until it closes. Each year here comes from the newest file that covers it." },
            {
              label: "What happens next",
              body: (
                <>
                  <IntentLink href={ICE_DETENTION_PATH} className="link">
                    People held by ICE
                  </IntentLink>{" "}
                  and{" "}
                  <IntentLink href="/immigration-courts" className="link">
                    their cases before a judge
                  </IntentLink>
                  .
                </>
              ),
            },
          ]}
        />
        {searchOn() ? (
          <p className="mt-1 text-base">
            <PendingLink href="/case-search?programs=cbp-encounters" className="link inline-flex min-h-11 items-center font-bold">
              Sort and filter every encounter count in the search
            </PendingLink>
          </p>
        ) : null}
      </section>{" "}
      <DataProvenance datasets={["cbp-encounters"]} className="mt-10" />
    </div>
  );
}
