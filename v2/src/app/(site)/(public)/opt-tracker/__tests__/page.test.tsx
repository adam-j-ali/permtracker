/**
 * /opt-tracker draws a page with any one of its reads empty: no posted time sends the reader to USCIS's own page, no
 * quarters leaves the counts out, no rule leaves the rule section out.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/opt-tracker" }));

const seen = vi.hoisted(() => ({ time: true, quarters: true, rule: true }));
vi.mock("@/lib/db/uscisPosted", () => ({
  getUscisPosted: vi.fn(async () => (seen.time ? { published: "2026-12-09", newest: [] } : null)),
  getPostedReadings: vi.fn(async () => null),
}));
vi.mock("@/lib/caseStepFigures", () => ({
  optPostedTime: (posted: unknown) => (posted ? { min: 6, max: 6, postedOn: "2026-12-09", where: "Service Center Operations" } : null),
}));
vi.mock("@/lib/db/uscisQuarterly", () => ({
  getOptQuarters: vi.fn(async () =>
    seen.quarters
      ? [
          { quarterEnd: "2026-06-30", fy: 2026, quarter: 3, code: "C03B", received: 10, approved: 8, denied: 1, pending: 500 },
          { quarterEnd: "2026-09-30", fy: 2026, quarter: 4, code: "C03B", received: 12, approved: 9, denied: 1, pending: 400 },
        ]
      : [],
  ),
}));
vi.mock("@/lib/db/rulePipeline", () => ({
  readRules: vi.fn(async () => new Map(seen.rule ? [["1653-AA97", { rin: "1653-AA97" }]] : [])),
}));
vi.mock("@/lib/db/sevpEmployers", () => ({ getSevpLists: vi.fn(async () => []) }));
vi.mock("@/components/policy/RulePipeline", () => ({ RuleCard: () => <p>the rule card</p> }));
vi.mock("@convex/lib/ruleSteps", () => ({ standing: () => "Where the rule stands." }));
vi.mock("@/components/tools/UscisReceiptForm", () => ({ UscisReceiptForm: () => null }));
vi.mock("@/components/uscis/PostedFollowForm", () => ({ PostedFollowForm: () => null }));
vi.mock("@/components/uscis/OptWorkPermits", () => ({ OptWorkPermits: () => <p>the quarterly counts</p> }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/ui/page-picture", () => ({ PagePicture: () => null }));

const { default: Page } = await import("../page");
const visit = async () => render(await Page());

beforeEach(() => Object.assign(seen, { time: true, quarters: true, rule: true }));

describe("the OPT tracker", () => {
  it("answers with the posted time and draws every part", async () => {
    const { container } = await visit();
    expect(container.querySelector("[data-answer]")?.textContent).toContain("6 months");
    expect(screen.getByText("the quarterly counts")).toBeInTheDocument();
    expect(screen.getByText("the rule card")).toBeInTheDocument();
    expect(container.textContent).toContain("20% fewer");
  });

  it.each([
    ["time", "its processing-times page"],
    ["quarters", "Check your OPT status"],
    ["rule", "Who hires on OPT"],
  ] as const)("still draws a page with no %s", async (missing, shown) => {
    seen[missing] = false;
    const { container } = await visit();
    expect(container.querySelector("h1")?.textContent).toContain("OPT tracker");
    expect(container.textContent).toContain(shown);
    if (missing === "quarters") expect(screen.queryByText("the quarterly counts")).toBeNull();
    if (missing === "rule") expect(screen.queryByText("the rule card")).toBeNull();
  });
});
