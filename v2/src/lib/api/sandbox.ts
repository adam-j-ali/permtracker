/**
 * What a sandbox key (pt_test_) gets: fixed sample answers, in the same shape
 * as the live ones, for building and testing against without touching the
 * live records or spending an allowance.
 *
 * NOTHING HERE IS A REAL RECORD. The case numbers carry day 000, a day DOL's
 * numbering never issues, so a sample can't be mistaken for somebody's case;
 * the employers and law firm are made up. Every answer's `meta.source` says
 * it's sample data. A request the samples don't cover answers 404 and names
 * the samples that exist.
 *
 * Pure and synchronous: no database, no Convex, no network.
 */
import { lotteryByLevel } from "@/lib/h1bLottery";
import { calculateDates, type DateAsk } from "./dateCalculations";
import { h1bSixYear, permVerdict } from "@/lib/h1bSixYear";
import { recordCatalogue } from "./recordCatalogue";
import { TIME_WORDS } from "./timeAsked";
import { parseTimeFrame, timeFrameKey } from "@/lib/timeFrame";
import { likeMatches } from "@/lib/db/like";
import type { ReadResult } from "./reads";

// A made-up sample's url opens the real list it would sit in: a page for a made-up name would answer 404.
export const SANDBOX_SOURCE = "PERM Tracker sandbox: fixed sample data for building and testing, not a real record";
const AS_OF = "2026-10-01";
const SITE = "https://permtracker.app";

const meta = (url: string, asOf: string | null = AS_OF) => ({ source: SANDBOX_SOURCE, asOf, url: `${SITE}${url}` });

/** The sample cases, by number: one pending PERM case, one decided, a wage request and an LCA. */
export const SANDBOX_CASES: Record<string, Record<string, unknown>> = {
  "G-100-26000-000101": {
    caseNumber: "G-100-26000-000101",
    program: "perm",
    programName: "PERM labor certification",
    status: "ANALYST REVIEW",
    isFinal: false,
    filingDate: "2026-02-10",
    employer: "Example Robotics LLC",
    jobTitle: "Software Engineer",
    statusCheckedOn: AS_OF,
    decision: null,
    queue: {
      filingMonth: "2026-02",
      casesFiledThatMonth: 9_800,
      decidedFromThatMonth: 410,
      pendingFromThatMonth: 9_390,
      pendingFromEarlierMonths: 31_200,
    },
  },
  "G-100-26000-000102": {
    caseNumber: "G-100-26000-000102",
    program: "perm",
    programName: "PERM labor certification",
    status: "CERTIFIED",
    isFinal: true,
    filingDate: "2025-06-02",
    employer: "Example Robotics LLC",
    jobTitle: "Data Scientist",
    statusCheckedOn: AS_OF,
    decision: {
      status: "Certified",
      receivedDate: "2025-06-02",
      decisionDate: "2026-04-14",
      daysToDecision: 316,
      occupation: "Data Scientists",
      worksiteState: "CA",
      offeredWage: 165_000,
    },
    i140FileBy: "2026-10-10",
    queue: null,
  },
  "P-100-26000-000103": {
    caseNumber: "P-100-26000-000103",
    program: "pwd",
    programName: "prevailing wage determination",
    status: "IN PROCESS",
    isFinal: false,
    filingDate: "2026-08-20",
    employer: "Example Robotics LLC",
    jobTitle: "Software Engineer",
    statusCheckedOn: AS_OF,
    decision: null,
    queue: null,
  },
  "I-200-26000-000104": {
    caseNumber: "I-200-26000-000104",
    program: "lca",
    programName: "H-1B labor condition application",
    status: "CERTIFIED",
    isFinal: true,
    filingDate: "2026-03-03",
    employer: "Sample Analytics Inc.",
    jobTitle: "Machine Learning Engineer",
    statusCheckedOn: AS_OF,
    decision: {
      status: "Certified",
      receivedDate: "2026-03-03",
      decisionDate: "2026-03-10",
      occupation: "Software Developers",
      occupationCode: "15-1252",
      wage: 148_000,
      wageUnit: "Year",
      worksiteState: "WA",
      visaClass: "H-1B",
      lawFirm: "Sample & Partners LLP",
    },
    queue: null,
  },
};

const ENTITIES = {
  employer: [
    {
      kind: "employer",
      slug: "example-robotics-llc",
      name: "Example Robotics LLC",
      rankByVolume: 1_204,
      publishedCases: 86,
      certified: 81,
      denied: 2,
      certifiedShare: 0.976,
      medianDaysToDecision: 312,
      medianAnnualWage: 142_000,
      medianOfferedWage:
        "$142,000 a year: the median wage offered on its PERM filings decided since FY2024, whatever their outcome (86 filings), in DOL's disclosure files through 2026-09-30. An offer on a filing, not what anyone is paid.",
      filingsLast12Months: 22,
      url: `${SITE}/perm-employers`,
    },
    {
      kind: "employer",
      slug: "sample-analytics-inc",
      name: "Sample Analytics Inc.",
      rankByVolume: 3_870,
      publishedCases: 19,
      certified: 18,
      denied: 0,
      certifiedShare: 1,
      medianAnnualWage: 128_000,
      medianDaysToDecision: 298,
      filingsLast12Months: 5,
      url: `${SITE}/perm-employers`,
    },
  ],
  attorney: [
    {
      kind: "attorney",
      slug: "sample-partners-llp",
      name: "Sample & Partners LLP",
      rankByVolume: 412,
      publishedCases: 640,
      certified: 598,
      denied: 11,
      certifiedShare: 0.982,
      medianDaysToDecision: 305,
      state: "NY",
      filingsLast12Months: null,
      decidedInNewest12Months: 140,
      url: `${SITE}/perm-attorneys`,
    },
  ],
  occupation: [
    {
      kind: "occupation",
      slug: "software-developers",
      name: "Software Developers",
      rankByVolume: 1,
      publishedCases: 50_000,
      certified: 48_900,
      denied: 600,
      certifiedShare: 0.988,
      medianDaysToDecision: 301,
      occupationCode: "15-1252",
      medianAnnualWage: 152_000,
      filingsLast12Months: 14_000,
      url: `${SITE}/perm-wages/software-developers`,
    },
  ],
} as const;

const KIND_BY_SEGMENT: Record<string, keyof typeof ENTITIES> = {
  employers: "employer",
  "law-firms": "attorney",
  occupations: "occupation",
};
const PAGE_BY_KIND: Record<keyof typeof ENTITIES, string> = {
  employer: "/perm-employers",
  attorney: "/perm-attorneys",
  occupation: "/perm-wages",
};

const notInSandbox = (message: string): ReadResult<never> => ({ ok: false, status: 404, code: "not_found", message });

export const SANDBOX_CASE_NUMBERS = Object.keys(SANDBOX_CASES);

