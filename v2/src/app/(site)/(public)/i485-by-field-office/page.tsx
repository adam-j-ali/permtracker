/**
 * The I-485 by USCIS field office and service center.
 *
 * USCIS publishes, every quarter, how many I-485 applications each field
 * office received, approved, denied and had pending, split into family,
 * employment, humanitarian and other. It is the only public answer to "which
 * office is slowest", and nobody else prints it as a page. This one does,
 * employment-based first because that is the half a PERM leads to.
 *
 * What the page will not do: rank offices by a wait it cannot measure. The
 * file gives a pending pile and a quarter's output per office; dividing one
 * by the other is the time the office would need at that pace, said in years and labelled as that,
 * never as "months to your interview". A cell USCIS withholds (1 to 9 cases,
 * printed as D) stays withheld, not zero.
 */

import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { ZipSection } from "@/components/uscis/ZipSection";
import { FoldedFigures } from "@/components/ui/phone-table";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PhonePart } from "@/components/ui/phone-part";
import { longDate } from "@convex/lib/months";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { FinePrint } from "@/components/data/FinePrint";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { RecordStrip } from "@/components/home/RecordStrip";
import { BarRows, QuarterlyEmpty, type BarRow } from "@/components/data/BarRows";
import { ListPages } from "@/components/ui/list-pages";
import { buttonVariants } from "@/components/ui/button";
import { OfficeTable } from "@/components/uscis/OfficeTable";
import { countVs } from "@/lib/uscisTrends";
import { slotNamed } from "@/lib/uscisForms";
import type { RecordFigure } from "@/lib/recordCounts";
import { OfficeQuartersPick, type NationalQuarter } from "@/components/uscis/OfficeQuartersPick";
import { OfficePairPick } from "@/components/uscis/OfficePairPick";
import { packCounts, type OfficeQuarterCounts, type PairForm } from "@/components/uscis/officeQuarterCounts";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { ALL_FIELD_OFFICES, officeHref, POSTED_PLACES } from "@/lib/uscisOffices";
import { PostedFormsTable } from "@/components/uscis/PostedFormsTable";
import { getI130OfficeSeries, getI485OfficeQuarters, getI485Offices } from "@/lib/db/uscisQuarterly";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { softFail } from "@/lib/softRead";
import {
  monthsPhrase,
  quarterLabel,
  quarterMonths,
  quartersOfWork,
  rankOffices,
  splitOffices,
  sumMeasure,
  type OfficeRow,
} from "@/lib/uscisQuarterlyShape";
import { EntityStateMap } from "@/components/entities/EntityStateMap";
import { PagedTable } from "@/components/ui/paged-table";
import type { MapState } from "@/lib/stateMap";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatInt } from "@/lib/format";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";

const TITLE = "I-485 by Field Office: Processing Time";
const DESCRIPTION =
  "Employment-based I-485s received, approved, denied and pending at every USCIS field office and service center last quarter, from USCIS's own data.";
const PATH = "/i485-by-field-office";
const SITE = SITE_URL;
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-i485-offices"] as const;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/i485-by-field-office" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PATH,
  },
}, "i485-by-field-office");

export const revalidate = 604800;

const FAMILY_HEAD = "py-1.5 pr-3 font-bold";

