import { useEffect, useState } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";

import type { CasePage } from "@/lib/db/cases";
import type { FlagCaseRow, FlagListPage, FlagSummary } from "@/lib/db/flagCases";
import type { LiveListPage, LiveRemainderSummary } from "@/lib/db/liveCases";

import { CaseBrowser, type CaseMeta } from "./CaseBrowser";
import { CaseFinder } from "./CaseFinder";
import { FlagCaseBrowser, LCA_PROGRAM, PWD_PROGRAM, SEASONAL_PROGRAM } from "./FlagCaseBrowser";
import { LiveCaseBrowser } from "./LiveCaseBrowser";

/** The lists of filings: decided PERM cases, the ones DOL still holds, wage requests, H-1B LCAs, seasonal filings, and
 *  the finder that looks a filing up by its employer. Each reads the site's own API in the browser; here the API's
 *  answers are sample rows with made-up employers and case numbers, never a reader's case or DOL's own figures. */

/** Answers the site's API paths from sample data for the story it wraps; any other request goes out as usual. Set
 *  during the first render, so the part's first request (sent from its own effect, before this one's) finds it. */
function answering(answers: Record<string, (url: URL) => unknown>): Decorator {
  return function Answering(Story) {
    const [real] = useState(() => {
      const before = globalThis.fetch;
      globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(href, "http://localhost");
        const answer = answers[url.pathname];
        if (!answer) return before(input, init);
        return Promise.resolve(new Response(JSON.stringify(answer(url)), {
          status: 200, headers: { "content-type": "application/json" },
        }));
      };
      return before;
    });
    useEffect(() => () => {
      globalThis.fetch = real;
    }, [real]);
    return <Story />;
  };
}

const EMPLOYERS = [
  ["Northwind Analytics Inc", "northwind-analytics-inc", "Senior Data Engineer", "15-2051.00", "Data Scientists"],
  ["Contoso Health LLC", "contoso-health-llc", "Clinical Systems Analyst", "15-1211.00", "Computer Systems Analysts"],
  ["Fabrikam Robotics Corp", "fabrikam-robotics-corp", "Controls Engineer", "17-2071.00", "Electrical Engineers"],
  ["Tailspin Logistics Inc", "tailspin-logistics-inc", "Operations Research Analyst", "15-2031.00",
   "Operations Research Analysts"],
] as const;

const PERM_META: CaseMeta = {
  sourceFiles: ["PERM_Disclosure_Data_FY2026_Q4.xlsx"],
  totalCases: 120_000,
  firstDecisionDate: "2024-10-01",
  lastDecisionDate: "2026-09-30",
  firstReceivedDate: "2023-01-03",
  lastReceivedDate: "2026-06-30",
  byStatus: [{ status: "certified", count: 112_000 }, { status: "denied", count: 3_000 },
             { status: "withdrawn", count: 5_000 }],
  byFiscalYear: [{ fiscalYear: "2026", total: 60_000, certified: 56_000, denied: 1_500, withdrawn: 2_500 }],
  byState: [{ state: "CA", total: 24_000, certified: 22_500, denied: 600, withdrawn: 900 }],
  computedAt: 0,
};

const PERM_PAGE: CasePage = {
  page: EMPLOYERS.map(([employerName, employerSlug, jobTitle, socCode, socTitle], i) => ({
    caseNumber: `G-100-25${String(100 + i * 20)}-7000${10 + i}`,
    status: i === 3 ? ("withdrawn" as const) : ("certified" as const),
    receivedDate: `2025-0${4 + i}-1${i}`,
    decisionDate: `2026-0${6 + i}-2${i}`,
    days: 430 + i * 12,
    employerName, employerSlug, state: ["CA", "WA", "TX", "GA"][i]!, jobTitle, socCode, socTitle,
    attorneyName: i % 2 ? "" : "Example Law Group LLP", attorneySlug: i % 2 ? "" : "example-law-group-llp",
    wage: 120_000 + i * 9_500,
  })),
  isDone: true,
  continueCursor: "",
};

function flagRows(prefix: string, statuses: string[], visa: string | null): FlagCaseRow[] {
  return EMPLOYERS.map(([employerName, employerSlug, jobTitle], i) => ({
    caseNumber: `${prefix}-26${String(200 + i * 10)}-7000${20 + i}`,
    filingDate: `2026-0${7 + (i % 2)}-1${i}`,
    status: statuses[i % statuses.length]!,
    isFinal: statuses[i % statuses.length] !== "IN PROCESS",
    employerName, employerSlug, jobTitle,
    visaType: visa,
    submittedDate: null,
    firstSeenAt: "2026-08-02T10:00:00Z",
    lastCheckedAt: "2026-12-07T22:00:00Z",
    statusSince: "2026-11-1" + i,
    sinceFirstSeen: false,
  }));
}