/** One sample case, or a 404 naming the ones that exist. */
export function sandboxCase(input: string, opts: { live?: boolean } = {}): ReadResult<Record<string, unknown>> {
  const n = input.trim().toUpperCase();
  const c = SANDBOX_CASES[n];
  if (!c) {
    return notInSandbox(
      `The sandbox holds four sample cases: ${SANDBOX_CASE_NUMBERS.join(", ")}. A live key looks up any real case.`,
    );
  }
  return {
    ok: true,
    data: opts.live ? { ...c, askedDolLive: true } : c,
    meta: meta(`/perm-case-status?case=${encodeURIComponent(n)}`),
  };
}

/** Sample search results for a kind, matched as the API's name search matches (its LIKE, src/lib/db/like.ts). */
export function sandboxSearch(kind: keyof typeof ENTITIES, q: string): ReadResult<Record<string, unknown>> {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2 || needle.length > 120) {
    return { ok: false, status: 400, code: "bad_request", message: "Search with 2 to 120 characters." };
  }
  const results = ENTITIES[kind].filter((e) => likeMatches(e.name, needle));
  return { ok: true, data: { results, more: false }, meta: meta(`${PAGE_BY_KIND[kind]}?q=${encodeURIComponent(needle)}`) };
}

/** Every sample record of a kind, for a sandbox export. */
export function sandboxEntities(kind: keyof typeof ENTITIES): readonly Record<string, unknown>[] {
  return ENTITIES[kind];
}

function sandboxEntity(kind: keyof typeof ENTITIES, slug: string): ReadResult<Record<string, unknown>> {
  const e = ENTITIES[kind].find((x) => x.slug === slug);
  if (!e) {
    return notInSandbox(`The sandbox's sample ${kind === "attorney" ? "law firms" : `${kind}s`} are: ${ENTITIES[kind].map((x) => x.slug).join(", ")}.`);
  }
  return {
    ok: true,
    data: {
      ...e,
      pendingNow: { pending: 12, casesTracked: 98, byStatus: [{ status: "ANALYST REVIEW", cases: 12 }], oldestPendingFiled: "2025-11-04", asOf: AS_OF },
    },
    meta: meta(`${PAGE_BY_KIND[kind]}/${slug}`),
  };
}

const SAMPLE_QUEUE = {
  perm: {
    asOf: AS_OF,
    decidingNow: { month: "2026-02", asOf: AS_OF, source: "PERM Tracker's check of DOL's case status" },
    howLong: "The cases DOL decided in November 2026 had waited 8.0 months from filing at the median, by PERM Tracker's daily count.",
    oldestOpenMonth: "2026-01",
    pending: 18_590,
    decidedByDay: [{ date: AS_OF, total: 640, certified: 590, denied: 30, withdrawn: 20, closed: false }],
    closedToday: null,
    queues: [{ queue: "Analyst Review", workingOnMonth: "2025-12", asPrinted: "December 2025" }],
    averageDays: [{ determination: "Analyst Review", month: null, period: "Last 30 Days", calendarDays: 470 }],
  },
  prevailingWage: {
    asOf: AS_OF,
    howLong: "A PERM wage request takes about 100 days now.",
    queues: [{ program: "PERM", oewsReceiptDate: "2026-07", nonOewsReceiptDate: "2026-06" }],
    permRequestsPending: [
      { receiptMonth: "2026-08", remainingRequests: 9_400 },
      { receiptMonth: "2026-09", remainingRequests: 11_600 },
    ],
    permRequestsPendingTotal: 21_000,
  },
  pendingPermByFilingMonth: [
    { month: "2026-01", filed: 10_100, decided: 900, pending: 9_200, inAnalystReview: 9_050 },
    { month: "2026-02", filed: 9_800, decided: 410, pending: 9_390, inAnalystReview: 9_300 },
  ],
  seasonal: [
    {
      program: "CW-1",
      pending: 240,
      pendingByFilingMonth: [{ month: "2026-09", pending: 150 }, { month: "2026-08", pending: 90 }],
      workingOnMonth: null,
      order: "DOL prints no filing month for these.",
    },
  ],
};

const SAMPLE_BULLETIN = {
  month: "2026-10",
  cells: "As printed: a date like 15JAN13, C (current: every priority date may proceed) or U (unavailable).",
  employment: {
    finalAction: { EB2: { "ALL CHARGEABILITY AREAS EXCEPT THOSE LISTED": "01APR24", INDIA: "01JAN13" } },
    datesForFiling: { EB2: { "ALL CHARGEABILITY AREAS EXCEPT THOSE LISTED": "01OCT24", INDIA: "01JUN13" } },
  },
  family: { finalAction: null, datesForFiling: null },
  sourceUrl: "https://travel.state.gov/",
};

/** The finder's sample: the pending sample case, found by its employer and filing day. */
const SAMPLE_FOUND = {
  program: "perm",
  programName: "PERM labor certification",
  readBy: "window",
  window: { from: "2026-02-10", to: "2026-02-10", assumed: false },
  filed: "2026-02-10",
  period: { filed: 412, decided: 18, waiting: 394 },
  day: { filed: 412, decided: 18, waiting: 394 },
  matchedEmployer: 1,
  matched: 1,
  cases: [
    {
      caseNumber: "G-100-26000-000101",
      status: "ANALYST REVIEW",
      isFinal: false,
      employer: "Example Robotics LLC",
      jobTitle: "Software Engineer",
      filedOn: "2026-02-10",
      decisionDate: null,
      worksiteState: null,
      wageRequest: null,
      lawFirm: null,
      url: `${SITE}/perm-case-status?case=G-100-26000-000101`,
    },
  ],
  truncated: false,
  closeNames: [],
  lawFirm: null,
  lawFirmUnknown: false,
  decidedOnly: false,
  dayListCapped: false,
};

const SAMPLE_ESTIMATE = {
  kind: "date",
  filingDate: "2026-02-10",
  status: "ANALYST REVIEW",
  estimatedDate: "2026-12-04",
  earliest: "2026-11-27",
  latest: "2026-12-17",
  howNear: null,
  model: "Decision pace",
  basis: "Sample: cases ahead divided by DOL's measured pace.",
  pendingCasesAhead: 40_100,
  caveats: ["Sample data: the sandbox's estimate never changes."],
};

/* The figure answers (API 1.2). Every figure is made up; the blocks are numbers USCIS hasn't reached. */

const g = (count: number, share: number, low: number, high: number) => ({ count, estimated: count * 10, share, low, high });
const SAMPLE_GROUPS_I485 = {
  approved: g(12, 0.4, 0.24, 0.58),
  denied: g(0, 0, 0, 0.11),
  withdrawn: g(0, 0, 0, 0.11),
  closed: g(0, 0, 0, 0.11),
  revoked: g(0, 0, 0, 0.11),
  rfe: g(3, 0.1, 0.03, 0.26),
  waiting: g(15, 0.5, 0.33, 0.67),
};

const SAMPLE_RECEIPT_BLOCKS = {
  form: "I-485",
  forms: ["I-485", "I-765", "I-131"],
  approvalsSeenUpTo: "IOE00002",
  near: null,
  blocks: [
    { block: "IOE00001", counted: 30, approved: SAMPLE_GROUPS_I485.approved },
    { block: "IOE00002", counted: 30, approved: SAMPLE_GROUPS_I485.approved },
  ],
  casesInSample: 2_000,
};

