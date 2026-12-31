/**
 * The figure reads (API 1.2): the receipt-number sample, USCIS's I-140 and I-485 figures, the consulates, the
 * timelines people reported and the estimates' own record. Each answer is held to its published schema, a part that
 * can't be read is named rather than sent as "none", and no answer ever holds a receipt number.
 */
import { VISA_STATUSES } from "@convex/lib/visaStatus";
import { FORM_FACTS } from "@/lib/uscisFormFacts";
import { servingOffices } from "@/lib/stateOffices";
import { FORM_PAGES } from "@/lib/uscisForms";
import type { AsylumFigures } from "@/lib/asylumFigures";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSULAR_PAUSE } from "@/lib/consular/facts";

const getSampleBlocks = vi.fn();
const getSampleMeta = vi.fn();
const getSampleMonths = vi.fn();
const getBlockMoves = vi.fn();
const getBlockMix = vi.fn();
const getEbSplit = vi.fn();
const getPaperBlockFigures = vi.fn();
const getMixBlockTotals = vi.fn();
const getSampleSteps = vi.fn();
const getSamplePremium = vi.fn();
const getBlockApprovalDays = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
const getBlockWholeDays = vi.fn(async (..._a: unknown[]) => null as { from: string; to: string } | null);
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleRfe: () => getSampleRfe(),
  getSampleBlocks: () => getSampleBlocks(),
  getSampleMeta: () => getSampleMeta(),
  getSampleMonths: () => getSampleMonths(),
  getBlockMoves: (...a: unknown[]) => getBlockMoves(...a),
  getBlockMix: (...a: unknown[]) => getBlockMix(...a),
  getEbSplit: (...a: unknown[]) => getEbSplit(...a),
  getMixBlockTotals: (...a: unknown[]) => getMixBlockTotals(...a),
  getSampleSteps: () => getSampleSteps(),
  getSamplePremium: () => getSamplePremium(),
  getPaperBlockFigures: (...a: unknown[]) => getPaperBlockFigures(...a),
  getBlockApprovalDays: (...a: unknown[]) => getBlockApprovalDays(...a),
  getBlockWholeDays: (...a: unknown[]) => getBlockWholeDays(...a),
}));
const getI140Snapshot = vi.fn();
const getMonthSoFar = vi.fn(async () => null as unknown);
const getFormDecisions = vi.fn(async (_form: string) => ({}) as unknown);
const getTwoWeeks = vi.fn(async () => null as unknown);
const getWeeklyWaits = vi.fn(async () => null as unknown);
const getFormPace = vi.fn(async () => null as unknown);
const getDecisionLetters = vi.fn(async () => null as unknown);
const getSampleRfe = vi.fn(async () => null as unknown);
const getDailyMoves = vi.fn(async () => null as unknown);
const getFiledMonths = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/uscisDecisions", () => ({ getOpenOdds: async () => null, getMonthSoFar: () => getMonthSoFar(), getFormDecisions: (f: string) => getFormDecisions(f), getTwoWeeks: () => getTwoWeeks(), getWeeklyWaits: () => getWeeklyWaits(), getFormPace: () => getFormPace(), getFiledMonths: () => getFiledMonths(), getDailyMoves: () => getDailyMoves(), getDecisionLetters: () => getDecisionLetters() }));
const getUscisMonthly = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/visaIssuances", () => ({ issuedByPauseGroup: async () => [{ month: "2026-02", eb75: 3, all75: 20, ebOther: 90, allOther: 400 }] }));
vi.mock("@/lib/db/uscisMonthly", () => ({ getUscisMonthly: () => getUscisMonthly() }));
vi.mock("@/lib/db/uscisI140", () => ({ getI140Snapshot: (...a: unknown[]) => getI140Snapshot(...a) }));
const getI140Trends = vi.fn();
const getI485Trend = vi.fn();
const publicDoc = vi.fn(async (_key: string) => null as unknown);
vi.mock("@/lib/db/publicData", () => ({ doc: (k: string) => publicDoc(k), getI140Trends: () => getI140Trends(), getI485Trend: () => getI485Trend(), getFreshness: async () => ({ "lca-disclosure": { asOf: "2026-09-30" } }) }));
const getEbAwaitingVisa = vi.fn();
const getI485Offices = vi.fn();
const getUscisFormMedian = vi.fn();
const getUscisFormRows = vi.fn(async (_form: string): Promise<unknown> => []);
const getI130Where = vi.fn(async () => [{ quarterEnd: "2026-06-30", centers: 1000, field: 3000, total: 4100 }] as unknown);
const getI130Offices = vi.fn(async () => I130_OFFICES as unknown);
vi.mock("@/lib/db/uscisQuarterly", () => ({
  getUscisFormQuarter: async () => null,
  getI130Where: () => getI130Where(),
  getI130Offices: () => getI130Offices(),
  getEbAwaitingVisa: () => getEbAwaitingVisa(),
  getI485Offices: () => getI485Offices(),
  getUscisFormMedian: (...a: unknown[]) => getUscisFormMedian(...a),
  getUscisFormRows: (form: string) => getUscisFormRows(form),
}));
const getUscisPosted = vi.fn();
const getPostedBefore = vi.fn(async (_form: string | null) => null as unknown);
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted: () => getUscisPosted(), getPostedBefore: (form: string | null) => getPostedBefore(form) }));
vi.mock("@/lib/db/formEditions", () => ({ getFormEditions: async () => null }));
const getRfeMonths = vi.fn();
const getRfeSummary = vi.fn();
vi.mock("@/lib/db/uscisRfe", () => ({ getRfeMonths: () => getRfeMonths(), getRfeSummary: () => getRfeSummary() }));
const lcaWageSpread = vi.fn();
vi.mock("@/lib/db/lcaWageSpread", () => ({ lcaWageSpread: (f: unknown) => lcaWageSpread(f) }));
const wageLevelsInState = vi.fn();
vi.mock("@/lib/db/reference", () => ({ wageLevelsInState: (...a: unknown[]) => wageLevelsInState(...a) }));
const getConsularIndex = vi.fn();
const getPostDetail = vi.fn();
vi.mock("@/lib/db/consularPosts", () => ({
  getConsularIndex: () => getConsularIndex(),
  getPostDetail: (...a: unknown[]) => getPostDetail(...a),
  getWorkPosts: async () => [{ key: "hyderabad", slug: "hyderabad", name: "Hyderabad" }],
}));
vi.mock("@/lib/db/airportWaits", () => ({
  getAirportWindow: async () => ({ first: "2026-01-01", from: "2026-09-01", to: "2026-09-28", hourMonth: "2026-07" }),
  getAirportsRecent: async () => [],
  getAirportDetail: async () => ({ recent: null, before: null, bands: [0, 0, 0, 0, 0, 0, 0], terminals: [], months: [], hours: [], longest: null }),
}));
vi.mock("@/lib/db/refugees", () => ({ getRefugeeAdmissions: async () => null }));
vi.mock("@/lib/db/borderWaits", () => ({
  getBorderNow: async () => ({ lanes: new Map([["peace-arch", [{ lane: "car", status: "open", minutes: 15, lanesOpen: 3, readAt: "2026-12-29T14" }]]]) }),
  getBorderUsual: async () => ({ sums: [], firstDay: null }),
}));
const getN400Counts = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/n400Offices", () => ({ getN400Counts: () => getN400Counts() }));
const getVisaHolds = vi.fn();
vi.mock("@/lib/db/visaHolds", () => ({ getVisaHolds: () => getVisaHolds() }));
vi.mock("@/lib/db/visaWaits", () => ({
  getVisaWaits: async () => ({
    readings: ["2026-12-05"],
    newest: [{ post: "Hyderabad", visaClass: "H,L,O,P,Q", measure: "next", waitText: "2.5 Months", kind: "value", amount: 2.5, unit: "month", bound: null, days: 75 }],
    history: [],
  }),
}));
const refusalSummary = vi.fn();
const refusalsYear = vi.fn();
vi.mock("@/lib/db/visaRefusals", () => ({ refusalSummary: () => refusalSummary(), refusalsYear: (...a: unknown[]) => refusalsYear(...a) }));
const postNiv = vi.fn();
vi.mock("@/lib/db/nivIssuances", () => ({ postNiv: (...a: unknown[]) => postNiv(...a) }));
const getEoirCourts = vi.fn();
const getEoirJudges = vi.fn();
vi.mock("@/lib/db/eoirCourts", () => ({ getEoirCourts: () => getEoirCourts() }));
vi.mock("@/lib/db/eoirJudges", () => ({ getEoirJudges: () => getEoirJudges() }));
const getReportedSummary = vi.fn();
const getOfficeSummary = vi.fn();
const getOfficeFamilySummary = vi.fn();
const getFamilySummary = vi.fn();
const getStepPlaces = vi.fn(async () => ({
  today: "2026-12-22",
  employment: [
    {
      id: "i485-ead",
      label: "I-485 filed to work permit",
      places: [
        { kind: "office", code: "SNJ", n: 28, median: 120, p90: 240, windowDays: 183 },
        { kind: "office", code: "SFV", n: 3, median: null, p90: null, windowDays: null },
        { kind: "center", code: "TSC", n: 9, median: 60, p90: 90, windowDays: 365 },
      ],
    },
  ],
  family: [],
}));
const getPostSummary = vi.fn();
const getAsylumFigures = vi.fn(async (): Promise<AsylumFigures | null> => null);
vi.mock("@/lib/db/reportedSummary", () => ({
  getReportedSummary: () => getReportedSummary(),
  getOfficeSummary: (...a: unknown[]) => getOfficeSummary(...a),
  getOfficeFamilySummary: (...a: unknown[]) => getOfficeFamilySummary(...a),
  getFamilySummary: () => getFamilySummary(),
  getStepPlaces: () => getStepPlaces(),
  getAsylumFigures: () => getAsylumFigures(),
  getPostSummary: (...a: unknown[]) => getPostSummary(...a),
  getUpdateKeys: async () => ["updates:all", "updates:country:India"],
  readUpdates: (group: unknown) => readUpdates(group),
}));
const UPDATE_FIGURES = {
  asOf: "2026-12-30", floor: 5, people: 40, updates: 90, silent: 60, perPerson: null, untilApproval: null, first: null, gap: null,
  days: [], byMonth: [], next: [], stages: [], before: null, after: null,
};
const readUpdates = vi.fn(async (_group: unknown): Promise<unknown> => UPDATE_FIGURES);
const getReportedOverview = vi.fn();
vi.mock("@/lib/db/communityReports", () => ({ getReportedOverview: () => getReportedOverview() }));
const getEstimateChecks = vi.fn();
vi.mock("@/lib/db/estimateChecks", () => ({ getEstimateChecks: () => getEstimateChecks() }));
const getEstimatorBacktest = vi.fn();
const getScorecardSummary = vi.fn();
vi.mock("@/lib/db/predictions", () => ({
  getEstimatorBacktest: () => getEstimatorBacktest(),
  getScorecardSummary: () => getScorecardSummary(),
}));

const U_PETITIONS = {
  report: { fy: 2026, quarter: 3, quarterEnd: "2026-06-30", file: "u.csv" },
  petitions: [
    { kind: "withheld", mark: "D", reason: "small", breakdown: "petitions", item: "family", item2: "", span: "fiscal_year", period: "2025", measure: "denied", early: false, report: {} },
  ],
  bonaFide: [],
};
vi.mock("@/lib/db/uscisFigures", () => ({ getHumanitarianPetitions: () => Promise.resolve(U_PETITIONS) }));

