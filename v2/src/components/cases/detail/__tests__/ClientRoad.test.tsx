import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";

const estimate = vi.hoisted(() => vi.fn(() => null));
const inquiries = vi.hoisted(() => vi.fn((_c: unknown) => []));
vi.mock("../CaseField", () => ({ Facts: () => null }));
vi.mock("../RoadStepEstimate", () => ({ RoadStepEstimate: estimate }));
const use = vi.hoisted(() => ({ on: false, ask: false }));
vi.mock("@/hooks/useSavedFactUse", () => ({ useSavedFactUse: (u: string) => (u === "clientEstimates" ? use : { on: false, ask: false }) }));
vi.mock("../SavedFactAsk", () => ({ SavedFactAsk: ({ uses }: { uses: string[] }) => <p>asked about {uses.join()}</p> }));
vi.mock("@/hooks/useCaseInquiries", () => ({ useCaseInquiries: inquiries }));

const { ClientRoad } = await import("../ClientRoad");
const { FORM_PAGES } = await import("@/lib/uscisForms");

const CASE = { caseBasis: "tps", i821FilingDate: "2026-05-04", eadFilingDate: "2026-05-04" };
const show = (state: { on?: boolean; ask?: boolean } = {}, caseData: Record<string, unknown> = CASE) => {
  Object.assign(use, { on: false, ask: false, ...state });
  return render(<ClientRoad caseId={"c1" as Id<"cases">} caseData={caseData} />);
};

describe("a client's own kind of case, on the firm's page", () => {
  beforeEach(() => {
    estimate.mockClear();
    inquiries.mockClear();
  });

  it("counts nothing from the client's dates until the account allows it, and asks it once", () => {
    show({ ask: true });
    expect(screen.getAllByText("asked about clientEstimates")).toHaveLength(1);
    expect(estimate).not.toHaveBeenCalled();
    for (const [asked] of inquiries.mock.calls) expect(asked).toBeNull();
  });

  it("shows a client's court, with the last day to reopen an order entered at a missed hearing", () => {
    show({}, { caseBasis: "asylum", i589FilingDate: "2024-03-01", noticeToAppearDate: "2025-02-03", asylumJudgeDecisionDate: "2090-12-01", judgeOutcome: "absentia" });
    const court = screen.getByRole("region", { name: "Immigration court" });
    expect(court).toHaveTextContent("Notice to Appear: Feb 3, 2025");
    expect(court).toHaveTextContent("has to be filed by May 30, 2091, 180 days after the order");
  });

  it("links each step to a posted-time page that exists, with nothing of the case in the address", () => {
    show();
    const pages = FORM_PAGES.map((p) => `/uscis-processing-times/${p.slug}`);
    const links = screen.getAllByRole("link", { name: /How long USCIS says/ });
    expect(links.map((a) => a.getAttribute("href"))).toContain("/uscis-processing-times/i-821");
    for (const a of links) expect(pages).toContain(a.getAttribute("href"));
  });

  it("links each form's page once, at the first of its steps still to come", () => {
    for (const caseData of [{ caseBasis: "i751", i751FilingDate: "2026-05-04" }, { caseBasis: "n400", n400FilingDate: "2026-05-04" }, CASE]) {
      const { container, unmount } = show({}, caseData);
      const hrefs = [...container.querySelectorAll('a[href^="/uscis-processing-times/"]')].map((a) => a.getAttribute("href"));
      expect(hrefs.length).toBeGreaterThan(0);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      unmount();
    }
  });

  it("doesn't ask on a case with no step under way", () => {
    show({ ask: true }, { caseBasis: "tps" });
    expect(screen.queryByText(/asked about/)).toBeNull();
  });

  it("dates the step the case is on once it's allowed, as the client's", () => {
    show({ on: true });
    expect(screen.queryByText(/asked about/)).toBeNull();
    expect(estimate).toHaveBeenCalled();
    expect(inquiries).toHaveBeenCalledWith(CASE);
    expect(estimate.mock.calls.every(([p]: unknown[]) => (p as { client?: boolean }).client === true)).toBe(true);
  });

  it("says an I-751's last day to file and an O-1's, worded for the person managing the case", () => {
    vi.useFakeTimers({ now: new Date("2027-05-10T16:00:00Z"), toFake: ["Date"] });
    try {
      const i751 = show({}, { caseBasis: "i751", conditionalCardEndDate: "2027-06-30" });
      expect(i751.container.textContent).toContain("The 90 days to file the I-751 are open: 50 days left.");
      expect(i751.container.textContent).toContain("It has to reach USCIS by June 29, 2027");
      expect(i751.container.textContent).not.toMatch(/\byour?\b/i);
      i751.unmount();
      const o1 = show({}, { caseBasis: "o1", o1FilingDate: "2026-06-01", o1ApprovalDate: "2026-08-01", o1ValidFromDate: "2026-08-15", o1ValidUntilDate: "2027-08-14" });
      expect(o1.container.textContent).toContain("it has to be filed by August 14, 2027");
      expect(o1.container.textContent).not.toMatch(/\byour?\b|EB-1A/i);
    } finally {
      vi.useRealTimers();
    }
  });
});
