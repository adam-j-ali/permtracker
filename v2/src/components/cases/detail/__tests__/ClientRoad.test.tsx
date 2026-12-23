import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";

const estimate = vi.hoisted(() => vi.fn(() => null));
const inquiries = vi.hoisted(() => vi.fn((_c: unknown) => []));
vi.mock("../MyCaseDetails", () => ({ FieldEditor: () => null, Tile: () => null }));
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

  it("links each step to a posted-time page that exists, with nothing of the case in the address", () => {
    show();
    const pages = FORM_PAGES.map((p) => `/uscis-processing-times/${p.slug}`);
    const links = screen.getAllByRole("link", { name: /How long USCIS says/ });
    expect(links.map((a) => a.getAttribute("href"))).toContain("/uscis-processing-times/i-821");
    for (const a of links) expect(pages).toContain(a.getAttribute("href"));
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
});