import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { ENDPOINTS } from "../openapi";
import {
  RECEIPT_SHAPE,
  forgetKeptFigures,
  formName,
  noReceipts,
  readAccuracy,
  pauseOut,
  readCourt,
  readCourts,
  readJudge,
  readJudges,
  readConsulate,
  readConsulates,
  readBorderWaits,
  readN400Offices,
  readAirportWaits,
  readImmigrationPrograms,
  readNextCodes,
  readAccountUpdates,
  readReceiptBlock,
  readReceiptBlocks,
  readReceiptMonths,
  readStepTimes,
  readTimelines,
  readUscisI140,
  readUscisAsylum,
  readUscisI130,
  readUscisI485, readUscisProcessingTimes,
  readUscisDecisions,
  readUscisMonthSoFar,
  readH1bLimit,
  readUscisPremium,
  readWageLevels,
  readUscisRfeRates,
  readLcaWages,
  readUscisQuarterlyFigures,
} from "../figureReads";
import type { ReadResult } from "../reads";

/* ---------------------------------------------------------------- the fixtures */

const i130Office = (code: string, office: string, approved: number | null) => ({ code, office, state: "TX", received: 100, approved, denied: 10, pending: 1000, immediatePending: 0, otherPending: 0 });
const I130_OFFICES = {
  quarterEnd: "2026-06-30",
  sourceFile: "i130.xlsx",
  total: { ...i130Office("ALL", "Total", 1), pending: 4100 },
  offices: [i130Office("HOU", "Houston", 40), i130Office("DAL", "Dallas", null), i130Office("NBC", "National Benefits Center", 5)],
};

const g = (count: number, share: number) => ({ count, estimated: count * 10, share, low: Math.max(0, share - 0.2), high: Math.min(1, share + 0.2) });
const form = (counted: number, approved: number) => ({
  counted,
  walked_cases: 0,
  drawn_cases: counted,
  rest_unknown: false,
  rest_share: 1,
  groups: {
    approved: g(approved, approved / counted),
    denied: g(0, 0),
    withdrawn: g(0, 0),
    closed: g(0, 0),
    revoked: g(0, 0),
    rfe: g(0, 0),
    waiting: g(counted - approved, 1 - approved / counted),
  },
});
const BLOCKS = {
  as_of: "2026-11-25",
  groups: ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"],
  by_block: {
    IOE09364: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(10, 5), "I-765": form(20, 18) },
    IOE09365: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(8, 1) },
    IOE09366: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(14, 0), "I-130": form(3, 0) },
    IOE09367: { _skipped: 0, _walked_share: 0, _draws: 40 },
  },
};
const MONTHS = {
  as_of: "2026-11-25",
  groups: BLOCKS.groups,
  by_month: {
    "2026-01": { _walked_share: 0.5, "I-485": form(40, 30) },
    "2026-02": { _walked_share: 0, "I-485": form(30, 10), "I-765": form(5, 5) },
  },
};
const PREMIUM_DOC = {
  as_of: "2026-12-21",
  window_from: "2026-11-25",
  floor: 100,
  slack: 2,
  forms: [
    { form: "I-140", periods: [{ days: 15, watched: 200, acted: 190 }], decided_in: { cases: 180, decided: 170, days: 7, low: 6, high: 8 } },
    { form: "I-765", periods: [{ days: 30, watched: 99, acted: 99 }] },
  ],
};
const MOVES = [{ on_day: "2026-11-24", form: "I-485", to_grp: "approved", n: 2 }];
/** A block's stored counts (uscis_sample_block_rows), as getBlockMix reads them: form by form, by status. */
const mixRow = (grp: string, status: string, n: number) => ({ grp, status, n });
const MIX = {
  as_of: "2026-11-25",
  byForm: {
    "I-485": [mixRow("approved", "Case Was Approved", 20), mixRow("waiting", "Case Is Being Actively Reviewed By USCIS", 25)],
    "I-765": [mixRow("approved", "Card Was Mailed To Me", 31)],
    "I-131": [mixRow("waiting", "Case Was Received", 4)],
  },
};
const EB = {
  as_of: "2026-11-25",
  split: {
    i485: 45, filedWithJ: 20, paired: 18, chance: 0.02, holds: true, estPaired: 17,
    approved: { count: 8, share: 0.45, low: 0.3, high: 0.6 },
    waiting: { count: 9, share: 0.5, low: 0.35, high: 0.65 },
    closed: { count: 1, share: 0.05, low: 0.01, high: 0.2 },
  },
};
const STEPS_DOC = {
  as_of: "2026-11-25",
  since: "2026-11-01",
  days: 24,
  figures: [
    {
      form: "I-485", office: null, id: "received-biometrics", from: "received", to: "biometrics", reported: "i485-bio",
      entered: 120, reached: 80, skipped: 5, observedDays: 24, p25: 14, median: 21, medianLow: 19, medianHigh: 23, p75: null,
      curve: [[7, 120, 10]],
    },
    {
      form: "I-485", office: "NBC", id: "received-decided", from: "received", to: "decided", reported: "i485-gc",
      entered: 40, reached: 3, skipped: 0, observedDays: 24, p25: null, median: null, medianLow: null, medianHigh: null, p75: null,
      curve: [],
    },
    {
      form: "I-765", office: null, id: "received-decided", from: "received", to: "decided", reported: "i485-ead",
      entered: 60, reached: 40, skipped: 0, observedDays: 24, p25: 10, median: 18, medianLow: 15, medianHigh: 21, p75: 22,
      curve: [],
    },
  ],
};

const office = (code: string, empPending: number | null) => ({
  state: "California", office: "San Fernando Valley", code, suppressed: empPending === null ? 1 : 0,
  famReceived: 1, famApproved: 1, famDenied: 0, famPending: 2,
  empReceived: 10, empApproved: 8, empDenied: 1, empPending,
  humReceived: 0, humApproved: 0, humDenied: 0, humPending: 0,
  othReceived: 0, othApproved: 0, othDenied: 0, othPending: 0,
  allReceived: 11, allApproved: 9, allDenied: 1, allPending: 30,
});
const POSTED = {
  published: "2026-11-20",
  postings: ["2026-11-20"],
  newest: [
    { form: "I-140", subtype: "E21", office: "SCD", posted: 7.5, postedText: "7.5 Months", requestDate: "2026-03-01", label: "Advanced degree", officeLabel: "Service Center Operations" },
    { form: "I-485", subtype: "EB", office: "NBC", posted: 9, postedText: "9 Months", requestDate: null, label: "Employment", officeLabel: "National Benefits Center" },
  ],
  series: [],
  longestGapDays: 40,
  project: "x",
};
const cell = (printed: string, month: string | null) => ({ printed, month });
const POST = {
  key: "mumbai",
  slug: "mumbai",
  name: "Mumbai",
  now: { employment: cell("Sep-2026", "2026-09"), family: cell("Mar-2025", "2025-03"), immediate: cell("N/A", null) },
  issued: 9000,
  employment: 400,
};
const STEP = {
  id: "perm-decision", label: "PERM", group: "perm", verified: false, n: 40, windowDays: 183, median: 480, p25: 450, p75: 510,
  before: { median: 500, n: 30 }, allTime: 900, months: [{ month: "2026-10", n: 12, median: 470 }],
};
const SUMMARY = {
  today: "2026-11-25",
  headline: { cases: 1000, heard: 400, heardDays: 365, greenCards30: 5, i140s30: 6, perm30: 7 },
  week: { from: "2026-11-18", through: "2026-11-24", steps: [{ id: "perm-decision", label: "PERM certified", count: null }] },
  steps: [STEP],
  waiting: { open: true, heardDays: 365, heard: 400, byStage: [{ id: "perm", label: "PERM", count: 150 }], lines: [], unlisted: 400 },
  i140: [{ category: "EB-2", premium: "yes", reported: 40, decidedAllTime: 30, windowDays: 183, decided: 10, approvedShare: 0.9, medianDays: 12, rfeShare: 0.1 }],
};
const OVERVIEW = {
  people: 728, inSeveral: 29, i140s: 448,
  byKind: [{ kind: "forum", cases: 174 }, { kind: "site", cases: 4 }],
  offices: [{ office: "SFV", cases: 276 }],
};
const cellOf = (graded: number) => ({
  recorded: 400, graded, typicalMissDays: 5, biasDays: 1, inBandShare: 0.8, within14Share: 0.9, settled: 10, settledHitShare: 0.7,
  overdue: 3, overdueDays: 4, missAtLeastDays: 6, biasAtLeastDays: 2,
});
const SCORECARD = {
  perm: { computedOn: "2026-11-25", since: "2026-01-01", bySource: { ours: { all: cellOf(200), current: cellOf(150), byModel: {}, byHorizon: {} } } },
  pwd: { computedOn: "2026-11-25", since: "2026-02-01", bySource: { ours: { all: cellOf(50), byModel: {}, byHorizon: {} } } },
  recent: [{ caseNumber: "G-100-26045-123456", recordedOn: "2026-10-01", predicted: "2026-11-01", decidedOn: "2026-11-03", model: "pace", outcome: "certified" }],
  computedAt: 1,
};
const BACKTEST = {
  t0: "2026-10-01", end: "2026-11-24", pace: 1, pendingAtT0: 1, inLineAtT0: 1,
  current: { cases: 100, decided: 80, typicalMissDays: 3, biasDays: 0, within7Share: 0.8, decidedByEndRight: 0.9 },
  allPending: { cases: 100, decided: 80, typicalMissDays: 3, biasDays: 0, within7Share: 0.8, decidedByEndRight: 0.9 },
  computedAt: 1,
};

const schemaOf = (id: string) => ENDPOINTS.find((e) => e.id === id)!.response.schema;
const rfeRow = (visa: string, fy: number, month: number, completions: number, rfeCompletions: number, rfeApproved: number) => ({
  fy, month, visa, received: completions + 5, approved: completions - 1, denied: 1, completions, pending: null, rfeCompletions, rfeApproved, sourceFile: "sample.xlsx",
});
const RFE_MONTHS = [
  rfeRow("h1b", 2026, 11, 300, 60, 45),
  rfeRow("h1b", 2026, 10, 100, 20, 15),
  rfeRow("h1b", 2025, 9, 200, 10, 5),
  rfeRow("o", 2026, 10, 50, 0, 0),
];

const DECISIONS = {
  form: "I-485",
  days: { from: "2026-12-01", to: "2026-12-03", days: [[10, 1], [10, 1], [10, 1]] },
  official: { months: [{ month: "2026-11", decided: [500, 20] }] },
};
const MONTH_DOC = {
  month: "2026-12",
  to: "2026-12-10",
  forms: { "I-485": { days: Array.from({ length: 10 }, () => [100, 5]), filed: { "2026-09": 600, "2025-06": 300 }, undated: 100 } },
  before: null,
};

