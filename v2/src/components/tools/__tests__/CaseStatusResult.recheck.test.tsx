import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CaseLookupResult } from "@/lib/db/caseLookup";

// The page's own answer with the switch on: it ships off until the Privacy Policy carries its line.
vi.mock("@/lib/dolRecheck", async (real) => ({ ...(await real<object>()), DOL_RECHECK_OPEN: true }));

import { CaseStatusResult } from "../CaseStatusResult";

function result(status: string): CaseLookupResult {
  return {
    caseNumber: "G-100-26001-000001",
    live: { status, isFinal: false, filingDate: "2025-01-02", employerName: null, jobTitle: null, lastCheckedAt: "2026-12-23" },
    decided: null, cohort: null, employer: null, statusOutlook: null,
  } as unknown as CaseLookupResult;
}

function show(status: string) {
  render(
    <CaseStatusResult
      result={result(status)} backlog={[]} cohortStatuses={[]} wall={null} neighbours={[]} publishedFront={null}
      publishedAsOf={null} wage={null} duration={null} estimator={null} today="2026-12-24"
    />,
  );
}

describe("a looked-up case on appeal can be checked again", () => {
  it.each(["RECONSIDERATION APPEALS", "BALCA APPEALS"])("offers it at %s, beside what the last check found", (status) => {
    show(status);
    expect(screen.getByRole("button", { name: "Check with DOL now" })).toBeInTheDocument();
    expect(screen.getByText(/Our last check found .* on December 23, 2026|Our last check found .* on Dec 23, 2026/)).toBeInTheDocument();
  });

  it("doesn't at any other status", () => {
    show("ANALYST REVIEW");
    expect(screen.queryByRole("button", { name: "Check with DOL now" })).toBeNull();
  });
});
