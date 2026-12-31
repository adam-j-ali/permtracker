/**
 * One USCIS form's processing time: the median months USCIS took to decide
 * it each quarter, line by line, beside how many it took in, decided and had
 * waiting, and the FY2016 to FY2024 medians USCIS published once.
 *
 * It answers the search people make for their own form ("i-485 processing
 * time") with USCIS's own quarterly figures, which nothing else on the
 * internet charts quarter by quarter. Every number is USCIS's; nothing is
 * modelled. Which forms get a page, and how renamed rows join, is
 * `src/lib/uscisForms.ts`.
 */

import { UpdatesHere } from "@/components/updates/UpdatesHere";
import { hasStepTimes, measureName, SampleStepTimes } from "@/components/uscis/SampleStepTimes";
import { getI140Snapshot } from "@/lib/db/uscisI140";
import { pendingI140s } from "@/lib/uscisI140Shape";
import { PhonePart } from "@/components/ui/phone-part";
import { formFacts } from "@/lib/uscisFormFacts";
import { searchOn } from "@/lib/search/switch";
import { LinePicture } from "@/components/tools/LinePicture";
import type { Metadata } from "next";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { GavelIcon, HourglassMediumIcon, SealCheckIcon, TrayIcon, UsersIcon } from "@phosphor-icons/react/ssr";

import { ReportedI140 } from "@/components/community/ReportedI140";
import { BarRows, QuarterlyEmpty, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { MonthlyDecisionBars } from "@/components/data/MonthlyDecisionBars";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { CrumbData } from "@/components/seo/CrumbData";
import { HowSoon } from "@/components/community/HowSoon";
import { getNewestReportedSteps, stepsOfForm } from "@/lib/db/communityReports";
import { getAsylumFigures, getCenterSummaries, getFamilySummary, getReportedSummary, getStepChoices, getStepPlaces, howSoonHeld } from "@/lib/db/reportedSummary";
import { STEP_PLACES_ID, StepPlacesSection } from "@/components/community/StepPlacesSection";
import { packStepPlaces } from "@/lib/stepPlaces";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FAMILY_FORMS, FORM_SIDE, FORM_STEPS, placeStepsOf } from "@/lib/formSteps";
import { howSoonFigure, withinRows } from "@/lib/reportedSummary";
import { getStepMarks } from "@/lib/db/stepMarks";
import { ReportedStepRows } from "@/components/community/ReportedStepRows";
import { searchRows } from "@/lib/search/rowsHref";
import { StepFigures, WaitingSteps } from "@/components/community/StepFigures";
import { waitingLine } from "@/lib/stepStages";
import type { ReportedSummary } from "@/lib/reportedSummary";

/** The step that answers "how soon do people get it?" on each form's page, and what it brings, as a reader calls it. */
const SOON_STEP: Partial<Record<string, { step: string; title: string }>> = {
  "I-131": { step: "i485-ap", title: "How soon do people get advance parole?" },
  "I-765": { step: "i485-ead", title: "How soon do people get the work permit?" },
  "I-485": { step: "i485-gc", title: "How soon do people get the green card?" },
  "I-140": { step: "i140-regular", title: "How soon is an I-140 decided without premium?" },
  "I-129": { step: "h1b-regular", title: "How soon is an H-1B approved without premium?" },
  "I-130": { step: "i130", title: "How soon do people get the I-130 approved?" },
};

/** The reported step for a form filed without premium processing, and how its filers are named. */
const REGULAR_STEP: Partial<Record<string, { step: string; who: string }>> = {
  "I-140": { step: "i140-regular", who: "a PERM-based EB-2 or EB-3 I-140" },
  "I-129": { step: "h1b-regular", who: "an H-1B petition" },
};

import { getFormEditions } from "@/lib/db/formEditions";
import { POSTED_DECIDED_ID, POSTED_DECIDED_TITLE } from "@/components/uscis/PostedDecided";
import { getPostedDecided } from "@/lib/db/postedDecided";
import { getPostedHistory, getPostedPair, getPostedReadings, getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { getEb5Receipts, getHumanitarianPetitions, getSijTiming, getWaiverApplications } from "@/lib/db/uscisFigures";
import { Eb5Figures } from "@/components/uscis/Eb5Figures";
import { Eb5Investment } from "@/components/uscis/Eb5Investment";
import { isWaiverForm, WaiverFigures, waiverWaiting } from "@/components/uscis/WaiverFigures";
import { PetitionsByYear, SijWaits } from "@/components/uscis/HumanitarianFigures";
import { decisionTrend, deniedShare, everyMonth, leadLine, recentMonths } from "@/lib/uscisMonthly";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { CsvLink } from "@/components/ui/csv-link";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { WorkPermitCategories } from "@/components/uscis/WorkPermitCategories";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { toCsv } from "@/lib/lists/csv";
import { MONTH_NAMES, shortDate, monthWords } from "@convex/lib/months";
import { YEARS_ID, YearsOfCases } from "@/components/uscis/YearsOfCases";
import { hasLongView, yearsAnswer, yearsTitle } from "@/lib/uscisYears";
import { getHistoricalMedians, getI130Offices, getN400Offices, getNetBacklog, getOptQuarters, getPendingWorkPermitDays, getI765Categories, getI130Where, getOfficesByPending, getUscisFormRows, getUscisFormYears, isOfficeRankedForm, type HistoricalMedians } from "@/lib/db/uscisQuarterly";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDays, formatInt, formatPercent, formatShare, formatShareOf } from "@/lib/format";
import { FORM_LIST_ID, FormTimelines } from "@/components/community/FormTimelines";
import { ShareFormDates } from "@/components/community/ShareFormDates";
import { TpsCountryWaits } from "@/components/community/TpsCountryWaits";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { getI140ProcessingTime, PROCESSING_TIMES_AS_OF, PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { easternDay } from "@/lib/time";
import {
  FORM_PAGES,
  approvedShare,
  formPage,
  formTotals,
  lineSeries,
  halfSooner,
  medianSentence,
  REVIEW_SINCE,
  quarterSlots,
  slotShort,
  type FormPage,
  type LinePoint,
  type Slot,
} from "@/lib/uscisForms";
import { changeWords, i140ReadIsNewer, isCurrent, postedByCategory, waitPapers, yearChange, type PostedCategory, h1bTimes, h4EadTimes, leadRowsWords } from "@/lib/uscisPosted";
import { keyRow, officeMove, officeTimes, postedAtCenters, postedAtOffices, postedCategoryWords, postedLead, postedSpan, type PostedAtOffice } from "@/lib/postedOffices";
import { postedChoices, postedLine, startRow } from "@/lib/postedHistory";
import { PostedHistoryPicker } from "@/components/uscis/PostedHistoryPicker";
import { PostedLineFigure } from "@/components/uscis/PostedLineFigure";
import { WaitAnswers } from "@/components/uscis/WaitAnswers";
import { QuarterFigures } from "@/components/uscis/QuarterFigures";
import { QuarterPickPanel } from "@/components/uscis/QuarterPickPanel";
import { StepPage } from "@/components/board/step/StepPage";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { packQuarters } from "@/lib/quarterPick";
import { PendingWorkPermits } from "@/components/uscis/PendingWorkPermits";
import { OptWorkPermits } from "@/components/uscis/OptWorkPermits";
import { LONG_WAIT_DAYS, OPT_SUBTYPE, i765CategoryName, optLede, optPostedLine, packOpt, packPendingDays, pendingTotals } from "@/lib/uscisLoads";
import { waitAnswers, waitFaqs, waitSection } from "@/lib/uscisWaits";
import { monthsLabel, monthsPhrase, quarterLabel, quarterMonths } from "@/lib/uscisQuarterlyShape";
import { FORM_FACES } from "@/lib/uscisFormFaces";
import { FormAnswer, type AnswerBar } from "@/components/uscis/FormAnswer";
import { H1bAnswer, h1bPicture } from "@/components/uscis/H1bAnswer";
import { approvalMoved, countMoved, medianMoved } from "@/lib/uscisTrends";
import { softFail } from "@/lib/softRead";
import { DecisionsOverTime } from "@/components/uscis/DecisionsOverTime";
import { daySpan, decisionsOver, decisionsReach, monthlyWords } from "@/lib/decisionsOverTime";
import { getFiledMonths, getFormDecisions, getFormPace, getMonthLines, getOpenOdds, getTwoWeeks, getWeeklyWaits } from "@/lib/db/uscisDecisions";
import { outlookSet, outlookView } from "@/lib/monthAhead";
import { bestLine, formOdds, OPEN_ODDS_PATH } from "@/lib/openOdds";
import { officeByCode, placeHref } from "@/lib/uscisOffices";
import { centerHref } from "@/lib/serviceCenters";
import { getPremiumSpeed, getSampleCenters, getSampleMonths, getSamplePremium, getSampleSteps } from "@/lib/db/uscisSample";
import { ServiceCenters } from "@/components/uscis/ServiceCenters";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import { premiumDatasetSchema } from "@/lib/premiumDataset";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { longWaits, monthProgress, monthReached, progressShare, type SampleMonthsDoc } from "@/lib/uscisSample";
import { LONG_WAITS_ID, longWaitsAnswer, longWaitsQuestion } from "@/components/uscis/LongWaits";
import { LongWaitsBySpan } from "@/components/uscis/LongWaitsBySpan";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { WEEK_AGAINST_LAST_ID, WeekAgainstLast, weekAnswer, weekQuestion } from "@/components/uscis/WeekAgainstLast";
import { WeeklyWaits } from "@/components/uscis/WeeklyWaits";
import { WEEKLY_WAITS_ID, waitsOf } from "@/lib/weeklyWaits";
import { paceOf } from "@/lib/formPace";
import { PaceNote } from "@/components/uscis/PaceNote";
import { answerThenDate } from "@/components/uscis/answerThenDate";
import { FiledMonthRecord } from "@/components/uscis/FiledMonthRecord";
import { MonthEmpties } from "@/components/uscis/MonthEmpties";
import { monthLinesOf } from "@/lib/monthLines";
import { receiptsCoverage } from "@/lib/uscisCoverage";
import { decidingLine, filedRecord, isFiledForm, NO_MONTH_FORECAST, paperMonths, waitMonth, WAITS_FROM_LINE } from "@/lib/filedMonths";
import { MoreText } from "@/components/data/MoreText";
import { PostedMoves, postedMovesAnswer, postedMovesLine, postedMovesQuestion } from "@/components/uscis/PostedMoves";
import { postedMoves } from "@/lib/postedMoves";
import { formMonthTitle, monthRowId } from "@/lib/uscisMonthShare";
import { monthHasRow, monthRowLine, SampleMonthProgress } from "@/components/uscis/SampleMonthProgress";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { UscisWatchForm } from "@/components/tools/UscisWatchForm";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { api } from "@convex/_generated/api";
import { isMonthForm } from "@convex/lib/monthAlerts";
import { formFollow } from "@/lib/monthFollow";
import { queryStatic } from "@/lib/convexStatic";
import { sampleMix } from "@/lib/uscisMonthShare";
import { TimelinePictureLink } from "@/components/tools/TimelinePictureLink";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import type { StepGroup } from "@/lib/reportedSummary";
import { getOfficialHeadlines } from "@/lib/db/officialHeadlines";
import { StepAnswer } from "@/components/board/step/StepAnswer";
import { FormPicture } from "@/components/board/step/FormPicture";
import { K1ReportedWaits } from "@/components/consular/K1ReportedWaits";
import { FamilyParoleEnded, FAMILY_PAROLE_ANSWER, FAMILY_PAROLE_ID, FAMILY_PAROLE_QUESTION } from "@/components/uscis/FamilyParoleEnded";
import { I130Moved } from "@/components/uscis/I130Moved";
import { I130Offices } from "@/components/uscis/I130Offices";
import { ASYLUM_BY_OFFICE_ID, ASYLUM_BY_OFFICE_LABEL, AsylumByOffice } from "@/components/uscis/AsylumByOffice";
import { AsylumCourts } from "@/components/uscis/AsylumCourts";
import { AsylumOffices } from "@/components/uscis/AsylumOffices";
import { AsylumHistory, ASYLUM_HISTORY_ID, ASYLUM_HISTORY_LABEL, FearScreenings, FEAR_SCREENINGS_ID, FEAR_SCREENINGS_LABEL } from "@/components/uscis/AsylumHistory";
import { FearNational } from "@/components/uscis/FearNational";
import { getAnnualFearYears } from "@/lib/db/uscisAnnualReport";
import { ANNUAL_REPORT_DATASET } from "@/lib/uscisAnnualReport";
import { getAsylumMonths, getFearMonths, getI407Rows } from "@/lib/db/uscisRecords";
import { i407ByOffice } from "@/lib/uscisRecords";
import { I407Offices } from "@/components/uscis/I407Offices";
import { ASYLUM_INVITED_LABEL, ASYLUM_REPORTED_LABEL, AsylumReported } from "@/components/uscis/AsylumReported";
import { ASYLUM_REPORTED_ID } from "@/components/uscis/AsylumWaits";
import { openForms } from "@convex/lib/formTimeline";
import { ASYLUM_TIMELINES_OPEN } from "@convex/lib/asylumTimeline";
import { upperFirst } from "@convex/lib/format";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { I130_MOVED_ID, I130_MOVED_QUESTION, i130Move, i130MovedAnswer } from "@/lib/i130Moved";
import { I130CategoryNote, IR_F2A_ANCHOR, IR_F2A_FAQ, IrOrF2a } from "@/components/uscis/I130Categories";
import { FormFacts } from "@/components/uscis/FormFacts";
import { H1bPetitionFees } from "@/components/uscis/H1bPetitionFees";
import { PremiumSample } from "@/components/uscis/PremiumSample";
import { PremiumSpeedLine } from "@/components/uscis/PremiumSpeed";
import { I140Queue, i140QueueFaqs } from "@/components/uscis/I140Queue";
import { I140PremiumWorth } from "@/components/uscis/I140PremiumWorth";
import { FaqList } from "@/components/tools/FaqList";
import { FEE_SCHEDULE, isPremiumForm, PREMIUM_BUSINESS_DAYS } from "@convex/lib/perm";
import { longDate } from "@convex/lib/months";
import { CENTER_NUMBERS, withIoeNumbers } from "@convex/lib/receiptWords";
import { Spark } from "@/components/data/FigureVisual";
import { countTrend, sparkInk } from "@/lib/figureTrend";
import { GuidesFor } from "@/components/content/GuidesFor";
import { FLOORS } from "@/lib/floors";

// The workbook changes four times a year; the quarterly ingest's new quarter is
// picked up within a week, as on the hub.
export const revalidate = 604800;
export const dynamicParams = false;

export async function generateStaticParams() {
  return FORM_PAGES.map((p) => ({ form: p.slug }));
}

// Every form page answers how long and how many are waiting (the backlog people search for), and a form people report
// their own dates for says so in its title: the page holds both USCIS's median and theirs.
// A form USCIS gives no quarterly row has no backlog count: its page holds the posted time alone.
// The I-765 is searched as the EAD, so its title says both.
// Two forms are searched by other words than their number: an I-129 by H-1B, an I-90 by its case status.
// Every form few people know by number says in its title what it's for (FORM_FACES).
const OWN_TITLES: Partial<Record<string, { title: string; h1: string }>> = {
  "I-90": { title: "I-90 Processing Time and Case Status", h1: "I-90 processing time and case status" },
  "I-129": { title: "H-1B (I-129) Processing Time and Case Status", h1: "H-1B (I-129) processing time and case status" },
};
const titleOf = (p: FormPage) =>
  FORM_FACES[p.form]?.title
    ? `${p.form} Processing Time: ${FORM_FACES[p.form]!.title}`
    : OWN_TITLES[p.form]
    ? OWN_TITLES[p.form]!.title
    : p.form === "I-765"
    ? "I-765 (EAD) Processing Time and Backlog"
    : FORM_STEPS[p.form]
    ? `${p.form} Processing Time, Backlog and Real Cases`
    : p.postedOnly
      ? `${p.form} Processing Time`
      : `${p.form} Processing Time and Backlog`;
/** The forms whose page also holds USCIS's own report on that kind of case, said in the description. */
const REPORT_DESCRIPTIONS: Partial<Record<string, string>> = {
  "I-360": "How long the I-360 takes, how many VAWA and juvenile (SIJ) petitions USCIS approves each year, and how long juvenile ones wait.",
  "I-526": "How long the I-526 takes, and EB-5 petitions USCIS received by month, investment category and country of birth.",
  "I-526E": "How long the I-526E takes, and EB-5 petitions USCIS received by month, investment category and country of birth.",
  "I-601": "The time USCIS posts for the I-601 by office, and how many waiver applications it approves and denies.",
  "I-212": "The time USCIS posts for the I-212 by office, and how many I-212 applications it approves and denies.",
  "I-192": "USCIS posts no processing time for the I-192. How many applications it receives, approves, denies and has waiting each quarter.",
  "I-612": "The time USCIS posts for the I-612, and how many I-612 applications it approves and denies.",
  "I-914": "How long the I-914 takes, and how many T visa applications USCIS approves, denies and has waiting each year.",
  "I-918": "How long the I-918 takes, and how many U visa petitions USCIS approves, denies and has waiting each year.",
};
/** Forms USCIS's quarterly counts fold into another form's line (its all-forms file's footnotes), by the line's form. */
const COUNTED_IN: Partial<Record<string, string>> = { "I-600A": "I-600", "I-800A": "I-800", "N-600K": "N-600" };
const countedNote = (form: string) => {
  const host = COUNTED_IN[form];
  if (host) return { text: `USCIS's quarterly counts have no line of their own for the ${form}: it's counted together with the ${host}.`, href: `/uscis-processing-times/${host.toLowerCase()}`, link: `See the ${host} counts` };
  const inside = Object.keys(COUNTED_IN).find((f) => COUNTED_IN[f] === form);
  return inside ? { text: `USCIS's quarterly counts for the ${form} include the ${inside} too.`, href: `/uscis-processing-times/${inside.toLowerCase()}`, link: `The ${inside}` } : null;
};
const descriptionOf = (p: FormPage) =>
  REPORT_DESCRIPTIONS[p.form] ??
  (p.noTime
    ? `USCIS posts no processing time for the ${p.form}. How many are waiting, and how many it received and completed each quarter, from USCIS's quarterly data.`
    : FORM_STEPS[p.form]
    ? `How long the ${p.form} takes and how many are waiting: USCIS's median and backlog, and each step's days from thousands of reported cases.`
    : p.postedOnly
      ? `How long the ${p.form} takes: the time USCIS posts for it, office by office, within which it decided 8 cases in 10, and the day it posted it.`
      : `How long USCIS took to decide the ${p.form} each quarter (its median), with forms received, decided and waiting (the backlog), from USCIS's quarterly data.`);

/** What follows the posted figure in a description, the fullest that fits, for a form whose page holds more than its time. */
const REPORT_TAILS: Partial<Record<string, readonly string[]>> = {
  "I-360": ["VAWA and juvenile (SIJ) approvals each year."],
  "I-526": ["EB-5 petitions received, by category and country."],
  "I-526E": ["EB-5 petitions received, by category and country."],
  "I-601": ["How many it approves and denies."],
  "I-212": ["How many it approves and denies."],
  "I-612": ["How many it approves and denies."],
  "I-914": ["T visa approvals, denials and cases waiting, by year."],
  "I-918": ["U visa approvals, denials and cases waiting, by year."],
};
/** What a search result shows of a description, in characters. */
const DESCRIPTION_LIMIT = 155;
const withTail = (said: string, tails: readonly string[]) => {
  const tail = tails.find((t) => said.length + 1 + t.length <= DESCRIPTION_LIMIT);
  return tail ? `${said} ${tail}` : said;
};

/** The description a search result shows: the page's own figure where there is one, else what the page holds. */
async function describe(p: FormPage): Promise<string> {
  if (REPORT_DESCRIPTIONS[p.form] || p.postedOnly) {
    const doc = await getUscisPosted().catch(softFail("uscis-processing-times/[form]/page.describePosted", null));
    const current = doc && isCurrent(doc, easternDay()) ? doc : null;
    const said = current ? postedLead(p.form, postedAtOffices(current, [p.form]), current.published) : null;
    return said ? withTail(said, REPORT_TAILS[p.form] ?? ["Check your own receipt there too."]) : descriptionOf(p);
  }
  if (!p.lines[0]) return descriptionOf(p);
  if (p.form === "I-129") {
    // Titled for the H-1B, so described by the H-1B's own times.
    const h1b = h1bTimes(await getUscisPosted().catch(softFail("uscis-processing-times/[form]/page.describeH1b", null)), easternDay());
    if (h1b) {
      return withTail(`${h1b.sentence.slice(0, -1)} (${formatAsOf(h1b.published) ?? h1b.published}).`, [
        `Premium: ${PREMIUM_BUSINESS_DAYS["I-129"]} business days.`,
      ]);
    }
  }
  const rows = await getUscisFormRows(p.form).catch(softFail("uscis-processing-times/[form]/page.describe", []));
  if (p.noTime) {
    // No time to give: the newest quarter's count of the ones still waiting is the page's figure.
    const last = [...lineSeries(rows, p.lines[0], quarterSlots(rows))].reverse().find((x) => x.row?.pending != null)?.row;
    if (!last) return descriptionOf(p);
    return withTail(`${formatInt(last.pending!)} ${p.lines[0].inSentence} were waiting at USCIS (${quarterMonths(last.fy, last.quarter)}). It posts no processing time.`, [
      "How many it received and completed, every quarter.",
      "Every quarter's count.",
    ]);
  }
  const now = [...lineSeries(rows, p.lines[0], quarterSlots(rows))].reverse().find((x) => x.row?.medianMonths != null)?.row;
  if (!now || now.medianMonths === null) return descriptionOf(p);
  const said = p.lines[0].review
    ? medianSentence(p.lines[0], monthsPhrase(now.medianMonths), quarterMonths(now.fy, now.quarter))
    : `USCIS decided half its ${p.lines[0].inSentence} within ${monthsPhrase(now.medianMonths)} (${quarterMonths(now.fy, now.quarter)})${now.pending === null ? "" : `, with ${formatInt(now.pending)} waiting`}.`;
  return withTail(said, ["Every quarter, each office's posted time, and a check of your own receipt.", "Every quarter, and a check of your own receipt."]);
}

export async function generateMetadata({ params }: { params: Promise<{ form: string }> }): Promise<Metadata> {
  const page = formPage((await params).form);
  if (!page) notFound();
  const description = await describe(page);
  const path = `/uscis-processing-times/${page.slug}`;
  // Its own picture is the opengraph-image beside this page.
  return {
    title: titleOf(page),
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBaseNoImage, title: `${titleOf(page)} | PERM Tracker`, description, url: path },
  };
}