describe("USCIS's request for evidence rates", () => {
  it("gives every visa's fiscal years, the shares worked out from the counts, and no months", async () => {
    const r = await readUscisRfeRates();
    fits("getUscisRfeRates", r);
    if (!r.ok) return;
    const years = r.data.years as { visa: string; fiscalYear: number; monthsHeld: number; completions: number; rfeShare: number | null; approvedShareAfterRfe: number | null }[];
    expect(years.map((y) => [y.visa, y.fiscalYear, y.monthsHeld, y.completions, y.rfeShare, y.approvedShareAfterRfe])).toEqual([
      ["h1b", 2025, 1, 200, 0.05, 0.5],
      ["h1b", 2026, 2, 400, 0.2, 0.75],
      // Nobody was asked for evidence, so there's no share approved after it: never 0%.
      ["o", 2026, 1, 50, 0, null],
    ]);
    expect(r.data.months).toBeNull();
    expect(r.meta).toMatchObject({ asOf: "2025-12-31", url: expect.stringContaining("/uscis-rfe-rates") });
  });

  it("sums whole months for the time asked, refuses months not held, and adds nothing without one", async () => {
    getRfeMonths.mockResolvedValue([rfeRow("h1b", 2026, 11, 300, 60, 45), rfeRow("h1b", 2026, 10, 100, 20, 15), rfeRow("h1b", 2025, 9, 200, 10, 5)]);
    const r = await readUscisRfeRates("h1b", "2");
    if (!r.ok) throw new Error(r.message);
    fits("getUscisRfeRates", r);
    expect(r.data.period).toMatchObject({ time: "2", months: { from: "2025-10", to: "2025-11" }, wholeMonths: true, visas: [{ visa: "h1b", completions: 400, decidedAfterRfe: 80 }] });
    expect((r.data.months as { month: string }[]).map((m) => m.month)).toEqual(["2025-10", "2025-11"]);
    expect(await readUscisRfeRates("h1b", "2019-01")).toMatchObject({ ok: false, status: 400 });
    expect(await readUscisRfeRates("h1b", "4")).toMatchObject({ ok: false, status: 400 });
    const plain = await readUscisRfeRates("o");
    if (!plain.ok) throw new Error(plain.message);
    expect(plain.data).not.toHaveProperty("period");
  });

  it.each(["h1b", "H-1B", " H1B "])("takes %j for the H-1B, with its months oldest first by the calendar", async (visa) => {
    const r = await readUscisRfeRates(visa);
    fits("getUscisRfeRates", r);
    if (!r.ok) return;
    expect((r.data.months as { month: string }[]).map((m) => m.month)).toEqual(["2025-09", "2025-10", "2025-11"]);
    expect((r.data.years as { visa: string }[]).every((y) => y.visa === "h1b")).toBe(true);
  });

  it("takes O-1 for the line USCIS counts O-1 and O-2 in, and refuses a visa it doesn't count", async () => {
    expect(await readUscisRfeRates("O-1")).toMatchObject({ ok: true, data: { visa: "o" } });
    expect(await readUscisRfeRates("i-140")).toMatchObject({ ok: false, status: 400, message: expect.stringContaining("h1b, l1a") });
  });

  it("says the counts aren't loaded when the table is empty, never that there were none", async () => {
    getRfeMonths.mockResolvedValue([]);
    expect(await readUscisRfeRates()).toMatchObject({ ok: false, status: 503 });
  });
});

describe("DOL's prevailing wage levels", () => {
  const areas = [
    { area: "12420", name: "Austin-Round Rock-San Marcos, TX", yearly: [80_000, 100_000, 120_000, 140_000], label: null },
    { area: "19100", name: "Dallas-Fort Worth-Arlington, TX", yearly: [82_000, 104_000, null, null], label: "High Wage" },
  ];

  it("gives a state's areas for a code, one area when asked, and DOL's gaps as null", async () => {
    wageLevelsInState.mockResolvedValue({ wageYear: 2026, areas });
    const all = await readWageLevels({ soc: "15-1252.00", state: "tx" });
    fits("getWageLevels", all);
    expect(wageLevelsInState).toHaveBeenLastCalledWith("15-1252", "TX");
    expect(all).toMatchObject({ data: { wageYear: 2026, areas: [{ level1: 80_000, level4: 140_000, note: null }, { level3: null, note: "High Wage" }] } });
    expect(all).toMatchObject({ data: { h1bLottery: { firstFiscalYear: 2027, levels: [{ level: "I", entries: 1, chancePercent: 15.29 }, {}, {}, { level: "IV", entries: 4, chancePercent: 61.16 }] } } });
    expect(await readWageLevels({ soc: "15-1252", state: "TX", area: "19100" })).toMatchObject({ data: { areas: [{ area: "19100" }] } });
  });

  it("refuses a missing state, and says when DOL's file holds nothing there", async () => {
    expect(await readWageLevels({ soc: "15-1252" })).toMatchObject({ ok: false, status: 400 });
    wageLevelsInState.mockResolvedValue({ wageYear: 2026, areas: [] });
    expect(await readWageLevels({ soc: "15-1252", state: "TX" })).toMatchObject({ ok: false, status: 404 });
    wageLevelsInState.mockResolvedValue(null);
    expect(await readWageLevels({ soc: "15-1253", state: "TX" })).toMatchObject({ ok: false, status: 503 });
  });
});

describe("premium processing", () => {
  type Filing = { form: string; businessDays: number; fee: number; startsWhen: string; sample: Record<string, unknown> | null };
  const filings = (r: Awaited<ReturnType<typeof readUscisPremium>>) => (r.ok ? (r.data.filings as Filing[]) : []);

  it("gives every filing the premium page lists, with the sample only where it can speak", async () => {
    const r = await readUscisPremium(null);
    fits("getUscisPremium", r);
    expect(filings(r).map((f) => [f.form, f.businessDays, f.fee])).toEqual(PREMIUM_ROWS.map((p) => [p.form, p.days, p.fee]));
    const [standard, long] = filings(r).filter((f) => f.form === "I-140");
    expect(standard).toMatchObject({ businessDays: 15, startsWhen: "i907_received", sample: { watched: 200, actedInTime: 190, actedInTimeShare: 0.95, decidedInBusinessDays: 7 } });
    // USCIS's page never says the class, so the 45-day filings carry no sample; under the floor there's none either.
    expect(long).toMatchObject({ businessDays: 45, startsWhen: "everything_received", sample: null });
    expect(filings(r).find((f) => f.form === "I-765")!.sample).toBeNull();
  });

  it("takes one form however it's typed, and refuses one USCIS sells no premium for", async () => {
    expect(new Set(filings(await readUscisPremium("i765")).map((f) => f.form))).toEqual(new Set(["I-765"]));
    expect(await readUscisPremium("I-485")).toMatchObject({ ok: false, status: 400 });
  });

  it("keeps the rule when the sample can't be read, and names what's missing", async () => {
    getSamplePremium.mockRejectedValue(new Error("down"));
    const r = await readUscisPremium("I-140");
    fits("getUscisPremium", r);
    expect(r).toMatchObject({ data: { unreadable: ["sample"], sampleTo: null } });
    expect(filings(r)[0]).toMatchObject({ businessDays: 15, sample: null });
  });
});

describe("the H-1B wage spread", () => {
  const stats = (n: number) => ({ stats: { n, avg: 150_000.4, p5: 90_000, p25: 120_000, p50: 148_000, p75: 180_000, p95: 230_000 }, bins: [], binWidth: 0, below: 0, above: 0 });

  it("gives certified LCAs' percentiles for a code, a state and a year", async () => {
    lcaWageSpread.mockResolvedValue(stats(500));
    const r = await readLcaWages({ soc: "15-1252.00", state: "ca", fiscalYear: "2026" });
    fits("getLcaWages", r);
    expect(lcaWageSpread).toHaveBeenLastCalledWith({ socCode: "15-1252", state: "CA", fiscalYear: "2026", status: "certified" });
    expect(r).toMatchObject({ data: { filings: 500, average: 150_000, p5: 90_000, median: 148_000, note: null } });
  });

  it("withholds every figure under 30 filings and the ends under 100, saying why", async () => {
    lcaWageSpread.mockResolvedValue(stats(29));
    const thin = await readLcaWages({ soc: "15-1252" });
    fits("getLcaWages", thin);
    expect(thin).toMatchObject({ data: { filings: 29, average: null, median: null, p5: null, note: expect.stringContaining("29") } });
    lcaWageSpread.mockResolvedValue(stats(60));
    expect(await readLcaWages({ soc: "15-1253" })).toMatchObject({ data: { median: 148_000, p5: null, p95: null } });
  });

  it("refuses a call with no code, or a state or year that isn't one", async () => {
    for (const q of [{}, { soc: "software" }, { soc: "15-1252", state: "ZZ" }, { soc: "15-1252", fiscalYear: "abcd" }]) {
      expect(await readLcaWages(q)).toMatchObject({ ok: false, status: 400 });
    }
  });
});

function fits(id: string, r: ReadResult<unknown>) {
  expect(r.ok, JSON.stringify(r)).toBe(true);
  if (!r.ok) return;
  const parsed = schemaOf(id).safeParse(r.data);
  expect(parsed.success, `${id}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))}`).toBe(true);
}

