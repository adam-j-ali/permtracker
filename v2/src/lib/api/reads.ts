/**
 * What the API and the assistant tools answer, built from the same reads the
 * pages use. /v1 and /mcp both call these, so an endpoint and its tool can't
 * disagree.
 *
 * Every answer names its source and the date its data is true for, and links
 * the page it came from. Nothing here asks DOL live: the API answers from our
 * own records, which the nightly and afternoon sweeps keep current.
 */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";
import { normaliseFlagCaseNumber, normaliseRecordCaseNumber, type FlagCaseRef, type FlagProgram } from "@/lib/flagCaseNumber";
import { isEntityKind, type EntityKind } from "@/lib/entityPayload";
import { getEmployerMonths } from "@/lib/db/employerWait";
import { spanFigures } from "@/lib/employerMonths";
import { i140LastDay } from "@/lib/i140LastDay";
import { withheldBySlug } from "@/lib/privacy/withheld";
import { bulletinSource } from "@/lib/sourceWords";
import { parseTimeFrame, type TimeFrame } from "@/lib/timeFrame";
import { TIME_WORDS, monthsAsked } from "./timeAsked";
import { summariseDays } from "@/lib/waitSummary";
import { lookupCase, lookupHeldCases, type HeldCase } from "@/lib/db/caseLookup";
import type { FlagCaseRow, FlagDisclosedRow } from "@/lib/db/flagCases";
import { one } from "@/lib/db/client";
import { getEntityBySlug, getFreshness, getLiveBacklog } from "@/lib/db/publicData";
import { entityPending } from "@/lib/db/entityDetail";
import { searchByName } from "@/lib/db/entities";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getPermLine } from "@/lib/db/permLine";
import { getObservedDays } from "@/lib/db/pulse";
import { findFront } from "@/lib/liveQueue";
import { dolAverageLine, dolNow, dolPwdNow, pwdSentence } from "@/lib/dolNow";
import { formatMonth } from "@/lib/dolFormat";
import { formatDollars } from "@/lib/format";
import { countWords } from "@convex/lib/format";
import { CURRENT_PERIOD } from "@/lib/permEras";
import { DAYS_A_MONTH } from "@/lib/programGlance";
import { hasEveryWord } from "@/lib/fuzzy";
import { lineSentence, type PwdLine } from "@/lib/pwdLine";
import type { WaitTrend } from "@/lib/pwdNow";

import { certifiedShare } from "./share";
import { wageNote } from "@/lib/wageFormat";
import { pwd } from "@/lib/db/pwdCases";
import { lca } from "@/lib/db/lcaCases";
import {
  lookupSeasonalPosting,
  lookupSeasonalPostings,
  lookupSeasonalRecord,
  lookupSeasonalRecords,
  seasonal,
  type SeasonalPosting,
  type SeasonalRecord,
} from "@/lib/db/seasonalCases";
import { getSeasonalWaiting } from "@/lib/db/seasonalBoard";
import { getSeasonalCheck, getSeasonalTiming } from "@/lib/db/seasonalTiming";
import { getH2bGroupTiming, h2bGroupOf } from "@/lib/db/h2bGroups";
import { pickGroup } from "@/lib/h2bGroups";
import { decidedInFileOnly } from "@/lib/seasonalDetails";
import { isSeasonalApplication, isSeasonalWageRequest } from "@/lib/seasonalForms";
import { awaitingFirstDecision, backtestSupport, estimateDay, timingView, viewEstimate } from "@/lib/seasonalTiming";
import { getPwdEstimatorData } from "@/lib/db/estimate";
import { getPermWaitTrend, getPwdDayData, getPwdLine } from "@/lib/db/pwdDayQueue";
import { isOtherVisaRequest, pwdCaseDetermination } from "@/lib/pwdCaseEstimate";
import { estimatePermCase, loadPermEstimateContext } from "@/lib/db/permEstimate";
import { rfiEnteredOn } from "@/lib/db/rfiClock";
import { isDolWorkday } from "@/lib/pulseStats";
import { softFail } from "@/lib/softRead";
import { getGroup, GROUP_PATH, listGroups, type GroupKind, type GroupSummary } from "@/lib/db/groups";
import { closedLine } from "@/lib/todaySoFar";
import { enoughTyped, FINDER_PROGRAMS, isFinderProgram, type FinderProgram } from "@/lib/caseFinder";
import { FINDER_SORTS } from "@/lib/finderQuery";
import { findCase } from "@/lib/findCase";
import { GROUP_LIST, findStates, readState } from "./stateReads";
import { FILING_PROGRAMS, dayHref, type FilingProgram } from "@/lib/filingsByDay";
import { expectedStage, permExpected, pwdExpected, STAGE_WORDS, type ExpectedWindow } from "@convex/lib/expectedStage";
import { easternDay } from "@convex/lib/time";
import { stampDay } from "@/lib/statusDates";
import { ISO_MONTH_RE } from "@convex/lib/months";

export interface ApiMeta {
  /** Who published the underlying records. */
  source: string;
  /** The date the data is true for, `YYYY-MM-DD`, when one applies. */
  asOf: string | null;
  /** The page on permtracker.app that shows the same thing. */
  url: string;
}

export type ReadResult<T> =
  | { ok: true; data: T; meta: ApiMeta }
  | { ok: false; status: 400 | 403 | 404 | 429 | 503; code: string; message: string; url?: string; retryAfter?: number; /** What a name could mean, when it fits more than one. */ choices?: string[]; /** The law a calculation follows, for a question asked in general, with no dates of its own. */ rules?: readonly string[] };

const DOL_SOURCE = "U.S. Department of Labor, FLAG case status (flag.dol.gov) and OFLC disclosure files";
const PROGRAM_NAMES: Record<FlagProgram, string> = {
  perm: "PERM labor certification",
  pwd: "prevailing wage determination",
  lca: "H-1B labor condition application",
  seasonal: "H-2A, H-2B or CW-1 seasonal program",
};
const FLAG_PROGRAMS = { pwd, lca, seasonal } as const;
/** The finder's programs: the four above, and each seasonal program alone. */
const FINDER_PROGRAM_NAMES: Record<FinderProgram, string> = {
  ...PROGRAM_NAMES,
  h2a: "H-2A seasonal farm work",
  h2b: "H-2B seasonal non-farm work",
  cw1: "CW-1 Northern Mariana Islands work",
};

const bad = (message: string): ReadResult<never> => ({ ok: false, status: 400, code: "bad_request", message });
/** A date, with any time after it dropped. A check's stamp is an instant, so its day is stampDay's Eastern one. */
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : null);

/* ------------------------------------------------------------------ */
/* Cases                                                               */
/* ------------------------------------------------------------------ */

