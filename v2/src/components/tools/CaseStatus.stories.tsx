import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { buildWall, neighbourMonths } from "@/lib/casePosition";
import type { CaseLookupResult } from "@/lib/db/caseLookup";
import type { CohortMonth, StatusCount } from "@/lib/liveQueue";

import { CaseStatusResult } from "./CaseStatusResult";

/** The answer to a typed PERM case number: its status, where it stands in DOL's line, and what comes next.
 *  A made-up case and employer with sample figures, never a reader's case or DOL's own numbers. */
function month(m: string, total: number, decided: number): CohortMonth {
  return { month: m, total, pending: total - decided, decided, decidedPct: (decided / total) * 100 };
}

const BACKLOG: CohortMonth[] = [
  month("2025-08", 9_600, 8_900),
  month("2025-09", 13_600, 11_500),
  month("2025-10", 1_600, 350),
  month("2025-11", 15_000, 560),
  month("2025-12", 14_900, 430),
  month("2026-01", 11_100, 310),
  month("2026-04", 6_900, 180),
  month("2026-05", 8_200, 270),
];

const STATUSES: StatusCount[] = [
  { status: "ANALYST REVIEW", count: 7_900, isFinal: false },
  { status: "WITHDRAWN", count: 270, isFinal: true },
];

const PENDING: CaseLookupResult = {
  caseNumber: "G-100-26125-700002",
  live: {
    status: "ANALYST REVIEW",
    isFinal: false,
    filingDate: "2026-05-05",
    employerName: "Northwind Analytics Inc",
    jobTitle: "Senior Data Engineer",
    lastCheckedAt: "2026-12-07T22:30:00",
  },
  decided: null,
  cohort: { month: "2026-05", total: 8_200, decided: 270, pending: 7_930, decidedPct: 3.3, aheadOfMonth: 63_000,
            sameMonthPending: 7_930 },
  employer: { name: "Northwind Analytics Inc", slug: "northwind-analytics-inc", total: 12, decided: 11, certified: 11,
              denied: 0, approvalRate: 100, medianDays: 480, fyFrom: 2024, fyTo: 2026 },
  statusOutlook: { status: "ANALYST REVIEW", nowInStatus: 94_000 },
};

const CERTIFIED: CaseLookupResult = {
  caseNumber: "G-100-24011-700003",
  live: { status: "CERTIFIED", isFinal: true, filingDate: "2024-01-11", employerName: "Contoso Health LLC",
          jobTitle: "Network Systems Administrator", lastCheckedAt: "2026-04-20T09:00:00" },
  decided: { status: "certified", receivedDate: "2024-01-11", decisionDate: "2025-05-28", days: 503,
             employerName: "Contoso Health LLC", jobTitle: "Network Systems Administrator", socCode: "15-1244.00",
             socTitle: "Network and Computer Systems Administrators", state: "TN", wage: 93_200 },
  cohort: { month: "2024-01", total: 11_900, decided: 11_880, pending: 20, decidedPct: 99.8, aheadOfMonth: 400,
            sameMonthPending: 20 },
  employer: null,
  statusOutlook: null,
};

const meta = {
  title: "Tools/CaseStatus",
  component: CaseStatusResult,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    result: PENDING,
    backlog: BACKLOG,
    cohortStatuses: STATUSES,
    wall: buildWall(BACKLOG, "2026-05"),
    neighbours: neighbourMonths(BACKLOG, "2026-05", 2),
    publishedFront: "2025-09",
    publishedAsOf: "2026-11-30",
    wage: null,
    duration: null,
    estimator: null,
    today: "2026-12-08",
  },
} satisfies Meta<typeof CaseStatusResult>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PendingInAnalystReview: Story = {};

export const Certified: Story = {
  args: {
    result: CERTIFIED,
    wall: buildWall(BACKLOG, "2024-01"),
    neighbours: neighbourMonths(BACKLOG, "2024-01", 2),
    duration: { n: 11_880, medianDays: 495, p25Days: 450, p75Days: 540 },
  },
};