beforeEach(() => {
  forgetKeptFigures();
  refusalSummary.mockReset().mockResolvedValue({ years: [2025], newest: 2025, totals: { "2025": { iv_found: 10, iv_overcome: 4, niv_found: 20, niv_overcome: 5 } } });
  refusalsYear.mockReset().mockResolvedValue([{ fy: 2025, line: 1, code: "221(g)", ground: "Documents", ivFound: 7, ivOvercome: 3, nivFound: null, nivOvercome: null }]);
  postNiv.mockReset().mockResolvedValue({ months: ["2026-08"], held: ["2026-08"], byMonth: new Map([["2026-08", { K1: 3 }]]) });
  getSampleBlocks.mockReset().mockResolvedValue(BLOCKS);
  getRfeMonths.mockReset().mockResolvedValue(RFE_MONTHS);
  getRfeSummary.mockReset().mockResolvedValue({ quarterLabel: "FY2026 Q1", asOf: "2025-12-31" });
  getSampleMeta.mockReset().mockResolvedValue({ as_of: "2026-11-25", cases: 2000 });
  getSampleMonths.mockReset().mockResolvedValue(MONTHS);
  getBlockMoves.mockReset().mockResolvedValue(MOVES);
  getBlockMix.mockReset().mockResolvedValue({ as_of: "2026-11-25", byForm: {} });
  getEbSplit.mockReset().mockResolvedValue(null);
  getMixBlockTotals.mockReset().mockResolvedValue({});
  getPaperBlockFigures.mockReset().mockResolvedValue(null);
  getSampleSteps.mockReset().mockResolvedValue(STEPS_DOC);
  getSamplePremium.mockReset().mockResolvedValue(PREMIUM_DOC);
  getOfficeFamilySummary.mockReset().mockImplementation(async (code: string) => (code === "SFV" ? { today: "2026-11-25", cases: 12, steps: [STEP] } : null));
  getI140Snapshot.mockReset().mockResolvedValue({
    sourceFile: "i140_fy2026_q3.xlsx", asOfQuarter: "FY2026 Q3", computedAt: 1,
    subtypes: [{ code: "E21", label: "Professionals with Advanced Degrees", received: 10, approved: 9, denied: 1, pending: 40 }],
  });
  getI140Trends.mockReset().mockResolvedValue(
    Array.from({ length: 10 }, (_, i) => ({ fiscalYear: 2024 + Math.floor(i / 4), quarter: (i % 4) + 1, category: "E21", categoryLabel: "Advanced", received: i, approved: i, denied: 0, pending: i })),
  );
  getUscisFormMedian.mockReset().mockResolvedValue({ form: "I-140", title: "Immigrant Petition", medianMonths: 6.5, fy: 2026, quarter: 3, quarterEnd: "2026-06-30", pending: 1, completed: 1 });
  getUscisPosted.mockReset().mockResolvedValue(POSTED);
  getEbAwaitingVisa.mockReset().mockResolvedValue({ asOf: "2026-06", sourceFile: "awaiting.xlsx", cells: [{ country: "TOTAL", category: "TOTAL", count: 1_000_000 }], previous: null });
  getI485Offices.mockReset().mockResolvedValue({
    fy: 2026, quarter: 3, quarterEnd: "2026-06-30", sourceFile: "i485.xlsx",
    total: office("ALL", 5000), offices: [office("SFV", 300), office("XYZ", null)],
    previous: { fy: 2026, quarter: 2, empPendingByCode: { ALL: 5200, SFV: 320 } },
  });
  getI485Trend.mockReset().mockResolvedValue([
    { asOf: "2026-08-01", total: 100, available: 40, awaiting: 60 },
    { asOf: "2026-09-01", total: 120, available: 40, awaiting: 80 },
  ]);
  getConsularIndex.mockReset().mockResolvedValue({ asOf: "2026-11-20", readings: ["2026-11-20"], posts: [POST], issuedFrom: "2025-09", issuedTo: "2026-08" });
  getVisaHolds.mockReset().mockResolvedValue(null);
  getPostDetail.mockReset().mockImplementation(async (slug: string) =>
    slug === "mumbai" ? { ...POST, history: [{ asOf: "2026-11-20", cells: POST.now }], months: [{ month: "2026-08", byCategory: { "EB-2": 30 } }] } : null,
  );
  getReportedSummary.mockReset().mockResolvedValue(SUMMARY);
  getFamilySummary.mockReset().mockResolvedValue({ ...SUMMARY, headline: { ...SUMMARY.headline, cases: 9 } });
  getOfficeSummary.mockReset().mockImplementation(async (code: string) => (code === "SFV" ? { today: "2026-11-25", cases: 276, steps: [STEP] } : null));
  getPostSummary.mockReset().mockResolvedValue(null);
  getReportedOverview.mockReset().mockResolvedValue(OVERVIEW);
  getEstimateChecks.mockReset().mockResolvedValue([{ key: "perm-line", estimate: "When DOL decides", result: "3 days typically", basis: "80 cases" }]);
  getEstimatorBacktest.mockReset().mockResolvedValue(BACKTEST);
  getScorecardSummary.mockReset().mockResolvedValue(SCORECARD);
});

/* ---------------------------------------------------------------- the sample */

