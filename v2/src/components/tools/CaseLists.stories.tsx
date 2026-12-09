import { useEffect, useState } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";

import { BoardCaseList } from "@/components/board/BoardCaseList";
import { MasterSearch } from "@/components/search/MasterSearch";
import type { ListAnswer, SearchCase } from "@/components/search/searchParts";
import { LCA_CASES, monthCases, PERM_CASES, PWD_CASES, SEASONAL_CASES } from "@/lib/search/presets";

import { CaseFinder } from "./CaseFinder";

/** The lists of filings: decided PERM cases, a filing month's PERM cases, wage requests, H-1B LCAs and seasonal filings,
 *  each the one case search preset to its page (Dec 9 2026), the list with the search switched off, and the finder that
 *  looks a filing up by its employer. Each reads the site's own API in the browser; here the API's answers are sample
 *  rows with made-up employers and case numbers, never a reader's case or DOL's own figures. */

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
  ["Northwind Analytics Inc", "northwind-analytics-inc", "Senior Data Engineer", "15-2051"],
  ["Contoso Health LLC", "contoso-health-llc", "Clinical Systems Analyst", "15-1211"],
  ["Fabrikam Robotics Corp", "fabrikam-robotics-corp", "Controls Engineer", "17-2071"],
  ["Tailspin Logistics Inc", "tailspin-logistics-inc", "Operations Research Analyst", "15-2031"],
] as const;

const SOC_NAMES: Record<string, string> = {
  "15-2051": "Data Scientists",
  "15-1211": "Computer Systems Analysts",
  "17-2071": "Electrical Engineers",
  "15-2031": "Operations Research Analysts",
};

/** Four sample cases of one program: the first two decided with DOL's file behind them, the others still waiting. */
function cases(program: string, prefix: string, statuses: [string, string], wage: { amount: number; unit: string }): SearchCase[] {
  return EMPLOYERS.map(([employer, employerSlug, jobTitle, soc], i) => {
    const decided = i < 2;
    return {
      program,
      caseNumber: `${prefix}-26${String(120 + i * 10)}-7000${20 + i}`,
      status: decided ? statuses[0] : statuses[1],
      statusGroup: decided ? "approved" : "waiting",
      filedOn: `2026-0${4 + i}-1${i}`,
      decidedOn: decided ? `2026-1${i}-0${2 + i}` : null,
      decidedSeen: false,
      employer,
      employerSlug,
      jobTitle,
      state: decided ? ["CA", "WA"][i]! : null,
      wageYearly: decided ? (wage.unit === "Hour" ? wage.amount * 2080 : wage.amount) + i * 9_500 : null,
      wage: decided ? wage.amount + (wage.unit === "Hour" ? 0 : i * 9_500) : null,
      wageUnit: decided ? wage.unit : null,
      firm: decided && i === 0 ? "Example Law Group LLP" : null,
      firmSlug: decided && i === 0 ? "example-law-group-llp" : null,
      soc: decided ? soc : null,
      visa: null,
      form: null,
      sources: decided ? ["file", "live"] : ["live"],
      since: decided ? null : "2026-11-16",
      sinceOrEarlier: !decided && i === 3,
    };
  });
}

/** The one search's route, answering a list, its program and status counts, and empty bars, from `rows`. */
function searchAnswers(rows: SearchCase[]): Record<string, (url: URL) => unknown> {
  const count = (pick: (c: SearchCase) => string) => {
    const n = new Map<string, number>();
    for (const c of rows) n.set(pick(c), (n.get(pick(c)) || 0) + 1);
    return [...n].map(([value, k]) => ({ value, n: k }));
  };
  return {
    "/api/search": (url) => {
      const view = url.searchParams.get("view");
      if (view === "facets") {
        const field = url.searchParams.get("field");
        const values = field === "program" ? count((c) => c.program) : field === "status_group" ? count((c) => c.statusGroup) : [];
        return { values, refused: [] };
      }
      if (view === "series") return { points: [], refused: [] };
      return { rows, total: rows.length, page: 1, per: 25, refused: [], query: url.searchParams.toString() } satisfies ListAnswer;
    },
  };
}

const PERM = cases("perm", "G-100", ["CERTIFIED", "ANALYST REVIEW"], { amount: 120_000, unit: "Year" });
const BETWEEN = <p className="mt-10 text-base">The board&apos;s own figures and pictures sit here, between the box and the list.</p>;

const meta = {
  title: "Tools/CaseLists",
  parameters: { layout: "padded", nextjs: { appDirectory: true } },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const DecidedPermCases: Story = {
  decorators: [answering(searchAnswers(PERM))],
  render: () => <MasterSearch preset={PERM_CASES} path="/perm-cases" socNames={SOC_NAMES} />,
};

export const PermCasesFiledInAMonth: Story = {
  render: () => (
    <MasterSearch
      preset={monthCases("2026-05")}
      path="/perm-queue/2026-05"
      label="Search the May 2026 filings by case number, employer, law firm or job title"
      socNames={SOC_NAMES}
      seed={{ rows: PERM, total: PERM.length, page: 1, per: 25, refused: [], query: "programs=perm&filed=2026-05" }}
    />
  ),
};

export const WageRequests: Story = {
  decorators: [answering(searchAnswers(cases("pwd", "P-100", ["DETERMINATION ISSUED", "IN PROCESS"], { amount: 118_000, unit: "Year" })))],
  render: () => (
    <BoardCaseList preset={PWD_CASES} path="/pwd-cases" noun="wage request" nouns="wage requests" between={BETWEEN}
                   fileThrough="2026-09-30" socNames={SOC_NAMES} paused={false} />
  ),
};

export const H1bLcas: Story = {
  decorators: [answering(searchAnswers(cases("lca", "I-200", ["CERTIFIED", "IN PROCESS"], { amount: 131_000, unit: "Year" })))],
  render: () => (
    <BoardCaseList preset={LCA_CASES} path="/lca-cases" noun="LCA" nouns="LCAs" between={BETWEEN}
                   fileThrough="2026-09-30" socNames={SOC_NAMES} paused={false} />
  ),
};

export const SeasonalFilings: Story = {
  decorators: [answering(searchAnswers(cases("h2a", "H-300", ["CERTIFIED", "IN PROCESS"], { amount: 16.5, unit: "Hour" })))],
  render: () => (
    <BoardCaseList preset={SEASONAL_CASES} path="/seasonal-cases" noun="H-2A, H-2B or CW-1 filing"
                   nouns="H-2A, H-2B and CW-1 filings" between={BETWEEN} socNames={SOC_NAMES} paused={false} />
  ),
};

export const ListPaused: Story = {
  render: () => (
    <BoardCaseList preset={PWD_CASES} path="/pwd-cases" noun="wage request" nouns="wage requests" between={BETWEEN}
                   socNames={SOC_NAMES} paused />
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
