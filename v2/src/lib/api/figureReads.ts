/**
 * The figure reads behind API 1.2: USCIS's own I-140 and I-485 figures, the receipt-number sample, the consulates,
 * the timelines people reported and the estimates' own record. Each is built from the reads the site's pages use,
 * and /v1, /mcp and the chat all call these, so an endpoint, its tool and its page can't disagree.
 *
 * AGGREGATES ONLY. The sample's answers carry counts and shares by block, month and form. A receipt number never
 * leaves this module: `noReceipts` refuses any answer holding one, and the tests feed it one. The timelines carry
 * the stored summaries, whose small groups are already withheld, and the short names the page shows for sources.
 *
 * A PART THAT CAN'T BE READ IS NAMED. An answer built from several reads lists the ones that failed in `unreadable`
 * and sends null for them, never an empty list that reads as "none". With every part failed it throws, which the
 * route answers as a 500 that isn't counted.
 *
 * The figures change at most daily, so each answer is kept in memory for a few minutes per copy of the site.
 */
import "server-only";

import { approvalDay } from "@convex/lib/blockApprovals";
import { monthYear, shiftMonth } from "@convex/lib/months";

import { I485_KINDS_NOTE, mixesKinds } from "@/lib/i485Kinds";
import { SITE_URL } from "@/lib/constants/site";
import { postStatusOut } from "@/lib/consular/postStatus";
import { monthsBehind, IV_CATEGORIES, postSlug, type IvCell } from "@/lib/consular/scheduling";
import {
  BORDER_WAITS_PATH,
  CROSSINGS,
  crossingAnswer,
  crossingBySlug,
  crossingHref,
  crossingNamed,
  headlineLane,
  isCurrent,
  nearby,
  portNow,
  usualByHour,
  type Crossing,
  type LaneNow,
} from "@/lib/borderWaits";
import { getBorderNow, getBorderUsual } from "@/lib/db/borderWaits";
import { getAirportDetail, getAirportsRecent, getAirportWindow } from "@/lib/db/airportWaits";
import {
  AIRPORTS,
  AIRPORT_WAITS_PATH,
  airportAnswer,
  airportBySlug,
  airportHref,
  bestAndWorst,
  enoughAverage,
  halfWaitedWords,
  nearbyAirports,
  usualByHour as airportByHour,
  type Airport,
  type Sums,
} from "@/lib/airportWaits";
import { NEXT_CODES_DAY, NEXT_CODE_ROWS } from "@/lib/uscis/nextCodes";
import { accountCode } from "@/lib/uscis/accountCodes";
import { DV_ANSWER, DV_FAQS, DV_READ_DAY, DV_SOURCES } from "@/lib/diversityVisa";
import { PAROLE_ANSWER, PAROLE_FAQS, PAROLE_PROGRAMS, PAROLE_READ_DAY, PAROLE_SOURCES } from "@/lib/paroleStatus";
import { getRefugeeAdmissions } from "@/lib/db/refugees";
import { monthsReached, nationalityRows, refugeeAnswer, REFUGEE_CEILING, REFUGEE_DETERMINATION, REFUGEE_FAQS, REFUGEE_PAGE, REFUGEE_REPORT_PAGE } from "@/lib/refugees";
import { VISA_TIME_PAGES } from "@/lib/siteMap";
import { VISA_CLASS_PAGES, type VisaClassPageDef } from "@/lib/visaClasses";
import { formFactsOf } from "@/lib/formFacts";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { closureText, courtHref, shownCourts, type EoirCourt, type EoirDoc, type EoirFigures, type ShownCourt } from "@/lib/eoirCourts";
import { MIN_SHARE_DECISIONS, judgeHref, judgeShares, judgeYears, judgesAt, shownJudges, type ShownJudge } from "@/lib/eoirJudges";
import { getConsularIndex, getPostDetail, getWorkPosts, type PostSummary } from "@/lib/db/consularPosts";
import { refusalSummary, refusalsYear } from "@/lib/db/visaRefusals";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { postNiv } from "@/lib/db/nivIssuances";
import { CONSULAR_PAUSE, pauseActive, SEVENTY_FIVE, SEVENTY_FIVE_KEYS, type ConsularPause } from "@/lib/consular/facts";
import { isPostPage, postsNamed } from "@/lib/consular/postNamed";
import { PAUSE_CHART_FROM } from "@/lib/consular/seventyFive";
import { issuedByPauseGroup } from "@/lib/db/visaIssuances";
import { TRAVEL_BAN, TRAVEL_BAN_COUNTRIES } from "@/lib/travelBan";
import { k1Months } from "@/lib/consular/niv";
import { holdsAt, type HoldFigures, type VisaHolds } from "@/lib/visaHolds";
import { nextInterviewsAt } from "@/lib/visaWaits";
import { getReportedOverview } from "@/lib/db/communityReports";
import { getEstimateChecks } from "@/lib/db/estimateChecks";
import { getEstimatorBacktest, getScorecardSummary } from "@/lib/db/predictions";
import type { NvcReading } from "@/lib/nvcTimes";
import { doc, getFreshness, getI140Trends, getI485Trend } from "@/lib/db/publicData";
import { ASYLUM_COUNTS } from "@/lib/asylumOfficeCounts";
import { getAsylumFigures, getFamilySummary, getOfficeFamilySummary, getOfficeSummary, getPostSummary, getReportedSummary, getStepChoices, getStepPlaces, getStepTimes, getUpdateKeys, readUpdates } from "@/lib/db/reportedSummary";
import { placeName, type PlaceRow } from "@/lib/stepPlaces";
import { parseStepAsk } from "@/lib/stepTimes";
import { parseTimeFrame, timeFrameDays, timeFrameKey } from "@/lib/timeFrame";
import { getDailyMoves, getDecisionLetters, getFiledMonths, getFormDecisions, getFormPace, getMonthSoFar, getOpenOdds, getTwoWeeks, getWeeklyWaits } from "@/lib/db/uscisDecisions";
import { FILED_WITH } from "@/lib/i485FiledWith";
import { HALF_LATER, outlookSet, type FormOutlook } from "@/lib/monthAhead";
import { decisionsOver, EVERY_FORM } from "@/lib/decisionsOverTime";
import { getI140Snapshot } from "@/lib/db/uscisI140";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { shortNote } from "@/lib/i485/releases";
import { wageLevelsInState } from "@/lib/db/reference";
import { lcaWageSpread } from "@/lib/db/lcaWageSpread";
import { employerJob, employerJobsPage, RECENT } from "@/lib/db/employerJobs";
import { withheldBySlug } from "@/lib/privacy/withheld";
import { getPostedBefore, getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { getRfeMonths, getRfeSummary } from "@/lib/db/uscisRfe";
import {
  getDacaActive,
  getDacaRequestPlaces,
  getDacaRequests,
  getEb5Receipts,
  getHumanitarianPetitions,
  getSijTiming,
  getTpsApplications,
  getWaiverApplications,
} from "@/lib/db/uscisFigures";
import { WITHHELD_REASON, type UscisFigure } from "@/lib/uscisFigures";
import { QUARTERLY_FAMILIES, type QuarterlyFamily } from "@/lib/api/quarterlyFamilies";
import { RFE_VISAS, monthKey, monthsFor, totals, visaLabel, yearsFor, type RfeTotals } from "@/lib/uscisRfe";
import { USCIS_CHARTS_URL } from "@/lib/uscisCharts";
import { getUscisChartMonths } from "@/lib/uscisChartsFetch";
import { officePace } from "@/lib/i130Moved";
import { weekPair, type TwoWeeksDoc } from "@/lib/uscisWeeks";
import type { FilingRecord } from "@/lib/dacaRecord";
import { waitsOf, type WaitsShown } from "@/lib/weeklyWaits";
import { decisionLetters, LETTERS_CAUTION, type DecisionLetters } from "@/lib/decisionLetters";
import { finishedMoves, movesByKind, type MovesDay } from "@/lib/uscisMoves";
import { filedRecord, isFiledForm, type FiledRecord } from "@/lib/filedMonths";
import { paceOf, paceSentence, paceTitle } from "@/lib/formPace";
import { monthPace, officialMonth, whoseTurn } from "@/lib/uscisMonthPace";
import { daysBetween, easternDay } from "@convex/lib/time";
import { asylumOfficeServing } from "@/lib/asylumOffices";
import { getFormEditions } from "@/lib/db/formEditions";
import { editionNow, editionState } from "@/lib/formEditions";
import { IMMIGRATION_STATES, immigrationStatePath } from "@/lib/immigrationStates";
import { asylumOfficesFor, SERVICE_AREAS_AS_OF, servingOffices } from "@/lib/stateOffices";
import { FORM_FACTS } from "@/lib/uscisFormFacts";
import { PREFIX_DIGITS, pickZip } from "@/lib/zipAnswer";
import { ZIP_AREAS_AS_OF, postedTimeAt, zipGroup } from "@/lib/zipOffices";
import { getN400Counts } from "@/lib/db/n400Offices";
import { estimateN400Line, yearSpeed, type CountryMonth, type N400Line } from "@/lib/n400Line";
import { N400_CIVILIAN, WHOLE_COUNTRY, countryMonths, countsFor, n400Place, newFilerLines, officeQuarters, type N400Counts } from "@/lib/n400Offices";
import { filedMonthWords, nearlyAllDecided } from "@/lib/n400Words";
import { MONTH_FORMS, isMonthForm } from "@convex/lib/monthAlerts";
import { VISA_STATUSES, visaStatusWords, type VisaKind } from "@convex/lib/visaStatus";
import { FORM_PAGES, medianSentence, type FormPage } from "@/lib/uscisForms";
import { getEbAwaitingVisa, getI130Offices, getI130Where, getI485Offices, getUscisFormMedian, getUscisFormQuarter, getUscisFormRows, type UscisFormMedian } from "@/lib/db/uscisQuarterly";
import {
  getBlockMix,
  getBlockMoves,
  getEbSplit,
  getMixBlockTotals,
  getSampleBlocks,
  getPaperBlockFigures,
  getSampleMeta,
  getSampleMonths,
  getSamplePremium,
  getSampleRfe,
  getSampleSteps,
  getBlockApprovalDays,
  getBlockWholeDays,
  type BlockApprovalDay,
} from "@/lib/db/uscisSample";
import { FEE_SCHEDULE } from "@convex/lib/perm/calculators/greenCardFees";
import { PREMIUM_FORMS, isPremiumForm, premiumBusinessDays } from "@convex/lib/perm/calculators/premiumClock";
import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { DHS_PREMIUM_REFUNDS, premiumFigures, premiumLead, type PremiumClocksDoc } from "@/lib/premiumSample";
import { REPORT_KINDS } from "@/lib/reportedCases";
import type { PlaceSummary, ReportedSummary, SideFigure, StepFigure, WaitingSummary } from "@/lib/reportedSummary";
import type { Cell } from "@/lib/scorecard/score";
import { isSocCode, socGroup } from "@/lib/socCode";
import { entityHref } from "@/lib/entityPayload";
import { MIN_FOR_EMPLOYER_JOB } from "@/lib/wageStats";
import { softFail } from "@/lib/softRead";
import { ALL_CENTERS_CODE, centerHref } from "@/lib/serviceCenters";
import { FIELD_OFFICES, N400_OFFICES_PATH, fieldOfficeFor, isCenter, n400OfficeHref, officeByCode, officeCode, officeHref, officeKey, sourceCodes, type UscisOffice } from "@/lib/uscisOffices";
import { parseUpdatesAsk, updatesHref, updatesKey, type UpdatesGroup } from "@/lib/updateFigures";
import { CATEGORY_WORDS, CENTER_WORDS, groupWords } from "@/lib/updateGroups";
import { numberQuestions, updateSentences } from "@/lib/updateQuestions";
import { FAMILY_I485, type UscisPosted } from "@/lib/uscisPosted";
import { getNvcWaitingList } from "@/lib/db/nvcWaitingList";
import type { NvcWaitingListDoc } from "@/lib/nvcWaitingList";
import { monthsPhrase, quarterLabel, type OfficeRow } from "@/lib/uscisQuarterlyShape";
import { ebSplitShown, type EbSplit } from "@/lib/uscisEbSplit";
import { STEP_FORMS, STEP_LABEL, isYoung } from "@/lib/uscisSteps";
import {
  approvalsStopAfter,
  blockCoverage,
  blockFormChoices,
  blockForms,
  blockSeries,
  monthFigures,
  neighbours,
  neighboursIn,
  parseBlock,
  topForms,
  topFormsIn,
  type BlockFormChoice,
  type FormFigure,
  longWaits,
} from "@/lib/uscisSample";
import { lotteryByLevel } from "@/lib/h1bLottery";
import { H1B_LIMIT_LINK, h1bSixYear, permVerdict } from "@/lib/h1bSixYear";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { reportability } from "@/lib/wageStats";

import type { ReadResult } from "./reads";
import { TIME_WORDS, monthsAsked } from "./timeAsked";

/** A receipt number's shape: three letters and ten digits, the way USCIS prints one. */
export const RECEIPT_SHAPE = /[A-Za-z]{3}\d{10}/;

const bad = (message: string): ReadResult<never> => ({ ok: false, status: 400, code: "bad_request", message });
const notLoaded = (what: string): ReadResult<never> => ({
  ok: false,
  status: 503,
  code: "unavailable",
  message: `${what} aren't loaded right now. Try again later.`,
  retryAfter: 3600,
});

/** Refuse to send an answer holding anything shaped like a receipt number. A throw is a 500, never a leak. */
export function noReceipts<T>(result: ReadResult<T>): ReadResult<T> {
  if (result.ok && RECEIPT_SHAPE.test(JSON.stringify(result.data))) {
    throw new Error("figureReads refused an answer holding a receipt-shaped string");
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Kept a few minutes                                                  */
/* ------------------------------------------------------------------ */

const KEEP_MS = 10 * 60_000;
const KEEP_MAX = 256;
type Answer = ReadResult<Record<string, unknown>>;
const kept = new Map<string, { at: number; value: Answer }>();

/** One answer per key for KEEP_MS. Only an answer or a "no such record" is kept. A failure is asked again. */
async function keep(key: string, read: () => Promise<Answer>): Promise<Answer> {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.value;
  const value = await read();
  if (value.ok || value.status === 404) {
    if (kept.size >= KEEP_MAX) kept.delete(kept.keys().next().value!);
    kept.set(key, { at: Date.now(), value });
  }
  return value;
}

/** For the tests: forget every kept answer. */
export function forgetKeptFigures(): void {
  kept.clear();
}

/** Reads that may fail one by one: each failure is logged and named, and its part is null. */
function partsReader(where: string) {
  const unreadable: string[] = [];
  const errors: unknown[] = [];
  const soft = <T,>(name: string, p: Promise<T>): Promise<T | null> =>
    p.catch((err: unknown) => {
      softFail(`api/figureReads.${where}.${name}`, null)(err);
      unreadable.push(name);
      errors.push(err);
      return null;
    });
  /** Throws the first failure when every part failed, so the route answers 500 rather than an empty answer. */
  const settle = (total: number) => {
    if (errors.length > 0 && errors.length === total) throw errors[0];
  };
  return { unreadable, soft, settle };
}

/* ------------------------------------------------------------------ */
/* The receipt-number sample                                           */
/* ------------------------------------------------------------------ */

const SAMPLE_SOURCE =
  "PERM Tracker's large sample of USCIS receipts. Shares are estimates with a 95% margin.";
const FORM_RE = /^[A-Z]{1,3}-?\d{1,4}[A-Z]{0,3}$/;
/** What a block is, for a refusal: the one block rule's three runs (convex/lib/receiptBlocks.ts). Never echoes the input. */
const BLOCK_WORDS =
  "A block is the start of a receipt number: IOE and five digits (IOE09366), a center's letters and six digits for its lockbox numbers (EAC359021), or a center's letters, the year and a day for its day numbers (SRC25304). Never send a whole receipt number.";

/** "i485" or "I-485" as "I-485"; null for anything that isn't shaped like a USCIS form. */
export function formName(input: string | null | undefined): string | null {
  const s = (input ?? "").slice(0, 12).trim().toUpperCase();
  if (!FORM_RE.test(s)) return null;
  return s.includes("-") ? s : s.replace(/^([A-Z]+)(\d)/, "$1-$2");
}

const figureOut = (form: string, f: FormFigure) => ({ form, counted: f.counted, groups: f.groups });

/** The form asked for, or I-485 when it's held, or the most sampled form. */
function pickForm(asked: string | null, held: string[]): string | null {
  if (asked) return asked;
  return held.includes("I-485") ? "I-485" : (held[0] ?? null);
}

/** Blocks either side of `near` that a list asked for with it holds. */
export const NEAR_BLOCKS = 10;

/**
 * Every block holding the form, with its approved share: the chart's figures. The other groups are the one-block
 * answer's, so a whole list stays small enough for an assistant to read (every group made it 195 KB). With `near`,
 * only the blocks either side of that one.
 */
export async function readReceiptBlocks(formInput?: string | null, nearInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const asked = formInput ? formName(formInput) : null;
  if (formInput && !asked) return bad("form must be a USCIS form, like I-485 or I-765.");
  const near = nearInput ? nearInput.slice(0, 12).trim().toUpperCase() : null;
  const nearSeries = near ? parseBlock(near)?.series : null;
  if (near && !nearSeries) return bad(`near must be a block. ${BLOCK_WORDS}`);
  // The estimate covers online numbers only; a paper block's own counts are its one-block answer.
  if (near && nearSeries !== "online") {
    return bad(`The estimate this list draws from covers IOE blocks only, so near must be IOE and five digits. The cases checked so far in ${near} are at /v1/uscis/receipt-blocks/${near}.`);
  }
  return keep(`blocks:${asked ?? ""}:${near ?? ""}`, async () => {
    const [doc, meta] = await Promise.all([getSampleBlocks(), getSampleMeta().catch(softFail("api/figureReads.sampleMeta", null))]);
    if (!doc) return notLoaded("The sample's figures");
    const forms = topForms(doc, 12);
    const form = pickForm(asked, forms);
    const series = form ? blockSeries(doc, form) : [];
    if (!form || series.length === 0) {
      return { ok: false, status: 404, code: "not_found", message: `The sample counts no ${asked ?? "form"} in any block. Its forms: ${forms.join(", ")}.`, url: `${SITE_URL}/uscis-receipt-blocks` };
    }
    // The blocks either side of `near`, counted in the list of blocks that hold the form.
    const at = near ? series.findIndex((p) => p.block >= near) : -1;
    const mid = at < 0 ? series.length : at;
    const shown = near ? series.slice(Math.max(0, mid - NEAR_BLOCKS), mid + NEAR_BLOCKS + 1) : series;
    return noReceipts({
      ok: true,
      data: {
        form,
        forms,
        approvalsSeenUpTo: approvalsStopAfter(series),
        near,
        blocks: shown.map((p) => ({ block: p.block, counted: p.counted, approved: p.approved })),
        casesInSample: meta?.cases ?? null,
      },
      meta: { source: SAMPLE_SOURCE, asOf: doc.as_of, url: `${SITE_URL}/uscis-receipt-blocks` },
    });
  });
}

/** The block card's choices (every form together, then each form with enough cases), as counts and shares. */
const choiceOut = (c: BlockFormChoice) => ({
  form: c.key === "all" ? null : c.key,
  label: c.label,
  cases: c.mix.total,
  groups: c.mix.groups.map((g) => ({ group: g.key, label: g.label, cases: g.n, share: g.share, parts: g.parts.map(([label, n]) => ({ label, cases: n })) })),
  waiting: c.mix.waiting.map((w) => ({ step: w.label, cases: w.n, share: w.share })),
});

/** The block's employment-based I-485s as stored, with what the numbers do and don't settle in words. */
function ebOut(eb: { as_of: string; split: EbSplit | null }) {
  const s = eb.split;
  if (!ebSplitShown(s)) {
    return {
      asOf: eb.as_of,
      settled: false,
      i485: s?.i485 ?? null,
      filedWithJ: s?.filedWithJ ?? null,
      paired: s?.paired ?? null,
      chance: s?.chance ?? null,
      approved: null,
      waiting: null,
      deniedOrClosed: null,
      note: "USCIS's status page doesn't say whether an I-485 is employment-based or family-based, and in this block the receipt numbers don't settle it. USCIS's own figures by field office split the two, quarter by quarter (/v1/uscis/i485).",
    };
  }
  return {
    asOf: eb.as_of,
    settled: true,
    i485: s.i485,
    filedWithJ: s.filedWithJ,
    paired: s.paired,
    chance: s.chance,
    approved: s.approved,
    waiting: s.waiting,
    deniedOrClosed: s.closed,
    note: "An inference from the receipt numbers: an I-485J (the job offer supplement) filed right after its own I-485 marks that I-485 as employment-based. Shares are corrected for pairs that would line up by chance, each with its 95% range. It describes the block, never one case.",
  };
}

/** Plain words for a block with counts but no estimate: what the counts are, and what they aren't. */
function countsNote(series: string, every: boolean, estimated: boolean): string | null {
  if (estimated) return null;
  if (every) return "Every number in this block was checked, so these are counts of its cases, not estimates from a sample.";
  const why =
    series === "online"
      ? "The estimate holds no form in this block yet"
      : "PERM Tracker's estimate reaches a service center block once the sample covers it, and it hasn't reached this one yet";
  return `${why}, so there's no estimated share and no margin. These are counts of the cases checked so far. They aren't a random draw from the block, so they describe those cases only.`;
}

/** The days of approvals one block's answer carries, newest the sample's own day. */
const API_APPROVAL_DAYS = 28;

/**
 * Approvals on each of the API_APPROVAL_DAYS through the newest day counted, newest first, zeros included, for one form
 * or every form. Days before the block's approvals are whole are left out: they'd count too low.
 */
function approvalsByDay(days: BlockApprovalDay[], form: string | null, whole: { from: string; to: string }): { day: string; cases: number }[] {
  const byDay = new Map(days.map((d) => [d.day, form ? (d.forms.find((f) => f.form === form)?.n ?? 0) : d.n]));
  const out: { day: string; cases: number }[] = [];
  for (let back = 0; back < API_APPROVAL_DAYS; back++) {
    const day = approvalDay(whole.to, back);
    if (day < whole.from) break;
    out.push({ day, cases: byDay.get(day) ?? 0 });
  }
  return out;
}

/**
 * One block, online or paper, by the one block rule (convex/lib/receiptBlocks.ts): the estimate's forms with their
 * margins (online blocks the estimate holds), every case checked there by status (the card: every form together and
 * each form with enough cases, never summed), the employment-based I-485s (online), the newest moves and the blocks
 * either side. A paper lockbox block has the estimate once the draw reaches it; before that, counts, and the answer
 * says so in `countsNote`.
 */
export async function readReceiptBlock(blockInput: string, formInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  // The answer never repeats what was sent: a whole receipt number sent here stays out of every message.
  const block = blockInput.slice(0, 12).trim().toUpperCase();
  const parsed = parseBlock(block);
  if (!parsed) return bad(BLOCK_WORDS);
  const asked = formInput ? formName(formInput) : null;
  if (formInput && !asked) return bad("form must be a USCIS form, like I-485 or I-765.");
  return keep(`block:${block}:${asked ?? ""}`, async () => {
    const online = parsed.series === "online";
    // The estimate is an online block's answer, so its failure throws there; on paper the counts are the answer.
    // The rest are parts the answer can go without, each named in `unreadable` when it can't be read.
    const { unreadable, soft } = partsReader("block");
    const [doc, paperFigs, moves, mixRows, eb, runTotals, approvalDays] = await Promise.all([
      online ? getSampleBlocks() : soft("forms", getSampleBlocks()),
      // A paper lockbox block's own estimate, kept apart from the online blocks' (the page reads it the same way).
      online ? Promise.resolve(null) : soft("forms", getPaperBlockFigures(block)),
      soft("recentMoves", getBlockMoves(block)),
      online ? soft("checked", getBlockMix(block)) : getBlockMix(block),
      online ? soft("employmentBasedI485", getEbSplit(block)) : Promise.resolve(null),
      // A paper block's neighbours come from the stored counts of its run, drawn or not.
      online ? Promise.resolve(null) : soft("neighbours", getMixBlockTotals(parsed.head)),
      soft("approvalsByDay", Promise.all([getBlockApprovalDays(block, API_APPROVAL_DAYS), getBlockWholeDays(block)])),
    ]);
    if (online && !doc) return notLoaded("The sample's figures");
    // Null before the counts' first load (a block with none reads as an empty set): on paper they're the answer.
    if (!online && !mixRows) return notLoaded("The sample's block counts");
    const asOf = doc?.as_of ?? mixRows?.as_of ?? null;
    const figs = online ? doc?.by_block[block] : (paperFigs ?? doc?.by_block[block]);
    const forms = figs ? blockForms(figs) : [];
    const coverage = blockCoverage(figs, block);
    const choices = mixRows ? blockFormChoices(mixRows.byForm) : [];
    const checkedCases = choices[0]?.mix.total ?? 0;
    const near = online
      ? doc
        ? neighbours(doc, block)
        : { before: null, after: null }
      : neighboursIn(Object.keys(runTotals ?? {}).filter((b) => (runTotals?.[b] ?? 0) > 0), block);
    const url = `${SITE_URL}/uscis-receipt-blocks/${block}`;
    if (forms.length === 0 && checkedCases === 0) {
      // Nothing to show because a part couldn't be read is never "no cases": asked again, never kept as a 404.
      if (unreadable.includes("forms") || unreadable.includes("checked")) return notLoaded("The block's figures");
      const around = [near.before, near.after].filter(Boolean).join(" and ");
      return {
        ok: false,
        status: 404,
        code: "not_found",
        message: `The sample holds no cases in ${block} yet.${around ? ` The nearest blocks with cases: ${around}.` : ""}`,
        url: `${SITE_URL}/uscis-receipt-blocks`,
      };
    }
    const estimated = forms.length > 0;
    return noReceipts({
      ok: true,
      data: {
        block,
        series: parsed.series,
        numbers: parsed.size,
        estimated,
        forms: unreadable.includes("forms") ? null : forms.map((f) => figureOut(f.form, f.figure)),
        countsNote: checkedCases > 0 ? countsNote(parsed.series, coverage.every, estimated) : null,
        checked:
          mixRows && checkedCases > 0
            ? {
                asOf: mixRows.as_of,
                every: coverage.every,
                numbersChecked: coverage.checked ?? null,
                received: coverage.received ?? null,
                cases: checkedCases,
                choices: choices.map(choiceOut),
              }
            : null,
        // Only once the night's split exists, and only beside the estimate's I-485s, as the page shows it.
        employmentBasedI485: eb && forms.some((f) => f.form === "I-485") ? ebOut(eb) : null,
        before: near.before,
        after: near.after,
        approvalsByDay: approvalDays?.[1] && coverage.every ? approvalsByDay(approvalDays[0], asked, approvalDays[1]) : null,
        recentMoves: moves ? moves.map((m) => ({ day: m.on_day, form: m.form, movedTo: m.to_grp, cases: m.n })) : null,
        unreadable,
      },
      meta: { source: SAMPLE_SOURCE, asOf, url },
    });
  });
}

const STEPS_SOURCE =
  "PERM Tracker's large sample of USCIS receipts: how long each step took for the cases the sample watched begin it. Each median carries a 95% range.";

/**
 * How long each USCIS step takes, from the receipts the sample watched move (perm_docs 'uscis_sample_steps', worked out
 * each night by scripts/lib_step_times.py), for one form or every form, every office together or one office. Counts
 * and days only: no receipt number.
 */
export async function readStepTimes(args: { form?: string | null; office?: string | null } = {}): Promise<ReadResult<Record<string, unknown>>> {
  const asked = args.form ? formName(args.form) : null;
  if (args.form && !asked) return bad("form must be a USCIS form, like I-485 or I-765.");
  const office = (args.office ?? "").slice(0, 8).trim().toUpperCase();
  if (office && !/^[A-Z]{3}$/.test(office)) return bad("office must be USCIS's three-letter office code, like NBC.");
  return keep(`steps:${asked ?? ""}:${office}`, async () => {
    const doc = await getSampleSteps();
    if (!doc) return notLoaded("The step times");
    const held = [...new Set(doc.figures.map((f) => f.form))];
    const forms = [...STEP_FORMS.filter((f) => held.includes(f)), ...held.filter((f) => !(STEP_FORMS as readonly string[]).includes(f)).sort()];
    const figures = doc.figures.filter((f) => (!asked || f.form === asked) && (office ? f.office === office : f.office === null));
    if (figures.length === 0) {
      return {
        ok: false,
        status: 404,
        code: "not_found",
        message: `The sample has no step times ${asked ? `for ${asked} ` : ""}${office ? `at ${office} ` : ""}yet. Its forms: ${forms.join(", ") || "none yet"}.`,
        url: `${SITE_URL}/green-card-timelines`,
      };
    }
    const young = isYoung(doc);
    return noReceipts({
      ok: true,
      data: {
        form: asked,
        office: office || null,
        forms,
        watchingSince: doc.since,
        watchingDays: doc.days,
        note: young
          ? `The sample has watched cases move for ${doc.days} days, so no step can show longer than that yet, and a long step reads short until the watching passes it.`
          : null,
        steps: figures.map((f) => ({
          form: f.form,
          office: f.office,
          id: f.id,
          from: f.from,
          fromLabel: STEP_LABEL[f.from] ?? f.from,
          to: f.to,
          toLabel: f.to === "decided" ? "A decision" : (STEP_LABEL[f.to] ?? f.to),
          reported: f.reported,
          entered: f.entered,
          reached: f.reached,
          skipped: f.skipped,
          observedDays: f.observedDays,
          p25Days: f.p25,
          medianDays: f.median,
          medianLowDays: f.medianLow,
          medianHighDays: f.medianHigh,
          p75Days: f.p75,
        })),
      },
      meta: { source: STEPS_SOURCE, asOf: doc.as_of, url: `${SITE_URL}/green-card-timelines` },
    });
  });
}

/** How many of each filing month are decided in the months ahead at USCIS's newest pace, as the form's page says it. */
const outlookOut = (o: FormOutlook | null) =>
  o && {
    paceDays: o.days,
    checked: o.horizons.map((h) => ({ monthsAhead: h.months, averageMiss: h.missed })),
    months: o.months.map((m) => ({
      month: m.month,
      decidedNow: m.now,
      ahead: o.horizons.map((h, i) => ({ by: shiftMonth(o.asOf, h.months), decided: m.by[i] ?? null })),
      halfDecidedBy: m.half === HALF_LATER ? null : m.half,
      halfPastTwoYears: m.half === HALF_LATER,
    })),
  };

export async function readReceiptMonths(formInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const asked = formInput ? formName(formInput) : null;
  if (formInput && !asked) return bad("form must be a USCIS form, like I-485 or I-765.");
  return keep(`months:${asked ?? ""}`, async () => {
    const [doc, odds] = await Promise.all([getSampleMonths(), getOpenOdds().catch(softFail("api/figureReads.readReceiptMonths.odds", null))]);
    if (!doc) return notLoaded("The sample's figures");
    const forms = topFormsIn(doc.by_month, 12);
    const form = pickForm(asked, forms);
    const rows = form ? monthFigures(doc, form) : [];
    if (!form || rows.length === 0) {
      return { ok: false, status: 404, code: "not_found", message: `The sample counts no ${asked ?? "form"} in any month. Its forms: ${forms.join(", ")}.`, url: `${SITE_URL}/uscis-receipt-blocks` };
    }
    const long = longWaits(doc, form);
    const outlooks = outlookSet(odds, doc, form);
    return noReceipts({
      ok: true,
      data: {
        form,
        forms,
        ...(mixesKinds(form) ? { note: I485_KINDS_NOTE } : {}),
        // The month table's three groups: the rest are near zero for a receipt month, and every group made it 59 KB.
        months: rows.map((r) => ({
          month: r.month,
          counted: r.figure.counted,
          walked: r.walked,
          approved: r.figure.groups.approved,
          rfe: r.figure.groups.rfe,
          waiting: r.figure.groups.waiting,
        })),
        waitingOverAYear: long && { cases: long.overYear, open: long.open, share: long.share, filedThrough: long.through },
        monthsAhead: outlookOut(outlooks.all),
        // An I-485's again for each petition it can be filed with, once a load has told them apart.
        ...(outlooks.byKind ? { monthsAheadByFiledWith: Object.fromEntries(FILED_WITH.map((k) => [k, outlookOut(outlooks.byKind![k])])) } : {}),
      },
      meta: { source: SAMPLE_SOURCE, asOf: doc.as_of, url: `${SITE_URL}/uscis-receipt-blocks` },
    });
  });
}

/** The newest seven whole days beside the seven before, by the rule the site's weekly part draws; null when too few. */
function weekOut(doc: TwoWeeksDoc | null, form: string) {
  const pair = weekPair(doc, form);
  return doc && pair
    ? { from: doc.from, to: doc.to, approved: pair.approved.now, approvedWeekBefore: pair.approved.before, denied: pair.denied.now, deniedWeekBefore: pair.denied.before, federalHolidays: doc.holidays }
    : null;
}

/** The weeks inside the time asked for with their approvals' waits, newest first; null for a form that isn't shown. */
function waitsOut(waits: WaitsShown | null, from: string, to: string) {
  return (
    waits && {
      weeks: waits.weeks
        .filter((w) => w[0] >= from && w[0] <= to)
        .reverse()
        .map(([weekOf, approved, median, low, high, soon]) => ({ weekOf, approved, medianDays: median, lowDays: low, highDays: high, shareWithin21Days: soon })),
      receivedDayWithinDays: waits.dated_within,
      newestWholeWeek: waits.newest,
    }
  );
}

/** What became of the filings USCIS received in each week of the time asked for, newest first; null for every form but the I-821D. */
function filingWeeksOut(record: FilingRecord | null, from: string, to: string) {
  return (
    record && {
      countedTo: record.to,
      weeks: record.filed
        .filter((w) => w[0] >= from && w[0] <= to)
        .reverse()
        .map(([weekOf, filed, approved, ended, median, within]) => ({
          weekOf,
          filed,
          approved,
          endedAnotherWay: ended,
          stillWaiting: filed - approved - ended,
          medianDaysOfApproved: median,
          approvedWithin: within.flatMap((n, i) => (((i + 1) * record.step) % 30 === 0 ? [{ days: (i + 1) * record.step, approved: n }] : [])),
        })),
      approvedByFilingMonth: Object.entries(record.months)
        .filter(([w]) => w >= from && w <= to)
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([weekOf, [approved, months]]) => ({ weekOf, approved, months: months.map(([month, n, medianDays]) => ({ month, approved: n, medianDays })) })),
    }
  );
}

/** A form's decisions by the letters on the receipt, as the page's rows. */
function lettersOut(got: DecisionLetters | null) {
  return (
    got && {
      from: got.from,
      to: got.to,
      caution: LETTERS_CAUTION,
      letters: got.rows.map((r) => ({
        letters: r.letters,
        names: r.name,
        approved: r.approved,
        denied: r.denied,
        approvedPercent: r.share?.shown ? Math.round(r.share.pct * 10) / 10 : null,
        marginPoints: r.share?.shown ? r.share.margin : null,
        evidence: r.evidence && { cases: r.evidence.cases, asked: r.evidence.asked, percent: r.evidence.share, marginPoints: r.evidence.margin },
      })),
    }
  );
}

/** What the sample saw USCIS do on each finished day, by kind. */
function dailyMovesOut(days: MovesDay[] | null, form: string | null) {
  return (
    days && {
      from: days[0]!.day,
      to: days.at(-1)!.day,
      says: movesByKind(days, form),
      days: days.map((d) => {
        const { paper, ...steps } = d.counts;
        return { day: d.day, steps: d.steps, ...steps, paperworkOnly: paper };
      }),
    }
  );
}

/** How many filing months the API gives: the page's picker holds the older ones. */
const FILED_MONTHS_GIVEN = 36;

/** What became of each month's filings, newest first, for the I-130 and the I-129F; null for every other form. */
function filedMonthsOut(r: FiledRecord | null) {
  const share = (n: number) => Math.round(n * 10_000) / 10_000;
  return (
    r && {
      standingAsOf: r.asOf,
      lately: {
        from: r.from,
        to: r.to,
        approved: r.lately.total,
        byFilingMonth: r.lately.months.slice(0, 12).map(([month, n]) => ({ month, approved: n, share: share(n / r.lately.total) })),
        filingMonths: r.lately.months.length,
      },
      months: r.months.slice(0, FILED_MONTHS_GIVEN).map((m) => ({
        month: m.month,
        checked: m.checked,
        approvedShare: share(m.approved),
        endedAnotherWayShare: share(m.ended),
        openShare: share(m.open),
        approved: m.counts?.approved ?? null,
        endedAnotherWay: m.counts?.ended ?? null,
        open: m.counts?.open ?? null,
        approvedLately: m.lately.approved,
        endedAnotherWayLately: m.lately.ended,
      })),
      waitsByApprovalMonth: r.waits.map(([month, approved, medianDays]) => ({ month, approved, medianDays })).reverse(),
    }
  );
}

/** The month so far for one form, from the reads and rules /uscis-decisions/<form> uses. */
export async function readUscisMonthSoFar(formInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const form = formInput ? formName(formInput) : "I-485";
  if (!form || !isMonthForm(form)) return bad(`form must be one of ${MONTH_FORMS.join(", ")}.`);
  return keep(`month-so-far:${form}`, async () => {
    const unreadable: string[] = [];
    const part = (name: string) => (err: unknown) => {
      unreadable.push(name);
      return softFail(`api/figureReads.readUscisMonthSoFar.${name}`, null)(err);
    };
    const [doc, monthly, weeks] = await Promise.all([
      getMonthSoFar(),
      getUscisMonthly().catch(part("uscisOwnCount")),
      getTwoWeeks().catch(part("weekAgainstLast")),
    ]);
    const url = `${SITE_URL}/uscis-decisions/${form.toLowerCase()}`;
    const pace = monthPace(doc, form);
    if (!pace) return notLoaded("This month's count");
    const turn = whoseTurn(doc, form);
    const own = officialMonth(monthly, form);
    return noReceipts({
      ok: true,
      data: {
        form,
        month: pace.month,
        countedTo: pace.to,
        approved: pace.approved,
        denied: pace.denied,
        workingDaysInMonth: pace.workdays,
        approvedPerWorkingDay: pace.perWorkday,
        estimatedApprovedInMonth: pace.projected,
        uscisOwnCount: own && { month: own.month, approved: own.approved, workingDays: own.workdays },
        days: pace.days.map((d) => ({ day: d.day, approved: d.approved, denied: d.denied, stillBeingCounted: d.settling })),
        weekAgainstLast: weekOut(weeks, form),
        filedIn: turn && {
          halfFiledSince: turn.half,
          waitedOverAYear: turn.overAYear.approved,
          filingMonthKnown: turn.counted,
          months: turn.months.map((m) => ({ month: m.month, approved: m.approved })),
          before: turn.older && { month: turn.older.before, approved: turn.older.approved },
        },
        unreadable,
      },
      meta: { source: SAMPLE_SOURCE, asOf: pace.to, url },
    });
  });
}

/**
 * A form's approvals and denials over the time frame asked for, the last three months unless `time` says: our daily
 * count and USCIS's monthly one, each with the days or months it covers, never added (src/lib/decisionsOverTime.ts).
 */
export async function readUscisDecisions(formInput?: string | null, timeInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const form = formInput ? (formInput.trim().toLowerCase() === EVERY_FORM ? EVERY_FORM : formName(formInput)) : "I-485";
  if (!form) return bad("form must be a USCIS form, like I-485 or I-765, or all.");
  const time = parseTimeFrame(timeInput || "3");
  if (!time) return bad(TIME_WORDS);
  return keep(`decisions:${form}:${timeFrameKey(time)}`, async () => {
    const unreadable: string[] = [];
    const softly = <T>(part: string, read: Promise<T | null>) =>
      read.catch((err) => {
        unreadable.push(part);
        return softFail(`api/figureReads.readUscisDecisions.${part}`, null)(err);
      });
    const [held, letters, rfe, moves, filedDoc, sample, paces, waits] = await Promise.all([
      getFormDecisions(form),
      softly("byReceiptLetters", getDecisionLetters()),
      softly("byReceiptLetters", getSampleRfe()),
      softly("dailyMoves", getDailyMoves()),
      isFiledForm(form) ? softly("filedMonths", getFiledMonths()) : null,
      form === "I-130" ? softly("filedMonths", getSampleMonths()) : null,
      getFormPace().catch((err) => {
        unreadable.push("paceNote");
        return softFail("api/figureReads.readUscisDecisions.pace", null)(err);
      }),
      getWeeklyWaits().catch((err) => {
        unreadable.push("approvalWaits");
        return softFail("api/figureReads.readUscisDecisions.waits", null)(err);
      }),
    ]);
    const got = decisionsOver(held, time);
    const shown = waitsOf(waits, form);
    const pace = paceOf(paces, form, easternDay());
    const movesOf = form === EVERY_FORM ? null : form;
    const asked = shown && timeFrameDays(time, easternDay(), shown.from);
    if (!got) {
      return { ok: false, status: 404, code: "not_found", message: `There's no count of ${form} decisions yet.`, url: `${SITE_URL}/uscis-decisions` };
    }
    return noReceipts({
      ok: true,
      data: {
        form,
        time: timeFrameKey(time),
        dailyCount: got.daily && { from: got.daily.from, to: got.daily.to, approved: got.daily.approved, denied: got.daily.denied, stillBeingCounted: got.daily.filling },
        uscisReport: got.monthly && { from: got.monthly.from, to: got.monthly.to, approved: got.monthly.approved, denied: got.monthly.denied, monthsMissing: got.monthly.missing },
        dailyCountStarts: held.days?.from ?? null,
        paceNote: pace && {
          says: `${paceTitle(form, pace)}. ${paceSentence(form, pace)}`,
          kind: pace.again ? "started_again" : pace.kind,
          since: pace.again ?? pace.since,
          slowFrom: pace.since,
          slowTo: pace.through,
          workingDays: pace.days,
          approved: pace.approved,
          usual: pace.usual,
        },
        approvalWaits: asked ? waitsOut(shown, asked.from, asked.to) : null,
        filingWeeks: asked ? filingWeeksOut(waits?.records?.[form] ?? null, asked.from, asked.to) : null,
        byReceiptLetters: lettersOut(decisionLetters(letters, rfe, movesOf)),
        dailyMoves: dailyMovesOut(moves && finishedMoves(moves, movesOf, timeFrameDays(time, easternDay(), moves.from)), movesOf),
        filedMonths: filedMonthsOut(filedRecord(filedDoc, sample, form)),
        unreadable: [...new Set(unreadable)],
      },
      meta: { source: SAMPLE_SOURCE, asOf: held.days?.to ?? null, url: `${SITE_URL}/uscis-decisions${isMonthForm(form) ? `/${form.toLowerCase()}` : ""}#any-time` },
    });
  });
}

/* ------------------------------------------------------------------ */
/* USCIS's own figures                                                 */
/* ------------------------------------------------------------------ */

const medianOut = (m: UscisFormMedian | null) =>
  m ? { months: m.medianMonths, title: m.title, fiscalYear: m.fy, quarter: m.quarter, quarterEnd: m.quarterEnd } : null;

function postedOut(posted: UscisPosted | null, form: string) {
  if (!posted) return null;
  const rows = posted.newest.filter((r) => r.form === form);
  if (rows.length === 0) return null;
  return {
    postedOn: posted.published,
    rows: rows.map((r) => ({
      subtype: r.subtype,
      office: r.office,
      months: r.posted,
      asPrinted: r.postedText,
      label: r.label,
      officeLabel: r.officeLabel,
      inquiryFrom: r.requestDate,
    })),
  };
}

const USCIS = "U.S. Citizenship and Immigration Services";

export async function readUscisI140(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("i140", async () => {
    const { unreadable, soft, settle } = partsReader("i140");
    const [snapshot, trends, median, posted, awaiting] = await Promise.all([
      soft("quarter", getI140Snapshot(3600)),
      soft("byQuarter", getI140Trends()),
      soft("medianMonths", getUscisFormMedian("I-140")),
      soft("processingTimes", getUscisPosted()),
      soft("awaitingVisa", getEbAwaitingVisa()),
    ]);
    settle(5);
    // The newest eight quarters, oldest first, every category in each.
    const quarters = [...new Set((trends ?? []).map((t) => t.fiscalYear * 10 + t.quarter))].sort((a, b) => a - b).slice(-8);
    const data = {
      quarter: snapshot ? { fiscalQuarter: snapshot.asOfQuarter, sourceFile: snapshot.sourceFile, subtypes: snapshot.subtypes } : null,
      byQuarter: trends ? trends.filter((t) => quarters.includes(t.fiscalYear * 10 + t.quarter)) : null,
      medianMonths: medianOut(median),
      processingTimes: postedOut(posted, "I-140"),
      awaitingVisa: awaiting ? { month: awaiting.asOf, sourceFile: awaiting.sourceFile, cells: awaiting.cells } : null,
      unreadable,
    };
    if (!data.quarter && !data.byQuarter?.length && !data.medianMonths && !data.processingTimes && !data.awaitingVisa) {
      return notLoaded("USCIS's I-140 figures");
    }
    return {
      ok: true,
      data,
      meta: {
        source: `${USCIS}: quarterly I-140 counts, the processing times page, and approved petitions waiting for a visa number. Each part carries its own date.`,
        asOf: null,
        url: `${SITE_URL}/tools/i140-trends`,
      },
    };
  });
}

const officeOut = (r: OfficeRow, previous: Record<string, number | null> | null) => ({
  code: r.code,
  office: r.office,
  state: r.state,
  withheld: r.suppressed,
  employment: {
    received: r.empReceived,
    approved: r.empApproved,
    denied: r.empDenied,
    pending: r.empPending,
    pendingLastQuarter: previous ? (previous[r.code] ?? null) : null,
  },
  family: { received: r.famReceived, approved: r.famApproved, denied: r.famDenied, pending: r.famPending },
  all: { received: r.allReceived, approved: r.allApproved, denied: r.allDenied, pending: r.allPending },
});

export async function readUscisI485(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("i485", async () => {
    const { unreadable, soft, settle } = partsReader("i485");
    const [offices, trend, median, posted] = await Promise.all([
      soft("byOffice", getI485Offices()),
      soft("inventory", getI485Trend()),
      soft("medianMonths", getUscisFormMedian("I-485", "Employment")),
      soft("processingTimes", getUscisPosted()),
    ]);
    settle(4);
    const prev = offices?.previous?.empPendingByCode ?? null;
    const points = (trend ?? []).map((t) => ({ asOf: t.asOf.slice(0, 10), pending: t.total, visaAvailable: t.available, awaitingVisa: t.awaiting, ...(t.short?.length ? { note: shortNote(t)! } : {}) }));
    const data = {
      byOffice: offices
        ? {
            fiscalYear: offices.fy,
            quarter: offices.quarter,
            quarterEnd: offices.quarterEnd,
            sourceFile: offices.sourceFile,
            previousQuarter: offices.previous ? { fiscalYear: offices.previous.fy, quarter: offices.previous.quarter } : null,
            total: offices.total ? officeOut(offices.total, prev) : null,
            offices: offices.offices.map((o) => officeOut(o, prev)),
          }
        : null,
      inventory: points.length ? { newest: points[points.length - 1]!, history: points.slice(-24) } : null,
      medianMonths: medianOut(median),
      processingTimes: postedOut(posted, "I-485"),
      unreadable,
    };
    if (!data.byOffice && !data.inventory && !data.medianMonths && !data.processingTimes) return notLoaded("USCIS's I-485 figures");
    return {
      ok: true,
      data,
      meta: {
        source: `${USCIS}: the quarterly I-485 counts by office, the pending employment-based inventory, and the processing times page. Each part carries its own date.`,
        asOf: null,
        url: `${SITE_URL}/i485-by-field-office`,
      },
    };
  });
}

/**
 * USCIS's I-130 counts by office: where the waiting petitions were at each of the last four quarter ends (nearly all went
 * from the service centers to the field offices in 2026), and each office's newest quarter with its own pace.
 */
export async function readUscisI130(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("i130", async () => {
    const { unreadable, soft, settle } = partsReader("i130");
    const [where, newest] = await Promise.all([soft("whereTheyWait", getI130Where()), soft("byOffice", getI130Offices())]);
    settle(2);
    if (!where?.length && !newest) return notLoaded("USCIS's I-130 counts by office");
    return {
      ok: true,
      data: {
        whereTheyWait: (where ?? []).map((q) => ({ quarterEnd: q.quarterEnd, serviceCenters: q.centers, fieldOffices: q.field, all: q.total })),
        byOffice: newest && {
          quarterEnd: newest.quarterEnd,
          sourceFile: newest.sourceFile,
          totalPending: newest.total.pending,
          offices: newest.offices.map((o) => {
            const known = officeByCode(o.code);
            const pace = known && !isCenter(known) ? officePace(o) : null;
            const href = officeHref(o.code);
            return {
              code: o.code,
              office: o.office,
              received: o.received,
              approved: o.approved,
              denied: o.denied,
              pending: o.pending,
              decidedPer100Pending: pace ? Math.round(pace.share * 1000) / 10 : null,
              url: href ? `${SITE_URL}${href}#i130` : null,
            };
          }),
        },
        unreadable,
      },
      meta: {
        source: `${USCIS}: the quarterly I-130 counts by office. decidedPer100Pending is worked out from them.`,
        asOf: newest?.quarterEnd ?? where?.[where.length - 1]?.quarterEnd ?? null,
        url: `${SITE_URL}/uscis-processing-times/i-130#moved-to-field-office`,
      },
    };
  });
}

const asylumCounts = ({ waiting, quarter }: (typeof ASYLUM_COUNTS)["all"]) => ({
  waiting: Object.entries(waiting).map(([asOf, cases]) => ({ asOf, cases })),
  quarter: { filed: quarter.filed, finished: quarter.finished, granted: quarter.granted, deniedOrReferred: quarter.refused, closed: quarter.closed },
});

/**
 * Asylum at USCIS (Form I-589): each asylum office's counts up to the last day USCIS published by office, and what the
 * asylum cases people share or save here add up to. Those are totals alone, by the page's own rules (src/lib/asylumFigures.ts):
 * a case is never listed or sent by itself.
 */
export async function readUscisAsylum(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("asylum", async () => {
    const { unreadable, soft } = partsReader("asylum");
    const shared = await soft("reportedWaits", getAsylumFigures());
    return {
      ok: true,
      data: {
        byOffice: {
          from: ASYLUM_COUNTS.from,
          to: ASYLUM_COUNTS.end,
          readOn: ASYLUM_COUNTS.readOn,
          sourceFile: ASYLUM_COUNTS.workbook,
          all: asylumCounts(ASYLUM_COUNTS.all),
          offices: ASYLUM_COUNTS.offices.map((o) => ({ id: o.id, name: o.name, ...asylumCounts(o) })),
        },
        reportedWaits: shared && {
          builtOn: shared.builtOn,
          steps: shared.all.map((w) => ({ id: w.id, label: w.label, medianWeeks: w.weeks, people: w.people })),
          offices: shared.offices.map((o) => ({ id: o.id, name: o.name, steps: Object.entries(o.waits).map(([id, medianWeeks]) => ({ id, medianWeeks })) })),
          outcomes: shared.outcomes && {
            asOf: shared.outcomes.asOf,
            decisions: shared.outcomes.total,
            granted: shared.outcomes.granted,
            referredToJudge: shared.outcomes.referred,
            denied: shared.outcomes.denied,
          },
        },
        unreadable,
      },
      meta: {
        source: `${USCIS}: the asylum office workbook for October to December 2024, the newest it has published by office. reportedWaits is self-reported, from the asylum cases reported to PERM Tracker.`,
        asOf: ASYLUM_COUNTS.end,
        url: `${SITE_URL}/uscis-processing-times/i-589`,
      },
    };
  });
}

/** USCIS's office codes as its processing times page posts them: NBC, SCD, a field office's three letters. */
const OFFICE_RE = /^[A-Z0-9]{2,6}$/;

/** Each kind of a form's newest median as its page opens with it, "USCIS decided half its ... within 8.7 months". */
async function mediansSaid(page: FormPage | undefined): Promise<string[]> {
  if (!page?.lines.length) return [];
  const rows = await getUscisFormRows(page.form);
  const last = rows.reduce((n, r) => Math.max(n, r.fy * 4 + r.quarter), 0);
  return page.lines.flatMap((line) => {
    const r = rows.find((x) => x.fy * 4 + x.quarter === last && line.titles.includes(x.title));
    return r?.medianMonths ? [medianSentence(line, monthsPhrase(r.medianMonths), quarterLabel(r.fy, r.quarter))] : [];
  });
}

/** Each visa class's posted time page, by the name a person gives the class. */
const VISA_CLASS_ALIASES: Record<string, keyof typeof VISA_TIME_PAGES> = {
  o1: "o1", o: "o1", l1: "l1", l1a: "l1", l1b: "l1", e2: "e2", e: "e2", e3: "e2", tn: "tn", p1: "p1", p: "p1", r1: "r1", r: "r1",
  f1: "student", student: "student", b2: "b2", reentry: "reentry", reentrypermit: "reentry",
};
export const VISA_CLASS_KEYS = Object.keys(VISA_TIME_PAGES);
const classPage = (key: keyof typeof VISA_TIME_PAGES): VisaClassPageDef => VISA_CLASS_PAGES.find((d) => d.path === VISA_TIME_PAGES[key].href)!;

/** How USCIS has been deciding one form, the figures a case page folds under its step. */
async function decisionsOf(form: string) {
  const { quarter, evidence } = formFactsOf(form, await getUscisFormQuarter(), await getSampleRfe());
  return {
    quarter: quarter && {
      fiscalYear: quarter.fy,
      quarter: quarter.quarter,
      approved: quarter.approved,
      denied: quarter.denied,
      approvedShare: approvedShareOfDecisions(quarter.approved, quarter.denied),
    },
    askedForEvidence: evidence && { percent: evidence.share, cases: evidence.cases },
  };
}

/** What one form costs and which edition USCIS takes, as its page on the site says it. */
async function filingFactsOf(form: string) {
  const facts = FORM_FACTS[form];
  const editions = await getFormEditions();
  const state = editionState(form, facts?.edition, editions);
  if (!state && !facts?.fee) return null;
  const now = editionNow(form, facts?.edition, editions, easternDay());
  return {
    edition: state && { printed: state.printed, read: state.read, changed: editions?.forms[form]?.day ?? null, note: now?.line ?? null },
    fees: facts?.fee?.lines.map((l) => ({ what: l.what ?? null, paper: l.paper, online: l.online ?? null })) ?? null,
    alsoCharged: facts?.fee?.plus ?? null,
    feesReadOn: facts?.fee?.read ?? null,
    feesSource: facts?.fee?.source ?? null,
    uscisPage: facts?.page.href ?? editions?.forms[form]?.href ?? null,
  };
}

/** The offices that serve a ZIP code or a state, each with what USCIS posts there. */
function localOfficesOf(where: { zip: string; state: string }, posted: UscisPosted) {
  if (where.zip) {
    const zip = pickZip(zipGroup(where.zip.slice(0, PREFIX_DIGITS), posted), where.zip);
    return zip && {
      zip: where.zip,
      state: null,
      listAsOf: ZIP_AREAS_AS_OF,
      offices: [{ code: zip.code, name: zip.office, n400Time: zip.n400.time, familyI485Time: zip.family.time, url: absolute(zip.n400.href ?? zip.family.href), counties: null }],
      asylumOffices: [zip.asylum.label],
    };
  }
  const code = where.state;
  return {
    zip: null,
    state: code,
    listAsOf: SERVICE_AREAS_AS_OF,
    offices: servingOffices(code).map((o) => ({
      code: o.code,
      name: o.name,
      n400Time: postedTimeAt(posted, o.code, "N-400", N400_CIVILIAN),
      familyI485Time: postedTimeAt(posted, o.code, "I-485", FAMILY_I485),
      url: absolute(officeHref(o.code) ?? n400OfficeHref(o.code) ?? immigrationStatePath(code)),
      counties: [...o.counties, ...o.parts],
    })),
    asylumOffices: asylumOfficesFor(code).map(asylumOfficeServing),
  };
}

const absolute = (href: string | null): string | null => href && `${SITE_URL}${href}`;

/**
 * USCIS's processing times as its page posts them, every form or one, every office or one (perm_docs
 * 'uscis_posted_times', written twice a day by scripts/ingest_uscis_posted_times.py). With an office, each time comes
 * with every posting of it since March 2022 (uscis_posted_times, one key seek a row). USCIS's figures, never ours.
 */
export async function readUscisProcessingTimes(args: { form?: string | null; office?: string | null; visa?: string | null; zip?: string | null; state?: string | null } = {}): Promise<ReadResult<Record<string, unknown>>> {
  const visaAsked = (args.visa ?? "").slice(0, 20).trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const visaKey = visaAsked ? VISA_CLASS_ALIASES[visaAsked] : undefined;
  if (visaAsked && !visaKey) return bad(`visa must be one of ${VISA_CLASS_KEYS.join(", ")}.`);
  const visa = visaKey ? classPage(visaKey) : null;
  const asked = args.form ? formName(args.form) : null;
  if (args.form && !asked) return bad("form must be a USCIS form, like I-485 or I-765.");
  const office = (args.office ?? "").slice(0, 8).trim().toUpperCase();
  if (office && !OFFICE_RE.test(office)) return bad("office must be the code USCIS posts an office's times under, like NBC or SCD.");
  const zip = (args.zip ?? "").trim().replace(/-\d{4}$/, "");
  if (zip && !/^\d{5}$/.test(zip)) return bad("zip must be a five digit ZIP code.");
  const state = (args.state ?? "").trim().toUpperCase();
  if (state && !IMMIGRATION_STATES.includes(state)) return bad("state must be a state or territory's two letters, like TX.");
  const local = { zip, state: zip ? "" : state };
  return keep(`posted:${asked ?? ""}:${office}:${visaKey ?? ""}:${local.zip}:${local.state}`, async () => {
    const posted = await getUscisPosted();
    if (!posted) return notLoaded("USCIS's posted processing times");
    const forms = [...new Set(posted.newest.map((r) => r.form))].sort();
    const rows = posted.newest.filter(
      (r) => (!asked || r.form === asked) && (!office || r.office === office) && (!visa || visa.rows.some((s) => s.posted.form === r.form && s.posted.subtype === r.subtype)),
    );
    const { unreadable, soft } = partsReader("readUscisProcessingTimes");
    const filing = asked && !visa && !office ? await soft("filing", filingFactsOf(asked)) : null;
    const localOffices = local.zip || local.state ? localOfficesOf(local, posted) : null;
    if ((local.zip || local.state) && !localOffices) return bad("USCIS's list has no office for that ZIP code.");
    if (rows.length === 0 && !filing) {
      return {
        ok: false,
        status: 404,
        code: "not_found",
        message: `${office && centerHref(office) && office !== ALL_CENTERS_CODE ? `USCIS posts one time for its service centers together, under ${ALL_CENTERS_CODE}, and none for one center alone. ` : ""}USCIS's newest posting has no time${visa ? ` for ${visa.name.replace(" processing time", "")}` : ""}${asked ? ` for ${asked}` : ""}${office ? ` at ${office}` : ""}. The forms it posts: ${forms.join(", ")}.`,
        url: `${SITE_URL}/uscis-processing-times`,
      };
    }
    const history = office
      ? await Promise.all(rows.map((r) => getPostedHistory(r.form, r.subtype, r.office)))
      : null;
    const page = asked ? FORM_PAGES.find((p) => p.form === asked) : undefined;
    const [before, howLong, decisions] = await Promise.all([
      soft("previousPosting", getPostedBefore(asked)),
      soft("howLong", mediansSaid(page)),
      asked && !visa ? soft("decisions", decisionsOf(asked)) : Promise.resolve(null),
    ]);
    return {
      ok: true,
      data: {
        form: asked,
        office: office || null,
        visa: visaKey ?? null,
        filing,
        localOffices,
        decisions,
        postedOn: posted.published,
        previousPostedOn: before?.was ?? null,
        unreadable,
        howLong,
        firstPosting: posted.postings[0] ?? null,
        postings: posted.postings.length,
        forms,
        times: rows.map((r, i) => ({
          form: r.form,
          subtype: r.subtype,
          label: r.label,
          office: r.office,
          officeLabel: r.officeLabel,
          months: r.posted,
          previousMonths: before?.months.get(`${r.form}|${r.subtype}|${r.office}`) ?? null,
          asPrinted: r.postedText,
          inquiryFrom: r.requestDate,
          history: history ? history[i]!.map(([postedOn, months]) => ({ postedOn, months })) : null,
        })),
      },
      meta: {
        source: `${USCIS}: the processing times page as posted, from the daily copies an open-source project keeps (github.com/jzebedee/uscis).`,
        asOf: posted.published,
        url: `${SITE_URL}${visa ? visa.path : `/uscis-processing-times${page ? `/${page.slug}` : ""}`}`,
      },
    };
  });
}

/** A year's or a month's counts and shares, by the API's names; the RFE page's own totals. */
const rfeFigures = (t: RfeTotals) => ({
  received: t.received,
  completions: t.completions,
  approved: t.approved,
  denied: t.denied,
  decidedAfterRfe: t.rfeCompletions,
  approvedAfterRfe: t.rfeApproved,
  rfeShare: t.rfeShare,
  approvedShareAfterRfe: t.approvedAfterRfe,
});

/**
 * How often USCIS sent a request for evidence before deciding an I-129, by visa and fiscal year since FY2015, and by
 * month for one visa: the rows and the sums /uscis-rfe-rates draws (scripts/ingest_uscis_rfe.py). The I-129 is the one
 * form USCIS prints these counts for.
 */
export async function readUscisRfeRates(visaInput?: string | null, timeInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const asked = (visaInput ?? "").slice(0, 20).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^(h|l|r)_(?=\d)/, "$1").replace(/^o_?[12]$/, "o");
  if (asked && !RFE_VISAS.some((v) => v.key === asked)) return bad(`visa must be one of ${RFE_VISAS.map((v) => v.key).join(", ")}.`);
  const pick = timeInput ? parseTimeFrame(timeInput) : null;
  if (timeInput && !pick) return bad(TIME_WORDS);
  return keep(`rfe:${asked}${pick ? `:${timeFrameKey(pick)}` : ""}`, async () => {
    const [rows, summary] = await Promise.all([getRfeMonths(), getRfeSummary()]);
    if (rows.length === 0) return notLoaded("USCIS's request for evidence counts");
    const keys = rows.map((r) => monthKey(r.fy, r.month)).sort();
    const counted = pick ? monthsAsked(pick, keys[0]!, keys[keys.length - 1]!) : null;
    if (typeof counted === "string") return bad(counted);
    const inSpan = (m: { fy: number; month: number }) =>
      !counted || (monthKey(m.fy, m.month) >= counted.months.from && monthKey(m.fy, m.month) <= counted.months.to);
    return {
      ok: true,
      data: {
        visa: asked || null,
        visas: RFE_VISAS.map((v) => ({ key: v.key, label: v.label })),
        quarter: summary?.quarterLabel ?? null,
        years: RFE_VISAS.filter((v) => !asked || v.key === asked).flatMap((v) =>
          yearsFor(rows, v.key).map((y) => ({ visa: v.key, label: visaLabel(v.key), fiscalYear: y.fy, monthsHeld: y.months, ...rfeFigures(y) })),
        ),
        months: asked ? monthsFor(rows, asked).filter(inSpan).map((m) => ({ month: monthKey(m.fy, m.month), ...rfeFigures(totals([m])) })) : null,
        ...(counted
          ? {
              period: {
                ...counted,
                wholeMonths: true,
                visas: RFE_VISAS.filter((v) => !asked || v.key === asked).flatMap((v) => {
                  const mine = monthsFor(rows, v.key).filter(inSpan);
                  return mine.length ? [{ visa: v.key, label: v.label, monthsHeld: mine.length, ...rfeFigures(totals(mine)) }] : [];
                }),
              },
            }
          : {}),
      },
      meta: {
        source: `${USCIS}: the quarterly I-129 request for evidence files. The shares are worked out from its counts.`,
        asOf: summary?.asOf ?? null,
        url: `${SITE_URL}/uscis-rfe-rates`,
      },
    };
  });
}

type Tables = Record<string, readonly UscisFigure[]>;
type Quarterly = { report: UscisFigure["report"]; through?: string; tables: Tables } | null;

/** Each family's page part, and the readers that part draws, by the names the answer gives their rows. */
const QUARTERLY: Record<QuarterlyFamily, { path: string; read: () => Promise<Quarterly> }> = {
  daca_active: {
    path: "/daca#holders",
    read: async () => {
      const [country, state] = await Promise.all([getDacaActive("country"), getDacaActive("state")]);
      return country && state ? { report: country.report, through: country.asOf, tables: { history: country.history, countries: country.groups, states: state.groups } } : null;
    },
  },
  daca_requests: {
    path: "/daca#requests",
    read: async () => {
      const [all, country, state] = await Promise.all([getDacaRequests(), getDacaRequestPlaces("country"), getDacaRequestPlaces("state")]);
      return all ? { report: all.report, tables: { periods: all.periods, countries: country?.places ?? [], states: state?.places ?? [] } } : null;
    },
  },
  tps: {
    path: "/tps#decisions",
    read: async () => {
      const r = await getTpsApplications();
      return r ? { report: r.report, tables: { history: r.history, countries: r.countries } } : null;
    },
  },
  u_visa: { path: "/uscis-processing-times/i-918#u-decisions", read: () => humanitarian("u_visa") },
  t_visa: { path: "/uscis-processing-times/i-914#t-decisions", read: () => humanitarian("t_visa") },
  vawa: { path: "/uscis-processing-times/i-360#vawa-decisions", read: () => humanitarian("vawa") },
  sij: { path: "/uscis-processing-times/i-360#sij-decisions", read: () => humanitarian("sij") },
  sij_timing: {
    path: "/uscis-processing-times/i-360#sij-waits",
    read: async () => {
      const r = await getSijTiming();
      return r ? { report: r.report, tables: { waiting: r.waiting, decisions: r.decisions, firstTouch: r.firstTouch, notices: r.notices } } : null;
    },
  },
  waivers: {
    path: "/uscis-processing-times/i-601#waivers",
    read: async () => {
      const r = await getWaiverApplications();
      return r ? { report: r.report, tables: { history: r.history, forms: r.forms } } : null;
    },
  },
  eb5_i526: { path: "/uscis-processing-times/i-526#eb5", read: () => eb5("I-526") },
  eb5_i526e: { path: "/uscis-processing-times/i-526e#eb5", read: () => eb5("I-526E") },
};

async function humanitarian(family: "u_visa" | "t_visa" | "vawa" | "sij"): Promise<Quarterly> {
  const r = await getHumanitarianPetitions(family);
  return r ? { report: r.report, tables: { petitions: r.petitions, bonaFide: r.bonaFide } } : null;
}

/** By month and year for the totals and categories; by country only the years, which keeps the answer readable. */
async function eb5(form: "I-526" | "I-526E"): Promise<Quarterly> {
  const r = await getEb5Receipts(form);
  return r ? { report: r.report, tables: { total: r.total, categories: r.categories, countries: r.countries.filter((f) => f.span === "fiscal_year") } } : null;
}

/**
 * USCIS's quarterly DACA, TPS, U, T, VAWA, juvenile, waiver and EB-5 reports, one family a call, through the reads the
 * pages draw. A count USCIS withheld has a null value and its mark, never a zero, and a count of petitions received
 * that's been printed once says `early`.
 */
export async function readUscisQuarterlyFigures(familyInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const family = (familyInput ?? "").slice(0, 30).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_") as QuarterlyFamily;
  if (!QUARTERLY_FAMILIES.includes(family)) return bad(`family must be one of ${QUARTERLY_FAMILIES.join(", ")}.`);
  return keep(`quarterly:${family}`, async () => {
    const found = await QUARTERLY[family].read();
    if (!found) return notLoaded("USCIS's quarterly reports of these figures");
    return {
      ok: true,
      data: {
        family,
        quarter: `FY${found.report.fy} Q${found.report.quarter}`,
        ...(found.through ? { through: found.through } : {}),
        marks: WITHHELD_REASON,
        figures: Object.entries(found.tables).flatMap(([table, list]) =>
          list.map((f) => ({
            table,
            breakdown: f.breakdown,
            item: f.item,
            item2: f.item2,
            period: f.period,
            span: f.span,
            measure: f.measure,
            value: f.kind === "counted" ? f.value : null,
            mark: f.kind === "withheld" ? f.mark : null,
            early: f.early,
          })),
        ),
      },
      meta: {
        source: `${USCIS}: its quarterly reports, each period as the newest report that printed it has it.`,
        asOf: found.report.quarterEnd,
        url: `${SITE_URL}${QUARTERLY[family].path}`,
      },
    };
  });
}

/**
 * What employers offered in certified H-1B LCAs for one occupation, in one state or fiscal year if asked: the spread the
 * wage explorer draws (src/lib/db/lcaWageSpread.ts), under its floors (src/lib/wageStats.ts): no figure from fewer than
 * 30 filings, no 5th or 95th percentile from fewer than 100.
 */
export async function readLcaWages(q: {
  soc?: string | null;
  state?: string | null;
  fiscalYear?: string | null;
  employer?: string | null;
}): Promise<ReadResult<Record<string, unknown>>> {
  const raw = (q.soc ?? "").trim();
  const soc = isSocCode(raw) ? socGroup(raw) : null;
  if (!soc) return bad("Send the occupation's SOC code as ?soc=, like 15-1252. Find it with the job code lookup.");
  const state = (q.state ?? "").trim().toUpperCase();
  if (state && !US_STATE_NAMES[state]) return bad("state must be a two-letter code, like CA.");
  const year = (q.fiscalYear ?? "").trim();
  if (year && !/^20\d{2}$/.test(year)) return bad("fiscalYear must be a year, like 2026.");
  const employer = (q.employer ?? "").trim().toLowerCase();
  if (employer && state) return bad("state isn't kept by employer. Send employer without state, or state without employer.");
  if (employer) return readEmployerJobWages(employer, soc, year);
  return keep(`lca-wages:${soc}:${state}:${year}`, async () => {
    const [{ stats: s }, fresh] = await Promise.all([
      lcaWageSpread({ socCode: soc, state: state || null, fiscalYear: year || null, status: "certified" }),
      getFreshness().catch(softFail("api/figureReads.readLcaWages.freshness", null)),
    ]);
    const { showMiddle, showTails, note } = reportability(s.n);
    const whole = (v: number | null, shown: boolean) => (shown && v !== null ? Math.round(v) : null);
    return {
      ok: true,
      data: {
        soc,
        employer: null,
        employerName: null,
        state: state || null,
        fiscalYear: year ? Number(year) : null,
        fromFiscalYear: null,
        toFiscalYear: null,
        filings: s.n,
        average: whole(s.avg, showMiddle),
        p5: whole(s.p5, showTails),
        p25: whole(s.p25, showMiddle),
        median: whole(s.p50, showMiddle),
        p75: whole(s.p75, showMiddle),
        p95: whole(s.p95, showTails),
        note,
      },
      meta: { source: "U.S. Department of Labor, OFLC H-1B (LCA) disclosure files. Wages are yearly, worked out from the unit on the form.", asOf: fresh?.["lca-disclosure"]?.asOf?.slice(0, 10) ?? null, url: `${SITE_URL}/lca-wages` },
    };
  });
}

/**
 * One employer's figure for one job: the newest three fiscal years together, or one of them, from the table the
 * employer and job pages read. A spelling's slug is answered for the page it belongs to.
 */
async function readEmployerJobWages(employer: string, soc: string, year: string): Promise<ReadResult<Record<string, unknown>>> {
  const noFigure: ReadResult<never> = {
    ok: false,
    status: 404,
    code: "not_found",
    message: `There's no figure for that employer and job: fewer than ${MIN_FOR_EMPLOYER_JOB} certified LCAs with a usable wage match. employer is the slug in an employer's page address.`,
    url: `${SITE_URL}/lca-wages`,
  };
  // A withheld employer asked by name gets what a slug nobody holds gets, before anything is read.
  if (withheldBySlug("employer", employer)) return noFigure;
  return keep(`lca-wages:${soc}:${employer}:${year}`, async () => {
    const page = await employerJobsPage(employer);
    if (page === null) return noFigure;
    const [row, fresh] = await Promise.all([
      employerJob(page, soc, year ? Number(year) : RECENT),
      getFreshness().catch(softFail("api/figureReads.readEmployerJobWages.freshness", null)),
    ]);
    if (!row) return noFigure;
    return {
      ok: true,
      data: {
        soc,
        employer: row.slug,
        employerName: row.name,
        state: null,
        fiscalYear: year ? Number(year) : null,
        fromFiscalYear: row.fyFrom,
        toFiscalYear: row.fyTo,
        filings: row.n,
        average: null,
        p5: null,
        p25: row.p25,
        median: row.p50,
        p75: row.p75,
        p95: null,
        note: "By employer, only the quarter, middle and three-quarter wage are kept, so the average and the 5th and 95th are null.",
      },
      meta: { source: "U.S. Department of Labor, OFLC H-1B (LCA) disclosure files. Wages are yearly, worked out from the unit on the form.", asOf: fresh?.["lca-disclosure"]?.asOf?.slice(0, 10) ?? null, url: `${SITE_URL}${entityHref("employer", row.slug)}` },
    };
  });
}

/**
 * DOL's four prevailing wage levels for one occupation in every wage area of one state, or one of them, for the newest
 * wage year held: the read the wage-levels tool's state map draws (wageLevelsInState), from DOL's published files.
 */
export async function readWageLevels(q: { soc?: string | null; state?: string | null; area?: string | null }): Promise<ReadResult<Record<string, unknown>>> {
  const raw = (q.soc ?? "").trim();
  const soc = isSocCode(raw) ? socGroup(raw) : null;
  if (!soc) return bad("Send the occupation's SOC code as ?soc=, like 15-1252. Find it with the job code lookup.");
  const state = (q.state ?? "").trim().toUpperCase();
  if (!US_STATE_NAMES[state]) return bad("Send the state as ?state=, two letters like TX.");
  const area = (q.area ?? "").trim();
  if (area && !/^\d{2,7}$/.test(area)) return bad("area must be DOL's code for a wage area, like 12420.");
  return keep(`wage-levels:${soc}:${state}:${area}`, async () => {
    const got = await wageLevelsInState(soc, state);
    if (!got) return notLoaded("DOL's wage levels");
    const areas = got.areas.filter((a) => !area || a.area === area);
    if (!areas.length) {
      return { ok: false, status: 404, code: "not_found", message: `DOL's ${got.wageYear}-${String((got.wageYear + 1) % 100).padStart(2, "0")} files hold no levels for ${soc} there.` };
    }
    return {
      ok: true,
      data: {
        soc,
        state,
        wageYear: got.wageYear,
        areas: areas.map((a) => ({ area: a.area, name: a.name, level1: a.yearly[0] ?? null, level2: a.yearly[1] ?? null, level3: a.yearly[2] ?? null, level4: a.yearly[3] ?? null, note: a.label })),
        h1bLottery: lotteryByLevel(),
      },
      meta: {
        source: "U.S. Department of Labor, OFLC prevailing wage files, all industries. Yearly amounts; where DOL publishes an hourly wage, times 2,080.",
        asOf: null,
        url: `${SITE_URL}/tools/wage-levels?soc=${soc}`,
      },
    };
  });
}

/**
 * The H-1B six-year limit from the caller's own dates, by the calculator's one rule (src/lib/h1bSixYear.ts). Worked out
 * for Eastern's day and stored by nothing here: the dates are a person's.
 */
export async function readH1bLimit(ask: { start: string | null; daysOutside?: string | number | null; permFiled?: string | null }): Promise<ReadResult<Record<string, unknown>>> {
  const start = (ask.start ?? "").trim();
  if (!start) return bad("Send start, the first day in H-1B status, as YYYY-MM-DD.");
  const outside = String(ask.daysOutside ?? "").trim();
  const permFiled = (ask.permFiled ?? "").trim();
  const today = easternDay();
  const a = h1bSixYear(
    { start, daysOutside: outside === "" ? 0 : /^\d+$/.test(outside) ? Number(outside) : Number.NaN, ...(permFiled ? { permFiled } : {}) },
    today,
  );
  if (!a.ok) return bad(a.error);
  return {
    ok: true,
    data: {
      start,
      daysOutside: a.daysOutside,
      limitDate: a.r.maxOutDate,
      filePermBy: a.r.permFileBy,
      today,
      daysLeftToFile: a.r.daysOfMargin,
      perm: a.r.perm && { filed: a.r.perm.filed, daysBeforeLimit: a.r.perm.daysBeforeMaxOut, meets365Days: a.r.perm.qualifies, verdict: permVerdict(a.r.perm) },
      warnings: a.warnings,
      rules: a.r.citations,
    },
    meta: { source: "Worked out from the dates sent, by INA 214(g)(4) and 8 CFR 214.2(h)(13)(iii)", asOf: today, url: `${SITE_URL}${H1B_LIMIT_LINK.path}` },
  };
}

/**
 * The premium processing clock for every filing that can have it: the period and the fee from the premium page's own
 * rows (src/lib/premiumPage.ts: 8 CFR 106.4(e) and USCIS's fee schedule), and how often our sample saw USCIS act by
 * the last day, by the same floor as the form pages (premiumLead). USCIS's page never says an I-140's class, so its
 * 45-day filings carry no sample. The rule stands without the sample: a failed read of it is named, never the answer.
 */
export async function readUscisPremium(rawForm: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const asked = (rawForm ?? "").trim().toUpperCase();
  const form = asked && !asked.startsWith("I-") ? `I-${asked.replace(/^I/, "")}` : asked;
  if (form && !isPremiumForm(form)) {
    return bad(`USCIS sells premium processing for these forms alone: ${PREMIUM_FORMS.join(", ")}.`);
  }
  return keep(`uscis-premium:${form}`, async () => {
    let unreadable: string[] = [];
    const doc = await getSamplePremium().catch((err: unknown) => {
      unreadable = ["sample"];
      return softFail<PremiumClocksDoc | null>("api/figureReads.readUscisPremium.sample", null)(err);
    });
    const share = (n: number, of: number) => Math.round((n / of) * 1000) / 1000;
    const answer: Answer = {
      ok: true,
      data: {
        form: form || null,
        filings: PREMIUM_ROWS.filter((r) => !form || r.form === form).map((r) => {
          const lead = doc && r.days === premiumBusinessDays(r.form) ? premiumLead(premiumFigures(doc, r.form), doc.floor) : null;
          return {
            form: r.form,
            name: r.name,
            who: r.who,
            businessDays: r.days,
            // The unit travels with the number: handed the number alone, an assistant called it calendar days.
            period: `${r.days} business days`,
            fee: r.fee,
            startsWhen: r.fromPrerequisites ? "everything_received" : "i907_received",
            sample:
              lead && (lead.decidedIn || lead.met)
                ? {
                    watched: lead.met?.watched ?? null,
                    actedInTime: lead.met?.acted ?? null,
                    actedInTimeShare: lead.met ? share(lead.met.acted, lead.met.watched) : null,
                    decidedInBusinessDays: lead.decidedIn?.days ?? null,
                    decidedInCases: lead.decidedIn?.cases ?? null,
                  }
                : null,
            url: `${SITE_URL}${r.href}`,
          };
        }),
        feeSchedule: FEE_SCHEDULE.edition,
        refundsForMissedClock: {
          years: DHS_PREMIUM_REFUNDS.years,
          forms: Object.entries(DHS_PREMIUM_REFUNDS.forms)
            .filter(([f]) => !form || f === form)
            .map(([f, { refunds, requests }]) => ({ form: f, refundsAYear: refunds, requestsAYear: requests, refundedShare: share(refunds, requests) })),
          source: DHS_PREMIUM_REFUNDS.source,
        },
        sampleFrom: doc?.window_from ?? null,
        sampleTo: doc?.as_of ?? null,
        unreadable,
      },
      meta: {
        source: `8 CFR 106.4 for the periods, the fee schedule from ${USCIS} for the fees, and PERM Tracker's large sample of USCIS receipts for how often the clock was met.`,
        asOf: doc?.as_of ?? null,
        url: `${SITE_URL}/premium-processing`,
      },
    };
    return answer;
  });
}

/**
 * Which visa bulletin chart USCIS accepts for an adjustment of status filing, employment-based and family-sponsored,
 * for every month read since October 2026 (src/lib/uscisChartsFetch.ts), the read every visa bulletin page shows it
 * from.
 */
export async function readUscisFilingCharts(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("uscis-charts", async () => {
    const months = await getUscisChartMonths();
    if (!months?.length) return notLoaded("USCIS's filing charts");
    return {
      ok: true,
      data: {
        newest: months[0]!.month,
        months: months.map((m) => ({ month: m.month, employment: m.employment, family: m.family, bulletin: `${SITE_URL}/visa-bulletin/${m.month}` })),
        notice: USCIS_CHARTS_URL,
      },
      meta: {
        source: `${USCIS}: Adjustment of Status Filing Charts from the Visa Bulletin, from USCIS's page.`,
        asOf: null,
        url: `${SITE_URL}/visa-bulletin`,
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Land border waits                                                    */
/* ------------------------------------------------------------------ */

const BORDER_SOURCE = "US Customs and Border Protection's border wait times feed; the usual waits are averaged from it by PERM Tracker.";

/**
 * CBP's waits at the land crossings: every crossing's car wait, or one crossing's lanes, its usual wait today by hour
 * and the crossings nearby. A wait is CBP's figure with CBP's hour; `current` says whether it's recent enough to be
 * the wait now.
 */
export async function readBorderWaits(crossingInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  // "all" asks for every crossing: the assistants' tool needs a value to tell this read from the consulates'.
  const asked = (crossingInput ?? "").slice(0, 80).trim().replace(/^all$/i, "");
  const one = asked ? (crossingBySlug(asked.toLowerCase()) ?? crossingNamed(`${asked} border crossing`)) : undefined;
  if (asked && !one) return bad("No land crossing by that name. Leave crossing out for every crossing and its slug.");
  return keep(`border-waits:${one?.slug ?? ""}`, async () => {
    const { lanes } = await getBorderNow();
    if (lanes.size === 0) return notLoaded("CBP's border waits");
    const now = new Date();
    const laneOut = (l: LaneNow, c: Crossing) => ({
      lane: l.lane,
      status: l.status,
      minutes: l.minutes,
      lanesOpen: l.lanesOpen,
      readAt: l.readAt,
      current: l.status === "open" && l.readAt !== null && isCurrent(l.readAt, c.tz, now),
    });
    const crossingOut = (c: Crossing) => ({
      slug: c.slug,
      name: c.name,
      border: c.border,
      city: c.city,
      state: c.state,
      across: c.across,
      timeZone: c.tz,
      url: `${SITE_URL}${crossingHref(c.slug)}`,
      lanes: (lanes.get(c.slug) ?? []).filter((l) => one || l.lane === "car").map((l) => laneOut(l, c)),
    });
    const data: Record<string, unknown> = { crossings: (one ? [one] : CROSSINGS).map(crossingOut) };
    if (one) {
      const today = portNow(one.tz, now);
      const usual = await getBorderUsual(one.slug, today.weekday);
      const lane = headlineLane(lanes.get(one.slug) ?? [])?.lane ?? "car";
      data.answer = crossingAnswer(one, lanes.get(one.slug) ?? [], now);
      data.usualToday = { weekday: today.weekday, lane, since: usual.firstDay, hours: usualByHour(usual.sums, lane) };
      data.nearby = nearby(one.slug).map((c) => c.slug);
    }
    return {
      ok: true,
      data,
      meta: { source: BORDER_SOURCE, asOf: portNow("America/New_York", now).day, url: `${SITE_URL}${one ? crossingHref(one.slug) : BORDER_WAITS_PATH}` },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Airport passport control                                            */
/* ------------------------------------------------------------------ */

const AIRPORT_SOURCE = "US Customs and Border Protection's Airport Wait Times; the averages are PERM Tracker's, weighted by passengers.";
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** An airport by its code or its city, as a person would name it. */
const airportAsked = (asked: string): Airport | undefined =>
  airportBySlug(asked.toLowerCase()) ?? AIRPORTS.find((a) => a.city.toLowerCase() === asked.toLowerCase());

/** "monday", "mon" or "1" as 1, Sunday 0; null for anything else. */
function weekdayAsked(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (/^[0-6]$/.test(s)) return Number(s);
  const at = s.length >= 3 ? WEEKDAYS.findIndex((d) => d.startsWith(s)) : -1;
  return at < 0 ? null : at;
}

const NO_READING = { nonUsMinutes: null, usMinutes: null, nonUsPassengers: null };

const minutesOf = (sums: Sums) => ({
  nonUsMinutes: enoughAverage(sums.nonSum, sums.nonPax),
  usMinutes: enoughAverage(sums.usSum, sums.usPax),
  nonUsPassengers: sums.nonPax,
});

/**
 * How long arriving passengers waited at passport control: every airport's newest weeks, or one airport with its usual
 * wait by arrival hour, on one weekday if asked. The figures the airport pages draw, under their floors.
 */
export async function readAirportWaits(airportInput?: string | null, weekdayInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  // "all" asks for every airport: the assistants' tool needs a value to tell this read from the consulates'.
  const asked = (airportInput ?? "").slice(0, 40).trim().replace(/^all$/i, "");
  const one = asked ? airportAsked(asked) : undefined;
  if (asked && !one) return bad("No airport by that name. Leave airport out for every airport and its code.");
  const weekday = weekdayInput ? weekdayAsked(weekdayInput) : null;
  if (weekdayInput && weekday === null) return bad("weekday must be a day of the week, like monday, or 0 (Sunday) to 6.");
  if (weekday !== null && !one) return bad("weekday needs an airport.");
  return keep(`airport-waits:${one?.code ?? ""}:${weekday ?? ""}`, async () => {
    const window = await getAirportWindow();
    if (!window) return notLoaded("CBP's airport waits");
    const data: Record<string, unknown> = { from: window.from, to: window.to };
    if (!one) {
      const recent = new Map((await getAirportsRecent(window.from)).map((r) => [r.airport, r.sums]));
      data.airports = AIRPORTS.map((a) => {
        const sums = recent.get(a.code);
        return { code: a.code, name: a.name, city: a.city, state: a.state, url: `${SITE_URL}${airportHref(a.code)}`, ...(sums ? minutesOf(sums) : NO_READING) };
      });
    } else {
      const detail = await getAirportDetail(one.code, window);
      const hours = airportByHour(detail.hours, weekday ?? undefined);
      const pick = bestAndWorst(hours);
      data.airport = { code: one.code, name: one.name, city: one.city, state: one.state };
      data.answer = airportAnswer(one, detail.recent, airportByHour(detail.hours), window.from, window.to);
      Object.assign(data, detail.recent ? minutesOf(detail.recent) : NO_READING);
      data.halfWaited = halfWaitedWords(detail.bands);
      data.weekday = weekday;
      data.hoursSince = `${window.hourMonth}-01`;
      data.byHour = hours.filter((h) => h.non !== null || h.us !== null).map((h) => ({ hour: h.hour, nonUsMinutes: h.non, usMinutes: h.us }));
      data.bestHour = pick?.best.hour ?? null;
      data.worstHour = pick?.worst.hour ?? null;
      data.terminals = detail.terminals.map((t) => ({ terminal: t.name, ...minutesOf(t.sums) }));
      data.nearby = nearbyAirports(one.code).map((a) => a.code);
    }
    return { ok: true, data, meta: { source: AIRPORT_SOURCE, asOf: window.to, url: `${SITE_URL}${one ? airportHref(one.code) : AIRPORT_WAITS_PATH}` } };
  });
}

/* ------------------------------------------------------------------ */
/* What came after an account code                                     */
/* ------------------------------------------------------------------ */

const NEXT_CODES_SOURCE = "PERM Tracker's count of the account updates people shared, each person once for each form and pair of codes.";

/** What usually comes next in a USCIS account after a code, as the account reader page's table says it. */
export async function readNextCodes(formInput?: string | null, codeInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const form = formInput ? formName(formInput) : null;
  if (formInput && !form) return bad("form must be a USCIS form, like I-485 or I-765.");
  const code = (codeInput ?? "").slice(0, 12).trim().toUpperCase();
  if (code && !/^[A-Z0-9]{2,8}$/.test(code)) return bad("code must be an account code, like FTA0.");
  const rows = NEXT_CODE_ROWS.filter((r) => (!form || r.form === form) && (!code || r.code === code));
  const url = `${SITE_URL}/uscis-account-reader`;
  if (rows.length === 0) {
    const forms = [...new Set(NEXT_CODE_ROWS.map((r) => r.form))];
    return { ok: false, status: 404, code: "not_found", message: `Too few people have shared that to say what follows. Forms with a count: ${forms.join(", ")}.`, url };
  }
  return {
    ok: true,
    data: {
      form,
      code: code || null,
      codes: rows.map((r) => ({
        form: r.form,
        code: r.code,
        meaning: accountCode(r.code)?.short ?? null,
        people: r.people,
        stillNewest: r.stillNewest,
        answer: r.lead,
        after: r.after.map((n) => ({ code: n.code, meaning: accountCode(n.code)?.short ?? null, people: n.people, typicalDays: n.days })),
        approvalOvercounted: r.overcounted,
      })),
    },
    meta: { source: NEXT_CODES_SOURCE, asOf: NEXT_CODES_DAY, url },
  };
}

/* ------------------------------------------------------------------ */
/* Account updates people shared                                       */
/* ------------------------------------------------------------------ */

const ACCOUNT_UPDATES_SOURCE = "Updates people shared from their own USCIS accounts, counted by PERM Tracker. Counts and shares only; not from USCIS, and they predict nobody's case.";

export interface AccountUpdatesAsk {
  form?: string | null;
  office?: string | null;
  center?: string | null;
  category?: string | null;
  country?: string | null;
  code?: string | null;
}

/** An ask as the group the figures are stored by, or the sentence that says what's wrong with it. */
async function updatesGroupOf(ask: AccountUpdatesAsk): Promise<{ group: UpdatesGroup } | { wrong: string }> {
  const said = Object.fromEntries(
    Object.entries(ask).flatMap(([name, v]) => (v?.trim() ? [[name, v.trim().slice(0, 60)]] : [])),
  ) as Record<keyof AccountUpdatesAsk, string>;
  const names = Object.keys(said).sort().join(" ");
  if (Object.keys(said).length > 1 && names !== "category office") {
    return { wrong: "Ask for one of form, office, center, category, country or code. The one pair counted together is office with category." };
  }
  const params = new URLSearchParams();
  if (said.form) {
    const form = formName(said.form);
    if (!form) return { wrong: "form must be a USCIS form, like I-485 or I-765." };
    params.set("form", form);
  }
  if (said.office) {
    const office = officeCode(said.office);
    if (!office) return { wrong: "office must be a USCIS office's three-letter code, like SFV." };
    params.set("office", office);
  }
  if (said.center) {
    const center = said.center.toUpperCase();
    if (!Object.hasOwn(CENTER_WORDS, center)) return { wrong: `center must be one of ${Object.keys(CENTER_WORDS).join(", ")}.` };
    params.set("center", center);
  }
  if (said.category) {
    const asked = said.category.toLowerCase();
    const found = Object.entries(CATEGORY_WORDS).find(([key, words]) => key === asked || words.toLowerCase() === asked);
    if (!found) return { wrong: `category must be one of ${Object.keys(CATEGORY_WORDS).join(", ")}.` };
    params.set("category", found[0]);
  }
  if (said.country) {
    // Stored by name as printed, so any capitals are matched to the stored one; an unknown name has no figures.
    const prefix = updatesKey({ country: "" });
    const stored = (await getUpdateKeys()).find((k) => k.toLowerCase() === `${prefix}${said.country}`.toLowerCase());
    params.set("country", stored ? stored.slice(prefix.length) : said.country);
  }
  if (said.code) params.set("kind", said.code.toLowerCase() === "silent" ? "silent" : said.code.toUpperCase());
  const group = parseUpdatesAsk(params);
  return group ? { group } : { wrong: "Those words aren't ones the figures are kept by." };
}

/** What one group's sentences count: a silent update, a code's, or any update. */
const updateNoun = (group: UpdatesGroup): string => (group !== "all" && "code" in group ? (group.code === "silent" ? "silent update" : `${group.code} update`) : "update");

/** How often account updates come and what came next, for one group of people, as /uscis-silent-updates shows it. */
export async function readAccountUpdates(ask: AccountUpdatesAsk = {}): Promise<ReadResult<Record<string, unknown>>> {
  const read = await updatesGroupOf(ask);
  if ("wrong" in read) return bad(read.wrong);
  const { group } = read;
  return keep(updatesKey(group), async () => {
    const [found, everyone] = await Promise.all([readUpdates(group), readUpdates("all")]);
    if (!everyone) return notLoaded("Account update figures");
    const { asOf, people, updates, silent, ...figures } = found ?? { asOf: everyone.asOf, people: null, updates: null, silent: null };
    const data: Record<string, unknown> = {
      group,
      words: groupWords(group) || "everyone",
      people,
      updates,
      silent,
      figures: found ? figures : null,
      inWords: found ? Object.values(updateSentences(found, updateNoun(group))) : [],
      why: found ? null : `Fewer than ${everyone.floor} people have shared updates in that group, so there's no figure for it.`,
    };
    if (group === "all") {
      const [i485, quiet, fta0] = await Promise.all([readUpdates({ form: "I-485" }), readUpdates({ code: "silent" }), readUpdates({ code: "FTA0" })]);
      data.questions = numberQuestions({ i485, silent: quiet, fta0 }).map(({ q, a }) => ({ q, a }));
    }
    return { ok: true, data, meta: { source: ACCOUNT_UPDATES_SOURCE, asOf, url: `${SITE_URL}${updatesHref(group)}` } };
  });
}

/* ------------------------------------------------------------------ */
/* Where the diversity visa, refugee and parole programs stand          */
/* ------------------------------------------------------------------ */

const PROGRAM_PAGES = {
  "diversity-visa": { name: "Diversity visa lottery", path: "/diversity-visa" },
  "refugee-admissions": { name: "Refugee admissions", path: "/refugee-admissions" },
  "humanitarian-parole": { name: "Humanitarian parole", path: "/humanitarian-parole" },
} as const;
export const PROGRAMS = Object.keys(PROGRAM_PAGES) as (keyof typeof PROGRAM_PAGES)[];

/** One program's standing as its page says it, with the day it was read and the official pages behind it. */
async function programOut(program: keyof typeof PROGRAM_PAGES) {
  const { name, path } = PROGRAM_PAGES[program];
  const head = { program, name, url: `${SITE_URL}${path}` };
  if (program === "diversity-visa") {
    return { ...head, answer: DV_ANSWER, asOf: DV_READ_DAY, questions: DV_FAQS, sources: Object.values(DV_SOURCES) };
  }
  if (program === "humanitarian-parole") {
    return {
      ...head,
      answer: PAROLE_ANSWER,
      asOf: PAROLE_READ_DAY,
      programs: PAROLE_PROGRAMS.map((p) => ({ name: p.name, who: p.who, newRequests: p.newRequests.text, alreadyParoled: p.already.text, sources: p.sources })),
      questions: PAROLE_FAQS,
      sources: Object.values(PAROLE_SOURCES),
    };
  }
  const doc = await getRefugeeAdmissions();
  return {
    ...head,
    answer: refugeeAnswer(doc),
    asOf: doc?.asOf ?? null,
    ceiling: REFUGEE_CEILING,
    // Month by month for the two newest years, the ones the page charts.
    years: doc?.years.map((y, i) => ({ fiscalYear: y.fy, ceiling: y.ceiling, admitted: y.total, ...(i < 2 ? { months: monthsReached(y, doc.asOf) } : {}) })) ?? null,
    nationalities: doc ? nationalityRows(doc).map(({ name: country, total }) => ({ country, total })) : null,
    questions: REFUGEE_FAQS,
    sources: [
      { label: "The FY2027 determination", href: REFUGEE_DETERMINATION },
      { label: "USCIS's refugees page", href: REFUGEE_PAGE },
      { label: "State's Refugee Admissions Report", href: REFUGEE_REPORT_PAGE },
    ],
  };
}

export async function readImmigrationPrograms(programInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  // "all" asks for the three: the assistants' tool needs a value to tell this read from the consulates'.
  const asked = (programInput ?? "").slice(0, 40).trim().toLowerCase().replace(/^all$/, "");
  const one = PROGRAMS.find((p) => p === asked);
  if (asked && !one) return bad(`program must be one of ${PROGRAMS.join(", ")}.`);
  return keep(`programs:${one ?? ""}`, async () => {
    const programs = await Promise.all((one ? [one] : PROGRAMS).map(programOut));
    return {
      ok: true,
      data: { programs: one ? programs : programs.map(({ program, name, url, answer, asOf }) => ({ program, name, url, answer, asOf })) },
      meta: {
        source: "The State Department's, USCIS's and the Federal Register's own pages, as PERM Tracker read them.",
        asOf: one ? programs[0]!.asOf : null,
        url: `${SITE_URL}${PROGRAM_PAGES[one ?? "diversity-visa"].path}`,
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* The N-400 at each field office                                      */
/* ------------------------------------------------------------------ */

const N400_SOURCE = `${USCIS}: quarterly N-400 counts by field office, the monthly report and the posted times. The months ahead are PERM Tracker's estimate.`;
const FILED_RE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

/**
 * Civilian N-400s at each field office: the time USCIS posts, who's waiting, and when someone filing now is likely
 * decided; with an office, the estimate for a filing month there, the sum the page runs. A day is read as its month:
 * the answer is for everyone who filed then, never one case's date.
 */
export async function readN400Offices(args: { office?: string | null; filed?: string | null } = {}): Promise<ReadResult<Record<string, unknown>>> {
  const asked = (args.office ?? "").slice(0, 80).trim();
  const one = asked ? fieldOfficeFor(asked) : undefined;
  if (asked && !one) return bad("office must be one USCIS field office: a code like CHI, or a name like Chicago or Portland, Oregon. Leave it out for every office.");
  if (args.filed && !FILED_RE.test(args.filed)) return bad("filed must be the month the N-400 was filed, as YYYY-MM.");
  const month = args.filed?.slice(0, 7) ?? null;
  if (month && month > easternDay().slice(0, 7)) return bad("filed is a month that hasn't come yet.");
  return keep(`n400:${one?.code ?? ""}:${month ?? ""}`, async () => {
    const { unreadable, soft } = partsReader("readN400Offices");
    const [counts, posted] = await Promise.all([getN400Counts(), soft("postedMonths", getUscisPosted())]);
    if (!counts) return notLoaded("USCIS's N-400 counts by office");
    const country = countryMonths(counts.country);
    const countedTo = country.at(-1)!.month;
    const lines = newFilerLines(one ? countsFor(counts, one.code) : counts);
    const postedAt = new Map((posted?.newest ?? []).flatMap((r) => (r.form === "N-400" && r.subtype === N400_CIVILIAN ? [[r.office, r.posted] as const] : [])));
    const filed = month ?? (one ? countedTo : null);
    return {
      ok: true,
      data: {
        countedTo,
        offices: (one ? [one] : FIELD_OFFICES).map((o) => n400OfficeOut(o, lines.get(o.code), postedAt.get(o.code) ?? null)),
        estimate: filed && n400EstimateOut(counts, country, one?.code ?? WHOLE_COUNTRY, filed),
        unreadable,
      },
      meta: { source: N400_SOURCE, asOf: posted?.published ?? null, url: `${SITE_URL}${(one && n400OfficeHref(one.code)) ?? N400_OFFICES_PATH}` },
    };
  });
}

/** One office's row: its line for someone filing in the newest counted month, null where USCIS withholds its counts. */
function n400OfficeOut(o: UscisOffice, line: N400Line | undefined, postedMonths: number | null) {
  const year = line ? yearSpeed(line) : null;
  return {
    code: o.code,
    name: o.name,
    state: o.state,
    postedMonths,
    halfwayThrough: line?.front ?? null,
    waiting: line?.waiting ?? null,
    receivedAMonth: line ? Math.round(line.arriving) : null,
    decidedAMonth: year ? Math.round(year.perMonth) : null,
    filingNowHalfDecidedBy: year?.half ?? null,
    url: `${SITE_URL}${n400OfficeHref(o.code)}`,
  };
}

/** When everyone who filed in one month at one place is likely decided, at each speed it has worked at. */
function n400EstimateOut(counts: N400Counts, country: readonly CountryMonth[], code: string, filed: string) {
  const line = estimateN400Line(officeQuarters(counts, code), country, `${filed}-15`);
  const done = filed < counts.country.first || (line !== null && nearlyAllDecided(line));
  const open = done ? null : line;
  const whole = code === WHOLE_COUNTRY;
  return {
    place: n400Place(code),
    filed,
    answer: done
      ? `Nearly everyone who filed an N-400 in ${monthYear(filed)} has a decision.`
      : open
        ? filedMonthWords(open, filed, whole ? "the whole country's" : undefined)
        : "USCIS holds back some of this office's counts, so its line can't be worked out.",
    nearlyAllDecided: done,
    decidedNow: open && Math.round(open.done * 100),
    ahead: open && open.ahead,
    speeds: (open?.speeds ?? []).map((s) => ({ from: s.from, to: s.to, decidedAMonth: Math.round(s.perMonth), quarterBy: s.quarter, halfBy: s.half, fourInFiveBy: s.most })),
  };
}

/* ------------------------------------------------------------------ */
/* Consulates                                                          */
/* ------------------------------------------------------------------ */

const STATE_SOURCE = "U.S. Department of State: the IV Scheduling Status Tool and the monthly immigrant visa issuance tables";
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/;

function cellsOut(cells: Record<string, IvCell>, asOf: string | null) {
  return Object.fromEntries(
    IV_CATEGORIES.map((c) => {
      const cell = cells[c];
      return [c, { asPrinted: cell?.printed ?? "", month: cell?.month ?? null, monthsBehind: asOf ? monthsBehind(cell, asOf) : null }];
    }),
  );
}

const postOut = (p: PostSummary, asOf: string | null) => ({
  slug: p.slug,
  name: p.name,
  scheduling: p.now ? cellsOut(p.now, asOf) : null,
  issuedLast12Months: p.issued,
  employmentLast12Months: p.employment,
  status: postStatusOut(p.slug),
  url: `${SITE_URL}/consular-posts/${p.slug}`,
});

const holdFigures = (f: HoldFigures) => ({
  people: f.people,
  approved: f.approved,
  medianDaysOfApproved: f.approvedMedian,
  medianDaysWaitingCounted: f.median,
  approvedByDay: f.byDay,
});

/** How long a 221(g) lasted, as people report it: everyone, or one consulate. Null until it's loaded or under the floor. */
const holdsOut = (h: VisaHolds | null, f: HoldFigures | null) =>
  h && f ? { basis: "self-reported" as const, asOf: h.asOf, since: h.since, ...holdFigures(f), url: `${SITE_URL}/221g-administrative-processing` } : null;

/** The countries whose nationals the entry proclamation restricts, as the case page and the guide read them. */
const entryProclamationOut = () => ({
  name: TRAVEL_BAN.name,
  citation: TRAVEL_BAN.citation,
  effective: TRAVEL_BAN.effective,
  checkedOn: TRAVEL_BAN.checked,
  source: TRAVEL_BAN.url,
  countries: TRAVEL_BAN_COUNTRIES.map((c) => ({ code: c.code, name: c.name, listed: c.scope, section: c.section })),
});

/** Immigrant visas issued each month to nationals of the 75 countries State refused from January 2026, beside everyone else. */
async function seventyFiveOut() {
  const months = await issuedByPauseGroup(SEVENTY_FIVE_KEYS, PAUSE_CHART_FROM);
  if (months.length === 0) return null;
  return {
    refusedFrom: SEVENTY_FIVE.effective,
    courtEndedOn: SEVENTY_FIVE.vacated,
    months: months.map((m) => ({ month: m.month, issued: m.all75, employment: m.eb75, everyoneElseIssued: m.allOther, everyoneElseEmployment: m.ebOther })),
    url: `${SITE_URL}/visa-issuances`,
  };
}

/** Refusals by ground, worldwide, for the newest year State's table holds; null before the first load. */
async function worldwideRefusals() {
  const summary = await refusalSummary();
  if (!summary || summary.newest === null) return null;
  const totals = summary.totals[String(summary.newest)] ?? null;
  const rows = await refusalsYear(summary.newest);
  return {
    fiscalYear: summary.newest,
    scope: "worldwide" as const,
    immigrantVisaFindings: totals?.iv_found ?? null,
    nonimmigrantVisaFindings: totals?.niv_found ?? null,
    grounds: rows.map((r) => ({
      code: r.code,
      ground: r.ground,
      immigrantFound: r.ivFound,
      immigrantOvercome: r.ivOvercome,
      nonimmigrantFound: r.nivFound,
      nonimmigrantOvercome: r.nivOvercome,
    })),
    url: `${SITE_URL}/visa-refusals`,
  };
}

/** The interview pause as the site's pages record it (scripts/data/consular_facts.json), or null once resumed. */
export function pauseOut(pause: ConsularPause = CONSULAR_PAUSE) {
  if (!pauseActive(pause)) return null;
  return {
    status: "paused" as const,
    scope: "worldwide" as const,
    since: pause.since,
    sinceAsSaid: pause.sinceLabel,
    summary: pause.summary,
    checkedOn: pause.checked,
    /** State's court reports on the cases refused under the 75-country pause, and who still gets a second interview. */
    secondInterviews: pause.reinterviewsExempt,
    sources: pause.sources.map((s) => ({ label: s.label, url: s.url, date: s.date, quote: s.quote })),
  };
}

/** Where the National Visa Center was in State's newest weekly reading, the site's own box (NvcNow); null before one is held. */
function nvcOut(n: NvcReading | undefined) {
  const days = (v: number) => (Number.isFinite(v) ? v : null);
  return n
    ? {
        asOf: n.asOf,
        creatingCasesSentOn: n.createdThrough,
        creatingDaysBehind: days(n.creationLagDays),
        reviewingDocumentsSentOn: n.reviewedThrough,
        reviewingDaysBehind: days(n.reviewLagDays),
        ...(n.inquiriesThrough && n.inquiryLagDays !== undefined
          ? { answeringInquiriesSentOn: n.inquiriesThrough, answeringDaysBehind: days(n.inquiryLagDays) }
          : {}),
        url: `${SITE_URL}/nvc-processing-times`,
      }
    : null;
}

/** State's yearly count of immigrant visa applicants waiting at the National Visa Center, newest year first. */
function waitingListOut(list: NvcWaitingListDoc) {
  return {
    asOf: list.newest,
    years: [...list.series]
      .sort((a, b) => b.asOf.localeCompare(a.asOf))
      .map(({ asOf, ...counts }) => ({ asOf, ...counts })),
    employmentByCountry: list.employmentByCountry,
    url: `${SITE_URL}/nvc-waiting-list`,
  };
}

/** What each status on State's visa status page (CEAC) means, for an immigrant or K visa and for any other. */
const visaStatusesOut = () => ({
  url: `${SITE_URL}/ceac-visa-status`,
  statuses: VISA_STATUSES.map(({ key, label, final }) => {
    const said = (kind: VisaKind) => {
      const w = visaStatusWords(key, kind);
      return w ? { means: w.meaning, next: w.next } : null;
    };
    const immigrantOrK = said("iv");
    return { status: label, final, immigrantOrK, otherVisas: said("niv"), url: `${SITE_URL}/ceac-visa-status?${immigrantOrK ? "" : "visa=niv&"}status=${key}` };
  }),
});

export async function readConsulates(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("consulates", async () => {
    const index = await getConsularIndex();
    if (!index.posts.length) return notLoaded("State's consulate figures");
    const { unreadable, soft } = partsReader("readConsulates");
    const [refusalsWorldwide, seventyFive, work, holds, nvc, waiting] = await Promise.all([
      soft("refusalsWorldwide", worldwideRefusals()),
      soft("seventyFiveCountries", seventyFiveOut()),
      soft("workVisaPosts", getWorkPosts()),
      soft("administrativeProcessing", getVisaHolds()),
      soft("nationalVisaCenter", doc<{ readings?: NvcReading[] }>("nvc_timeframes")),
      soft("waitingList", getNvcWaitingList()),
    ]);
    return {
      ok: true,
      data: { interviewPause: pauseOut(), entryProclamation: entryProclamationOut(), refusalsWorldwide, seventyFiveCountries: seventyFive, unreadable, asOf: index.asOf, issuedFrom: index.issuedFrom, issuedTo: index.issuedTo, posts: index.posts.map((p) => postOut(p, index.asOf)),
        workVisaPosts: work?.map((p) => ({ slug: p.slug, name: p.name, url: `${SITE_URL}/consular-posts/${p.slug}` })) ?? null,
        administrativeProcessing: holdsOut(holds, holds),
        nationalVisaCenter: nvcOut(nvc?.readings?.[0]),
        waitingList: waiting && waitingListOut(waiting),
        visaStatuses: visaStatusesOut() },
      meta: { source: STATE_SOURCE, asOf: index.asOf, url: `${SITE_URL}/consular-posts` },
    };
  });
}

/** The consulate asked for by its slug, its city or its country; a country with several is refused with each one's slug. */
function consulateAsked(asked: string | null | undefined): { slug: string; several?: ReadResult<never> } {
  const typed = (asked ?? "").slice(0, 121).trim();
  const slug = postSlug(typed);
  const named = isPostPage(slug) ? null : postsNamed(typed, { consular: true });
  if (!named) return { slug };
  const { posts, country } = named;
  if (posts.length === 1) return { slug: posts[0]! };
  const message = `${country} has ${posts.length} US consulates. Ask for one of them by its slug: ${posts.join(", ")}.`;
  return { slug, several: { ok: false, status: 404, code: "not_found", message, choices: [...posts], url: `${SITE_URL}/consular-posts` } };
}

export async function readConsulate(slugInput: string): Promise<ReadResult<Record<string, unknown>>> {
  const { slug, several } = consulateAsked(slugInput);
  if (several) return several;
  if (!SLUG_RE.test(slug)) return bad("That isn't a consulate's slug. The consulates list gives each one's.");
  return keep(`consulate:${slug}`, async () => {
    const post = await getPostDetail(slug);
    const work = post ? null : ((await getWorkPosts()).find((p) => p.slug === slug) ?? null);
    if (!post && !work) {
      return { ok: false, status: 404, code: "not_found", message: "No consulate by that slug. The consulates list gives each one's.", url: `${SITE_URL}/consular-posts` };
    }
    const { unreadable, soft } = partsReader("readConsulate");
    const [niv, waits, holds] = await Promise.all([
      soft("k1Visas", postNiv((post ?? work)!.key)),
      soft("nextInterviews", getVisaWaits()),
      soft("administrativeProcessing", getVisaHolds()),
    ]);
    const k1 = k1Months(niv);
    const own = {
      nextInterviews: {
        asOf: waits?.readings.at(-1) ?? null,
        classes: nextInterviewsAt(waits?.newest ?? [], slug).map((k) => ({ kind: k.id, visaClasses: k.visaClass, printed: k.cell.waitText, days: k.cell.days })),
      },
      administrativeProcessing: holdsOut(holds, holdsAt(holds, slug)),
    };
    if (!post) {
      // A consulate with work, student and visitor visas alone: the same shape, its immigrant visa parts empty.
      return {
        ok: true,
        data: {
          slug, name: work!.name, status: postStatusOut(slug), scheduling: null, issuedLast12Months: null, employmentLast12Months: null, url: `${SITE_URL}/consular-posts/${slug}`,
          issuesImmigrantVisas: false, interviewPause: pauseOut(), history: [], monthlyIssuances: [], k1Visas: k1, ...own, unreadable,
        },
        meta: { source: STATE_SOURCE, asOf: own.nextInterviews.asOf, url: `${SITE_URL}/consular-posts/${slug}` },
      };
    }
    const asOf = post.history.length ? post.history[post.history.length - 1]!.asOf : null;
    return {
      ok: true,
      data: {
        ...postOut(post, asOf),
        issuesImmigrantVisas: true,
        interviewPause: pauseOut(),
        history: post.history.map((h) => ({ asOf: h.asOf, ...cellsOut(h.cells, h.asOf) })),
        // The total travels with the categories: an assistant that added them itself got it wrong.
        monthlyIssuances: post.months.map(({ month, byCategory }) => ({ month, total: Object.values(byCategory).reduce((sum, n) => sum + n, 0), byCategory })),
        k1Visas: k1,
        ...own,
        unreadable,
      },
      meta: { source: STATE_SOURCE, asOf, url: `${SITE_URL}/consular-posts/${post.slug}` },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Timelines people reported                                           */
/* ------------------------------------------------------------------ */

const TIMELINE_SOURCE =
  "People's own reports of their cases, merged across sources and counted once each. Self-reported. Only the timelines shared on PERM Tracker are checked.";

const stepOut = (s: StepFigure | SideFigure) => ({
  id: s.id,
  label: s.label,
  stage: s.group,
  verified: s.verified,
  cases: s.n,
  windowDays: s.windowDays,
  medianDays: s.median,
  p25Days: s.p25,
  p75Days: s.p75,
  stillWaiting: s.open ?? null,
  stillWaitingLonger: s.openLonger ?? null,
  finishedShare: s.doneShare ? { of: s.doneShare.of, done: s.doneShare.done } : null,
  averageDays: s.mean ?? null,
  nineInTenDays: s.p90 ?? null,
  withinMonths: s.within ? s.within.map(([months, cases]) => ({ months, cases })) : null,
  before: s.before ? { medianDays: s.before.median, cases: s.before.n } : null,
  allTime: s.allTime,
  months: s.months.map((m) => ({ month: m.month, cases: m.n, medianDays: m.median })),
});

const waitingOut = (w: WaitingSummary | undefined) =>
  w ? { heardFromDays: w.heardDays, heard: w.heard, byStage: w.byStage, lines: w.lines, unlisted: w.unlisted } : null;

/** An office's reported cases come in two sets the build keeps apart: employment-based, and family-based (Nov 26 2026). */
export const TIMELINE_BASES = ["employment", "family"] as const;

/** One step over the time frame asked for, in the shape every answer of the endpoint has: its figure is the one step. */
async function readStepOverTime(args: { office?: string | null; consulate?: string | null; basis?: string | null; step?: string | null; time?: string | null; countedBy?: string | null }): Promise<ReadResult<Record<string, unknown>>> {
  if (args.office || args.consulate) return bad("step and time cover every office and consulate together: leave out office and consulate.");
  if (!args.step) return bad("time and countedBy go with step: a step's id, from steps in this endpoint's answer.");
  if (args.time && !parseTimeFrame(args.time)) {
    return bad(TIME_WORDS);
  }
  const ask = parseStepAsk({ step: args.step.slice(0, 31), basis: args.basis, time: args.time, by: args.countedBy });
  if (!ask) return bad("step must be a step's id, basis employment or family, and countedBy finished or started.");
  return keep(`timelines:step:${ask.step}:${ask.basis}:${timeFrameKey(ask.time)}:${ask.by}`, async () => {
    const [choices, got] = await Promise.all([getStepChoices(), getStepTimes(ask.step, ask.basis, ask.time, ask.by)]);
    if (!choices) return notLoaded("The steps' own cases");
    const step = choices.steps.find((s) => s.id === ask.step);
    if (!step || !got) {
      return { ok: false, status: 404, code: "not_found", message: `No ${ask.basis}-based case reports that step. The ids are in steps.`, url: `${SITE_URL}/green-card-timelines` };
    }
    return {
      ok: true,
      data: {
        scope: "all",
        place: null,
        basis: ask.basis,
        asOf: got.asOf,
        cases: got.n,
        steps: [
          {
            id: step.id,
            label: step.label,
            stage: step.group,
            verified: step.verified,
            cases: got.n,
            windowDays: daysBetween(got.from, got.to) + 1,
            medianDays: got.median,
            p25Days: got.p25,
            p75Days: got.p75,
            stillWaiting: got.open ?? null,
            stillWaitingLonger: got.openLonger ?? null,
            finishedShare: null,
            averageDays: got.mean ?? null,
            nineInTenDays: got.p90 ?? null,
            withinMonths: got.within ? got.within.map(([months, cases]) => ({ months, cases })) : null,
            before: null,
            allTime: got.allTime,
            months: [],
          },
        ],
        timeFrame: { from: got.from, to: got.to, countedBy: ask.by },
        lastWeek: null,
        waiting: null,
        i140: null,
        overview: null,
        unreadable: [],
      },
      meta: { source: TIMELINE_SOURCE, asOf: got.asOf, url: `${SITE_URL}/green-card-timelines` },
    };
  });
}

type TimelineArgs = { office?: string | null; consulate?: string | null; center?: string | null; view?: string | null; basis?: string | null; step?: string | null; time?: string | null; countedBy?: string | null };

/** How the answer names a stored row's kind of place. */
const PLACE_KIND: Readonly<Record<PlaceRow["kind"], string>> = { office: "office", center: "center", post: "consulate" };

/**
 * The stored step-by-place figures ("stepplaces"): one step at every place, or every step at one place. Only what the
 * build stored: a place under its floor has its count and null days, and nothing here is worked out from cases.
 */
async function readPlaces(args: TimelineArgs): Promise<ReadResult<Record<string, unknown>>> {
  if (args.time || args.countedBy) return bad("view=places gives the standing figures: leave out time and countedBy.");
  const step = (args.step ?? "").slice(0, 31).trim().toLowerCase();
  const office = (args.office ?? "").slice(0, 8).trim().toUpperCase();
  const center = (args.center ?? "").slice(0, 8).trim().toUpperCase();
  const { slug: consulate, several } = consulateAsked(args.consulate);
  const basisAsked = (args.basis ?? "").slice(0, 20).trim().toLowerCase();
  if ([step, office, center, consulate].filter(Boolean).length !== 1) {
    return bad("view=places takes one of step (every place for it), office, center or consulate (every step there).");
  }
  if (office && !/^[A-Z]{3}$/.test(office)) return bad("office must be USCIS's three-letter office code, like SFV.");
  if (center && !/^[A-Z]{3}$/.test(center)) return bad("center must be a service center's code: NSC or TSC.");
  if (several) return several;
  if (consulate && !SLUG_RE.test(consulate)) return bad("consulate must be a consulate's slug, from the consulates list.");
  if (basisAsked && !(TIMELINE_BASES as readonly string[]).includes(basisAsked)) return bad("basis must be employment or family.");
  if (basisAsked && consulate) return bad("basis goes with step, office or center: a consulate's figures cover every visa category.");
  const basis = basisAsked === "family" ? "family" : "employment";
  // Reports name Texas "TSC"; USCIS's own list calls it "SSC".
  const centerCode = center ? (sourceCodes(officeKey(center)).find((c) => c === "NSC" || c === "TSC") ?? center) : "";
  return keep(`timelines:places:${step}:${office}:${centerCode}:${consulate}:${basis}`, async () => {
    const stored = await getStepPlaces();
    if (!stored) return notLoaded("The figures by place");
    const wanted: { kind: PlaceRow["kind"]; code: string } | null = office
      ? { kind: "office", code: office }
      : centerCode
        ? { kind: "center", code: centerCode }
        : consulate
          ? { kind: "post", code: consulate }
          : null;
    const rows = stored[basis].flatMap((s) =>
      (step && s.id !== step ? [] : s.places)
        .filter((p) => !wanted || (p.kind === wanted.kind && p.code === wanted.code))
        .map((p) => {
          const { name, href } = placeName(p.kind, p.code);
          return {
            step: s.id,
            label: s.label,
            kind: PLACE_KIND[p.kind],
            code: p.code,
            name,
            url: href ? `${SITE_URL}${href}` : null,
            cases: p.n,
            windowDays: (p as PlaceRow & { windowDays?: number | null }).windowDays ?? null,
            medianDays: p.median,
            nineInTenDays: p.p90,
            stillWaiting: p.open ?? null,
          };
        }),
    );
    if (rows.length === 0) {
      return {
        ok: false,
        status: 404,
        code: "not_found",
        message: step
          ? `No ${basis}-based case at any place reports a step called ${step}. The ids are in this endpoint's steps.`
          : `Too few ${consulate ? "" : `${basis}-based `}cases reported there for figures, or no such place.`,
        url: `${SITE_URL}/green-card-timelines`,
      };
    }
    return {
      ok: true,
      data: {
        scope: "places",
        place: wanted?.code ?? null,
        basis: consulate ? null : basis,
        asOf: stored.today,
        cases: null,
        steps: [],
        places: rows,
        lastWeek: null,
        waiting: null,
        i140: null,
        overview: null,
        unreadable: [],
      },
      meta: { source: TIMELINE_SOURCE, asOf: stored.today, url: `${SITE_URL}/green-card-timelines` },
    };
  });
}

/**
 * The timelines people reported: every case together, one consulate, or one USCIS office. An office's figures are its
 * employment-based cases by default, or its family-based cases with basis=family, never mixed, exactly as the hourly
 * build stores them (scripts/lib_reported_summary.py office_summaries: "office:<code>" and "office-family:<code>").
 */
export async function readTimelines(args: TimelineArgs = {}): Promise<ReadResult<Record<string, unknown>>> {
  if (args.view) return args.view === "places" ? readPlaces(args) : bad("view must be places.");
  if (args.center) return bad("center goes with view=places.");
  if (args.step || args.time || args.countedBy) return readStepOverTime(args);
  const office = (args.office ?? "").slice(0, 8).trim().toUpperCase();
  const { slug: consulate, several } = consulateAsked(args.consulate);
  const basisAsked = (args.basis ?? "").slice(0, 20).trim().toLowerCase();
  if (office && consulate) return bad("Give office or consulate, not both.");
  if (office && !/^[A-Z]{3}$/.test(office)) return bad("office must be USCIS's three-letter office code, like SFV.");
  if (several) return several;
  if (consulate && !SLUG_RE.test(consulate)) return bad("consulate must be a consulate's slug, from the consulates list.");
  if (basisAsked && !(TIMELINE_BASES as readonly string[]).includes(basisAsked)) return bad("basis must be employment or family.");
  // Family-based cases are kept apart overall ("family") and by office; a consulate's figures cover every category.
  if (basisAsked && consulate) return bad("basis goes with office or with neither: a consulate's figures cover every visa category.");
  const family = basisAsked === "family";
  return keep(`timelines:${office}:${consulate}:${family ? "family" : ""}`, async () => {
    if (office || consulate) {
      const place: PlaceSummary | null = office
        ? family
          ? await getOfficeFamilySummary(office)
          : await getOfficeSummary(office)
        : await getPostSummary(consulate);
      const page = office ? officeHref(office) : `/consular-posts/${consulate}`;
      if (!place) {
        return {
          ok: false,
          status: 404,
          code: "not_found",
          message: office
            ? `Too few ${family ? "family-based" : "employment-based"} cases reported at that office for figures, or no such office.`
            : "Too few reported cases at that consulate for figures, or no such consulate.",
          url: `${SITE_URL}/green-card-timelines`,
        };
      }
      return {
        ok: true,
        data: {
          scope: office ? "office" : "consulate",
          place: office || consulate,
          basis: office ? (family ? "family" : "employment") : null,
          asOf: place.today,
          cases: place.cases,
          steps: place.steps.map(stepOut),
          lastWeek: null,
          waiting: waitingOut(place.waiting),
          i140: null,
          overview: null,
          unreadable: [],
        },
        meta: { source: TIMELINE_SOURCE, asOf: place.today, url: `${SITE_URL}${page ?? "/green-card-timelines"}` },
      };
    }
    // The summary is the answer, so its failure throws. The overview is a part the answer can go without.
    const { unreadable, soft } = partsReader("timelines");
    const [summary, overview]: [ReportedSummary | null, Awaited<ReturnType<typeof getReportedOverview>> | null] = await Promise.all([
      family ? getFamilySummary() : getReportedSummary(),
      family ? Promise.resolve(null) : soft("overview", getReportedOverview()),
    ]);
    if (!summary) return notLoaded(family ? "The family-based timelines' figures" : "The reported timelines' figures");
    return {
      ok: true,
      data: {
        scope: "all",
        place: null,
        basis: family ? "family" : "employment",
        asOf: summary.today,
        cases: summary.headline.cases,
        steps: summary.steps.map(stepOut),
        beside: (summary.side ?? []).map(stepOut),
        lastWeek: summary.week ?? null,
        waiting: waitingOut(summary.waiting),
        i140: summary.i140,
        overview: overview
          ? {
              people: overview.people,
              inSeveral: overview.inSeveral,
              i140s: overview.i140s,
              // The kinds of place the page shows, never which group or sheet.
              sources: overview.byKind.map((s) => ({ name: REPORT_KINDS[s.kind], cases: s.cases })),
              offices: overview.offices,
            }
          : null,
        unreadable,
      },
      meta: { source: TIMELINE_SOURCE, asOf: summary.today, url: `${SITE_URL}/green-card-timelines` },
    };
  });
}

/* ------------------------------------------------------------------ */
/* The estimates' own record                                           */
/* ------------------------------------------------------------------ */

const gradedOut = (since: string | null, c: Cell | null | undefined) =>
  c
    ? {
        since,
        recorded: c.recorded,
        graded: c.graded,
        typicalMissDays: c.typicalMissDays,
        biasDays: c.biasDays,
        inRangeShare: c.inBandShare,
        within14Share: c.within14Share,
        overdue: c.overdue,
        missAtLeastDays: c.missAtLeastDays,
      }
    : null;

export async function readAccuracy(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("accuracy", async () => {
    const { unreadable, soft, settle } = partsReader("accuracy");
    const [checks, backtest, sample] = await Promise.all([
      soft("checks", getEstimateChecks()),
      soft("permBacktest", getEstimatorBacktest()),
      soft("dailySample", getScorecardSummary()),
    ]);
    settle(3);
    // Ours only: the summary's public half never holds another tracker's figures, and its worked examples (case
    // numbers) aren't part of this answer.
    const ours = (s: { since: string | null; bySource: Record<string, { all: Cell; current?: Cell }> } | undefined) => {
      const o = s?.bySource.ours;
      return gradedOut(s?.since ?? null, o ? (o.current ?? o.all) : null);
    };
    const cur = backtest?.current ?? null;
    const data = {
      checks: checks ? checks.map((c) => ({ key: c.key, estimate: c.estimate, result: c.result, basis: c.basis })) : null,
      permBacktest:
        backtest && cur
          ? {
              from: backtest.t0,
              to: backtest.end,
              decided: cur.decided,
              typicalMissDays: cur.typicalMissDays,
              within7Share: cur.within7Share,
              decidedByEndRight: cur.decidedByEndRight,
            }
          : null,
      dailySample: sample ? { perm: ours(sample.perm), pwd: ours(sample.pwd) } : null,
      unreadable,
    };
    if (!data.checks?.length && !data.permBacktest && !data.dailySample) return notLoaded("The estimates' checks");
    return {
      ok: true,
      data,
      meta: {
        source: "PERM Tracker's own estimates, graded against what DOL and the State Department did",
        asOf: sample?.perm.computedOn?.slice(0, 10) ?? backtest?.end ?? null,
        url: `${SITE_URL}/estimate-scorecard`,
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Immigration courts and judges                                       */
/* ------------------------------------------------------------------ */

const EOIR_SOURCE = "Justice Department, EOIR case data";

const courtsMissing = () => notLoaded("EOIR's immigration court figures");

/** Each way a decision ends, or null when nothing was decided. */
function outcomesOut(o: EoirFigures["outcomes"]) {
  const total = o.removal + o.protection + o.relief + o.voluntary_departure + o.terminated + o.other;
  if (total === 0) return null;
  return { removal: o.removal, protection: o.protection, relief: o.relief, voluntaryDeparture: o.voluntary_departure, terminated: o.terminated, other: o.other };
}

/** A court's figures, the same ones its page prints; a share or median the loader left out stays null. */
function courtFigures(c: EoirFigures) {
  return {
    pending: c.pending,
    receivedByFiscalYear: c.received_by_fy,
    decidedByFiscalYear: c.completed_by_fy,
    medianDays: c.median_days,
    outcomes: outcomesOut(c.outcomes),
    inAbsentiaShare: c.in_absentia,
    representedShare: c.represented_share,
    asylum: c.asylum && c.asylum.decided > 0 ? c.asylum : null,
  };
}

const courtRow = (c: ShownCourt, doc: EoirDoc) => ({
  slug: c.slug,
  name: c.title,
  state: c.state,
  city: c.city,
  pending: c.pending,
  decided: (c as EoirCourt).completed_by_fy[String(doc.fy)] ?? 0,
  medianDays: c.median_days,
  closed: c.closed && { on: c.closed.on, what: closureText(c.closed), movedTo: c.closed.movedTo?.slug ?? null, notice: c.closed.notice },
  url: `${SITE_URL}${courtHref(c)}`,
});

const eoirMeta = (asOf: string, path: string) => ({ source: EOIR_SOURCE, asOf, url: `${SITE_URL}${path}` });

export async function readCourts(): Promise<ReadResult<Record<string, unknown>>> {
  return keep("courts", async () => {
    const doc = await getEoirCourts();
    if (!doc) return courtsMissing();
    return {
      ok: true,
      data: { asOf: doc.as_of, fiscalYear: doc.fy, courts: shownCourts(doc).map((c) => courtRow(c, doc)) },
      meta: eoirMeta(doc.as_of, "/immigration-courts"),
    };
  });
}

export async function readCourt(slugInput: string): Promise<ReadResult<Record<string, unknown>>> {
  const slug = slugInput.slice(0, 121).trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return bad("That isn't a court's slug. The courts list gives each one's.");
  return keep(`court:${slug}`, async () => {
    const doc = await getEoirCourts();
    if (!doc) return courtsMissing();
    const courts = shownCourts(doc);
    const court = courts.find((c) => c.slug === slug);
    if (!court) {
      return { ok: false, status: 404, code: "not_found", message: "No immigration court by that slug. The courts list gives each one's.", url: `${SITE_URL}/immigration-courts` };
    }
    return {
      ok: true,
      data: {
        asOf: doc.as_of,
        fiscalYear: doc.fy,
        ...courtRow(court, doc),
        rank: court.rank,
        courtsListed: courts.length,
        ...courtFigures(court),
        everyCourt: courtFigures(doc.national),
      },
      meta: eoirMeta(doc.as_of, courtHref(court)),
    };
  });
}

/** A judge's row: shares only where the judge decided at least the page's smallest count. */
function judgeRow(j: ShownJudge, courts: readonly ShownCourt[]) {
  const court = courts.find((c) => c.code === j.court);
  const shares = judgeShares(j);
  return {
    slug: j.slug,
    name: j.display,
    court: court?.title ?? null,
    courtSlug: court?.slug ?? null,
    decisions: j.decisions,
    removedShare: shares?.removed ?? null,
    reliefOrProtectionShare: shares?.reliefOrProtection ?? null,
    url: `${SITE_URL}${judgeHref(j)}`,
  };
}

async function judgesAndCourts() {
  const [judges, courts] = await Promise.all([getEoirJudges(), getEoirCourts()]);
  return judges && courts ? { judges, courts, shown: shownCourts(courts), list: shownJudges(judges) } : null;
}

export async function readJudges(courtInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  const court = (courtInput ?? "").slice(0, 121).trim().toLowerCase();
  if (court && !SLUG_RE.test(court)) return bad("court must be a court's slug, from the courts list.");
  return keep(`judges:${court}`, async () => {
    const got = await judgesAndCourts();
    if (!got) return courtsMissing();
    const at = court ? got.shown.find((c) => c.slug === court) : null;
    if (court && !at) {
      return { ok: false, status: 404, code: "not_found", message: "No immigration court by that slug. The courts list gives each one's.", url: `${SITE_URL}/immigration-courts` };
    }
    const list = at ? judgesAt(got.list, at.code) : got.list;
    return {
      ok: true,
      data: { asOf: got.judges.as_of, fiscalYear: got.judges.fy, court: at?.slug ?? null, judges: list.map((j) => judgeRow(j, got.shown)) },
      meta: eoirMeta(got.judges.as_of, "/immigration-judges"),
    };
  });
}

export async function readJudge(slugInput: string): Promise<ReadResult<Record<string, unknown>>> {
  const slug = slugInput.slice(0, 121).trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return bad("That isn't a judge's slug. The judges list gives each one's.");
  return keep(`judge:${slug}`, async () => {
    const got = await judgesAndCourts();
    if (!got) return courtsMissing();
    const j = got.list.find((x) => x.slug === slug);
    if (!j) {
      return { ok: false, status: 404, code: "not_found", message: "No immigration judge by that slug. The judges list gives each one's.", url: `${SITE_URL}/immigration-judges` };
    }
    const national = judgeShares({ decisions: got.courts.national.decisions, outcomes: got.courts.national.outcomes });
    return {
      ok: true,
      data: {
        asOf: got.judges.as_of,
        fiscalYear: got.judges.fy,
        ...judgeRow(j, got.shown),
        rank: j.rank,
        judgesListed: got.list.length,
        active: j.active,
        outcomes: j.decisions >= MIN_SHARE_DECISIONS ? outcomesOut(j.outcomes) : null,
        inAbsentiaShare: j.in_absentia,
        decisionsByFiscalYear: j.decisions_by_fy,
        years: judgeYears(j).map((y) => ({
          fiscalYear: y.fy,
          decisions: y.decisions,
          removedShare: y.removed,
          reliefOrProtectionShare: y.reliefOrProtection,
          voluntaryDepartureShare: y.voluntaryDeparture,
          inAbsentiaShare: y.inAbsentia,
        })),
        everyCourt: { removedShare: national?.removed ?? null, reliefOrProtectionShare: national?.reliefOrProtection ?? null },
      },
      meta: eoirMeta(got.judges.as_of, judgeHref(j)),
    };
  });
}