describe("the receipt-number sample", () => {
  it("gives the I-485's shares in every block it holds, in block order, with where approvals stop", async () => {
    const r = await readReceiptBlocks();
    fits("getReceiptBlocks", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ form: "I-485", approvalsSeenUpTo: "IOE09365", casesInSample: 2000 });
    expect((r.data.blocks as { block: string }[]).map((b) => b.block)).toEqual(["IOE09364", "IOE09365", "IOE09366"]);
    expect(r.meta).toMatchObject({ asOf: "2026-11-25", url: "https://permtracker.app/uscis-receipt-blocks" });
    // The list carries the chart's figure, the approved share. Every group is the one-block answer's.
    expect((r.data.blocks as Record<string, unknown>[])[0]).toEqual({ block: "IOE09364", counted: 10, approved: BLOCKS.by_block.IOE09364["I-485"].groups.approved });
  });

  it("keeps the blocks near one when asked, and refuses a near that isn't a block", async () => {
    const r = await readReceiptBlocks("I-485", "ioe09366");
    fits("getReceiptBlocks", r);
    expect(r.ok && r.data.near).toBe("IOE09366");
    expect(await readReceiptBlocks("I-485", "IOE0000000004")).toMatchObject({ ok: false, status: 400 });
  });

  it("reads a form however it's typed, and refuses what isn't one", async () => {
    expect(formName("i765")).toBe("I-765");
    expect(formName(" I-485 ")).toBe("I-485");
    expect(formName("hello world")).toBeNull();
    const r = await readReceiptBlocks("i765");
    expect(r.ok && r.data.form).toBe("I-765");
    expect(await readReceiptBlocks("not a form")).toMatchObject({ ok: false, status: 400 });
    expect(await readReceiptBlocks("N-400")).toMatchObject({ ok: false, status: 404 });
  });

  it("answers one block with its forms, the blocks either side and the newest moves as counts", async () => {
    const r = await readReceiptBlock("ioe09365");
    fits("getReceiptBlock", r);
    expect(r.ok && r.data).toMatchObject({ block: "IOE09365", before: "IOE09364", after: "IOE09366", recentMoves: [{ day: "2026-11-24", movedTo: "approved", cases: 2 }] });
    expect(getBlockMoves).toHaveBeenCalledWith("IOE09365");
  });

  it("counts a block's approvals on each day through the sample's day, for the form asked, from the day they can be counted", async () => {
    const day = (d: string, n: number, i485: number) => ({ day: d, n, held: 0, forms: [{ form: "I-485", n: i485 }, { form: "I-765", n: n - i485 }] });
    getBlockApprovalDays.mockResolvedValueOnce([day("2026-11-25", 5, 3), day("2026-11-23", 2, 2)]);
    getBlockWholeDays.mockResolvedValueOnce({ from: "2026-11-23", to: "2026-11-25" });
    // Counted only in a block where every number was checked: a sample's few approvals aren't the block's.
    getSampleBlocks.mockResolvedValue({ ...BLOCKS, by_block: { ...BLOCKS.by_block, IOE09365: { ...BLOCKS.by_block.IOE09365, _walked_share: 1 } } });
    const r = await readReceiptBlock("IOE09365", "i485");
    fits("getReceiptBlock", r);
    expect(r.ok && r.data.approvalsByDay).toEqual([
      { day: "2026-11-25", cases: 3 },
      { day: "2026-11-24", cases: 0 },
      { day: "2026-11-23", cases: 2 },
    ]);
  });

  it("counts no approvals by day in a block only sampled", async () => {
    getBlockApprovalDays.mockResolvedValueOnce([{ day: "2026-11-25", n: 5, held: 0, forms: [{ form: "I-485", n: 5 }] }]);
    getBlockWholeDays.mockResolvedValueOnce({ from: "2026-11-23", to: "2026-11-25" });
    const r = await readReceiptBlock("IOE09365", "i485");
    expect(r.ok && r.data.approvalsByDay).toBeNull();
  });

  it("still answers a block when its moves can't be read, and names them", async () => {
    getBlockMoves.mockRejectedValue(new Error("no such table: uscis_sample_events"));
    const r = await readReceiptBlock("IOE09365");
    fits("getReceiptBlock", r);
    expect(r.ok && r.data).toMatchObject({ block: "IOE09365", recentMoves: null, unreadable: ["recentMoves"] });
  });

  it("refuses a whole receipt number without repeating it", async () => {
    const r = await readReceiptBlock("IOE0000000004");
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(JSON.stringify(r)).not.toMatch(RECEIPT_SHAPE);
    expect(getSampleBlocks).not.toHaveBeenCalled();
  });

  it("names the nearest blocks with cases when asked for one the sample hasn't reached", async () => {
    const r = await readReceiptBlock("IOE09367");
    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(r.ok ? "" : r.message).toContain("IOE09366");
  });

  it("carries the block card: every form together, then each form with 30 cases or more, never summed", async () => {
    getBlockMix.mockResolvedValue(MIX);
    const r = await readReceiptBlock("IOE09364");
    fits("getReceiptBlock", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ block: "IOE09364", series: "online", numbers: 100_000, estimated: true, countsNote: null });
    const checked = r.data.checked as { cases: number; choices: { form: string | null; cases: number; groups: { group: string; cases: number }[] }[] };
    expect(checked.cases).toBe(80);
    // The I-131's 4 cases stay inside every form together; no form's count is added to another's.
    expect(checked.choices.map((c) => [c.form, c.cases])).toEqual([[null, 80], ["I-485", 45], ["I-765", 31]]);
    expect(checked.choices[1]!.groups.map((g) => [g.group, g.cases])).toEqual([["approved", 20], ["waiting", 25]]);
    expect(getBlockMix).toHaveBeenCalledWith("IOE09364");
  });

  it("answers a paper block from its counts, saying plainly that it has no estimate", async () => {
    getBlockMix.mockResolvedValue(MIX);
    getMixBlockTotals.mockResolvedValue({ EAC359020: 12, EAC359021: 80, EAC359023: 0, EAC359024: 7 });
    const r = await readReceiptBlock("eac359021");
    fits("getReceiptBlock", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ block: "EAC359021", series: "lockbox", numbers: 10_000, estimated: false, forms: [], employmentBasedI485: null });
    expect(r.data.countsNote).toMatch(/hasn't reached this one yet/);
    expect(r.data.countsNote).toMatch(/no estimated share/);
    // The neighbours come from the stored counts of the same run: a block with none is passed over.
    expect(r.data).toMatchObject({ before: "EAC359020", after: "EAC359024" });
    expect(getMixBlockTotals).toHaveBeenCalledWith("EAC359");
    // The employment-based split is read for online blocks only.
    expect(getEbSplit).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toMatch(RECEIPT_SHAPE);
  });

  it("gives a paper lockbox block the sample's estimate once its random draw reaches it, read the page's way", async () => {
    getBlockMix.mockResolvedValue(MIX);
    getPaperBlockFigures.mockResolvedValue({ _skipped: 0, _walked_share: 0, _draws: 40, "I-485": form(12, 3) });
    const r = await readReceiptBlock("EAC359021");
    fits("getReceiptBlock", r);
    if (!r.ok) return;
    expect(getPaperBlockFigures).toHaveBeenCalledWith("EAC359021");
    expect(r.data).toMatchObject({ block: "EAC359021", series: "lockbox", estimated: true, countsNote: null });
    expect((r.data.forms as { form: string }[]).map((f) => f.form)).toEqual(["I-485"]);
    expect(JSON.stringify(r)).not.toMatch(RECEIPT_SHAPE);
  });

  it("calls a paper block's counts exact once every number in it was checked", async () => {
    getBlockMix.mockResolvedValue(MIX);
    getSampleBlocks.mockResolvedValue({ ...BLOCKS, by_block: { ...BLOCKS.by_block, SRC25304: { _checked: 100_000 } } });
    const r = await readReceiptBlock("SRC25304");
    expect(r.ok && r.data).toMatchObject({ series: "day", estimated: false, checked: { every: true } });
    expect(r.ok && r.data.countsNote).toMatch(/Every number in this block was checked/);
  });

  it("says a paper block's counts aren't loaded, never that it holds nothing, before their first load", async () => {
    getBlockMix.mockResolvedValue(null);
    expect(await readReceiptBlock("EAC359021")).toMatchObject({ ok: false, status: 503, code: "unavailable" });
  });

  it("says nothing was found in a paper block only when its counts were read and hold none", async () => {
    getMixBlockTotals.mockResolvedValue({ EAC359030: 40 });
    const r = await readReceiptBlock("EAC359021");
    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(r.ok ? "" : r.message).toContain("EAC359030");
  });

  it("asks again, never answers 'no cases', when an online block's counts can't be read and the estimate holds none", async () => {
    getBlockMix.mockRejectedValue(new Error("network"));
    expect(await readReceiptBlock("IOE09367")).toMatchObject({ ok: false, status: 503 });
  });

  it("adds the employment-based I-485s beside the estimate's I-485s, with what the numbers settle", async () => {
    getEbSplit.mockResolvedValue(EB);
    const r = await readReceiptBlock("IOE09364");
    fits("getReceiptBlock", r);
    expect(r.ok && r.data.employmentBasedI485).toMatchObject({
      asOf: "2026-11-25",
      settled: true,
      filedWithJ: 20,
      approved: { share: 0.45 },
      deniedOrClosed: { share: 0.05 },
    });
    forgetKeptFigures();
    getEbSplit.mockResolvedValue({ as_of: "2026-11-25", split: { i485: 45, filedWithJ: 3, paired: 1, chance: 0.2, holds: false } });
    const unsettled = await readReceiptBlock("IOE09364");
    fits("getReceiptBlock", unsettled);
    expect(unsettled.ok && unsettled.data.employmentBasedI485).toMatchObject({ settled: false, approved: null, note: expect.stringMatching(/don't settle it/) });
  });

  it("refuses a block name no rule reads, without repeating a whole receipt number", async () => {
    expect(await readReceiptBlock("XYZ12345")).toMatchObject({ ok: false, status: 400 });
    const whole = await readReceiptBlock("EAC3512345678");
    expect(whole).toMatchObject({ ok: false, status: 400 });
    expect(JSON.stringify(whole)).not.toMatch(RECEIPT_SHAPE);
    expect(getBlockMix).not.toHaveBeenCalled();
  });

  it("keeps the block list to the online estimate, and points a paper near to its own block", async () => {
    const r = await readReceiptBlocks("I-485", "EAC359021");
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(r.ok ? "" : r.message).toContain("/v1/uscis/receipt-blocks/EAC359021");
  });

  it("gives the shares by receipt month, newest first, saying which months were partly walked", async () => {
    const r = await readReceiptMonths();
    fits("getReceiptMonths", r);
    const months = r.ok ? (r.data.months as { month: string; walked: boolean; approved: { count: number } }[]) : [];
    expect(months.map((m) => [m.month, m.walked, m.approved.count])).toEqual([["2026-02", false, 10], ["2026-01", true, 30]]);
  });

  it("gives a form's month so far, its newest two days marked as still filling, and the months approved", async () => {
    getMonthSoFar.mockResolvedValue(MONTH_DOC);
    const r = await readUscisMonthSoFar();
    fits("getUscisMonthSoFar", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ form: "I-485", approved: 1000, denied: 50, uscisOwnCount: null, unreadable: [] });
    expect((r.data.days as { stillBeingCounted: boolean }[]).map((d) => d.stillBeingCounted).filter(Boolean)).toHaveLength(2);
    expect(r.data.filedIn).toMatchObject({ halfFiledSince: "2026-09", waitedOverAYear: 300, filingMonthKnown: 900 });
  });

  it("counts a form over the time asked for, our days and USCIS's months kept apart", async () => {
    getFormDecisions.mockResolvedValue(DECISIONS);
    const r = await readUscisDecisions("i485", null);
    fits("getUscisDecisions", r);
    expect(getFormDecisions).toHaveBeenLastCalledWith("I-485");
    expect(r).toMatchObject({
      ok: true,
      data: {
        time: "3",
        dailyCount: { from: "2026-12-01", to: "2026-12-03", approved: 30, denied: 3, stillBeingCounted: true },
        uscisReport: { from: "2026-11", to: "2026-11", approved: 500, denied: 20, monthsMissing: [] },
        dailyCountStarts: "2026-12-01",
      },
      meta: { asOf: "2026-12-03" },
    });
    expect(await readUscisDecisions("I-485", "2026-11")).toMatchObject({ ok: true, data: { dailyCount: null, uscisReport: { approved: 500 } } });
    expect(await readUscisDecisions("I-485", "last week")).toMatchObject({ ok: false, status: 400 });
    expect(await readUscisDecisions("nonsense", "3")).toMatchObject({ ok: false, status: 400 });
    getFormDecisions.mockResolvedValue({ form: "I-600", days: null, official: null });
    expect(await readUscisDecisions("I-600", "3")).toMatchObject({ ok: false, status: 404 });
  });

  it("gives each week's median wait inside the time asked for, null for a form that isn't shown, and names a failed read", async () => {
    const waits = { from: "2026-10-05", newest: "2026-12-14", dated_within: 1, quarters: [], weeks: [["2026-10-05", 3_000, 23, 22, 38, 0.48], ["2026-12-14", 3_688, 46, 41, 50, 0.43]] };
    getFormDecisions.mockResolvedValue({ ...DECISIONS, form: "I-140" });
    getWeeklyWaits.mockResolvedValue({ as_of: "2026-12-24", min_week: 100, soon_days: 21, forms: { "I-140": waits } });
    const r = await readUscisDecisions("I-140", "2026-12-01..2026-12-20");
    fits("getUscisDecisions", r);
    expect(r).toMatchObject({ ok: true, data: { approvalWaits: { weeks: [{ weekOf: "2026-12-14", approved: 3_688, medianDays: 46, lowDays: 41, highDays: 50, shareWithin21Days: 0.43 }], newestWholeWeek: "2026-12-14" }, unreadable: [] } });
    expect(await readUscisDecisions("I-129", "2026-12-01..2026-12-20")).toMatchObject({ ok: true, data: { approvalWaits: null } });
    getWeeklyWaits.mockRejectedValue(new Error("down"));
    expect(await readUscisDecisions("I-140", "2026-12-02..2026-12-20")).toMatchObject({ ok: true, data: { approvalWaits: null, unreadable: ["approvalWaits"] } });
    getWeeklyWaits.mockResolvedValue(null);
  });

  it("gives the I-129F's filing months, and names them when they can't be read", async () => {
    getFormDecisions.mockResolvedValue({ ...DECISIONS, form: "I-129F" });
    getFiledMonths.mockResolvedValue({
      as_of: "2026-12-24", to: "2026-12-19", recent_days: 28,
      forms: { "I-130": { recent: {} }, "I-129F": { months: [["2025-12", 2_824, 1_794, 125, 70, 835]], recent: { "2025-12": [426, 76] }, dated_within: 2, waits: [["2026-11", 967, 367]] } },
    });
    const r = await readUscisDecisions("I-129F", "2026-12-01..2026-12-19");
    fits("getUscisDecisions", r);
    expect(r).toMatchObject({
      ok: true,
      data: { filedMonths: { lately: { from: "2026-11-22", approved: 426 }, months: [{ month: "2025-12", approved: 1_794, endedAnotherWay: 195, open: 835, approvedLately: 426 }], waitsByApprovalMonth: [{ medianDays: 367 }] } },
    });
    getFiledMonths.mockRejectedValue(new Error("down"));
    expect(await readUscisDecisions("I-129F", "2026-12-02..2026-12-19")).toMatchObject({ ok: true, data: { filedMonths: null, unreadable: ["filedMonths"] } });
    getFiledMonths.mockResolvedValue(null);
  });

  it("gives the decisions by receipt letters, a small set its count and no share, every form its counts alone", async () => {
    getFormDecisions.mockResolvedValue(DECISIONS);
    const rows = [["IOE", 900, 100], ["SRC", 3, 1]];
    getDecisionLetters.mockResolvedValue({ from: "2026-12-01", to: "2026-12-19", forms: { "": rows, [DECISIONS.form]: rows } });
    const r = await readUscisDecisions(DECISIONS.form, "2026-12-05..2026-12-19");
    fits("getUscisDecisions", r);
    expect(r).toMatchObject({ ok: true, data: { byReceiptLetters: { letters: [{ letters: "IOE", approved: 900, approvedPercent: 90, marginPoints: 2.1 }, { letters: "SRC", names: "Texas Service Center", denied: 1, approvedPercent: null, marginPoints: null, evidence: null }] } } });
    expect(await readUscisDecisions("all", "2026-12-05..2026-12-19")).toMatchObject({ ok: true, data: { byReceiptLetters: { letters: [{ approvedPercent: null }, {}] } } });
    getDecisionLetters.mockResolvedValue(null);
  });

  it("gives each finished day by kind, the paperwork apart, and names the part when it can't be read", async () => {
    getFormDecisions.mockResolvedValue(DECISIONS);
    const kinds = ["approved", "ended", "evidence", "appointment", "card", "moved", "paper"];
    getDailyMoves.mockResolvedValue({ from: "2026-12-01", to: "2026-12-04", settled: "2026-12-03", kinds, forms: { [DECISIONS.form]: [[300, 0, 0, 0, 0, 0, 0], [200, 10, 0, 0, 5, 0, 40], [100, 0, 0, 0, 0, 0, 0], [900, 0, 0, 0, 0, 0, 0]] } });
    const r = await readUscisDecisions(DECISIONS.form, "2026-12-02..2026-12-04");
    fits("getUscisDecisions", r);
    expect(r).toMatchObject({ ok: true, data: { dailyMoves: { from: "2026-12-02", to: "2026-12-03", days: [{ day: "2026-12-02", steps: 215, approved: 200, ended: 10, card: 5, paperworkOnly: 40 }, { day: "2026-12-03", steps: 100 }] } } });
    getDailyMoves.mockRejectedValue(new Error("down"));
    expect(await readUscisDecisions(DECISIONS.form, "2026-12-01..2026-12-04")).toMatchObject({ ok: true, data: { dailyMoves: null, unreadable: ["dailyMoves"] } });
    getDailyMoves.mockResolvedValue(null);
  });

  it("carries the note while USCIS has stopped on the form", async () => {
    getFormDecisions.mockResolvedValue({ ...DECISIONS, form: "I-765" });
    getFormPace.mockResolvedValue({
      as_of: new Date().toISOString().slice(0, 10), judged_to: "2026-12-18",
      forms: { "I-765": { kind: "stopped", since: "2026-12-10", through: "2026-12-15", days: 4, approved: 90, usual: 10_412, again: "2026-12-16" } },
    });
    const r = await readUscisDecisions("I-765", "2026-12-01..2026-12-19");
    fits("getUscisDecisions", r);
    expect(r).toMatchObject({ ok: true, data: { paceNote: { kind: "started_again", since: "2026-12-16", slowFrom: "2026-12-10", slowTo: "2026-12-15", workingDays: 4 } } });
    getFormPace.mockResolvedValue(null);
  });

  it("sets the newest seven days' approvals beside the seven before", async () => {
    getMonthSoFar.mockResolvedValue(MONTH_DOC);
    const days = (n: number) => Array.from({ length: 7 }, () => [n, 1]);
    getTwoWeeks.mockResolvedValueOnce({ from: "2026-12-15", to: "2026-12-21", holidays: ["2026-12-25"], forms: { "I-485": { now: days(80), before: days(100) } } });
    const r = await readUscisMonthSoFar("I-485");
    fits("getUscisMonthSoFar", r);
    expect(r).toMatchObject({ ok: true, data: { weekAgainstLast: { from: "2026-12-15", to: "2026-12-21", approved: 560, approvedWeekBefore: 700, denied: 7, federalHolidays: ["2026-12-25"] } } });
  });

  it("names the week when it can't be read, and still gives the month", async () => {
    getMonthSoFar.mockResolvedValue(MONTH_DOC);
    getTwoWeeks.mockRejectedValueOnce(new Error("down"));
    expect(await readUscisMonthSoFar("I-485")).toMatchObject({ ok: true, data: { weekAgainstLast: null, unreadable: ["weekAgainstLast"] } });
  });

  it("names the month's own count when it can't be read, and refuses a form it doesn't count", async () => {
    getMonthSoFar.mockResolvedValue(MONTH_DOC);
    getUscisMonthly.mockRejectedValueOnce(new Error("down"));
    expect(await readUscisMonthSoFar("I-485")).toMatchObject({ ok: true, data: { uscisOwnCount: null, unreadable: ["uscisOwnCount"] } });
    expect(await readUscisMonthSoFar("I-360")).toMatchObject({ ok: false, status: 400 });
  });

  it("says the sample isn't loaded yet, never that it holds nothing", async () => {
    getSampleBlocks.mockResolvedValue(null);
    expect(await readReceiptBlocks()).toMatchObject({ ok: false, status: 503, code: "unavailable" });
  });

  it("keeps an answer a few minutes rather than reading again", async () => {
    await readReceiptBlocks();
    await readReceiptBlocks();
    expect(getSampleBlocks).toHaveBeenCalledTimes(1);
  });
});

