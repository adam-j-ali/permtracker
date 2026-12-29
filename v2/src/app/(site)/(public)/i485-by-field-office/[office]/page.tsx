/**
 * One USCIS office's I-485 numbers: a page for each field office and service center.
 *
 * People waiting on an I-485 ask about one office at a time ("how long at Santa Ana?", "is Hartford slow?"). The
 * first screen answers that with this office's own newest quarter from USCIS's file (approved and still waiting, with
 * the direction), then USCIS's posted times (the employment-based one for every field office together, this office's
 * own family-based one) with their postings' dates, how long people here report the steps took to the interview and
 * the green card, and the office beside others. Under the answer: the office's last quarters, where its pile stands
 * among the others, the posted time's history, each step as people report it, and the timelines and cases people
 * shared from here (components/community/OfficeTimelines.tsx, OfficeReportedCases.tsx), self-reported and kept apart
 * from USCIS's counts, and the office's family petitions (I-130) and citizenship applications (N-400) from USCIS's own
 * quarterly files. How each figure is made, and what it can't say, waits in a fold beside it.
 *
 * One group at a time (src/lib/officeGroups.ts): a switch under the heading shows the employment-based, the
 * family-based, the I-130 or the citizenship figures, each group's parts wrapped in OfficeGroupPanel. The server renders the
 * group most people here are in; the browser opens the one the address names (`?group=family`).
 *
 * Every count is USCIS's, from its quarterly file. What the page won't do is the same as the index: it never turns
 * a pile and a pace into "months to your decision", and a cell USCIS withholds stays withheld.
 */

import { NextTool } from "@/components/tools/NextTool";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { PhonePart } from "@/components/ui/phone-part";
import { CrumbData } from "@/components/seo/CrumbData";
import { LinePicture } from "@/components/tools/LinePicture";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { HourglassMediumIcon, UsersIcon } from "@phosphor-icons/react/ssr";