export interface CaseRecord {
  caseNumber: string;
  program: FlagProgram;
  programName: string;
  status: string | null;
  isFinal: boolean;
  filingDate: string | null;
  employer: string | null;
  jobTitle: string | null;
  /** When the sweep last asked DOL about this case. */
  statusCheckedOn: string | null;
  /** DOL's decided record, once a disclosure file carries the case. */
  decision: Record<string, unknown> | null;
  /** PERM only: the last day to file the I-140 on a certified case, from DOL's own decision day (i140LastDay). */
  i140FileBy?: string | null;
  /**
   * H-2A and H-2B only: the job as DOL accepted it, from its SeasonalJobs
   * feed (wage, workers, period, worksite), before any decision.
   */
  accepted?: Record<string, unknown> | null;
  /** PERM only: where the case's filing month stands in the queue. */
  queue: {
    filingMonth: string;
    casesFiledThatMonth: number;
    decidedFromThatMonth: number;
    pendingFromThatMonth: number;
    pendingFromEarlierMonths: number;
  } | null;
}

const caseUrl = (caseNumber: string) => `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;

const noRecordYet = (caseNumber: string): Extract<ReadResult<never>, { ok: false }> => ({
  ok: false,
  status: 404,
  code: "not_found",
  message:
    "No record of this case yet. A new filing can take a day or so to show here, and the case page on the site can ask DOL right now.",
  url: caseUrl(caseNumber),
});

/** A record we may hold and couldn't read just now, which is never "no record". */
const notReadNow = (caseNumber: string): Extract<ReadResult<never>, { ok: false }> => ({
  ok: false,
  status: 503,
  code: "unavailable",
  message: "Our records couldn't be read for this number just now. Try it again in a minute.",
  url: caseUrl(caseNumber),
});

/** What a caller sent as a case number, read as one; or the refusal that says it isn't. */
export function caseAsked(input: string): { ok: true; ref: FlagCaseRef } | Extract<ReadResult<never>, { ok: false }> {
  const ref = input.length > 40 ? null : normaliseRecordCaseNumber(input);
  if (ref) return { ok: true, ref };
  return {
    ok: false,
    status: 400,
    code: "bad_request",
    message:
      input.length > 40
        ? "That isn't a case number."
        : "That isn't a case number. PERM numbers look like G-100-26045-123456, prevailing wage P-100-..., H-1B I-200-....",
  };
}

function permAnswer(r: HeldCase): ReadResult<CaseRecord> {
  const d = r.decided;
  return {
    ok: true,
    data: {
      caseNumber: r.caseNumber,
      program: "perm",
      programName: PROGRAM_NAMES.perm,
      status: r.live?.status ?? d?.status ?? null,
      isFinal: r.live ? r.live.isFinal : true,
      filingDate: r.live?.filingDate ?? d?.receivedDate ?? null,
      employer: r.live?.employerName ?? d?.employerName ?? null,
      jobTitle: r.live?.jobTitle ?? d?.jobTitle ?? null,
      statusCheckedOn: stampDay(r.live?.lastCheckedAt),
      decision: d
        ? {
            status: d.status,
            receivedDate: d.receivedDate,
            decisionDate: d.decisionDate,
            daysToDecision: d.days,
            occupation: d.socTitle,
            worksiteState: d.state,
            offeredWage: d.wage,
          }
        : null,
      i140FileBy: i140LastDay(d?.status, d?.decisionDate),
      queue: r.cohort
        ? {
            filingMonth: r.cohort.month,
            casesFiledThatMonth: r.cohort.total,
            decidedFromThatMonth: r.cohort.decided,
            pendingFromThatMonth: r.cohort.sameMonthPending,
            pendingFromEarlierMonths: r.cohort.aheadOfMonth,
          }
        : null,
    },
    meta: { source: DOL_SOURCE, asOf: stampDay(r.live?.lastCheckedAt) ?? d?.decisionDate ?? null, url: caseUrl(r.caseNumber) },
  };
}

interface FlagParts {
  row: FlagCaseRow | null;
  disc: Omit<FlagDisclosedRow, "fiscalYear"> | null;
  extra: SeasonalRecord | null;
  posting: SeasonalPosting | null;
}

/** A wage request's, LCA's or seasonal case's answer, from the parts our records hold (at least one of them). */
function flagAnswer(ref: FlagCaseRef & { program: Exclude<FlagProgram, "perm"> }, { row, disc, extra, posting }: FlagParts): ReadResult<CaseRecord> {
  const isSeasonal = ref.program === "seasonal";
  const pay = disc ? wageNote(disc.wage, disc.wageUnit) : null;
  return {
    ok: true,
    data: {
      caseNumber: ref.caseNumber,
      program: ref.program,
      programName: PROGRAM_NAMES[ref.program],
      status: row?.status ?? disc?.status ?? extra?.status ?? null,
      isFinal: row ? row.isFinal : !!(disc ?? extra),
      filingDate: row?.filingDate ?? disc?.receivedDate ?? extra?.receivedDate ?? null,
      employer: row?.employerName ?? disc?.employerName ?? extra?.employerName ?? posting?.employerName ?? null,
      jobTitle: row?.jobTitle ?? disc?.jobTitle ?? extra?.jobTitle ?? posting?.jobTitle ?? null,
      statusCheckedOn: stampDay(row?.lastCheckedAt),
      decision: disc
        ? {
            status: disc.status,
            receivedDate: disc.receivedDate,
            decisionDate: disc.decisionDate,
            occupation: disc.socTitle,
            occupationCode: disc.socCode,
            wage: disc.wage,
            wageUnit: disc.wageUnit,
            ...(pay ? { wageNote: pay.note } : {}),
            worksiteState: disc.worksiteState,
            visaClass: disc.visaClass,
            lawFirm: disc.attorneyName,
            ...(extra
              ? {
                  workersRequested: extra.workers,
                  workersCertified: extra.workersCertified,
                  workBegins: extra.beginDate,
                  workEnds: extra.endDate,
                  worksiteCity: extra.worksiteCity,
                  worksiteCounty: extra.worksiteCounty,
                }
              : {}),
          }
        : extra
          ? {
              status: extra.status,
              receivedDate: extra.receivedDate,
              decisionDate: extra.decisionDate,
              occupation: extra.socTitle,
              occupationCode: extra.socCode,
              wage: extra.wage,
              wageUnit: extra.wageUnit,
              worksiteState: extra.worksiteState,
              visaClass: extra.visaClass,
              lawFirm: extra.attorneyName,
            }
          : null,
      ...(isSeasonal
        ? {
            accepted: posting
              ? {
                  acceptedDate: posting.acceptedDate,
                  submittedDate: posting.submittedDate,
                  occupation: posting.socTitle,
                  occupationCode: posting.socCode,
                  wage: posting.wage,
                  wageUnit: posting.wageUnit,
                  workersForeign: posting.workersForeign,
                  workBegins: posting.beginDate,
                  workEnds: posting.endDate,
                  worksiteCity: posting.worksiteCity,
                  worksiteCounty: posting.worksiteCounty,
                  worksiteState: posting.worksiteState,
                  jobOrderNumber: posting.jobOrderNumber,
                  wageDeterminationNumber: posting.pwdNumber,
                }
              : null,
          }
        : {}),
      queue: null,
    },
    meta: { source: DOL_SOURCE, asOf: stampDay(row?.lastCheckedAt) ?? disc?.decisionDate ?? null, url: caseUrl(ref.caseNumber) },
  };
}

export async function readCase(input: string): Promise<ReadResult<CaseRecord>> {
  const asked = caseAsked(input);
  if (!asked.ok) return asked;
  const { ref } = asked;
  if (ref.program === "perm") {
    const r = await lookupCase(ref.caseNumber, { discover: false });
    return r && (r.live || r.decided) ? permAnswer(r) : noRecordYet(ref.caseNumber);
  }

  const program = FLAG_PROGRAMS[ref.program];
  const isSeasonal = ref.program === "seasonal";
  // The published halves may fail on their own and the answer still stands on
  // what was read, but a failure is never a 404: with nothing found and a read
  // failed, it says so (a 503 the caller isn't charged for).
  let failed = false;
  const soft = <T,>(p: Promise<T>): Promise<T | null> =>
    p.catch((err: unknown) => {
      failed = true;
      return softFail("api.readCase", null)(err);
    });
  const [row, disc, extra, posting] = await Promise.all([
    program.lookup(ref.caseNumber, { discover: false }),
    soft(program.lookupDisclosed(ref.caseNumber)),
    // The seasonal record adds what the shared reader doesn't select (the
    // workers, the work period, the county) and covers the H-2B and CW-1 wage
    // requests, which DOL publishes in its prevailing wage file instead.
    isSeasonal ? soft(lookupSeasonalRecord(ref.caseNumber)) : Promise.resolve(null),
    isSeasonal ? soft(lookupSeasonalPosting(ref.caseNumber)) : Promise.resolve(null),
  ]);
  if (!row && !disc && !extra && !posting) return failed ? notReadNow(ref.caseNumber) : noRecordYet(ref.caseNumber);
  return flagAnswer({ caseNumber: ref.caseNumber, program: ref.program }, { row, disc, extra, posting });
}

/**
 * `readCase` for a short list of case numbers (the API's batch): the same answer for each, with every table read once
 * for the whole list and DOL never asked. A number any failed read covers answers "unavailable", so a decision or a
 * record is never left out in silence.
 */
export async function readCases(refs: readonly FlagCaseRef[]): Promise<Map<string, ReadResult<CaseRecord>>> {
  const of = (program: FlagProgram) => refs.filter((r) => r.program === program).map((r) => r.caseNumber);
  const none = { found: new Map<string, never>(), failed: new Set<string>() };
  const seasonalOnes = of("seasonal");
  const flag = async (program: "pwd" | "lca") => {
    const numbers = of(program);
    const [live, published] = await Promise.all([
      FLAG_PROGRAMS[program].lookupMany(numbers),
      FLAG_PROGRAMS[program].lookupDisclosedMany(numbers),
    ]);
    return { live, published };
  };
  const [permCases, pwdRead, lcaRead, seasonalLive, records, postings] = await Promise.all([
    lookupHeldCases(of("perm")),
    flag("pwd"),
    flag("lca"),
    seasonal.lookupMany(seasonalOnes),
    // The one published row a seasonal case has is both halves of readCase's answer: `disc` and `extra`.
    seasonalOnes.length ? lookupSeasonalRecords(seasonalOnes) : none,
    seasonalOnes.length ? lookupSeasonalPostings(seasonalOnes) : none,
  ]);
  const flags = { pwd: pwdRead, lca: lcaRead, seasonal: { live: seasonalLive, published: records } };
  const answer = ({ caseNumber: n, program }: FlagCaseRef): ReadResult<CaseRecord> => {
    const reads = program === "perm" ? [permCases] : [flags[program].live, flags[program].published, postings];
    if (reads.some((r) => r.failed.has(n))) {
      return notReadNow(n);
    }
    if (program === "perm") {
      const held = permCases.found.get(n);
      return held ? permAnswer(held) : noRecordYet(n);
    }
    const parts: FlagParts = {
      row: flags[program].live.found.get(n) ?? null,
      disc: flags[program].published.found.get(n) ?? null,
      extra: records.found.get(n) ?? null,
      posting: postings.found.get(n) ?? null,
    };
    return parts.row || parts.disc || parts.extra || parts.posting ? flagAnswer({ caseNumber: n, program }, parts) : noRecordYet(n);
  };
  return new Map(refs.map((ref) => [ref.caseNumber, answer(ref)]));
}

/* ------------------------------------------------------------------ */
/* Queue                                                               */
/* ------------------------------------------------------------------ */

/** The three seasonal applications in /queue, and why each has no month DOL is working on. */
const SEASONAL_APPLICATIONS = [
  { code: "H-300", program: "H-2A", order: "DOL prints no filing month for these: it decides H-2A applications by the first day of work, 30 days before it (20 CFR 655.160)." },
  { code: "H-400", program: "H-2B", order: "DOL prints no filing month for these: it works the applications filed in a season's first days by randomly assigned groups." },
  { code: "C-500", program: "CW-1", order: "DOL prints no filing month for these." },
] as const;

/** Two working weeks: enough for yesterday, the last working day and the same weekday before it. */
const DECISION_DAYS_SENT = 14;

type Snapshot = Awaited<ReturnType<typeof getProcessingTimes>>;

/** "How long does PERM take now", as /perm-queue opens: the newest month's median, then DOL's newest average. */
function permHowLong(pt: Snapshot, waits: WaitTrend | null): string | null {
  const newest = waits?.months.at(-1);
  const month = newest && newest.p50 > 0 ? formatMonth(newest.m) : null;
  const ours = month ? `The cases DOL decided in ${month} had waited ${(newest!.p50 / DAYS_A_MONTH).toFixed(1)} months or less from filing, half of them, by PERM Tracker's daily count.` : null;
  const average = dolAverageLine(dolNow(pt));
  return [ours, average && `${average}.`].filter(Boolean).join(" ") || null;
}