function flagSummary(total: number, pending: number, byStatus: Record<string, number>): FlagSummary {
  return { total, pending, decided: total - pending, byStatus, byVisaType: {}, byPrefix: {}, pendingByPrefix: {},
           byMonth: [], asOf: "2026-12-07T22:00:00Z", computedAt: 0 };
}

function flagAnswers(api: string, rows: FlagCaseRow[]): Record<string, (url: URL) => unknown> {
  return {
    [api]: (url) => url.searchParams.get("action") === "search"
      ? { cases: rows.slice(0, 2), disclosed: [] }
      : ({ rows, isDone: true, continueCursor: "0", kind: "all", month: null } satisfies FlagListPage),
  };
}

const LIVE_SUMMARY: LiveRemainderSummary = {
  total: 98_000, pending: 90_000, decided: 8_000, certified: 7_400, denied: 200, withdrawn: 400,
  publishedThrough: "2026-09-30", asOf: "2026-12-07T22:00:00Z",
  byMonth: [{ month: "2026-05", total: 8_200, pending: 7_930, decided: 270 },
            { month: "2026-04", total: 6_900, pending: 6_720, decided: 180 }],
  computedAt: 0,
};

const LIVE_SEED: LiveListPage = {
  rows: EMPLOYERS.map(([employerName, employerSlug, jobTitle], i) => ({
    caseNumber: `G-100-26${String(120 + i * 3)}-7000${30 + i}`,
    filingDate: `2026-05-0${1 + i}`,
    status: i === 2 ? "CERTIFIED" : "ANALYST REVIEW",
    isFinal: i === 2,
    employerName, employerSlug, jobTitle,
    decidedSeen: i === 2 ? "2026-12-02" : null,
  })),
  isDone: true,
  continueCursor: "",
  kind: "all",
  month: null,
  order: "newest",
};

const meta = {
  title: "Tools/CaseLists",
  parameters: { layout: "padded", nextjs: { appDirectory: true } },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const DecidedPermCases: Story = {
  decorators: [answering({
    "/api/perm-cases": (url) => (url.searchParams.get("action") === "search" ? { cases: [], live: [] } : PERM_PAGE),
  })],
  render: () => (
    <CaseBrowser meta={PERM_META} occupations={[{ code: "15-2051", name: "Data Scientists", total: 4_100 }]} />
  ),
};

export const PermCasesDolStillHolds: Story = {
  render: () => <LiveCaseBrowser summary={LIVE_SUMMARY} publishedThrough="2026-09-30" seed={LIVE_SEED} />,
};

export const WageRequests: Story = {
  decorators: [answering(flagAnswers(PWD_PROGRAM.api, flagRows("P-100", ["DETERMINATION ISSUED", "IN PROCESS",
                                                                          "RFI ISSUED"], "PERM")))],
  render: () => (
    <FlagCaseBrowser program={PWD_PROGRAM}
                     summary={flagSummary(40_000, 4_000, { "DETERMINATION ISSUED": 34_000, WITHDRAWN: 2_000 })} />
  ),
};

export const H1bLcas: Story = {
  decorators: [answering(flagAnswers(LCA_PROGRAM.api, flagRows("I-200", ["CERTIFIED", "IN PROCESS"], "H-1B")))],
  render: () => (
    <FlagCaseBrowser program={LCA_PROGRAM} summary={flagSummary(90_000, 3_000, { CERTIFIED: 85_000, WITHDRAWN: 2_000 })} />
  ),
};

export const SeasonalFilings: Story = {
  decorators: [answering(flagAnswers(SEASONAL_PROGRAM.api, flagRows("H-300", ["CERTIFIED", "IN PROCESS"], "H-2A")))],
  render: () => (
    <FlagCaseBrowser program={SEASONAL_PROGRAM}
                     summary={flagSummary(12_000, 900, { CERTIFIED: 10_500, WITHDRAWN: 600 })} />
  ),
};

export const FindAFilingByEmployer: Story = {
  decorators: [answering({
    "/api/find-case": () => ({
      asked: { employer: "Northwind", title: "", firm: "" },
      by: "window",
      window: { from: "2026-05-01", to: "2026-05-14", assumed: false },
      cases: EMPLOYERS.slice(0, 2).map(([employer, employerSlug, jobTitle], i) => ({
        caseNumber: `G-100-26${String(122 + i)}-7000${40 + i}`, status: "ANALYST REVIEW", employer, employerSlug,
        jobTitle, final: false, source: "live" as const, filedOn: `2026-05-0${2 + i}`, firm: null,
      })),
      matched: 2,
      capped: false,
      close: [],
      firmUnknown: false,
      decidedOnly: false,
    }),
  })],
  render: () => <CaseFinder source="storybook" employer="Northwind" program="perm" />,
};
