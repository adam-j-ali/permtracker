import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";

const estimate = vi.hoisted(() => vi.fn(() => null));
const inquiries = vi.hoisted(() => vi.fn((_c: unknown) => []));
vi.mock("../MyCaseDetails", () => ({ FieldEditor: () => null, Tile: () => null }));
vi.mock("../RoadStepEstimate", () => ({ RoadStepEstimate: estimate }));
vi.mock("@/hooks/useCaseInquiries", () => ({ useCaseInquiries: inquiries }));

const { ClientRoad } = await import("../ClientRoad");
const { FORM_PAGES } = await import("@/lib/uscisForms");

const CASE = { caseBasis: "tps", i821FilingDate: "2026-05-04", eadFilingDate: "2026-05-04" };
const show = (estimates?: boolean) => render(<ClientRoad caseId={"c1" as Id<"cases">} caseData={CASE} estimates={estimates} />);

describe("a client's own kind of case, on the firm's page", () => {
  beforeEach(() => {
    estimate.mockClear();
    inquiries.mockClear();
  });

  it("counts nothing from the client's dates until the Privacy Policy names it", () => {
    show();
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

  it("dates the step the case is on once it's open, as the client's", () => {
    show(true);
    expect(estimate).toHaveBeenCalled();
    expect(inquiries).toHaveBeenCalledWith(CASE);
    expect(estimate.mock.calls.every(([p]: unknown[]) => (p as { client?: boolean }).client === true)).toBe(true);
  });
});