import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { Fold, FoldList } from "@/components/data/Fold";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { InterviewShares } from "@/components/community/InterviewShares";
import { OfficeReportedCases } from "@/components/community/OfficeReportedCases";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { PlaceSteps } from "@/components/community/PlaceSteps";
import { OfficeTimelines, type OfficeTimelineView } from "@/components/community/OfficeTimelines";
import { NoteBanner } from "@/components/ui/note";
import { type ReportedCase } from "@/lib/reportedCases";
import { getOfficeReportedCases, getReportedCasesBuiltAt } from "@/lib/db/communityReports";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { api } from "@convex/_generated/api";
import { followChoices } from "@convex/lib/postedAlerts";
import { RecordStrip } from "@/components/home/RecordStrip";
import ShareButtons from "@/components/content/ShareButtons";
import { Neighbours } from "@/components/content/Neighbours";
import { ShareLine } from "@/components/updates/ShareLine";
import { QuarterlyEmpty } from "@/components/data/BarRows";
import { countVs } from "@/lib/uscisTrends";
import { slotNamed } from "@/lib/uscisForms";
import type { RecordFigure } from "@/lib/recordCounts";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { cn } from "@/lib/utils";
import { getI130OfficeQuarters, getI485OfficeQuarters, getN400OfficeQuarters, getOfficeCaseYears } from "@/lib/db/uscisQuarterly";
import { officeFormHere, type OfficeFormRows } from "@/lib/officeFormCounts";
import { OfficeFormSection } from "@/components/uscis/OfficeFormSection";
import { YearsOfCases } from "@/components/uscis/YearsOfCases";
import { hasLongView, yearsAnswer, yearsTitle } from "@/lib/uscisYears";
import { searchRows } from "@/lib/search/rowsHref";
import { OfficeBeside } from "@/components/uscis/OfficeBeside";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { I130_MOVED_ID, officePace } from "@/lib/i130Moved";
import { OfficeGroupPanel, OfficeGroupProvider, OfficeGroupSwitch } from "@/components/uscis/OfficeGroups";
import { defaultOfficeGroup, OFFICE_GROUPS, type OfficeGroupId } from "@/lib/officeGroups";
import { basisOf } from "@/lib/communityTimeline";
import { PostedFormsTable } from "@/components/uscis/PostedFormsTable";
import { PostedPlacePage, POSTED_PLACE_WORDS } from "@/components/uscis/PostedPlacePage";
import { ServiceCenters } from "@/components/uscis/ServiceCenters";
import { getCenterSummaries } from "@/lib/db/reportedSummary";
import { getSampleCenters } from "@/lib/db/uscisSample";
import { getLastPosted, getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { changeWords, FAMILY_I485, officeStanding, waitPapers, yearChange, type YearChange } from "@/lib/uscisPosted";
import { PostedHistory } from "@/components/uscis/PostedHistory";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { SampleMonthProgress } from "@/components/uscis/SampleMonthProgress";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import {
  countOrSmall,
  monthsPhrase,
  officeYear,
  pendingTrend,
  type PendingTrend,
  quarterMonths,
  quartersOfWork,
  splitOffices,
  standing,
  type OfficeRow,
} from "@/lib/uscisQuarterlyShape";
import { ALL_FIELD_OFFICES, isCenter, n400OfficeHref, officeBySlug, officeKey, officePlace, placeHref, POSTED_PLACES, postedPlaceBySlug, sourceCodes, theOffice, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatInt, formatDays } from "@/lib/format";
import { StepsByStage } from "@/components/community/StepFigures";
import { WhoIsWaiting } from "@/components/community/TimelineBoard";
import { getOfficeFamilySummary, getOfficeSummary } from "@/lib/db/reportedSummary";
import { stepTrend, windowText, type InterviewShare, type PlaceSummary, type StepFigure } from "@/lib/reportedSummary";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

const INDEX = "/i485-by-field-office";
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-i485-offices"] as const;
/** A year of quarters on a phone; the rest are a page away, so the figures above don't lengthen it. */
const PHONE_QUARTERS = 4;
const USCIS_OFFICE_FINDER = "https://www.uscis.gov/about-us/find-a-uscis-office/field-offices";
/** USCIS's category for an employment-based I-485; it posts one time for it for every field office together. */
const EB_I485 = "131A";
/**
 * The steps people reported that answer "how long here" on the first screen, in this order, each only while it has a
 * figure: to the green card, from the move here to the green card, to the interview, and from the interview on.
 */
const ANSWER_STEPS = ["i485-gc", "office-gc", "i485-interview", "interview-gc"] as const;

export const revalidate = 604800;
export const dynamicParams = false;

export function generateStaticParams() {
  return [...USCIS_OFFICES, ...POSTED_PLACES].map((o) => ({ office: o.slug }));
}

/** The searched phrase first ("Hartford USCIS field office"), then what the page holds; short enough to keep the site's name. */
function titleOf(o: UscisOffice): string {
  // People search "<office> field office processing time", and a bare "Omaha field office" completes to the FBI, so
  // USCIS sits beside the name (Search Console and search suggestions, Nov 20 2026). The first that fits 45 wins.
  if (isCenter(o)) return [`${o.name} I-485 Processing Time`, `${o.name} I-485 Times`].find((t) => t.length <= 45) ?? `${o.name} I-485 Times`;
  // Two offices share a city name (Portland, Charleston): each title carries its state, so no two read alike.
  const name = USCIS_OFFICES.some((x) => x !== o && x.name === o.name) ? `${o.name}, ${o.state}` : o.name;
  const fits = [
    `${name} USCIS Field Office I-485 Processing Times`,
    `${name} USCIS Field Office Processing Times`,
    `${name} USCIS I-485 Processing Times`,
    `${name} USCIS Field Office I-485 Times`,
    `${name} USCIS I-485 Times`,
  ].find((t) => t.length <= 45);
  return fits ?? `${name} I-485 Times`;
}

const descriptionOf = (o: UscisOffice) =>
  isCenter(o)
    ? `Employment-based I-485s received, approved, denied and pending at USCIS's ${o.name} each quarter, from USCIS's own data.`
    : `Employment-based I-485s approved and waiting at USCIS's ${officePlace(o)} field office, beside other offices, and how long people's steps took.`;

export async function generateMetadata({ params }: { params: Promise<{ office: string }> }): Promise<Metadata> {
  const slug = (await params).office;
  const place = postedPlaceBySlug(slug);
  if (place) {
    const { title, description } = POSTED_PLACE_WORDS[place.code]!;
    const url = `${INDEX}/${place.slug}`;
    return withSocialCard(
      { title, description, alternates: { canonical: url }, openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url } },
      "i485-by-field-office",
    );
  }
  const office = officeBySlug(slug);
  if (!office) notFound();
  const path = `${INDEX}/${office.slug}`;
  return withSocialCard(
    {
      title: titleOf(office),
      description: descriptionOf(office),
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${titleOf(office)} | PERM Tracker`, description: descriptionOf(office), url: path },
    },
    "i485-by-field-office",
  );
}

/** USCIS withholds a small cell; it prints as "withheld", never as 0. */
const count = (n: number | null) => (n === null ? "withheld" : formatInt(n));

/** The quarter tables' columns, from one row of figures a quarter: the period, then received, approved, denied and pending. */
function quarterColumns(quarters: (number | null)[][]): PagedColumn[] {
  return ["Quarter", "Received", "Approved", "Denied", "Pending"].map((label, i) => ({
    label,
    className: cn("px-3 py-3 text-sm font-bold", i > 0 && "text-right"),
    keys: quarters.map((q) => q[i] ?? null),
    descending: true,
    date: i === 0,
    fold: i > 0 && i < 4,
  }));
}

/** A quarter's other counts, under its name on a phone, where the table keeps only the quarter and who's pending. */
function FoldedCounts({ received, approved, denied }: { received: number | null; approved: number | null; denied: number | null }) {
  const counts = [["Received", received], ["Approved", approved], ["Denied", denied]] as const;
  return (
    <span className="mt-1 flex flex-col gap-0.5 text-sm font-normal sm:hidden">
      {counts.map(([label, n]) => (
        <Fragment key={label}>
          <span>
            <span className="text-muted-foreground">{label}:</span>{" "}
            {count(n)}
          </span>{" "}
        </Fragment>
      ))}
    </span>
  );
}

/** How the pile moved over the quarters in the table, in one sentence. */
function trendSentence(t: PendingTrend): string {
  const start = `${formatInt(t.from)} ${t.from === 1 ? "case was" : "cases were"} waiting here on ${day(t.fromEnd)} and ${formatInt(t.to)} on ${day(t.toEnd)}`;
  const span = `${t.months} months`;
  if (t.to === t.from) return `${start}, the same number ${span} apart.`;
  return `${start}, ${t.to > t.from ? "up" : "down"} ${formatInt(Math.abs(t.to - t.from))} over ${span}.`;
}

/** A count's move on the quarter before, in brackets; nothing where either quarter's count is withheld. */
function sinceBefore(now: number | null, before: number | null | undefined): string {
  if (now === null || before === null || before === undefined) return "";
  return now === before ? " (same as before)" : ` (${now > before ? "up" : "down"} from ${formatInt(before)})`;
}

/** "December 9, 2026", or the ISO day when it can't be read as one. */
const day = (iso: string) => formatAsOf(iso) ?? iso;

/** "1st", "2nd", "3rd", "12th". */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * The answer about people's own waits here: the office's figure over every source (the summary's "i485-gc"), which
 * counts the timelines shared on this page too. A median is named only when the summary has one, and always as
 * theirs, never as USCIS's.
 */
function reportedAnswer(o: UscisOffice, summary: PlaceSummary | null): string {
  const caveat = "Their dates are self-reported, and people with a fast or a stuck case are likelier to share, so read it as what they saw.";
  const merged = summary?.steps.find((st) => st.id === "i485-gc");
  if (merged && merged.median !== null) {
    const window = merged.windowDays ? `, over the last ${merged.windowDays <= 183 ? 6 : 12} months` : "";
    return `USCIS doesn't publish a wait for one office. The ${formatInt(merged.n)} people who reported a finished I-485 at ${theOffice(o)}, posted publicly or shared here, report a median of ${formatInt(merged.median)} days from filing the I-485 to the green card${window}. ${caveat}`;
  }
  return `USCIS doesn't publish a wait for one office. People whose I-485 was at ${theOffice(o)} can share their own dates on this page, and it shows a median once five have.`;
}

/** The posted time a year before against the newest, as the figure's chip: "9.5 months on December 8, 2025". */
function yearTrend(c: YearChange): FigureTrend {
  const dir = c.now > c.then ? "up" : c.now < c.then ? "down" : "level";
  return {
    text: `${monthsPhrase(c.then)} on ${day(c.thenOn)}`,
    dir,
    // A longer posted time is worse for the person waiting.
    tone: dir === "up" ? "bad" : dir === "down" ? "good" : "neutral",
  };
}

/** The quarter in words alone: "April to June 2026". */
const quarterWords = quarterMonths;

/** "the largest", "the 2nd largest". */
const largest = (rank: number) => (rank === 1 ? "the largest" : `the ${ordinal(rank)} largest`);

/** Quarters of work in everyday time: "about 6 years", "about 1.5 years", "about 9 months". */
function spanWords(quarters: number): string {
  const years = quarters / 4;
  if (years >= 3) return `about ${Math.round(years)} years`;
  if (years >= 1) {
    const y = Number(years.toFixed(1));
    return `about ${y} ${y === 1 ? "year" : "years"}`;
  }
  const months = Math.max(1, Math.round(quarters * 3));
  return `about ${months} ${months === 1 ? "month" : "months"}`;
}

export default async function UscisOfficePage({ params }: { params: Promise<{ office: string }> }) {
  const slug = (await params).office;
  const postedPlace = postedPlaceBySlug(slug);
  if (postedPlace) return <PostedPlacePage place={postedPlace} />;
  const office = officeBySlug(slug);
  if (!office) notFound();

  // A service center's I-140 parts, and the code the sources write it under (TSC for Texas).
  const centerSource = sourceCodes(office.code).find((c) => c === "NSC" || c === "TSC");
  const [centerReports, centerChecks] = centerSource
    ? await Promise.all([
        getCenterSummaries().catch(softFail("i485-by-field-office/[office].centers", null)),
        getSampleCenters().catch(softFail("i485-by-field-office/[office].sampleCenters", null)),
      ])
    : [null, null];
  const [quarters, posted, shared, ownPosted, reported, reportedAt, summary, sample, n400Rows, i130Rows, i485Years, i130Years] = await Promise.all([
    getI485OfficeQuarters(),
    getUscisPosted(),
    // People's own timelines from this office. A failed read is named on the page, never drawn as "nobody has shared".
    queryStatic(api.communityTimelines.office, { office: office.code }, revalidate).catch(
      softFail<OfficeTimelineView | null>("i485-by-field-office/[office].timelines", null),
    ),
    // This office's own family-based posted time: the one per-office pace USCIS publishes. A failed read loses only it.
    getPostedHistory("I-485", FAMILY_I485, office.code).catch(softFail<[string, number][]>("i485-by-field-office/[office].ownPosted", [])),
    // The cases a community sheet keeps for this office. A failed read is named on the page (null), never "none".
    getOfficeReportedCases(office.code).catch(softFail<ReportedCase[] | null>("i485-by-field-office/[office].reported", null)),
    getReportedCasesBuiltAt().catch(softFail<number | null>("i485-by-field-office/[office].reportedAt", null)),
    // How long each step took here, over every case people reported at this office (the hourly build's summary).
    getOfficeSummary(office.code).catch(softFail<PlaceSummary | null>("i485-by-field-office/[office].summary", null)),
    // A center's page carries our USCIS sample's I-485 figure; field offices don't read it. A failed read loses only it.
    isCenter(office)
      ? getSampleMonths().catch(softFail<SampleMonthsDoc | null>("i485-by-field-office/[office].sample", null))
      : Promise.resolve(null),
    // The office's citizenship applications (N-400). USCIS's N-400 file lists field offices only, so a center reads
    // nothing. A failed read is null: the page says so, never draws it as zeros.
    isCenter(office)
      ? Promise.resolve<OfficeFormRows>({ newest: null, rows: [] })
      : getN400OfficeQuarters(office.code).catch(softFail<OfficeFormRows | null>("i485-by-field-office/[office].n400", null)),
    // Its family petitions (I-130), which USCIS counts at centers and field offices alike. A failed read is null.
    getI130OfficeQuarters(office.code).catch(softFail<OfficeFormRows | null>("i485-by-field-office/[office].i130", null)),
    // Whole fiscal years of each, for the long view. A failed read loses only that part.
    getOfficeCaseYears("I-485", office.code).catch(softFail("i485-by-field-office/[office].i485Years", null)),
    getOfficeCaseYears("I-130", office.code).catch(softFail("i485-by-field-office/[office].i130Years", null)),
  ]);
  const i485Long = i485Years && hasLongView(i485Years) ? i485Years : null;
  const i130Long = i130Years && hasLongView(i130Years) ? i130Years : null;
  const i485YearsFaq = i485Long ? yearsAnswer(i485Long, "I-485s", theOffice(office)) : null;
  const i130YearsFaq = i130Long ? yearsAnswer(i130Long, "I-130s", theOffice(office)) : null;
  // Family-based cases people reported here: their own step times, never mixed with the employment ones above.
  const famSummary = await getOfficeFamilySummary(office.code).catch(
    softFail<PlaceSummary | null>("i485-by-field-office/[office].famSummary", null),
  );
  const famStepsMeasured = !!famSummary && famSummary.steps.some((st) => st.median !== null);
  const sampleShown = sample !== null && monthProgress(sample, "I-485").length > 0;
  const n400 = n400Rows ? officeFormHere(n400Rows) : null;
  const i130 = i130Rows ? officeFormHere(i130Rows) : null;
  const i130Pace = i130 && !isCenter(office) ? officePace(i130.now) : null;
  const stepsMeasured = !!summary && summary.steps.some((st) => st.median !== null);
  const waiting = summary?.waiting?.open ? summary.waiting : null;
  const waitingBody = (w: NonNullable<typeof waiting>) => (
    <>
      <p className="mt-1 max-w-2xl text-base text-muted-foreground">
        {`The ${formatInt(w.heard)} people heard from in the last year, at the furthest step each reported.`}
      </p>
      <div className="mt-3">
        <WhoIsWaiting waiting={w} total={w.heard} noun={["person", "people"]} />
      </div>
    </>
  );
  const year = officeYear(quarters, office.code);
  const pile = pendingTrend(year);
  const newest = quarters[quarters.length - 1];
  const now = year[year.length - 1];
  // The office's newest row has to be the file's newest quarter: an office USCIS stopped listing gets no figures here.
  const current = now && newest && now.fy === newest.fy && now.quarter === newest.quarter ? now : null;
  const before = current && year.length > 1 ? year[year.length - 2]! : null;
  // Humanitarian-based I-485s, USCIS's third group of the same file (its footnote: asylee, refugee, Indochinese and
  // Cuban refugee applications), for an office that has any.
  const humQuarters = year.map((p) => ({
    fy: p.fy,
    quarter: p.quarter,
    quarterEnd: p.quarterEnd,
    sourceFile: quarters.find((q) => q.quarterEnd === p.quarterEnd)!.sourceFile,
    received: p.row.humReceived ?? null,
    approved: p.row.humApproved ?? null,
    denied: p.row.humDenied ?? null,
    pending: p.row.humPending ?? null,
  }));
  const humNow = current ? humQuarters[humQuarters.length - 1]! : null;
  const humHeld = humNow !== null && [humNow.received, humNow.approved, humNow.denied, humNow.pending].some((n) => (n ?? 0) > 0);
  const path = `${INDEX}/${office.slug}`;
  const place = officePlace(office);
  const center = isCenter(office);

  const peers = newest ? splitOffices(Object.values(newest.byCode).filter((r) => r.code !== "ALL")) : null;
  const sameKind: OfficeRow[] = peers ? (center ? peers.serviceCenters : peers.fieldOffices) : [];
  const kindWord = center ? "centers" : "field offices";
  // A center USCIS's file lists as neither receiving nor holding a case, only deciding them (the National Benefits
  // Center, every quarter): its zero is said once in words, never as a pile with a rank, a pace or a trend.
  const decidesOnly = Boolean(current && year.every((p) => p.row.empPending === 0 && p.row.empReceived === 0));
  const pendingPlace = decidesOnly ? null : standing(sameKind, office.code, (r) => r.empPending);
  const work = current ? quartersOfWork(current.row) : null;
  const decided =
    current && current.row.empApproved !== null && current.row.empDenied !== null
      ? current.row.empApproved + current.row.empDenied
      : null;

  // Family-based I-485s (a spouse, parent or other relative's petition): the same quarterly counts USCIS publishes for
  // every office, shown in full beside the employment-based ones (Nov 26 2026: an office group's members mostly file
  // through marriage).
  const famWork = current ? quartersOfWork(current.row, "fam") : null;
  const famApprovedNow = current ? current.row.famApproved ?? null : null;
  const famDeniedNow = current ? current.row.famDenied ?? null : null;
  const famDecided = famApprovedNow !== null && famDeniedNow !== null ? famApprovedNow + famDeniedNow : null;
  const famPlace = decidesOnly ? null : standing(sameKind, office.code, (r) => r.famPending ?? null);
  const famYear = year.filter((p) => (p.row.famPending ?? null) !== null || (p.row.famApproved ?? null) !== null);
  const famFigures: RecordFigure[] = [];
  if (current) {
    const r = current.row;
    const prior = before ? slotNamed(before) : "";
    const add = (value: number | null | undefined, label: string, was: number | null | undefined, better: "fewer" | "more" | null) => {
      if (value === null || value === undefined) return;
      famFigures.push({
        href: "#family-quarters",
        value,
        label,
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(value, was ?? null, prior, better) : undefined,
      });
    };
    if (r.famPending || !decidesOnly) add(r.famPending, "family-based I-485s pending here", before?.row.famPending, "fewer");
    if ((r.famApproved ?? 0) > 0) add(r.famApproved, "family-based approved in the quarter", before?.row.famApproved, "more");
    if ((r.famReceived ?? 0) > 0) add(r.famReceived, "family-based received in the quarter", before?.row.famReceived, null);
  }

  const figures: RecordFigure[] = [];
  if (current) {
    const r = current.row;
    const prior = before ? slotNamed(before) : "";
    if (r.empApproved !== null && r.empApproved > 0) {
      figures.push({
        href: "#quarters-table",
        value: r.empApproved,
        label: "employment-based approved in the quarter",
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(r.empApproved, before.row.empApproved, prior, "more") : undefined,
      });
    }
    if (r.empPending !== null && !decidesOnly) {
      figures.push({
        href: "#quarters-table",
        value: r.empPending,
        label: "employment-based I-485s pending here",
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(r.empPending, before.row.empPending, prior, "fewer") : undefined,
      });
    }
    if (r.empReceived !== null && r.empReceived > 0) {
      figures.push({
        href: "#quarters-table",
        value: r.empReceived,
        label: "employment-based received in the quarter",
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(r.empReceived, before.row.empReceived, prior, null) : undefined,
      });
    }
  }

  // The one employment-based time USCIS posts for field offices, all of them together.
  const postedRow = !center && posted ? posted.newest.find((r) => r.form === "I-485" && r.subtype === EB_I485 && r.office === ALL_FIELD_OFFICES) : undefined;
  // Every form USCIS times at this office (the N-400, a family-based I-485 and the rest), not only the I-485.
  const officeForms = posted
    ? posted.newest
        .filter((r) => officeKey(r.office) === office.code && r.posted !== null)
        .sort((a, b) => a.form.localeCompare(b.form) || a.subtype.localeCompare(b.subtype))
    : [];
  // A service center with nothing in the newest posting: the last figures it did post, dated, under the ones SCOPS
  // posts for all centers now.
  const lastPosted =
    isCenter(office) && officeForms.length === 0 && posted
      ? await getLastPosted(sourceCodes(office.code).join(",")).catch(softFail("i485-by-field-office/[office].lastPosted", null))
      : null;
  const scopsNow = lastPosted && posted ? posted.newest.filter((r) => r.office === "SCD") : [];
  // What a center's page offers a follow of: the forms timed there, or for all the centers together where it has none.
  const centerFollows = center
    ? followChoices((officeForms.length > 0 ? officeForms : scopsNow).filter((r) => r.posted !== null).map((r) => r.form))
    : [];
  const postedMonths = postedRow && postedRow.posted !== null ? postedRow.posted : null;
  // USCIS's one posted I-751 time, for every field office together: it posts none for one office.
  const i751 = !center && posted ? posted.newest.find((r) => r.form === "I-751" && r.office === ALL_FIELD_OFFICES) : undefined;
  const papers = waitPapers(posted);
  // A field office's own family-based posting; a center's page claims no field-office time.
  const ownNow = !center && ownPosted.length > 0 ? ownPosted[ownPosted.length - 1]! : null;
  // USCIS's posted time for citizenship applications at this field office, its civilian one first.
  const n400PostedHere = center ? [] : officeForms.filter((r) => r.form === "N-400");
  const n400Now = n400PostedHere.find((r) => r.label === "Application for Naturalization") ?? n400PostedHere[0] ?? null;
  // A few offices (three of 93 on Dec 23 2026) are missing from USCIS's family-based times: their page says so.
  // Read from the posting itself, never from an empty history, which can also be a failed read.
  const famPosted = posted?.newest.filter((r) => r.form === "I-485" && r.subtype === FAMILY_I485 && r.posted !== null) ?? [];
  const noOwnPosted = !center && famPosted.length > 0 && !famPosted.some((r) => r.office === office.code);
  const ownYear = yearChange(ownPosted);
  const ownPlace = officeStanding(posted, "I-485", FAMILY_I485, office.code);
  const ownPlaceText = ownPlace
    ? ` Of the ${ownPlace.of} offices it posts that time for, ${
        ownPlace.shorter === 0 ? "none posts" : ownPlace.shorter === 1 ? "one posts" : `${ownPlace.shorter} post`
      } a shorter one.`
    : "";
  // The steps people here reported that answer the page's question, each with its figure.
  const answerSteps: StepFigure[] = summary
    ? ANSWER_STEPS.flatMap((id) => {
        const s = summary.steps.find((st) => st.id === id);
        return s && s.median !== null ? [s] : [];
      })
    : [];
  const gcStep = answerSteps.find((s) => s.id === "i485-gc") ?? null;
  // The same steps over the family-based cases people reported here, for the family-based figures.
  const famAnswerSteps: StepFigure[] = famSummary
    ? ANSWER_STEPS.flatMap((id) => {
        const s = famSummary.steps.find((st) => st.id === id);
        return s && s.median !== null ? [s] : [];
      })
    : [];

  // The groups this office's data holds, in the page's order: employment-based I-485s always (the page's own subject),
  // family-based ones when USCIS or people give any figure or timeline for them, and citizenship at a field office
  // with USCIS's N-400 counts or posted time (or a failed read of them, which the group then names).
  const familyShared = (shared?.rows ?? []).some((r) => basisOf(r.category) === "family");
  const famHeld = famFigures.length > 0 || ownNow !== null || famSummary !== null || familyShared;
  const n400Held = !center && (n400 !== null || n400Rows === null || n400Now !== null);
  const held: OfficeGroupId[] = ["employment", ...(famHeld ? (["family"] as const) : []), ...(i130 || !i130Rows ? (["petition"] as const) : []), ...(n400Held ? (["citizenship"] as const) : [])];
  const groups = OFFICE_GROUPS.filter((g) => held.includes(g.id));
  // The group most people here are in: USCIS's pending count in its newest quarter, then the cases people reported.
  const defaultGroup = defaultOfficeGroup(
    held,
    { employment: current?.row.empPending, family: current?.row.famPending },
    { employment: summary?.cases, family: famSummary?.cases },
  );
  const famSection = famFigures.length > 0 || famStepsMeasured;

  const neighbours = center
    ? USCIS_OFFICES.filter((o) => isCenter(o) && o.code !== office.code)
    : USCIS_OFFICES.filter((o) => o.state === office.state && o.code !== office.code);

  const quarterName = current ? quarterWords(current.fy, current.quarter) : null;

  /**
   * The line under the heading, 25 words at most, and the page's answer: what this office did in USCIS's newest
   * quarter. An office the newest file doesn't list gets USCIS's posted time, else what people here report.
   */
  let lead: string | null = null;
  if (current) {
    const r = current.row;
    const approved = `${countOrSmall(r.empApproved)} employment-based approved${sinceBefore(r.empApproved, before?.row.empApproved)}`;
    const rest = decidesOnly
      ? `${countOrSmall(r.empDenied)} denied${sinceBefore(r.empDenied, before?.row.empDenied)}, none waiting`
      : `${countOrSmall(r.empPending)} waiting${sinceBefore(r.empPending, before?.row.empPending)}`;
    lead = `I-485 processing time at ${theOffice(office)}, ${quarterName}: ${approved}, ${rest}.`;
  } else if (postedMonths !== null && posted) {
    lead = `USCIS posts ${monthsPhrase(postedMonths)} for employment-based I-485s at every field office, as of ${day(posted.published)}.`;
  } else if (gcStep && gcStep.median !== null) {
    lead = `People whose I-485 was here report a median of ${formatDays(gcStep.median)} from filing to the green card, in ${windowText(gcStep.windowDays)}.`;
  }
  // USCIS's posted time, under the answer wherever the office's own counts are the answer.
  const postedLine =
    current && postedMonths !== null && posted
      ? `USCIS posts ${monthsPhrase(postedMonths)} for employment-based I-485s at every field office${
          ownNow && ownNow[0] === posted.published ? ` and ${monthsPhrase(ownNow[1])} for family-based ones here` : ""
        }, as of ${day(posted.published)}.`
      : null;

  // The page's answer as one line for a group chat, its date and the page's address typed out.
  const shareFact = current
    ? `USCIS counted ${countOrSmall(current.row.empApproved)} employment-based ones approved and ${
        decidesOnly ? "none" : countOrSmall(current.row.empPending)
      } waiting, ${quarterName}.`
    : postedMonths !== null && posted
      ? `USCIS posts ${monthsPhrase(postedMonths)} for employment-based ones at every field office, as of ${day(posted.published)}.`
      : gcStep && gcStep.median !== null
        ? `people report a median of ${formatDays(gcStep.median)} from filing to the green card, in ${windowText(gcStep.windowDays)}.`
        : null;
  const shareText = shareFact ? `I-485s at ${theOffice(office)}: ${shareFact} ${SITE_URL}${path}` : null;

  const faqs = [
    {
      q: `How many employment-based I-485s are pending at ${theOffice(office)}?`,
      a: decidesOnly && current
        ? `None, by USCIS's file for ${quarterName}: it lists no I-485 as received by or waiting at ${theOffice(office)}, only the ones it decided, ${count(current.row.empApproved)} approved and ${count(current.row.empDenied)} denied during the quarter.`
        : current
        ? `USCIS's file for ${quarterName} lists ${count(current.row.empPending)} employment-based I-485s pending at ${theOffice(office)} on the quarter's last day, with ${count(current.row.empApproved)} approved and ${count(current.row.empDenied)} denied during the quarter.`
        : `USCIS's newest quarterly file doesn't list ${theOffice(office)}, so this page has no current figure for it.`,
    },
    {
      q: `What is the I-485 processing time at ${theOffice(office)}?`,
      a: center
        ? `USCIS doesn't publish a wait for one office. Its quarterly file gives each office's pending pile and its quarter's decisions, which this page prints. USCIS's own posted processing times are on the I-485 processing times page.`
        : postedMonths !== null && posted
          ? `USCIS doesn't publish a wait for one field office's employment-based cases. It posts one time for every field office together: ${postedMonths} months, the time within which it decided 8 cases in 10, as of its ${formatAsOf(posted.published)} posting.${current ? ` In ${quarterName}, this office approved ${countOrSmall(current.row.empApproved)} employment-based I-485s and had ${countOrSmall(current.row.empPending)} waiting at the end.` : ""}`
          : `USCIS doesn't publish a wait for one field office's employment-based cases. It posts one time for every field office together, which is on the I-485 processing times page.`,
    },
    {
      q: `Can my I-485 be decided at an office other than my local one?`,
      a: `Yes. USCIS can move a case from one office to another while it waits, and its file counts a case wherever it sits on the quarter's last day. USCIS says it sends a transfer notice when it moves a case, and an interview or appointment notice names the office to go to.`,
    },
    {
      q: `How long did people at ${theOffice(office)} wait for their I-485?`,
      a: reportedAnswer(office, summary),
    },
    {
      q: `Where do these numbers come from?`,
      a: `From the I-485 file USCIS publishes each quarter on its Immigration and Citizenship Data page, which lists every field office and service center. This site copies it as published and names the quarter beside every figure.`,
    },
    ...[i485YearsFaq, i130YearsFaq].flatMap((f) => (f ? [f] : [])),
  ];

  const faqSchema = getFAQPageSchema(faqs);
  // USCIS's own table for one office: its creator is USCIS and its licence usa.gov's (datasetSchemaFor).
  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: `I-485 applications at ${center ? `USCIS's ${office.name}` : `the USCIS ${office.name} field office`}, by quarter`,
    description: descriptionOf(office),
    url: `${SITE_URL}${path}`,
    ...(current ? { dateModified: current.quarterEnd } : {}),
    ...(center ? {} : { place }),
    variableMeasured: ["applications received", "approved", "denied", "pending", "category of admission"],
  });

  // Field offices only: postedMonths and ownNow are both null on a center's page.
  const postedShown = postedMonths !== null || ownNow !== null;
  // A part closed on a phone carries its answer on its line, and no line where there's no figure.
  const famStep = famSummary?.steps.find((st) => st.id === "i485-gc" && st.median !== null) ?? famSummary?.steps.find((st) => st.median !== null);
  const famStepLine = famStep ? `${famStep.label}: a median of ${formatDays(famStep.median!)}.` : undefined;
  const humLine = humNow && humNow.pending !== null ? `${formatInt(humNow.pending)} waiting on ${day(humNow.quarterEnd)}.` : undefined;
  const formMonths = officeForms.flatMap((r) => (r.posted === null ? [] : [r.posted])).sort((a, b) => a - b);
  const formsLine = formMonths.length
    ? formMonths[0] === formMonths.at(-1)
      ? `USCIS posts ${monthsPhrase(formMonths[0]!)}.`
      : `From ${monthsPhrase(formMonths[0]!)} to ${monthsPhrase(formMonths.at(-1)!)}, by form.`
    : undefined;

  // Each group's first-screen figures: USCIS's posted time, then how long people here report the steps took.
  const empAnswer = postedMonths !== null || answerSteps.length > 0;
  const famAnswer = ownNow !== null || famAnswerSteps.length > 0;
  const answerShown = empAnswer || famAnswer || n400Now !== null;
  /** One group's green cards here that came without an interview. */
  const interviewsHere = (group: "employment-based" | "family-based", share: InterviewShare, frames: PlaceSummary["interviewFrames"]): ReactNode => {
    const id = `${group}-interviews`;
    const title = `Interviews for ${group} green cards`;
    return (
      <PhonePart row title={title}>
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section id={id} className="mt-8 scroll-mt-24" aria-labelledby={`${id}-h`}>
            <h2 id={`${id}-h`} className={SECTION_TITLE}>{title}</h2>{" "}
            <InterviewShares className="mt-3" groups={[{ group, share, frames }]} at={theOffice(office)} />
          </section>
        </div>
      </PhonePart>
    );
  };

  /** A reported step's card on the first screen, its median as people here report it. */
  const stepCard = (s: StepFigure, who: string) => (
    <Fragment key={s.id}>
      <Figure
        kind="community"
        label={s.label}
        icon={<UsersIcon weight="bold" className="text-primary-text" />}
        // An element, so the card sets it at the size USCIS's "10.5 months" takes beside it: a bare
        // "356 days" reads as a number and printed larger, people's figure louder than USCIS's.
        value={<>{formatDays(s.median!)}</>}
        trend={stepTrend(s) ?? undefined}
        note={`The median of ${formatInt(s.n)} ${who}, in ${windowText(s.windowDays)}${s.before ? ", against the 6 months before" : ""}.${s.p25 !== null && s.p75 !== null ? ` The middle half took ${formatInt(s.p25)} to ${formatDays(s.p75)}.` : ""}`}
      />{" "}
    </Fragment>
  );

  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6 sm:pb-16">
      <OfficeGroupProvider groups={groups} defaultGroup={defaultGroup}>
        <JsonLdScript schema={datasetSchema} />
        <CrumbData path={path} name={`I-485 processing time at ${theOffice(office)}`} />{" "}
        <JsonLdScript schema={faqSchema} />
        <header>
          <PagePicture name="map" />{" "}
          <h1 className={PAGE_TITLE}>
            <KeepWhole>{"I-485 processing time at "}</KeepWhole>{theOffice(office)}
          </h1>{" "}
          {lead ? (
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
              {keepWhole(lead)}
            </p>
          ) : (
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              What USCIS&apos;s {center ? office.name : `field office in ${place}`} received, decided and still holds, from USCIS&apos;s own quarterly file.
            </p>
          )}{" "}
          {postedLine ? <p className="mt-3 max-w-2xl text-base leading-relaxed">{keepWhole(postedLine)}</p> : null}{" "}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
            <KeepWhole>{"Form I-485 is the application for a green card from inside the United States."}</KeepWhole>
          </p>{" "}
          <NextTool href="/uscis-case-status">Email me when my case changes</NextTool>{" "}
          <div className="mt-4">
            <ShareButtons title={`I-485s at ${theOffice(office)}`} url={path} />
          </div>
        </header>{" "}

        {/* This office's own quarter is the first figure whichever group the page opens on. */}
        {figures.length > 0 ? (
          <div id="this-quarter" className="mt-6">
            <RecordStrip tiles record={figures} label={`Employment-based, the quarter at ${theOffice(office)}`} />
          </div>
        ) : null}{" "}
        <OfficeGroupSwitch label="Figures for" className="mt-6" />{" "}
        {answerShown ? (
          <section id="how-long" aria-label={`How long an I-485 takes at ${theOffice(office)}`} className="mt-4">
            {empAnswer ? (
              <OfficeGroupPanel groups={["employment"]}>
                <FigureRow>
                  {postedMonths !== null && posted ? (
                    <>
                      <Figure
                        kind="official"
                        label="Posted time, employment-based"
                        icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                        value={monthsPhrase(postedMonths)}
                        note={`For every field office together, in USCIS's ${day(posted.published)} posting.`}
                      />{" "}
                    </>
                  ) : null}
                  {answerSteps.map((s) => stepCard(s, "people here"))}
                </FigureRow>
              </OfficeGroupPanel>
            ) : null}{" "}
            {famAnswer ? (
              <OfficeGroupPanel groups={["family"]}>
                <FigureRow>
                  {ownNow ? (
                    <>
                      <Figure
                        kind="official"
                        label={`Posted time, family-based, ${office.name}`}
                        icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                        value={monthsPhrase(ownNow[1])}
                        trend={ownYear ? yearTrend(ownYear) : undefined}
                        note={`For this office alone, in USCIS's ${day(ownNow[0])} posting.`}
                      />{" "}
                    </>
                  ) : null}
                  {famAnswerSteps.map((s) => stepCard(s, "people here with a family-based case"))}
                </FigureRow>
              </OfficeGroupPanel>
            ) : null}{" "}
            {n400Now && n400Now.posted !== null && posted ? (
              <OfficeGroupPanel groups={["citizenship"]}>
                <FigureRow>
                  <Figure
                    kind="official"
                    label={`Posted time, N-400, ${office.name}`}
                    icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                    value={monthsPhrase(n400Now.posted)}
                    note={`For this office alone, in USCIS's ${day(posted.published)} posting.`}
                  />{" "}
                </FigureRow>
              </OfficeGroupPanel>
            ) : null}{" "}
            {!center ? (
              <OfficeGroupPanel groups={["employment", "family"]}>
                <p className="mt-4 max-w-3xl text-base leading-relaxed">
                  {papers && (papers.ead || papers.ap) ? (
                    <>
                      <KeepWhole>{`While an I-485 waits, USCIS posts ${[
                        papers.ead ? `${papers.ead.months} months for a work permit based on it (I-765, category (c)(9), at the ${papers.ead.office})` : null,
                        papers.ap ? `${papers.ap.months} months for advance parole (I-131, at ${papers.ap.office})` : null,
                      ]
                        .filter(Boolean)
                        .join(" and ")}, as of its ${formatAsOf(papers.published)} posting.`}</KeepWhole>{" "}
                    </>
                  ) : null}
                  <Link href="/uscis-processing-times/i-485" className="link font-bold">
                    <KeepWhole>{"Every I-485 time USCIS posts"}</KeepWhole>
                  </Link>
                </p>{" "}
                <p className="text-base">
                  <Link href="/uscis-processing-times/i-485#still-waiting" className="link inline-flex min-h-11 items-center font-bold">
                    <KeepWhole>{"When will the I-485s filed the month you did be decided?"}</KeepWhole>
                  </Link>
                </p>
              </OfficeGroupPanel>
            ) : null}{" "}
            {postedShown ? (
              <OfficeGroupPanel groups={["employment"]}>
                <FinePrint summary="What USCIS's posted times mean" className="mt-2">
                  <p>
                    {postedMonths !== null && posted ? (
                      <>
                        <KeepWhole>
                          {"USCIS posts one time for employment-based I-485s at every field office together:"}
                        </KeepWhole>{" "}
                        {postedMonths} months, as of its {formatAsOf(posted.published)} posting. That&apos;s the time within which it
                        decided 8 cases in 10. It posts no separate time for {office.name}.
                      </>
                    ) : (
                      <><KeepWhole>{"USCIS posts one time for employment-based I-485s at every field office together, and no separate time for "}</KeepWhole>{office.name}.</>
                    )}
                  </p>{" "}
                  {ownNow ? (
                    <p>
                      <KeepWhole>{`The one time USCIS posts for ${office.name} alone is for family-based I-485s, with the family-based figures. It isn't the wait for an employment-based case, but it moves with how busy this office is, so it's the closest public measure of this office's own pace.`}</KeepWhole>
                    </p>
                  ) : null}
                </FinePrint>
              </OfficeGroupPanel>
            ) : null}{" "}
            {ownNow ? (
              <OfficeGroupPanel groups={["family"]}>
                <FinePrint summary="What USCIS's posted time means" className="mt-2">
                  <p>
                    <KeepWhole>{`The one time USCIS posts for ${office.name} alone is for family-based I-485s: ${ownNow[1]} months, as of its ${formatAsOf(ownNow[0])} posting${ownYear ? `, ${changeWords(ownYear)}` : ""}.${ownPlaceText} That's the time within which it decided 8 cases in 10.`}</KeepWhole>
                  </p>
                </FinePrint>
              </OfficeGroupPanel>
            ) : null}{" "}
            {noOwnPosted && posted ? (
              <OfficeGroupPanel groups={["family"]}>
                <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                  <KeepWhole>{`USCIS posts no time for family-based I-485s at ${office.name}, as of its ${formatAsOf(posted.published)} posting. It posts one for most other field offices.`}</KeepWhole>
                </p>
              </OfficeGroupPanel>
            ) : null}{" "}
            {n400Now && n400Now.posted !== null && posted ? (
              <OfficeGroupPanel groups={["citizenship"]}>
                <FinePrint summary="What USCIS's posted time means" className="mt-2">
                  <p>
                    <KeepWhole>{`USCIS posts ${monthsPhrase(n400Now.posted)} for applications for naturalization (Form N-400) at ${office.name}, as of its ${formatAsOf(posted.published)} posting. That's the time within which it decided 8 cases in 10.`}</KeepWhole>
                  </p>
                </FinePrint>
              </OfficeGroupPanel>
            ) : null}
          </section>
        ) : null}{" "}

        {current && newest ? (
          <OfficeBeside
            offices={sameKind}
            code={office.code}
            name={office.name}
            quarterEnd={newest.quarterEnd}
            kind={center ? "center" : "office"}
            compareHref={`${INDEX}?office=${office.slug}#two-offices`}
          />
        ) : null}{" "}

        {/* USCIS posts no I-130 time for one office, so its counts are what that choice opens on. */}
        {i130 || !i130Rows ? (
          <OfficeGroupPanel groups={["petition"]}>
            <OfficeFormSection
              id="i130"
              title="Family petitions (I-130) here"
              what="Petitions for a relative (Form I-130)"
              office={theOffice(office)}
              here={i130 ?? undefined}
              history={i130Rows?.rows}
              counted="Every I-130 together: immediate relatives (IR: a US citizen's spouse, parent or young child) and the family preference categories, F2A (a permanent resident's spouse or young child) among them."
            >
              {i130Pace && i130 ? (
                <p className="mt-3 max-w-3xl text-lg leading-relaxed">
                  <KeepWhole>
                    {`Was your I-130 transferred here? In ${quarterLabel(i130.now.fy, i130.now.quarter)}, ${theOffice(office)} decided ${formatInt(i130Pace.decided)} I-130s and had ${formatInt(i130Pace.pending)} waiting at the end. That's ${i130Pace.share < 0.01 ? "fewer than 1" : `about ${formatInt(Math.round(i130Pace.share * 100))}`} decided for every 100 waiting.`}
                  </KeepWhole>{" "}
                  <Link href={`/uscis-processing-times/i-130#${I130_MOVED_ID}`} className="link">Why it moved, and what comes next</Link>
                </p>
              ) : null}{" "}
              <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
                <Link href="/uscis-processing-times/i-130#offices" className="link">
                  <KeepWhole>{"The I-130 at every office"}</KeepWhole>
                </Link>
                {", with the wait USCIS posts for it."}
              </p>
            </OfficeFormSection>
          </OfficeGroupPanel>
        ) : null}{" "}

        {i130Long ? (
          <OfficeGroupPanel groups={["petition"]}>
            <YearsOfCases
              id="i130-by-year"
              years={i130Long}
              title={yearsTitle("I-130")}
              line={i130YearsFaq?.a}
              forms="I-130s"
              subject={theOffice(office)}
              where="at this office"
              rowsHref={searchRows("uscis-i130-offices", { code: office.code })}
              row
            />
          </OfficeGroupPanel>
        ) : null}{" "}

        {/* The forms USCIS doesn't decide at a field office: it posts their times by service center and the NBC. */}
        {!center ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <p className="mt-4 max-w-3xl text-base leading-relaxed">
              <KeepWhole>{"USCIS doesn't decide these at a field office, so their times are on their own pages: "}</KeepWhole>
              <Link href="/uscis-processing-times/i-140#service-centers" className="link font-bold">
                <KeepWhole>{"I-140 petitions"}</KeepWhole>
              </Link>
              {", "}
              <Link href="/uscis-processing-times/i-765" className="link font-bold">
                <KeepWhole>{"work permits (I-765)"}</KeepWhole>
              </Link>
              {" and "}
              <Link href="/uscis-processing-times/i-131" className="link font-bold">
                <KeepWhole>{"travel documents (I-131)"}</KeepWhole>
              </Link>
              .
            </p>
          </OfficeGroupPanel>
        ) : null}{" "}

        {stepsMeasured && summary ? (
          <OfficeGroupPanel groups={["employment"]}>
            <section id="reported-figures" className="mt-8 scroll-mt-24" aria-labelledby="reported-figures-h">
              <h2 id="reported-figures-h" className={SECTION_TITLE}>
                Every step people here reported
              </h2>{" "}
              <div className="mt-3">
                <ShareFirstGate>
                    <PlaceSteps
                      shareHref="#share"
                      place={`office:${office.code}`}
                      today={summary.today}
                      caption={`Every step people reported at ${theOffice(office)}`}
                      rows={[
                        ...summary.steps,
                        // A field office decides no I-140s, so one of these shows only when enough people here had one to time.
                        ...(summary.i140Steps ?? []).filter((st) => st.median !== null).map((st) => ({ ...st, label: `${st.label.replace("I-140 filed to approved", "I-140, wherever it was decided")}` })),
                      ].map(({ id, label, n, median, p90, windowDays }) => ({ id, label, n, median, p90: p90 ?? null, windowDays }))}
                    />
                </ShareFirstGate>
              </div>{" "}
              <FinePrint summary="How these are counted" className="mt-3">
                <p>
                  {`From the ${formatInt(summary.cases)} cases people posted publicly or shared here about ${theOffice(office)}, each person once.${reported && summary.cases > reported.length ? ` The list below shows ${formatInt(reported.length)} of them; the rest are timelines and saved cases from this site, counted here but never listed one by one.` : ""} Each step counts the cases that finished it in the last 6 months, or 12 when 6 hold too few. Self-reported, beside USCIS's own figures above, never in place of them.`}
                </p>
              </FinePrint>{" "}
              <p className="mt-3 max-w-3xl text-base leading-relaxed">
                <Link href="/green-card-timelines" className="link font-bold">
                  Every step, from every office and source
                </Link>
                . What a{" "}
                <Link href="/guides/i485-transferred-to-field-office" className="link">
                  transfer to a field office
                </Link>{" "}
                means, and{" "}
                <Link href="/guides/i485-interview-to-green-card" className="link">
                  the wait after the interview
                </Link>
                .
              </p>
            </section>
          </OfficeGroupPanel>
        ) : null}{" "}

        {summary?.interviews ? (
          <OfficeGroupPanel groups={["employment"]}>{interviewsHere("employment-based", summary.interviews, summary.interviewFrames)}</OfficeGroupPanel>
        ) : null}{" "}

        {shareText && shareFact ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <ShareLine
              quiet
              className="mt-6"
              event="office_line_shared"
              line={shareText}
              day={current?.quarterEnd ?? posted?.published ?? ""}
              picture={
                <LinePicture
                  spec={{
                    kind: "figure",
                    kicker: "USCIS field office",
                    title: `I-485s at ${theOffice(office)}`,
                    value: current ? countOrSmall(current.row.empApproved) : undefined,
                    under: current
                      ? [
                          `Employment-based I-485s approved, ${quarterName}`,
                          `${decidesOnly ? "None" : countOrSmall(current.row.empPending)} waiting on ${day(current.quarterEnd)}`,
                        ]
                      : [shareFact.charAt(0).toUpperCase() + shareFact.slice(1)],
                  }}
                  line={shareText}
                  file={`i485-office-${office.slug}`}
                  event="office_line_shared"
                  day={current?.quarterEnd ?? posted?.published ?? ""}
                />
              }
            />
          </OfficeGroupPanel>
        ) : null}{" "}

        {/* Standalone links, so each is a 44px target. A link to a part another group holds opens that group. */}
        <p className="mt-6 flex flex-wrap gap-x-6 text-base">
          <Link href={INDEX} className="link inline-flex min-h-11 items-center font-bold">
            Every office in one table
          </Link>{" "}
          <a href="#timelines" className="link inline-flex min-h-11 items-center font-bold">
            Timelines people shared from here
          </a>{" "}
          {reported && reported.length > 0 ? (
            <>
              <a href="#reported-cases" className="link inline-flex min-h-11 items-center font-bold">
                {formatInt(reported.length)} cases people reported here
              </a>{" "}
            </>
          ) : null}
          {officeForms.length > 0 && posted ? (
            <a href="#every-form" className="link inline-flex min-h-11 items-center font-bold">
              Every form USCIS times here
            </a>
          ) : null}
        </p>{" "}
        {neighbours.length > 0 ? (
          <p className="mt-2 text-base">
            <span className="text-muted-foreground">{center ? "The other centers:" : `Also in ${office.state}:`}</span>{" "}
            {neighbours.map((o, i) => (
              <span key={o.code}>
                {i > 0 ? ", " : ""}
                <Link href={`${INDEX}/${o.slug}`} className="link">
                  {o.name}
                </Link>
              </span>
            ))}
          </p>
        ) : null}

        {!current ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <QuarterlyEmpty file="i485_performance_data" />
          </OfficeGroupPanel>
        ) : (
          <OfficeGroupPanel groups={["employment"]}>
            <section id="quarters" className="mt-12 scroll-mt-24">
              <h2 className={SECTION_TITLE}>The last {year.length === 1 ? "quarter" : `${year.length} quarters`}</h2>{" "}
              {work !== null && decided ? (
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
                  {center ? "This center" : "This office"} decided {formatInt(decided)} cases in its latest quarter. At
                  that pace, it would need <b className="font-bold text-foreground">about {work.toFixed(1)} quarters</b>,
                  or {spanWords(work)}, to get through every case it has waiting.
                  {pendingPlace ? (
                    <>
                      {" "}That&apos;s {largest(pendingPlace.rank)} pile of {pendingPlace.of} {kindWord}.
                    </>
                  ) : null}
                </p>
              ) : pendingPlace ? (
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
                  It&apos;s the {ordinal(pendingPlace.rank)} largest pile of {pendingPlace.of} {kindWord}.
                </p>
              ) : null}{" "}
              {decidesOnly ? (
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
                  USCIS&apos;s file lists no <KeepWhole>I-485</KeepWhole> as received by or waiting at this center in any of these quarters, only the ones it decided.
                </p>
              ) : null}{" "}
              {pile && !decidesOnly ? <p className="mt-4 max-w-2xl text-base leading-relaxed">{trendSentence(pile)}</p> : null}{" "}
              <div id="quarters-table" className="scroll-mt-24">
                <PagedTable
                  label={`I-485s at ${theOffice(office)}, by quarter`}
                  caption={<caption className="sr-only"><KeepWhole>{"Employment-based I-485s received, approved, denied and pending at "}</KeepWhole>{theOffice(office)}, by quarter</caption>}
                  className="mt-4"
                  boxClassName="border-t-2 border-[var(--object-border)]"
                  tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
                  headClassName="dark border-b border-black bg-[#141414] text-foreground"
                  bodyClassName="bg-card"
                  noun="quarters"
                  phonePerPage={PHONE_QUARTERS}
                  columns={quarterColumns([...year].reverse().map((p) => [p.fy * 10 + p.quarter, p.row.empReceived, p.row.empApproved, p.row.empDenied, p.row.empPending]))}
                  rows={[...year].reverse().map((p) => (
                        <tr key={`${p.fy}-${p.quarter}`} className="border-t-2 border-border/30">
                          <th scope="row" className="px-3 py-3 font-semibold">
                            {quarterWords(p.fy, p.quarter)}{" "}
                            <FoldedCounts received={p.row.empReceived} approved={p.row.empApproved} denied={p.row.empDenied} />
                          </th>
                          <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.empReceived)}{" "}</td>
                          <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.empApproved)}{" "}</td>
                          <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.empDenied)}{" "}</td>
                          <td className="px-3 py-3 text-right font-bold tabular-nums max-sm:align-top">{count(p.row.empPending)}{" "}</td>
                        </tr>
                      ))}
                />
              </div>{" "}
              <FinePrint summary="What these counts mean, and their source" className="mt-3">
                {work !== null && decided ? (
                  <p>This compares how busy offices are. It doesn&apos;t tell you how long any one case will take.</p>
                ) : null}{" "}
                <p>
                  <KeepWhole>
                    {"Employment-based I-485s at this office, newest quarter first. Pending means still waiting on the last " +
                      "day of that quarter."}
                  </KeepWhole>
                </p>{" "}
                <p>
                  Source: <UscisQuarterlySource asOf={current.quarterEnd} />. &ldquo;Withheld&rdquo; is a cell USCIS
                  prints as D because it holds one to nine cases.
                </p>
              </FinePrint>
            </section>
          </OfficeGroupPanel>
        )}{" "}

        {famHeld ? (
          <OfficeGroupPanel groups={["family"]}>
            {famSection ? (
              <section id="family" className="mt-12 scroll-mt-24">
                <h2 className={SECTION_TITLE}><KeepWhole>{"Family-based I-485s here"}</KeepWhole></h2>{" "}
                {current && famFigures.length > 0 ? (
                  <>
                    <RecordStrip record={famFigures} label={`Family-based, the quarter at ${theOffice(office)}`} className="mt-4" />{" "}
                    {famWork !== null && famDecided ? (
                      <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
                        {center ? "This center" : "This office"} decided {formatInt(famDecided)} family-based cases in its
                        latest quarter. At that pace, it would need{" "}
                        <b className="font-bold text-foreground">about {famWork.toFixed(1)} quarters</b>, or {spanWords(famWork)}, to
                        get through every family-based case it has waiting.
                        {famPlace ? (
                          <>
                            {" "}That&apos;s {largest(famPlace.rank)} family-based pile of {famPlace.of} {kindWord}.
                          </>
                        ) : null}
                      </p>
                    ) : null}{" "}
                    <div id="family-quarters" className="scroll-mt-24">
                      <PagedTable
                        label={`Family-based I-485s at ${theOffice(office)}, by quarter`}
                        caption={<caption className="sr-only"><KeepWhole>{"Family-based I-485s received, approved, denied and pending at "}</KeepWhole>{theOffice(office)}, by quarter</caption>}
                        className="mt-4"
                        boxClassName="border-t-2 border-[var(--object-border)]"
                        tableClassName="w-full border-collapse text-left text-base sm:min-w-[560px]"
                        headClassName="dark border-b border-black bg-[#141414] text-foreground"
                        bodyClassName="bg-card"
                        noun="quarters"
                        phonePerPage={PHONE_QUARTERS}
                        columns={quarterColumns([...famYear].reverse().map((p) => [p.fy * 10 + p.quarter, p.row.famReceived ?? null, p.row.famApproved ?? null, p.row.famDenied ?? null, p.row.famPending ?? null]))}
                        rows={[...famYear].reverse().map((p) => (
                                    <tr key={`fam-${p.fy}-${p.quarter}`} className="border-t-2 border-border/30">
                                      <th scope="row" className="px-3 py-3 font-semibold">
                                        {quarterWords(p.fy, p.quarter)}{" "}
                                        <FoldedCounts received={p.row.famReceived ?? null} approved={p.row.famApproved ?? null} denied={p.row.famDenied ?? null} />
                                      </th>
                                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.famReceived ?? null)}{" "}</td>
                                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.famApproved ?? null)}{" "}</td>
                                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{count(p.row.famDenied ?? null)}{" "}</td>
                                      <td className="px-3 py-3 text-right font-bold tabular-nums max-sm:align-top">{count(p.row.famPending ?? null)}{" "}</td>
                                    </tr>
                                  ))}
                      />
                    </div>
                  </>
                ) : null}{" "}
                {famStepsMeasured ? (
                  <PhonePart row title="How long each step took, as people report it" line={famStepLine}>
                    <div className="max-sm:[&>div]:mt-3 max-sm:[&>div>h3]:sr-only">
                      <div className="mt-8">
                        <h3 className="font-heading text-xl font-bold">How long each step took, as people report it</h3>{" "}
                        <div className="mt-5">
                          <ShareFirstGate>
                            <StepsByStage shareHref="#share" steps={famSummary!.steps} stages={[{ groups: ["i485"], title: "Each step of a family-based I-485" }]} />
                          </ShareFirstGate>
                        </div>
                      </div>
                    </div>
                  </PhonePart>
                ) : null}{" "}
                <FinePrint summary="What these figures mean" className="mt-3">
                  <p>
                    {"These are green card cases filed through a relative, such as a husband, wife or parent who's a US citizen or holds a green card."}
                  </p>{" "}
                  {famWork !== null && famDecided ? (
                    <p>This compares how busy offices are. It doesn&apos;t tell you how long any one case will take.</p>
                  ) : null}{" "}
                  {famStepsMeasured ? (
                    <p>{`From the ${formatInt(famSummary!.cases)} family-based cases people reported at ${theOffice(office)}, each person once.`}</p>
                  ) : null}
                </FinePrint>
              </section>
            ) : null}{" "}

            {famSummary?.interviews ? interviewsHere("family-based", famSummary.interviews, famSummary.interviewFrames) : null}{" "}

            {ownNow ? (
              <PhonePart row title="The processing time USCIS posts" line={`${monthsPhrase(ownNow[1])} for family-based I-485s, in USCIS's ${day(ownNow[0])} posting.`}>
                <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
                <section id="posted-time" className="mt-12 scroll-mt-24">
                  <h2 className={SECTION_TITLE}>The processing time USCIS posts</h2>{" "}
                  <div className="mt-4 max-w-3xl">
                    <PostedHistory
                      label={`USCIS's posted time for family-based I-485s at ${office.name}, every posting since ${formatAsOf(ownPosted[0]![0])}`}
                      series={[
                        {
                          form: "I-485",
                          subtype: FAMILY_I485,
                          office: office.code,
                          label: null,
                          officeLabel: office.name,
                          points: ownPosted,
                          name: `Family-based, ${office.name}`,
                        },
                      ]}
                    />
                  </div>{" "}
                  {/* Beside its line: an email when USCIS posts a different time for this office (convex/postedAlerts.ts). */}
                  <PostedFollowForm
                    form="I-485"
                    office={{ code: office.code, name: office.name }}
                    source="i485-field-office-page"
                    className="mt-5 max-w-3xl border-2 border-border bg-card p-5"
                  />
                </section>
                </div>
              </PhonePart>
            ) : null}
          </OfficeGroupPanel>
        ) : null}

        {humHeld && humNow ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <PhonePart row title="Humanitarian-based I-485s here" line={humLine}>
              <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
                <OfficeFormSection
                  id="humanitarian"
                  title="Humanitarian-based I-485s here"
                  what="I-485s in USCIS's humanitarian group"
                  office={theOffice(office)}
                  here={{ now: humNow, before: before ? humQuarters[humQuarters.length - 2]! : null }}
                  history={humQuarters}
                  counted="USCIS says its humanitarian-based applications include asylee, refugee, Indochinese, and Cuban refugee. It counts them together, so asylees aren't shown on their own."
                />
              </div>
            </PhonePart>
          </OfficeGroupPanel>
        ) : null}{" "}

        {n400Held && (n400 || n400Rows === null) ? (
          <OfficeGroupPanel groups={["citizenship"]}>
            <OfficeFormSection
              id="n400"
              title="Citizenship (N-400) here"
              what="Applications for naturalization (Form N-400)"
              office={theOffice(office)}
              here={n400 ?? undefined}
              history={n400Rows?.rows}
              counted="Civilian and military applications together."
            />{" "}
            {n400OfficeHref(office.code) ? <NextTool href={n400OfficeHref(office.code)!}><KeepWhole>{"When will my N-400 be decided here?"}</KeepWhole></NextTool> : null}
          </OfficeGroupPanel>
        ) : null}{" "}

        {n400Now ? (
          <OfficeGroupPanel groups={["citizenship"]}>
            <PostedFollowForm
              form="N-400"
              office={{ code: office.code, name: office.name }}
              source="n400-field-office-page"
              className="mt-5 max-w-3xl border-2 border-border bg-card p-5"
            />
          </OfficeGroupPanel>
        ) : null}{" "}

        {officeForms.length > 0 && posted ? (
          <PhonePart row title="Every form USCIS times here" line={formsLine}>
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <section id="every-form" className="mt-12 scroll-mt-24" aria-labelledby="every-form-h">
              <h2 id="every-form-h" className={SECTION_TITLE}>
                Every form USCIS times here
              </h2>{" "}
              <p className="mt-2 max-w-3xl text-base text-muted-foreground">
                USCIS&apos;s posted time at {office.name} for each form it lists here, posted {formatAsOf(posted.published)}: the time
                within which it finished 8 cases in 10.
              </p>{" "}
              <PostedFormsTable rows={officeForms} label={`Every form USCIS times at ${office.name}`} />
            </section>
            </div>
          </PhonePart>
        ) : null}{" "}

        {lastPosted && posted ? (
          <section id="every-form" className="mt-12 scroll-mt-24" aria-labelledby="every-form-h">
            <h2 id="every-form-h" className={SECTION_TITLE}>
              Posted times for this center
            </h2>{" "}
            {scopsNow.length > 0 ? (
              <>
                <h3 className="mt-4 font-heading text-xl font-bold">Now, for all service centers together</h3>{" "}
                <p className="mt-2 max-w-3xl text-base text-muted-foreground">
                  <KeepWhole>{`USCIS's ${day(posted.published)} posting, under `}</KeepWhole>
                  <Link href={placeHref("SCD")!} className="link">
                    Service Center Operations (SCOPS)
                  </Link>
                  .
                </p>{" "}
                <PostedFormsTable rows={scopsNow} label="Posted times for all service centers together" />
              </>
            ) : null}{" "}
            <h3 className="mt-8 font-heading text-xl font-bold">{`Last posted for this center, ${day(lastPosted.published)}`}</h3>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              <KeepWhole>{`These are old figures, from ${day(lastPosted.published)}. USCIS hasn't posted a time for this center on its own since.`}</KeepWhole>
            </p>{" "}
            <PostedFormsTable rows={lastPosted.rows} label={`Times last posted for the ${office.name} on ${day(lastPosted.published)}`} />
          </section>
        ) : null}{" "}

        {centerFollows.length > 0 ? (
          <PostedFollowForm
            form={centerFollows[0]!}
            choices={centerFollows}
            source="uscis-center-page"
            className="mt-5 max-w-3xl border-2 border-border bg-card p-5"
          />
        ) : null}{" "}

        {centerSource ? <ServiceCenters reports={centerReports} checks={centerChecks} only={centerSource} /> : null}{" "}

        {i751 && i751.posted !== null && posted ? (
          <p className="mt-6 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{`Removing conditions on a two-year green card (Form I-751): USCIS posts no time for one office. It posts one for every field office together, ${monthsPhrase(i751.posted)}, as of ${day(posted.published)}.`}</KeepWhole>{" "}
            <Link href="/uscis-processing-times/i-751" className="link">
              <KeepWhole>{"The I-751 processing times"}</KeepWhole>
            </Link>
            .
          </p>
        ) : null}{" "}

        {sample && sampleShown ? (
          <section id="sample" className="mt-12 scroll-mt-24" aria-labelledby="sample-h">
            <h2 id="sample-h" className={SECTION_TITLE}>
              <KeepWhole>{"How far USCIS has got with I-485s"}</KeepWhole>
            </h2>{" "}
            <div className="mt-5">
              <SampleMonthProgress
                doc={sample}
                form="I-485"
                note="The sample can't tell which office holds a case, so these are every office's together, not this center's alone."
              />
            </div>{" "}
            <FinePrint summary="Where this comes from" className="mt-3">
              <p>
                <KeepWhole>
                  {"Our own large sample of USCIS receipts, beside USCIS's counts above. It holds I-485s of every kind, family and employment."}
                </KeepWhole>
              </p>
            </FinePrint>
          </section>
        ) : null}

        {stepsMeasured || waiting ? (
          <OfficeGroupPanel groups={["employment"]}>
            {stepsMeasured && waiting ? (
              <section id="waiting-here" className="mt-12 scroll-mt-24" aria-labelledby="waiting-here-h">
                <h2 id="waiting-here-h" className={SECTION_TITLE}>
                  Who&apos;s waiting here
                </h2>{" "}
                {waitingBody(waiting)}
              </section>
            ) : null}

            {!stepsMeasured && waiting ? (
              // No step has a median here yet, but who's waiting is its own count and stands alone (Nov 25 2026: it sat
              // inside the steps' section and vanished with it).
              <section id="reported-figures" className="mt-12 scroll-mt-24" aria-labelledby="waiting-here-h">
                <h2 id="waiting-here-h" className={SECTION_TITLE}>
                  Who&apos;s waiting here
                </h2>{" "}
                {waitingBody(waiting)}
              </section>
            ) : null}
          </OfficeGroupPanel>
        ) : null}{" "}

        {/* The shared timelines are I-485 cases: each group lists its own, and the way to add one stays with both. */}
        <OfficeGroupPanel groups={["employment", "family"]}>
          <OfficeTimelines
            office={office}
            view={shared}
            steps={stepsMeasured ? null : (summary?.steps ?? [])}
            familySteps={famStepsMeasured ? null : (famSummary?.steps ?? [])}
          />
        </OfficeGroupPanel>{" "}

        {/* The cases a community sheet keeps are employment-based (the list leaves family cases out). */}
        <OfficeGroupPanel groups={["employment"]}>
          {reported === null ? (
            <NoteBanner alert className="mt-12 max-w-2xl">
              <p>The cases people reported here can&apos;t be read right now. Try again in a few minutes.</p>
            </NoteBanner>
          ) : (
            <OfficeReportedCases cases={reported} builtAt={reportedAt} officeName={theOffice(office)} />
          )}
        </OfficeGroupPanel>

        {i485Long ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <YearsOfCases
              id="i485-by-year"
              years={i485Long}
              title={yearsTitle("I-485")}
              line={i485YearsFaq?.a}
              forms="I-485s"
              subject={theOffice(office)}
              where="at this office"
              rowsHref={searchRows("uscis-i485-offices", { code: office.code })}
              row
            />
          </OfficeGroupPanel>
        ) : null}{" "}

        {current ? (
          <FoldList>
            <Fold id="limits" title="What these numbers can't tell you" hint="Your own case's wait, where it sits, and why a count moved">
              <ul className="max-w-2xl list-disc space-y-2 pl-5 text-base leading-relaxed">
                <li>
                  <b className="font-bold">How long your own case will take.</b> USCIS publishes a pile and a quarter&apos;s decisions per
                  office. It doesn&apos;t publish a wait per office.
                </li>{" "}
                <li>
                  <b className="font-bold">Where your case is.</b> USCIS can move a case between offices while it waits, and this file
                  counts it wherever it sits on the quarter&apos;s last day. USCIS says it sends a transfer notice when it moves a case,
                  and an interview or appointment notice names the office to go to.
                </li>{" "}
                <li>
                  <b className="font-bold">Why a count moved.</b> Cases sent in from another office and cases newly filed both show as
                  received.
                </li>
              </ul>{" "}
              <p className="mt-4 max-w-2xl text-base leading-relaxed">
                For the office&apos;s address, hours and the area it serves, use{" "}
                <a href={USCIS_OFFICE_FINDER} target="_blank" rel="noopener" className="link font-bold">
                  USCIS&apos;s own list of field offices
                </a>
                .
              </p>
            </Fold>
          </FoldList>
        ) : null}

        <section className="mt-12">
          <h2 className={SECTION_TITLE}>Questions about this office</h2>
          <FaqList items={faqs} />
        </section>

        <section className="mt-12 border-2 border-border bg-card p-6 shadow-hard sm:p-8">
          <h2 className={SECTION_TITLE}>Read next</h2>{" "}
          <Neighbours
            label={center ? "The service centers before and after this one" : "The field offices before and after this one"}
            list={USCIS_OFFICES.filter((o) => isCenter(o) === center).map((o) => ({ href: `${INDEX}/${o.slug}`, name: `${o.name}, ${o.state}` }))}
            href={`${INDEX}/${office.slug}`}
            className="mt-2"
          />{" "}
          <ul className="mt-4 space-y-2">
            <li>
              <Link href={INDEX} className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"The I-485 at every USCIS field office and service center"}</KeepWhole>
              </Link>
            </li>{" "}
            <li>
              <Link href="/guides/fastest-field-office-eb-i485" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Which field office is fastest for an employment-based I-485"}</KeepWhole>
              </Link>
            </li>{" "}
            <li>
              <Link href="/tools/i485-queue-position#i485-ahead" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Your place in USCIS's I-485 inventory by priority date"}</KeepWhole>
              </Link>
            </li>{" "}
            {/* The office's cases come from every receipt block, so its block months are the I-485's (N27 B.3). */}
            <li>
              <Link href="/uscis-receipt-blocks#reached-title" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Which receipt month USCIS has reached for the I-485"}</KeepWhole>
              </Link>
            </li>{" "}
            <li>
              <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Check your own I-485 receipt, and get an email when it changes"}</KeepWhole>
              </Link>
            </li>{" "}
            <li>
              <Link href="/visa-bulletin" className="link inline-flex min-h-11 items-center">
                Whether your priority date is current this month
              </Link>
            </li>
          </ul>
        </section>

        <DataProvenance
          datasets={[...DATASETS, ...(i130 ? (["uscis-i130-offices"] as const) : []), ...(n400 ? (["uscis-n400-offices"] as const) : []), ...(sampleShown ? (["uscis-sample"] as const) : [])]}
        />
      </OfficeGroupProvider>
    </div>
  );
}