/**
 * USCIS's posted figure for each category, as bar rows. Where several offices post one category the bar is the
 * slowest office and the figure is the range, so a row never reads quicker than the reader's own office may be.
 */
function postedRows(categories: readonly PostedCategory[]): BarRow[] {
  return categories.map((c) => {
    const asked = c.requestDate ? formatAsOf(c.requestDate) : null;
    return {
      key: c.subtype,
      label: c.label,
      sub:
        c.offices > 1
          ? `The quickest and the slowest of ${c.offices} offices`
          : asked
            ? `USCIS takes a question about a case it received before ${asked}`
            : undefined,
      value: c.max,
      nullText: c.note ?? "No figure posted",
      text: postedCategoryWords(c),
    };
  });
}

/** Up to this many offices posting one category are drawn office by office; more get one range bar and a list. */
const OFFICE_BARS = 4;

/**
 * A form with no quarterly median, office by office: the posted figure is its whole answer, so each office's figure is
 * its own bar, in USCIS's words, with the receipt date a question may be asked about. A category posted at many offices
 * (the N-600K at 90 field offices) is one bar from the quickest to the slowest, and every office goes in a list under it.
 */
function officeRows(rows: readonly PostedAtOffice[]): { bars: BarRow[]; lists: { key: string; label: string; offices: PostedAtOffice[] }[] } {
  const groups = new Map<string, PostedAtOffice[]>();
  for (const r of rows) {
    const key = `${r.form}|${r.subtype}`;
    const held = groups.get(key);
    if (held) held.push(r);
    else groups.set(key, [r]);
  }
  const bars: BarRow[] = [];
  const lists: { key: string; label: string; offices: PostedAtOffice[] }[] = [];
  for (const [key, group] of groups) {
    const head = group[0]!;
    if (group.length <= OFFICE_BARS) {
      for (const r of group) {
        const asked = r.requestDate ? formatAsOf(r.requestDate) : null;
        bars.push({
          key: `${key}|${r.office}`,
          label: keepWhole(r.label),
          sub: asked ? `${r.office}. USCIS takes a question about a case it received before ${asked}` : r.office,
          value: r.months,
          nullText: r.text ?? "No figure posted",
          text: r.months === null ? "" : (r.text ?? monthsPhrase(r.months)),
        });
      }
      continue;
    }
    const span = postedSpan(group);
    bars.push({
      key,
      label: keepWhole(head.label),
      sub: `The quickest and the slowest of ${group.length} offices, each listed below`,
      value: span?.slowest ?? null,
      nullText: "No figure posted",
      text: span?.text ?? "",
    });
    lists.push({
      key,
      label: head.label,
      offices: [...group].sort((a, b) => (a.months ?? Infinity) - (b.months ?? Infinity) || a.office.localeCompare(b.office)),
    });
  }
  return { bars, lists };
}

/**
 * The I-140 rows from the figures read by hand on USCIS's page, for when USCIS has posted again and the daily copies
 * haven't caught up (i140ReadIsNewer). Service Center Operations only, with no question date: that comes back with
 * the next copy.
 */
function readI140Rows(): BarRow[] {
  return (["EB-1", "EB-2", "EB-2-NIW", "EB-3"] as const)
    .flatMap((c) => getI140ProcessingTime(c)?.subtypes ?? [])
    .map((s) => ({
      key: s.code,
      label: `${s.label} (${s.code})`,
      sub: undefined,
      value: s.months80,
      nullText: "No figure posted",
      text: monthsPhrase(s.months80),
    }));
}

/** A column's own view: that quarter in "Pick a quarter", or nothing where the picker doesn't hold it. */
type QuarterHref = (slot: Slot) => string | undefined;

const FIGURE_TH = "px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold";

function medianColumns(points: readonly LinePoint[], hrefFor: QuarterHref): Column[] {
  const last = points.length - 1;
  return points.map((p, i) => {
    const m = p.row?.medianMonths ?? null;
    const when = quarterLabel(p.slot.fy, p.slot.quarter);
    if (p.slot.gap) return { key: slotShort(p.slot), value: 0, gap: true, label: when, tip: `${when}\nNo copy of USCIS's workbook for this quarter is held` };
    if (m === null) return { key: slotShort(p.slot), value: 0, gap: true, label: when, tip: `${when}\nUSCIS printed no median for it` };
    return {
      key: slotShort(p.slot),
      value: m,
      label: when,
      href: hrefFor(p.slot),
      now: i === last,
      top: monthsLabel(m),
      tip: [when, `Median ${monthsPhrase(m)}`, p.row?.completed != null ? `${formatInt(p.row.completed)} decided` : null]
        .filter(Boolean)
        .join("\n"),
    };
  });
}

function countColumns(slots: readonly { slot: Slot; value: number | null }[], noun: string, hrefFor: QuarterHref): Column[] {
  const last = slots.length - 1;
  return slots.map(({ slot, value }, i) => {
    const when = quarterLabel(slot.fy, slot.quarter);
    if (slot.gap || value === null) {
      return { key: slotShort(slot), value: 0, gap: true, label: when, tip: `${when}\n${slot.gap ? "No copy of USCIS's workbook for this quarter is held" : "USCIS withheld a count"}` };
    }
    return { key: slotShort(slot), value, label: when, href: hrefFor(slot), now: i === last, tip: `${when}\n${formatInt(value)} ${noun}` };
  });
}

function factsheetColumns(h: HistoricalMedians, basis: string): Column[] | null {
  const row = h.rows.find((r) => r.basis === basis);
  if (!row) return null;
  const last = h.years.length - 1;
  return h.years.map((fy, i) => ({
    key: `FY${fy}`,
    value: row.months[i] ?? 0,
    label: `FY${fy}`,
    top: monthsLabel(row.months[i] ?? null),
    tip: `FY${fy}${i === last ? " (October to January only)" : ""}\nMedian ${monthsPhrase(row.months[i] ?? 0)}`,
    partial: i === last,
  }));
}

/**
 * A line's medians on one row: the whole fiscal years USCIS's factsheet covers before the first quarter held, then the
 * quarters. Empty periods at the front are left out, so the row starts at the first figure there is.
 */
function yearsThenQuarters(years: readonly Column[], quarters: readonly Column[], from: Slot): Column[] {
  const before = years.filter((c) => c.value > 0 && !c.partial && Number(c.key.slice(2)) < from.fy).map((c): Column => ({ ...c, tone: "blue" }));
  const start = quarters.findIndex((c) => !c.gap);
  return [...before, ...quarters.slice(Math.max(0, start)).map((c): Column => ({ ...c, tone: "green" }))];
}

const monthsOf = (slot: Slot) => quarterMonths(slot.fy, slot.quarter);

/** The month a fiscal quarter ends in: FY2026 Q4 is "September 2026". */
const quarterEnd = (slot: Slot) => `${MONTH_NAMES[[11, 2, 5, 8][slot.quarter - 1]!]} ${slot.quarter === 1 ? slot.fy - 1 : slot.fy}`;

const monthCount = (n: number | null) => (n === null ? "Not given" : formatInt(n));

/**
 * The page, and the same page marked at one receipt month when a shared link names it (the [month] route,
 * /uscis-processing-times/i-765/2026-04): that month's row in our sample's section is marked, its figures linked from the first screen.
 */
/** The forms whose step has a headline answer (src/lib/db/officialHeadlines.ts), drawn under the lead. */
const ANSWER_STEP: Partial<Record<string, StepGroup>> = { "I-140": "i140", "I-485": "i485", "I-129": "h1b" };

/** Where the median a page leads with is one kind of case, the posted times of that kind alone sit beside it (USCIS's own names). */
const POSTED_BESIDE: Partial<Record<string, RegExp>> = { "I-130": /^U\.S\. citizen filing for a spouse/, "I-485": /^Employment-based/ };

/** The forms whose receipt box starts below a phone's first screen, so a button above the figures jumps to it. */
const RECEIPT_JUMP = new Set(["I-140", "I-485", "I-129", "I-90"]);

/** A form's backlog lines in one sentence: a form with several lines names each by what sets it apart (its title's own brackets). */
function backlogWords(rows: readonly { title: string; value: number | null }[]): string {
  if (rows.length === 1) return formatInt(rows[0]!.value!);
  const part = (title: string) => (title.endsWith(")") && title.includes("(") ? title.slice(title.indexOf("(") + 1, -1) : title);
  return rows.map((r) => `${formatInt(r.value!)} (${part(r.title)})`).join(", ");
}

/**
 * A month's count against the month before, and its run of months as a line. The run stops at the first month the agency
 * gave no figure for, so no line or difference is drawn across a break.
 */
function monthFigure(rows: ReturnType<typeof recentMonths>, of: (p: NonNullable<ReturnType<typeof recentMonths>[number]["point"]>) => number | null, upIs: "bad" | "info", label: string, ink?: string) {
  const run: { v: number; month: string }[] = [];
  for (const r of rows) {
    const v = r.point ? of(r.point) : null;
    if (v === null) break;
    run.push({ v, month: r.month });
  }
  if (run.length < 2) return {};
  const trend = countTrend(run[0]!.v, run[1]!.v, "the month before", upIs);
  const oldestFirst = [...run].reverse();
  return {
    trend,
    visual: <Spark values={oldestFirst.map((h) => h.v)} label={label} tips={oldestFirst.map((h) => `${monthWords(h.month)}\n${formatInt(h.v)}`)} className={ink ?? sparkInk(trend.tone)} />,
  };
}

/** A count over the last eight quarters held, each point reading out its quarter. */
function quarterLine(totals: Parameters<typeof countMoved>[0], of: (t: Parameters<typeof countMoved>[0][number]) => number | null | undefined, label: string, tone?: "good" | "bad" | "info" | "neutral") {
  const held = totals.flatMap((t) => {
    const v = t.slot.gap ? null : of(t);
    return v == null ? [] : [{ v, tip: `${slotShort(t.slot)}\n${formatInt(v)}` }];
  }).slice(-8);
  return <Spark values={held.map((h) => h.v)} label={label} tips={held.map((h) => h.tip)} className={sparkInk(tone)} />;
}

/** A part a computer opens from its title; with `shut` off it stands open there. A phone reads it open either way. */
function ShutOnWide({ shut, title, line, children }: { shut: boolean; title: string; line: string; children: React.ReactNode }) {
  return shut ? (
    <PhonePart shutOn="wide" title={title} line={line}>
      {children}
    </PhonePart>
  ) : (
    children
  );
}