const mixGroup = (group: string, label: string, cases: number, total: number) => ({ group, label, cases, share: cases / total, parts: [{ label, cases }] });
const SAMPLE_RECEIPT_BLOCK = {
  block: "IOE00001",
  series: "online",
  numbers: 100_000,
  estimated: true,
  forms: [{ form: "I-485", counted: 30, groups: SAMPLE_GROUPS_I485 }],
  countsNote: null,
  checked: {
    asOf: AS_OF,
    every: false,
    numbersChecked: 4_000,
    received: { from: "2026-02-02", to: "2026-02-09" },
    cases: 80,
    choices: [
      {
        form: null,
        label: "All forms",
        cases: 80,
        groups: [mixGroup("approved", "Approved", 30, 80), mixGroup("rfe", "Evidence request", 10, 80), mixGroup("waiting", "Waiting", 40, 80)],
        waiting: [{ step: "Being processed", cases: 40, share: 0.5 }],
      },
      {
        form: "I-485",
        label: "I-485, green card",
        cases: 40,
        groups: [mixGroup("approved", "Approved", 16, 40), mixGroup("rfe", "Evidence request", 4, 40), mixGroup("waiting", "Waiting", 20, 40)],
        waiting: [{ step: "Being processed", cases: 20, share: 0.5 }],
      },
    ],
  },
  employmentBasedI485: {
    asOf: AS_OF,
    settled: true,
    i485: 40,
    filedWithJ: 20,
    paired: 18,
    chance: 0.02,
    approved: { count: 8, share: 0.45, low: 0.3, high: 0.6 },
    waiting: { count: 9, share: 0.5, low: 0.35, high: 0.65 },
    deniedOrClosed: { count: 1, share: 0.05, low: 0.01, high: 0.2 },
    note: "Sample data: the sandbox's split never changes.",
  },
  before: null,
  after: "IOE00002",
  approvalsByDay: [{ day: AS_OF, cases: 2 }],
  recentMoves: [{ day: AS_OF, form: "I-485", movedTo: "approved", cases: 2 }],
  unreadable: [],
};

const SAMPLE_PROCESSING_TIMES = {
  visa: null,
  filing: null,
  localOffices: null,
  decisions: { quarter: { fiscalYear: 2026, quarter: 3, approved: 9_000, denied: 1_000, approvedShare: 0.9 }, askedForEvidence: { percent: 10, cases: 1_000 } },
  form: "I-485",
  office: "NBC",
  postedOn: "2026-09-25",
  previousPostedOn: "2026-08-25",
  unreadable: [],
  howLong: ["USCIS decided half its employment-based I-485s within 6 months in FY2026 Q3, its median."],
  firstPosting: "2022-03-01",
  postings: 160,
  forms: ["I-130", "I-140", "I-485", "I-765"],
  times: [
    {
      form: "I-485",
      subtype: "Sample category",
      label: "Sample category",
      office: "NBC",
      officeLabel: "Sample Service Center",
      months: 10.5,
      previousMonths: 11,
      asPrinted: "10.5 Months",
      inquiryFrom: "2025-10-01",
      history: [
        { postedOn: "2026-08-25", months: 11 },
        { postedOn: "2026-09-25", months: 10.5 },
      ],
    },
  ],
};

const SAMPLE_RFE_COUNTS = { received: 1_200, completions: 1_000, approved: 960, denied: 40, decidedAfterRfe: 100, approvedAfterRfe: 80, rfeShare: 0.1, approvedShareAfterRfe: 0.8 };
const SAMPLE_LCA_WAGES = { soc: "15-1252", employer: null, employerName: null, state: "CA", fiscalYear: null, fromFiscalYear: null, toFiscalYear: null, filings: 1000, average: 152000, p5: 98000, p25: 125000, median: 150000, p75: 178000, p95: 215000, note: null };

const SAMPLE_WAGE_LEVELS = {
  soc: "15-1252",
  state: "TX",
  wageYear: 2026,
  areas: [{ area: "12420", name: "Sample area, TX", level1: 80_000, level2: 100_000, level3: 120_000, level4: 140_000, note: null }],
  h1bLottery: lotteryByLevel(),
};

const SAMPLE_MONTH_SO_FAR = {
  form: "I-485",
  month: "2026-09",
  countedTo: "2026-09-03",
  approved: 3_000,
  denied: 300,
  workingDaysInMonth: 21,
  approvedPerWorkingDay: null,
  estimatedApprovedInMonth: null,
  uscisOwnCount: { month: "2026-07", approved: 30_000, workingDays: 22 },
  days: [
    { day: "2026-09-01", approved: 1_500, denied: 150, stillBeingCounted: false },
    { day: "2026-09-02", approved: 1_000, denied: 100, stillBeingCounted: true },
    { day: "2026-09-03", approved: 500, denied: 50, stillBeingCounted: true },
  ],
  weekAgainstLast: { from: "2026-08-27", to: "2026-09-02", approved: 7_000, approvedWeekBefore: 8_500, denied: 700, deniedWeekBefore: 690, federalHolidays: [] },
  filedIn: { halfFiledSince: "2026-03", waitedOverAYear: 500, filingMonthKnown: 2_800, months: [{ month: "2026-06", approved: 1_000 }, { month: "2026-03", approved: 1_000 }], before: { month: "2025-04", approved: 800 } },
  unreadable: [],
};

const SAMPLE_DECISIONS = {
  form: "I-485",
  time: "3",
  dailyCount: { from: "2026-08-01", to: "2026-09-03", approved: 40_000, denied: 4_000, stillBeingCounted: true },
  uscisReport: { from: "2026-07", to: "2026-07", approved: 30_000, denied: 3_000, monthsMissing: [] },
  dailyCountStarts: "2026-08-01",
  paceNote: null,
  approvalWaits: {
    weeks: [{ weekOf: "2026-08-24", approved: 3_000, medianDays: 200, lowDays: 190, highDays: 210, shareWithin21Days: 0.02 }],
    receivedDayWithinDays: 1,
    newestWholeWeek: "2026-08-24",
  },
  filingWeeks: null,
  filedMonths: null,
  dailyMoves: null,
  byReceiptLetters: null,
  unreadable: [],
};

const SAMPLE_PREMIUM = {
  form: "I-140",
  filings: [
    {
      form: "I-140",
      name: "Green card petition (I-140)",
      who: "Sample categories.",
      businessDays: 15,
      period: "15 business days",
      fee: 1_000,
      startsWhen: "i907_received",
      sample: { watched: 1_000, actedInTime: 950, actedInTimeShare: 0.95, decidedInBusinessDays: 8, decidedInCases: 900 },
      url: `${SITE}/uscis-processing-times/i-140#premium-sample`,
    },
  ],
  feeSchedule: "Sample edition",
  refundsForMissedClock: { years: "sample years", forms: [{ form: "I-140", refundsAYear: 10, requestsAYear: 1_000, refundedShare: 0.01 }], source: `${SITE}/premium-processing` },
  sampleFrom: "2026-08-01",
  sampleTo: AS_OF,
  unreadable: [],
};