/* ---------------------------------------------------------------- USCIS */

describe("USCIS's own figures", () => {
  it("gives each posted time with the one before it, and says when that posting couldn't be read", async () => {
    const plain = await readUscisProcessingTimes();
    if (!plain.ok) throw new Error("no posting");
    const [row] = plain.data.times as { form: string; subtype: string; office: string; months: number }[];
    getPostedBefore.mockResolvedValueOnce({ was: "2026-10-15", months: new Map([[`${row!.form}|${row!.subtype}|${row!.office}`, 6]]) });
    const r = await readUscisProcessingTimes({ form: row!.form });
    fits("getUscisProcessingTimes", r);
    expect(getPostedBefore).toHaveBeenLastCalledWith(row!.form);
    expect(r).toMatchObject({ ok: true, data: { previousPostedOn: "2026-10-15", unreadable: [], times: expect.arrayContaining([expect.objectContaining({ subtype: row!.subtype, previousMonths: 6 })]) } });
  });

  it("answers a form's fees from the fee schedule, and the offices that serve a ZIP code or a state", async () => {
    const r = await readUscisProcessingTimes({ form: "I-485", state: "TX" });
    fits("getUscisProcessingTimes", r);
    expect(r.ok && r.data.filing).toMatchObject({ fees: FORM_FACTS["I-485"]!.fee!.lines.map((l) => ({ paper: l.paper, online: l.online ?? null })) });
    expect(r.ok && r.data.localOffices).toMatchObject({ state: "TX", offices: servingOffices("TX").map((o) => expect.objectContaining({ code: o.code })) });
    const zip = await readUscisProcessingTimes({ zip: "77002" });
    fits("getUscisProcessingTimes", zip);
    expect(zip.ok && zip.data.localOffices).toMatchObject({ zip: "77002", offices: [expect.objectContaining({ code: "HOU" })] });
    expect(await readUscisProcessingTimes({ zip: "1234" })).toMatchObject({ ok: false, status: 400 });
    expect(await readUscisProcessingTimes({ state: "ZZ" })).toMatchObject({ ok: false, status: 400 });
  });

  it("says the form's newest median as its page does, and names it when it can't be read", async () => {
    const plain = await readUscisProcessingTimes();
    if (!plain.ok) throw new Error("no posting");
    const { form } = (plain.data.times as { form: string }[])[0]!;
    const line = FORM_PAGES.find((p) => p.form === form)!.lines[0]!;
    const row = { fy: 2026, title: line.titles[0]!, medianMonths: 6.4 };
    getUscisFormRows.mockResolvedValueOnce([{ ...row, quarter: 3 }, { ...row, quarter: 4, medianMonths: 8.7 }]);
    const r = await readUscisProcessingTimes({ form });
    expect(r.ok && r.data.howLong).toEqual([expect.stringMatching(/within 8\.7 months in FY2026 Q4/)]);
  });

  it("gives where the waiting I-130s are, and a pace for a field office with both counts only", async () => {
    const r = await readUscisI130();
    fits("getUscisRelatives", r);
    if (!r.ok) return;
    expect(r.data.whereTheyWait).toEqual([{ quarterEnd: "2026-06-30", serviceCenters: 1000, fieldOffices: 3000, all: 4100 }]);
    const { offices } = r.data.byOffice as { offices: { code: string; decidedPer100Pending: number | null; url: string | null }[] };
    expect(offices.map((o) => [o.code, o.decidedPer100Pending])).toEqual([["HOU", 5], ["DAL", null], ["NBC", null]]);
    expect(offices[0]!.url).toMatch(/\/i485-by-field-office\/houston[^#]*#i130$/);
  });

  it("gives the I-140 quarter, the newest eight quarters, both processing times and the visa-number wait", async () => {
    const r = await readUscisI140();
    fits("getUscisPetitions", r);
    if (!r.ok) return;
    expect((r.data.byQuarter as unknown[]).length).toBe(8);
    expect(r.data.processingTimes).toMatchObject({ postedOn: "2026-11-20", rows: [{ subtype: "E21", months: 7.5, inquiryFrom: "2026-03-01" }] });
    expect(r.data.unreadable).toEqual([]);
  });

  it("names a part it couldn't read and sends null for it, never an empty list", async () => {
    getI140Trends.mockRejectedValue(new Error("SQLITE_BUSY"));
    const r = await readUscisI140();
    expect(r.ok && r.data).toMatchObject({ byQuarter: null, unreadable: ["byQuarter"] });
  });

  it("fails the call when every part failed", async () => {
    for (const f of [getI140Snapshot, getI140Trends, getUscisFormMedian, getUscisPosted, getEbAwaitingVisa]) f.mockRejectedValue(new Error("down"));
    await expect(readUscisI140()).rejects.toThrow("down");
  });

  it("gives every office's I-485 counts with last quarter's employment pending, a withheld figure as null", async () => {
    const r = await readUscisI485();
    fits("getUscisAdjustments", r);
    if (!r.ok) return;
    const offices = (r.data.byOffice as { offices: { code: string; withheld: number; employment: Record<string, unknown> }[] }).offices;
    expect(offices[0]).toMatchObject({ code: "SFV", employment: { pending: 300, pendingLastQuarter: 320 } });
    expect(offices[1]).toMatchObject({ code: "XYZ", withheld: 1, employment: { pending: null, pendingLastQuarter: null } });
    expect(r.data.inventory).toMatchObject({ newest: { asOf: "2026-09-01", pending: 120, awaitingVisa: 80 } });
    expect(r.data.processingTimes).toMatchObject({ rows: [{ subtype: "EB", months: 9 }] });
    expect(getUscisFormMedian).toHaveBeenCalledWith("I-485", "Employment");
  });
});

/* ---------------------------------------------------------------- consulates */

/** 1,000 filed and decided a month; everything ten months old or more is decided, nothing since. */
const N400_ENDS = ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
const N400_COUNTS = {
  country: { first: "2024-10", months: Array.from({ length: 26 }, (_, i) => [1_000, 1_000, i < 16 ? 1_000 : 0]) },
  ends: N400_ENDS,
  offices: { ALL: N400_ENDS.map(() => [3_000, 3_000, 10_000]), CHI: N400_ENDS.map(() => [300, 300, 1_000]), DAL: N400_ENDS.map(() => [null, 300, 1_000]) },
};

describe("the N-400 at each field office", () => {
  beforeEach(() => void getN400Counts.mockResolvedValue(N400_COUNTS));
  const data = (r: ReadResult<Record<string, unknown>>) => (r.ok ? r.data : {});

  it("says when a filing month is decided at one office, named by its city or its code", async () => {
    const byName = data(await readN400Offices({ office: "chicago", filed: "2026-07" }));
    expect(byName.offices).toMatchObject([{ code: "CHI", waiting: 1_000, receivedAMonth: 100, decidedAMonth: 100 }]);
    expect(byName.estimate).toMatchObject({ filed: "2026-07", decidedNow: 0, nearlyAllDecided: false });
    expect((byName.estimate as { speeds: { halfBy: string }[] }).speeds.map((s) => s.halfBy)).toEqual(["2027-05", "2027-05", "2027-05"]);
    expect(data(await readN400Offices({ office: "CHI", filed: "2026-07-20" })).estimate).toEqual(byName.estimate);
  });

  it("gives no date to a month nearly everyone is done from, nor to an office USCIS withholds counts for", async () => {
    expect(data(await readN400Offices({ filed: "2025-01" })).estimate).toMatchObject({ nearlyAllDecided: true, speeds: [], ahead: null });
    const withheld = data(await readN400Offices({ office: "Dallas", filed: "2026-07" }));
    expect(withheld.offices).toMatchObject([{ waiting: null, filingNowHalfDecidedBy: null }]);
    expect(withheld.estimate).toMatchObject({ speeds: [], decidedNow: null });
  });

  it("refuses an office it can't tell and a month that hasn't come", async () => {
    // Portland is two offices.
    expect(await readN400Offices({ office: "Portland" })).toMatchObject({ ok: false, status: 400 });
    expect(await readN400Offices({ filed: "2999-01" })).toMatchObject({ ok: false, status: 400 });
  });
});

describe("the consulates", () => {
  it("lists each consulate's line with how far behind it is, and its year of issuances", async () => {
    const r = await readConsulates();
    fits("listConsulates", r);
    expect(r.ok && r.data.refusalsWorldwide).toMatchObject({ fiscalYear: 2025, scope: "worldwide", immigrantVisaFindings: 10, grounds: [expect.objectContaining({ code: "221(g)", immigrantFound: 7, nonimmigrantFound: null })] });
    expect(r.ok && r.data.seventyFiveCountries).toMatchObject({ months: [{ month: "2026-02", issued: 20, employment: 3, everyoneElseIssued: 400, everyoneElseEmployment: 90 }] });
    expect(r.ok && r.data.entryProclamation).toMatchObject({ countries: expect.arrayContaining([expect.objectContaining({ code: "AF", listed: "full" })]) });
    expect(r.ok && r.data.posts).toEqual([
      expect.objectContaining({
        slug: "mumbai",
        scheduling: {
          employment: { asPrinted: "Sep-2026", month: "2026-09", monthsBehind: 2 },
          family: { asPrinted: "Mar-2025", month: "2025-03", monthsBehind: 20 },
          immediate: { asPrinted: "N/A", month: null, monthsBehind: null },
        },
        issuedLast12Months: 9000,
        url: "https://permtracker.app/consular-posts/mumbai",
      }),
    ]);
  });

  it("says where the National Visa Center is, null before a reading, and names it when it can't be read", async () => {
    const none = await readConsulates();
    expect(none.ok && none.data.nationalVisaCenter).toBeNull();
    forgetKeptFigures();
    publicDoc.mockResolvedValueOnce({ readings: [{ asOf: "2026-12-14", createdThrough: "2026-12-01", reviewedThrough: "2026-10-20", creationLagDays: 13, reviewLagDays: 55 }] });
    const r = await readConsulates();
    fits("listConsulates", r);
    expect(publicDoc).toHaveBeenCalledWith("nvc_timeframes");
    expect(r.ok && r.data.nationalVisaCenter).toMatchObject({ asOf: "2026-12-14", creatingCasesSentOn: "2026-12-01", creatingDaysBehind: 13, reviewingDocumentsSentOn: "2026-10-20", reviewingDaysBehind: 55 });
    const said = r.ok ? (r.data.visaStatuses as { statuses: { status: string; otherVisas: { means: string } | null }[] }).statuses : [];
    expect(said.map((s) => s.status)).toEqual(VISA_STATUSES.map((s) => s.label));
    forgetKeptFigures();
    publicDoc.mockRejectedValueOnce(new Error("down"));
    const down = await readConsulates();
    expect(down.ok && down.data.unreadable).toContain("nationalVisaCenter");
  });

  it("gives one consulate's history and monthly issuances, and refuses a slug that isn't one", async () => {
    const r = await readConsulate("Mumbai");
    fits("getConsulate", r);
    expect(r.ok && r.data.monthlyIssuances).toEqual([{ month: "2026-08", total: 30, byCategory: { "EB-2": 30 } }]);
    expect(r.ok && r.data.interviewPause).toMatchObject({ status: "paused", scope: "worldwide", since: "2026-08-25" });
    expect(r.ok && r.data.k1Visas).toEqual([{ month: "2026-08", issued: 3 }]);
    expect(await readConsulate("???")).toMatchObject({ ok: false, status: 400 });
    expect(await readConsulate("mumbai-india")).toMatchObject({ ok: true, data: { slug: "mumbai" } });
    expect(await readConsulate("atlantis")).toMatchObject({ ok: false, status: 404 });
  });

  it("answers for a consulate with work visas alone, and how long a 221(g) lasted there", async () => {
    const f = { people: 28, approved: 11, approvedMedian: 26, median: 72, byDay: [{ day: 30, share: 0.3 }] };
    getVisaHolds.mockResolvedValue({ ...f, asOf: "2026-12-22", since: "2024-12-22", floor: 5, passport: null, groups: { visa: [], reason: [], post: [{ id: "hyderabad", ...f }] } });
    const r = await readConsulate("hyderabad");
    fits("getConsulate", r);
    expect(r.ok && r.data).toMatchObject({
      name: "Hyderabad", issuesImmigrantVisas: false, scheduling: null, history: [],
      nextInterviews: { asOf: "2026-12-05", classes: [{ kind: "work", days: 75 }] },
      administrativeProcessing: { basis: "self-reported", people: 28, medianDaysOfApproved: 26 },
    });
    const list = await readConsulates();
    fits("listConsulates", list);
    expect(list.ok && list.data.workVisaPosts).toMatchObject([{ slug: "hyderabad" }]);
    expect((await readConsulate("mumbai"))).toMatchObject({ data: { administrativeProcessing: null, issuesImmigrantVisas: true } });
  });

  it("takes a country: its one consulate, or the slugs of the several it has", async () => {
    getPostDetail.mockClear();
    await readConsulate("Mongolia");
    expect(getPostDetail).toHaveBeenCalledWith("ulaanbaatar");
    const several = { ok: false, status: 404, message: expect.stringMatching(/^India has 5 US consulates\..*hyderabad/), choices: expect.arrayContaining(["mumbai", "hyderabad"]) };
    expect(await readConsulate("India")).toMatchObject(several);
    expect(await readTimelines({ consulate: "India" })).toMatchObject(several);
  });

  it("names the K-1 visas as unread rather than sending none", async () => {
    postNiv.mockRejectedValue(new Error("down"));
    const r = await readConsulate("mumbai");
    fits("getConsulate", r);
    expect(r.ok && r.data.unreadable).toEqual(["k1Visas"]);
  });
});

/* ---------------------------------------------------------------- timelines */

describe("the timelines people reported", () => {
  it("gives every step, who's waiting and the merged list, with each source under the name the page shows", async () => {
    const r = await readTimelines();
    fits("getTimelines", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ scope: "all", place: null, cases: 1000, steps: [{ id: "perm-decision", medianDays: 480, cases: 40 }] });
    const sources = (r.data.overview as { sources: { name: string }[] }).sources.map((s) => s.name);
    expect(sources).toEqual(["Online forums", "PERM Tracker"]);
    expect(JSON.stringify(r.data)).not.toContain('"timeline"');
  });

  it("gives one office's figures, and says when a place has too few", async () => {
    const r = await readTimelines({ office: "sfv" });
    fits("getTimelines", r);
    expect(r.ok && r.data).toMatchObject({ scope: "office", place: "SFV", cases: 276, overview: null });
    expect(r.ok && r.meta.url).toBe("https://permtracker.app/i485-by-field-office/san-fernando-valley-california");
    expect(await readTimelines({ consulate: "mumbai" })).toMatchObject({ ok: false, status: 404 });
    expect(await readTimelines({ office: "SFV", consulate: "mumbai" })).toMatchObject({ ok: false, status: 400 });
    expect(await readTimelines({ office: "SF" })).toMatchObject({ ok: false, status: 400 });
  });

  it("gives one step at every place, and every step at one, with no days under five cases", async () => {
    const step = await readTimelines({ view: "places", step: "i485-ead" });
    fits("getTimelines", step);
    expect(step.ok && step.data).toMatchObject({ scope: "places", cases: null });
    const rows = (step.ok ? step.data.places : []) as Record<string, unknown>[];
    expect(rows.find((r) => r.code === "SFV")).toMatchObject({ cases: 3, medianDays: null, nineInTenDays: null });
    const texas = await readTimelines({ view: "places", center: "SSC" });
    expect(texas.ok && texas.data.places).toMatchObject([{ kind: "center", code: "TSC", medianDays: 60 }]);
  });

  it("says in words when a step or a place is unknown, and refuses two of them", async () => {
    expect(await readTimelines({ view: "places", step: "nothing" })).toMatchObject({ ok: false, status: 404, message: expect.stringContaining("nothing") });
    expect(await readTimelines({ view: "places", office: "ZZZ" })).toMatchObject({ ok: false, status: 404 });
    expect(await readTimelines({ view: "places", step: "i485-ead", office: "SNJ" })).toMatchObject({ ok: false, status: 400 });
    expect(await readTimelines({ view: "places" })).toMatchObject({ ok: false, status: 400 });
    expect(await readTimelines({ center: "NSC" })).toMatchObject({ ok: false, status: 400 });
  });

  it("still answers when the merged list can't be read, and says so", async () => {
    getReportedOverview.mockRejectedValue(new Error("busy"));
    const r = await readTimelines();
    expect(r.ok && r.data).toMatchObject({ overview: null, unreadable: ["overview"] });
  });

  it("gives an office's family-based cases apart from its employment-based ones, each naming its basis", async () => {
    const family = await readTimelines({ office: "SFV", basis: "Family" });
    fits("getTimelines", family);
    expect(family.ok && family.data).toMatchObject({ scope: "office", place: "SFV", basis: "family", cases: 12 });
    expect(getOfficeFamilySummary).toHaveBeenCalledWith("SFV");
    const employment = await readTimelines({ office: "SFV" });
    expect(employment.ok && employment.data).toMatchObject({ basis: "employment", cases: 276 });
    // Kept apart in the answers kept a few minutes too: asking again reuses each set's own, never the other's.
    const again = await readTimelines({ office: "SFV", basis: "family" });
    expect(again.ok && again.data.basis).toBe("family");
    expect(getOfficeFamilySummary).toHaveBeenCalledTimes(1);
    expect(getOfficeSummary).toHaveBeenCalledTimes(1);
    const all = await readTimelines();
    expect(all.ok && all.data.basis).toBe("employment");
  });

  it("gives every family-based case apart from the employment-based figures, and refuses basis with a consulate", async () => {
    const fam = await readTimelines({ basis: "family" });
    fits("getTimelines", fam);
    expect(fam.ok && fam.data).toMatchObject({ scope: "all", basis: "family", cases: 9, overview: null });
    expect(await readTimelines({ consulate: "mumbai", basis: "family" })).toMatchObject({ ok: false, status: 400 });
    expect(await readTimelines({ office: "SFV", basis: "marriage" })).toMatchObject({ ok: false, status: 400 });
    const none = await readTimelines({ office: "XYZ", basis: "family" });
    expect(none).toMatchObject({ ok: false, status: 404 });
    expect(none.ok ? "" : none.message).toMatch(/family-based/);
  });
});

/* ---------------------------------------------------------------- step times */

describe("how long each USCIS step takes", () => {
  it("gives every form's measures for every office together, each step named in words", async () => {
    const r = await readStepTimes();
    fits("getUscisStepTimes", r);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ form: null, office: null, forms: ["I-485", "I-765"], watchingSince: "2026-11-01", watchingDays: 24 });
    const steps = r.data.steps as { form: string; office: string | null; id: string; fromLabel: string; toLabel: string; medianDays: number | null }[];
    expect(steps.map((s) => [s.form, s.id])).toEqual([["I-485", "received-biometrics"], ["I-765", "received-decided"]]);
    expect(steps[0]).toMatchObject({ fromLabel: expect.any(String), toLabel: expect.any(String), medianDays: 21, medianLowDays: 19 });
    expect(steps[1]!.toLabel).toBe("A decision");
    // A young watching says why a long step reads short; the curves stay on the site.
    expect(r.data.note).toMatch(/24 days/);
    expect(JSON.stringify(r.data)).not.toContain("curve");
    expect(r.meta).toMatchObject({ asOf: "2026-11-25", url: "https://permtracker.app/green-card-timelines" });
  });

  it("narrows to one form and one office", async () => {
    const r = await readStepTimes({ form: "i485", office: "nbc" });
    fits("getUscisStepTimes", r);
    expect(r.ok && (r.data.steps as { office: string }[]).map((s) => s.office)).toEqual(["NBC"]);
    expect(await readStepTimes({ form: "I-130" })).toMatchObject({ ok: false, status: 404 });
    expect(await readStepTimes({ form: "not a form" })).toMatchObject({ ok: false, status: 400 });
    expect(await readStepTimes({ office: "NB" })).toMatchObject({ ok: false, status: 400 });
  });

  it("says the step times aren't loaded, never that there are none, before their first night", async () => {
    getSampleSteps.mockResolvedValue(null);
    expect(await readStepTimes()).toMatchObject({ ok: false, status: 503, code: "unavailable" });
  });
});

