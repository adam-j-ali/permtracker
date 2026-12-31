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

import { UpdatesHere } from "@/components/updates/UpdatesHere";
import { NextTool } from "@/components/tools/NextTool";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { PhonePart } from "@/components/ui/phone-part";
import { CrumbData } from "@/components/seo/CrumbData";
import { LinePicture } from "@/components/tools/LinePicture";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";

import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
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
import { getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { changeWords, FAMILY_I485, officeStanding, waitPapers, yearChange } from "@/lib/uscisPosted";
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
import { ALL_FIELD_OFFICES, fieldOfficeName, isCenter, n400OfficeHref, officeBySlug, officeKey, officePlace, POSTED_PLACES, postedPlaceBySlug, theOffice, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatInt, formatDays } from "@/lib/format";
import { StepsByStage } from "@/components/community/StepFigures";
import { WhoIsWaiting } from "@/components/community/TimelineBoard";
import { getOfficeFamilySummary, getOfficeSummary, placeHeld, readUpdates } from "@/lib/db/reportedSummary";
import type { UpdateFigures } from "@/lib/updateFigures";
import { waitFigure, type OfficeWait, type PeopleWait } from "@/lib/officeWait";
import { OfficeWaitAnswer } from "@/components/uscis/OfficeWait";
import { OfficePace } from "@/components/uscis/OfficePace";
import { OfficeRoad } from "@/components/uscis/OfficeRoad";
import { OfficeQuestions } from "@/components/uscis/OfficeQuestions";
import { OfficeNumbers, type QuarterCounts } from "@/components/uscis/OfficeNumbers";
import { windowText, type PlaceSummary } from "@/lib/reportedSummary";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { centerHref } from "@/lib/serviceCenters";
import { PagePicture } from "@/components/ui/page-picture";

const INDEX = "/i485-by-field-office";
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-i485-offices"] as const;
/** A year of quarters on a phone; the rest are a page away, so the figures above don't lengthen it. */
const PHONE_QUARTERS = 4;
const USCIS_OFFICE_FINDER = "https://www.uscis.gov/about-us/find-a-uscis-office/field-offices";
/** USCIS's category for an employment-based I-485; it posts one time for it for every field office together. */
const EB_I485 = "131A";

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
  const name = fieldOfficeName(o);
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

/** Every quarter's four counts, newest first; a phone keeps the quarter and who's pending, the rest under its name. */
function QuarterTable({ label, quarters }: { label: string; quarters: readonly QuarterCounts[] }) {
  const newestFirst = [...quarters].reverse();
  const cell = "hidden px-3 py-3 text-right tabular-nums sm:table-cell";
  return (
    <PagedTable
      label={label}
      caption={<caption className="sr-only">{keepWhole(label)}</caption>}
      className="mt-4"
      boxClassName="border-t-2 border-[var(--object-border)]"
      tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
      headClassName="dark border-b border-black bg-[#141414] text-foreground"
      bodyClassName="bg-card"
      noun="quarters"
      phonePerPage={PHONE_QUARTERS}
      columns={quarterColumns(newestFirst.map((q) => [q.fy * 10 + q.quarter, q.received, q.approved, q.denied, q.pending]))}
      rows={newestFirst.map((q) => (
        <tr key={`${q.fy}-${q.quarter}`} className="border-t-2 border-border/30">
          <th scope="row" className="px-3 py-3 font-semibold">
            {quarterWords(q.fy, q.quarter)}{" "}
            <FoldedCounts received={q.received} approved={q.approved} denied={q.denied} />
          </th>
          <td className={cell}>{count(q.received)}{" "}</td>
          <td className={cell}>{count(q.approved)}{" "}</td>
          <td className={cell}>{count(q.denied)}{" "}</td>
          <td className="px-3 py-3 text-right font-bold tabular-nums max-sm:align-top">{count(q.pending)}{" "}</td>
        </tr>
      ))}
    />
  );
}

/** How long people's own I-485s took here, cut to what the answer draws; null with no figure. */
function peopleWait(summary: PlaceSummary | null): PeopleWait | null {
  const s = summary?.steps.find((st) => st.id === "i485-gc");
  if (!s || s.median === null) return null;
  return { n: s.n, median: s.median, p25: s.p25, p75: s.p75, open: s.open, openLonger: s.openLonger, windowDays: s.windowDays };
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

  const [quarters, posted, shared, ownPosted, reported, reportedAt, summary, sample, n400Rows, i130Rows, i485Years, i130Years, famSummary, updates] = await Promise.all([
    getI485OfficeQuarters(office.code),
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
    // Family-based cases people reported here: their own step times, never mixed with the employment ones above.
    getOfficeFamilySummary(office.code).catch(softFail<PlaceSummary | null>("i485-by-field-office/[office].famSummary", null)),
    // The account updates people here reported, for their card and their row.
    readUpdates({ office: office.code }).catch(softFail<UpdateFigures | null>("i485-by-field-office/[office].updates", null)),
  ]);
  const i485Long = i485Years && hasLongView(i485Years) ? i485Years : null;
  const i130Long = i130Years && hasLongView(i130Years) ? i130Years : null;
  const i485YearsFaq = i485Long ? yearsAnswer(i485Long, "I-485s", theOffice(office)) : null;
  const i130YearsFaq = i130Long ? yearsAnswer(i130Long, "I-130s", theOffice(office)) : null;
  const famStepsMeasured = !!famSummary && famSummary.steps.some((st) => st.median !== null);
  const sampleShown = sample !== null && monthProgress(sample, "I-485").length > 0;
  const n400 = n400Rows ? officeFormHere(n400Rows) : null;
  const i130 = i130Rows ? officeFormHere(i130Rows) : null;
  const i130Pace = i130 && !isCenter(office) ? officePace(i130.now) : null;
  const stepsMeasured = !!summary && summary.steps.some((st) => st.median !== null);
  const placeRows = summary
    ? [
        ...summary.steps,
        // A field office decides no I-140s, so one of these shows only when enough people here had one to time.
        ...(summary.i140Steps ?? []).filter((st) => st.median !== null).map((st) => ({ ...st, label: `${st.label.replace("I-140 filed to approved", "I-140, wherever it was decided")}` })),
      ].map(({ id, label, n, median, p90, windowDays }) => ({ id, label, n, median, p90: p90 ?? null, windowDays }))
    : [];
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
        href: "#quarters",
        value: r.empApproved,
        label: "employment-based approved in the quarter",
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(r.empApproved, before.row.empApproved, prior, "more") : undefined,
      });
    }
    if (r.empPending !== null && !decidesOnly) {
      figures.push({
        href: "#quarters",
        value: r.empPending,
        label: "employment-based I-485s pending here",
        asOf: current.quarterEnd,
        asOfKind: "through",
        trend: before ? countVs(r.empPending, before.row.empPending, prior, "fewer") : undefined,
      });
    }
    if (r.empReceived !== null && r.empReceived > 0) {
      figures.push({
        href: "#quarters",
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
  const gcStep = peopleWait(summary);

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
  } else if (gcStep) {
    lead = `People whose I-485 was here report a median of ${formatDays(gcStep.median)} from filing to the green card, in ${windowText(gcStep.windowDays)}.`;
  }
  // USCIS's posted time, under the answer wherever the office's own counts are the answer.
  const postedLine =
    current && postedMonths !== null && posted
      ? `USCIS posts ${monthsPhrase(postedMonths)} for employment-based I-485s at every field office${
          ownNow && ownNow[0] === posted.published ? ` and ${monthsPhrase(ownNow[1])} for family-based ones here` : ""
        }, as of ${day(posted.published)}.`
      : null;

  // Each group's answer as one line for a group chat, its date and the page's address typed out.
  const shareOf = (group: "employment" | "family") => {
    const basis = group === "employment" ? "employment-based" : "family-based";
    const [approved, pending, posting] =
      group === "employment"
        ? [current?.row.empApproved, current?.row.empPending, postedMonths]
        : [current?.row.famApproved, current?.row.famPending, posted && ownNow?.[0] === posted.published ? ownNow[1] : null];
    const waiting = decidesOnly ? "none" : countOrSmall(pending ?? null);
    const fact =
      current && approved !== undefined
        ? `USCIS counted ${countOrSmall(approved)} ${basis} ones approved and ${waiting} waiting, ${quarterName}.`
        : posting !== null && posted
          ? `USCIS posts ${monthsPhrase(posting)} for ${basis} ones ${group === "employment" ? "at every field office" : "here"}, as of ${day(posted.published)}.`
          : gcStep
            ? `people report a median of ${formatDays(gcStep.median)} from filing to the green card, in ${windowText(gcStep.windowDays)}.`
            : null;
    if (!fact) return null;
    const counted = current && approved !== undefined;
    return {
      group,
      line: `I-485s at ${theOffice(office)}: ${fact} ${SITE_URL}${path}`,
      value: counted ? countOrSmall(approved) : undefined,
      under: counted
        ? [
            `${basis.charAt(0).toUpperCase()}${basis.slice(1)} I-485s approved, ${quarterName}`,
            `${waiting.charAt(0).toUpperCase()}${waiting.slice(1)} waiting on ${day(current.quarterEnd)}`,
          ]
        : [fact.charAt(0).toUpperCase() + fact.slice(1)],
    };
  };
  const shareLines = (["employment", "family"] as const).map(shareOf).filter((s) => s !== null);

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

  const humLine = humNow?.pending ? `${formatInt(humNow.pending)} waiting on ${day(humNow.quarterEnd)}.` : humNow?.approved ? `${formatInt(humNow.approved)} approved in ${quarterWords(humNow.fy, humNow.quarter)}.` : undefined;
  const formMonths = officeForms.flatMap((r) => (r.posted === null ? [] : [r.posted])).sort((a, b) => a - b);
  const formsLine = formMonths.length
    ? formMonths[0] === formMonths.at(-1)
      ? `USCIS posts ${monthsPhrase(formMonths[0]!)}.`
      : `From ${monthsPhrase(formMonths[0]!)} to ${monthsPhrase(formMonths.at(-1)!)}, by form.`
    : undefined;
  const placeFrames = stepsMeasured ? await placeHeld(`office:${office.code}`, placeRows.map((r) => r.id)) : undefined;

  // One wait per group, from the two sources that say anything about it (src/lib/officeWait.ts).
  const waits: Record<"employment" | "family", OfficeWait> = {
    employment: {
      people: gcStep,
      posted: postedMonths !== null && posted ? { months: postedMonths, on: posted.published, yearAgo: null, everyOffice: true } : null,
    },
    family: {
      people: peopleWait(famSummary),
      posted: ownNow ? { months: ownNow[1], on: ownNow[0], yearAgo: ownYear?.then ?? null, everyOffice: false } : null,
    },
  };
  const name = center ? theOffice(office) : office.name;
  const compareHref = `${INDEX}?office=${office.slug}#two-offices`;
  const officeRows = searchRows("uscis-i485-offices", { code: office.code });

  /** Each I-485 group's own figures, so the same parts draw either. */
  const sides = [
    {
      group: "employment" as const,
      kind: "Employment-based",
      record: figures,
      summary,
      quarters: year.map((p): QuarterCounts => ({ fy: p.fy, quarter: p.quarter, received: p.row.empReceived, approved: p.row.empApproved, denied: p.row.empDenied, pending: p.row.empPending })),
      place: null,
      tableId: "quarters",
      work,
      decided,
      rank: pendingPlace,
      trend: pile && !decidesOnly ? trendSentence(pile) : null,
    },
    {
      group: "family" as const,
      kind: "Family-based",
      record: famFigures,
      summary: famSummary,
      quarters: famYear.map((p): QuarterCounts => ({ fy: p.fy, quarter: p.quarter, received: p.row.famReceived ?? null, approved: p.row.famApproved ?? null, denied: p.row.famDenied ?? null, pending: p.row.famPending ?? null })),
      place: ownPlace,
      tableId: "family-quarters",
      work: famWork,
      decided: famDecided,
      rank: famPlace,
      trend: null,
    },
  ].filter((s) => s.group === "employment" || famHeld);

  /** A part most readers don't need: one closed line that already says its answer, at every width. */
  const row = (title: string, line: string | undefined, body: ReactNode) => (
    <PhonePart row shutOn="both" title={title} line={line}>
      <div className="[&>section]:mt-3 [&>section>h2]:sr-only">{body}</div>
    </PhonePart>
  );
  const rowSection = (id: string, title: string, line: string | undefined, body: ReactNode) =>
    row(
      title,
      line,
      <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24">
        <h2 id={`${id}-h`}>{keepWhole(title)}</h2> {body}
      </section>,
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
          </h1>
        </header>{" "}

        <OfficeGroupSwitch label="Your case" className="mt-5" />{" "}

        {/* The answer: how long, as one figure, one line and who's counted. An office with neither source gets its newest quarter. */}
        <div id="how-long" className="mt-5 scroll-mt-24">
          {sides.map(({ group, kind, record }) => (
            <OfficeGroupPanel key={group} groups={[group]}>
              {waitFigure(waits[group]) ? (
                <OfficeWaitAnswer wait={waits[group]} asked={`${kind} I-485, from filing to green card`} had="their green card" />
              ) : null}{" "}
              {group === "employment" && lead ? (
                <p className={waitFigure(waits.employment) ? "mt-4 max-w-3xl text-base leading-relaxed text-soft" : "max-w-3xl text-xl leading-snug"} data-answer={waitFigure(waits.employment) ? undefined : ""}>
                  {keepWhole(lead)}
                </p>
              ) : null}{" "}
              {!waitFigure(waits[group]) && record.length > 0 ? (
                <RecordStrip tiles record={record} label={`${kind}, the quarter at ${theOffice(office)}`} className="mt-5" />
              ) : null}{" "}
              {group === "family" && noOwnPosted && posted ? (
                <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
                  <KeepWhole>{`USCIS posts no time for family-based I-485s at ${office.name}, as of its ${formatAsOf(posted.published)} posting. It posts one for most other field offices.`}</KeepWhole>
                </p>
              ) : null}
            </OfficeGroupPanel>
          ))}{" "}
          {n400Now && n400Now.posted !== null && posted ? (
            <OfficeGroupPanel groups={["citizenship"]}>
              <OfficeWaitAnswer
                wait={{ people: null, posted: { months: n400Now.posted, on: posted.published, yearAgo: null, everyOffice: false } }}
                asked="Citizenship (Form N-400), from filing to a decision"
                had="a decision"
              />
            </OfficeGroupPanel>
          ) : null}
        </div>{" "}

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <NextTool href="/uscis-case-status">Email me when my case changes</NextTool>{" "}
          <ShareButtons title={`I-485s at ${theOffice(office)}`} url={path} />
        </div>{" "}

        {!current ? (
          <OfficeGroupPanel groups={["employment", "family"]}>
            <QuarterlyEmpty file="i485_performance_data" />
          </OfficeGroupPanel>
        ) : null}{" "}

        {sides.map(({ group, summary: said, quarters: counts, place: standingPosted, kind }) => (
          <OfficeGroupPanel key={`face-${group}`} groups={[group]}>
            {current && !decidesOnly ? (
              <OfficePace
                group={group}
                name={name}
                peers={kindWord}
                offices={sameKind}
                code={office.code}
                quarters={year}
                posted={standingPosted}
                compareHref={compareHref}
              />
            ) : null}{" "}
            {said ? <OfficeRoad id={`road-${group}`} title="What happens after you file, and when" steps={said.steps} cases={said.cases} /> : null}{" "}
            <OfficeQuestions
              steps={said?.steps ?? []}
              interviews={said?.interviews}
              updates={updates}
              papers={center ? null : papers}
              at={theOffice(office)}
              interviewsId={`${group}-based-interviews`}
            />{" "}
            {current && counts.length > 1 ? (
              <section id={group === "employment" ? "this-quarter" : "family"} aria-labelledby={`numbers-${group}-h`} className="mt-14 scroll-mt-24">
                <h2 id={`numbers-${group}-h`} className={SECTION_TITLE}>
                  See the numbers your way
                </h2>{" "}
                <div className="mt-4">
                  <OfficeNumbers quarters={counts} what={`${kind.toLowerCase()} I-485s at ${theOffice(office)}`} />
                </div>{" "}
                <p className="mt-3 text-base text-soft">
                  Source: <UscisQuarterlySource asOf={current.quarterEnd} />.
                </p>{" "}
                <p className="mt-1 flex flex-wrap gap-x-6 text-base">
                  <IntentLink href={officeRows} className="link inline-flex min-h-11 items-center font-bold">
                    Filter, sort and download every quarter
                  </IntentLink>{" "}
                  <IntentLink href={compareHref} className="link inline-flex min-h-11 items-center font-bold">
                    Compare with another office
                  </IntentLink>{" "}
                  <IntentLink href="/green-card-timelines" className="link inline-flex min-h-11 items-center font-bold">
                    People&apos;s timelines, by office, category and country
                  </IntentLink>
                </p>
              </section>
            ) : null}
          </OfficeGroupPanel>
        ))}{" "}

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

        {/* Everything else the office has, one closed line each with its answer on it. */}
        <div className="mt-14 border-t-4 border-border pt-6">
          <h2 className={cn(SECTION_TITLE, "mb-4")}>More about this office</h2>{" "}
          <OfficeGroupPanel groups={updates ? held : ["employment", "family"]}>
            <h3 className={cn(CARD_TITLE, "mt-8 mb-1")}>From people who posted their dates</h3>
          </OfficeGroupPanel>{" "}
          {sides.map(({ group, summary: said, kind }) => (
            <OfficeGroupPanel key={`steps-${group}`} groups={[group]}>
              {group === "employment" && stepsMeasured && summary
                ? rowSection(
                    "reported-figures",
                    "Every step, over the months you pick",
                    `From ${formatInt(summary.cases)} cases people reported here.`,
                    <>
                      <ShareFirstGate>
                        <PlaceSteps
                          shareHref="#share"
                          place={`office:${office.code}`}
                          today={summary.today}
                          caption={`Every step people reported at ${theOffice(office)}`}
                          rows={placeRows}
                          held={placeFrames}
                        />
                      </ShareFirstGate>{" "}
                      <FinePrint summary="How these are counted" className="mt-3">
                        <p>
                          {`From the ${formatInt(summary.cases)} cases people posted publicly or shared here about ${theOffice(office)}, each person once.${reported && summary.cases > reported.length ? ` The list below shows ${formatInt(reported.length)} of them; the rest are timelines and saved cases from this site, counted here but never listed one by one.` : ""} Each step counts the cases that finished it in the last 6 months, or 12 when 6 hold too few. Self-reported, beside USCIS's own figures above, never in place of them.`}
                        </p>
                      </FinePrint>
                    </>,
                  )
                : null}{" "}
              {group === "family" && famStepsMeasured
                ? rowSection(
                    "family-steps",
                    "Every step, as people here reported it",
                    `From ${formatInt(famSummary!.cases)} family-based cases people reported here, each person once.`,
                    <ShareFirstGate>
                      <StepsByStage shareHref="#share" steps={famSummary!.steps} stages={[{ groups: ["i485"], title: "Each step of a family-based I-485" }]} />
                    </ShareFirstGate>,
                  )
                : null}{" "}
              {said?.interviews
                ? rowSection(
                    `${group}-based-interviews`,
                    `Interviews for ${kind.toLowerCase()} green cards`,
                    said.interviews.waived === 0 ? `All ${formatInt(said.interviews.answered)} people had one.` : `${formatInt(said.interviews.answered - said.interviews.waived)} of ${formatInt(said.interviews.answered)} people had one.`,
                    <InterviewShares groups={[{ group: `${group}-based`, share: said.interviews, frames: said.interviewFrames }]} at={theOffice(office)} />,
                  )
                : null}
            </OfficeGroupPanel>
          ))}{" "}
          {waiting ? (
            <OfficeGroupPanel groups={["employment"]}>
              {rowSection("waiting-here", "Who's waiting here", `The ${formatInt(waiting.heard)} people heard from in the last year, by the step they're at.`, waitingBody(waiting))}
            </OfficeGroupPanel>
          ) : null}{" "}
          {updates ? row(`Silent updates and codes at ${theOffice(office)}`, `${formatInt(updates.updates)} updates from ${formatInt(updates.people)} people.`, <UpdatesHere group={{ office: office.code }} className="mt-3" />) : null}{" "}
          {/* The shared timelines are I-485 cases: each group lists its own, and the way to add one stays with both. */}
          <OfficeGroupPanel groups={["employment", "family"]}>
            {row(
              `Timelines people shared from ${theOffice(office)}`,
              shared === null ? "They can't be read right now." : shared.total === 0 ? "None yet. Yours would be the first." : `${formatInt(shared.total)} ${shared.total === 1 ? "timeline" : "timelines"} so far. Add yours.`,
              <OfficeTimelines
                bare
                office={office}
                view={shared}
                steps={stepsMeasured ? null : (summary?.steps ?? [])}
                familySteps={famStepsMeasured ? null : (famSummary?.steps ?? [])}
              />,
            )}
          </OfficeGroupPanel>{" "}
          {/* The cases a community sheet keeps are employment-based (the list leaves family cases out). */}
          <OfficeGroupPanel groups={["employment"]}>
            {reported === null ? (
              <NoteBanner alert className="mt-6 max-w-2xl">
                <p>The cases people reported here can&apos;t be read right now. Try again in a few minutes.</p>
              </NoteBanner>
            ) : reported.length > 0 ? (
              row(
                "Cases people reported here",
                `${formatInt(reported.length)} employment-based cases, each with its dates and where it was reported.`,
                <OfficeReportedCases bare cases={reported} builtAt={reportedAt} officeName={theOffice(office)} />,
              )
            ) : null}
          </OfficeGroupPanel>{" "}
          <h3 className={cn(CARD_TITLE, "mt-10 mb-1")}>From USCIS</h3>{" "}
          {ownNow ? (
            <OfficeGroupPanel groups={["family"]}>
              {rowSection(
                "posted-time",
                "The processing time USCIS posts, since its first",
                `${monthsPhrase(ownNow[1])} for family-based I-485s, in USCIS's ${day(ownNow[0])} posting.`,
                <>
                  <div className="max-w-3xl">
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
                  <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
                    <KeepWhole>{`The one time USCIS posts for ${office.name} alone is for family-based I-485s: ${ownNow[1]} months, as of its ${formatAsOf(ownNow[0])} posting${ownYear ? `, ${changeWords(ownYear)}` : ""}.${ownPlaceText} That's the time within which it decided 8 cases in 10.`}</KeepWhole>
                  </p>{" "}
                  {/* Beside its line: an email when USCIS posts a different time for this office (convex/postedAlerts.ts). */}
                  <PostedFollowForm
                    form="I-485"
                    office={{ code: office.code, name: office.name }}
                    source="i485-field-office-page"
                    className="mt-5 max-w-3xl border-2 border-border bg-card p-5"
                  />
                </>,
              )}
            </OfficeGroupPanel>
          ) : null}{" "}
          {postedMonths !== null && posted ? (
            <OfficeGroupPanel groups={["employment"]}>
              {rowSection(
                "posted-for-all",
                "The processing time USCIS posts",
                postedLine ?? `${monthsPhrase(postedMonths)} for employment-based I-485s, one time for every field office.`,
                <p className="max-w-3xl text-base leading-relaxed">
                  <KeepWhole>
                    {`USCIS posts one time for employment-based I-485s at every field office together: ${postedMonths} months, as of its ${formatAsOf(posted.published)} posting. That's the time within which it decided 8 cases in 10. It posts no separate time for ${office.name}.`}
                  </KeepWhole>{" "}
                  <Link href="/uscis-processing-times/i-485" className="link font-bold">
                    <KeepWhole>{"Every I-485 time USCIS posts"}</KeepWhole>
                  </Link>
                </p>,
              )}
            </OfficeGroupPanel>
          ) : null}{" "}
          {current && newest
            ? sides.map(({ group }) => (
                <OfficeGroupPanel key={`beside-${group}`} groups={[group]}>
                  <OfficeBeside
                    group={group}
                    offices={sameKind}
                    code={office.code}
                    name={office.name}
                    quarterEnd={newest.quarterEnd}
                    kind={center ? "center" : "office"}
                    compareHref={compareHref}
                    shutOn="both"
                  />
                </OfficeGroupPanel>
              ))
            : null}{" "}
          {current
            ? sides.map(({ group, kind, quarters: counts, tableId, work: quartersNeeded, decided: done, rank, trend }) =>
                counts.length > 0 ? (
                  <OfficeGroupPanel key={`table-${group}`} groups={[group]}>
                    {rowSection(
                      tableId,
                      `${kind} counts, quarter by quarter`,
                      decidesOnly ? "Only cases it decided: none received, none waiting." : `Received, approved, denied and waiting, ${counts.length === 1 ? "one quarter" : `the last ${counts.length} quarters`}.`,
                      <>
                        {decidesOnly ? (
                          <p className="max-w-2xl text-base leading-relaxed text-soft">
                            USCIS&apos;s file lists no <KeepWhole>I-485</KeepWhole> as received by or waiting at this center in any of these quarters, only the ones it decided.
                          </p>
                        ) : null}{" "}
                        {quartersNeeded !== null && done ? (
                          <p className="max-w-2xl text-base leading-relaxed text-soft">
                            {`${center ? "This center" : "This office"} decided ${formatInt(done)} of them in its latest quarter. At that pace it would need ${spanWords(quartersNeeded)} to get through every case it has waiting${rank ? `, ${largest(rank.rank)} pile of ${rank.of} ${kindWord}` : ""}. That says how busy it is, never how long one case will take.`}
                          </p>
                        ) : rank ? (
                          <p className="max-w-2xl text-base leading-relaxed text-soft">
                            {`It has ${largest(rank.rank)} pile of ${rank.of} ${kindWord}.`}
                          </p>
                        ) : null}{" "}
                        {trend ? <p className="mt-3 max-w-2xl text-base leading-relaxed">{trend}</p> : null}{" "}
                        <QuarterTable label={`${kind} I-485s at ${theOffice(office)}, by quarter`} quarters={counts} />{" "}
                        <FinePrint summary="What these counts mean, and their source" className="mt-3">
                          <p>Newest quarter first. Pending means still waiting on the last day of that quarter.</p>{" "}
                          <p>
                            Source: <UscisQuarterlySource asOf={current.quarterEnd} />. &ldquo;Withheld&rdquo; is a cell USCIS
                            prints as D because it holds one to nine cases.
                          </p>
                        </FinePrint>
                      </>,
                    )}
                  </OfficeGroupPanel>
                ) : null,
              )
            : null}{" "}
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
                rowsHref={officeRows}
                row
                shutOn="both"
              />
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
                shutOn="both"
              />
            </OfficeGroupPanel>
          ) : null}{" "}
          {humHeld && humNow ? (
            <OfficeGroupPanel groups={["employment", "family"]}>
              {row(
                "Humanitarian-based I-485s here",
                humLine,
                <OfficeFormSection
                  id="humanitarian"
                  title="Humanitarian-based I-485s here"
                  what="I-485s in USCIS's humanitarian group"
                  office={theOffice(office)}
                  here={{ now: humNow, before: before ? humQuarters[humQuarters.length - 2]! : null }}
                  history={humQuarters}
                  counted="USCIS says its humanitarian-based applications include asylee, refugee, Indochinese, and Cuban refugee. It counts them together, so asylees aren't shown on their own."
                />,
              )}
            </OfficeGroupPanel>
          ) : null}{" "}
          {!center && officeForms.length > 0 && posted
            ? rowSection(
                "every-form",
                "Every form USCIS times here",
                formsLine,
                <>
                  <p className="max-w-3xl text-base text-muted-foreground">
                    USCIS&apos;s posted time at {office.name} for each form it lists here, posted {formatAsOf(posted.published)}: the time
                    within which it finished 8 cases in 10.
                  </p>{" "}
                  <PostedFormsTable rows={officeForms} label={`Every form USCIS times at ${office.name}`} />{" "}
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
                  </p>{" "}
                  {i751 && i751.posted !== null ? (
                    <p className="mt-3 max-w-3xl text-base leading-relaxed">
                      <KeepWhole>{`Removing conditions on a two-year green card (Form I-751): USCIS posts no time for one office. It posts one for every field office together, ${monthsPhrase(i751.posted)}, as of ${day(posted.published)}.`}</KeepWhole>{" "}
                      <Link href="/uscis-processing-times/i-751" className="link">
                        <KeepWhole>{"The I-751 processing times"}</KeepWhole>
                      </Link>
                      .
                    </p>
                  ) : null}
                </>,
              )
            : null}{" "}
          {sample && sampleShown
            ? rowSection(
                "sample",
                "How far USCIS has got with I-485s",
                "Which filing months are mostly decided, at every office together.",
                <>
                  <SampleMonthProgress
                    doc={sample}
                    form="I-485"
                    note="The sample can't tell which office holds a case, so these are every office's together, not this center's alone."
                  />{" "}
                  <FinePrint summary="Where this comes from" className="mt-3">
                    <p>
                      <KeepWhole>
                        {"Our own large sample of USCIS receipts, beside USCIS's counts above. It holds I-485s of every kind, family and employment."}
                      </KeepWhole>
                    </p>
                  </FinePrint>
                </>,
              )
            : null}{" "}
          {current
            ? rowSection(
                "limits",
                "What these numbers can't tell you",
                "Your own case's wait, where it sits, and why a count moved.",
                <>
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
                </>,
              )
            : null}{" "}
          {shareLines.map(({ group, line, value, under }) => (
            <OfficeGroupPanel key={group} groups={[group]}>
              {row(
                "Share these numbers",
                "As a line to paste, or a picture.",
                <ShareLine
                  quiet
                  className="mt-4"
                  event="office_line_shared"
                  line={line}
                  day={current?.quarterEnd ?? posted?.published ?? ""}
                  picture={
                    <LinePicture
                      spec={{ kind: "figure", kicker: "USCIS field office", title: `I-485s at ${theOffice(office)}`, value, under }}
                      line={line}
                      file={`i485-office-${office.slug}${group === "family" ? "-family" : ""}`}
                      event="office_line_shared"
                      day={current?.quarterEnd ?? posted?.published ?? ""}
                    />
                  }
                />,
              )}
            </OfficeGroupPanel>
          ))}
        </div>{" "}

        <section className="mt-12">
          <h2 className={SECTION_TITLE}>Questions about this office</h2>
          <FaqList items={faqs} />
        </section>

        <section className="mt-12 border-2 border-border bg-card p-6 shadow-hard sm:p-8">
          <h2 className={SECTION_TITLE}>Read next</h2>{" "}
          <Neighbours
            label={center ? "The service centers before and after this one" : "The field offices before and after this one"}
            list={USCIS_OFFICES.filter((o) => isCenter(o) === center).map((o) => ({ href: `${INDEX}/${o.slug}`, name: center ? o.name : `${o.name}, ${o.state}` }))}
            href={`${INDEX}/${office.slug}`}
            className="mt-2"
          />{" "}
          {neighbours.length > 0 ? (
            <p className="mt-4 text-base">
              <span className="text-muted-foreground">{center ? "The other centers:" : `Also in ${office.state}:`}</span>{" "}
              {neighbours.map((o, i) => (
                <span key={o.code}>
                  {i > 0 ? ", " : ""}
                  <IntentLink href={`${INDEX}/${o.slug}`} className="link">
                    {o.name}
                  </IntentLink>
                </span>
              ))}
            </p>
          ) : null}{" "}
          <ul className="mt-4 space-y-2">
            {center ? (
              <>
                <li>
                  <IntentLink href={centerHref(office.code)!} className="link inline-flex min-h-11 items-center">
                    <KeepWhole>{`${office.name} processing times, every form`}</KeepWhole>
                  </IntentLink>
                </li>{" "}
              </>
            ) : null}
            <li>
              <IntentLink href={INDEX} className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"The I-485 at every USCIS field office and service center"}</KeepWhole>
              </IntentLink>
            </li>{" "}
            <li>
              <IntentLink href="/uscis-processing-times/i-485#still-waiting" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"When will the I-485s filed the month you did be decided?"}</KeepWhole>
              </IntentLink>
            </li>{" "}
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
            {/* The office's cases come from every receipt block, so its block months are the I-485's (N27 B.3). */}
            <li>
              <IntentLink href="/uscis-receipt-blocks#reached-title" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Which receipt month USCIS has reached for the I-485"}</KeepWhole>
              </IntentLink>
            </li>{" "}
            <li>
              <IntentLink href="/visa-bulletin" className="link inline-flex min-h-11 items-center">
                Whether your priority date is current this month
              </IntentLink>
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