/** Worked out by the calculator from the docs' example dates, for the sandbox's fixed day. */
const sampleH1bLimit = () => {
  const start = "2023-03-01";
  const a = h1bSixYear({ start, daysOutside: 10, permFiled: "2028-01-15" }, AS_OF);
  if (!a.ok || !a.r.perm) throw new Error("the sandbox's H-1B dates aren't readable");
  return {
    start,
    daysOutside: a.daysOutside,
    limitDate: a.r.maxOutDate,
    filePermBy: a.r.permFileBy,
    today: AS_OF,
    daysLeftToFile: a.r.daysOfMargin,
    perm: { filed: a.r.perm.filed, daysBeforeLimit: a.r.perm.daysBeforeMaxOut, meets365Days: a.r.perm.qualifies, verdict: permVerdict(a.r.perm) },
    warnings: a.warnings,
    rules: a.r.citations,
  };
};

const SAMPLE_GROUP_ROW = {
  name: "India",
  slug: "india",
  url: `${SITE}/perm-countries/india`,
  total: 120,
  certified: 100,
  denied: 8,
  withdrawn: 12,
  medianAnnualWage: 135_000,
  fromFiscalYear: 2016,
  toFiscalYear: 2026,
};

function sandboxGroup(kind: string, slug: string | undefined): ReadResult<unknown> {
  if (kind !== "country") return notInSandbox("The sandbox's sample group is the country India.");
  const at = meta("/perm-countries", AS_OF);
  if (!slug) return { ok: true, data: { results: [SAMPLE_GROUP_ROW], more: false }, meta: at };
  if (slug !== SAMPLE_GROUP_ROW.slug) return notInSandbox("The sandbox's sample group is the country India.");
  return {
    ok: true,
    data: {
      ...SAMPLE_GROUP_ROW,
      years: [{ fy: 2026, certified: 100, denied: 8, withdrawn: 12 }],
      employers: [{ name: "Example Robotics LLC", count: 20 }],
      occupations: [{ socCode: "15-1252", title: "Software Developers", count: 60 }],
      states: [{ name: "CA", count: 40 }],
      cities: [{ name: "San Jose, CA", count: 15 }],
      countries: [],
      industries: [{ name: "Software publishers", count: 30 }],
    },
    meta: meta("/perm-countries/india", AS_OF),
  };
}

const SAMPLE_RFE_RATES = {
  visa: "h1b",
  visas: [{ key: "h1b", label: "H-1B" }, { key: "o", label: "O-1 and O-2" }],
  quarter: "FY2026 Q3",
  years: [{ visa: "h1b", label: "H-1B", fiscalYear: 2026, monthsHeld: 9, ...SAMPLE_RFE_COUNTS }],
  months: [{ month: "2026-06", ...SAMPLE_RFE_COUNTS }],
};

const SAMPLE_QUARTERLY = {
  family: "u_visa",
  quarter: "FY2026 Q3",
  marks: { D: "USCIS doesn't publish a count this small", H: "USCIS holds this count back, because it would give away a smaller one", NA: "USCIS has no figure for this period" },
  figures: [
    { table: "petitions", breakdown: "petitions", item: "all", item2: "", period: "2025", span: "fiscal_year", measure: "approved", value: 1_000, mark: null, early: false },
    { table: "petitions", breakdown: "petitions", item: "family", item2: "", period: "2025", span: "fiscal_year", measure: "denied", value: null, mark: "D", early: false },
  ],
};

const SAMPLE_BORDER_WAITS = {
  crossings: [
    {
      slug: "peace-arch",
      name: "Peace Arch",
      border: "canada",
      city: "Blaine",
      state: "WA",
      across: "Surrey",
      timeZone: "America/Los_Angeles",
      url: `${SITE}/border-wait-times/peace-arch`,
      lanes: [{ lane: "car", status: "open", minutes: 15, lanesOpen: 3, readAt: "2026-12-29T14", current: true }],
    },
  ],
  answer: "At Peace Arch, cars wait 15 minutes with 3 lanes open, CBP said at 2\u00a0PM PST on Dec 29.",
  usualToday: { weekday: 2, lane: "car", since: "2026-12-29", hours: [{ hour: 14, minutes: 15, readings: 1 }] },
  nearby: ["pacific-highway", "lynden"],
};

const SAMPLE_N400 = {
  countedTo: "2026-08",
  offices: [
    { code: "CHI", name: "Chicago", state: "Illinois", postedMonths: 12, halfwayThrough: "2025-10", waiting: 10_000, receivedAMonth: 1_000, decidedAMonth: 500, filingNowHalfDecidedBy: "2028-03", url: `${SITE}/n400-by-field-office/chicago-illinois` },
  ],
  estimate: {
    place: "Chicago, Illinois",
    filed: "2026-03",
    answer: "Sample: half of the cases filed in March 2026 and still waiting are decided by about January 2028.",
    nearlyAllDecided: false,
    decidedNow: 10,
    ahead: 5_000,
    speeds: [{ from: "2025-09", to: "2026-08", decidedAMonth: 500, quarterBy: "2027-10", halfBy: "2028-01", fourInFiveBy: "2028-06" }],
  },
  unreadable: [],
};

const SAMPLE_AIRPORT_WAITS = {
  from: "2026-09-01",
  to: "2026-09-28",
  airport: { code: "JFK", name: "John F. Kennedy International Airport", city: "New York", state: "NY" },
  answer: "Sample: passport control at JFK took non-US passengers 30 minutes on average. Best hour to land: 5 a.m., worst: 4 p.m.",
  nonUsMinutes: 30,
  usMinutes: 10,
  nonUsPassengers: 100_000,
  halfWaited: "half waited 30 minutes or less",
  weekday: null,
  hoursSince: "2026-07-01",
  byHour: [{ hour: 5, nonUsMinutes: 10, usMinutes: 5 }, { hour: 16, nonUsMinutes: 45, usMinutes: 15 }],
  bestHour: 5,
  worstHour: 16,
  terminals: [{ terminal: "Terminal 4", nonUsMinutes: 30, usMinutes: 10, nonUsPassengers: 60_000 }],
  nearby: ["EWR"],
};

const SAMPLE_PROGRAMS = {
  programs: [
    {
      program: "refugee-admissions",
      name: "Refugee admissions",
      url: `${SITE}/refugee-admissions`,
      answer: "Sample: the sandbox's program never changes.",
      asOf: "2026-09-30",
      ceiling: 10_000,
      years: [{ fiscalYear: 2026, ceiling: 10_000, admitted: 100, months: [{ month: "2025-10", admitted: 100 }] }],
      questions: [{ q: "Sample question?", a: "Sample answer." }],
      sources: [{ label: "Sample source", href: `${SITE}/refugee-admissions` }],
    },
  ],
};

const SAMPLE_NEXT_CODES = {
  form: "I-485",
  code: null,
  codes: [
    {
      form: "I-485",
      code: "FTA0",
      meaning: "Database checks received",
      people: 100,
      stillNewest: 20,
      answer: "Sample: usually H008, typically 30 days later",
      after: [{ code: "H008", meaning: "Approved", people: 60, typicalDays: 30 }],
      approvalOvercounted: true,
    },
  ],
};