/* ---------------------------------------------------------------- USCIS's quarterly figures */

describe("USCIS's quarterly figures", () => {
  it("answers a withheld count as null with its mark, never zero", async () => {
    const r = await readUscisQuarterlyFigures("u-visa");
    fits("getUscisQuarterlyFigures", r);
    expect(r.ok && r.data.figures).toEqual([expect.objectContaining({ value: null, mark: "D", early: false })]);
    expect(await readUscisQuarterlyFigures("h4")).toMatchObject({ ok: false, status: 400 });
  });
});

/* ---------------------------------------------------------------- accuracy */

describe("the estimates' own record", () => {
  it("gives the checks, the backtest and our own daily sample as the case page dates cases now", async () => {
    const r = await readAccuracy();
    fits("getAccuracy", r);
    if (!r.ok) return;
    expect(r.data.permBacktest).toMatchObject({ from: "2026-10-01", to: "2026-11-24", decided: 80, typicalMissDays: 3 });
    expect(r.data.dailySample).toMatchObject({ perm: { graded: 150, since: "2026-01-01" }, pwd: { graded: 50 } });
    expect(r.meta.asOf).toBe("2026-11-25");
  });

  it("leaves out the worked examples' case numbers", async () => {
    const r = await readAccuracy();
    expect(JSON.stringify(r)).not.toContain("G-100-26045-123456");
  });
});

