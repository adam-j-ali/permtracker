/**
 * /immigration-appeals: how long an appeal to the Board of Immigration Appeals takes, from EOIR's monthly case file
 * (perm_docs['eoir_appeals'], scripts/ingest_eoir_appeals.py). The answer is the share decided within a year, with the
 * appeals still waiting counted as waiting; the decided ones' median is shown only beside that. No person or case is
 * named.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { FilesIcon, HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { AppealsByQuarter } from "@/components/courts/AppealsByQuarter";
import { BarRows, StackedBar, type BarRow } from "@/components/data/BarRows";
import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { SeriesLines } from "@/components/data/SeriesLines";
import { throughFy } from "@/lib/eoirYears";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { GuidesFor } from "@/components/content/GuidesFor";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getEoirAppeals } from "@/lib/db/eoirAppeals";
import { APPEAL_KINDS, APPEALS_PATH, APPEALS_SET, appealAnswer, appealOutcomes, outcomeShare, quarterCount, quarterMonths, type AppealGroup, type AppealKind } from "@/lib/eoirAppeals";
import { COURTS_PATH } from "@/lib/eoirCourts";
import { JUDGES_PATH } from "@/lib/eoirJudges";
import { countTrend } from "@/lib/figureTrend";
import { formatInt, formatShare, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE } from "@/lib/pageTitle";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { withSocialCard } from "@/lib/socialCard";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";
import { PhoneFold } from "@/components/ui/phone-fold";
import { AnswerShare } from "@/components/updates/AnswerShare";

// EOIR posts its case file once a month; the page is built from the stored figures and read again daily.
export const revalidate = 86400;

const TITLE = "How Long Does a BIA Appeal Take?";
const H1 = "How long does a BIA appeal take?";
const DESCRIPTION =
  "How many appeals the Board of Immigration Appeals decides within a year, detained or not, how many are waiting and how they end, from EOIR's own case file.";
const SOURCE = "Justice Department, EOIR case data";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: APPEALS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: APPEALS_PATH },
  },
  "immigration-appeals",
);

const H2 = "font-heading text-2xl font-bold sm:text-3xl";
const LEAD = "mt-2 max-w-3xl text-base leading-relaxed text-soft";
const TH = "px-3 py-2 text-right font-bold";
const TD = "px-3 py-2 text-right font-mono";

const shareText = (v: number | null | undefined) => (v === null || v === undefined ? "Too few" : formatShare(v));

/** The share decided inside 90, 180 and 365 days, every bar on one 0 to 100% scale. */
const WITHIN = [
  { days: "90", tick: "90 days", words: "within 90 days" },
  { days: "180", tick: "180 days", words: "within 180 days" },
  { days: "365", tick: "1 year", words: "within a year" },
] as const;

