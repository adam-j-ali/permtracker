import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";

/**
 * A small stand-in for DOL's figures (getAppCaseCorpus), as of Oct 28, 2026: rich enough to give a PERM decision (a filing
 * ahead of the December 2025 month DOL is on) and a wage determination.
 */
export const TEST_CORPUS: AppCaseCorpus = {
  backlog: [
    { month: "2025-06", total: 14000, pending: 200, decided: 13800, decidedPct: 0.99, analystReview: 150 },
    { month: "2025-12", total: 18000, pending: 9000, decided: 9000, decidedPct: 0.5, analystReview: 8000 },
    { month: "2026-01", total: 17000, pending: 14000, decided: 3000, decidedPct: 0.18, analystReview: 13000 },
    { month: "2026-02", total: 16000, pending: 15000, decided: 1000, decidedPct: 0.06, analystReview: 14000 },
  ],
  estimator: {
    frontier: { analystQueueMonth: "2025-12", officialAvgDays: 336, asOf: "2026-10-28" },
    cohorts: [],
    frontierHistory: [],
    frontierAdvance: { rate: 1, fromMonth: "2025-06", toMonth: "2025-12", pointsUsed: 6, slowest: 0.5, fastest: 1.5 },
    disclosure: null,
  },
  decisionPace: { pace: 620, fast: 780, slow: 480, weekdayMean: 790, weekendMean: 210, weekdaysUsed: 20, daysUsed: 28 },
  sweepFinishedOn: "2026-10-28",
  stragglers: null,
  rangeCoverage: null,
  rfiClock: null,
  byDay: null,
  stageStats: null,
  pwdDay: {
    queue: {
      asOf: "2026-10-28",
      byDay: [
        ["2026-09-01", 500],
        ["2026-09-15", 400],
        ["2026-10-01", 300],
      ],
      pace: { perWorkday: 250, fast: 300, slow: 200, workdaysUsed: 20 },
    },
    measuredRange: [],
    tested: null,
  },
};