const SAMPLE_SPREAD = { n: 100, p25: 10, median: 14, p75: 30 };
const SAMPLE_ACCOUNT_UPDATES = {
  group: { form: "I-485" },
  words: "on the I-485",
  people: 100,
  updates: 300,
  silent: 200,
  figures: {
    floor: 5,
    perPerson: { n: 100, p25: 1, median: 2, p75: 4 },
    untilApproval: null,
    first: SAMPLE_SPREAD,
    gap: SAMPLE_SPREAD,
    days: [{ day: "2026-09-30", people: 10 }],
    byMonth: [{ month: 1, of: 100, had: 40 }],
    next: [{ step: "approved", n: 60, median: 30, in14: 0.1, in30: 0.2 }],
    stages: [{ stage: "biometrics", updates: 120 }],
    before: { people: 50, days: 14, updates: [10, 20, 30, 40, 50, 60] },
    after: { days: 30, of: 200, share: 0.2 },
  },
  inWords: ["Sample: the middle gap between two updates was 14 days, over 100 gaps people shared."],
  why: null,
};

const SAMPLE_FILING_CHARTS = {
  newest: "2026-11",
  months: [
    { month: "2026-11", employment: "Dates for Filing", family: "Dates for Filing", bulletin: `${SITE}/visa-bulletin/2026-11` },
    { month: "2026-10", employment: "Final Action Dates", family: "Dates for Filing", bulletin: `${SITE}/visa-bulletin/2026-10` },
  ],
  notice: "https://www.uscis.gov/green-card/green-card-processes-and-procedures/visa-availability-priority-dates/adjustment-of-status-filing-charts-from-the-visa-bulletin",
};

const SAMPLE_STEP_TIMES = {
  form: null,
  office: null,
  forms: ["I-485", "I-765"],
  watchingSince: "2026-11-01",
  watchingDays: 28,
  note: "The sample has watched cases move for 28 days, so no step can show longer than that yet, and a long step reads short until the watching passes it.",
  steps: [
    {
      form: "I-485",
      office: null,
      id: "received-biometrics",
      from: "received",
      fromLabel: "Received",
      to: "biometrics",
      toLabel: "Biometrics",
      reported: "i485-bio",
      entered: 120,
      reached: 80,
      skipped: 5,
      observedDays: 28,
      p25Days: 14,
      medianDays: 21,
      medianLowDays: 19,
      medianHighDays: 24,
      p75Days: null,
    },
  ],
};

const SAMPLE_RECEIPT_MONTHS = {
  waitingOverAYear: { cases: 420, open: 1200, share: 0.35, filedThrough: "2025-07" },
  monthsAhead: {
    paceDays: 28,
    checked: [{ monthsAhead: 3, averageMiss: 3 }, { monthsAhead: 6, averageMiss: 4 }],
    months: [{ month: "2026-02", decidedNow: 40, ahead: [{ by: "2026-10", decided: 52 }, { by: "2027-01", decided: 61 }], halfDecidedBy: "2026-10", halfPastTwoYears: false }],
  },
  form: "I-485",
  forms: ["I-485", "I-765", "I-131"],
  months: [{ month: "2026-02", counted: 60, walked: false, approved: SAMPLE_GROUPS_I485.approved, rfe: SAMPLE_GROUPS_I485.rfe, waiting: SAMPLE_GROUPS_I485.waiting }],
};

const SAMPLE_I130 = {
  whereTheyWait: [
    { quarterEnd: "2026-03-31", serviceCenters: 1_800_000, fieldOffices: 300_000, all: 2_200_000 },
    { quarterEnd: "2026-06-30", serviceCenters: 50_000, fieldOffices: 2_000_000, all: 2_150_000 },
  ],
  byOffice: {
    quarterEnd: "2026-06-30",
    sourceFile: "sample.xlsx",
    totalPending: 2_150_000,
    offices: [{ code: "AAA", office: "Sample City", received: 1_000, approved: 900, denied: 100, pending: 20_000, decidedPer100Pending: 5, url: `${SITE}/i485-by-field-office` }],
  },
  unreadable: [],
};

const sampleAsylumCounts = (cases: number) => ({
  waiting: [{ asOf: "2023-09-30", cases: cases - 1_000 }, { asOf: "2024-12-31", cases }],
  quarter: { filed: 900, finished: 400, granted: 100, deniedOrReferred: 100, closed: 200 },
});
const SAMPLE_ASYLUM = {
  byOffice: {
    from: "2024-10-01",
    to: "2024-12-31",
    readOn: AS_OF,
    sourceFile: "sample.xlsx",
    all: sampleAsylumCounts(10_000),
    offices: [{ id: "sample-city", name: "Sample City", ...sampleAsylumCounts(10_000) }],
  },
  reportedWaits: {
    builtOn: AS_OF,
    steps: [{ id: "filedToInterview", label: "Filing to interview", medianWeeks: 100, people: 20 }],
    offices: [{ id: "sample-city", name: "Sample City", steps: [{ id: "filedToInterview", medianWeeks: 90 }] }],
    outcomes: { asOf: AS_OF, decisions: 20, granted: 8, referredToJudge: 8, denied: 4 },
  },
  unreadable: [],
};

const SAMPLE_I140 = {
  quarter: {
    fiscalQuarter: "FY2026 Q3",
    sourceFile: "sample.xlsx",
    subtypes: [{ code: "E21", label: "Professionals with Advanced Degrees", received: 10_000, approved: 9_000, denied: 500, pending: 40_000 }],
  },
  byQuarter: [
    { fiscalYear: 2026, quarter: 3, category: "E21", categoryLabel: "Professionals with Advanced Degrees", received: 10_000, approved: 9_000, denied: 500, pending: 40_000 },
  ],
  medianMonths: { months: 6.5, title: "Immigrant Petition for Alien Worker", fiscalYear: 2026, quarter: 3, quarterEnd: "2026-06-30" },
  processingTimes: {
    postedOn: AS_OF,
    rows: [{ subtype: "E21", office: "SCD", months: 7, asPrinted: "7 Months", label: "Advanced degree", officeLabel: "Service Center Operations", inquiryFrom: "2026-01-01" }],
  },
  awaitingVisa: { month: "2026-06", sourceFile: "sample.xlsx", cells: [{ country: "TOTAL", category: "TOTAL", count: 1_000_000 }] },
  unreadable: [],
};

const sampleOffice = (code: string, office: string, state: string) => ({
  code,
  office,
  state,
  withheld: 0,
  employment: { received: 900, approved: 800, denied: 40, pending: 3_000, pendingLastQuarter: 3_200 },
  family: { received: 1_200, approved: 1_100, denied: 60, pending: 4_000 },
  all: { received: 2_130, approved: 1_923, denied: 103, pending: 7_080 },
});