/** Three columns a group, the share decided inside each span, every group on one scale of 100. */
function WithinColumns({ groups }: { groups: readonly { key: string; title: string; group: AppealGroup }[] }) {
  return (
    <ChartTips label="Share of appeals decided within 90 days, 180 days and a year">
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 [&>*]:min-w-0">
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col">
            <h3 className="font-heading text-base font-bold leading-tight sm:text-lg">{g.title}</h3>{" "}
            <p className="text-sm text-muted-foreground">{`${formatInt(g.group.filed_12m)} filed`}</p>{" "}
            <div className="mt-auto grid grid-cols-3 gap-1 pt-3">
              {WITHIN.map((w) => {
                const share = g.group.within[w.days];
                const words = share === null ? "too few to say" : formatShare(share);
                return (
                  <div key={w.days} data-tip={`${g.title}\n${words} decided ${w.words}`} className="flex min-w-0 flex-col items-center">
                    <div className="flex h-36 w-full flex-col items-center justify-end border-b-2 border-input">
                      <span className="text-sm font-bold tabular-nums" aria-hidden="true">
                        {share === null ? "" : formatShare(share)}
                      </span>{" "}
                      {share === null ? null : (
                        <div
                          className="w-full border-t-2 border-data-good-ink bg-chart-green"
                          style={{ height: `${Math.max(2, share * 80)}%` }}
                        />
                      )}
                    </div>{" "}
                    <span className="text-center text-sm leading-tight" aria-hidden="true">
                      {w.tick}
                    </span>{" "}
                    <span className="sr-only">{`${words} decided ${w.words}. `}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </ChartTips>
  );
}

/** A group's share decided within a year: the last 12 months' filings, and the 12 months' before them. */
function yearRows(group: AppealGroup): BarRow[] {
  const now = group.within["365"];
  const before = group.year_before?.within_year ?? null;
  return [
    { key: "now", label: "Filed in the last 12 months", value: now, text: shareText(now), nullText: "Too few", tone: "green" },
    { key: "before", label: "Filed the 12 months before", value: before, text: shareText(before), nullText: "Too few", tone: "blue" },
  ];
}

/** The same appeals in the master search, or nothing while it's off. */
const inSearch = (filters: Record<string, string>) => (searchOn() ? searchRows(APPEALS_SET, filters) : undefined);

/** How one group's appeals decided in a year ended, each result opening its appeals; `of` picks the group in the search. */
function Outcomes({ group, label, of, fy }: { group: AppealGroup; label: string; of: { kind: AppealKind; filed_by?: "person" | "government" }; fy: number }) {
  const rows = appealOutcomes(group, of.kind === "visa_petition" ? "petition" : "court").map((r) => ({
    ...r,
    href: inSearch({ ...of, fy_decided: String(fy), outcome: r.keys.join(",") }),
  }));
  return <StackedBar className="mt-3" label={label} segments={rows} tones={rows.map((r) => r.tone)} />;
}

export default async function ImmigrationAppealsPage() {
  const doc = await getEoirAppeals();
  if (!doc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="scales" />{" "}
        <h1 className={PAGE_TITLE}>{H1}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The appeal figures from EOIR&apos;s case file aren&apos;t in yet.</p>
      </div>
    );
  }
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const fy = `FY${doc.fy}`;
  const { detained, not_detained: free } = doc.removal.custody;
  const { person, government } = doc.removal.by;
  const { removal, bond, judge_motion: judgeMotion, board_motion: boardMotion, visa_petition: petitions } = doc.kinds;
  const newest = doc.series[doc.series.length - 1];
  const yearBefore = doc.series.find((s) => newest && s.fy === newest.fy - 1);
  const kinds = APPEAL_KINDS.flatMap((k) => {
    const group = doc.kinds[k.key];
    return group ? [{ ...k, group }] : [];
  });
  const kindRows: BarRow[] = kinds.map((k) => ({
    key: k.key,
    label: k.label,
    value: k.group.waiting,
    text: formatInt(k.group.waiting),
    tone: "yellow",
    href: inSearch({ kind: k.key, outcome: "waiting" }) ?? k.href,
  }));
  const groups = [
    { key: "free", title: "The person isn't detained", group: free },
    { key: "held", title: "The person is detained", group: detained },
    { key: "person", title: "The person filed it", group: person },
    { key: "government", title: "The government filed it", group: government },
  ].flatMap((g) => (g.group ? [{ ...g, group: g.group }] : []));
  const lastCheck = doc.checks.years[doc.checks.years.length - 1];
  const dataset = datasetSchemaFor(SITE_URL, ["eoir-appeals"], {
    name: "Appeals to the Board of Immigration Appeals",
    description: DESCRIPTION,
    url: `${SITE_URL}${APPEALS_PATH}`,
    dateModified: doc.as_of,
    variableMeasured: ["Appeals waiting", "Appeals filed", "Appeals decided", "Share decided within a year", "Appeal outcome"],
  });

  const answer = appealAnswer(doc);
  // What each part a phone keeps closed says under its title.
  const aYearBack = doc.removal.quarters[Math.max(0, doc.removal.quarters.length - 4)];
  const aYearBackCount = aYearBack ? quarterCount(aYearBack, "all") : null;
  const quarterLine =
    aYearBack && aYearBackCount && aYearBackCount.filed > 0
      ? `Filed ${quarterMonths(aYearBack.quarter)}: ${formatShareOf(aYearBackCount.decided, aYearBackCount.filed)} decided so far.`
      : "Pick the months an appeal was filed in.";
  const waitingLine = yearBefore
    ? `FY${yearBefore.fy}: ${formatInt(yearBefore.filed)} appeals filed, ${formatInt(yearBefore.decided)} decided.`
    : `${formatInt(doc.waiting)} waiting on ${asOf}.`;
  const endsLine =
    person && government
      ? `Sent back to the judge in ${fy}: ${outcomeShare(person, "remanded")} of people's appeals, ${outcomeShare(government, "remanded")} of the government's.`
      : `Who appealed, and how each ${fy} appeal ended.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="scales" />{" "}
        <h1 className={PAGE_TITLE}>{H1}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {answer}
        </p>{" "}
        <AnswerShare line={answer} path="/immigration-appeals" />{" "}
        <Link href="/guides/check-an-immigration-court-case" className={cn(buttonVariants({ size: "lg" }), "mt-5 min-h-11")}>
          Check your own appeal
        </Link>
      </header>{" "}
      <section aria-labelledby="within-title" className="mt-10">
        <h2 id="within-title" className={H2}>
          How many are decided within a year
        </h2>{" "}
        <p className={LEAD}>
          Appeals of a judge&apos;s decision in a removal case. An appeal still waiting counts as waiting.
        </p>{" "}
        <FigurePlate
          title="Share decided within a year"
          subject={`Appeals filed in the 12 months to ${asOf}, and in the 12 months before`}
          source={SOURCE}
          className="mt-5"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
            {[
              { key: "free", title: "The person isn't detained", group: free },
              { key: "held", title: "The person is detained", group: detained },
            ].map(({ key, title, group }) =>
              group ? (
                <div key={key}>
                  <p className="mb-3 font-heading text-lg font-bold">{title}</p>{" "}
                  <BarRows max={1} rows={yearRows(group)} label={`Share decided within a year: ${title}`} />
                </div>
              ) : null,
            )}
          </div>
        </FigurePlate>{" "}
        {removal ? (
          <FigurePlate
            title={`What happened to the appeals decided in ${fy}`}
            subject="Every removal case appeal, whoever filed it"
            source={SOURCE}
            className="mt-6"
          >
            <Outcomes group={removal} label="How the appeals ended" of={{ kind: "removal" }} fy={doc.fy} />
          </FigurePlate>
        ) : null}
      </section>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label="Appeals waiting"
          icon={<HourglassMediumIcon weight="bold" />}
          value={formatInt(doc.waiting)}
          note={`of every kind, on ${asOf}`}
        />{" "}
        {newest ? (
          <Figure
            kind="measured"
            label={`Filed in ${fy}`}
            icon={<FilesIcon weight="bold" className="text-primary-text" />}
            value={formatInt(newest.filed)}
            note={`and ${formatInt(newest.decided)} decided, of every kind`}
            trend={yearBefore ? countTrend(newest.filed, yearBefore.filed, `in FY${yearBefore.fy}`, "info") : undefined}
          />
        ) : null}
      </FigureRow>{" "}
      <p className="mt-6 max-w-3xl text-base leading-relaxed">
        The Board of Immigration Appeals (BIA) reviews immigration judges&apos; decisions. Either side can appeal: the
        person, or the government.
      </p>{" "}
      <PhonePart title="Decided in 90 days, 180 days, and by who filed" line="The same appeals over shorter spans, and split by who appealed." shutOn="both" className="mt-10">
        <FigurePlate
          title="Share decided within 90 days, 180 days and a year"
          subject={`Appeals filed in the 12 months to ${asOf}`}
          source={SOURCE}
          className="mt-4"
        >
          <WithinColumns groups={groups} />
        </FigurePlate>{" "}
        {removal?.decided_days ? (
          <p className="mt-6 max-w-3xl text-base leading-relaxed">
            {`Half of the appeals decided in ${fy} took ${formatInt(removal.decided_days.median)} days or fewer. That leaves out every appeal still waiting, so it makes the Board look faster than it is.`}
          </p>
        ) : null}
      </PhonePart>{" "}
            <PhonePart title="How many are decided so far" line={quarterLine} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section id="by-quarter" aria-labelledby="quarter-title" className="mt-12 scroll-mt-24">
            <h2 id="quarter-title" className={H2}>
              How many are decided so far, by when they were filed
            </h2>{" "}
            <p className={LEAD}>Pick the months the appeal was filed in to see how many from then have a decision.</p>{" "}
            <FigurePlate
              title="Appeals decided so far"
              subject="By the three months they were filed in, removal cases"
              caption="A newer appeal has had less time to be decided, so its share is lower."
              source={SOURCE}
              className="mt-5"
            >
              <SearchParamsBoundary>
                <AppealsByQuarter quarters={doc.removal.quarters} asOf={asOf} />
              </SearchParamsBoundary>
            </FigurePlate>
          </section>
        </div>
      </PhonePart>{" "}
            <PhonePart title="What's waiting now" line={waitingLine} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section aria-labelledby="waiting-title" className="mt-12">
            <h2 id="waiting-title" className={H2}>
              What&apos;s waiting now
            </h2>{" "}
            <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
              <FigurePlate title="Waiting, by kind of appeal" subject={`${formatInt(doc.waiting)} on ${asOf}`} source={SOURCE}>
                <BarRows rows={kindRows} label="Appeals waiting, by what is being appealed" />
              </FigurePlate>{" "}
              <FigurePlate
                title="When the waiting ones were filed"
                subject="Removal case appeals, by fiscal year (October to September)"
                source={SOURCE}
              >
                <ColumnChart
                  tone="yellow"
                  label="Waiting appeals by the fiscal year they were filed in"
                  unit="Waiting"
                  first={`FY${doc.removal.waiting_since[0]?.fy ?? ""}`}
                  last={`FY${doc.removal.waiting_since.at(-1)?.fy ?? ""}`}
                  columns={doc.removal.waiting_since.map((w) => ({
                    key: String(w.fy),
                    label: w.fy > doc.fy ? `FY${w.fy} so far` : `FY${w.fy}`,
                    value: w.n,
                    partial: w.fy > doc.fy,
                    // Short over the column, where nine full counts run into each other; the tip and table give it whole.
                    top: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: w.n < 10_000 ? 1 : 0 }).format(w.n),
                    tip: `${w.fy > doc.fy ? `FY${w.fy} so far` : `FY${w.fy}`}\n${formatInt(w.n)} still waiting`,
                    href: inSearch({ kind: "removal", outcome: "waiting", fy_filed: String(w.fy) }),
                  }))}
                  fitTops
                />
              </FigurePlate>
            </div>{" "}
            <FigurePlate
              title="Appeals filed and decided each fiscal year"
              subject="Every kind of appeal, October to September"
              source={SOURCE}
              className="mt-8"
            >
              <SeriesLines
                label="Appeals filed and decided each fiscal year"
                unit="Appeals"
                counts={["appeal", "appeals"]}
                series={[
                  { key: "filed", label: "Filed", look: "yellow" },
                  { key: "decided", label: "Decided", look: "green" },
                ]}
                points={throughFy(doc.series, (s) => s.fy, doc.fy).whole.map((s) => ({
                  key: String(s.fy),
                  label: `Fiscal year ${s.fy}`,
                  tick: `FY${String(s.fy).slice(2)}`,
                  values: { filed: s.filed, decided: s.decided },
                }))}
              />{" "}
              {throughFy(doc.series, (s) => s.fy, doc.fy).later.map((s) => (
                <p key={s.fy} className="mt-3 text-base">{`FY${s.fy} so far: ${formatInt(s.filed)} filed and ${formatInt(s.decided)} decided.`}</p>
              ))}{" "}
              {searchOn() ? (
                <FinePrint summary="Open a year's appeals in search" className="mt-3">
                  <ul className="space-y-1">
                    {[...doc.series].reverse().map((s) => (
                      <li key={s.fy} className="flex flex-wrap items-center gap-x-4">
                        <span className="font-bold tabular-nums">{`FY${s.fy} `}</span>{" "}
                        <IntentLink href={inSearch({ fy_filed: String(s.fy) })!} className="link inline-flex min-h-11 items-center">
                          {`${formatInt(s.filed)} filed`}
                        </IntentLink>{" "}
                        <IntentLink href={inSearch({ fy_decided: String(s.fy) })!} className="link inline-flex min-h-11 items-center">
                          {`${formatInt(s.decided)} decided`}
                        </IntentLink>{" "}
                      </li>
                    ))}
                  </ul>
                </FinePrint>
              ) : null}
            </FigurePlate>
          </section>
        </div>
      </PhonePart>{" "}
            <PhonePart title="How appeals end" line={endsLine} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section id="outcomes" aria-labelledby="outcomes-title" className="mt-12 scroll-mt-24">
            <h2 id="outcomes-title" className={H2}>
              How appeals end
            </h2>{" "}
            {person && government ? (
              <p className={cn(LEAD, "max-sm:hidden")}>
                {`In ${fy}, ${outcomeShare(person, "remanded")} of the appeals people filed in removal cases were sent back to the judge. Of the government's own, ${outcomeShare(government, "remanded")} were.`}
              </p>
            ) : null}{" "}
            <FigurePlate
              title={`How the ${fy} appeals ended`}
              subject="Removal cases, by who appealed"
              caption="When an appeal is dismissed without a full review, the judge's decision stands too. The usual reasons are that it came late, that the right to appeal was given up, or that the written argument (the brief) never came."
              source={SOURCE}
              className="mt-5"
            >
              <div className="space-y-8">
                {person ? (
                  <div>
                    <h3 className="font-heading text-lg font-bold">The person appealed</h3>{" "}
                    <Outcomes group={person} label="How the person's appeals ended" of={{ kind: "removal", filed_by: "person" }} fy={doc.fy} />
                  </div>
                ) : null}{" "}
                {government ? (
                  <div>
                    <h3 className="font-heading text-lg font-bold">The government appealed</h3>{" "}
                    <Outcomes group={government} label="How the government's appeals ended" of={{ kind: "removal", filed_by: "government" }} fy={doc.fy} />
                  </div>
                ) : null}
              </div>
            </FigurePlate>
          </section>
        </div>
      </PhonePart>{" "}
      <section aria-labelledby="kinds-title" className="mt-12">
        <h2 id="kinds-title" className={cn(H2, "max-sm:sr-only")}>
          Other kinds of appeal
        </h2>{" "}
        <PhonePart title="Other kinds of appeal" line={removal ? `${formatInt(doc.waiting - removal.waiting)} waiting outside removal cases.` : `${kinds.length} kinds of appeal.`} className="sm:mt-0">
          <p className={LEAD}>
            {`Decided within a year counts the appeals filed in the last 12 months, waiting ones included. Typical days counts only the ones decided in ${fy}.`}
          </p>{" "}
          <PagedTable
            label="Each kind of appeal"
            className="mt-5"
            boxClassName="border-2 border-border bg-card"
            tableClassName="w-full sm:min-w-[720px] text-left text-base"
            headClassName="border-b-2 border-border bg-sage"
            bodyClassName="tabular-nums"
            noun="kinds"
            unpaged
            columns={[
              { label: "What's appealed", className: "px-3 py-2 font-bold", keys: kinds.map((k) => k.label) },
              { label: "Waiting", className: TH, keys: kinds.map((k) => k.group.waiting), descending: true },
              { label: `Filed in ${fy}`, className: TH, keys: kinds.map((k) => k.group.filed_fy), descending: true, fold: true },
              { label: `Decided in ${fy}`, className: TH, keys: kinds.map((k) => k.group.decided_fy), descending: true, fold: true },
              { label: "Decided within a year", className: TH, keys: kinds.map((k) => k.group.within["365"]), descending: true, fold: true },
              { label: "Typical days", className: TH, keys: kinds.map((k) => k.group.decided_days?.median ?? null), descending: true },
            ]}
            rows={kinds.map(({ key, label, group }) => (
                  <tr key={key} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-3 py-2 font-normal max-sm:align-top min-[360px]:max-sm:w-1/2">
                      {label}{" "}
                      <FoldedFigures across
                        wrap
                        items={[
                          { key: "filed", label: `Filed in ${fy}`, value: formatInt(group.filed_fy) },
                          { key: "decided", label: `Decided in ${fy}`, value: formatInt(group.decided_fy) },
                          { key: "within", label: "Decided within a year", value: shareText(group.within["365"]) },
                        ]}
                      />
                    </th>
                    <td className={TD}>{formatInt(group.waiting)}{" "}</td>
                    <td className={`${TD} max-sm:hidden`}>{formatInt(group.filed_fy)}{" "}</td>
                    <td className={`${TD} max-sm:hidden`}>{formatInt(group.decided_fy)}{" "}</td>
                    <td className={`${TD} max-sm:hidden`}>{shareText(group.within["365"])}{" "}</td>
                    <td className={TD}>{group.decided_days ? formatInt(group.decided_days.median) : "Too few"}{" "}</td>
                  </tr>
                ))}
          />
        </PhonePart>{" "}
        {bond ? (
          <div id="bond" className="mt-10 max-w-3xl scroll-mt-24">
            <PhoneFold
              anchored
              row
              title={
                <hgroup className="min-w-0 flex-1">
                  <h3 className="font-heading text-xl font-bold">Bond</h3>{" "}
                  <p className="text-base leading-snug text-soft sm:hidden">{`${formatInt(bond.waiting)} waiting`}</p>
                </hgroup>
              }
            >
            <p className="mt-2 text-base leading-relaxed">
              {`A bond appeal asks the Board to change a judge's decision on releasing someone from detention. ${formatInt(bond.waiting)} are waiting${bond.within["180"] !== null ? `, and ${formatShare(bond.within["180"])} are decided within 180 days` : ""}.`}
            </p>{" "}
            {doc.bond_by.person ? (
              <>
                <h4 className="mt-5 text-base font-bold">The person appealed the bond decision</h4>{" "}
                <Outcomes group={doc.bond_by.person} label="How the person's bond appeals ended" of={{ kind: "bond", filed_by: "person" }} fy={doc.fy} />
              </>
            ) : null}{" "}
            {doc.bond_by.government ? (
              <>
                <h4 className="mt-5 text-base font-bold">The government appealed the bond decision</h4>{" "}
                <Outcomes group={doc.bond_by.government} label="How the government's bond appeals ended" of={{ kind: "bond", filed_by: "government" }} fy={doc.fy} />
              </>
            ) : null}
            </PhoneFold>
          </div>
        ) : null}{" "}
        {judgeMotion && boardMotion ? (
          <div id="motions" className="mt-10 max-w-3xl scroll-mt-24">
            <PhoneFold
              anchored
              row
              title={
                <hgroup className="min-w-0 flex-1">
                  <h3 className="font-heading text-xl font-bold">Motions to reopen</h3>{" "}
                  <p className="text-base leading-snug text-soft sm:hidden">{"Asking for a finished case to be looked at again"}</p>
                </hgroup>
              }
            >
            <p className="mt-2 text-base leading-relaxed">
              A motion to reopen or reconsider asks for a finished case to be looked at again. One can go to the Board
              itself, and a judge&apos;s answer to one can be appealed.
            </p>{" "}
            <h4 className="mt-5 text-base font-bold">{`Motions the Board decided in ${fy}`}</h4>{" "}
            <Outcomes group={boardMotion} label="How motions to the Board ended" of={{ kind: "board_motion" }} fy={doc.fy} />{" "}
            <h4 className="mt-5 text-base font-bold">{`Appeals of a judge's answer decided in ${fy}`}</h4>{" "}
            <Outcomes group={judgeMotion} label="How appeals of a judge's answer to a motion ended" of={{ kind: "judge_motion" }} fy={doc.fy} />
            </PhoneFold>
          </div>
        ) : null}{" "}
        {petitions ? (
          <div id="visa-petitions" className="mt-10 max-w-3xl scroll-mt-24">
            <PhoneFold
              anchored
              row
              title={
                <hgroup className="min-w-0 flex-1">
                  <h3 className="font-heading text-xl font-bold">Denied family visa petitions</h3>{" "}
                  <p className="text-base leading-snug text-soft sm:hidden">{`${formatInt(petitions.waiting)} waiting`}</p>
                </hgroup>
              }
            >
            <p className="mt-2 text-base leading-relaxed">
              <KeepWhole>{`When USCIS denies a family petition such as the I-130, the person who filed it can appeal to the Board. ${formatInt(petitions.waiting)} are waiting. The Board decided ${formatInt(petitions.decided_fy)} in ${fy}, when ${formatInt(petitions.filed_fy)} new ones were filed.`}</KeepWhole>
            </p>{" "}
            <Outcomes group={petitions} label="How visa petition appeals ended" of={{ kind: "visa_petition" }} fy={doc.fy} />{" "}
            <p className="mt-3 text-base">
              <IntentLink href="/uscis-processing-times/i-130" className="link inline-flex min-h-11 items-center">
                <KeepWhole>How long USCIS takes with an I-130</KeepWhole>
              </IntentLink>
            </p>
            </PhoneFold>
          </div>
        ) : null}
      </section>{" "}
            <PhonePart title="Where these come from" line={`EOIR's immigration court case file, dated ${asOf}.`} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
            <h2 id="how-title" className={CARD_TITLE}>
              Where these come from
            </h2>{" "}
            <p className="mt-2 text-base leading-relaxed">
              <KeepWhole>{`Each figure is worked out here from the Justice Department's monthly immigration court case file, dated ${asOf}, read from`}</KeepWhole>{" "}
              <a href={doc.source.page} target="_blank" rel="noopener noreferrer" className="link">
                EOIR&apos;s FOIA Library
              </a>
              . EOIR is the office that runs the immigration courts and the Board. No person or case is named.
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              Our counts of appeals filed and decided each year are checked against{" "}
              <a href={doc.checks.url} target="_blank" rel="noopener noreferrer" className="link">
                EOIR&apos;s published totals
              </a>{" "}
              before they&apos;re stored.{" "}
              {lastCheck
                ? `Its count of appeals waiting is higher than the file's: ${formatInt(lastCheck.pending.eoir)} against ${formatInt(lastCheck.pending.ours)} at the end of FY${lastCheck.fy}. EOIR doesn't say how it counts them.`
                : null}
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              {searchOn() ? (
                <>
                  <Link href={searchRows(APPEALS_SET, { by: "outcome" })} className="link">
                    Search every appeal
                  </Link>{" "}
                  by year, kind, outcome or nationality.{" "}
                </>
              ) : null}
              The cases still before a judge are on{" "}
              <Link href={COURTS_PATH} className="link">
                the immigration court backlog page
              </Link>
              , and each judge&apos;s decisions are on{" "}
              <Link href={JUDGES_PATH} className="link">
                the immigration judges page
              </Link>
              .
            </p>
          </section>
        </div>
      </PhonePart>{" "}
      <GuidesFor page="/immigration-appeals" />{" "}
      <DataProvenance datasets={["eoir-appeals"]} className="mt-10" />
    </div>
  );
}