const FAQS = [
  {
    q: "Which USCIS field office is fastest for an employment-based I-485?",
    a: "USCIS doesn't publish an employment-based wait per office, only a family-based one, so any page that gives an employment-based wait is guessing. It publishes each office's pending pile and its quarter's approvals and denials. This page divides the two into the time the pile would take at that quarter's pace: an office with 5,000 pending that decided 1,000 in the quarter has five quarters, about 1.3 years, of work in front of it. That compares offices. It doesn't predict your interview date.",
  },
  {
    q: "Can I compare my field office with another one for the I-485?",
    a: "Pick both under Compare two USCIS field offices. It shows each office's employment-based or family-based I-485s, or its I-130 petitions, approved, still waiting, received and denied, quarter by quarter, from USCIS's files. USCIS can move a case to another office before it's decided, so an office's approvals aren't one case's odds or wait.",
  },
  {
    q: "Why does my field office show so few employment-based approvals?",
    a: "Most employment-based I-485s are decided without an interview, at the National Benefits Center and the service centers. That's why those rows carry the large approval counts. A field office decides the cases USCIS routed to it for an interview. USCIS's own column heading says employment-based applications are received at a service center first.",
  },
  {
    q: "What does ‘withheld’ mean?",
    a: "USCIS prints a D where a cell holds between one and nine cases, because a count that small could identify a person. This page marks the cell as withheld and never shows it as zero. The state and national totals are USCIS's own printed figures, so a withheld cell never makes a total wrong.",
  },
  {
    q: "Can I choose my field office?",
    a: "No. USCIS's Policy Manual says a case that needs an interview goes to the field office with jurisdiction over where the applicant lives. USCIS has also moved I-485s between the National Benefits Center and field offices, and filers report cases worked at an office that isn't their local one. This page shows how busy each office is. It can't help you pick one.",
  },
  {
    q: "Can I see how long people waited at my office?",
    a: "USCIS doesn't publish that, so it comes from people who share their own dates. Each office's page lists the timelines shared from it: the days from filing the I-485 to biometrics, the interview and the green card. They're self-reported, checked before they show, and a median appears once five people from an office have shared.",
  },
  {
    q: "How current is this?",
    a: "It's the quarter USCIS published most recently, named on every figure. USCIS posts a quarter roughly three months after it ends. This site checks monthly and loads a new quarter the day it appears.",
  },
];

/** USCIS names a state in words; the map wants its two letters. */
const STATE_CODES = new Map(Object.entries(US_STATE_NAMES).map(([code, name]) => [name, code]));

/** Each state's waiting family-based I-485s over its field offices, the offices named in the state's line. */
function familyByState(offices: readonly OfficeRow[]): MapState[] {
  const byState = new Map<string, { n: number; offices: string[] }>();
  for (const o of offices) {
    const code = STATE_CODES.get(o.state);
    if (!code || !o.famPending) continue;
    const held = byState.get(code) ?? { n: 0, offices: [] };
    held.n += o.famPending;
    held.offices.push(`${o.office} ${formatInt(o.famPending)}`);
    byState.set(code, held);
  }
  return [...byState]
    .map(([state, s]) => ({ state, n: s.n, certified: 0, denied: 0, extra: `Offices: ${s.offices.join(", ")}` }))
    .sort((a, b) => b.n - a.n || a.state.localeCompare(b.state));
}

/** A pile measured in quarters of an office's decisions, in the years a reader counts in: "11.7 years". */
function years(quarters: number): string {
  const n = (quarters / 4).toFixed(1);
  return n === "1.0" ? "1 year" : `${n} years`;
}

function fmt(n: number | null): string {
  return n === null ? "withheld" : formatInt(n);
}

const EB_I485 = "131A";