const SAMPLE_I485 = {
  byOffice: {
    fiscalYear: 2026,
    quarter: 3,
    quarterEnd: "2026-06-30",
    sourceFile: "sample.xlsx",
    previousQuarter: { fiscalYear: 2026, quarter: 2 },
    total: sampleOffice("ALL", "Total", ""),
    offices: [sampleOffice("XSO", "Sample Field Office", "Sample State")],
  },
  inventory: {
    newest: { asOf: "2026-09-01", pending: 120_000, visaAvailable: 40_000, awaitingVisa: 80_000 },
    history: [{ asOf: "2026-09-01", pending: 120_000, visaAvailable: 40_000, awaitingVisa: 80_000 }],
  },
  medianMonths: { months: 8.2, title: "Employment-based adjustment applications", fiscalYear: 2026, quarter: 3, quarterEnd: "2026-06-30" },
  processingTimes: null,
  unreadable: [],
};

const sampleCell = (asPrinted: string, month: string | null, monthsBehind: number | null) => ({ asPrinted, month, monthsBehind });
const SAMPLE_POST = {
  slug: "sample-city",
  name: "Sample City",
  scheduling: {
    employment: sampleCell("Sep-2026", "2026-09", 0),
    family: sampleCell("Mar-2025", "2025-03", 18),
    immediate: sampleCell("Jun-2026", "2026-06", 3),
  },
  status: null,
  issuedLast12Months: 9_000,
  employmentLast12Months: 400,
  url: `${SITE}/consular-posts`,
};

const SAMPLE_HOLDS = {
  basis: "self-reported",
  asOf: AS_OF,
  since: "2024-09-01",
  people: 40,
  approved: 20,
  medianDaysOfApproved: 30,
  medianDaysWaitingCounted: 90,
  approvedByDay: [{ day: 30, share: 0.25 }, { day: 90, share: 0.5 }],
  url: `${SITE}/221g-administrative-processing`,
};

const SAMPLE_PLACES = {
  scope: "places",
  place: null,
  basis: "employment",
  asOf: AS_OF,
  cases: null,
  steps: [],
  places: [
    { step: "i485-ead", label: "I-485 filed to work permit", kind: "office", code: "SNJ", name: "San Jose, California", url: null, cases: 28, windowDays: 183, medianDays: 120, nineInTenDays: 240, stillWaiting: 9 },
    { step: "i485-ead", label: "I-485 filed to work permit", kind: "office", code: "FRE", name: "Fresno, California", url: null, cases: 3, windowDays: null, medianDays: null, nineInTenDays: null, stillWaiting: null },
  ],
  lastWeek: null,
  waiting: null,
  i140: null,
  overview: null,
  unreadable: [],
};

const SAMPLE_TIMELINES = {
  scope: "all",
  place: null,
  basis: null,
  asOf: AS_OF,
  cases: 1_000,
  steps: [
    {
      id: "perm-decision",
      label: "PERM, filing to decision",
      stage: "perm",
      verified: false,
      cases: 120,
      windowDays: 183,
      medianDays: 480,
      p25Days: 450,
      p75Days: 510,
      stillWaiting: 40,
      stillWaitingLonger: 12,
      finishedShare: { of: 90, done: 60 },
      averageDays: 486,
      nineInTenDays: 560,
      withinMonths: [
        { months: 1, cases: 0 },
        { months: 2, cases: 0 },
        { months: 3, cases: 0 },
        { months: 6, cases: 0 },
        { months: 12, cases: 3 },
      ],
      before: { medianDays: 500, cases: 100 },
      allTime: 900,
      months: [{ month: "2026-09", cases: 20, medianDays: 478 }],
    },
  ],
  beside: [
    {
      id: "stem-regular",
      label: "STEM OPT work permit, filed to approved, regular",
      stage: "side",
      verified: false,
      cases: 60,
      windowDays: 183,
      medianDays: 80,
      p25Days: 60,
      p75Days: 100,
      stillWaiting: 15,
      stillWaitingLonger: 6,
      finishedShare: null,
      averageDays: 84,
      nineInTenDays: 130,
      withinMonths: null,
      before: null,
      allTime: 90,
      months: [],
    },
  ],
  lastWeek: { from: "2026-09-24", through: "2026-09-30", steps: [{ id: "perm-decision", label: "PERM certified", count: 6 }] },
  waiting: { heardFromDays: 365, heard: 400, byStage: [{ id: "perm", label: "PERM", count: 150 }], lines: [], unlisted: 400 },
  i140: [],
  overview: { people: 900, inSeveral: 40, i140s: 300, sources: [{ name: "Sample source", cases: 900 }], offices: [] },
  unreadable: [],
};

const sampleGraded = { since: "2026-01-01", recorded: 400, graded: 200, typicalMissDays: 5, biasDays: 1, inRangeShare: 0.8, within14Share: 0.9, overdue: 10, missAtLeastDays: 6 };
const SAMPLE_ACCURACY = {
  checks: [{ key: "perm-line", estimate: "When DOL decides a PERM case waiting in its line", result: "5 days typically", basis: "Sample: the sandbox's check never changes." }],
  permBacktest: { from: "2026-09-01", to: AS_OF, decided: 1_000, typicalMissDays: 5, within7Share: 0.7, decidedByEndRight: 0.9 },
  dailySample: { perm: sampleGraded, pwd: null },
  unreadable: [],
};

const SAMPLE_OUTCOMES = { removal: 500, protection: 20, relief: 100, voluntaryDeparture: 50, terminated: 200, other: 10 };
const SAMPLE_COURT_FIGURES = {
  pending: 5_000,
  receivedByFiscalYear: { "2025": 900 },
  decidedByFiscalYear: { "2025": 880 },
  medianDays: 420,
  outcomes: SAMPLE_OUTCOMES,
  inAbsentiaShare: 0.2,
  representedShare: 0.6,
  asylum: { decided: 100, granted: 30 },
};
const SAMPLE_COURT_ROW = { slug: "sample-city", name: "Sample City", state: "NY", city: "Sample City", pending: 5_000, decided: 880, medianDays: 420, closed: null, url: `${SITE}/immigration-courts` };
const SAMPLE_JUDGE_ROW = { slug: "sample-judge", name: "Sample Judge", court: "Sample City", courtSlug: "sample-city", decisions: 200, removedShare: 0.5, reliefOrProtectionShare: 0.2, url: `${SITE}/immigration-judges` };
const EOIR_DATES = { asOf: AS_OF, fiscalYear: 2025 };