/** The same for a PERM wage request, as /tools/pwd-calculator opens, each wage source's month named. */
function pwdHowLong(pt: Snapshot, line: PwdLine | null): string | null {
  const n = dolPwdNow(pt);
  if (!line && !n.frontier) return null;
  const days = line ? `A PERM wage request takes about ${line.waitDays} days now. ${lineSentence(line, n)}` : pwdSentence(n);
  return n.otherFrontier ? `${days} That month is for requests using DOL's own wage survey (OEWS); those using another wage source are on ${n.otherFrontier}.` : days;
}

/** "DOL is closed today, Saturday.", with what came out anyway once the days are read; null on a day DOL works. */
function closedToday(days: readonly { date: string; total: number }[] | null, now = Date.now()): string | null {
  const today = easternDay(now);
  return closedLine(today, days?.find((d) => d.date === today)?.total ?? 0, now);
}

export async function readQueue(): Promise<ReadResult<Record<string, unknown>>> {
  // A backlog that can't be read is sent as null, never as an empty list that reads as "nothing pending".
  // The month by our own check is sent as null when it can't be read, never as DOL's last printed month.
  const [pt, backlog, line, seasonalWaiting, days, waits, pwdLine] = await Promise.all([
    getProcessingTimes(),
    getLiveBacklog().catch(softFail("api/reads.readQueue.getLiveBacklog", null)),
    getPermLine().catch(softFail("api/reads.readQueue.getPermLine", null)),
    getSeasonalWaiting().catch(softFail("api/reads.readQueue.getSeasonalWaiting", null)),
    getObservedDays(DECISION_DAYS_SENT).catch(softFail("api/reads.readQueue.getObservedDays", null)),
    getPermWaitTrend().catch(softFail("api/reads.readQueue.getPermWaitTrend", null)),
    getPwdLine().catch(softFail("api/reads.readQueue.getPwdLine", null)),
  ]);
  if (!pt) return { ok: false, status: 503, code: "unavailable", message: "DOL's processing times aren't loaded right now. Try again later." };
  return {
    ok: true,
    data: {
      perm: {
        asOf: pt.permAsOf,
        howLong: permHowLong(pt, waits),
        // The filing month DOL is deciding, measured each day from DOL's own case statuses (lib/permLine.ts). DOL's
        // page stopped printing a month on Oct 31 2026, so `queues[].workingOnMonth` can be empty while this isn't.
        decidingNow: line ? { month: line.month, asOf: line.asOf, source: "PERM Tracker's check of DOL's case status" } : null,
        // The oldest filing month DOL hasn't substantially decided (lib/liveQueue.ts, `findFront`).
        oldestOpenMonth: backlog ? (findFront(backlog)?.month ?? null) : null,
        // The whole queue in one number: a reader handed only the months adds them up, and an assistant adds them up wrong.
        pending: backlog ? backlog.reduce((n, m) => n + m.pending, 0) : null,
        // Each day's decisions, newest first. DOL prints no daily count: these are the changes our own checks saw.
        // A day DOL is closed says so, so a few decisions or none never read as a stall.
        decidedByDay: days ? [...days].reverse().map((d) => ({ ...d, closed: !isDolWorkday(d.date) })) : null,
        closedToday: closedToday(days),
        queues: pt.permQueues.map((q) => ({ queue: q.queue, workingOnMonth: q.priorityDate, asPrinted: q.raw })),
        averageDays: pt.permAverageDays.map((a) => ({
          determination: a.determination,
          month: a.month,
          // The window an average covers ("Last 30 Days"): DOL averages over windows, not months, from Oct 31 2026.
          period: a.period ?? null,
          calendarDays: a.calendarDays,
        })),
      },
      prevailingWage: {
        asOf: pt.pwdAsOf,
        howLong: pwdHowLong(pt, pwdLine),
        queues: pt.pwdQueues,
        permRequestsPending: pt.pwdPermBacklog,
        permRequestsPendingTotal: pt.pwdPermBacklog ? pt.pwdPermBacklog.reduce((n, m) => n + m.remainingRequests, 0) : null,
      },
      pendingPermByFilingMonth: backlog
        ? backlog.map((m) => ({
            month: m.month,
            filed: m.total,
            decided: m.decided,
            pending: m.pending,
            inAnalystReview: m.analystReview ?? null,
          }))
        : null,
      seasonal: seasonalWaiting
        ? SEASONAL_APPLICATIONS.map(({ code, program, order }) => {
            const months = seasonalWaiting.filter((w) => w.code === code);
            return {
              program,
              pending: months.reduce((n, w) => n + w.pending, 0),
              pendingByFilingMonth: months.map(({ month, pending }) => ({ month, pending })),
              workingOnMonth: null,
              order,
            };
          })
        : null,
    },
    meta: {
      source: "U.S. Department of Labor, FLAG processing times; pending counts by PERM Tracker from DOL case statuses",
      asOf: pt.permAsOf,
      url: `${SITE_URL}/perm-queue#wait`,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Visa bulletin                                                       */
/* ------------------------------------------------------------------ */


export async function readBulletin(month?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  if (month && !ISO_MONTH_RE.test(month)) return bad("month must look like 2026-10.");
  const cols = "bulletin_month, source_url, final_action, dates_for_filing, family_final_action, family_dates_for_filing";
  const r = month
    ? await one<Record<string, string | null>>(`SELECT ${cols} FROM visa_bulletins WHERE bulletin_month = ?`, [month])
    : await one<Record<string, string | null>>(`SELECT ${cols} FROM visa_bulletins ORDER BY bulletin_month DESC LIMIT 1`);
  if (!r) {
    const span = await one<{ first: string | null; last: string | null }>(
      "SELECT min(bulletin_month) AS first, max(bulletin_month) AS last FROM visa_bulletins",
    ).catch(softFail("api/reads.bulletinSpan", null));
    return {
      ok: false,
      status: 404,
      code: "not_found",
      message: span?.first
        ? `No bulletin held for that month. The archive runs from ${span.first} to ${span.last}, with a few months missing.`
        : "No bulletin held for that month.",
    };
  }
  const parse = (v: string | null | undefined) => (v ? JSON.parse(v) : null);
  const m = r.bulletin_month as string;
  // The next month's bulletin is out before its month starts, and an answer dated ahead of today reads as a mistake.
  const starts = `${m}-01`;
  const today = easternDay(Date.now());
  return {
    ok: true,
    data: {
      month: m,
      cells: "As printed: a date like 15JAN13, C (current: every priority date may proceed) or U (unavailable).",
      employment: { finalAction: parse(r.final_action), datesForFiling: parse(r.dates_for_filing) },
      family: { finalAction: parse(r.family_final_action), datesForFiling: parse(r.family_dates_for_filing) },
      sourceUrl: bulletinSource(r.source_url),
    },
    meta: { source: "U.S. Department of State, Visa Bulletin", asOf: starts < today ? starts : today, url: `${SITE_URL}/visa-bulletin/${m}` },
  };
}

/* ------------------------------------------------------------------ */
/* Employers, law firms, occupations                                   */
/* ------------------------------------------------------------------ */

/** The URL segment for each kind, and the site's page for it. */
export const ENTITY_PATHS: Record<string, { kind: EntityKind; page: string }> = {
  employers: { kind: "employer", page: "/perm-employers" },
  "law-firms": { kind: "attorney", page: "/perm-attorneys" },
  occupations: { kind: "occupation", page: "/perm-wages" },
};

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/;

function entityData(kind: EntityKind, page: string, e: NonNullable<Awaited<ReturnType<typeof getEntityBySlug>>>) {
  return {
    kind,
    slug: e.slug,
    name: e.name,
    rankByVolume: e.rank,
    publishedCases: e.total,
    certified: e.certified,
    denied: e.denied,
    certifiedShare: certifiedShare(e.certified, e.denied),
    medianDaysToDecision: e.medianDays,
    // Each kind carries only the fields its record holds: an occupation its
    // code and median offered wage, a law firm its state. Printing null for
    // the others read as missing data.
    ...(kind === "occupation" ? { occupationCode: e.code } : {}),
    ...(kind === "attorney" ? {} : { medianAnnualWage: e.medianAnnualWage }),
    ...(kind === "attorney" ? { state: e.state } : {}),
    // A law firm's last twelve months are decisions in DOL's files (ENTITY_ROW_COLS): its filings can't be counted.
    ...(kind === "attorney" ? { filingsLast12Months: null, decidedInNewest12Months: e.recent12m } : { filingsLast12Months: e.recent12m }),
    url: `${SITE_URL}${page}/${e.slug}`,
  };
}

/** An employer's median offered wage as one sentence with its unit, count, span, source and date; nothing without a wage. */
function medianOfferedWage(e: { medianAnnualWage: number | null; total: number }, through: string | null) {
  if (e.medianAnnualWage === null) return {};
  return {
    medianOfferedWage: `${formatDollars(e.medianAnnualWage)} a year: the typical wage offered on its PERM filings decided ${CURRENT_PERIOD}, whatever their outcome (${countWords(e.total, "filing")}), in DOL's disclosure files${through ? ` through ${through}` : ""}. An offer on a filing, not what anyone is paid.`,
  };
}

/**
 * The dates an entity answer is true for: the last decision in DOL's published
 * files (the counts, rates and medians), and the sweep that read DOL's live
 * status (the pending count). A failed read leaves the date null rather than
 * failing the answer.
 */
async function entityDates(): Promise<{ disclosedThrough: string | null; sweptOn: string | null }> {
  const f = await getFreshness().catch(softFail("api/reads.getFreshness", {} as Record<string, { asOf: string | null } | undefined>));
  return { disclosedThrough: day(f["perm-cases"]?.asOf), sweptOn: day(f["perm-case-status"]?.asOf) };
}

/** One employer's PERM cases in the months asked, from its stored months (perm_employer_months). */
async function employerPeriod(slug: string, pick: TimeFrame): Promise<ReadResult<Record<string, unknown> | null>> {
  const meta = { source: "", asOf: null, url: "" };
  const held = await getEmployerMonths(slug);
  if (!held) {
    return { ok: false, status: 503, code: "unavailable", message: "The counts by month aren't loaded right now. Try again later.", retryAfter: 3600 };
  }
  const asked = monthsAsked(pick, held.from, held.to);
  if (typeof asked === "string") return { ok: false, status: 400, code: "bad_request", message: asked };
  const got = held.months ? spanFigures(held.months, asked.months) : {};
  const wait = got.days ? summariseDays(got.days) : null;
  return {
    ok: true,
    data: {
      ...asked,
      wholeMonths: true,
      note: `Counted by whole months, from ${held.from}, the first one PERM Tracker watched. filed is by the month a case was filed; certified, denied and the typical days are changes seen in those months. Null means nothing is held for them.`,
      filed: got.filed ?? null,
      certified: got.certified ?? null,
      denied: got.denied ?? null,
      medianDays: wait?.p50 ?? null,
      decidedForMedian: wait?.n ?? null,
    },
    meta,
  };
}

export async function readEntity(kind: EntityKind, slug: string, timeInput?: string | null): Promise<ReadResult<Record<string, unknown>>> {
  if (!isEntityKind(kind)) return bad("Unknown kind.");
  if (!SLUG_RE.test(slug)) return bad("That isn't a valid name in a URL. Search by name first to find it.");
  // Only employers are held by month.
  const pick = kind === "employer" && timeInput ? parseTimeFrame(timeInput) : null;
  if (kind === "employer" && timeInput && !pick) return bad(TIME_WORDS);
  const page = Object.values(ENTITY_PATHS).find((p) => p.kind === kind)!.page;
  const [e, dates, live] = await Promise.all([
    getEntityBySlug(kind, slug),
    entityDates(),
    entityPending(kind, slug).catch(softFail("api/reads.entityPending", null)),
  ]);
  if (!e) return { ok: false, status: 404, code: "not_found", message: "No page by that name. Search by name to find the right one." };
  const period = pick && !withheldBySlug("employer", e.slug) ? await employerPeriod(e.slug, pick) : null;
  if (period && !period.ok) return period;
  return {
    ok: true,
    data: {
      ...entityData(kind, page, e),
      ...(kind === "employer" ? medianOfferedWage(e, dates.disclosedThrough) : {}),
      // DOL's live status for this entity's cases, from the latest sweep: the
      // queue the published files can't show, because they hold decided cases only.
      pendingNow: live
        ? {
            pending: live.pending,
            casesTracked: live.tracked,
            byStatus: live.stages.map((st) => ({ status: st.status, cases: st.n })),
            oldestPendingFiled: live.oldest ? live.oldest.slice(0, 10) : null,
            asOf: dates.sweptOn,
          }
        : null,
      ...(period ? { period: period.data } : {}),
    },
    meta: {
      source: "U.S. Department of Labor, OFLC PERM disclosure files (decided cases) and FLAG case status (pending)",
      asOf: dates.disclosedThrough,
      url: `${SITE_URL}${page}/${e.slug}`,
    },
  };
}

/** Search by name; `max` is the most one answer may hold (100 a page, an export's plan cap). */
export async function searchEntities(
  kind: EntityKind,
  q: string,
  limit = 25,
  max = 100,
): Promise<ReadResult<{ results: Record<string, unknown>[]; more: boolean }>> {
  if (!isEntityKind(kind)) return bad("Unknown kind.");
  const needle = q.trim();
  if (needle.length < 2 || needle.length > 120) return bad("Search with 2 to 120 characters.");
  const take = Math.min(Math.max(1, Math.floor(limit)), max);
  const page = Object.values(ENTITY_PATHS).find((p) => p.kind === kind)!.page;
  const [found, dates] = await Promise.all([searchByName(kind, needle, take + 1), entityDates()]);
  return {
    ok: true,
    data: {
      results: found.slice(0, take).map((e) => entityData(kind, page, e)),
      // One more was asked for so the answer can say there are more, rather
      // than imply it found everything.
      more: found.length > take,
    },
    meta: {
      source: "U.S. Department of Labor, OFLC PERM disclosure files (decided cases)",
      asOf: dates.disclosedThrough,
      url: `${SITE_URL}${page}?q=${encodeURIComponent(needle)}`,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Cities, industries and countries of citizenship                     */
/* ------------------------------------------------------------------ */

/** How many of each of a group's own lists an answer carries: the page's lists, shortened to what answers a question. */

const GROUP_SOURCE = "U.S. Department of Labor, OFLC PERM disclosure files (FY2016 on)";

export const isGroupKind = (kind: string): kind is GroupKind => Object.hasOwn(GROUP_PATH, kind);

const groupData = (g: GroupSummary) => ({
  name: g.label,
  slug: g.slug,
  url: `${SITE_URL}${GROUP_PATH[g.kind]}/${g.slug}`,
  total: g.total,
  certified: g.certified,
  denied: g.denied,
  withdrawn: g.withdrawn,
  medianAnnualWage: g.medianWage,
  fromFiscalYear: g.fyFrom,
  toFiscalYear: g.fyTo,
});

/** PERM decisions by worksite city, industry or country of citizenship, the busiest first, narrowed by words in the name. */
export async function findGroups(kind: string, q: string, limit = 25): Promise<ReadResult<{ results: Record<string, unknown>[]; more: boolean }>> {
  if (q.trim().length > 120) return bad("Search with up to 120 characters.");
  const take = Math.min(Math.max(1, Math.floor(limit)), 100);
  if (kind === "state") return findStates(q, take);
  if (!isGroupKind(kind)) return bad("kind is city, industry, country or state.");
  const [all, dates] = await Promise.all([listGroups(kind), entityDates()]);
  const found = all.filter((g) => hasEveryWord(q, [g.label]));
  return {
    ok: true,
    data: { results: found.slice(0, take).map(groupData), more: found.length > take },
    meta: { source: GROUP_SOURCE, asOf: dates.disclosedThrough, url: `${SITE_URL}${GROUP_PATH[kind]}` },
  };
}

export async function readGroup(kind: string, slug: string): Promise<ReadResult<Record<string, unknown>>> {
  if (kind !== "state" && !isGroupKind(kind)) return bad("kind is city, industry, country or state.");
  if (!SLUG_RE.test(slug)) return bad("That isn't a valid name in a URL. Search by name first to find it.");
  if (kind === "state") return readState(slug);
  const [g, dates] = await Promise.all([getGroup(kind, slug), entityDates()]);
  if (!g) return { ok: false, status: 404, code: "not_found", message: "No page by that name. Search by name to find the right one." };
  const d = g.detail;
  return {
    ok: true,
    data: {
      ...groupData(g),
      years: d.years,
      employers: d.employers.slice(0, GROUP_LIST).map((e) => ({ name: e.name, count: e.n })),
      occupations: d.occupations.slice(0, GROUP_LIST).map((o) => ({ socCode: o.code, title: o.title, count: o.n })),
      states: d.states.slice(0, GROUP_LIST).map((x) => ({ name: x.key, count: x.n })),
      cities: d.cities.slice(0, GROUP_LIST).map((x) => ({ name: x.label, count: x.n })),
      countries: d.countries.slice(0, GROUP_LIST).map((x) => ({ name: x.label, count: x.n })),
      industries: d.industries.slice(0, GROUP_LIST).map((x) => ({ name: x.title, count: x.n })),
    },
    meta: { source: GROUP_SOURCE, asOf: dates.disclosedThrough, url: `${SITE_URL}${GROUP_PATH[kind]}/${g.slug}` },
  };
}

/* ------------------------------------------------------------------ */
/* Estimate                                                            */
/* ------------------------------------------------------------------ */

/** How near an estimated day is, in the site's own words; null while it's far off. */
const howNear = (w: ExpectedWindow, today: string): string | null => {
  const stage = expectedStage(w, today);
  return stage && STAGE_WORDS[stage];
};

/** One wage request's date, as its own page gives it (src/lib/pwdCaseEstimate.ts): a day with a range, or a month. */
async function readWageRequestEstimate(caseNumber: string, today: string): Promise<ReadResult<Record<string, unknown>>> {
  const url = `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
  const [row, disclosed] = await Promise.all([
    pwd.lookup(caseNumber, { discover: false }),
    pwd.lookupDisclosed(caseNumber),
  ]);
  if (!row && !disclosed) {
    return { ok: false, status: 404, code: "not_found", message: "No record of this wage request yet, so no estimate. Try again tomorrow.", url };
  }
  if (row ? row.isFinal : true) {
    return {
      ok: true,
      data: { kind: "decided", status: row?.status ?? disclosed?.status ?? null, decisionDate: disclosed?.decisionDate ?? null },
      meta: { source: DOL_SOURCE, asOf: stampDay(row?.lastCheckedAt) ?? disclosed?.decisionDate ?? null, url },
    };
  }
  const request = row!;
  if (isOtherVisaRequest(request)) return bad("Wage request estimates cover PERM jobs only. DOL works the other visas' requests in lines of their own.");
  // DOL's table unread throws, never "no date"; our count unread leaves the table's month, as on the page.
  const [est, dayData] = await Promise.all([getPwdEstimatorData(), getPwdDayData()]);
  const got = pwdCaseDetermination(request, { est, dayData, today });
  const filingDate = day(request.filingDate);
  const status = request.status;
  const meta: ApiMeta = {
    source: "PERM Tracker's estimate, from the wage requests waiting in our check and DOL's pace. An estimate, not a promise.",
    asOf: today,
    url,
  };
  if (got?.day) {
    return {
      ok: true,
      data: {
        kind: "date",
        filingDate,
        status,
        estimatedDate: got.day.date,
        earliest: got.day.earliest,
        latest: got.day.latest,
        howNear: howNear(pwdExpected(got.day), today),
        basis: "The PERM wage requests filed before it and still in process, over how many DOL finishes each day it works.",
        pendingCasesAhead: got.day.requestsAhead,
        caveats: ["It assumes DOL keeps clearing requests at its recent rate."],
      },
      meta,
    };
  }
  if (got?.fallbackMonth) {
    return {
      ok: true,
      data: {
        kind: "month",
        filingDate,
        status,
        estimatedMonth: got.fallbackMonth,
        basis: "DOL's own table of wage requests waiting by month, at the rate it has been clearing them.",
        caveats: ["It assumes DOL keeps clearing requests at its recent rate."],
      },
      meta,
    };
  }
  return { ok: true, data: { kind: "none", filingDate, status, note: "Nothing we hold gives this request a defensible date." }, meta };
}

/**
 * One H-2A, H-2B or CW-1 application's date, as its own page gives it (`timingView`), and only where the weekly
 * backtest supports the method (`backtestSupport`). Everything else says why there's no date, in one sentence.
 */
async function readSeasonalEstimate(caseNumber: string, today: string): Promise<ReadResult<Record<string, unknown>>> {
  const url = `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
  const isH2b = caseNumber.startsWith("H-400-");
  const [row, record, posting, timing, check, groupOf, groupTiming] = await Promise.all([
    seasonal.lookup(caseNumber, { discover: false }),
    lookupSeasonalRecord(caseNumber),
    lookupSeasonalPosting(caseNumber).catch(softFail("api.seasonalEstimate.posting", null)),
    getSeasonalTiming(),
    getSeasonalCheck(),
    isH2b ? h2bGroupOf(caseNumber) : null,
    isH2b ? getH2bGroupTiming() : null,
  ]);
  if (!row && !record && !(await seasonal.lookupDisclosed(caseNumber))) {
    return { ok: false, status: 404, code: "not_found", message: "No record of this application yet, so no estimate. Try again tomorrow.", url };
  }
  if (!row || row.isFinal || decidedInFileOnly(row.status, record?.decisionDate ?? null)) {
    return {
      ok: true,
      data: { kind: "decided", status: row?.isFinal ? row.status : (record?.status ?? row?.status ?? null), decisionDate: record?.decisionDate ?? null },
      meta: { source: DOL_SOURCE, asOf: stampDay(row?.lastCheckedAt) ?? record?.decisionDate ?? null, url },
    };
  }
  const filingDate = row.filingDate?.slice(0, 10) ?? null;
  const status = row.status;
  const meta: ApiMeta = {
    source: "PERM Tracker's estimate, from how long DOL took on the applications it has decided. An estimate, not a promise.",
    asOf: today,
    url,
  };
  const none = (note: string): ReadResult<Record<string, unknown>> => ({ ok: true, data: { kind: "none", filingDate, status, note }, meta });
  if (isSeasonalWageRequest(caseNumber)) {
    return none("No date: DOL works these wage requests in filing order and prints only the month it's on, which /queue gives (prevailingWage.queues).");
  }
  if (!isSeasonalApplication(caseNumber)) {
    return none("No date: a job order comes before the H-2A application, and no estimate for one has been tested.");
  }
  if (!awaitingFirstDecision(status)) return none("No date: DOL has already made its first decision on this application, and what follows has no tested estimate.");
  const view = timingView({
    caseNumber,
    filingDate: estimateDay(caseNumber, row.submittedDate, filingDate),
    firstDay: posting?.beginDate ?? record?.beginDate ?? null,
    today,
    timing,
    group: groupOf && groupTiming ? pickGroup(groupTiming, groupOf.peak, groupOf.letter) : null,
  });
  if (!view) return none("No date: DOL's record gives this application no day to count from.");
  const support = backtestSupport(view, check);
  if (!support.ok) return none(support.sentence);
  const { predicted, early, late } = viewEstimate(view);
  return {
    ok: true,
    data: {
      kind: "date",
      filingDate,
      status,
      estimatedDate: predicted,
      earliest: early,
      latest: late,
      howNear: howNear({ to: view.to }, today),
      basis: view.group
        ? `DOL's H-2B assignment group ${view.group.letter} of ${view.group.of}, spaced from the ${view.group.previous} groups.`
        : view.basis === "start"
          ? "How many days before the first day of work DOL decided the H-2A applications it certified."
          : `How many days after filing DOL decided the ${view.visa} applications it certified${view.season ? ` that were filed ${view.season}` : ""}.`,
      caveats: [
        support.sentence,
        ...(view.pastTypical ? ["The usual day has passed."] : []),
      ],
    },
    meta,
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function readEstimate(args: { caseNumber?: string | null; filed?: string | null }): Promise<
  ReadResult<Record<string, unknown>>
> {
  const today = easternDay();
  let filingDate: string | null = null;
  let status = "ANALYST REVIEW";
  let url = `${SITE_URL}/tools/perm-timeline-calculator`;

  let rfiEntered: string | null = null;
  if (args.caseNumber) {
    const ref = normaliseFlagCaseNumber(args.caseNumber.slice(0, 40));
    if (!ref) return bad("That isn't a case number.");
    if (ref.program === "pwd") return readWageRequestEstimate(ref.caseNumber, today);
    if (ref.program === "seasonal") return readSeasonalEstimate(ref.caseNumber, today);
    if (ref.program !== "perm") {
      return bad("Decision estimates cover PERM cases (G-100-...), PERM wage requests (P-100-...) and H-2A, H-2B and CW-1 applications (H-300-, H-400-, C-500-...).");
    }
    url = `${SITE_URL}/perm-case-status?case=${encodeURIComponent(ref.caseNumber)}`;
    const r = await lookupCase(ref.caseNumber, { discover: false });
    if (!r || (!r.live && !r.decided)) {
      return { ok: false, status: 404, code: "not_found", message: "No record of this case yet, so no estimate. Try again tomorrow, or pass filed=YYYY-MM-DD.", url };
    }
    // DOL's live status decides when there is one: an appealed case is in the
    // published file as decided and pending again live, and the case page
    // gives it the no-date answer, so this must too.
    if (r.live ? r.live.isFinal : Boolean(r.decided)) {
      return {
        ok: true,
        data: { kind: "decided", status: r.live?.status ?? r.decided?.status ?? null, decisionDate: r.decided?.decisionDate ?? null },
        meta: { source: DOL_SOURCE, asOf: stampDay(r.live?.lastCheckedAt) ?? r.decided?.decisionDate ?? null, url },
      };
    }
    filingDate = r.live?.filingDate ?? null;
    status = r.live?.status ?? status;
    // An RFI case is dated from its own RFI day, as on the case page.
    if (status?.trim().toUpperCase() === "RFI ISSUED") rfiEntered = await rfiEnteredOn(ref.caseNumber).catch(softFail("api/reads.readEstimate.rfiEnteredOn", null));
  } else if (args.filed) {
    if (!DATE_RE.test(args.filed)) return bad("filed must look like 2026-02-15.");
    if (args.filed > today) return bad("filed can't be in the future.");
    filingDate = args.filed;
  } else {
    return bad("Pass case= with a PERM, PERM wage request, H-2A, H-2B or CW-1 number, or filed=YYYY-MM-DD for a PERM case.");
  }
  if (!filingDate) return { ok: false, status: 404, code: "not_found", message: "This case has no filing date on record, so no estimate.", url };

  const ctx = await loadPermEstimateContext();
  const { estimate, casesAhead } = estimatePermCase(ctx, { filingDate, status, rfiEnteredOn: rfiEntered }, today);
  const meta: ApiMeta = {
    source: "PERM Tracker's estimate, from DOL's published queue and the decision pace we measure. An estimate, not a promise.",
    asOf: today,
    url,
  };
  if (!estimate) {
    return { ok: true, data: { kind: "none", filingDate, status, note: "No model can give this case a defensible date." }, meta };
  }
  if (estimate.kind === "no-date") {
    return { ok: true, data: { kind: "no-date", filingDate, status, note: estimate.note, waitedDays: estimate.age }, meta };
  }
  return {
    ok: true,
    data: {
      kind: "date",
      filingDate,
      status,
      estimatedDate: estimate.estimatedDate,
      earliest: estimate.earliestDate,
      latest: estimate.latestDate,
      howNear: howNear(permExpected(estimate), today),
      model: estimate.modelLabel,
      basis: estimate.basis,
      pendingCasesAhead: casesAhead,
      caveats: estimate.caveats,
    },
    meta,
  };
}

/* ------------------------------------------------------------------ */
/* Finding a case without its number                                    */
/* ------------------------------------------------------------------ */

/** Cases one answer lists. A longer answer says it was cut; another box or closer dates narrow it. */
const FOUND_MAX = 50;

/**
 * A case found from what a caller knows about it, with no case number: any of the employer's name, words of the
 * job title and the law firm, with one filing day (`filed`), a range of days (`from` and `to`) or no date at all;
 * or by the worksite's state (and city with another box), the days DOL decided it, the yearly wage or an order, alone
 * or together, in any program, each seasonal one (H-2A, H-2B, CW-1) alone too. One ask is enough. The same read and the same matching as the site's finder (src/lib/findCase.ts), so the
 * API, the MCP tool, the chat and the page answer the same ask the same way. A failed read throws to the route's
 * 500, never "none".
 */
export async function findCases(args: {
  employer?: string | null;
  /** One filing day. The same as `from` and `to` both set to it. */
  filed?: string | null;
  from?: string | null;
  to?: string | null;
  program?: string | null;
  job?: string | null;
  firm?: string | null;
  /** The worksite's state, two letters. */
  state?: string | null;
  /** The worksite's city: it narrows another ask, never read alone. */
  city?: string | null;
  decidedFrom?: string | null;
  decidedTo?: string | null;
  /** The yearly wage between these, whole dollars, as text from a query or a number from a tool. */
  wageMin?: string | number | null;
  wageMax?: string | number | null;
  /** The order (src/lib/finderQuery.ts FINDER_SORTS). */
  sort?: string | null;
}): Promise<ReadResult<Record<string, unknown>>> {
  // Lengths first, then shapes: nothing below walks a string it hasn't capped.
  const employer = (args.employer ?? "").slice(0, 121).trim();
  const job = (args.job ?? "").slice(0, 81).trim();
  const firm = (args.firm ?? "").slice(0, 121).trim();
  const filed = (args.filed ?? "").slice(0, 11).trim();
  const from = (args.from ?? "").slice(0, 11).trim();
  const to = (args.to ?? "").slice(0, 11).trim();
  const program = (args.program ?? "perm").slice(0, 12).trim().toLowerCase();
  const state = (args.state ?? "").slice(0, 3).trim().toUpperCase();
  const city = (args.city ?? "").slice(0, 61).trim();
  const decidedFrom = (args.decidedFrom ?? "").slice(0, 11).trim();
  const decidedTo = (args.decidedTo ?? "").slice(0, 11).trim();
  const sort = (args.sort ?? "").slice(0, 20).trim();
  const wage = (v: string | number | null | undefined): number | null | "bad" => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : /^\d{1,9}$/.test(String(v).trim()) ? Number(String(v).trim()) : NaN;
    return Number.isInteger(n) && n >= 0 ? n : "bad";
  };
  const wageMin = wage(args.wageMin);
  const wageMax = wage(args.wageMax);
  if (employer.length > 120 || (employer !== "" && !enoughTyped(employer))) return bad("employer must be 2 to 120 characters of the employer's name.");
  if (job.length > 80) return bad("job must be at most 80 characters.");
  if (firm.length > 120 || (firm !== "" && !enoughTyped(firm))) return bad("firm must be 2 to 120 characters of the law firm's name.");
  if (filed && !DATE_RE.test(filed)) return bad("filed must be the filing day, like 2026-01-30.");
  if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) return bad("from and to must be days, like 2026-01-30.");
  if (filed && (from || to)) return bad("Give filed for one day, or from and to for a range of days, not both.");
  if (!isFinderProgram(program)) return bad(`program must be one of ${FINDER_PROGRAMS.join(", ")}.`);
  if (state && !/^[A-Z]{2}$/.test(state)) return bad("state must be two letters, like TX.");
  if (city.length > 60) return bad("city must be at most 60 characters.");
  if ((decidedFrom && !DATE_RE.test(decidedFrom)) || (decidedTo && !DATE_RE.test(decidedTo))) return bad("decidedFrom and decidedTo must be days, like 2026-01-30.");
  if (wageMin === "bad" || wageMax === "bad") return bad("wageMin and wageMax must be whole dollars a year, like 120000.");
  if (sort && !(FINDER_SORTS as readonly string[]).includes(sort)) return bad(`sort must be one of ${FINDER_SORTS.join(", ")}.`);
  const today = easternDay();

  const kind = program as FinderProgram;
  const got = await findCase(
    kind,
    { employer, title: job, firm, from: filed || from, to: filed || to, state, city, decidedFrom, decidedTo, wageMin, wageMax, ...(sort ? { sort } : {}) },
    today,
  );
  if (!got.ok) return bad(got.message);
  const a = got.answer;
  const oneDay = a.window && !a.window.assumed && a.window.from === a.window.to ? a.window.from : null;
  return {
    ok: true,
    data: {
      program: kind,
      programName: FINDER_PROGRAM_NAMES[kind],
      // "window": every case filed in the days read, matched by any word of the employer's name. "index": the
      // case search's index for the employer (by the start of its name) or the law firm, over any dates.
      readBy: a.by,
      // The days read. `assumed` is the newest three months, when no date was given with a job title alone.
      window: a.window,
      ...(oneDay ? { filed: oneDay } : {}),
      // What DOL's record holds for the days read, whatever was asked. `day` is the same under its older name.
      period: a.period,
      ...(oneDay && a.period ? { day: a.period } : {}),
      matchedEmployer: a.ofEmployer,
      matched: a.matched,
      cases: a.cases.slice(0, FOUND_MAX).map((c) => ({
        caseNumber: c.caseNumber,
        status: c.status,
        isFinal: c.final,
        employer: c.employer,
        jobTitle: c.jobTitle,
        filedOn: c.filedOn || null,
        decisionDate: c.decided ?? null,
        firstSeenDecided: c.seenDecided ?? null,
        ...(kind === "perm" ? { i140FileBy: i140LastDay(c.status, c.decided) } : {}),
        worksiteState: c.state ?? null,
        wageRequest: c.wageRequest ?? null,
        lawFirm: c.firm ?? null,
        url: `${SITE_URL}/perm-case-status?case=${encodeURIComponent(c.caseNumber)}`,
      })),
      truncated: a.matched > FOUND_MAX || a.capped,
      // With no employer fitting in a window of a month or less: the employers that did file in it under a close spelling.
      closeNames: a.close,
      // The firm a typed law firm's words named, with the other firms they could mean.
      lawFirm: a.firm ? { name: a.firm.name, alternatives: a.firm.alternatives.map((f) => f.name) } : null,
      lawFirmUnknown: a.firmUnknown,
      // A law firm was asked for: DOL names it only in its published files, so no pending case can be listed, and none
      // decided after the day they run through.
      decidedOnly: a.decidedOnly,
      ...(a.decidedOnly ? { lawFirmsThrough: a.firmsThrough ?? null } : {}),
      // What the ask leaves out, in words: a worksite, a wage and a firm are only in DOL's files.
      notes: a.notes ?? [],
      // A read stopped at its limit, so a case can be missing from this answer.
      dayListCapped: a.capped,
    },
    meta: {
      source: DOL_SOURCE,
      asOf: today,
      // A seasonal program alone shares the seasonal programs' day page.
      url: oneDay ? `${SITE_URL}${dayHref(oneDay, (FILING_PROGRAMS as readonly string[]).includes(kind) ? (kind as FilingProgram) : "seasonal")}` : `${SITE_URL}/case-search${employer ? `?q=${encodeURIComponent(employer)}` : ""}`,
    },
  };
}