/* ---------------------------------------------------------------- receipts */

describe("the H-1B six-year limit", () => {
  it("answers from the dates sent, and refuses one it can't read rather than leave it out", async () => {
    const r = await readH1bLimit({ start: "2023-03-01", daysOutside: "10", permFiled: "2028-06-01" });
    fits("getSixYearLimit", r);
    expect(r).toMatchObject({ ok: true, data: { limitDate: "2029-03-10", filePermBy: "2028-03-10", perm: { meets365Days: false, verdict: "Short by 83 days" } } });
    for (const ask of [{ start: null }, { start: "2023-02-30" }, { start: "2023-03-01", daysOutside: "ten" }, { start: "2023-03-01", daysOutside: "-5" }, { start: "2023-03-01", permFiled: "06/01/2028" }]) {
      expect(await readH1bLimit(ask), JSON.stringify(ask)).toMatchObject({ ok: false, status: 400 });
    }
  });
});

describe("asylum at USCIS", () => {
  it("gives USCIS's last day by office, and nothing from people until enough have shared", async () => {
    const r = await readUscisAsylum();
    fits("getUscisAsylum", r);
    expect(r).toMatchObject({ ok: true, data: { reportedWaits: null, unreadable: [], byOffice: { to: "2024-12-31" } }, meta: { asOf: "2024-12-31" } });
    const { byOffice } = (r as { data: { byOffice: { all: { quarter: Record<string, number> }; offices: { quarter: Record<string, number> }[] } } }).data;
    expect(byOffice.offices.reduce((n, o) => n + o.quarter.filed!, 0)).toBe(byOffice.all.quarter.filed);
  });

  it("sends the shared waits as totals, with no count beside an office's, and names them when they can't be read", async () => {
    getAsylumFigures.mockResolvedValueOnce({
      builtOn: "2027-01-04",
      all: [{ id: "filedToInterview", label: "Filing to interview", weeks: 103, people: 24 }],
      offices: [{ id: "newark", name: "Newark, NJ", waits: { filedToInterview: 98 } }],
      outcomes: { asOf: "2027-01-04", granted: 10, referred: 9, denied: 2, total: 21 },
    });
    const r = await readUscisAsylum();
    fits("getUscisAsylum", r);
    expect(r).toMatchObject({
      data: {
        reportedWaits: {
          steps: [{ id: "filedToInterview", medianWeeks: 103, people: 24 }],
          offices: [{ id: "newark", name: "Newark, NJ", steps: [{ id: "filedToInterview", medianWeeks: 98 }] }],
          outcomes: { decisions: 21, granted: 10, referredToJudge: 9, denied: 2 },
        },
      },
    });
    forgetKeptFigures();
    getAsylumFigures.mockRejectedValueOnce(new Error("down"));
    expect(await readUscisAsylum()).toMatchObject({ ok: true, data: { reportedWaits: null, unreadable: ["reportedWaits"] } });
  });
});

describe("account updates", () => {
  it("says a group under the floor has no figure, never nobody", async () => {
    readUpdates.mockImplementation(async (g) => (g === "all" ? UPDATE_FIGURES : null));
    expect(await readAccountUpdates({ office: "SFV", category: "EB-2" })).toMatchObject({
      ok: true,
      data: { group: { office: "SFV", category: "eb2" }, people: null, figures: null, why: expect.stringContaining("Fewer than 5 people") },
    });
    readUpdates.mockImplementation(async () => UPDATE_FIGURES);
  });

  it("refuses a pair that isn't counted together, and names the one that is", async () => {
    for (const ask of [{ form: "I-485", office: "SFV" }, { category: "eb2", country: "India" }]) {
      expect(await readAccountUpdates(ask)).toMatchObject({ ok: false, status: 400, message: expect.stringContaining("office with category") });
    }
  });

  it("finds a country in any capitals, and answers unavailable before the build has made any figure", async () => {
    expect(await readAccountUpdates({ country: "india" })).toMatchObject({ ok: true, data: { group: { country: "India" } } });
    forgetKeptFigures();
    readUpdates.mockImplementationOnce(async () => null).mockImplementationOnce(async () => null);
    expect(await readAccountUpdates({ form: "I-485" })).toMatchObject({ ok: false, status: 503 });
  });
});

describe("no answer holds a receipt number", () => {
  const reads: [string, () => Promise<ReadResult<unknown>>][] = [
    ["getReceiptBlocks", () => readReceiptBlocks()],
    ["getReceiptBlock", () => readReceiptBlock("IOE09364")],
    ["getReceiptMonths", () => readReceiptMonths()],
    ["getUscisPetitions", () => readUscisI140()],
    ["getUscisAdjustments", () => readUscisI485()],
    ["listConsulates", () => readConsulates()],
    ["getBorderWaits", () => readBorderWaits("peace-arch")],
    ["getAirportWaits", () => readAirportWaits("JFK", "monday")],
    ["getImmigrationPrograms", () => readImmigrationPrograms("refugee-admissions")],
    ["getAccountNextCodes", () => readNextCodes("I-485")],
    ["getAccountUpdates", () => readAccountUpdates()],
    ["getCitizenshipWaits", () => { getN400Counts.mockResolvedValue(N400_COUNTS); return readN400Offices({ office: "chicago" }); }],
    ["getConsulate", () => readConsulate("mumbai")],
    ["getTimelines", () => readTimelines()],
    ["getUscisStepTimes", () => readStepTimes()],
    ["getAccuracy", () => readAccuracy()],
    ["getUscisMonthSoFar", () => { getMonthSoFar.mockResolvedValue(MONTH_DOC); return readUscisMonthSoFar(); }],
    ["getUscisDecisions", () => { getFormDecisions.mockResolvedValue(DECISIONS); return readUscisDecisions(); }],
    ["getUscisPremium", () => readUscisPremium(null)],
    ["getSixYearLimit", () => readH1bLimit({ start: "2023-03-01", permFiled: "2028-01-15" })],
    ["getUscisRfeRates", () => readUscisRfeRates("h1b")],
    ["getUscisProcessingTimes", () => readUscisProcessingTimes()],
    ["getUscisRelatives", () => readUscisI130()],
    ["getUscisAsylum", () => readUscisAsylum()],
    ["getUscisQuarterlyFigures", () => readUscisQuarterlyFigures("u_visa")],
  ];

  it("covers every figure operation in the registry", () => {
    const figures = ENDPOINTS.filter((e) => ["USCIS", "Consulates", "Reported timelines", "Accuracy"].includes(e.tag)).map((e) => e.id);
    expect(reads.map(([id]) => id).sort()).toEqual(figures.sort());
  });

  it.each(["getAirportWaits", "getImmigrationPrograms", "getAccountNextCodes", "getAccountUpdates"])("%s answers in its published shape", async (id) => {
    fits(id, await reads.find(([name]) => name === id)![1]());
  });

  it.each(reads)("%s answers with nothing shaped like a receipt", async (_id, read) => {
    const r = await read();
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(RECEIPT_SHAPE);
  });

  it("holds every documented example and sandbox sample to the same rule", () => {
    // The one exception: the watches list carries the account's own receipt alerts back to the key that added them,
    // in its receipts field and nowhere else. Never a figure.
    const OWN_RECEIPTS = new Set(["listWebhooks", "listWatches"]);
    for (const e of ENDPOINTS) {
      const example = JSON.parse(JSON.stringify(e.response.example)) as Record<string, unknown>;
      if (OWN_RECEIPTS.has(e.id)) delete example.receipts;
      expect(JSON.stringify(example), e.id).not.toMatch(RECEIPT_SHAPE);
    }
  });

  it("refuses an answer that would carry one: a stored figure holding a receipt fails the call", async () => {
    // Control: the pattern finds the shapes people type, and the guard throws on them.
    for (const s of ["IOE0000000003", "EAC3612345678", "ioe0000000003"]) expect(s).toMatch(RECEIPT_SHAPE);
    expect(() => noReceipts({ ok: true, data: { note: "IOE0000000003" }, meta: { source: "x", asOf: null, url: "x" } })).toThrow();
    getSampleBlocks.mockResolvedValue({ ...BLOCKS, by_block: { ...BLOCKS.by_block, IOE09364: { ...BLOCKS.by_block.IOE09364, "IOE0000000003": form(3, 1) } } });
    await expect(readReceiptBlock("IOE09364")).rejects.toThrow(/receipt/);
  });
});

describe("the interview pause in the consulate answers", () => {
  it("is left out once the record says interviews resumed", () => {
    expect(pauseOut({ ...CONSULAR_PAUSE, status: "resumed" })).toBeNull();
  });
});

describe("the immigration courts and judges", () => {
  const outcomes = { removal: 6, protection: 1, relief: 2, voluntary_departure: 1, terminated: 1, other: 0 };
  const figures = { pending: 100, received_by_fy: { "2026": 40 }, completed_by_fy: { "2026": 20 }, median_days: null, outcomes, in_absentia: null, represented_share: 0.5, asylum: { decided: 0, granted: 0 } };
  beforeEach(() => {
    getEoirCourts.mockReset().mockResolvedValue({ as_of: "2026-11-01", fy: 2026, national: { ...figures, decisions: 11 }, courts: [{ code: "AAA", name: "MIAMI, FLORIDA", city: "Miami", state: "FL", ...figures }] });
    getEoirJudges.mockReset().mockResolvedValue({
      as_of: "2026-11-01",
      fy: 2026,
      judges: [
        { code: "A", name: "Doe, Jane", active: true, court: "AAA", decisions: 11, outcomes, in_absentia: null, decisions_by_fy: { "2026": 11 } },
        { code: "B", name: "Roe, Sam", active: true, court: "AAA", decisions: 3, outcomes: { ...outcomes, removal: 3, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0 }, in_absentia: null, decisions_by_fy: { "2026": 3 } },
      ],
    });
  });

  it("gives a court's figures with what the page leaves out as null", async () => {
    const r = await readCourt("miami-florida");
    fits("getCourt", r);
    expect(r.ok && r.data).toMatchObject({ pending: 100, medianDays: null, asylum: null, everyCourt: { pending: 100 } });
    fits("listCourts", await readCourts());
    expect(await readCourt("atlantis")).toMatchObject({ ok: false, status: 404 });
  });

  it("gives no shares or outcomes for a judge under ten decisions", async () => {
    const list = await readJudges();
    fits("listJudges", list);
    expect(list.ok && list.data.judges).toEqual([expect.objectContaining({ slug: "jane-doe", removedShare: 6 / 11 }), expect.objectContaining({ slug: "sam-roe", removedShare: null, reliefOrProtectionShare: null })]);
    const sam = await readJudge("sam-roe");
    fits("getJudge", sam);
    expect(sam.ok && sam.data.outcomes).toBeNull();
    expect(await readJudges("atlantis")).toMatchObject({ ok: false, status: 404 });
  });
});