/** The courts and judges a sandbox key reads. */
function sandboxCourts(head: string, params: Record<string, string>): ReadResult<unknown> {
  if (head === "courts") {
    if (!params.slug) return { ok: true, data: { ...EOIR_DATES, courts: [SAMPLE_COURT_ROW] }, meta: meta("/immigration-courts") };
    return params.slug === SAMPLE_COURT_ROW.slug
      ? { ok: true, data: { ...EOIR_DATES, ...SAMPLE_COURT_ROW, rank: 1, courtsListed: 1, ...SAMPLE_COURT_FIGURES, everyCourt: SAMPLE_COURT_FIGURES }, meta: meta("/immigration-courts") }
      : notInSandbox(`The sandbox's sample court is ${SAMPLE_COURT_ROW.slug}.`);
  }
  if (!params.slug) return { ok: true, data: { ...EOIR_DATES, court: null, judges: [SAMPLE_JUDGE_ROW] }, meta: meta("/immigration-judges") };
  return params.slug === SAMPLE_JUDGE_ROW.slug
    ? {
        ok: true,
        data: {
          ...EOIR_DATES,
          ...SAMPLE_JUDGE_ROW,
          rank: 1,
          judgesListed: 1,
          active: true,
          outcomes: SAMPLE_OUTCOMES,
          inAbsentiaShare: 0.2,
          decisionsByFiscalYear: { "2025": 200 },
          years: [{ fiscalYear: 2025, decisions: 200, removedShare: 0.5, reliefOrProtectionShare: 0.2, voluntaryDepartureShare: 0.1, inAbsentiaShare: 0.2 }],
          everyCourt: { removedShare: 0.6, reliefOrProtectionShare: 0.15 },
        },
        meta: meta("/immigration-judges"),
      }
    : notInSandbox(`The sandbox's sample judge is ${SAMPLE_JUDGE_ROW.slug}.`);
}

function sandboxFigures(head: string | undefined, second: string | undefined, params: Record<string, string>): ReadResult<unknown> | null {
  if (head === "uscis" && second === "receipt-blocks") {
    if (!params.block) return { ok: true, data: SAMPLE_RECEIPT_BLOCKS, meta: meta("/uscis-receipt-blocks") };
    return params.block.toUpperCase() === SAMPLE_RECEIPT_BLOCK.block
      ? { ok: true, data: SAMPLE_RECEIPT_BLOCK, meta: meta(`/uscis-receipt-blocks/${SAMPLE_RECEIPT_BLOCK.block}`) }
      : notInSandbox(`The sandbox's sample block is ${SAMPLE_RECEIPT_BLOCK.block}.`);
  }
  if (head === "uscis" && second === "receipt-months") return { ok: true, data: SAMPLE_RECEIPT_MONTHS, meta: meta("/uscis-receipt-blocks") };
  if (head === "uscis" && second === "month-so-far") return { ok: true, data: SAMPLE_MONTH_SO_FAR, meta: meta("/uscis-decisions/i-485", SAMPLE_MONTH_SO_FAR.countedTo) };
  if (head === "uscis" && second === "decisions") return { ok: true, data: SAMPLE_DECISIONS, meta: meta("/uscis-decisions/i-485#any-time", SAMPLE_DECISIONS.dailyCount.to) };
  if (head === "uscis" && second === "step-times") return { ok: true, data: SAMPLE_STEP_TIMES, meta: meta("/green-card-timelines") };
  if (head === "uscis" && second === "processing-times") {
    return { ok: true, data: SAMPLE_PROCESSING_TIMES, meta: meta("/uscis-processing-times/i-485", SAMPLE_PROCESSING_TIMES.postedOn) };
  }
  if (head === "wages" && second === "lca") return { ok: true, data: SAMPLE_LCA_WAGES, meta: meta("/lca-wages", null) };
  if (head === "wages" && second === "levels") return { ok: true, data: SAMPLE_WAGE_LEVELS, meta: meta("/tools/wage-levels", null) };
  if (head === "uscis" && second === "premium") return { ok: true, data: SAMPLE_PREMIUM, meta: meta("/premium-processing") };
  if (head === "uscis" && second === "h1b-limit") return { ok: true, data: sampleH1bLimit(), meta: meta("/tools/h1b-six-year-limit") };
  if (head === "uscis" && second === "rfe-rates") return { ok: true, data: SAMPLE_RFE_RATES, meta: meta("/uscis-rfe-rates", "2026-06-30") };
  if (head === "uscis" && second === "n400") return { ok: true, data: SAMPLE_N400, meta: meta("/n400-by-field-office", "2026-09-25") };
  if (head === "uscis" && second === "figures") return { ok: true, data: SAMPLE_QUARTERLY, meta: meta("/uscis-processing-times/i-918#u-decisions", "2026-06-30") };
  if (head === "uscis" && second === "asylum") return { ok: true, data: SAMPLE_ASYLUM, meta: meta("/uscis-processing-times/i-589", "2024-12-31") };
  if (head === "uscis" && second === "i130") return { ok: true, data: SAMPLE_I130, meta: meta("/uscis-processing-times/i-130", "2026-06-30") };
  if (head === "uscis" && second === "i140") return { ok: true, data: SAMPLE_I140, meta: meta("/tools/i140-trends", null) };
  if (head === "uscis" && second === "i485") return { ok: true, data: SAMPLE_I485, meta: meta("/i485-by-field-office", null) };
  if (head === "courts" || head === "judges") return sandboxCourts(head, params);
  if (head === "consulates" && !params.slug) {
    return { ok: true, data: { interviewPause: { status: "paused", scope: "worldwide", since: "2026-08-25", sinceAsSaid: "about August 25, 2026", summary: "Sample: the sandbox's pause never changes.", checkedOn: "2026-09-01", secondInterviews: "Sample: what State told the court.", sources: [{ label: "Sample source", url: `${SITE}/consular-posts`, date: "2026-09-01", quote: "Sample quote." }] }, entryProclamation: { name: "Sample proclamation", citation: "Sample", effective: "2026-01-01", checkedOn: "2026-09-01", source: `${SITE}/consular-posts`, countries: [{ code: "ZZ", name: "Sampleland", listed: "full", section: "2(a)" }] }, seventyFiveCountries: { refusedFrom: "2026-01-21", courtEndedOn: "2026-08-21", months: [{ month: "2026-01", issued: 1_000, employment: 100, everyoneElseIssued: 5_000, everyoneElseEmployment: 900 }], url: `${SITE}/visa-issuances` }, refusalsWorldwide: { fiscalYear: 2025, scope: "worldwide", immigrantVisaFindings: 120_000, nonimmigrantVisaFindings: 900_000, grounds: [{ code: "221(g)", ground: "Sample ground", immigrantFound: 60_000, immigrantOvercome: 30_000, nonimmigrantFound: 100_000, nonimmigrantOvercome: 50_000 }], url: `${SITE}/visa-refusals` }, unreadable: [], asOf: AS_OF, issuedFrom: "2025-09", issuedTo: "2026-08", posts: [SAMPLE_POST], workVisaPosts: [{ slug: "sample-work-city", name: "Sample Work City", url: `${SITE}/consular-posts` }], administrativeProcessing: SAMPLE_HOLDS, nationalVisaCenter: { asOf: AS_OF, creatingCasesSentOn: "2026-09-19", creatingDaysBehind: 12, reviewingDocumentsSentOn: "2026-07-31", reviewingDaysBehind: 62, answeringInquiriesSentOn: "2026-09-25", answeringDaysBehind: 6, url: `${SITE}/nvc-processing-times` }, waitingList: { asOf: "2025-11-01", years: [{ asOf: "2025-11-01", ALL: 100_000 }], employmentByCountry: [{ country: "Sampleland", applicants: 1_000 }], url: `${SITE}/nvc-waiting-list` }, visaStatuses: { url: `${SITE}/ceac-visa-status`, statuses: [{ status: "Refused", final: false, immigrantOrK: { means: "Sample: the officer needs something more before deciding.", next: "Sample: send what the letter asks for." }, otherVisas: null, url: `${SITE}/ceac-visa-status?status=refused` }] } }, meta: meta("/consular-posts") };
  }
  if (head === "consulates") {
    return params.slug === SAMPLE_POST.slug
      ? {
          ok: true,
          data: {
            ...SAMPLE_POST,
            interviewPause: { status: "paused", scope: "worldwide", since: "2026-08-25", sinceAsSaid: "about August 25, 2026", summary: "Sample: the sandbox's pause never changes.", checkedOn: "2026-09-01", secondInterviews: "Sample: what State told the court.", sources: [{ label: "Sample source", url: `${SITE}/consular-posts`, date: "2026-09-01", quote: "Sample quote." }] },
            history: [{ asOf: AS_OF, ...SAMPLE_POST.scheduling }],
            monthlyIssuances: [{ month: "2026-08", total: 40, byCategory: { "EB-2": 30, "EB-3": 10 } }],
            k1Visas: [{ month: "2026-08", issued: 12 }],
            issuesImmigrantVisas: true,
            nextInterviews: { asOf: AS_OF, classes: [{ kind: "work", visaClasses: "H,L,O,P,Q", printed: "2 Months", days: 60 }] },
            administrativeProcessing: SAMPLE_HOLDS,
            unreadable: [],
          },
          meta: meta(`/consular-posts/${SAMPLE_POST.slug}`),
        }
      : notInSandbox(`The sandbox's sample consulate is ${SAMPLE_POST.slug}.`);
  }
  if (head === "timelines") return { ok: true, data: SAMPLE_TIMELINES, meta: meta("/green-card-timelines") };
  if (head === "accuracy") return { ok: true, data: SAMPLE_ACCURACY, meta: meta("/estimate-scorecard") };
  return null;
}