export default async function UscisFormPage({ params }: { params: Promise<{ form: string; month?: string }> }) {
  const { form, month: marked } = await params;
  const page = formPage(form);
  if (!page) notFound();
  const path = `/uscis-processing-times/${page.slug}`;
  const waiverForm = isWaiverForm(page.form) ? page.form : null;
  const eb5Form = page.form === "I-526" || page.form === "I-526E" ? page.form : null;
  const [rows, history, posted, monthly, summary, sample, heads, monthAlertsOpen, busiest, premium, officeCounts, backlogRows, pendingRows, categoryRows, uFigures, tFigures, vawaFigures, sijFigures, sijTiming, waivers, eb5, optRows, optTimes, sampleSteps, formYears, i407Rows] = await Promise.all([
    // A form USCIS gives no quarterly row reads neither quarterly table: there's nothing of it there.
    page.postedOnly ? Promise.resolve([] as Awaited<ReturnType<typeof getUscisFormRows>>) : getUscisFormRows(page.form),
    page.postedOnly
      ? Promise.resolve(null)
      : getHistoricalMedians().catch(softFail("uscis-processing-times/[form]/page.getHistoricalMedians", null)),
    // Throws on a failed read, like the rows: the page keeps its last good render for the week.
    getUscisPosted(),
    // USCIS's monthly report to Congress, for the six forms it covers. A failed read loses only its section.
    getUscisMonthly().catch(softFail("uscis-processing-times/[form]/page.getUscisMonthly", null)),
    // People's own reports, every source, for the forms they report. A failed read loses only its section.
    FORM_STEPS[page.form] || FORM_SIDE[page.form]
      ? (FAMILY_FORMS.has(page.form) ? getFamilySummary() : getReportedSummary()).catch(
          softFail<ReportedSummary | null>("uscis-processing-times/[form]/page.summary", null),
        )
      : Promise.resolve(null),
    // Our USCIS sample's share approved by receipt month. A failed read loses only its section.
    page.noSample ? null : getSampleMonths().catch(softFail<SampleMonthsDoc | null>("uscis-processing-times/[form]/page.sample", null)),
    // The answer under the lead, for the forms a step headline exists for: the homepage's road reads the same.
    ANSWER_STEP[page.form]
      ? getOfficialHeadlines([ANSWER_STEP[page.form]!]).catch(softFail("uscis-processing-times/[form]/page.headline", {} as Awaited<ReturnType<typeof getOfficialHeadlines>>))
      : Promise.resolve({} as Awaited<ReturnType<typeof getOfficialHeadlines>>),
    // Whether a filing month can be followed by email yet (FILING_MONTH_ALERTS_OPEN): closed when it can't be read, as
    // the sign-up refuses while the switch is off.
    isMonthForm(page.form)
      ? queryStatic(api.monthAlerts.isOpen, {}, revalidate).catch(softFail("uscis-processing-times/[form]/page.monthAlertsOpen", false))
      : Promise.resolve(false),
    // The field offices busiest first, for a form USCIS posts a time for at every field office: the posted line opens
    // on the busiest. A failed read opens it on the first office USCIS lists instead.
    isOfficeRankedForm(page.form)
      ? getOfficesByPending(page.form).catch(softFail<string[]>("uscis-processing-times/[form]/page.busiest", []))
      : Promise.resolve([] as string[]),
    // The premium figures, for the page's structured data (the section reads the same cached doc). A failed read
    // loses only the Dataset node.
    isPremiumForm(page.form)
      ? getSamplePremium().catch(softFail<PremiumClocksDoc | null>("uscis-processing-times/[form]/page.premium", null))
      : Promise.resolve(null),
    // The I-130 and the N-400 at each office: the two forms here USCIS counts office by office.
    page.form === "I-130"
      ? getI130Offices().catch(softFail("uscis-processing-times/[form]/page.i130Offices", null))
      : page.form === "N-400"
        ? getN400Offices().catch(softFail("uscis-processing-times/[form]/page.n400Offices", null))
        : Promise.resolve(null),
    // USCIS's own count of cases past its target time, and the I-765's pending files by days waited. A failed read loses only its line or section.
    page.postedOnly ? Promise.resolve([]) : getNetBacklog().catch(softFail("uscis-processing-times/[form]/page.getNetBacklog", [])),
    page.form === "I-765" ? getPendingWorkPermitDays().catch(softFail("uscis-processing-times/[form]/page.getPendingWorkPermitDays", [])) : Promise.resolve([]),
    page.form === "I-765" ? getI765Categories().catch(softFail("uscis-processing-times/[form]/page.getI765Categories", [])) : Promise.resolve([]),
    // USCIS's own reports on U, T, VAWA and juvenile petitions. A failed read loses only its part.
    page.form === "I-918" ? getHumanitarianPetitions("u_visa").catch(softFail("uscis-processing-times/[form]/page.uVisa", null)) : null,
    page.form === "I-914" ? getHumanitarianPetitions("t_visa").catch(softFail("uscis-processing-times/[form]/page.tVisa", null)) : null,
    page.form === "I-360" ? getHumanitarianPetitions("vawa").catch(softFail("uscis-processing-times/[form]/page.vawa", null)) : null,
    page.form === "I-360" ? getHumanitarianPetitions("sij").catch(softFail("uscis-processing-times/[form]/page.sij", null)) : null,
    page.form === "I-360" ? getSijTiming().catch(softFail("uscis-processing-times/[form]/page.sijTiming", null)) : null,
    waiverForm ? getWaiverApplications().catch(softFail("uscis-processing-times/[form]/page.waivers", null)) : null,
    eb5Form ? getEb5Receipts(eb5Form).catch(softFail("uscis-processing-times/[form]/page.eb5", null)) : null,
    // OPT on the I-765 page: USCIS's counts by quarter, and its posted time at every office that has posted one.
    page.form === "I-765" ? getOptQuarters().catch(softFail("uscis-processing-times/[form]/page.opt", [])) : [],
    page.form === "I-765" ? getPostedReadings("I-765", OPT_SUBTYPE).catch(softFail("uscis-processing-times/[form]/page.optTimes", null)) : null,
    // How long each step takes in the receipts our sample watches, on the forms the timelines page draws them for.
    getSampleSteps().catch(softFail("uscis-processing-times/[form]/page.sampleSteps", null)),
    // Every whole fiscal year held for the form. A failed read loses only its section.
    page.postedOnly ? null : getUscisFormYears(page.form).catch(softFail("uscis-processing-times/[form]/page.formYears", null)),
    page.form === "I-407" ? getI407Rows().catch(softFail("uscis-processing-times/[form]/page.i407", [])) : [],
  ]);
  const i407 = i407ByOffice(i407Rows);
  const longView = formYears && hasLongView(formYears) ? formYears : null;
  const yearsFaq = longView ? yearsAnswer(longView, `${page.form}s`, "USCIS") : null;
  const newestBacklog = backlogRows.at(-1)?.asOf;
  const owed = backlogRows.filter((r) => r.asOf === newestBacklog && r.measure === "net_backlog" && r.form === page.form && r.value !== null);
  const pending = packPendingDays(pendingRows);
  const pendingNow = pending.at(-1);
  const optQuarters = packOpt(optRows);
  const optNow = optQuarters.at(-1);
  // The category with the most waiting answers for the closed section.
  const topCategory = categoryRows[0];
  const categoryLine = topCategory && topCategory.pending !== null ? `${formatInt(topCategory.pending)} are waiting in the largest category: ${i765CategoryName(topCategory.code, topCategory.description)}.` : "USCIS's counts for each eligibility category.";
  const optLine = optTimes ? optPostedLine(optTimes.readings) : null;
  const firstCards = pendingNow ? pendingTotals(pendingNow.series["initial-all"]!) : null;
  const premiumDataset = premium && isPremiumForm(page.form) ? premiumDatasetSchema(SITE_URL, premium, page.form, path) : null;
  const answerStep = ANSWER_STEP[page.form];
  // A closed part's line holds its answer: the wait for the decision or the approval, else no line.
  const stepFigures = sampleSteps?.figures.filter((f) => f.form === page.form && f.office === null && f.median !== null) ?? [];
  const stepKey = ["decided", "approved"].flatMap((to) => ["biometrics", "received"].flatMap((from) => stepFigures.filter((f) => f.from === from && f.to === to)))[0];
  const stepLine = stepKey ? `${measureName(stepKey)}: half within ${formatDays(stepKey.median!)}.` : undefined;
  const isI130 = page.form === "I-130";
  // The queue by category and when premium is worth paying for, once a calculator page of their own.
  const isI140 = page.form === "I-140";
  // For someone with no receipt number: the months this form can be followed for, those USCIS hasn't reached.
  const follow = monthAlertsOpen && sample ? formFollow(sample, page.form) : null;
  // The sample's section shows where it holds this form's cases in a month that has ended.
  const sampleShown = sample !== null && monthProgress(sample, page.form).length > 0;
  // Which filing month USCIS has reached, answered under the lead as well as in the sample's section below.
  const byMonth = sample ? monthReached(monthProgress(sample, page.form)) : null;
  const waitedLong = sample ? longWaits(sample, page.form) : null;
  const reportedSteps = (FORM_STEPS[page.form] ?? []).flatMap((id) => summary?.steps.find((st) => st.id === id) ?? []);
  const sideSteps = (FORM_SIDE[page.form] ?? []).flatMap((id) => summary?.side?.find((st) => st.id === id) ?? []);
  // A step too few people reported is named with its count, never left out.
  const drawnSteps = [...reportedSteps, ...sideSteps].filter((st) => st.median !== null);
  const thinSteps = [...reportedSteps, ...sideSteps].filter((st) => st.median === null);
  const month = leadLine(monthly, page.form);
  const monthRows = month && monthly ? recentMonths(monthly, month, 12) : [];
  const monthNow = monthRows[0]?.point ?? null;
  // How many are waiting, from the same report, under the lead. The I-485's step headline already says its own.
  const waitingNow =
    page.form !== "I-485" && monthNow?.pending != null && monthRows[0]
      ? { n: monthNow.pending, when: `End of ${monthWords(monthRows[0].month)}, the agency's figure` }
      : null;
  const monthWhat = page.form === "I-485" ? "employment-based I-485s" : `${page.form}s`;
  // The newest month's three counts against the month before it, each with its own run of months (monthFigure).
  const monthDecided = monthFigure(monthRows, (p) => (p.approved === null || p.denied === null ? null : p.approved + p.denied), "info", "Decided each month", "text-chart-blue");
  const monthPending = monthFigure(monthRows, (p) => p.pending, "bad", "Pending at each month's end");
  const monthOverSix = monthFigure(monthRows, (p) => p.pending_6mo, "bad", "Waiting over six months at each month's end");
  // The newest month against the year before: the first thing to check when decisions fall (the N-400, Nov 2026).
  const trend = month && monthly ? decisionTrend(monthly, month) : null;
  // A posting too old to stand for "now" is left out: the quarterly median carries the page on its own.
  const fresh = posted && isCurrent(posted, easternDay()) ? posted : null;
  // The I-140's newest figures, read by hand, when USCIS posted again after the copies stopped (Nov 19 and 20 2026).
  const i140Read = page.form === "I-140" && fresh !== null && i140ReadIsNewer(fresh);
  // The codes USCIS posts this form under: its own, and a supplement it posts as a form of its own.
  const postedForms = [page.form, ...(page.alsoPosted ?? [])];
  // A form with no quarterly median is answered by its posted time alone, office by office.
  const atOffices = page.postedOnly ? postedAtOffices(fresh, postedForms) : [];
  const byOffice = page.postedOnly ? officeRows(atOffices) : null;
  const categories = fresh
    ? i140Read
      ? readI140Rows()
      : byOffice
        ? byOffice.bars
        : postedRows(postedForms.flatMap((f) => postedByCategory(fresh, f)))
    : [];
  const officeLists = byOffice?.lists ?? [];
  // The pages of the centers, directorates and all field offices together that USCIS's newest posting names for this
  // form. Each field office has its own list under it (`officeLists`).
  const placesHere = [
    ...new Map(
      (posted?.newest ?? [])
        .filter((r) => r.form === page.form)
        .flatMap((r) => {
          const href = centerHref(r.office) ?? placeHref(r.office);
          return href && !officeByCode(r.office)?.state ? [[href, { href, name: r.officeLabel ?? r.office }] as const] : [];
        }),
    ).values(),
  ];
  const postedFirst = page.postedOnly && fresh ? postedLead(page.form, atOffices, fresh.published) : null;
  // The row most people on the I-765 and I-131 pages wait on while an I-485 is pending, answered first.
  const papers = waitPapers(fresh);
  const key = keyRow(page.form, papers?.ead ?? null, papers?.ap ?? null);
  // The I-765 page answers the H-4 spouse's work permit too, the other work permit people ask most about.
  const h4 = page.form === "I-765" ? h4EadTimes(posted, easternDay()) : null;
  // The H-1B and H-4 rows people ask about most, said first on the I-129 and I-539 pages.
  const askedRows = leadRowsWords(posted, easternDay(), page.form);
  // The I-129 page is titled and searched for the H-1B, and the form's median covers every kind of petition on it, so its
  // first screen leads with the H-1B's posted times. A shared month's page is about every I-129 filed that month.
  const h1b = page.form === "I-129" && !marked ? h1bTimes(posted, easternDay()) : null;
  // USCIS's posted time at every posting since the first, one row at a time: the rows the bars list, opening on the one
  // the page leads with. The hand-read I-140 figures are newer than any posting held, so no line is drawn beside them.
  const choices = fresh && !i140Read ? postedChoices(fresh, postedForms, busiest) : [];
  const start = startRow(choices, key ? { form: page.form, subtype: key.time.subtype, office: key.time.code } : null, page.lines[0]?.factsheet);
  // Every read below needs only the figures above, so they're asked together: read one after another, each waited
  // its turn on a busy copy of the site, about 25 of them on the I-485 page. A failed read loses only its own part.
  const ownForm = openForms().find((f) => f.form === page.form)?.id;
  const asylumShared = page.form === "I-589" && ASYLUM_TIMELINES_OPEN;
  const placeIds = placeStepsOf(page.form);
  const soon = SOON_STEP[page.form];
  const soonFigure = soon ? reportedSteps.find((st) => st.id === soon.step) : undefined;
  const [
    // The I-140 queue's own count, for its closed line: the same read the section makes.
    queue,
    // How many business days a premium I-140 takes, for its one line.
    premiumSpeed,
    // This week's approvals against last week's, from the same sample.
    weeks,
    // How long each week's approvals had waited: for the forms whose sample matches USCIS's own quarters.
    weeklyDoc,
    // Whether USCIS has stopped or slowed on this form, or just started again.
    paceDoc,
    // What became of each filing month, for the two forms asked about by it.
    filedDoc,
    // How each filing month empties out, week by week.
    monthLinesDoc,
    // The edition USCIS takes, from its list of form updates; without it, the one read by hand, with its own day.
    editions,
    // The same decisions over any time a reader picks, beside the week's comparison.
    overTime,
    openOdds,
    marks,
    h1bHistories,
    startPoints,
    // Whether the form's decisions page sets this posted time beside what became of each filing month.
    thenAndNow,
    // The I-140's Nebraska and Texas centers stopped posting times of their own: said with the day, from the postings
    // held for the EB-2 row (every employment category moved on the same days).
    movedOffices,
    // The I-140 at each service center, people's reports and our receipt checks.
    centerReports,
    centerChecks,
    // Asylum in immigration court, for the one form USCIS posts no time for.
    courtDoc,
    // The asylum offices' own record by year, on the I-589 page.
    asylumMonths,
    fearMonths,
    annualFear,
    // What people's shared asylum timelines add up to.
    asylumFigures,
    // The timelines of this form people shared on its own.
    formList,
    // This form's steps, place by place.
    stepPlaces,
    // Which way USCIS's newest posting moved this form's times. The hand-read I-140 figures aren't a posting we hold.
    postedPair,
    // Where the waiting I-130s are held, and the quarter they left the service centers.
    i130Where,
    stepChoices,
    // The cases behind those figures: the newest finished steps, as posted.
    newestSteps,
  ] = await Promise.all([
    page.form === "I-140" ? getI140Snapshot(86400).catch(softFail("uscis-processing-times/[form]/page.queueLine", null)) : null,
    page.form === "I-140" ? getPremiumSpeed().catch(softFail("uscis-processing-times/[form]/page.premiumSpeed", null)) : null,
    sample ? getTwoWeeks().catch(softFail("uscis-processing-times/[form]/page.weeks", null)) : null,
    getWeeklyWaits().catch(softFail("uscis-processing-times/[form]/page.waits", null)),
    getFormPace().catch(softFail("uscis-processing-times/[form]/page.pace", null)),
    isFiledForm(page.form) ? getFiledMonths().catch(softFail("uscis-processing-times/[form]/page.filed", null)) : null,
    sample ? getMonthLines().catch(softFail("uscis-processing-times/[form]/page.monthLines", null)) : null,
    getFormEditions().catch(softFail("uscis-processing-times/[form]/page.formEditions", null)),
    sample ? getFormDecisions(page.form).catch(softFail("uscis-processing-times/[form]/page.overTime", null)) : null,
    getOpenOdds().catch(softFail("uscis-processing-times/[form]/page.odds", null)),
    reportedSteps.length ? getStepMarks([...new Set(reportedSteps.map((r) => r.group))]) : [],
    h1b
      ? Promise.all(
          h1b.rows.map((r) =>
            r.office ? getPostedHistory(page.form, r.subtype, r.office).catch(softFail<[string, number][]>("uscis-processing-times/[form]/page.h1bHistory", [])) : [],
          ),
        )
      : [],
    start
      ? getPostedHistory(start.choice.form, start.choice.subtype, start.office).catch(
          softFail<[string, number][]>("uscis-processing-times/[form]/page.startHistory", []),
        )
      : [],
    isMonthForm(page.form) ? getPostedDecided(page.form).catch(softFail("uscis-processing-times/[form]/page.postedDecided", null)) : null,
    page.form === "I-140"
      ? getPostedReadings("I-140", "136A-E21")
          .then((r) => officeMove(officeTimes(r.readings, r.newest)))
          .catch(softFail("uscis-processing-times/[form]/page.movedOffices", null))
      : null,
    page.form === "I-140" ? getCenterSummaries().catch(softFail("uscis-processing-times/[form]/page.centers", null)) : null,
    page.form === "I-140" ? getSampleCenters().catch(softFail("uscis-processing-times/[form]/page.sampleCenters", null)) : null,
    page.form === "I-589" ? getEoirCourts().catch(softFail("uscis-processing-times/[form]/page.eoirCourts", null)) : null,
    page.form === "I-589" ? getAsylumMonths().catch(softFail("uscis-processing-times/[form]/page.asylumMonths", [])) : [],
    page.form === "I-589" ? getFearMonths().catch(softFail("uscis-processing-times/[form]/page.fearMonths", [])) : [],
    page.form === "I-589" ? getAnnualFearYears().catch(softFail("uscis-processing-times/[form]/page.annualFear", [])) : [],
    asylumShared ? getAsylumFigures().catch(softFail("uscis-processing-times/[form]/page.asylumFigures", null)) : null,
    ownForm ? queryStatic(api.communityTimelines.afterCard, { form: ownForm }, revalidate).catch(softFail("uscis-processing-times/[form]/page.formTimelines", null)) : null,
    placeIds.length ? getStepPlaces().catch(softFail("uscis-processing-times/[form]/page.stepPlaces", null)) : null,
    i140Read ? null : getPostedPair(page.form).catch(softFail("uscis-processing-times/[form]/page.postedPair", null)),
    page.form === "I-130" ? getI130Where().catch(softFail("uscis-processing-times/[form]/page.i130Where", [])) : null,
    soonFigure ? getStepChoices().catch(softFail("uscis-processing-times/step-choices", null)) : null,
    reportedSteps.length > 0 || sideSteps.length > 0
      ? getNewestReportedSteps(stepsOfForm(page.form), { family: FAMILY_FORMS.has(page.form) }).catch(softFail("uscis-processing-times/[form]/page.newestSteps", []))
      : [],
  ]);
  const soonHeld = soonFigure ? await howSoonHeld(soonFigure.id, stepChoices?.steps, FAMILY_FORMS.has(page.form) ? "family" : "employment") : undefined;
  const weekSaid = weekAnswer(weeks, page.form);
  const weeklyWaits = waitsOf(weeklyDoc, page.form);
  const pace = paceOf(paceDoc, page.form, easternDay());
  const filed = filedRecord(filedDoc, sample, page.form);
  const monthEmpties = sample ? monthLinesOf(monthLinesDoc, page.form) : null;
  const odds = formOdds(openOdds, page.form);
  const outlooks = outlookSet(openOdds, sample, page.form);
  const outlook = outlooks.all;
  // A row posted once has no line to draw.
  const startLine = fresh && start && startPoints.length > 1 ? postedLine(fresh, choices, start.choice, start.office, startPoints) : null;
  const keyHistory = key && start?.choice.subtype === key.time.subtype && start.office === key.time.code ? startPoints : [];
  const keyYear = yearChange(keyHistory);
  const moves = i140Read ? null : postedMoves(postedPair);
  const places = stepPlaces ? packStepPlaces(stepPlaces, placeIds, FAMILY_FORMS.has(page.form) ? "family" : "employment") : null;
  const i130Moved = i130Where ? i130Move(i130Where) : null;
  const movedNow = i130Moved?.quarters.at(-1);
  const movedLine = movedNow ? `${formatPercent(movedNow.field / movedNow.total, 0)} of waiting I-130s were at field offices on ${formatAsOf(movedNow.quarterEnd) ?? movedNow.quarterEnd}.` : undefined;
  // What someone who filed the marked month reads under its count: whether premium cases are in it, what people who
  // filed without premium reported, and where to work out their own day to ask.
  const regular = REGULAR_STEP[page.form];
  const regularFigure = regular ? reportedSteps.find((st) => st.id === regular.step) : undefined;
  const markedNote = marked ? (
    <>
      {isPremiumForm(page.form) ? <p>Premium cases are counted too.</p> : null}{" "}
      {regular && regularFigure && regularFigure.median !== null && regularFigure.windowDays ? (
        <p>
          <KeepWhole>{`People who filed ${regular.who} without premium reported a median of ${formatInt(regularFigure.median)} days, over ${formatInt(regularFigure.n)} cases that finished in the last ${regularFigure.windowDays > 200 ? 12 : 6} months. Self-reported.`}</KeepWhole>
        </p>
      ) : null}{" "}
      {isI130 ? <I130CategoryNote /> : null}{" "}
      {categories.length > 0 && posted ? (
        <p>
          <IntentLink href={`/tools/uscis-case-inquiry?form=${encodeURIComponent(page.form)}`} className="link inline-flex min-h-11 items-center font-bold">
            When you can ask USCIS about yours
          </IntentLink>
        </p>
      ) : null}
    </>
  ) : null;
  const slots = quarterSlots(rows);
  const totals = formTotals(rows, slots);
  const lines = page.lines
    .map((line) => ({ line, points: lineSeries(rows, line, slots) }))
    .filter((l) => l.points.length > 0);
  const lead = lines[0] ?? null;
  const leadNow = lead ? [...lead.points].reverse().find((p) => p.row?.medianMonths != null) ?? null : null;
  const counted = countedNote(page.form);
  const deciding = filed && decidingLine(filed);
  // The I-130's own month picker drives this one too; every other form's has its own.
  const empties = monthEmpties ? (
    <SearchParamsBoundary>
      <MonthEmpties lines={monthEmpties} outlooks={outlooks} opened={marked ?? null} picker={!filed} />
    </SearchParamsBoundary>
  ) : null;
  const yourMonth = filed ? (
    <section id="your-month" aria-labelledby="your-month-title" className="mt-10 scroll-mt-24">
      <h3 id="your-month-title" className="font-heading text-xl font-bold">
        What happened to the month you filed?
      </h3>{" "}
      {deciding ? (
        <p className="mt-2 max-w-3xl text-lg leading-relaxed">
          <KeepWhole>{deciding}</KeepWhole>
        </p>
      ) : null}{" "}
      <SearchParamsBoundary>
        <FiledMonthRecord
          opened={marked ?? null}
          record={{ form: filed.form, asOf: filed.asOf, to: filed.to, days: filed.days, months: filed.months }}
          usual={
            lead && leadNow?.row?.medianMonths != null
              ? { cases: lead.line.inSentence, months: leadNow.row.medianMonths, words: monthsPhrase(leadNow.row.medianMonths), when: quarterMonths(leadNow.slot.fy, leadNow.slot.quarter) }
              : null
          }
          posted={posted?.published ? { on: posted.published, cutoffs: posted.newest.flatMap((r) => (r.form === page.form && r.requestDate ? [r.requestDate] : [])) } : null}
        />
      </SearchParamsBoundary>{" "}
      {empties}{" "}
      <p className="mt-4 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{NO_MONTH_FORECAST[filed.form]}</KeepWhole>
      </p>{" "}
      {filed.waits.length > 0 ? (
        <>
          <h3 className="mt-10 font-heading text-xl font-bold">
            <KeepWhole>{`How long the ${filed.form}s approved each month had waited`}</KeepWhole>
          </h3>{" "}
          <ColumnChartClient
            className="mt-4 max-w-3xl"
            label={`Median days the ${filed.form}s approved each month had waited`}
            unit="days"
            first={waitMonth(filed.waits[0]![0], filed.to)}
            last={waitMonth(filed.waits[filed.waits.length - 1]![0], filed.to)}
            showMax={false}
            fitTops
            lastTop
            columns={filed.waits.map(([m, n, days]) => ({
              key: m,
              value: days,
              label: waitMonth(m, filed.to),
              top: formatInt(days),
              tip: `${waitMonth(m, filed.to)}\n${formatInt(days)} days, the middle of ${formatInt(n)} approvals`,
            }))}
          />{" "}
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">
            <KeepWhole>{`The median days from the day USCIS received a case to the approval's own day, in the cases we check. Received days come from the receipt numbers around a case, to within about ${filed.datedWithin} days. ${WAITS_FROM_LINE}`}</KeepWhole>
          </p>
        </>
      ) : null}
    </section>
  ) : null;
  const paperDoc = page.form === "I-129F" ? paperMonths(filedDoc) : null;
  const waitsPart = weeklyWaits ? (
    <section id={WEEKLY_WAITS_ID} aria-labelledby={`${WEEKLY_WAITS_ID}-title`} className="mt-10 scroll-mt-24">
      <SearchParamsBoundary>
        <WeeklyWaits waits={weeklyWaits} heading={sampleShown ? "h3" : "h2"} />{" "}
        {page.form === "I-821D" ? (
          <p className="mt-3">
            <IntentLink href="/daca#approvals" className="link inline-flex min-h-11 items-center font-bold">
              Which filing months these came from, and how your own week is doing
            </IntentLink>
          </p>
        ) : null}
      </SearchParamsBoundary>
    </section>
  ) : null;
  // The closed line of the approvals over any time: what the part opens on, the last three months.
  const lately = overTime ? decisionsOver(overTime, { kind: "last", months: 3 }) : null;
  const latest = lately?.daily ?? lately?.monthly;
  const overTimeLine = latest
    ? `${formatInt(latest.approved)} approved and ${formatInt(latest.denied)} denied, ${lately!.daily ? daySpan(lately!.daily) : monthlyWords(lately!.monthly!).when}.`
    : undefined;
  const sampleSection =
    sample && sampleShown ? (
      <PageSection foldOnPhone foldOnWide
        id="sample"
        title={`How far USCIS has got with ${page.form}s`}
        foldLine={byMonth ? `At least half of the ${withIoeNumbers(`${page.form}s`)} filed through ${monthWords(byMonth.reached.month)} are decided.${outlook ? " Pick your month to see when the rest are likely to be." : ""}` : "Each filing month's share decided, from our sample."}
      >
        <SampleMonthProgress
          doc={sample}
          form={page.form}
          share={{ slug: page.slug }}
          marked={marked ?? null}
          markedNote={markedNote}
          mix={sampleMix({ page, rows, posted, today: easternDay() })}
          coverage={receiptsCoverage(sample, page.form, totals)}
        />{" "}
        {yourMonth}{" "}
        {empties && !yourMonth ? (
          <section id="still-waiting" aria-labelledby="still-waiting-title" className="mt-10 scroll-mt-24">
            <h3 id="still-waiting-title" className="font-heading text-xl font-bold">
              {outlook ? "How many who filed when you did are waiting, and when will they be decided?" : "How many who filed when you did are still waiting?"}
            </h3>{" "}
            {empties}
          </section>
        ) : null}{" "}
        <FinePrint summary="Where this comes from" className="mt-3">
          <p>Our own large sample of USCIS receipts, beside USCIS&apos;s figures.</p>
        </FinePrint>{" "}
        <WeekAgainstLast doc={weeks} form={page.form} className="mt-10" />{" "}
        {waitsPart}{" "}
        {overTime && decisionsReach(overTime) ? (
          <PhonePart shutOn="wide" title={`${page.form} approvals and denials over any time`} line={overTimeLine}>
          <div className="sm:[&>section]:mt-4 sm:[&>section>h3]:sr-only">
          <section id="any-time" aria-labelledby="any-time-title" className="mt-10 scroll-mt-24">
            <h3 id="any-time-title" className="font-heading text-xl font-bold">
              <KeepWhole>{`${page.form} approvals and denials over any time`}</KeepWhole>
            </h3>{" "}
            <div className="mt-4">
              <SearchParamsBoundary>
                <DecisionsOverTime standing={overTime} param="decided" />
              </SearchParamsBoundary>
            </div>
          </section>
          </div>
          </PhonePart>
        ) : null}{" "}
        {isMonthForm(page.form) ? (
          <p className="mt-4 text-base">
            <IntentLink href={`/uscis-decisions/${page.slug}`} className="link inline-flex min-h-11 items-center font-bold">
              <KeepWhole>{`${page.form} approvals this month, and which filing months they came from`}</KeepWhole>
            </IntentLink>
          </p>
        ) : null}{" "}
        {odds ? (
          <p className="text-base">
            <IntentLink href={`${OPEN_ODDS_PATH}?form=${page.form}`} className="link inline-flex min-h-11 items-center font-bold">
              <KeepWhole>{`${bestLine(odds)}. See your own month`}</KeepWhole>
            </IntentLink>
          </p>
        ) : null}{" "}
        {sample && waitedLong ? (
          <PhonePart shutOn="wide" title={longWaitsQuestion(page.form, 12)} line={longWaitsAnswer(page.form, waitedLong)}>
          <div className="sm:[&>section]:mt-4 sm:[&>section>h3]:sr-only">
          <SearchParamsBoundary>
            <LongWaitsBySpan
              form={page.form}
              spans={{ 6: longWaits(sample, page.form, 6) ?? undefined, 12: waitedLong, 24: longWaits(sample, page.form, 24) ?? undefined }}
            />
          </SearchParamsBoundary>
          </div>
          </PhonePart>
        ) : null}{" "}
        {follow ? (
          <MonthFollowForm
            forms={[follow]}
            pageMonth={marked}
            source="uscis-form-page"
            className="mt-6 max-w-3xl border-2 border-border bg-card p-5"
          />
        ) : null}
      </PageSection>
    ) : paperDoc ? (
      <PageSection foldOnPhone id="sample" title={`How far USCIS has got with ${page.form}s`}>
        <SampleMonthProgress
          doc={paperDoc}
          form={page.form}
          paper={{
            source: `From our large sample of USCIS receipts, ${CENTER_NUMBERS} only, each counted at its newest status.`,
            how: `The status page shows the day USCIS received an I-129F only while it waits. Once it's decided, we take its day from the receipt numbers around it. Months with fewer than ${FLOORS.share.min} cases checked are left out.`,
          }}
        />{" "}
        {yourMonth}
      </PageSection>
    ) : null;
  const newest = [...totals].reverse().find((t) => !t.slot.gap && t.received !== null) ?? null;
  const asylumOffices =
    page.form === "I-589" && newest?.approved != null && newest.denied !== null && newest.completed !== null
      ? { quarter: quarterLabel(newest.slot.fy, newest.slot.quarter), granted: newest.approved, refused: newest.denied, completed: newest.completed }
      : null;
  const share = newest ? approvedShare(newest) : null;
  const gaps = slots.filter((s) => s.gap);
  const factsheet = history
    ? lines.flatMap(({ line }) => {
        const cols = line.factsheet ? factsheetColumns(history, line.factsheet) : null;
        return cols ? [{ line, cols }] : [];
      })
    : [];
  const others = FORM_PAGES.filter((p) => p.slug !== page.slug);
  // The first and last year of the longer history, for its closed line. A year with no median is held as 0.
  const firstLine = factsheet[0];
  const [fromYear, toYear] = [firstLine?.cols[0], firstLine?.cols.at(-1)];
  const historyLine =
    firstLine && fromYear?.value && toYear?.value
      ? `${factsheet.length > 1 ? `${firstLine.line.label}: ` : ""}${monthsPhrase(fromYear.value)} in ${fromYear.label}, ${monthsPhrase(toYear.value)} in ${toYear.label}.`
      : undefined;
  const first = slots[0];
  const last = slots[slots.length - 1];

  // People's reported cases, beside USCIS's figures or on their own when USCIS's quarterly file isn't loaded:
  // the reported figures never wait on the official read.
  // Where people read the reported figures, they can add their own (Dec 8 2026: a reader asked a group for regular
  // I-140 dates, and the page offered none), and on a form shared on its own whether or not anyone has yet.
  const reads = (page.form === "I-140" && summary !== null) || reportedSteps.some((st) => st.median !== null);
  const shareYours = reads || summary ? <ShareFormDates form={page.form} /> : null;
  const howSoon =
    soon && soonFigure && withinRows(soonFigure).length > 1 ? (
      <SearchParamsBoundary>
        <HowSoon
          step={soonFigure}
          basis={FAMILY_FORMS.has(page.form) ? "family" : "employment"}
          figure={howSoonFigure(soonFigure)}
          choices={stepChoices?.steps ?? null}
          held={soonHeld}
          today={stepChoices?.today ?? easternDay()}
        />
      </SearchParamsBoundary>
    ) : null;
  // A shared month's figures on the first screen, linked to its marked row below, or to the listed months when its own
  // row is older than them.
  const markedLine = marked && sampleSection && sample ? monthRowLine(sample, page.form, marked) : null;
  const markedAhead = marked && outlook ? outlookView(outlook, marked) : null;
  const markedListed = !!marked && !!sample && monthHasRow(sample, page.form, marked);
  // How soon people without premium had an I-140 decided, from the same figure as the block it links to, and only
  // where that block shows.
  const soonLine =
    page.form === "I-140" && howSoon && soonFigure && soonFigure.median !== null && soonFigure.windowDays
      ? `Without premium, half of EB-2 and EB-3 cases were decided in ${formatInt(soonFigure.median)} days or less, from ${formatInt(soonFigure.n)} people's own dates in the last ${soonFigure.windowDays > 200 ? 12 : 6} months.`
      : null;
  const stepRows = <ReportedStepRows rows={newestSteps} name={page.form} all={{ form: page.form }} />;
  const howSoonLine =
    soonFigure?.median != null ? `Half of ${formatInt(soonFigure.n)} cases took ${formatDays(soonFigure.median)} or less.` : undefined;
  // The reported part's line: a step other than the one "how soon" answers, where there is one.
  const said = drawnSteps.find((st) => st.id !== soon?.step) ?? drawnSteps[0];
  const saidLine = said?.median != null ? `${said.label}: a median of ${formatDays(said.median)}, from ${formatInt(said.n)} cases.` : undefined;
  const reported = (
    <>
      {/* The I-140 page's own reports hold the picker, under one heading: the same step isn't answered twice. */}
      {howSoon && !(page.form === "I-140" && summary) ? (
        <PageSection foldOnPhone foldOnWide id="how-soon" title={soon!.title} foldLine={howSoonLine}>
          {howSoon}
        </PageSection>
      ) : null}{" "}
      {page.form === "I-140" && summary ? (
        <ReportedI140
          foldOnPhone
          figures={summary.i140}
          steps={[...reportedSteps, ...sideSteps]}
          nameThin
          marks={marks}
          share={false}
          rows={stepRows}
          records={{
            asOf: summary.today,
            rowsLine: newestSteps.length
              ? `The newest ${formatInt(newestSteps.length)} reported steps, the latest finished ${shortDate(newestSteps[0]!.finished)}.`
              : undefined,
          }}
          soon={howSoon ? { title: soon!.title, body: howSoon } : undefined}
        />
      ) : reportedSteps.length > 0 || sideSteps.length > 0 ? (
        <PageSection
          id="reported"
          foldOnPhone
          foldOnWide
          title={`What people reported about their own ${page.form}s`}
          foldLine={saidLine}
        >
          {drawnSteps.length ? <StepFigures steps={drawnSteps} marks={marks} allHref="/green-card-timelines" /> : null}{" "}
          {page.form === "I-821" ? <TpsCountryWaits rows={summary?.tpsCountries} frames={summary?.tpsCountryFrames} /> : null}{" "}
          {stepRows}{" "}
          {thinSteps.length ? (
            <div className="mt-3">
              <WaitingSteps steps={thinSteps} open={drawnSteps.length === 0} summary={waitingLine(thinSteps.length, drawnSteps.length > 0)} />
            </div>
          ) : null}{" "}
          <FinePrint summary="How these are counted" className="mt-3">
            <p>
              {`${reportedSteps.length > 0 ? `From ${formatInt(summary!.headline.cases)} cases` : "From what"} people posted publicly or shared here, each person once, over the cases that finished each step in the last 6 months (12 when 6 hold too few). Self-reported, beside USCIS's own figures, never in place of them.`}
            </p>
          </FinePrint>{" "}
          {page.form === "I-485" ? (
            <p className="mt-2 max-w-3xl text-base leading-relaxed">
              Each step explained:{" "}
              <IntentLink href="/guides/i485-timeline-each-step" className="link">
                <KeepWhole>{"the I-485 timeline"}</KeepWhole>
              </IntentLink>
              ,{" "}
              <IntentLink href="/guides/i485-transferred-to-field-office" className="link">
                a transfer to a field office
              </IntentLink>{" "}
              and{" "}
              <IntentLink href="/guides/i485-interview-to-green-card" className="link">
                the wait after the interview
              </IntentLink>
              .
            </p>
          ) : page.form === "I-765" || page.form === "I-131" ? (
            <p className="mt-2 max-w-3xl text-base leading-relaxed">
              <IntentLink href="/guides/ead-and-advance-parole-timelines" className="link">
                <KeepWhole>{"The work permit and travel document while an I-485 is pending"}</KeepWhole>
              </IntentLink>
              , from USCIS&apos;s figures and these.
            </p>
          ) : null}
        </PageSection>
      ) : null}
      <StepPlacesSection data={places} foldOnPhone foldOnWide />{" "}
      {page.form === "I-140" ? <ServiceCenters reports={centerReports} checks={centerChecks} premium={premiumSpeed} /> : null}{" "}
      {shareYours}
    </>
  );

  // The quarters a reader can pick, newest first, each beside the quarter before and the same quarter a year before.
  const medians = new Map(
    (lead?.points ?? []).flatMap((p) => (p.row?.medianMonths != null ? [[`${p.slot.fy}-${p.slot.quarter}`, p.row.medianMonths] as const] : [])),
  );
  const quarters = packQuarters(totals, medians, 8);
  const pickNewest = quarters[quarters.length - 1] ?? null;
  const picker = new Set(quarters.map((q) => q.key));
  const quarterHref: QuarterHref = (slot) =>
    picker.has(`${slot.fy}-${slot.quarter}`) ? `${path}?quarter=${slot.fy}-${slot.quarter}#pick` : undefined;
  // Every quarter held, newest first: the table under the quarter charts.
  const heldQuarters = totals.filter((t) => !t.slot.gap).reverse();
  const monthHeld = monthRows.map((r) => r.point);
  const waits = waitFaqs(page.form);
  // Each closed part's line: its newest figure, and nothing where there's none.
  const named = (label: string, line: string) => (lines.length > 1 ? `${label}: ${line}` : line);
  const [medianBefore, medianNow] = (lead?.points ?? []).filter((p) => p.row?.medianMonths != null).slice(-2);
  const medianNewest = medianNow ?? medianBefore;
  const medianLine =
    lead && medianNewest
      ? named(
          lead.line.label,
          `${monthsPhrase(medianNewest.row!.medianMonths!)} in ${quarterLabel(medianNewest.slot.fy, medianNewest.slot.quarter)}${
            medianNow ? `, ${monthsPhrase(medianBefore!.row!.medianMonths!)} in ${quarterLabel(medianBefore!.slot.fy, medianBefore!.slot.quarter)}` : ""
          }.`,
        )
      : undefined;
  const waitingQuarter = heldQuarters.find((t) => t.pending !== null);
  const workloadLine = waitingQuarter
    ? `${formatInt(waitingQuarter.pending!)} waiting at the end of ${quarterLabel(waitingQuarter.slot.fy, waitingQuarter.slot.quarter)}.`
    : undefined;
  // The newest quarter's median and what was waiting, said at the top of the quarters' section.
  const quarterFigures = [page.noTime || !medianLine ? undefined : `Median${lines.length > 1 ? "," : ""} ${medianLine}`, workloadLine].filter(Boolean).join(" ") || undefined;
  // The closed line of the quarter table on a computer: how many quarters, and the newest one's counts.
  const tableLine = waitingQuarter
    ? `${formatInt(heldQuarters.length)} quarters. ${quarterLabel(waitingQuarter.slot.fy, waitingQuarter.slot.quarter)}: ${waitingQuarter.completed != null ? `${formatInt(waitingQuarter.completed)} decided, ` : ""}${formatInt(waitingQuarter.pending!)} waiting.`
    : undefined;
  // The question people type about a slow work permit, answered from the median the page opens with.
  const slow =
    page.form === "I-765" && lead && leadNow?.row?.medianMonths != null
      ? {
          q: "Why is my I-765 taking so long?",
          a: `USCIS's figures don't say why one case waits longer than another. Its median for ${lead.line.inSentence} was ${monthsPhrase(leadNow.row.medianMonths)} in ${quarterLabel(leadNow.slot.fy, leadNow.slot.quarter)}, from its quarterly data, so half of those it decided took longer. USCIS takes a question about a case once it's past the inquiry date for its category.`,
        }
      : null;
  // Every question this page answers in its own words, as one FAQ block.
  const faqs = [
    ...waits,
    ...(slow ? [slow] : []),
    ...(isI130 ? [IR_F2A_FAQ] : []),
    ...(isI140 ? i140QueueFaqs(queue) : []),
    ...(moves ? [{ q: postedMovesQuestion(page.form), a: postedMovesAnswer(page.form, moves) }] : []),
    ...(page.form === "I-130" ? [{ q: FAMILY_PAROLE_QUESTION, a: FAMILY_PAROLE_ANSWER }] : []),
    ...(i130Moved ? [{ q: I130_MOVED_QUESTION, a: i130MovedAnswer(i130Moved) }] : []),
    ...(sampleShown && weekSaid ? [{ q: weekQuestion(page.form), a: weekSaid }] : []),
    ...(waitedLong ? [{ q: longWaitsQuestion(page.form), a: longWaitsAnswer(page.form, waitedLong) }] : []),
    ...(yearsFaq ? [yearsFaq] : []),
  ];
  // The bar lists the parts in the order the page draws them, so the lit one is the part being read: those inside
  // "Right now" sit before "Pick a period", the rest after it.
  const postedChip = categories.length > 0 && posted ? [{ id: "posted", label: "Posted times" }] : [];
  const nowChapters = [
    ...(rows.length === 0 ? postedChip : []),
    ...(sampleShown && weekSaid ? [{ id: WEEK_AGAINST_LAST_ID, label: "This week" }] : []),
    ...(weeklyWaits ? [{ id: WEEKLY_WAITS_ID, label: "Approval waits" }] : []),
    ...(waitedLong ? [{ id: LONG_WAITS_ID, label: "Waiting over a year" }] : []),
    ...(places ? [{ id: STEP_PLACES_ID, label: "Each step by place" }] : []),
  ];
  const chapters = [
    ...(rows.length > 0 ? postedChip : []),
    ...(isI130 ? [{ id: IR_F2A_ANCHOR, label: "IR or F2A" }] : []),
    ...(isI140 && rows.length > 0 ? [{ id: "queue", label: "The queue" }] : []),
    ...(waitAnswers(page.form).length > 0 ? [{ id: "waits", label: waitSection(page.form).label }] : []),
    ...(rows.length > 0 ? [{ id: page.noTime ? "workload" : "median", label: "Each quarter" }] : []),
    ...(optNow ? [{ id: "opt", label: "OPT and STEM OPT" }] : []),
    ...(month && monthly && monthRows.length > 0 ? [{ id: "monthly", label: "Each month" }] : []),
    ...(i130Moved ? [{ id: I130_MOVED_ID, label: "Moved to a field office" }] : []),
    ...(formList?.open ? [{ id: FORM_LIST_ID, label: "Shared timelines" }] : []),
    ...(asylumShared ? [{ id: ASYLUM_REPORTED_ID, label: asylumFigures ? ASYLUM_REPORTED_LABEL : ASYLUM_INVITED_LABEL }] : []),
    ...(asylumOffices ? [{ id: "asylum-offices", label: "Asylum office decisions" }] : []),
    ...(page.form === "I-589" ? [{ id: ASYLUM_BY_OFFICE_ID, label: ASYLUM_BY_OFFICE_LABEL }] : []),
    ...(asylumMonths.length ? [{ id: ASYLUM_HISTORY_ID, label: ASYLUM_HISTORY_LABEL }] : []),
    ...(fearMonths.length ? [{ id: FEAR_SCREENINGS_ID, label: FEAR_SCREENINGS_LABEL }] : []),
    ...(courtDoc ? [{ id: "courts", label: "In immigration court" }] : []),
    ...(officeCounts ? [{ id: "offices", label: "Each office" }] : []),
    ...(page.form === "I-130" ? [{ id: FAMILY_PAROLE_ID, label: "Family reunification parole" }] : []),
    { id: "next", label: "Where to go next" },
  ];

  // The lowest and highest posted times across every category and office, in USCIS's words.
  const i140Months = i140Read
    ? categories.flatMap((c) => (c.value === null ? [] : [c.value])).sort((x, y) => x - y)
    : [];
  const postedRange = i140Read
    ? i140Months.length
      ? `From ${monthsPhrase(i140Months[0]!)} to ${monthsPhrase(i140Months.at(-1)!)} posted.`
      : undefined
    : (() => {
        const span = postedSpan(postedAtOffices(fresh, postedForms));
        return span ? `${span.text} posted.` : undefined;
      })();

  // USCIS's posted time by category: beside the median where the form has one, and the answer itself where it has none.
  const postedSection =
    categories.length > 0 && posted ? (
      <PageSection foldOnPhone
        id="posted"
        title="USCIS's posted time, by category"
        foldLine={postedRange}
        lede={
          i140Read
            ? `USCIS's processing-times page prints one figure a category: the time within which it finished 80% of the cases it decided over the past six months. USCIS has posted since the ${formatAsOf(posted.published)} posting our daily copy holds. These are the figures read on its page on ${formatAsOf(PROCESSING_TIMES_AS_OF)}, for Service Center Operations.`
            : `USCIS's processing-times page prints one figure a category: the time within which it finished 80% of the cases it decided over the past six months. Posted ${formatAsOf(posted.published)}.`
        }
      >
        {moves ? (
          <PhonePart shutOn="wide" title={postedMovesQuestion(page.form)} line={postedMovesLine(moves)}>
            <div className="sm:[&>section]:mt-4 sm:[&>section>h3]:sr-only">
              <PostedMoves form={page.form} moves={moves} />
            </div>
          </PhonePart>
        ) : null}{" "}
        {startLine ? (
          // The line over every posting is long: its newest figure stays on the page and the chart is one tap away.
          <MoreText gist={`${startLine.name}: ${startLine.now}`} className="mb-5">
            {/* Nothing to pick (one category at one office): the line alone, with no client code. */}
            {choices.length > 1 || choices[0]!.offices.length > 1 ? (
              <PostedHistoryPicker choices={choices} initial={startLine} />
            ) : (
              <PostedLineFigure line={startLine} />
            )}
          </MoreText>
        ) : null}{" "}
        <div className="object p-4 sm:p-5">
          {categories.length > 1 ? (
            <>
              <BarRows inline rows={categories} label={`${page.form}: the months USCIS posts, by category`} />{" "}
              {categories.some((c) => typeof c.sub === "string" && c.sub.startsWith("The quickest and the slowest")) ? (
                <p className="mt-3 text-sm text-muted-foreground">Where offices differ, the bar reaches the slowest one.</p>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-lg leading-relaxed">
                {keepWhole(categories[0]!.label)}{": "}
                <strong>{categories[0]!.text}</strong>
              </p>{" "}
              {categories[0]!.sub ? <p className="text-base text-muted-foreground">{categories[0]!.sub}</p> : null}
            </>
          )}
        </div>{" "}
        {movedOffices ? (
          <p className="mt-3 max-w-3xl text-base leading-relaxed">
            {keepWhole(
              `${movedOffices.centers.replace(/^t/, "T")} stopped posting times of ${movedOffices.several ? "their" : "its"} own after the ${formatAsOf(movedOffices.until)} posting. Since ${formatAsOf(movedOffices.since)}, USCIS posts one time, under ${movedOffices.under}.`,
            )}
          </p>
        ) : null}{" "}
        {placesHere.length > 0 ? (
          <p className="mt-3 max-w-3xl text-base leading-relaxed">
            Each place&apos;s own page:{" "}
            {placesHere.map((o, i) => (
              <span key={o.href}>
                {i > 0 ? ", " : ""}
                <IntentLink href={o.href} className="link inline-flex min-h-11 items-center">
                  {o.name}
                </IntentLink>
              </span>
            ))}
            .
          </p>
        ) : null}{" "}
        {officeLists.map((l) => (
          <FinePrint key={l.key} summary={officeLists.length > 1 ? `${l.label}: each office, quickest first` : "Each office's posted time, quickest first"} className="mt-2">
            <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
              {l.offices.map((o) => (
                <li key={o.office} className="flex items-baseline justify-between gap-3 border-b border-border/30 py-1.5 text-base">
                  <span>{o.office}{" "}</span>{" "}
                  <span className="shrink-0 font-bold tabular-nums">{o.text ?? "No figure posted"}{" "}</span>
                </li>
              ))}
            </ul>
          </FinePrint>
        ))}{" "}
        {thenAndNow ? (
          <p className="mt-3 max-w-3xl text-base leading-relaxed">
            <IntentLink href={`/uscis-decisions/${page.slug}#${POSTED_DECIDED_ID}`} className="link inline-flex min-h-11 items-center">
              <span>{POSTED_DECIDED_TITLE}</span>
            </IntentLink>
          </p>
        ) : null}{" "}
        {/* Beside the figures it watches: an email when USCIS posts a different one (convex/postedAlerts.ts). */}
        <div id="posted-follow" className="scroll-mt-24">
          <PostedFollowForm form={page.form} source="uscis-form-page" className="mt-5 max-w-3xl border-2 border-border bg-card p-5" />
        </div>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          <IntentLink href={`/tools/uscis-case-inquiry?form=${encodeURIComponent(page.form)}`} className="link font-bold inline-flex min-h-11 items-center"><span>Put your own {keepWhole(page.form)} on the calendar</span></IntentLink>
        </p>{" "}
        <FinePrint summary={rows.length > 0 ? "How these differ from the median, and their source" : "What these are, and their source"} className="mt-1">
          <p>
            {rows.length > 0 ? (
              <>
                The median above is one figure over every {keepWhole(page.form)} USCIS decided in a quarter. These are by category,
                and each is the time for 8 cases in 10.
              </>
            ) : (
              <>Each is the time within which USCIS decided 8 cases in 10 over the past six months, for that category at that office.</>
            )}{" "}
            From{" "}
            <a href={PROCESSING_TIMES_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="link">
              USCIS&apos;s processing-times page
            </a>
            {i140Read ? (
              <>, read there {formatAsOf(PROCESSING_TIMES_AS_OF)}.</>
            ) : (
              <>
                , as copied each day by the open-source{" "}
                <a href={posted.project} target="_blank" rel="noopener noreferrer" className="link">
                  jzebedee/uscis project
                </a>
                .
              </>
            )}
          </p>
        </FinePrint>
      </PageSection>
    ) : null;

  const irOrF2a = isI130 ? (
    <IrOrF2a
      posted={fresh ? postedByCategory(fresh, "I-130") : []}
      published={fresh?.published ?? null}
      waiting={
        officeCounts && officeCounts.total.immediatePending !== null && officeCounts.total.otherPending !== null
          ? { immediate: officeCounts.total.immediatePending, preference: officeCounts.total.otherPending, quarterEnd: officeCounts.quarterEnd }
          : null
      }
    />
  ) : null;

  // For a form with no posted time and no median, the newest quarter's pile is the answer.
  const quarterPile =
    page.noTime && newest && newest.pending !== null && newest.completed !== null
      ? `USCIS posts no processing time for the ${page.form}. At the end of ${quarterLabel(newest.slot.fy, newest.slot.quarter)}, ${formatInt(newest.pending)} were waiting, and in that quarter it completed ${formatInt(newest.completed)}.`
      : null;
  // A waiver form with no quarterly row of its own: what's waiting, from USCIS's waiver report.
  const waiverPile = page.noTime && waiverForm ? waiverWaiting(waivers, waiverForm) : null;
  const pileWords = quarterPile ?? (waiverPile ? `USCIS posts no processing time for the ${page.form}. At the end of ${waiverPile.quarter}, ${formatInt(waiverPile.waiting)} were waiting.` : null);
  // The page's answer as a line for a group chat; only a dated answer is shared.
  const shareWords = h1b
    ? `${h1b.sentence.slice(0, -1)}, as of its ${formatAsOf(h1b.published) ?? h1b.published} posting.`
    : lead && leadNow?.row?.medianMonths != null
      ? medianSentence(lead.line, monthsPhrase(leadNow.row.medianMonths), quarterLabel(leadNow.slot.fy, leadNow.slot.quarter))
      : (postedFirst ?? pileWords);

  // The answer as a picture: the median beside the longer time USCIS posts, on one scale; the posted time alone for a
  // form with no median; the pile for a form with neither.
  const eachPosted = fresh && !i140Read ? postedForms.flatMap((f) => postedByCategory(fresh, f)).filter((c) => c.min !== null && c.max !== null && (POSTED_BESIDE[page.form]?.test(c.label) ?? true)) : [];
  const byWhat = [eachPosted.length > 1 || i140Read ? "kind of case" : null, eachPosted.some((c) => c.min !== c.max) ? "office" : null].filter(Boolean).join(" and ");
  const postedLow = i140Read ? Math.min(...categories.map((c) => c.value ?? Infinity)) : Math.min(...eachPosted.map((c) => c.min!));
  const postedHigh = i140Read ? Math.max(...categories.map((c) => c.value ?? 0)) : Math.max(...eachPosted.map((c) => c.max!));
  const postedDay = formatAsOf(i140Read ? PROCESSING_TIMES_AS_OF : (fresh?.published ?? null));
  const postedBar: AnswerBar | null =
    key && fresh
      ? { label: "8 in 10 within", text: monthsPhrase(key.time.months), from: 0, to: key.time.months, tone: "posted" }
      : Number.isFinite(postedLow) && postedHigh > 0
        ? postedLow === postedHigh
          ? { label: "8 in 10 within", text: monthsPhrase(postedHigh), from: 0, to: postedHigh, tone: "posted" }
          : { label: `8 in 10 within, by ${byWhat}`, text: `${monthsLabel(postedLow)} to ${monthsPhrase(postedHigh)}`, from: postedLow, to: postedHigh, tone: "posted" }
        : null;
  const heldMedians = (lead?.points ?? []).filter((p) => p.row?.medianMonths != null).slice(-8);
  const onlySpan = page.postedOnly ? postedSpan(atOffices.filter((r) => r.form === page.form)) : null;
  const pileMoved = countMoved(totals, newest, "pending", monthsOf);
  const formAnswer =
    lead && leadNow?.row?.medianMonths != null ? (
      <FormAnswer
        form={page.form}
        called={h1b ? "Every kind of I-129 together: H-1B, L-1, O-1 and more" : undefined}
        value={monthsLabel(leadNow.row.medianMonths)}
        unit={leadNow.row.medianMonths === 1 ? "month" : "months"}
        says={`Half of ${lead.line.inSentence} ${halfSooner(lead.line)}${isI140 ? ", premium included" : ""}`}
        when={`USCIS's median for ${quarterMonths(leadNow.slot.fy, leadNow.slot.quarter)}${postedBar && postedDay ? `, and its times posted ${postedDay}` : ""}`}
        bars={postedBar ? [{ label: "Half within", text: monthsPhrase(leadNow.row.medianMonths), from: 0, to: leadNow.row.medianMonths, tone: "now" }, postedBar] : []}
        trend={medianMoved(lead.points, monthsOf)}
        line={{
          values: heldMedians.map((p) => p.row!.medianMonths!),
          tips: heldMedians.map((p) => `${slotShort(p.slot)}\nMedian ${monthsPhrase(p.row!.medianMonths!)}`),
          label: `${page.form} median by quarter`,
        }}
      />
    ) : onlySpan && fresh ? (
      <FormAnswer
        form={page.form}
        value={onlySpan.text.replace(/ (months?|weeks?|days?)$/, "")}
        unit={/ (months?|weeks?|days?)$/.exec(onlySpan.text)?.[1]}
        says={`8 in 10 were decided in this time or less${onlySpan.range && byWhat ? `, depending on the ${byWhat}` : ""}`}
        when={`USCIS's posted time, ${formatAsOf(fresh.published) ?? fresh.published}`}
      />
    ) : pileWords && newest?.pending != null ? (
      <FormAnswer
        form={page.form}
        value={formatInt(newest.pending)}
        says={`Waiting at USCIS at the end of ${quarterEnd(newest.slot)}`}
        when="USCIS's own count. It posts no processing time for this form."
        trend={pileMoved}
        line={{
          values: totals.filter((t) => !t.slot.gap && t.pending !== null).slice(-8).map((t) => t.pending!),
          tips: totals.filter((t) => !t.slot.gap && t.pending !== null).slice(-8).map((t) => `${slotShort(t.slot)}\n${formatInt(t.pending!)} waiting`),
          label: `${page.form}s waiting by quarter`,
        }}
      />
    ) : null;

  const medianStep = answerStep !== undefined && page.form !== "I-485";
  return (
    <StepPage
      answer={
        formAnswer || answerStep || RECEIPT_JUMP.has(page.form) || byMonth || waitingNow || markedLine || pace ? (
          <>
            {pace ? <PaceNote form={page.form} pace={pace} className="lg:col-span-2" /> : null}{" "}
            {markedLine && marked ? (
              <div className="border-l-4 border-primary bg-tint pl-3 pr-4 pt-2 text-lg leading-relaxed lg:col-span-2">
                <p>
                  <KeepWhole>{[markedLine, markedAhead?.headline].filter(Boolean).join(" ")}</KeepWhole>
                </p>{" "}
                <p className="flex flex-wrap gap-x-4">
                  <a href={`#${markedListed ? monthRowId(marked) : "sample"}`} className="link inline-flex min-h-11 items-center font-bold">
                    {markedListed ? "See the row" : "See the newer months"}
                  </a>{" "}
                  {markedAhead ? (
                    <a href={empties && !yourMonth ? "#still-waiting" : "#sample"} className="link inline-flex min-h-11 items-center font-bold">
                      When the rest are decided
                    </a>
                  ) : null}
                </p>{" "}
                <KindsBreakNote form={page.form} month={marked} className="mb-3" />
              </div>
            ) : null}{" "}
            {RECEIPT_JUMP.has(page.form) ? (
              <a href="#your-receipt" className={`${buttonVariants()} justify-self-start lg:col-span-2`}>
                Check my receipt
              </a>
            ) : null}{" "}
            {h1b ? (
              <H1bAnswer
                times={h1b}
                histories={h1bHistories}
                premiumDays={PREMIUM_BUSINESS_DAYS["I-129"]}
                premiumHere={premium !== null}
              />
            ) : null}{" "}
            {formAnswer}{" "}
            {answerStep || waitingNow || byMonth ? (
              <div className="grid grid-cols-1 content-start gap-4 [&>*]:mt-0 [&>*]:min-w-0 [&>*]:max-w-none">
                {/* The I-140's and the I-129's headline is the median the card beside it holds, so no step figure sits by it. */}
                {answerStep && !medianStep ? <StepAnswer step={answerStep} h={heads[answerStep]} /> : null}{" "}
                {waitingNow && !medianStep ? (
                  // The figure first, set as StepAnswer sets the other forms' own.
                  <div className="object p-4 sm:p-5">
                    <p className="font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl">{formatInt(waitingNow.n)}</p>{" "}
                    <p className="mt-2 text-base leading-snug">
                      <KeepWhole>{`${page.form}s pending at USCIS`}</KeepWhole>
                    </p>{" "}
                    <p className="mt-1 text-sm text-soft">{waitingNow.when}</p>
                  </div>
                ) : null}{" "}
                {soonLine ? (
                  <div className="object p-4 text-base leading-relaxed sm:p-5">
                    <p>
                      <KeepWhole>{soonLine}</KeepWhole>
                    </p>{" "}
                    <a href="#how-soon" className="link inline-flex min-h-11 items-center font-bold">
                      See how soon
                    </a>
                  </div>
                ) : null}{" "}
                {byMonth && sample ? (
                  <div className="object p-4 sm:p-5">
                    <p className="text-base leading-relaxed">
                      <KeepWhole>{`By filing month: USCIS has decided at least half the ${withIoeNumbers(`${page.form}s`)} filed through ${monthWords(byMonth.reached.month)}, ${progressShare(byMonth.reached.decided, byMonth.reached.counted)} of that month's cases in our sample on ${formatAsOf(sample.as_of) ?? sample.as_of}.${page.form === "I-140" ? " Premium cases are counted too." : h1b ? " Every kind of I-129 is counted." : ""}`}</KeepWhole>
                    </p>{" "}
                    <a href={outlook && empties && !yourMonth ? "#still-waiting" : "#sample"} className="link inline-flex min-h-11 items-center font-bold">
                      {outlook ? "When will your month be decided?" : "Every filing month"}
                    </a>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : undefined
      }
      head={
        <>
          <CrumbData path={path} name={`${page.form} processing time`} />
          {faqs.length > 0 ? <JsonLdScript schema={getFAQPageSchema(faqs)} /> : null}
          {premiumDataset ? <JsonLdScript schema={premiumDataset} /> : null}
        </>
      }
      // A shared month's page is headed by its month, as its title and its trail name it.
      title={keepWhole(marked ? formMonthTitle(page.form, marked) : OWN_TITLES[page.form]?.h1 ?? `${page.form} processing time`)}
      lead={
        h1b ? (
          <>
            <span className="block text-balance">{keepWhole(h1b.sentence)}</span>{" "}
            <span className="block max-sm:mt-1 max-sm:text-sm">{`Posted ${formatAsOf(h1b.published) ?? h1b.published}.`}</span>
          </>
        ) : lead && leadNow?.row?.medianMonths != null
          ? answerThenDate(medianSentence(lead.line, monthsPhrase(leadNow.row.medianMonths), quarterLabel(leadNow.slot.fy, leadNow.slot.quarter)), quarterLabel(leadNow.slot.fy, leadNow.slot.quarter))
          : postedFirst
            ? keepWhole(postedFirst)
            : keepWhole(pileWords ?? (page.noTime ? `USCIS posts no processing time for the ${page.form}.` : `How long USCIS takes to decide the ${page.form}, from its own figures.`))
      }
      nowChapters={nowChapters}
      chapters={chapters}
      yourCase={
        <>
          <div id="your-receipt" className="scroll-mt-24 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
            <UscisReceiptForm compact />
          </div>{" "}
          {/* A form with no posted time and no filing month to follow still has its receipt to watch. */}
          {categories.length === 0 && !follow ? (
            <div id="receipt-alert" className="mt-5 max-w-3xl scroll-mt-24 border-2 border-border bg-card p-5">
              <UscisWatchForm source="uscis-form-page" />
            </div>
          ) : null}{" "}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Your receipt read on USCIS&apos;s own Case Status page.{" "}
            <IntentLink href="/uscis-decisions" className="link">
              Every case our sample saw decided each day
            </IntentLink>
            .
          </p>
        </>
      }
      now={
        <>
          <div className="max-w-3xl">
      {key && fresh ? (
        <p className="mt-3 text-lg leading-relaxed">
          <KeepWhole>{`For ${key.what}, USCIS posts ${key.time.months} months at ${key.at} as of its ${formatAsOf(fresh.published)} posting${keyYear ? `, ${changeWords(keyYear)}` : ""}. That's the time within which it decided 8 cases in 10.`}</KeepWhole>{" "}
          <a href="#posted" className="link font-bold">
            Every posting since {formatAsOf(keyHistory[0]?.[0] ?? fresh.published)}
          </a>
        </p>
      ) : null}{" "}
      {askedRows && fresh ? (
        <p className="mt-3 text-lg leading-relaxed">
          <KeepWhole>{`USCIS posts ${askedRows.words}, as of its ${formatAsOf(askedRows.published)} posting.`}</KeepWhole>{" "}
          <a href="#posted" className="link font-bold">
            Every posted time
          </a>
        </p>
      ) : null}{" "}
      {/* "Transfer" is the word people search, and USCIS posts no row for it: the form calls it a change of employer,
          and a change of employer that extends the stay is timed with the extensions. */}
      {page.form === "I-129" && askedRows && fresh ? (
        <p className="mt-2 text-base leading-relaxed text-soft">
          <KeepWhole>
            {"An H-1B “transfer” is a new employer's own I-129. USCIS posts no transfer time, so if it asks to extend your stay in the US, read the extension of stay time."}
          </KeepWhole>{" "}
          <IntentLink href="/tools/job-change-check#h1b-transfer" className="link font-bold">
            <KeepWhole>H-1B transfer checklist</KeepWhole>
          </IntentLink>
        </p>
      ) : null}{" "}
      {h4 && fresh ? (
        <p className="mt-3 text-lg leading-relaxed">
          <KeepWhole>{`For an H-4 spouse's work permit (category (c)(26)), USCIS posts ${h4.rows.map((r) => `${r.text} ${r.key === "with-i539" ? "when it's filed with the H-4 extension (I-539)" : "when it's filed on its own"}`).join(" and ")}, as of its ${formatAsOf(h4.published)} posting.`}</KeepWhole>{" "}
          <a href="#posted" className="link font-bold">
            Every posted time
          </a>
        </p>
      ) : null}{" "}
      {monthNow && monthNow.approved !== null && monthNow.denied !== null && monthNow.pending !== null && monthRows[0] ? (
        <div className="mt-4">
          <FigureRow>
            <Figure
              kind="official"
              tone="ink"
              label={`Decided in ${monthWords(monthRows[0].month)}`}
              value={formatInt(monthNow.approved + monthNow.denied)}
              {...monthDecided}
              note={`${monthWhat}: ${formatInt(monthNow.approved)} approved and ${formatInt(monthNow.denied)} denied (${formatShareOf(monthNow.denied, monthNow.approved + monthNow.denied)}).`}
            />{" "}
            {/* The quarter's card below holds the waiting count; a second card with a different day read as a mistake. */}
            {newest?.pending == null ? (
              <Figure
                kind="official"
                label="Pending at the month's end"
                value={formatInt(monthNow.pending)}
                {...monthPending}
                note={trend?.pendingYearAgo != null ? `Against ${formatInt(trend.pendingYearAgo)} a year earlier` : `End of ${monthWords(monthRows[0].month)}`}
              />
            ) : null}{" "}
            {monthNow.pending_6mo !== null ? (
              <Figure kind="official" label="Waiting over six months" value={formatInt(monthNow.pending_6mo)} {...monthOverSix} note="Of the pending, at the month's end" />
            ) : null}
          </FigureRow>{" "}
          {newest?.pending != null ? (
            <p className="mt-3 text-base leading-relaxed">
              {`At that month's end ${formatInt(monthNow.pending)} were pending${trend?.pendingYearAgo != null ? `, against ${formatInt(trend.pendingYearAgo)} a year earlier` : ""}.`}
            </p>
          ) : null}{" "}
          {trend?.before && trend.share !== null ? (
            <p className="mt-3 text-base leading-relaxed">
              {`Its ${formatInt(monthNow.approved + monthNow.denied)} decisions were ${formatShare(trend.share)} of the ${formatInt(trend.before.average)} a month it decided on average from ${monthWords(trend.before.from)} to ${monthWords(trend.before.to)}${trend.before.counted < 12 ? `, over the ${trend.before.counted} months it reported` : ""}.`}
            </p>
          ) : null}{" "}
          <p className="mt-2 text-sm text-soft">
            From USCIS&apos;s monthly report to Congress.{" "}
            <a href="#monthly" className="link inline-flex min-h-11 items-center font-bold">
              Each month
            </a>
          </p>
        </div>
      ) : null}
          </div>{" "}
          {/* No quarterly row: the posted time is the answer, so it comes first. A form that has rows but whose workbook
              hasn't been read says so, and still shows what USCIS posts. */}
          {rows.length === 0 && !page.postedOnly ? <QuarterlyEmpty file="quarterly_all_forms" /> : null}{" "}
          {rows.length === 0 ? postedSection : null}{" "}
          {rows.length > 0 ? (
            <>
          <FigureRow className="mt-8">
            {lead && leadNow?.row?.medianMonths != null ? (
              <Figure kind="official"
                tone="ink"
                label={`Median, ${slotShort(leadNow.slot)}`}
                icon={<HourglassMediumIcon weight="bold" />}
                trend={medianMoved(lead.points)}
                value={monthsPhrase(leadNow.row.medianMonths)}
                note={lines.length > 1 ? lead.line.label : `Half ${halfSooner(lead.line)}`}
              />
            ) : null}{" "}
            {newest?.pending != null ? (
              <Figure kind="official"
                label="Waiting at the quarter's end"
                icon={<UsersIcon weight="bold" className="text-primary-text" />}
                trend={countMoved(totals, newest, "pending")}
                visual={quarterLine(totals, (t) => t.pending, "Waiting at each quarter's end", countMoved(totals, newest, "pending")?.tone)}
                value={formatInt(newest.pending)}
                note={`Every ${page.form} line, ${slotShort(newest.slot)}`}
              />
            ) : null}{" "}
            {newest?.received != null ? (
              <Figure kind="official"
                label="Received in the quarter"
                icon={<TrayIcon weight="bold" className="text-primary-text" />}
                trend={countMoved(totals, newest, "received")}
                visual={quarterLine(totals, (t) => t.received, "Received each quarter", countMoved(totals, newest, "received")?.tone)}
                value={formatInt(newest.received)}
                note={slotShort(newest.slot)}
              />
            ) : null}{" "}
            {share !== null && newest ? (
              <Figure kind="official"
                label={`${upperFirst(page.outcomeWords?.granted ?? "approved")}, of those decided`}
                icon={<SealCheckIcon weight="bold" className="text-primary-text" />}
                trend={approvalMoved(totals, newest)}
                value={formatShare(share)}
                note={`${formatInt(newest.approved ?? 0)} ${page.outcomeWords?.granted ?? "approved"}, ${formatInt(newest.denied ?? 0)} ${page.outcomeWords?.refused ?? "denied"}`}
              />
            ) : newest?.completed && newest.approved === null ? (
              // USCIS counts some forms' decisions without saying how many it approved.
              <Figure kind="official"
                label="Decided in the quarter"
                icon={<GavelIcon weight="bold" className="text-primary-text" />}
                trend={countMoved(totals, newest, "completed")}
                visual={quarterLine(totals, (t) => t.completed, "Decided each quarter", countMoved(totals, newest, "completed")?.tone)}
                value={formatInt(newest.completed)}
                note="USCIS doesn't say how many it approved"
              />
            ) : null}
          </FigureRow>{" "}
            </>
          ) : null}{" "}
          {/* Under the answer: the fee, the edition and where to file, each from USCIS's own pages. */}
          {formFacts(page.form) ? (
            <PhonePart title={`Filing the ${page.form}`} line="The fee, the edition date, where to file and what to send." className="mt-8">
              <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h3]:sr-only">
                <FormFacts form={page.form} editions={editions} today={easternDay()} />
              </div>
            </PhonePart>
          ) : null}{" "}
          {page.form === "I-129" ? <H1bPetitionFees /> : null}{" "}
          {counted ? (
            <p className="mt-6 max-w-3xl text-base leading-relaxed">
              <KeepWhole>{counted.text}</KeepWhole>{" "}
              <IntentLink href={counted.href} className="link inline-flex min-h-11 items-center font-bold">
                <KeepWhole>{counted.link}</KeepWhole>
              </IntentLink>
            </p>
          ) : null}{" "}
          {sampleSection}{" "}
          {sampleShown ? null : waitsPart}{" "}
          {/* People who filed theirs, right under where USCIS has got: what's around a reader's own case comes
              before the long record. */}
          {reported}{" "}
          {hasStepTimes(sampleSteps, [page.form]) ? (
            <PhonePart row shutOn="both" title="How long each step takes" line={stepLine}>
              <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                <SampleStepTimes doc={sampleSteps} reported={summary?.steps} forms={[page.form]} premium={Boolean(page.sampleMix?.premium)} />
              </div>
            </PhonePart>
          ) : null}{" "}
          {/* A form USCIS offers premium on: how often it meets that clock in our sample (PremiumSample). */}
          <PremiumSpeedLine doc={premiumSpeed} className="mt-8 max-w-3xl text-base leading-relaxed" />{" "}
          <PremiumSample form={page.form} />{" "}
          {shareWords ? (
            <ShareLine
              quiet
              className="mt-8"
              event="board_line_shared"
              line={`${shareWords} ${SITE_URL}${path}`}
              day={fresh?.published ?? ""}
              picture={
                <LinePicture
                  spec={
                    h1b
                      ? h1bPicture(h1b)
                      : {
                          kind: "figure",
                          kicker: "USCIS processing time",
                          title: `Form ${page.form}`,
                          value: lead && leadNow?.row?.medianMonths != null ? monthsPhrase(leadNow.row.medianMonths) : undefined,
                          under:
                            lead && leadNow?.row?.medianMonths != null
                              ? [lead.line.review ? `Half of ${lead.line.inSentence} had a first review within this` : `USCIS decided half its ${lead.line.inSentence} within this`, `Its median, ${quarterLabel(leadNow.slot.fy, leadNow.slot.quarter)}`]
                              : [shareWords],
                        }
                  }
                  line={shareWords}
                  file={`uscis-${page.slug}-time`}
                  event="board_line_shared"
                  day={fresh?.published ?? ""}
                />
              }
            />
          ) : null}
        </>
      }
      pick={
        // The chapter bar's "Pick a period": USCIS reports this form by fiscal quarter, so a quarter is the finest pick.
        <div id="pick" className="scroll-mt-24">
          {quarters.length > 0 && pickNewest ? (
            <PhonePart row shutOn="both" title="Pick a quarter" line={newest?.completed != null ? `${formatInt(newest.completed)} decided in ${quarterLabel(newest.slot.fy, newest.slot.quarter)}.` : undefined}>
              <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
            <section className="mt-12" aria-labelledby="pick-title">
              <h2 id="pick-title" className={SECTION_TITLE}>
                Pick a quarter
              </h2>{" "}
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                {keepWhole(`USCIS reports the ${page.form} by fiscal quarter. Each quarter is set beside the quarter before and the same quarter a year before.`)}
              </p>{" "}
              <div className="mt-5">
                <SearchParamsBoundary>
                <QuarterPickPanel
                  label="Quarter"
                  options={quarters.map((q) => ({ value: q.key, label: q.label }))}
                  initial={pickNewest.key}
                  panels={Object.fromEntries(quarters.map((q) => [q.key, <QuarterFigures key={q.key} quarters={quarters} at={q.key} form={page.form} medianLabel={lead?.line.label ?? null} />]))}
                />
                </SearchParamsBoundary>
              </div>
            </section>
              </div>
            </PhonePart>
          ) : null}
        </div>
      }
      pictures={
        <>
          {rows.length > 0 ? (
            <>
          {slow ? (
            <PageSection foldOnPhone id="taking-long" title={slow.q}>
              <p className="max-w-3xl text-base leading-relaxed">
                <KeepWhole>{slow.a}</KeepWhole>{" "}
                <IntentLink href="/tools/uscis-case-inquiry" className="link">
                  Find the day you can ask
                </IntentLink>
                .
              </p>
            </PageSection>
          ) : null}{" "}
          {postedSection}{" "}
              {irOrF2a}{" "}
              {isI140 ? (
                <PhonePart row shutOn="both" title="The I-140 queue by category" line={queue?.subtypes.length ? `${formatInt(pendingI140s(queue))} pending, USCIS's count for ${queue.asOfQuarter}.` : undefined}>
                  <div className="[&>section]:mt-4">
                    <I140Queue />
                  </div>
                </PhonePart>
              ) : null}{" "}
              <WaitAnswers form={page.form} />{" "}
              {isI140 ? (
                <PhonePart row shutOn="both" title={`When premium processing is worth $${formatInt(FEE_SCHEDULE.i907I140)}`} line="It tends to pay when H-1B time is running out, a job change is likely, or the date is nearly current.">
                  <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                    <I140PremiumWorth speed={premiumSpeed} />
                  </div>
                </PhonePart>
              ) : null}{" "}
          {/* One section for the quarters: the medians, then what came in, was decided and waited. Both anchors land in it. */}
          {/* The page's one chart open on a computer: the median months, or for a form with none, its counts. */}
          <PageSection
            foldOnPhone
            id={page.noTime ? "workload" : "median"}
            title="Each quarter"
            foldLine={quarterFigures}
          >
            {page.noTime ? null : (
              <>
                <h3 className="mt-6 font-heading text-xl font-bold">Median months</h3>{" "}
                <p className="mt-2 mb-4 max-w-2xl text-base leading-relaxed text-soft">
                  {keepWhole(`Half of each quarter's decided ${page.form}s took less time than this. ${first && last ? `${quarterLabel(first.fy, first.quarter)} to ${quarterLabel(last.fy, last.quarter)}.` : ""}`)}
                </p>{" "}
                <ul className={lines.length > 1 ? "grid grid-cols-1 gap-6 md:grid-cols-2" : "grid grid-cols-1"}>
                  {lines.map(({ line, points }) => {
                    const years = factsheet.find((f) => f.line.key === line.key)?.cols ?? [];
                    const cols = yearsThenQuarters(years, medianColumns(points, quarterHref), points[0]!.slot);
                    const whole = cols.filter((c) => c.tone === "blue");
                    // Over a dozen columns can't label themselves in half the row: that chart takes the whole row.
                    const wide = lines.length === 1 || cols.length > 12;
                    return (
                      <Fragment key={line.key}>
                        <li className={wide && lines.length > 1 ? "object min-w-0 p-4 sm:p-5 md:col-span-2" : "object min-w-0 p-4 sm:p-5"}>
                          <p className="font-heading text-lg font-bold">{keepWhole(line.label)}{" "}</p>{" "}
                          <ColumnChartClient
                            columns={cols}
                            label={`${page.form}, ${line.label}: median months${line.review ? "" : " to a decision"}${whole.length > 0 ? ", each fiscal year and then" : ","} each quarter`}
                            first={cols[0]!.key}
                            last={cols[cols.length - 1]!.key}
                            unit="months"
                            showMax={false}
                            fitTops
                            lastTop
                            className="mt-3"
                          />{" "}
                          {whole.length > 0 ? (
                            <p className="mt-2 text-sm text-soft">
                              {`The blue columns are whole fiscal years, ${whole[0]!.key} to ${whole[whole.length - 1]!.key}, from USCIS's factsheet. The green ones are quarters.`}
                            </p>
                          ) : null}
                          {line.review ? <p className="mt-2 text-sm text-soft">{REVIEW_SINCE}{" "}</p> : null}
                        </li>
                      </Fragment>
                    );
                  })}
                </ul>{" "}
                {gaps.length > 0 ? (
                  <p className="mt-3 text-sm text-soft">
                    A dashed frame is a quarter whose workbook no one kept: USCIS keeps only its last four quarters, and the
                    Internet Archive holds no copy of {gaps.map((g) => slotShort(g)).join(" or ")}.
                  </p>
                ) : null}
              </>
            )}{" "}
            <div id={page.noTime ? undefined : "workload"} className="scroll-mt-24">
              <ShutOnWide shut={!page.noTime} title="Received, decided and waiting" line={`Every ${page.form} line together, each quarter.`}>
              <h3 className={page.noTime ? "mt-8 font-heading text-xl font-bold" : "mt-8 font-heading text-xl font-bold sm:sr-only"}>Received, decided and waiting</h3>{" "}
              <p className={page.noTime ? "mt-2 mb-4 max-w-2xl text-base leading-relaxed text-soft" : "mt-2 mb-4 max-w-2xl text-base leading-relaxed text-soft sm:hidden"}>{keepWhole(`Every ${page.form} line together, each quarter.`)}</p>{" "}
              <ul className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {(
                  [
                    ["Received", "received", "green", "received"],
                    ["Decided", "completed", "blue", "decided"],
                    ["Waiting at the quarter's end", "pending", "yellow", "waiting"],
                  ] as const
                ).map(([title, key, tone, noun]) => (
                  <Fragment key={key}>
                    <li className="object min-w-0 p-4 sm:p-5">
                      <p className="font-heading text-lg font-bold">{title}{" "}</p>{" "}
                      <ColumnChartClient
                        columns={countColumns(totals.map((t) => ({ slot: t.slot, value: t[key] })), noun, quarterHref)}
                        tone={tone}
                        label={`${page.form}: ${title.toLowerCase()}, each quarter`}
                        first={first ? slotShort(first) : ""}
                        last={last ? slotShort(last) : ""}
                        unit={noun}
                        className="mt-3"
                      />
                    </li>
                  </Fragment>
                ))}
              </ul>{" "}
              {owed.length > 0 ? (
                <p className="mt-4 max-w-3xl text-base leading-relaxed">
                  <KeepWhole>
                    {`USCIS's net backlog of ${page.form}s on ${longDate(owed[0]!.asOf)}: ${backlogWords(owed)}, cases pending past its target time.`}
                  </KeepWhole>{" "}
                  <IntentLink href="/uscis-processing-times#backlog" className="link font-semibold">
                    Every form&apos;s backlog
                  </IntentLink>
                </p>
              ) : null}{" "}
              </ShutOnWide>{" "}
              <PhonePart shutOn="wide" title="Every quarter" line={tableLine}>
                <h3 className="mt-8 font-heading text-xl font-bold sm:sr-only">Every quarter</h3>{" "}
                <PagedTable
                  className="mt-3"
                  label={`${page.form}, quarter by quarter`}
                  noun="quarters"
                  caption={<caption className="sr-only">{`${page.form}: received, approved, denied, decided and waiting each quarter, from USCIS's quarterly workbook`}</caption>}
                  tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
                  headClassName="dark border-b border-black bg-[#141414] text-foreground"
                  bodyClassName="figure-rows bg-card"
                  boxClassName="border-t-2 border-[var(--object-border)]"
                  columns={[
                    { key: "quarter", label: "Quarter", className: "px-3 py-3 max-[359px]:px-1.5 text-sm font-bold", keys: heldQuarters.map((t) => `${t.slot.fy}-${t.slot.quarter}`), descending: true },
                    { key: "received", label: "Received", className: FIGURE_TH, keys: heldQuarters.map((t) => t.received), descending: true, fold: true },
                    { key: "approved", label: "Approved", className: FIGURE_TH, keys: heldQuarters.map((t) => t.approved), descending: true },
                    { key: "denied", label: "Denied", className: FIGURE_TH, keys: heldQuarters.map((t) => t.denied), descending: true, fold: true },
                    { key: "decided", label: "Decided", className: FIGURE_TH, keys: heldQuarters.map((t) => t.completed), descending: true, fold: true },
                    { key: "waiting", label: "Waiting", className: FIGURE_TH, keys: heldQuarters.map((t) => t.pending), descending: true },
                    ...(medians.size > 0
                      ? [{ key: "median", label: "Median months", className: FIGURE_TH, keys: heldQuarters.map((t) => medians.get(`${t.slot.fy}-${t.slot.quarter}`) ?? null), fold: true } satisfies PagedColumn]
                      : []),
                  ]}
                  rows={heldQuarters.map((t) => {
                    const midMonths = medians.get(`${t.slot.fy}-${t.slot.quarter}`);
                    return (
                      <tr key={slotShort(t.slot)}>
                        <th scope="row" className="max-sm:align-top sm:whitespace-nowrap">
                          {slotShort(t.slot)}{" "}
                          <FoldedFigures across
                            wrap
                            items={[
                              { key: "received", label: "Received", value: monthCount(t.received) },
                              { key: "denied", label: "Denied", value: monthCount(t.denied) },
                              { key: "decided", label: "Decided", value: monthCount(t.completed) },
                              { key: "median", label: "Median months", value: medians.size === 0 ? null : midMonths === undefined ? "Not given" : monthsLabel(midMonths) },
                            ]}
                          />
                        </th>
                        <td className="max-sm:hidden">{monthCount(t.received)}{" "}</td>
                        <td>{monthCount(t.approved)}{" "}</td>
                        <td className="max-sm:hidden">{monthCount(t.denied)}{" "}</td>
                        <td className="max-sm:hidden">{monthCount(t.completed)}{" "}</td>
                        <td className="font-bold">{monthCount(t.pending)}{" "}</td>
                        {medians.size > 0 ? (
                          <td className="max-sm:hidden">{midMonths === undefined ? "Not given" : monthsLabel(midMonths)}{" "}</td>
                        ) : null}
                      </tr>
                    );
                  })}
                />{" "}
                {medians.size > 0 && lines.length > 1 ? (
                  <p className="mt-2 text-sm text-soft">{keepWhole(`Median months are for ${lead!.line.label}.`)}</p>
                ) : null}{" "}
                <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <CsvLink
                    filename={`uscis-${page.slug}-by-quarter.csv`}
                    csv={toCsv(
                      {
                        filename: "",
                        header: ["Fiscal quarter", "Received", "Approved", "Denied", "Completed", "Pending at the quarter's end", ...(medians.size > 0 ? ["Median months"] : [])],
                        row: (t: (typeof heldQuarters)[number]) => [
                          `FY${t.slot.fy} Q${t.slot.quarter}`,
                          t.received,
                          t.approved,
                          t.denied,
                          t.completed,
                          t.pending,
                          ...(medians.size > 0 ? [medians.get(`${t.slot.fy}-${t.slot.quarter}`) ?? null] : []),
                        ],
                      },
                      heldQuarters,
                    )}
                  />{" "}
                  <IntentLink href={searchRows("uscis-form-quarters", { form: page.form })} className="link inline-flex min-h-11 items-center font-semibold">
                    {keepWhole(`Every ${page.form} quarter in the search`)}
                  </IntentLink>
                </div>
              </PhonePart>
            </div>
          </PageSection>{" "}
          {categoryRows.length > 0 ? (
            <PageSection foldOnPhone
              id="categories"
              title="Work permits by eligibility category"
              foldLine={categoryLine}
              lede={`Counts for the quarter ended ${longDate(categoryRows[0]!.quarterEnd)}, from USCIS.`}
            >
              <WorkPermitCategories rows={categoryRows} />
            </PageSection>
          ) : null}{" "}
          {optNow ? (
            <PageSection foldOnPhone
              id="opt"
              title="OPT and STEM OPT work permits"
              foldLine={optLede(optNow)}
              lede={optLede(optNow)}
            >
              {optLine ? (
                <div className="mb-5 max-w-3xl">
                  <PostedLineFigure line={optLine} />
                </div>
              ) : null}{" "}
              <SearchParamsBoundary>
                <OptWorkPermits quarters={optQuarters} search={searchOn()} />
              </SearchParamsBoundary>{" "}
              <p className="mt-3 flex max-w-3xl flex-wrap gap-x-6 text-base leading-relaxed">
                <IntentLink href="/opt-tracker" className="link font-bold inline-flex min-h-11 items-center">
                  <span>The OPT tracker</span>
                </IntentLink>{" "}
                <IntentLink href="/premium-processing" className="link font-bold inline-flex min-h-11 items-center">
                  <span>Premium processing for OPT and STEM OPT</span>
                </IntentLink>
              </p>
            </PageSection>
          ) : null}{" "}
          {pendingNow && firstCards ? (
            <PageSection foldOnPhone
              id="pending-days"
              title="Pending work permits, by how long they've waited"
              foldLine={`${formatInt(firstCards.all)} first applications pending on ${longDate(pendingNow.end)}.`}
              lede={`${formatInt(firstCards.all)} first work permit applications were pending on ${longDate(pendingNow.end)}, and ${formatInt(firstCards.long)} of them had waited ${LONG_WAIT_DAYS} days or more.`}
            >
              <SearchParamsBoundary>
                <PendingWorkPermits quarters={pending} search={searchOn()} />
              </SearchParamsBoundary>
            </PageSection>
          ) : null}{" "}
            </>
          ) : (
            <>
              <WaitAnswers form={page.form} />
            </>
          )}{" "}
      {month && monthly && monthRows.length > 0 ? (
        <PageSection
          id="monthly"
          foldOnPhone
          foldOnWide
          title="Each month, as USCIS reports it to Congress"
          foldLine={
            monthNow && monthNow.approved !== null && monthNow.denied !== null
              ? `${formatInt(monthNow.approved + monthNow.denied)} decided in ${monthWords(monthRows[0]!.month)}.`
              : undefined
          }
          lede={`${page.form === "I-485" ? "Employment-based I-485s" : `Every ${page.form}`}: what came in, what USCIS decided and what was still waiting at each month's end, from the monthly report USCIS files with Congress.`}
        >
          <MonthlyDecisionBars
            months={everyMonth(monthly, month)}
            nouns={monthWhat}
            label={`${monthWhat} USCIS decided each month, approved and denied, from its monthly report to Congress`}
            className="mb-8"
            hrefFor={(m) => searchRows("uscis-monthly-forms", { form: page.form, ...(page.form === "I-485" ? { basis: "Employment" } : {}), month: m })}
          />{" "}
          <PagedTable
            label={`${monthWhat}, month by month`}
            noun="months"
            caption={<caption className="sr-only">{`${monthWhat} received, approved, denied and pending each month, from USCIS's monthly report to Congress`}</caption>}
            tableClassName="w-full border-collapse text-left text-base sm:min-w-[720px]"
            headClassName="dark border-b border-black bg-[#141414] text-foreground"
            bodyClassName="figure-rows bg-card"
            boxClassName="border-t-2 border-[var(--object-border)]"
            columns={[
              { key: "month", label: "Month", className: "px-3 py-3 max-[359px]:px-1.5 text-sm font-bold", keys: monthRows.map((r) => r.month), descending: true, date: true },
              { key: "received", label: "Received", className: FIGURE_TH, keys: monthHeld.map((p) => p?.received ?? null), descending: true, fold: true },
              { key: "approved", label: "Approved", className: FIGURE_TH, keys: monthHeld.map((p) => p?.approved ?? null), descending: true },
              { key: "denied", label: "Denied", className: FIGURE_TH, keys: monthHeld.map((p) => p?.denied ?? null), descending: true, fold: true },
              { key: "share", label: "Denied of decided", className: FIGURE_TH, keys: monthHeld.map((p) => (p ? deniedShare(p) : null)), descending: true, fold: true },
              { key: "pending", label: "Pending", className: FIGURE_TH, keys: monthHeld.map((p) => p?.pending ?? null), descending: true },
              { key: "over6", label: "Over six months", className: FIGURE_TH, keys: monthHeld.map((p) => p?.pending_6mo ?? null), descending: true, fold: true },
              { key: "avg", label: "Average months", className: FIGURE_TH, keys: monthHeld.map((p) => p?.avg_months ?? null), descending: true, fold: true },
            ]}
            rows={monthRows.map(({ month: m, point: p }) =>
              p ? (
                <tr key={m}>
                  <th scope="row" className="max-sm:align-top">
                    {monthWords(m)}{" "}
                    <FoldedFigures across
                      wrap
                      items={[
                        { key: "received", label: "Received", value: monthCount(p.received) },
                        { key: "denied", label: "Denied", value: monthCount(p.denied) },
                        { key: "share", label: "Denied of decided", value: deniedShare(p) === null || p.denied === null || p.approved === null ? "Not given" : formatShareOf(p.denied, p.approved + p.denied) },
                        { key: "over6", label: "Over six months", value: monthCount(p.pending_6mo) },
                        { key: "avg", label: "Average months", value: p.avg_months === null ? "Not given" : p.avg_months.toFixed(1) },
                      ]}
                    />
                  </th>
                  <td className="max-sm:hidden">{monthCount(p.received)}{" "}</td>
                  <td>{monthCount(p.approved)}{" "}</td>
                  <td className="max-sm:hidden">{monthCount(p.denied)}{" "}</td>
                  <td className="max-sm:hidden">
                    {(() => {
                      const sh = deniedShare(p);
                      return sh === null || p.denied === null || p.approved === null ? "Not given" : formatShareOf(p.denied, p.approved + p.denied);
                    })()}{" "}
                  </td>
                  <td className="font-bold">{monthCount(p.pending)}{" "}</td>
                  <td className="max-sm:hidden">{monthCount(p.pending_6mo)}{" "}</td>
                  <td className="max-sm:hidden">{p.avg_months === null ? "Not given" : p.avg_months.toFixed(1)}{" "}</td>
                </tr>
              ) : (
                <tr key={m}>
                  <th scope="row">{monthWords(m)}{" "}</th>
                  <td colSpan={7} className="text-left text-soft max-sm:[display:table-cell]">
                    USCIS&apos;s data page doesn&apos;t list this month&apos;s report.{" "}
                  </td>
                </tr>
              ),
            )}
          />{" "}
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <CsvLink
              filename={`uscis-${page.slug}-by-month.csv`}
              csv={toCsv(
                {
                  filename: "",
                  header: ["Month", "Received", "Approved", "Denied", "Pending", "Pending over six months", "Average months to complete"],
                  row: (r: (typeof monthRows)[number]) => [r.month, r.point?.received ?? null, r.point?.approved ?? null, r.point?.denied ?? null, r.point?.pending ?? null, r.point?.pending_6mo ?? null, r.point?.avg_months ?? null],
                },
                monthRows,
              )}
            />{" "}
            <IntentLink href={searchRows("uscis-monthly-forms", { form: page.form })} className="link inline-flex min-h-11 items-center font-semibold">
              {keepWhole(`Every ${page.form} month in the search`)}
            </IntentLink>
          </div>{" "}
          {page.form === "I-485" && monthly.newest ? (
            <ScrollBox cue label={`Every I-485 basis in ${monthWords(monthly.newest)}`} className="mt-6 border-t-2 border-[var(--object-border)]">
              <table className="w-full sm:min-w-[560px] border-collapse text-left text-base">
                <caption className="sr-only"><KeepWhole>{`Every I-485 basis USCIS reports, ${monthWords(monthly.newest)}`}</KeepWhole></caption>
                <thead className="dark border-b border-black bg-[#141414] text-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-3 text-sm font-bold">{`Basis, ${monthWords(monthly.newest)}`}{" "}</th>
                    <th scope="col" className="px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold max-sm:hidden">Received{" "}</th>
                    <th scope="col" className="px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold">Approved{" "}</th>
                    <th scope="col" className="px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold max-sm:hidden">Denied{" "}</th>
                    <th scope="col" className="px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold">Pending{" "}</th>
                  </tr>
                </thead>
                <tbody className="bg-card">
                  {monthly.lines
                    .filter((l) => l.form === "I-485")
                    .map((l) => ({ l, p: l.points.find((x) => x.month === monthly.newest) ?? null }))
                    .filter((x) => x.p !== null)
                    .sort((a, b) => (b.p!.pending ?? 0) - (a.p!.pending ?? 0))
                    .map(({ l, p }) => (
                      <tr key={l.line} className="border-t-2 border-border/30 max-sm:[&>td]:align-top">
                        <th scope="row" className="px-3 py-3 max-[359px]:px-1.5 font-semibold max-sm:align-top">
                          {l.basis || l.line}{" "}
                          <FoldedFigures
                            wrap
                            items={[
                              { key: "received", label: "Received", value: monthCount(p!.received) },
                              { key: "denied", label: "Denied", value: monthCount(p!.denied) },
                            ]}
                          />
                        </th>
                        <td className="px-3 py-3 max-[359px]:px-1.5 text-right tabular-nums max-sm:hidden">{monthCount(p!.received)}{" "}</td>
                        <td className="px-3 py-3 max-[359px]:px-1.5 text-right tabular-nums">{monthCount(p!.approved)}{" "}</td>
                        <td className="px-3 py-3 max-[359px]:px-1.5 text-right tabular-nums max-sm:hidden">{monthCount(p!.denied)}{" "}</td>
                        <td className="px-3 py-3 max-[359px]:px-1.5 text-right font-bold tabular-nums">{monthCount(p!.pending)}{" "}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </ScrollBox>
          ) : null}{" "}
          {page.form === "I-485" ? (
            <IntentLink href="/refugee-asylee-green-cards" className="link mt-2 inline-flex min-h-11 items-center font-semibold">
              Refugee, asylum and Cuban cases, month by month
            </IntentLink>
          ) : null}{" "}
          <FinePrint summary="What the average means, and its source" className="mt-3">
          <p>
            {`The average counts months from receipt to decision over every case USCIS finished that month. USCIS says it may differ from the processing times it posts, which give the time for 8 cases in 10. USCIS also revises past months, so a month can change after it's first published. ${monthly.missing.length > 0 ? `Its data page doesn't list ${monthly.missing.length} of the months between ${monthWords(monthly.months[0]!)} and ${monthWords(monthly.newest ?? monthly.months[monthly.months.length - 1]!)}. ` : ""}From`}{" "}
            <a href="https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data" target="_blank" rel="noopener noreferrer" className="link">
              USCIS&apos;s data page
            </a>
            .
          </p>
          </FinePrint>
        </PageSection>
      ) : null}{" "}
      {longView ? (
        <YearsOfCases
          years={longView}
          title={yearsTitle(page.form, longView)}
          line={yearsFaq?.a}
          forms={`${page.form}s`}
          subject="USCIS"
          where="at USCIS"
          rowsHref={searchRows("uscis-form-quarters", { form: page.form })}
          row
          form={page.form}
        />
      ) : null}{" "}
      <PetitionsByYear family="u_visa" data={uFigures} />{" "}
      <PetitionsByYear family="t_visa" data={tFigures} />{" "}
      <PetitionsByYear family="vawa" data={vawaFigures} />{" "}
      <PetitionsByYear family="sij" data={sijFigures} />{" "}
      <SijWaits timing={sijTiming} />{" "}
      {waiverForm ? <WaiverFigures form={waiverForm} data={waivers} /> : null}{" "}
      {eb5Form ? <Eb5Investment /> : null}{" "}
      {eb5Form ? <Eb5Figures form={eb5Form} data={eb5} /> : null}{" "}
      {i130Moved ? (
        <PhonePart row shutOn="both" title={I130_MOVED_QUESTION} line={movedLine}>
          <div className="[&>section]:mt-4 [&>section>h3]:sr-only">
            <I130Moved move={i130Moved} />
          </div>
        </PhonePart>
      ) : null}{" "}
      {ownForm ? <FormTimelines form={ownForm} name={page.form} view={formList} /> : null}{" "}
      {asylumShared ? <AsylumReported figures={asylumFigures} /> : null}{" "}
      {asylumOffices ? <AsylumOffices {...asylumOffices} /> : null}{" "}
      {page.form === "I-589" ? <AsylumByOffice /> : null}{" "}
      {page.form === "I-589" ? <AsylumHistory rows={asylumMonths} /> : null}{" "}
      {page.form === "I-589" ? <FearScreenings rows={fearMonths} /> : null}{" "}
      {annualFear.length ? <FearNational years={annualFear} /> : null}{" "}
      {courtDoc ? <AsylumCourts doc={courtDoc} /> : null}{" "}
      {officeCounts ? <I130Offices data={officeCounts} form={page.form === "N-400" ? "N-400" : "I-130"} /> : null}{" "}
      {page.form === "I-130" ? (
        <PhonePart shutOn="wide" title={FAMILY_PAROLE_QUESTION} line={FAMILY_PAROLE_ANSWER}>
          <div className="sm:[&>section]:mt-4 sm:[&>section>h3]:sr-only">
            <FamilyParoleEnded />
          </div>
        </PhonePart>
      ) : null}{" "}
      {page.form === "I-129F" ? <K1ReportedWaits /> : null}{" "}
      {page.noTime && factsheet.length > 0 && history ? (
        <PageSection
          id="history"
          foldOnPhone
          foldOnWide
          title="Medians from FY2016"
          foldLine={historyLine}
          lede="The only longer history USCIS has published for its medians, one figure a fiscal year."
        >
          <ul className={factsheet.length > 1 ? "grid grid-cols-1 gap-6 md:grid-cols-2" : "grid grid-cols-1"}>
            {factsheet.map(({ line, cols }) => (
              <Fragment key={line.key}>
                <li className="object min-w-0 p-4 sm:p-5">
                  <p className="font-heading text-lg font-bold">{keepWhole(line.label)}{" "}</p>{" "}
                  <ColumnChartClient
                    columns={cols}
                    label={`${page.form}, ${line.label}: median months each fiscal year, FY2016 to FY2024`}
                    first={cols[0]!.label}
                    last={cols[cols.length - 1]!.label}
                    unit="months"
                    showMax={false}
                    fitTops
                    lastTop
                    className="mt-3"
                  />
                </li>
              </Fragment>
            ))}
          </ul>{" "}
          <p className="mt-3 text-sm text-soft">
            FY2024 there covers October 2023 to January 2024 only (hatched), as USCIS&apos;s factsheet says. The factsheet is dated{" "}
            {longDate(history.asOf) ?? history.asOf}.
          </p>
        </PageSection>
      ) : null}{" "}
      {i407 ? (
        <PageSection
          id="by-office"
          title="Green cards given up, by USCIS office"
          lede={`Forms I-407 that USCIS's offices abroad processed from the quarter ending ${longDate(i407.first)} to the quarter ending ${longDate(i407.last)}, in its fiscal years (October to September).`}
        >
          <I407Offices offices={i407.offices} years={i407.years} />
        </PageSection>
      ) : null}{" "}
        </>
      }
      how={
        <>
      {/* What the form is and who files it: someone here already holds one, so it waits here, under the figures. */}
      <div className="mb-6 max-w-3xl">
        <p className="text-lg font-semibold">{page.name}</p>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">{keepWhole(page.who)}</p>
      </div>{" "}
      {page.form === "I-140" || page.form === "I-485" ? (
        <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
          <FormPicture form={page.form} />{" "}
          {page.form === "I-485" ? <FormPicture form="card" title="What it ends with" /> : null}
        </div>
      ) : null}{" "}
      {page.postedOnly && !page.noTime ? (
        <FinePrint summary="Why there's no median here" className="mt-2">
          <p className="max-w-2xl text-base leading-relaxed">
            <KeepWhole>{`USCIS's quarterly workbook, which gives most forms a median and a count of cases waiting, has no row of its own for the ${page.form}. The time its processing-times page posts is its only figure for it.`}</KeepWhole>
          </p>
        </FinePrint>
      ) : page.noTime ? (
        <FinePrint summary="Why there's no processing time here" className="mt-2">
          <p className="max-w-2xl text-base leading-relaxed">
            <KeepWhole>{`USCIS posts no processing time for the ${page.form} on its processing-times page, and it publishes no median for it. The counts above are what it does publish.`}</KeepWhole>
          </p>
        </FinePrint>
      ) : categories.length > 0 ? (
        <FinePrint summary="Why USCIS's own case page shows a different time" className="mt-2">
          <p className="max-w-2xl text-base leading-relaxed">
            The median is the time half of the cases USCIS finished in a quarter took, over every category together. Its
            processing-times page prints a different figure, the time within which it finished 80% of recent cases, one
            for each category, so the two rarely match. Both are USCIS&apos;s
            {isI140 ? (
              <>
                , and{" "}
                <IntentLink href="/uscis-processing-times" className="link">
                  the hub
                </IntentLink>{" "}
                <KeepWhole>{"sets them side by side for the I-140."}</KeepWhole>
              </>
            ) : (
              "."
            )}
          </p>
        </FinePrint>
      ) : null}{" "}
        </>
      }
      questions={
        faqs.length > 0 ? (
          <>
            <ul className="mt-2 space-y-2 text-base">
              {isI130 ? (
                <li>
                  <a href={`#${IR_F2A_ANCHOR}`} className="link inline-flex min-h-11 items-center">
                    {keepWhole(IR_F2A_FAQ.q)}
                  </a>{" "}
                </li>
              ) : null}{" "}
              {yearsFaq ? (
                <li>
                  <a href={`#${YEARS_ID}`} className="link inline-flex min-h-11 items-center">
                    {keepWhole(yearsFaq.q)}
                  </a>{" "}
                </li>
              ) : null}{" "}
              {waitAnswers(page.form).map((a) => (
                <li key={a.id}>
                  <a href={`#${a.id}`} className="link inline-flex min-h-11 items-center">
                    {keepWhole(a.question)}
                  </a>{" "}
                </li>
              ))}
            </ul>{" "}
            {isI140 ? <FaqList items={i140QueueFaqs(queue)} /> : null}
          </>
        ) : (
          <p className="mt-2 text-base">{keepWhole(`Each figure's source is under Sources and dates.`)}</p>
        )
      }
      sources={
        <>
  <GuidesFor page={`/uscis-processing-times/${page.slug}`} />{" "}
  <DataProvenance
    datasets={[...(page.postedOnly ? [] : ["uscis-form-quarters"]), "uscis-posted-times", ...(waiverForm ? ["uscis-waivers"] : []), ...(isI140 ? (["uscis-i140-counts"] as const) : []), ...(owed.length > 0 ? ["uscis-net-backlog"] : []), ...(pendingNow ? ["uscis-i765-pending-days"] : []), ...(sampleSection || isPremiumForm(page.form) ? ["uscis-sample"] : []), ...(asylumMonths.length ? ["uscis-asylum-office-months"] : []), ...(fearMonths.length ? ["uscis-fear-office-months"] : []), ...(annualFear.length ? [ANNUAL_REPORT_DATASET] : []), ...(i407 ? (["uscis-i407-offices"] as const) : [])]}
  />
        </>
      }
      end={
        <>
      {page.form === "I-485" || page.form === "I-140" ? <UpdatesHere group={{ form: page.form }} /> : null}{" "}
      <SilentUpdateLink className="mt-10 max-w-3xl" />{" "}
      <PageSection id="next" title="Where to go next" foldOnPhone foldOnWide foldLine="Tools for your own case, and every other form.">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            // The calendar works from USCIS's posted times: a form with none would open on another form's.
            ...(categories.length > 0 && posted
              ? [{ href: `/tools/uscis-case-inquiry?form=${encodeURIComponent(page.form)}`, label: `Your own ${page.form} on the calendar, and the day you can ask USCIS` }]
              : []),
            ...(postedAtCenters(fresh).some((r) => r.form === page.form)
              ? [{ href: "/uscis-processing-times#scops", label: "Every form's posted time at SCOPS and the service centers" }]
              : []),
            ...page.links,
          ].map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>{" "}
        <p className="mt-6 text-sm font-bold">Other forms</p>{" "}
        <ul className="mt-2 flex flex-wrap gap-2">
          {others.map((p) => (
            <Fragment key={p.slug}>
              <li>
                <IntentLink href={`/uscis-processing-times/${p.slug}`} className="form-chip">
                  {p.form}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}
      {/* A person's own road as a picture to share, on the forms people watch while an I-485 is pending. */}
      {page.form === "I-485" || page.form === "I-765" ? <TimelinePictureLink className="mt-14" /> : null}{" "}
        </>
      }
    />
  );
}