export default async function I485ByFieldOfficePage() {
  const [data, quarters, posted, i130] = await Promise.all([
    getI485Offices(),
    // Only the quarter picker reads these; without them the page stands on its newest quarter.
    getI485OfficeQuarters().catch(softFail("i485-by-field-office/getI485OfficeQuarters", [])),
    // The page's answer to "how long at a field office"; a failed read only drops that line.
    getUscisPosted().catch(softFail("i485-by-field-office/getUscisPosted", null)),
    // Only the two-office comparison reads these; without them it offers the two I-485s.
    getI130OfficeSeries().catch(softFail("i485-by-field-office/getI130OfficeSeries", null)),
  ]);
  const postedRow = posted?.newest.find((r) => r.form === "I-485" && r.subtype === EB_I485 && r.office === ALL_FIELD_OFFICES);
  const postedMonths = postedRow && postedRow.posted !== null ? postedRow.posted : null;
  // Every form USCIS times for all field offices together. They have no page of their own: this is the field office page.
  const fieldRows = (posted?.newest.filter((r) => r.office === ALL_FIELD_OFFICES) ?? []).sort(
    (a, b) => a.form.localeCompare(b.form, "en", { numeric: true }) || a.subtype.localeCompare(b.subtype),
  );

  const faqSchema = getFAQPageSchema(FAQS);
  // USCIS's own table, transcribed: its creator is USCIS and its licence usa.gov's (datasetSchemaFor).
  const datasetSchema = datasetSchemaFor(SITE, DATASETS, {
    name: "USCIS I-485 applications by field office and service center",
    description:
      "I-485 applications received, approved, denied and pending at each USCIS field office and service center per fiscal quarter, by family, employment, humanitarian and other basis, from USCIS's quarterly performance data.",
    url: `${SITE}${PATH}`,
    ...(data ? { dateModified: data.quarterEnd } : {}),
    variableMeasured: ["applications received", "approved", "denied", "pending", "field office", "category of admission"],
  });

  const { fieldOffices, serviceCenters } = data ? splitOffices(data.offices) : { fieldOffices: [], serviceCenters: [] };
  const total = data?.total ?? null;
  const decidedNational = total && total.empApproved !== null && total.empDenied !== null ? total.empApproved + total.empDenied : null;
  const workNational = total && total.empPending !== null && decidedNational ? total.empPending / decidedNational : null;

  const ledgerCandidates: Array<RecordFigure | null> = data && total
    ? [
        total.empPending !== null
          ? {
              href: "#busiest",
              value: total.empPending,
              label: "employment-based I-485 applications pending, every office, USCIS's quarterly count",
              asOf: data.quarterEnd,
              asOfKind: "through" as const,
              trend: data.previous ? countVs(total.empPending, data.previous.empPendingByCode.ALL, slotNamed(data.previous), "fewer") : undefined,
            }
          : null,
        total.empApproved !== null ? { href: "#service-centers", value: total.empApproved, label: "employment-based I-485 approvals in the quarter", asOf: data.quarterEnd, asOfKind: "through" as const } : null,
        total.empDenied !== null ? { href: "#service-centers", value: total.empDenied, label: "employment-based denials in the quarter", asOf: data.quarterEnd, asOfKind: "through" as const } : null,
        total.empReceived !== null ? { href: "#every-office", value: total.empReceived, label: "employment-based applications received", asOf: data.quarterEnd, asOfKind: "through" as const } : null,
      ]
    : [];
  const ledger = ledgerCandidates.filter((f): f is RecordFigure => f !== null);

  // Each office's employment-based counts by quarter, for the two pickers (one array, sent to the page once).
  const listed = [...fieldOffices, ...serviceCenters];
  const officeCounts = listed.map((o): OfficeQuarterCounts => [
    o.office,
    officeHref(o.code),
    quarters.flatMap((q) => {
      const row = q.byCode[o.code];
      return [row?.empReceived ?? null, row?.empApproved ?? null, row?.empDenied ?? null, row?.empPending ?? null];
    }),
  ]);

  const i485Quarters = quarters.map((q) => quarterMonths(q.fy, q.quarter));
  const pairForms: PairForm[] = [
    { value: "eb", label: "Employment I-485", what: "Employment-based I-485s", quarters: i485Quarters },
    {
      value: "family",
      label: "Family I-485",
      what: "Family-based I-485s",
      quarters: i485Quarters,
      counts: listed.map((o) =>
        packCounts(
          quarters.flatMap((q) => {
            const row = q.byCode[o.code];
            return [row?.famReceived ?? null, row?.famApproved ?? null, row?.famDenied ?? null, row?.famPending ?? null];
          }),
        ),
      ),
    },
  ];
  if (i130?.quarters.length) {
    pairForms.push({
      value: "i130",
      label: "I-130",
      what: "I-130 petitions",
      quarters: i130.quarters.map((q) => quarterMonths(q.fy, q.quarter)),
      counts: listed.map((o) => packCounts(i130.byCode[o.code] ?? [])),
    });
  }

  const busiest = rankOffices(fieldOffices, "empPending", 15);
  const prev = data?.previous ?? null;
  const busiestRows: BarRow[] = busiest.map((o) => {
    const before = prev ? prev.empPendingByCode[o.code] : undefined;
    const delta = before !== undefined && before !== null && o.empPending !== null ? o.empPending - before : null;
    return {
      key: o.code,
      href: officeHref(o.code) ?? undefined,
      label: `${o.office}, ${o.state}`,
      sub: delta === null
        ? `${fmt(o.empApproved)} approved, ${fmt(o.empDenied)} denied in the quarter`
        : `${delta >= 0 ? "+" : ""}${delta.toLocaleString("en-US")} since ${prev ? slotNamed(prev) : "last quarter"}, ${fmt(o.empApproved)} approved, ${fmt(o.empDenied)} denied`,
      value: o.empPending,
      text: fmt(o.empPending),
      // Still waiting at the office: soft yellow, the site's "pending".
      tone: "yellow" as const,
    };
  });

  const WORK_FLOOR = 1000;
  const workRows: BarRow[] = fieldOffices
    .filter((o) => (o.empPending ?? 0) >= WORK_FLOOR)
    .map((o) => ({ o, q: quartersOfWork(o) }))
    .filter((x): x is { o: OfficeRow; q: number } => x.q !== null)
    .sort((a, b) => b.q - a.q)
    .slice(0, 15)
    .map(({ o, q }) => ({
      key: o.code,
      href: officeHref(o.code) ?? undefined,
      label: `${o.office}, ${o.state}`,
      sub: `${fmt(o.empPending)} pending against ${((o.empApproved ?? 0) + (o.empDenied ?? 0)).toLocaleString("en-US")} decided in the quarter`,
      value: q,
      text: `${years(q)} at this pace`,
      tone: "blue" as const,
    }));

  // Family-based I-485s (a relative's petition), the same quarter: most people at a field office file this way, so the
  // page draws them by state and lists the offices holding the most (Nov 26 2026).
  const familyTop = rankOffices(fieldOffices, "famPending", 15);
  const familyStates = familyByState(fieldOffices);
  const familyTotal = familyStates.reduce((n, x) => n + x.n, 0);

  const centerRows: BarRow[] = [...serviceCenters]
    .sort((a, b) => (b.empApproved ?? 0) - (a.empApproved ?? 0))
    .map((o) => ({
      key: o.code,
      href: officeHref(o.code) ?? undefined,
      label: `${o.office} (${o.code})`,
      sub: `${fmt(o.empDenied)} denied, ${fmt(o.empPending)} pending`,
      value: o.empApproved,
      text: fmt(o.empApproved),
    }));
  const fieldApproved = sumMeasure(fieldOffices, "empApproved");
  const centerApproved = sumMeasure(serviceCenters, "empApproved");

  const answer =
    postedMonths !== null && posted
      ? `USCIS posts ${monthsPhrase(postedMonths)} for an employment-based I-485 at every field office, as of ${formatAsOf(posted.published) ?? posted.published}.`
      : null;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"I-485 by field office: processing time"}</KeepWhole>
        </h1>{" "}
        {/* The answer first: USCIS's one posted time for every field office, with its posting's day. */}
        {answer ? (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
            {keepWhole(`${answer} Find your office below.`)}
          </p>
        ) : null}{" "}
        {answer ? <AnswerShare line={answer} path="/i485-by-field-office" /> : null}{" "}
        <p className={postedMonths !== null ? "mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground" : "mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground"}>
          What each USCIS office received, decided and still holds
          {data ? ` in ${quarterLabel(data.fy, data.quarter)}` : ""}, employment-based first.
        </p>{" "}
        {data && total ? (
          <a href="#every-office" className={`${buttonVariants()} mt-4`}>
            Find your office
          </a>
        ) : null}
      </header>{" "}
      <ZipSection />

      {!data || !total ? (
        <>
          <QuarterlyEmpty file="i485_performance_data" />{" "}
          <StageClosingBox stage="i485" source="i485-by-field-office" className="mt-12 max-w-5xl" />
        </>
      ) : (
        <>
          <RecordStrip record={ledger} label="The quarter at USCIS's offices" />

          {/* First things first: the search and the list, then the charts. */}
          <section id="every-office" className="mt-12 scroll-mt-24" data-embed="i485-by-field-office">
            <h2 className={SECTION_TITLE}>Find your office</h2>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
              {fieldOffices.length} field offices and {serviceCenters.length} service
              centers, busiest first. Not sure which one has your case? See{" "}
              <Link href="/guides/which-uscis-office-has-your-case" className="link">
                how to check which office has your case
              </Link>
              .
            </p>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed">
              <KeepWhole>{"Places USCIS posts times for that aren't in that file: "}</KeepWhole>
              {POSTED_PLACES.map((o, i) => (
                <span key={o.code}>
                  {i > 0 ? ", " : ""}
                  <IntentLink href={`/i485-by-field-office/${o.slug}`} className="link inline-flex min-h-11 items-center">
                    {o.name}
                  </IntentLink>
                </span>
              ))}
              .
            </p>{" "}
            <div className="mt-4">
              <OfficeTable rows={[...fieldOffices, ...serviceCenters]} />
            </div>{" "}
            {quarters.length > 1 ? (
              <SearchParamsBoundary>
                <OfficeQuartersPick
                  quarters={quarters.map((q): NationalQuarter => {
                    const all = q.byCode.ALL;
                    return [q.quarterEnd.slice(0, 7), all?.empReceived ?? null, all?.empApproved ?? null, all?.empDenied ?? null];
                  })}
                  offices={officeCounts}
                />
              </SearchParamsBoundary>
            ) : null}
          </section>{" "}
          {quarters.length > 0 ? (
            <PhonePart row title="Compare two USCIS field offices" line="I-485 and I-130: approved, waiting, received and denied, quarter by quarter.">
              <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
                <section id="two-offices" className="mt-12 max-w-3xl scroll-mt-24" aria-labelledby="two-offices-h">
                  <h2 id="two-offices-h" className={SECTION_TITLE}>
                    <KeepWhole>{"Compare two USCIS field offices: I-485 and I-130"}</KeepWhole>
                  </h2>{" "}
                  <div className="mt-4">
                    <SearchParamsBoundary>
                      <OfficePairPick forms={pairForms} offices={officeCounts} />
                    </SearchParamsBoundary>
                  </div>
                </section>
              </div>
            </PhonePart>
          ) : null}{" "}
          {/* Their own case, once they've found the office: before the charts, and the page's one box. */}
          <StageClosingBox stage="i485" source="i485-by-field-office" className="mt-12 max-w-5xl" />{" "}
          {posted && fieldRows.length > 0 ? (
            <PhonePart shutOn="both" title="All field offices together" line={`${formatInt(fieldRows.length)} posted waits that cover every field office at once.`} className="max-sm:mt-3">
              <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                <section id="all-field-offices" className="mt-12 scroll-mt-24" aria-labelledby="all-field-offices-h">
                  <h2 id="all-field-offices-h" className={SECTION_TITLE}>
                    All field offices together
                  </h2>{" "}
                  <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                    {`USCIS posts some times for every field office at once, not office by office. Each is the time within which it finished 8 cases in 10, as of its ${formatAsOf(posted.published) ?? posted.published} posting.`}
                  </p>{" "}
                  <PostedFormsTable rows={fieldRows} label="Every form USCIS times for all field offices together" />{" "}
                  <p className="mt-2 text-base">
                    <a href="#every-office" className="link inline-flex min-h-11 items-center font-bold">
                      See each office
                    </a>
                  </p>
                </section>
              </div>
            </PhonePart>
          ) : null}
          <PhonePart
            shutOn="both"
            title="Charts: the busiest offices and the service centers"
            line={busiest[0]?.empPending != null ? `${busiest[0].office}, ${busiest[0].state} holds the most of any field office: ${formatInt(busiest[0].empPending)} employment-based I-485s pending.` : "Pending cases and years of work, office by office."}
            row
          >
          <section id="busiest" className="mt-12 scroll-mt-24">
            <FigurePlate
              title="Employment-based I-485 pending"
              subject="The busiest field offices"
              caption={
                <>
                  Applications awaiting a decision at each office on the quarter&apos;s
                  last day, with the change since the previous quarter where this site
                  holds it. Field offices only. The service centers have their own chart below.
                </>
              }
              source={<><UscisQuarterlySource asOf={data.quarterEnd} />, employment-based, pending.</>}
            >
              <BarRows id="busiest-rows" label="Busiest field offices by pending employment I-485s" rows={busiestRows} />{" "}
              <SearchParamsBoundary>
                <ListPages listId="busiest-rows" total={busiestRows.length} perPage={10} phonePerPage={5} paramKey="busiest" noun="offices" />
              </SearchParamsBoundary>
            </FigurePlate>
          </section>

          {workNational !== null ? (
            <p className="mt-12 max-w-2xl text-base leading-relaxed text-soft">
              Nationally, the employment-based pending pile is{" "}
              <b className="font-bold text-foreground">{years(workNational)} of work</b>{" "}
              at the quarter&apos;s pace of {decidedNational!.toLocaleString("en-US")} decisions, every
              office and service center together.
            </p>
          ) : null}

          {workRows.length > 0 ? (
            <section id="quarters-of-work" className="mt-4 scroll-mt-24">
              <FigurePlate
                title="Years each office would need for its pile"
                subject={`Offices with ${WORK_FLOOR.toLocaleString("en-US")} or more employment-based pending`}
                caption={
                  <>
                    Pending divided by the quarter&apos;s approvals plus denials: how long the
                    office would need at that pace to clear what it holds.
                    This compares how busy offices are. It doesn&apos;t tell you how long any one case will take. An office
                    that cleared old cases in a burst reads better this quarter than next.
                  </>
                }
                source={<>Arithmetic on USCIS&apos;s pending, approved and denied columns, {quarterLabel(data.fy, data.quarter)}.</>}
              >
                <BarRows id="work-rows" label="Years of work pending, by field office" rows={workRows} />{" "}
                <SearchParamsBoundary>
                  <ListPages listId="work-rows" total={workRows.length} perPage={10} phonePerPage={5} paramKey="work" noun="offices" />
                </SearchParamsBoundary>
              </FigurePlate>
            </section>
          ) : null}

          <section id="service-centers" className="mt-12 scroll-mt-24">
            <FigurePlate
              title="Where employment-based I-485s are approved"
              subject="Service centers against the field offices"
              caption={
                <>
                  The service centers and the National Benefits Center approved{" "}
                  {centerApproved.total.toLocaleString("en-US")}<KeepWhole>{" employment-based I-485s in the quarter. Every field office together approved"}</KeepWhole>{" "}
                  {fieldApproved.total.toLocaleString("en-US")}
                  {fieldApproved.withheld ? ` (${fieldApproved.withheld} cells withheld)` : ""}. Most
                  employment-based cases are decided without an interview. That&apos;s why the
                  field-office rows above carry small approval counts beside large piles.
                </>
              }
              source={<><UscisQuarterlySource asOf={data.quarterEnd} />, approved in the quarter.</>}
            >
              <BarRows label="Service center approvals in the quarter" rows={centerRows} />
            </FigurePlate>
          </section>

          {familyStates.length > 1 && data ? (
            <section id="family" className="mt-12 scroll-mt-24">
              <FigurePlate
                title="Family-based I-485 pending"
                subject="By the state of the field office"
                caption={
                  <>
                    Green card applications filed through a relative, such as a husband, wife or parent, awaiting a
                    decision on the quarter&apos;s last day, by the state of the office that holds them. Under the map are
                    the offices holding the most, with the quarter&apos;s decisions and how long that pace would take.
                    {workRows.length > 0 ? null : " It compares workload. It doesn't tell you how long any one case will take."}
                  </>
                }
                source={<><UscisQuarterlySource asOf={data.quarterEnd} />, family-based, pending.</>}
              >
                <EntityStateMap
                  noun="cases"
                  label="Family-based I-485s waiting, by state"
                  eras={[{ id: "quarter", label: `waiting on ${longDate(data.quarterEnd) ?? data.quarterEnd}`, choice: "Newest quarter", total: familyTotal, states: familyStates }]}
                />{" "}
                <FinePrint summary={`${familyTop[0]!.office} holds the most, ${fmt(familyTop[0]!.famPending)}: the fifteen busiest offices and their decisions`} className="mt-4">
                  <PagedTable
                    label="Family-based I-485s at the fifteen offices holding the most"
                    tableClassName="w-full sm:min-w-[32rem] border-collapse text-left text-base"
                    headClassName="border-b-2 border-border text-sm"
                    noun="offices"
                    columns={[
                      { label: "Office", className: FAMILY_HEAD, keys: familyTop.map((o) => `${o.office}, ${o.state}`) },
                      { label: "Waiting", className: FAMILY_HEAD, keys: familyTop.map((o) => o.famPending), descending: true },
                      { label: "Approved", className: FAMILY_HEAD, keys: familyTop.map((o) => o.famApproved), descending: true, fold: true },
                      { label: "Denied", className: FAMILY_HEAD, keys: familyTop.map((o) => o.famDenied), descending: true, fold: true },
                      { label: "Years at this pace", className: FAMILY_HEAD, keys: familyTop.map((o) => quartersOfWork(o, "fam")), descending: true },
                    ]}
                    rows={familyTop.map((o) => {
                          const q = quartersOfWork(o, "fam");
                          const href = officeHref(o.code);
                          return (
                            <tr key={o.code} className="border-b border-border max-sm:[&>td]:align-top">
                              <th scope="row" className="py-1.5 pr-3 font-semibold max-sm:align-top">
                                {href ? (
                                  <IntentLink href={href} className="link inline-flex min-h-11 items-center">{`${o.office}, ${o.state}`}</IntentLink>
                                ) : (
                                  `${o.office}, ${o.state}`
                                )}{" "}
                                <FoldedFigures
                                  wrap
                                  className="font-normal"
                                  items={[
                                    { key: "approved", label: "Approved", value: fmt(o.famApproved) },
                                    { key: "denied", label: "Denied", value: fmt(o.famDenied) },
                                  ]}
                                />
                              </th>
                              <td className="py-1.5 pr-3 tabular-nums">{fmt(o.famPending)}{" "}</td>
                              <td className="py-1.5 pr-3 tabular-nums max-sm:hidden">{fmt(o.famApproved)}{" "}</td>
                              <td className="py-1.5 pr-3 tabular-nums max-sm:hidden">{fmt(o.famDenied)}{" "}</td>
                              <td className="py-1.5 pr-3 tabular-nums">{q === null ? "Not given" : years(q)}{" "}</td>
                            </tr>
                          );
                        })}
                  />
                </FinePrint>
              </FigurePlate>
            </section>
          ) : null}
          </PhonePart>
        </>
      )}



      <StepBothSources here="/i485-by-field-office" groups={["i485"]} foldOnPhone foldOnWide />{" "}
      <SilentUpdateLink className="mt-10 max-w-3xl" />{" "}
      <PhonePart shutOn="both" title="FAQs" line={`${formatInt(FAQS.length)} questions about the field offices, answered.`} row>
        <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
          <section className="mt-12">
            <h2 className={SECTION_TITLE}>FAQs</h2>
            <FaqList items={FAQS} openFirst={false} />
          </section>
        </div>
      </PhonePart>

      <PageBasics title="More questions"
        page="i485-by-field-office"
        figures={{
          empPending: total?.empPending != null ? total.empPending.toLocaleString("en-US") : undefined,
          famPending: total?.famPending != null ? total.famPending.toLocaleString("en-US") : undefined,
          quarter: data ? quarterLabel(data.fy, data.quarter).replace(/^FY\d+ Q\d \((.*)\)$/, "$1") : undefined,
        }}
      />{" "}
      <section className="mt-14 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <ul className="mt-4 space-y-2">
          <li>
            <IntentLink href="/guides/fastest-field-office-eb-i485" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Which field office is fastest for an employment-based I-485"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/tools/i485-queue-position#i485-ahead" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Your place in USCIS's I-485 inventory by priority date"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/guides/i485-vs-i485j-supplement-j" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"I-485 and Supplement J, told apart"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/guides/i693-medical-exam" className="link">
              <KeepWhole>{"The I-693 medical exam every I-485 needs"}</KeepWhole>
            </IntentLink>
            , and{" "}
            <a
              href="https://www.uscis.gov/tools/find-a-civil-surgeon"
              rel="noopener"
              className="link"
            >
              USCIS&apos;s search for a civil surgeon near you
            </a>
          </li>
        </ul>
      </section>

      {data ? (
        <FinePrint summary="What the table holds, and the columns in USCIS's words" className="mt-8">
          <p>
            Search for yours, filter by state, or sort on
            any column. An office&apos;s name opens its own page, with its last four quarters and the timelines
            people shared from it.
            Every count is USCIS&apos;s own, for the employment-based half, with the
            family-based pending count beside it for scale.
          </p>{" "}
          <p>Each office also shows how long its pile would take at last quarter&apos;s pace.</p>{" "}
          <p>
            Received is new applications entered in the quarter; approved and denied
            are decisions issued in the quarter; pending is what awaited a decision
            on its last day. USCIS notes that transfers between offices and
            administrative closures aren&apos;t in the report, so a pending count can&apos;t
            be computed from earlier periods. The office location is where the case
            sits, not the whole area the office covers. Employment-based
            applications are received at a service center and routed from there.{" "}
            <Link href="/immigration-by-state" className="link">
              Which offices serve each state
            </Link>
            .
          </p>
        </FinePrint>
      ) : null}{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