/** A sample answer with a sample `period` when `time` is sent, refused the way the live read refuses it. */
const SAMPLE_RECORDS = {
  list: "reported-steps",
  name: "Sample list",
  by: ["step"],
  sort: "n-desc",
  page: 1,
  perPage: 25,
  pages: 1,
  matches: 1,
  total: { records: 40, sums: {}, wait: { middle: 90, p90: 210 } },
  rows: [{ step: "i485-ead", n: 40, mid_days: 90, p90_days: 210 }],
  refused: [],
};

function withPeriod(answer: ReadResult<unknown>, url: URL, figures: Record<string, unknown>): ReadResult<unknown> {
  const time = url.searchParams.get("time");
  if (!time || !answer.ok) return answer;
  const pick = parseTimeFrame(time);
  if (!pick) return { ok: false, status: 400, code: "bad_request", message: TIME_WORDS };
  const period = { time: timeFrameKey(pick), months: { from: "2026-07", to: "2026-09" }, wholeMonths: true, ...figures };
  return { ...answer, data: { ...(answer.data as Record<string, unknown>), period } };
}

/** One made-up bulletin month, enough for the sandbox to answer cspa_age by the real rule; the others read none. */
const SAMPLE_CUTOFFS = { bulletinMonth: AS_OF.slice(0, 7), finalAction: { EB2: { india: "01JAN13" } }, datesForFiling: { EB2: { india: "01JAN14" } } };
export const sandboxDates = (calculation: string, ask: DateAsk) => calculateDates(calculation, ask, AS_OF, { employment: [SAMPLE_CUTOFFS], family: [] });

/**
 * The sandbox's answer for a /v1 read, by its path (`/v1/...`). Paths the
 * samples don't cover answer 404 saying so, never a live read.
 */
export function sandboxAnswer(url: URL, params: Record<string, string>): ReadResult<unknown> {
  const parts = url.pathname.replace(/^\/v1\/?/, "").split("/").filter(Boolean);
  const [head, second] = parts;
  if (head === "cases" && params.caseNumber) {
    return sandboxCase(params.caseNumber, { live: url.searchParams.get("live") === "1" });
  }
  if (head === "cases") return { ok: true, data: SAMPLE_FOUND, meta: meta("/perm-queue/2026-02/10") };
  if (head === "queue") return { ok: true, data: SAMPLE_QUEUE, meta: meta("/perm-queue") };
  if (head === "airport-waits") return { ok: true, data: SAMPLE_AIRPORT_WAITS, meta: meta("/airport-wait-times/jfk", "2026-09-28") };
  if (head === "programs") return { ok: true, data: SAMPLE_PROGRAMS, meta: meta("/refugee-admissions", "2026-09-30") };
  if (head === "uscis" && second === "next-codes") return { ok: true, data: SAMPLE_NEXT_CODES, meta: meta("/uscis-account-reader", "2026-09-30") };
  if (head === "uscis" && second === "account-updates") return { ok: true, data: SAMPLE_ACCOUNT_UPDATES, meta: meta("/uscis-silent-updates", "2026-09-30") };
  if (head === "border-waits") return { ok: true, data: SAMPLE_BORDER_WAITS, meta: meta("/border-wait-times/peace-arch", "2026-12-29") };
  if (head === "visa-bulletin" && second === "uscis-charts") return { ok: true, data: SAMPLE_FILING_CHARTS, meta: meta("/visa-bulletin", null) };
  if (head === "visa-bulletin") return { ok: true, data: SAMPLE_BULLETIN, meta: meta("/visa-bulletin/2026-10", "2026-10-01") };
  if (head === "estimate") return { ok: true, data: SAMPLE_ESTIMATE, meta: meta("/tools/perm-timeline-calculator") };
  if (head === "dates") return calculateDates(params.calculation ?? second ?? "", (name) => url.searchParams.get(name) ?? "", AS_OF);
  if (head === "groups") return sandboxGroup(params.kind ?? second ?? "", params.slug ?? parts[2]);
  // The lists and their fields are declarations, not records, so the sandbox answers them as they are.
  if (head === "records") {
    return second ? { ok: true, data: SAMPLE_RECORDS, meta: meta("/case-search?programs=reported-steps") } : { ok: true, data: recordCatalogue(), meta: meta("/case-search") };
  }
  if (head === "timelines" && url.searchParams.get("view") === "places") return { ok: true, data: SAMPLE_PLACES, meta: meta("/green-card-timelines") };
  const figures = sandboxFigures(head, second, params);
  if (figures) return head === "uscis" && second === "rfe-rates" ? withPeriod(figures, url, { visas: [{ visa: "h1b", label: "H-1B", monthsHeld: 3, ...SAMPLE_RFE_COUNTS }] }) : figures;
  const kind = head ? KIND_BY_SEGMENT[head] : undefined;
  if (kind) {
    if (!second) return sandboxSearch(kind, url.searchParams.get("q") ?? "");
    const one = sandboxEntity(kind, params.slug ?? second);
    return kind === "employer"
      ? withPeriod(one, url, { note: "Sample: counted by whole months.", filed: 40, certified: 30, denied: 2, medianDays: 480, decidedForMedian: 32 })
      : one;
  }
  return notInSandbox("The sandbox has no sample answer for this address. The samples: https://permtracker.app/developers#sandbox");
}
